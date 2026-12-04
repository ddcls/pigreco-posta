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

/*
 * Email in attesa: più email da scrivere insieme, anche da caselle diverse.
 *
 * - "Riduci" nella finestra di scrittura mette l'email in attesa: il suo stato
 *   (campi, testo, allegati scelti, allegati inoltrati o della bozza, firma,
 *   formato, mittente, bozza) viene messo da parte e in basso compare una
 *   linguetta con casella e oggetto. La finestra si libera per un'altra email.
 * - Aprire un'altra email (nuova, risposta, inoltro, bozza) con la finestra
 *   occupata mette in attesa quella che c'era; cliccando una linguetta l'email
 *   torna nella finestra (e quella aperta va in attesa al suo posto).
 * - Massimo MAX email in attesa. Ognuna viene salvata subito nelle Bozze della
 *   sua casella (stesso salvataggio di bozze.js, fatto con i dati messi da
 *   parte): resta anche se la pagina si chiude; con email in attesa non salvate
 *   il browser chiede conferma prima di uscire.
 * - Ogni casella ha un colore (dall'ordine del menu degli account): testata e
 *   bordo della finestra di scrittura e linguette lo usano.
 */

const EmailInAttesa = {
    MAX: 5,
    COLORI: ['#1f6feb', '#2e7d32', '#c2185b', '#ef6c00', '#6a1b9a', '#00838f', '#795548', '#c62828'],
    CAMPI: ['composeTo', 'composeCc', 'composeBcc', 'composeSubject', 'composeFromEmail', 'composeFromName',
        'composeIsHtml', 'composeAccountId', 'composeBozzaUid', 'forwardOriginalEmail', 'composeBody'],
    elenco: [],
    prossimo: 1,

    el(id) {
        return document.getElementById(id);
    },

    esc(v) {
        return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    // ---------------------------------------------------------------- colori delle caselle

    /** Caselle del menu degli account, nell'ordine in cui compaiono */
    caselle() {
        return [...(this.el('userSelect')?.options || [])].filter(o => o.value.trim());
    },

    coloreCasella(account) {
        const i = this.caselle().findIndex(o => o.value === String(account));
        return i >= 0 ? this.COLORI[i % this.COLORI.length] : '';
    },

    nomeCasella(account) {
        const o = this.caselle().find(x => x.value === String(account));
        return o ? o.textContent.trim() : String(account || '');
    },

    /** Solo l'indirizzo della casella, per le linguette ("Nome <a@b.it>" → a@b.it) */
    indirizzoCasella(account) {
        const nome = this.nomeCasella(account);
        const m = nome.match(/<([^>]+)>/);
        return m ? m[1] : nome;
    },

    /** Colore della casella mittente sulla finestra di scrittura */
    colora() {
        const finestra = document.querySelector('#composeModal .compose-modal-scrivi');
        if (!finestra) return;
        const colore = this.coloreCasella(this.el('composeAccountId')?.value || '');
        if (colore) {
            finestra.style.setProperty('--colore-casella', colore);
            finestra.dataset.colorata = '1';
        } else {
            finestra.style.removeProperty('--colore-casella');
            delete finestra.dataset.colorata;
        }
    },

    // ---------------------------------------------------------------- finestra di scrittura

    aperta() {
        const m = this.el('composeModal');
        return !!m && m.style.display !== 'none';
    },

    /**
     * Prima di aprire un'altra email nella finestra: se è occupata, l'email che
     * c'è va in attesa (una vuota si lascia). false = non si può (già MAX in attesa).
     */
    liberaFinestra() {
        if (!this.aperta()) return true;
        if (typeof BozzeEmail === 'undefined' || BozzeEmail.vuota()) {
            this.svuotaFinestra();
            return true;
        }
        return this.metti();
    },

    /** Pulsante "–": l'email aperta va in attesa, anche vuota (una vuota non si salva nelle Bozze) */
    riduci() {
        if (this.metti()) showToast('Email messa in attesa: la trovi in basso a sinistra', 'info');
    },

    /** Mette in attesa l'email della finestra. @return bool */
    metti() {
        if (this.elenco.length >= this.MAX) {
            showToast(`Ci sono già ${this.MAX} email in attesa: inviane o chiudine una`, 'error');
            return false;
        }
        const email = this.fotografa();
        this.elenco.push(email);
        this.salvaBozza(email);
        this.svuotaFinestra();
        this.disegna();
        return true;
    },

    /** Lo stato dell'email aperta, da rimettere nella finestra con ripristina() */
    fotografa() {
        const bozze = typeof BozzeEmail !== 'undefined' ? BozzeEmail : null;
        // dati della bozza presi adesso: la finestra si libera subito, il salvataggio arriva dopo
        const daSalvare = bozze && bozze.modificata();
        const pronti = daSalvare ? bozze.preparaDati() : null;
        const ed = this.el('emailEditor');
        const testo = this.el('composeBody');
        const firma = this.el('composeFirma');
        const campi = {};
        this.CAMPI.forEach(id => { campi[id] = this.el(id)?.value ?? ''; });
        return {
            id: this.prossimo++,
            account: campi.composeAccountId,
            titolo: this.el('composeModalTitle')?.innerHTML || '',
            campi,
            editor: ed ? ed.innerHTML : '',
            editorVisibile: ed ? ed.style.display !== 'none' : true,
            testoVisibile: testo ? testo.style.display === 'block' : false,
            firmaOpzioni: firma ? firma.innerHTML : '',
            firmaScelta: firma ? firma.value : '',
            avvisoInoltro: this.el('forwardWarning')?.style.display || 'none',
            file: [...selectedFiles],
            inoltrati: forwardedAttachmentsList.map(a => ({ ...a })),
            bozzaUid: bozze ? bozze.uid : 0,
            bozzaAccount: bozze ? bozze.account : '',
            giro: bozze ? bozze.giro : 0,
            dati: pronti ? pronti.dati : null,
            allegatiInviati: pronti ? pronti.allegatiInviati : [],
            salvata: !daSalvare,
            salvando: null,
        };
    },

    /** Salva nelle Bozze l'email messa in attesa (se aveva modifiche non salvate) */
    salvaBozza(email) {
        if (!email.dati) return;
        email.salvando = (async () => {
            // un salvataggio della finestra ancora in corso: si aspetta e si sostituisce la sua bozza
            if (BozzeEmail.salvando) await BozzeEmail.salvando.catch(() => {});
            const orfano = BozzeEmail.orfani[email.giro];
            if (orfano) {
                delete BozzeEmail.orfani[email.giro];
                email.dati.set('bozza_uid', String(orfano));
                email.bozzaUid = orfano;
            }
            const r = await fetch('send_email.php', { method: 'POST', body: email.dati });
            const data = await r.json().catch(() => { throw new Error('Errore HTTP ' + r.status); });
            if (!data.success) throw new Error(data.error || 'Bozza non salvata');
            const uid = Number(data.bozza_uid) || 0;
            if (uid) {
                // come in BozzeEmail.salva(): gli allegati ora sono quelli della bozza
                email.bozzaUid = uid;
                email.campi.composeBozzaUid = String(uid);
                email.campi.forwardOriginalEmail = `${email.bozzaAccount || email.account}:draft:${uid}`;
                email.inoltrati = email.allegatiInviati.map((a, i) => ({ ...a, index: i, badge: 'allegato' }));
                email.file = [];
            }
            email.dati = null;
            email.salvata = true;
            BozzeEmail.aggiornaElenco();
        })().catch(err => {
            showToast('Email in attesa non salvata nelle Bozze: ' + err.message, 'error');
        }).finally(() => {
            email.salvando = null;
            this.disegna();
        });
    },

    /** Finestra chiusa e vuota, senza domande (l'email che c'era è già in attesa o era vuota) */
    svuotaFinestra() {
        const overlay = this.el('composeModal');
        const modal = overlay ? overlay.querySelector('.compose-modal') : null;
        if (modal && modal.dataset.minimized === '1' && typeof toggleMinimizeCompose === 'function') {
            toggleMinimizeCompose();
        }
        if (typeof clearAttachments === 'function') clearAttachments();
        const ed = this.el('emailEditor');
        if (ed) ed.innerHTML = '<div><br></div>';
        const testo = this.el('composeBody');
        if (testo) testo.value = '';
        if (typeof BozzeEmail !== 'undefined') {
            BozzeEmail.giro++;          // un salvataggio in corso non tocca più la finestra
            BozzeEmail.uid = 0;
            BozzeEmail.ultimoStato = '';
            BozzeEmail.scriviStato('');
        }
        if (typeof FirmeEmail !== 'undefined') FirmeEmail.giro++;
        const bozza = this.el('composeBozzaUid');
        if (bozza) bozza.value = '';
        if (overlay) overlay.style.display = 'none';
    },

    /** Rimette nella finestra un'email in attesa */
    ripristina(email) {
        const overlay = this.el('composeModal');
        if (!overlay) return;
        this.CAMPI.forEach(id => {
            const campo = this.el(id);
            if (campo) campo.value = email.campi[id] ?? '';
        });
        const titolo = this.el('composeModalTitle');
        if (titolo) titolo.innerHTML = email.titolo;
        const da = this.el('composeDa');
        if (da) da.textContent = this.nomeCasella(email.account);
        const ed = this.el('emailEditor');
        if (ed) {
            ed.innerHTML = email.editor;
            ed.style.display = email.editorVisibile ? 'block' : 'none';
        }
        const testo = this.el('composeBody');
        if (testo) testo.style.display = email.testoVisibile ? 'block' : 'none';
        const html = email.campi.composeIsHtml !== '0';
        if (typeof updateFormatButtons === 'function') updateFormatButtons(html ? 'html' : 'text');
        const firma = this.el('composeFirma');
        if (firma) {
            firma.innerHTML = email.firmaOpzioni;
            firma.value = email.firmaScelta;
        }
        const avviso = this.el('forwardWarning');
        if (avviso) avviso.style.display = email.avvisoInoltro;
        const scelta = this.el('composeAttachments');
        if (scelta) scelta.value = '';
        selectedFiles = [...email.file];
        forwardedAttachmentsList = email.inoltrati.map(a => ({ ...a }));
        if (typeof updateAttachmentPreview === 'function') updateAttachmentPreview();
        if (typeof FirmeEmail !== 'undefined') FirmeEmail.giro++;
        if (typeof BozzeEmail !== 'undefined') {
            BozzeEmail.giro++;
            BozzeEmail.uid = email.bozzaUid || 0;
            BozzeEmail.account = email.bozzaAccount || email.account;
            // salvata: nessuna modifica da salvare; non salvata: il salvataggio automatico ci riprova
            BozzeEmail.ultimoStato = email.salvata ? BozzeEmail.stato() : '';
            BozzeEmail.scriviStato(email.salvata && email.bozzaUid ? 'Bozza salvata' : '');
        }
        overlay.style.display = 'flex';
        this.colora();
        if (typeof applicaDimensioniCompose === 'function') applicaDimensioniCompose();
    },

    /** Linguetta cliccata: l'email torna nella finestra (quella aperta va in attesa) */
    async riprendi(id) {
        const email = this.elenco.find(e => e.id === id);
        if (!email) return;
        if (email.salvando) await email.salvando;
        this.elenco = this.elenco.filter(e => e !== email);
        if (!this.liberaFinestra()) {
            this.elenco.push(email);
            return;
        }
        this.ripristina(email);
        this.disegna();
    },

    /** × della linguetta: l'email in attesa si chiude (se salvata resta nelle Bozze) */
    async chiudi(id) {
        const email = this.elenco.find(e => e.id === id);
        if (!email) return;
        if (email.salvando) await email.salvando;
        const domanda = !email.salvata
            ? 'Chiudere questa email in attesa?\n\nNon è stata salvata nelle Bozze: il testo andrà perso.'
            : (email.bozzaUid ? 'Chiudere questa email in attesa?\n\nResta nella cartella Bozze della sua casella.'
                : 'Chiudere questa email in attesa?');
        if (!confirm(domanda)) return;
        this.elenco = this.elenco.filter(e => e !== email);
        this.disegna();
    },

    // ---------------------------------------------------------------- linguette in basso

    disegna() {
        let barra = this.el('emailInAttesa');
        if (!barra) {
            barra = document.createElement('div');
            barra.id = 'emailInAttesa';
            barra.className = 'email-in-attesa';
            barra.setAttribute('aria-label', 'Email in attesa');
            barra.addEventListener('click', (e) => {
                const linguetta = e.target.closest('[data-id]');
                if (!linguetta) return;
                const id = Number(linguetta.dataset.id);
                if (e.target.closest('.attesa-chiudi')) this.chiudi(id);
                else this.riprendi(id);
            });
            document.body.appendChild(barra);
        }
        barra.hidden = this.elenco.length === 0;
        barra.innerHTML = this.elenco.map(e => {
            const oggetto = (e.campi.composeSubject || '').trim() || '(senza oggetto)';
            const a = (e.campi.composeTo || '').trim();
            const stato = e.salvando ? 'salvataggio nelle Bozze…' : (e.salvata ? 'salvata nelle Bozze' : 'NON salvata');
            const titolo = `${this.nomeCasella(e.account)}\n${oggetto}${a ? '\nA: ' + a : ''}\n(${stato})`;
            const colore = this.coloreCasella(e.account) || 'var(--accento)';
            return `<div class="attesa-linguetta${e.salvata ? '' : ' attesa-non-salvata'}" data-id="${e.id}"
                        style="--colore-casella:${colore}" title="${this.esc(titolo)}" role="button" tabindex="0">
                    <i class="fas ${e.salvando ? 'fa-spinner fa-spin' : 'fa-envelope'}"></i>
                    <span class="attesa-testo">
                        <span class="attesa-casella">${this.esc(this.indirizzoCasella(e.account))}</span>
                        <span class="attesa-oggetto">${this.esc(oggetto)}</span>
                    </span>
                    <button type="button" class="attesa-chiudi" title="Chiudi questa email" aria-label="Chiudi">×</button>
                </div>`;
        }).join('');
    },

    init() {
        this.disegna();
        // tastiera: Invio sulla linguetta la riapre
        document.addEventListener('keydown', (e) => {
            const linguetta = e.target.closest?.('.attesa-linguetta');
            if (linguetta && e.key === 'Enter' && !e.target.closest('.attesa-chiudi')) this.riprendi(Number(linguetta.dataset.id));
        });
        // email in attesa non ancora salvate: il browser chiede conferma prima di uscire
        window.addEventListener('beforeunload', (e) => {
            if (this.elenco.some(x => !x.salvata || x.salvando)) {
                e.preventDefault();
                e.returnValue = '';
            }
        });
        // il colore delle caselle dipende dal menu degli account, che arriva dopo
        const menu = this.el('userSelect');
        if (menu) new MutationObserver(() => { this.colora(); this.disegna(); }).observe(menu, { childList: true });
    },
};

document.addEventListener('DOMContentLoaded', () => EmailInAttesa.init());
