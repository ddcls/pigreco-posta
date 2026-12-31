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
prova-allegati.py - Prova webmail/controllo_allegati.py con file innocui costruiti qui.
Uso: python3 scripts/prova-allegati.py [cartella-oletools]     (uscita 0 = tutto a posto)
"""
import io
import os
import struct
import sys
import time
import zipfile
from email.message import EmailMessage

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'webmail'))
import controllo_allegati as c
import email_parser

if len(sys.argv) > 1:
    c.CARTELLA_OLETOOLS = sys.argv[1]


def zip_di(voci, password=False):
    o = io.BytesIO()
    with zipfile.ZipFile(o, 'w', zipfile.ZIP_DEFLATED) as z:
        for n, d in voci.items():
            z.writestr(n, d)
    b = o.getvalue()
    if password:   # solo il segno "cifrato" nelle due intestazioni
        b = bytearray(b)
        for firma, scarto in ((b'PK\3\4', 6), (b'PK\1\2', 8)):
            i = b.find(firma)
            while i >= 0:
                b[i + scarto] |= 1
                i = b.find(firma, i + 4)
        b = bytes(b)
    return b


EXE = b'MZ' + b'\0' * 58 + struct.pack('<I', 64) + b'PE\0\0' + b'\0' * 200
PDF = b'%PDF-1.4\n%prova\n'
ISO = b'\0' * 32769 + b'CD001' + b'\0' * 100
OLE = c.MAGIA_OLE + b'\0' * 600
DOCX = {'[Content_Types].xml': '<x/>', 'word/document.xml': '<x/>'}
annidato = zip_di({'a.txt': 'x'})
for _ in range(6):
    annidato = zip_di({'altro.zip': annidato})
eml = EmailMessage()
eml['Subject'] = 'x'
eml.set_content('x')
eml.add_attachment(zip_di({'fattura.js': 'x'}), maintype='application', subtype='zip', filename='f.zip')

PROVE = [
    ('fattura.pdf', PDF, 'normale'), ('foto.jpg', b'\xff\xd8\xff\xe0', 'normale'), ('MZ.txt', b'MZ inizio di un testo', 'normale'),
    ('fattura.xml', b'<?xml version="1.0"?><FatturaElettronica/>', 'normale'), ('fattura.xml.p7m', b'0\x80\x06\x09', 'normale'),
    ('daticert.xml', b'<postacert/>', 'normale'), ('smime.p7s', b'0\x80', 'normale'), ('allegato', b'', 'normale'),
    ('contratto.docx', zip_di(DOCX), 'normale'), ('foto.zip', zip_di({'a.jpg': b'\xff\xd8', 'b.pdf': PDF}), 'normale'),
    ('vecchio.doc', OLE, 'normale'),
    ('nota.txt', b'MIME-Version: 1.0\nSub AutoOpen()\nShell "calc"\nURLDownloadToFile\nEnd Sub\n', 'normale'),
    ('setup.exe', EXE, 'bloccato'), ('fattura.apk', b'x', 'bloccato'), ('avviso.js', b'x', 'bloccato'), ('a.LNK', b'x', 'bloccato'),
    ('disco.iso', b'x', 'bloccato'), ('fattura.pdf', EXE, 'bloccato'), ('fattura.pdf', ISO, 'bloccato'),
    ('fattura.pdf.exe', b'x', 'bloccato'), ('fattura.exe. ', b'x', 'bloccato'), ('contratto.exe.p7m', b'0', 'bloccato'),
    ('fattura\u202efdp.exe', b'x', 'bloccato'), ('doc.doc', OLE + c.CLSID_MSI, 'bloccato'),
    ('spedizione.zip', zip_di({'x/fattura.vbs': 'x'}), 'bloccato'), ('due.zip', zip_di({'d.zip': zip_di({'e.scr': 'x'})}), 'bloccato'),
    ('finto.zip', zip_di({'foto.jpg': EXE}), 'bloccato'), ('chiuso.zip', zip_di({'a.exe': 'x'}, True), 'bloccato'),
    ('app.zip', zip_di({'AndroidManifest.xml': 'x', 'classes.dex': 'x'}), 'bloccato'),
    ('inoltro.eml', eml.as_bytes(), 'bloccato'),
    ('chiuso.zip', zip_di({'a.pdf': PDF}, True), 'attenzione'), ('pagina.html', b'<html>', 'attenzione'), ('a.rar', b'Rar!\x1a\x07\0', 'attenzione'),
    ('a.xlsm', zip_di({**DOCX, 'xl/vbaProject.bin': OLE}), 'attenzione'), ('finto.docx', zip_di({**DOCX, 'word/vbaProject.bin': OLE}), 'attenzione'),
    ('protetto.xlsx', OLE + 'EncryptedPackage'.encode('utf-16-le'), 'attenzione'), ('rotto.zip', b'PK\3\4rotto', 'attenzione'),
    ('annidato.zip', annidato, 'attenzione'), ('bomba.zip', zip_di({f'{i}.eml': b'\0' * 50_000_000 for i in range(5)}), 'attenzione'),
    ('tanti.zip', zip_di({f'{i}.txt': '' for i in range(2500)}), 'attenzione'),
]

errori = 0
inizio = time.time()
esiti = c.controlla([(n, d) for n, d, _ in PROVE])
for (nome, _, atteso), e in zip(PROVE, esiti):
    ok = e['livello'] == atteso
    errori += not ok
    print('ok ' if ok else 'NO ', f'{e["livello"]:10}', ascii(nome), '|', '; '.join(e['motivi']))
print(f'{len(PROVE)} file in {time.time() - inizio:.1f} s')

# Il controllo che si blocca o esaurisce la memoria non deve fermare la lettura dell'email
vero, limite = c.controlla_uno, c.SECONDI_MAX
c.SECONDI_MAX = 1
c.controlla_uno = lambda n, d: vero(n, d) if n == 'primo.exe' else time.sleep(30)
e = c.controlla([('primo.exe', b'x'), ('lento.pdf', PDF), ('ultimo.js', b'x')])
c.controlla_uno, c.SECONDI_MAX = vero, limite
if [x['livello'] for x in e] != ['bloccato', 'attenzione', 'bloccato'] or not e[1].get('non_controllato'):
    errori += 1
    print('NO  controllo bloccato:', e)
r = email_parser.parse_email_bytes(eml.as_bytes())
if r.get('error') or r['attachments'][0]['controllo']['livello'] != 'bloccato':
    errori += 1
    print('NO  email_parser:', r.get('error'))
print('TUTTO A POSTO' if not errori else f'{errori} ERRORI')
sys.exit(1 if errori else 0)
