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
 * Avvisi di nuova email (dalla 1.17).
 *
 * Non fa richieste sue: index.php chiama NotificheEmail.controlla(dati) ogni
 * volta che il controllo delle non lette (get_all_new_emails.php, ogni 30 s)
 * risponde, e NotificheEmail.conteggio(n) quando cambia il numero del 🔔.
 *
 * Tre avvisi, scelti nella finestra Notifiche (menu utente) e salvati in
 * questo browser (localStorage "posta.notifiche"):
 *  - titolo:  "(3) 📧 PiGreco Posta" nella scheda e il numero sull'icona;
 *  - sistema: l'avviso del sistema operativo (Notification API). Il browser
 *             lo concede solo su https o su localhost (isSecureContext);
 *             con la pagina in vista si mostra invece un toast;
 *  - suono:   un breve "din-don" fatto con WebAudio (nessun file).
 * Le email già presenti all'apertura della pagina non si annunciano. Con più
 * schede aperte si annuncia una volta sola (localStorage
 * "posta.notifiche.avvisate", chiavi "<casella>:<uid>", tenute 2 giorni).
 */

const NotificheEmail = {
    CHIAVE: 'posta.notifiche',
    CHIAVE_AVVISATE: 'posta.notifiche.avvisate',
    predefinite: { titolo: true, sistema: false, suono: false },
    impostazioni: null,
    viste: null,          // chiavi già viste in questa pagina (null = primo controllo)
    contatore: 0,
    titoloBase: '',
    icona: null,
    audio: null,

    inizia() {
        this.titoloBase = document.title;
        this.impostazioni = this.carica();
        // Il browser permette l'audio solo dopo un gesto dell'utente sulla pagina
        const sblocca = () => {
            if (this.impostazioni.suono) this.contestoAudio();
        };
        document.addEventListener('pointerdown', sblocca, { passive: true });
        document.addEventListener('keydown', sblocca);
    },

    carica() {
        try {
            const salvate = JSON.parse(localStorage.getItem(this.CHIAVE) || '{}');
            return Object.assign({}, this.predefinite, salvate);
        } catch (e) {
            return Object.assign({}, this.predefinite);
        }
    },

    salva() {
        try {
            localStorage.setItem(this.CHIAVE, JSON.stringify(this.impostazioni));
        } catch (e) { /* localStorage pieno o bloccato: valgono fino al ricaricamento */ }
    },

    /**
     * Si possono mostrare gli avvisi del sistema?
     * 'ok' | 'assente' (browser senza Notification) | 'non_sicuro' (http) |
     * 'bloccati' (permesso negato) | 'da_chiedere'
     */
    statoSistema() {
        if (!('Notification' in window)) return 'assente';
        if (!window.isSecureContext) return 'non_sicuro';
        if (Notification.permission === 'denied') return 'bloccati';
        if (Notification.permission === 'granted') return 'ok';
        return 'da_chiedere';
    },

    // ==================== controllo periodico ====================

    controlla(dati) {
        if (!dati || !Array.isArray(dati.emails)) return;
        const emails = dati.emails;
        const chiavi = emails.map(e => e.user + ':' + e.file);

        if (this.viste === null) {
            // Primo controllo: quello che c'è già non è "nuovo"
            this.viste = new Set(chiavi);
            return;
        }

        // Con più di 100 non lette l'elenco è tagliato: leggendone alcune, quelle
        // più vecchie rientrano in fondo. Sono nuove solo quelle sopra la prima
        // già vista (l'elenco è dalla più recente).
        let limite = emails.length;
        if (dati.truncated) {
            const primaVista = chiavi.findIndex(k => this.viste.has(k));
            if (primaVista >= 0) limite = primaVista;
        }

        const nuove = [];
        emails.forEach((e, i) => {
            if (i < limite && !this.viste.has(chiavi[i])) nuove.push(e);
        });
        chiavi.forEach(k => this.viste.add(k));
        if (this.viste.size > 5000) this.viste = new Set(chiavi);

        const daAnnunciare = this.segnaAvvisate(nuove);
        if (daAnnunciare.length) this.avvisa(daAnnunciare);
    },

    /** Toglie le email già annunciate da un'altra scheda e segna le altre. */
    segnaAvvisate(nuove) {
        if (!nuove.length) return [];
        let avvisate = {};
        try {
            avvisate = JSON.parse(localStorage.getItem(this.CHIAVE_AVVISATE) || '{}') || {};
        } catch (e) { avvisate = {}; }

        const adesso = Date.now();
        const scadenza = adesso - 2 * 24 * 3600 * 1000;
        Object.keys(avvisate).forEach(k => {
            if (avvisate[k] < scadenza) delete avvisate[k];
        });

        const restano = nuove.filter(e => !avvisate[e.user + ':' + e.file]);
        restano.forEach(e => { avvisate[e.user + ':' + e.file] = adesso; });
        try {
            localStorage.setItem(this.CHIAVE_AVVISATE, JSON.stringify(avvisate));
        } catch (e) { /* niente: al massimo un avviso doppio */ }
        return restano;
    },

    avvisa(nuove) {
        const imp = this.impostazioni;
        if (!imp.sistema && !imp.suono) return;

        if (imp.suono) this.suona();
        if (!imp.sistema) return;

        const inVista = document.visibilityState === 'visible' && document.hasFocus();
        if (inVista || this.statoSistema() !== 'ok') {
            if (typeof showToast === 'function') {
                const e = nuove[0];
                showToast(nuove.length === 1
                    ? `Nuova email da ${e.sender}: ${e.subject}`
                    : `${nuove.length} nuove email`, 'info');
            }
            return;
        }

        if (nuove.length <= 3) {
            nuove.forEach(e => this.mostra(
                e.sender,
                e.subject + (e.account_name ? `\n${e.account_name}` : ''),
                'pigreco-' + e.user + '-' + e.file,
                () => this.apri(e)
            ));
        } else {
            const righe = nuove.slice(0, 3).map(e => `${e.sender}: ${e.subject}`);
            righe.push(`… e altre ${nuove.length - 3}`);
            this.mostra(`${nuove.length} nuove email`, righe.join('\n'), 'pigreco-riepilogo',
                () => { if (typeof showNewEmails === 'function') showNewEmails(); });
        }
    },

    /** Avviso del sistema; false se il browser lo rifiuta (Android senza service worker). */
    mostra(titolo, testo, tag, alClic) {
        try {
            const n = new Notification(titolo, { body: testo, tag: tag, lang: 'it' });
            n.onclick = () => {
                window.focus();
                n.close();
                if (alClic) alClic();
            };
            return true;
        } catch (e) {
            return false;
        }
    },

    /** Apre l'email annunciata, come "Apri" nella finestra del 🔔. */
    apri(email) {
        if (typeof viewNewEmail === 'function') {
            viewNewEmail(email.user, email.file);
        }
    },

    // ==================== numero nella scheda ====================

    conteggio(n) {
        this.contatore = Math.max(0, parseInt(n, 10) || 0);
        this.aggiornaScheda();
    },

    aggiornaScheda() {
        const n = this.impostazioni && this.impostazioni.titolo ? this.contatore : 0;
        document.title = n > 0 ? `(${n > 999 ? '999+' : n}) ${this.titoloBase}` : this.titoloBase;
        this.disegnaIcona(n);
    },

    /** Icona della scheda: busta sul colore della webmail, pallino rosso col numero. */
    disegnaIcona(n) {
        if (!this.icona) {
            if (n === 0) return; // finché non serve resta l'icona del browser
            this.icona = document.createElement('link');
            this.icona.rel = 'icon';
            document.head.appendChild(this.icona);
        }
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        const accento = getComputedStyle(document.documentElement).getPropertyValue('--accento').trim() || '#8B4513';

        g.fillStyle = accento;
        g.beginPath();
        if (g.roundRect) g.roundRect(4, 12, 56, 40, 6); else g.rect(4, 12, 56, 40);
        g.fill();
        g.strokeStyle = '#fff';
        g.lineWidth = 4;
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(8, 17);
        g.lineTo(32, 36);
        g.lineTo(56, 17);
        g.stroke();

        if (n > 0) {
            const testo = n > 99 ? '99+' : String(n);
            g.fillStyle = '#d93025';
            g.beginPath();
            g.arc(44, 20, 20, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = '#fff';
            g.font = `bold ${testo.length > 2 ? 18 : 26}px sans-serif`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(testo, 44, 21);
        }
        this.icona.href = c.toDataURL('image/png');
    },

    // ==================== suono ====================

    contestoAudio() {
        const Contesto = window.AudioContext || window.webkitAudioContext;
        if (!Contesto) return null;
        if (!this.audio) this.audio = new Contesto();
        if (this.audio.state === 'suspended') this.audio.resume().catch(() => {});
        return this.audio;
    },

    suona() {
        const ctx = this.contestoAudio();
        if (!ctx || ctx.state !== 'running') return;
        const t = ctx.currentTime;
        [[880, 0], [660, 0.18]].forEach(([freq, ritardo]) => {
            const osc = ctx.createOscillator();
            const vol = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            vol.gain.setValueAtTime(0.0001, t + ritardo);
            vol.gain.exponentialRampToValueAtTime(0.25, t + ritardo + 0.02);
            vol.gain.exponentialRampToValueAtTime(0.0001, t + ritardo + 0.45);
            osc.connect(vol).connect(ctx.destination);
            osc.start(t + ritardo);
            osc.stop(t + ritardo + 0.5);
        });
    },

    // ==================== finestra Notifiche ====================

    apriFinestra() {
        document.getElementById('settingsMenu')?.classList.remove('show');
        const imp = this.impostazioni;
        document.getElementById('notificheTitolo').checked = !!imp.titolo;
        document.getElementById('notificheSuono').checked = !!imp.suono;
        document.getElementById('notificheSistema').checked = !!imp.sistema && this.statoSistema() === 'ok';
        this.mostraStato();
        document.getElementById('notificheModal').style.display = 'flex';
    },

    chiudiFinestra() {
        document.getElementById('notificheModal').style.display = 'none';
    },

    mostraStato() {
        const stato = this.statoSistema();
        const casella = document.getElementById('notificheSistema');
        const riga = document.getElementById('notificheStato');
        const testi = {
            assente: 'Questo browser non mostra avvisi sul desktop.',
            non_sicuro: `Il browser mostra gli avvisi solo se la webmail si apre con un indirizzo https:// (o sul server stesso). Adesso l'indirizzo è ${location.origin}: chiedi all'amministratore di attivare https. Il numero nella scheda e il suono funzionano lo stesso.`,
            bloccati: 'Hai bloccato gli avvisi per questo sito. Per riattivarli fai clic sul simbolo a sinistra dell\'indirizzo, alla voce Notifiche scegli "Consenti", poi ricarica la pagina.',
            da_chiedere: 'Spuntando la casella il browser ti chiede il permesso: rispondi "Consenti".',
            ok: 'Gli avvisi sono permessi. Compaiono anche con la webmail in un\'altra scheda o ridotta a icona, ma non a browser chiuso.',
        };
        casella.disabled = stato === 'assente' || stato === 'non_sicuro' || stato === 'bloccati';
        if (casella.disabled) casella.checked = false;
        riga.textContent = testi[stato];
        riga.classList.toggle('notifiche-stato-avviso', stato !== 'ok' && stato !== 'da_chiedere');
    },

    /** Spunta "Avvisi sul desktop": la richiesta del permesso deve partire dal clic. */
    async sceltaSistema(casella) {
        if (!casella.checked || this.statoSistema() !== 'da_chiedere') {
            this.mostraStato();
            return;
        }
        try {
            await Notification.requestPermission();
        } catch (e) { /* browser vecchi: risposta via callback, ignorata */ }
        casella.checked = this.statoSistema() === 'ok';
        this.mostraStato();
    },

    prova() {
        this.contestoAudio();
        const suono = document.getElementById('notificheSuono').checked;
        const sistema = document.getElementById('notificheSistema').checked;
        if (suono) {
            // il contesto appena creato parte dopo un attimo
            setTimeout(() => this.suona(), 60);
        }
        if (sistema && this.statoSistema() === 'ok') {
            const ok = this.mostra('PiGreco Posta', 'Così arriva l\'avviso di una nuova email.', 'pigreco-prova', null);
            if (!ok) {
                const riga = document.getElementById('notificheStato');
                riga.textContent = 'Il browser non ha mostrato l\'avviso: su telefono e tablet gli avvisi della webmail non sono disponibili.';
                riga.classList.add('notifiche-stato-avviso');
            }
        } else if (typeof showToast === 'function') {
            showToast(suono ? 'Prova del suono' : 'Spunta il suono o gli avvisi sul desktop per provarli', 'info');
        }
    },

    salvaFinestra() {
        this.impostazioni = {
            titolo: document.getElementById('notificheTitolo').checked,
            sistema: document.getElementById('notificheSistema').checked && this.statoSistema() === 'ok',
            suono: document.getElementById('notificheSuono').checked,
        };
        this.salva();
        if (this.impostazioni.suono) this.contestoAudio();
        this.aggiornaScheda();
        this.chiudiFinestra();
        if (typeof showToast === 'function') showToast('Notifiche salvate', 'success');
    },
};

NotificheEmail.inizia();
