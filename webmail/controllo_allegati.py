#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# PiGreco Posta
# Copyright (C) 2026 Criscione Enzo
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# Questo programma è software libero: puoi ridistribuirlo e/o modificarlo
# secondo i termini della GNU Affero General Public License come pubblicata
# dalla Free Software Foundation, versione 3 della licenza o (a tua scelta)
# qualsiasi versione successiva.
#
# Questo programma è distribuito nella speranza che sia utile, ma SENZA
# ALCUNA GARANZIA; senza neppure la garanzia implicita di COMMERCIABILITÀ
# o di IDONEITÀ PER UN PARTICOLARE SCOPO. Vedi la GNU Affero General
# Public License per i dettagli.
#
# Dovresti aver ricevuto una copia della GNU Affero General Public License
# insieme a questo programma (file LICENSE). In caso contrario, vedi
# <https://www.gnu.org/licenses/>.


"""
controllo_allegati.py - Riconosce gli allegati pericolosi (chiamato da email_parser.py)
=======================================================================================
Guarda che TIPO di file è, dal contenuto e non solo dal nome, anche dentro gli zip e
le email allegate. Non esegue e non scrive niente. Non è un antivirus: non conosce i
virus, dice che cosa può fare un file a chi lo apre.

Esito di ogni allegato: {'livello', 'motivi', 'sha256'}
  bloccato    programmi, script, immagini disco: non si scaricano (sblocco dell'amministratore)
  sospetto    macro che parte da sola E lancia programmi o scarica file: avviso forte
  attenzione  altre macro, pagine web, archivi con password o non controllabili: avviso
  normale     tutto il resto

Gli elenchi dei tipi sono solo qui. Le macro si leggono con oletools (olevba); se non
è installato si dice solo che ci sono.

Il file arriva da estranei: il controllo gira in un processo figlio con memoria e tempo
limitati. Se non finisce, l'allegato risulta "non controllato" (attenzione), mai "normale".
"""

import email
import email.policy
import hashlib
import io
import json
import os
import re
import resource
import select
import signal
import struct
import sys
import time
import zipfile

# Cartella delle librerie di oletools nell'immagine Docker (docker/webmail/Dockerfile)
CARTELLA_OLETOOLS = '/opt/oletools'

# Si eseguono con un doppio clic (Windows, macOS, Linux, Android)
PROGRAMMI = set('''exe scr com pif cpl msi msp mst msix appx appinstaller dll sys apk xapk jar jnlp gadget
    application app dmg pkg deb rpm run elf'''.split())
SCRIPT = set('''js jse mjs vbs vbe vb wsf wsh wsc sct bat cmd ps1 ps1xml psm1 psd1 hta lnk scf inf reg chm hlp
    url library-ms search-ms settingcontent-ms msc sh bash py pyw xll ade adp mde'''.split())
IMMAGINI_DISCO = set('iso img vhd vhdx udf'.split())
BLOCCATI = PROGRAMMI | SCRIPT | IMMAGINI_DISCO

PAGINE_WEB = set('html htm shtml xhtml xht mht mhtml'.split())
# Archivi che non si sanno aprire: solo attenzione
ARCHIVI_CHIUSI = set('rar 7z ace arj cab gz tgz bz2 xz tar lzh z zst'.split())
OFFICE_MACRO = set('docm dotm xlsm xltm xlam xlsb pptm potm ppam ppsm sldm'.split())
# Zip che sono documenti: si guardano solo le macro, non ogni file che contengono
ZIP_DOCUMENTI = set('''docx dotx xlsx xltx pptx potx ppsx odt ott ods ots odp odg odf epub vsdx
    '''.split()) | OFFICE_MACRO

GRAVITA = {'normale': 0, 'attenzione': 1, 'sospetto': 2, 'bloccato': 3}

LIVELLI_MAX = 3                      # zip dentro zip
FILE_MAX = 2000                      # file in tutto l'allegato
APERTI_MAX = 200 * 1024 * 1024       # byte estratti in tutto (bombe zip)
FILE_APERTO_MAX = 60 * 1024 * 1024   # un file dentro uno zip
TESTA = 40 * 1024                    # quanto basta per riconoscere il tipo
MEMORIA_MAX = 1536 * 1024 * 1024
SECONDI_MAX = 25

# Caratteri che invertono la scrittura del nome ("fatturaexe.pdf" che in realtà finisce per .exe)
INVERSIONI = re.compile('[\u202a-\u202e\u2066-\u2069\u200e\u200f]')

MAGIA_OLE = b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'
MAGIA_LNK = b'\x4c\x00\x00\x00\x01\x14\x02\x00'
CLSID_MSI = bytes.fromhex('84100c0000000000c000000000000046')


class NonControllabile(Exception):
    """Oltre i limiti: il file non si può controllare per intero."""


def estensione(nome):
    """Estensione vera, come la vede Windows (toglie punti e spazi finali)."""
    nome = INVERSIONI.sub('', nome or '').replace('\\', '/').rsplit('/', 1)[-1]
    nome = nome.split('\0', 1)[0].rstrip('. \t\r\n')
    return nome.rsplit('.', 1)[-1].strip().lower() if '.' in nome else ''


def tipo_dal_contenuto(dati):
    """'exe', 'elf', 'lnk', 'iso', 'msi', 'ole', 'zip', 'rar', '7z' oppure ''."""
    if dati[:2] == b'MZ' and len(dati) >= 64:
        # "MZ" da solo può essere un testo: un programma Windows ha anche "PE" dove dice l'intestazione
        inizio = struct.unpack('<I', dati[60:64])[0]
        if dati[inizio:inizio + 2] in (b'PE', b'NE', b'LE', b'LX'):
            return 'exe'
    if dati[:4] == b'\x7fELF':
        return 'elf'
    if dati[:8] == MAGIA_LNK:
        return 'lnk'
    if dati[32769:32774] == b'CD001':
        return 'iso'
    if dati[:8] == MAGIA_OLE:
        return 'msi' if CLSID_MSI in dati else 'ole'
    if dati[:4] in (b'PK\3\4', b'PK\5\6'):
        return 'zip'
    if dati[:6] == b'Rar!\x1a\x07':
        return 'rar'
    if dati[:6] == b'7z\xbc\xaf\x27\x1c':
        return '7z'
    return ''


def motivo_bloccato(est):
    if est in IMMAGINI_DISCO:
        return f'è un\'immagine disco (.{est}): si apre come una chiavetta e può contenere programmi'
    if est in SCRIPT:
        return f'è un file di comandi (.{est}): aprendolo il computer li esegue'
    return f'è un programma (.{est})'


class Controllo:
    """Esame di un allegato, con tutto quello che contiene."""

    def __init__(self):
        self.motivi = []       # [(livello, testo)]
        self.aperti = 0
        self.file = 0

    def segnala(self, livello, testo):
        if (livello, testo) not in self.motivi:
            self.motivi.append((livello, testo))

    def esito(self):
        livello = max((m[0] for m in self.motivi), key=GRAVITA.get, default='normale')
        ordinati = sorted(self.motivi, key=lambda m: -GRAVITA[m[0]])
        return {'livello': livello, 'motivi': [t for _, t in ordinati[:6]]}

    # ── un file ──────────────────────────────────────────────────────────────
    def esamina(self, nome, dati, dove='', annidato=0):
        """dove = ' (dentro archivio.zip)' per i file contenuti in un altro."""
        self.file += 1
        if self.file > FILE_MAX:
            raise NonControllabile('contiene troppi file')
        est = estensione(nome)
        tipo = tipo_dal_contenuto(dati)

        if INVERSIONI.search(nome or ''):
            self.segnala('attenzione', f'il nome contiene caratteri nascosti che ne cambiano l\'aspetto{dove}')

        # Firma digitale: conta il file firmato (contratto.exe.p7m)
        base = nome
        while estensione(base) in ('p7m', 'tsd', 'm7m'):
            base = re.sub(r'\.[^.]*$', '', base.rstrip('. '))
        interna = estensione(base) if base != nome else ''

        if est in BLOCCATI:
            finto = re.search(r'\.(pdf|docx?|xlsx?|jpe?g|png|txt|zip|xml|p7m)[\s_.]*\.[^.]+$', nome, re.I)
            self.segnala('bloccato', motivo_bloccato(est)
                         + (f' che si finge un file .{finto.group(1).lower()}' if finto else '') + dove)
            return
        if interna in BLOCCATI:
            self.segnala('bloccato', motivo_bloccato(interna) + ' firmato' + dove)
            return
        if tipo in ('exe', 'elf', 'lnk', 'msi', 'iso'):
            self.segnala('bloccato', f'{motivo_bloccato(tipo)} con un nome che non lo dice{dove}')
            return

        if est in PAGINE_WEB:
            self.segnala('attenzione', f'è una pagina web (.{est}): può imitare un sito e chiedere le password{dove}')
        elif tipo in ('rar', '7z') or (est in ARCHIVI_CHIUSI and tipo != 'zip'):
            self.segnala('attenzione', f'è un archivio .{est or tipo}: il contenuto non si può controllare{dove}')
        elif tipo == 'zip':
            self.zip(nome, est, dati, dove, annidato)
        elif tipo == 'ole':
            self.ole(est, dati, dove)
        elif est in ('eml', 'msg') or re.match(rb'(?:[A-Za-z-]+:[^\r\n]*\r?\n)+', dati[:300]) and est == '':
            if est != 'msg':
                self.email(nome, dati, annidato)
        elif est in OFFICE_MACRO:
            self.segnala('attenzione', f'è un file Office con macro (.{est}) che non si riesce a leggere{dove}')
        elif est in ('doc', 'dot', 'xls', 'xlt', 'rtf', 'xml', 'txt', '') and (
                b'mso-application' in dati[:TESTA] or b'MIME-Version' in dati[:TESTA]):
            # Vecchi formati testuali di Office (XML, MHTML): possono portare macro
            self.macro(dati, dove, sicure=False)

    # ── contenitori ──────────────────────────────────────────────────────────
    def email(self, nome, dati, annidato):
        if annidato >= LIVELLI_MAX:
            raise NonControllabile('contiene troppi livelli di file uno dentro l\'altro')
        msg = email.message_from_bytes(dati, policy=email.policy.compat32)
        for parte in msg.walk():
            if parte.is_multipart():
                continue
            interno = parte.get_filename()
            if interno:
                from email_parser import decode_mime_header
                self.esamina(decode_mime_header(interno), parte.get_payload(decode=True) or b'',
                             ' (dentro un\'email allegata)', annidato + 1)

    def zip(self, nome, est, dati, dove, annidato):
        try:
            z = zipfile.ZipFile(io.BytesIO(dati))
            voci = [v for v in z.infolist() if not v.is_dir()]
        except Exception:
            self.segnala('attenzione', f'è un archivio zip rovinato: il contenuto non si può controllare{dove}')
            return
        nomi = {v.filename.lower() for v in voci}

        if 'androidmanifest.xml' in nomi:
            self.segnala('bloccato', f'è un\'app per Android con un nome che non lo dice{dove}')
            return
        if 'meta-inf/manifest.mf' in nomi and any(n.endswith('.class') for n in nomi):
            self.segnala('bloccato', f'è un programma Java con un nome che non lo dice{dove}')
            return

        documento = est in ZIP_DOCUMENTI or '[content_types].xml' in nomi or 'mimetype' in nomi
        if documento:
            if any(n.endswith('vbaproject.bin') or n.startswith(('xl/macrosheets/', 'basic/', 'scripts/')) for n in nomi):
                self.macro(dati, dove, sicure=True)
            elif est in OFFICE_MACRO and est != 'xlsb':
                self.segnala('attenzione', f'è un file Office del tipo con macro (.{est}){dove}')
            return

        if annidato >= LIVELLI_MAX:
            raise NonControllabile('contiene troppi archivi uno dentro l\'altro')
        dentro = ' (dentro l\'archivio zip)'
        for v in voci:
            if v.flag_bits & 1:
                self.segnala('attenzione', 'è un archivio con password: il contenuto non si può controllare')
                self.file += 1
                if self.file > FILE_MAX:
                    raise NonControllabile('contiene troppi file')
                # I nomi si leggono anche senza password
                e = estensione(v.filename)
                if e in BLOCCATI:
                    self.segnala('bloccato', motivo_bloccato(e) + dentro)
                continue
            self.esamina(v.filename, self.leggi(z, v), dentro, annidato + 1)

    def leggi(self, z, voce):
        """Contenuto di una voce, senza mai fidarsi della grandezza dichiarata."""
        try:
            with z.open(voce) as f:
                dati = f.read(TESTA)
                e = estensione(voce.filename)
                intero = tipo_dal_contenuto(dati) in ('zip', 'ole', 'msi') or e in ('eml', 'xml', 'doc', 'xls', 'rtf')
                if intero:
                    dati += f.read(FILE_APERTO_MAX + 1 - len(dati))
        except (NotImplementedError, zipfile.BadZipFile, EOFError, OSError, ValueError, RuntimeError, zipfile.zlib.error):
            self.segnala('attenzione', 'contiene un file che non si riesce a leggere')
            return b''
        self.aperti += len(dati)
        if len(dati) > FILE_APERTO_MAX or self.aperti > APERTI_MAX:
            raise NonControllabile('è troppo grande per controllarlo tutto')
        return dati

    # ── macro ────────────────────────────────────────────────────────────────
    def ole(self, est, dati, dove):
        utf16 = lambda s: s.encode('utf-16-le')
        if utf16('EncryptedPackage') in dati:
            self.segnala('attenzione', f'è un file Office con password: il contenuto non si può controllare{dove}')
        elif utf16('_VBA_PROJECT') in dati:
            self.macro(dati, dove, sicure=True)
        elif est in ('xls', 'xlt', 'xla') or utf16('Workbook') in dati:
            # Le macro di Excel 4 stanno nei fogli: solo oletools le vede
            self.macro(dati, dove, sicure=False)

    def macro(self, dati, dove, sicure):
        """sicure = le macro ci sono di certo; altrimenti solo se oletools le trova."""
        try:
            trovate, azioni, da_sola = analizza_macro(dati)
        except MemoryError:
            raise
        except Exception:
            trovate, azioni, da_sola = sicure, [], False
        if not trovate and not sicure:
            return
        if da_sola and azioni:
            self.segnala('sospetto', 'contiene una macro che parte da sola all\'apertura e ' + ' e '.join(azioni) + dove)
        else:
            self.segnala('attenzione', 'contiene macro' + (' che possono ' + ' e '.join(
                {'lancia programmi': 'lanciare programmi', 'scarica file da Internet': 'scaricare file da Internet'}[a]
                for a in azioni) if azioni else '') + dove)


# Descrizioni di olevba che contano (le altre, "May open a file"..., valgono anche per le macro d'ufficio)
LANCIA = re.compile(r'run an executable|run PowerShell|execute file|run a dll|code from a DLL|call a DLL|shellcode|inject code'
                    r'|run an application', re.I)
SCARICA = re.compile(r'download files', re.I)


def analizza_macro(dati):
    """(ci sono macro, [azioni pericolose], parte da sola) con olevba. Non esegue la macro."""
    if CARTELLA_OLETOOLS not in sys.path:
        sys.path.append(CARTELLA_OLETOOLS)
    import logging
    logging.disable(logging.CRITICAL)
    from oletools.olevba import TYPE_TEXT, VBA_Parser
    v = VBA_Parser('allegato', data=dati)
    try:
        # Un testo che parla di macro non ne contiene: olevba lo leggerebbe come codice
        if v.type == TYPE_TEXT or not v.detect_macros():
            return False, [], False
        da_sola, azioni = False, []
        for tipo, _, descrizione in v.analyze_macros(show_decoded_strings=False, deobfuscate=False):
            if tipo == 'AutoExec':
                da_sola = True
            elif tipo == 'Suspicious':
                for regola, azione in ((LANCIA, 'lancia programmi'), (SCARICA, 'scarica file da Internet')):
                    if regola.search(descrizione) and azione not in azioni:
                        azioni.append(azione)
        return True, azioni, da_sola
    finally:
        v.close()


def _non_controllato(motivo):
    return {'livello': 'attenzione', 'motivi': [f'non controllato: {motivo}'], 'non_controllato': True}


def controlla_uno(nome, dati):
    c = Controllo()
    try:
        c.esamina(nome, dati)
    except NonControllabile as e:
        c.segnala('attenzione', f'non controllato per intero: {e}')
        return {**c.esito(), 'non_controllato': True}
    except (MemoryError, RecursionError):
        if any(m[0] == 'bloccato' for m in c.motivi):
            return c.esito()
        return _non_controllato('il file è troppo complesso')
    except Exception as e:
        sys.stderr.write(f'controllo_allegati.py: {type(e).__name__}: {e}\n')
        if any(m[0] == 'bloccato' for m in c.motivi):
            return c.esito()
        return _non_controllato('il file non si riesce a leggere')
    return c.esito()


def controlla(allegati):
    """
    Esiti nell'ordine di allegati = [(nome, byte)]. Il figlio scrive un esito per riga: se si
    ferma, gli allegati già controllati tengono il loro e gli altri risultano non controllati.
    """
    esiti = []
    if allegati:
        lettura, scrittura = os.pipe()
        sys.stdout.flush()
        figlio = os.fork()
        if figlio == 0:
            try:
                os.close(lettura)
                # Oltre alla memoria già presa dall'email, letta dal processo padre
                presa = int(open('/proc/self/statm').read().split()[0]) * resource.getpagesize()
                resource.setrlimit(resource.RLIMIT_AS, (presa + MEMORIA_MAX,) * 2)
                resource.setrlimit(resource.RLIMIT_CPU, (SECONDI_MAX, SECONDI_MAX))
                resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))   # nessun file scritto su disco
                resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
                # Niente di quello che le librerie stampano deve finire nel JSON del padre
                nullo = os.open(os.devnull, os.O_WRONLY)
                os.dup2(nullo, 1)
                for nome, dati in allegati:
                    riga = json.dumps(controlla_uno(nome, dati)).encode() + b'\n'
                    while riga:
                        riga = riga[os.write(scrittura, riga):]
            finally:
                os._exit(0)
        os.close(scrittura)
        testo, scadenza = b'', time.monotonic() + SECONDI_MAX
        while True:
            pronti, _, _ = select.select([lettura], [], [], max(0, scadenza - time.monotonic()))
            if not pronti:
                os.kill(figlio, signal.SIGKILL)
                break
            pezzo = os.read(lettura, 65536)
            if not pezzo:
                break
            testo += pezzo
        os.close(lettura)
        os.waitpid(figlio, 0)
        for riga in testo.split(b'\n')[:-1]:
            esiti.append(json.loads(riga))
    esiti = esiti[:len(allegati)]
    # Almeno il nome si guarda sempre, anche quando il controllo del contenuto si è fermato
    for nome, _ in allegati[len(esiti):]:
        e = _non_controllato('il controllo ha richiesto troppo tempo o memoria')
        if estensione(nome) in BLOCCATI:
            e = {'livello': 'bloccato', 'motivi': [motivo_bloccato(estensione(nome))]}
        esiti.append(e)
    for (_, dati), e in zip(allegati, esiti):
        e['sha256'] = hashlib.sha256(dati).hexdigest()
    return esiti
