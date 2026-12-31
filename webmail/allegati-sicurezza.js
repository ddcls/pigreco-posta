/*
 * PiGreco Posta
 * Copyright (C) 2026 Criscione Enzo
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Questo programma è software libero: puoi ridistribuirlo e/o modificarlo
 * secondo i termini della GNU Affero General Public License come pubblicata
 * dalla Free Software Foundation, versione 3 della licenza o (a tua scelta)
 * qualsiasi versione successiva.
 *
 * Questo programma è distribuito nella speranza che sia utile, ma SENZA
 * ALCUNA GARANZIA; senza neppure la garanzia implicita di COMMERCIABILITÀ
 * o di IDONEITÀ PER UN PARTICOLARE SCOPO. Vedi la GNU Affero General
 * Public License per i dettagli.
 *
 * Dovresti aver ricevuto una copia della GNU Affero General Public License
 * insieme a questo programma (file LICENSE). In caso contrario, vedi
 * <https://www.gnu.org/licenses/>.
 */

/**
 * Allegati pericolosi: bollini, avvisi e sblocco dell'amministratore.
 * L'esito arriva con l'email (campo "controllo" di ogni allegato: livello, motivi,
 * sha256, sbloccato), calcolato da controllo_allegati.py e lib/SicurezzaAllegati.php.
 * Il blocco vero è sul server: qui si spiega e si chiede conferma.
 */

const SicurezzaAllegati = {
    livello(att) {
        return (att && att.controllo && att.controllo.livello) || 'attenzione';
    },

    motivi(att) {
        return (att && att.controllo && att.controllo.motivi) || [];
    },

    classe(att) {
        const l = this.livello(att);
        return l === 'normale' ? '' : ' allegato-' + (l === 'bloccato' ? 'bloccato' : 'attenzione');
    },

    /** Riga sotto il nome del file; HTML già sicuro. */
    bollino(att, i) {
        const l = this.livello(att);
        if (l === 'normale') return '';
        const testo = l === 'bloccato' ? '🛑 Bloccato' : (att.controllo?.sbloccato ? '🔓 Sbloccato, attenzione'
            : (l === 'sospetto' ? '⚠️ Macro sospetta' : '⚠️ Attenzione'));
        return `<button type="button" class="allegato-bollino" onclick="SicurezzaAllegati.spiega(${Number(i)})"
            title="${escapeHtmlAttr(this.motivi(att).join('; '))}">${testo}</button>`;
    },

    pulsanteBloccato(i) {
        return `<button type="button" class="btn-download-attachment btn-allegato-bloccato"
            onclick="SicurezzaAllegati.spiega(${Number(i)})"><i class="fas fa-ban"></i> Perché?</button>`;
    },

    // ---------------------------------------------------------------- finestra

    /** Finestra con titolo, contenuto (nodi) e pulsanti [{testo, classe, azione}]; nessuna finestra del browser. */
    finestra(titolo, nodi, pulsanti) {
        document.getElementById('allegatoAvviso')?.remove();
        const prima = document.activeElement;
        const sfondo = document.createElement('div');
        sfondo.id = 'allegatoAvviso';
        sfondo.className = 'allegato-avviso-sfondo';
        const riquadro = document.createElement('div');
        riquadro.className = 'allegato-avviso';
        riquadro.setAttribute('role', 'alertdialog');
        riquadro.setAttribute('aria-modal', 'true');
        riquadro.setAttribute('aria-labelledby', 'allegatoAvvisoTitolo');
        const h = document.createElement('h3');
        h.id = 'allegatoAvvisoTitolo';
        h.textContent = titolo;
        const piede = document.createElement('div');
        piede.className = 'allegato-avviso-pulsanti';
        const tasti = (ev) => {
            if (ev.key === 'Escape') { ev.stopPropagation(); chiudi(); }
        };
        const chiudi = () => {
            document.removeEventListener('keydown', tasti, true);
            sfondo.remove();
            if (prima && document.contains(prima)) prima.focus();
        };
        pulsanti.forEach(p => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = p.testo;
            b.className = p.classe || '';
            b.addEventListener('click', () => p.azione ? p.azione(chiudi, b) : chiudi());
            piede.appendChild(b);
        });
        riquadro.append(h, ...nodi, piede);
        sfondo.appendChild(riquadro);
        sfondo.addEventListener('mousedown', (ev) => { if (ev.target === sfondo) chiudi(); });
        document.addEventListener('keydown', tasti, true);
        document.body.appendChild(sfondo);
        // Il pulsante prudente è il primo: Invio premuto per abitudine non scarica niente
        piede.querySelector('button').focus();
        return { chiudi, riquadro };
    },

    p(testo, classe = '') {
        const e = document.createElement('p');
        e.textContent = testo;
        e.className = classe;
        return e;
    },

    elenco(voci) {
        const ul = document.createElement('ul');
        voci.forEach(v => { const li = document.createElement('li'); li.textContent = v; ul.appendChild(li); });
        return ul;
    },

    /** Da chi arriva l'email aperta: nell'avviso aiuta più di ogni spiegazione tecnica. */
    mittente() {
        return this.p('Email di: ' + ((currentEmailData && currentEmailData.from) || 'mittente sconosciuto'), 'allegato-avviso-mittente');
    },

    // ---------------------------------------------------------------- avvisi

    /** true = si è fermato a chiedere; "prosegui" parte solo se l'utente conferma. */
    avvisa(att, prosegui) {
        const l = this.livello(att);
        if (l === 'normale') return false;
        if (l === 'bloccato') {
            this.spiega(currentEmailData.attachments.indexOf(att));
            return true;
        }
        const nodi = [this.p(att.filename || 'allegato', 'allegato-avviso-nome'), this.mittente(), this.elenco(this.motivi(att))];
        nodi.push(this.p(l === 'sospetto'
            ? 'I virus si nascondono spesso in macro come questa. Aprilo solo se aspettavi proprio questo file; nel dubbio telefona a chi te lo ha mandato. Non premere "Abilita contenuto".'
            : 'Aprilo solo se conosci il mittente e aspettavi questo file. Nel dubbio telefona a chi te lo ha mandato.',
            l === 'sospetto' ? 'allegato-avviso-forte' : ''));
        this.finestra(l === 'sospetto' ? '⚠️ Questo file può essere un virus' : '⚠️ Apri con attenzione', nodi, [
            { testo: 'Non scaricare', classe: 'principale' },
            { testo: 'Scarica lo stesso', classe: 'rischio', azione: (chiudi) => { chiudi(); prosegui(); } },
        ]);
        return true;
    },

    /** "Scarica tutti": come avvisa(), per tutti gli allegati dell'email aperta. */
    avvisaTutti(prosegui) {
        const tutti = (currentEmailData && currentEmailData.attachments) || [];
        const bloccati = tutti.filter(a => this.livello(a) === 'bloccato');
        const incerti = tutti.filter(a => ['attenzione', 'sospetto'].includes(this.livello(a)));
        if (!bloccati.length && !incerti.length) return false;
        const riga = a => `${a.filename}: ${this.motivi(a).join('; ')}`;
        const nodi = [this.mittente()];
        if (bloccati.length) nodi.push(this.p('Bloccati, restano fuori dallo ZIP:'), this.elenco(bloccati.map(riga)));
        if (incerti.length) nodi.push(this.p('Da aprire con attenzione:'), this.elenco(incerti.map(riga)));
        const pulsanti = [{ testo: 'Non scaricare', classe: 'principale' }];
        if (bloccati.length < tutti.length) {
            pulsanti.push({ testo: bloccati.length ? 'Scarica gli altri' : 'Scarica lo stesso',
                classe: 'rischio', azione: (chiudi) => { chiudi(); prosegui(); } });
        }
        this.finestra('⚠️ Allegati da controllare', nodi, pulsanti);
        return true;
    },

    /** Perché l'allegato ha il bollino; all'amministratore anche lo sblocco. */
    spiega(i) {
        const att = currentEmailData && currentEmailData.attachments && currentEmailData.attachments[i];
        if (!att) return;
        const bloccato = this.livello(att) === 'bloccato';
        const nodi = [this.p(att.filename || 'allegato', 'allegato-avviso-nome'), this.mittente(), this.elenco(this.motivi(att))];
        const pulsanti = [{ testo: 'Chiudi', classe: 'principale' }];
        if (att.controllo?.sbloccato) {
            nodi.push(this.p(`Sbloccato da ${att.controllo.sbloccato.da} il ${att.controllo.sbloccato.il}.`));
        }
        if (bloccato) {
            nodi.push(this.p('File di questo tipo quasi mai servono in ufficio e sono il modo più comune di prendere un virus: per questo non si può scaricare. L\'email resta intatta.'));
            if (is_admin) {
                pulsanti.push({ testo: 'Sblocca…', classe: 'rischio', azione: (chiudi) => { chiudi(); this.chiediSblocco(att, i); } });
            } else {
                nodi.push(this.p('Se ti serve davvero, chiedi all\'amministratore della webmail di sbloccarlo.'));
            }
        }
        this.finestra(bloccato ? '🛑 Allegato bloccato' : '⚠️ Apri con attenzione', nodi, pulsanti);
    },

    // ---------------------------------------------------------------- amministratore

    async richiesta(dati) {
        const r = await fetch('allegati_sicurezza.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(dati).toString()
        });
        const d = await r.json().catch(() => { throw new Error('Errore HTTP ' + r.status); });
        if (!d.success) throw new Error(d.error || 'Operazione non riuscita');
        return d;
    },

    chiediSblocco(att, i) {
        // L'email può cambiare mentre la finestra è aperta: si sblocca quella vista
        const email = currentEmailData;
        const etichetta = document.createElement('label');
        etichetta.textContent = 'Per sbloccare scrivi SBLOCCA ';
        const campo = document.createElement('input');
        campo.type = 'text';
        campo.autocomplete = 'off';
        etichetta.appendChild(campo);
        const errore = this.p('', 'allegato-avviso-forte');
        const sblocca = async (chiudi, b) => {
            if (campo.value.trim().toUpperCase() !== 'SBLOCCA') {
                errore.textContent = 'Scrivi SBLOCCA nella casella.';
                campo.focus();
                return;
            }
            b.disabled = true;
            try {
                await this.richiesta({ azione: 'sblocca', conferma: 'SBLOCCA', account_id: email.user, file: email.file,
                    folder: email.folder, index: i, sha256: att.controllo.sha256 });
                chiudi();
                showToast('Allegato sbloccato', 'success');
                const riga = document.querySelector(`.email-item[data-file="${CSS.escape(String(email.file))}"]`);
                if (currentEmailData === email && riga) showEmailDetails(email.file, riga);
            } catch (e) {
                errore.textContent = e.message;
                b.disabled = false;
            }
        };
        this.finestra('🔓 Sbloccare questo allegato?', [
            this.p(att.filename || 'allegato', 'allegato-avviso-nome'), this.mittente(), this.elenco(this.motivi(att)),
            this.p('Tutti quelli che vedono questa email potranno scaricarlo, e lo stesso file sarà sbloccato anche nelle altre email. Resta scritto chi lo ha sbloccato e quando.'),
            etichetta, errore,
        ], [{ testo: 'Annulla', classe: 'principale' }, { testo: 'Sblocca', classe: 'rischio', azione: sblocca }]);
        campo.focus();
    },

    /** Impostazioni › Allegati sbloccati. */
    async registro(pannello) {
        if (!pannello) return;
        pannello.innerHTML = '<p class="settings-panel-hint">Gli allegati pericolosi sbloccati dall\'amministratore: chi, quando e quale file. '
            + 'Con <strong>Blocca di nuovo</strong> il file torna bloccato in tutte le email; la riga resta.</p><div class="sblocchi-esito">Carico…</div>';
        const esito = pannello.querySelector('.sblocchi-esito');
        try {
            const { righe } = await this.richiesta({ azione: 'registro' });
            if (!righe.length) {
                esito.textContent = 'Nessun allegato sbloccato finora.';
                return;
            }
            esito.innerHTML = '<table class="sblocchi-tabella"><thead><tr><th>File</th><th>Email</th><th>Sbloccato</th><th></th></tr></thead><tbody>'
                + righe.map(r => `<tr>
                    <td><strong>${escapeHtml(r.nome)}</strong><br><small>${escapeHtml(r.motivi)}</small></td>
                    <td>${escapeHtml(r.oggetto)}<br><small>${escapeHtml(r.mittente)}${r.casella ? ' → ' + escapeHtml(r.casella) : ''}</small></td>
                    <td>${escapeHtml(r.sbloccato_il)}<br><small>da ${escapeHtml(r.utente)}</small></td>
                    <td>${r.ribloccato_il ? `<small>Bloccato di nuovo il ${escapeHtml(r.ribloccato_il)} da ${escapeHtml(r.ribloccato_utente || '')}</small>`
                        : `<button type="button" class="btn-identita-refresh" data-id="${Number(r.id)}">Blocca di nuovo</button>`}</td>
                </tr>`).join('') + '</tbody></table>';
            esito.querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', async () => {
                b.disabled = true;
                try {
                    await this.richiesta({ azione: 'riblocca', id: b.dataset.id });
                    this.registro(pannello);
                } catch (e) {
                    showToast(e.message, 'error');
                    b.disabled = false;
                }
            }));
        } catch (e) {
            esito.textContent = 'Registro non disponibile: ' + e.message;
        }
    },
};
