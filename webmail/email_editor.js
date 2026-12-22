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
 * email_editor.js - Editor HTML WYSIWYG per composizione email
 * Compatibile con tutti i client email (Gmail, Outlook, Apple Mail, ecc.)
 * Genera HTML pulito e ben strutturato con <div> per paragrafi
 */

// ==================== VARIABILI GLOBALI ====================
let emailEditor = null;
let editorContent = '';

// ==================== INIZIALIZZAZIONE EDITOR ====================
/**
 * Inizializza l'editor HTML nel composer
 */
function initEmailEditor() {
    // Trova il container dell'editor
    const editorContainer = document.getElementById('emailEditorContainer');
    if (!editorContainer) {
        return;
    }
    
    // Crea struttura HTML dell'editor
    editorContainer.innerHTML = `
        <!-- Toolbar di formattazione -->
        <div id="editorToolbar" class="editor-toolbar">
            <button type="button" class="toolbar-btn" onclick="editorCommand('bold')" title="Grassetto">
                <i class="fas fa-bold"></i>
            </button>
            <button type="button" class="toolbar-btn" onclick="editorCommand('italic')" title="Corsivo">
                <i class="fas fa-italic"></i>
            </button>
            <button type="button" class="toolbar-btn" onclick="editorCommand('underline')" title="Sottolineato">
                <i class="fas fa-underline"></i>
            </button>
            <button type="button" class="toolbar-btn" onclick="editorCommand('strikeThrough')" title="Barrato">
                <i class="fas fa-strikethrough"></i>
            </button>
            <div class="toolbar-separator"></div>
            <button type="button" class="toolbar-btn" onclick="editorCommand('insertUnorderedList')" title="Elenco puntato">
                <i class="fas fa-list-ul"></i>
            </button>
            <button type="button" class="toolbar-btn" onclick="editorCommand('insertOrderedList')" title="Elenco numerato">
                <i class="fas fa-list-ol"></i>
            </button>
            <div class="toolbar-separator"></div>
            <button type="button" class="toolbar-btn" onclick="editorCommand('justifyLeft')" title="Allinea a sinistra">
                <i class="fas fa-align-left"></i>
            </button>
            <button type="button" class="toolbar-btn" onclick="editorCommand('justifyCenter')" title="Centra">
                <i class="fas fa-align-center"></i>
            </button>
            <button type="button" class="toolbar-btn" onclick="editorCommand('justifyRight')" title="Allinea a destra">
                <i class="fas fa-align-right"></i>
            </button>
            <div class="toolbar-separator"></div>
            <button type="button" class="toolbar-btn" onclick="insertLink()" title="Inserisci link">
                <i class="fas fa-link"></i>
            </button>
            <button type="button" class="toolbar-btn" onclick="insertImage()" title="Inserisci immagine">
                <i class="fas fa-image"></i>
            </button>
            <div class="toolbar-separator"></div>
            <button type="button" class="toolbar-btn" onclick="clearFormatting()" title="Cancella formattazione">
                <i class="fas fa-eraser"></i>
            </button>
        </div>
        
        <!-- Editor contenteditable -->
        <div id="emailEditor" class="email-editor" contenteditable="true" spellcheck="true" lang="it" placeholder="Scrivi il tuo messaggio qui...">
            <div><br></div>
        </div>
        
        <!-- Hidden textarea per compatibilità con FormData -->
        <textarea id="composeBody" name="body" style="display:none;"></textarea>
    `;
    
    // Inizializza l'editor
    emailEditor = document.getElementById('emailEditor');
    if (emailEditor) {
        // Eventi per aggiornare il textarea nascosto
        emailEditor.addEventListener('input', updateHiddenTextarea);
        emailEditor.addEventListener('keyup', updateHiddenTextarea);
        emailEditor.addEventListener('paste', function(e) {
            incollaPulito(e);
            setTimeout(updateHiddenTextarea, 10);
        });
        
        // Focus sull'editor
        emailEditor.focus();
    }
}

/** true se si scrive nell'editor (non nel riquadro di solo testo delle risposte a email senza HTML) */
function editorInUso() {
    return !!emailEditor && emailEditor.style.display !== 'none';
}

/** Formato scelto: true = Testo (is_html = 0) */
function formatoTesto() {
    return document.getElementById('composeIsHtml')?.value === '0';
}

/**
 * Il contenuto dell'editor come testo semplice, con gli a capo come si vedono
 * (firma compresa, senza immagini): è il corpo delle email in formato Testo.
 * innerText tiene conto di <br>, blocchi e <pre> solo su un elemento
 * visualizzato: la copia va nella pagina, fuori dallo schermo, per un attimo.
 */
function testoDaEditor() {
    if (!emailEditor) return '';
    const copia = emailEditor.cloneNode(true);
    copia.removeAttribute('id');
    copia.removeAttribute('contenteditable');
    copia.style.cssText = 'position:absolute;left:-10000px;top:0;width:700px;white-space:normal;display:block;';
    document.body.appendChild(copia);
    const testo = copia.innerText || copia.textContent || '';
    copia.remove();
    return testo.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Aggiorna il textarea nascosto con il contenuto dell'editor: HTML, o testo
 * semplice se il formato è Testo. Se si scrive nel riquadro di solo testo
 * (editor nascosto) il textarea è quello che l'utente vede: non si tocca.
 */
function updateHiddenTextarea() {
    if (!emailEditor) return;
    
    const textarea = document.getElementById('composeBody');
    if (!textarea) return;
    if (!editorInUso()) return;
    if (formatoTesto()) {
        textarea.value = testoDaEditor();
        editorContent = textarea.value;
        return;
    }
    
    // Ottieni HTML pulito e compatibile con email
    const cleanHtml = getCleanEmailHtml();
    textarea.value = cleanHtml;
    
    editorContent = cleanHtml;
}

/**
 * Ottieni HTML pulito e compatibile con client email
 */
function getCleanEmailHtml() {
    if (!emailEditor) return '';
    
    // Clona l'editor per pulizia
    const clone = emailEditor.cloneNode(true);

    // La firma (firme.js, blocco [data-firma]) è già HTML per le email, con
    // stili e tabelle che cleanHtmlForEmail toglierebbe: resta com'è, al suo posto.
    const firme = [];
    clone.querySelectorAll('[data-firma]').forEach((blocco) => {
        blocco.removeAttribute('contenteditable');
        blocco.removeAttribute('class');
        blocco.removeAttribute('title');
        firme.push(blocco.outerHTML);
        blocco.replaceWith(document.createTextNode(`\u0001FIRMA${firme.length - 1}\u0001`));
    });

    // Pulisci HTML per compatibilità email
    let cleanHtml = cleanHtmlForEmail(clone.innerHTML);
    firme.forEach((html, i) => { cleanHtml = cleanHtml.replace(`\u0001FIRMA${i}\u0001`, () => html); });
    return cleanHtml;
}

/**
 * Pulisci HTML per compatibilità con client email
 */
function cleanHtmlForEmail(html) {
    // Rimuovi spazi bianchi multipli
    html = html.replace(/\s+/g, ' ');
    html = html.replace(/>\s+</g, '><');
    
    // Converti <p> in <div> (meglio supportato da client email)
    html = html.replace(/<p>/g, '<div>');
    html = html.replace(/<\/p>/g, '</div>');
    
    // Rimuovi classi e stili inline non necessari
    html = html.replace(/class="[^"]*"/g, '');
    html = html.replace(/style="[^"]*"/g, '');
    
    // Aggiungi container principale con stili inline (per compatibilità email)
    html = `
    <div style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #333;">
        ${html}
    </div>
    `;
    
    // Rimuovi div vuoti
    html = html.replace(/<div><br><\/div>/g, '');
    html = html.replace(/<div>\s*<\/div>/g, '');
    
    // Aggiungi <br> per compatibilità
    html = html.replace(/\n/g, '<br>');
    
    return html.trim();
}

// ==================== INCOLLA ====================
const INCOLLA_TAG = ['div', 'p', 'br', 'hr', 'span', 'font', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del',
    'sub', 'sup', 'a', 'img', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th'];
const INCOLLA_ATTR = ['href', 'src', 'alt', 'width', 'height', 'border', 'cellpadding', 'cellspacing',
    'colspan', 'rowspan', 'align', 'valign', 'start', 'style'];
const INCOLLA_BLOCCHI = 'div,p,ul,ol,li,blockquote,pre,h1,h2,h3,h4,h5,h6,table,hr';

/**
 * Incolla da Word, LibreOffice, PDF, pagine web: gli stili del documento
 * (interlinea fissa, posizioni assolute, margini negativi...) facevano
 * sovrapporre le righe. Restano testo, grassetto/corsivo/sottolineato/barrato,
 * elenchi, link, tabelle e immagini: quello che cleanHtmlForEmail spedisce.
 * Senza HTML negli appunti (o senza DOMPurify) incolla il browser.
 */
function incollaPulito(e) {
    const html = e.clipboardData ? e.clipboardData.getData('text/html') : '';
    if (!html || typeof DOMPurify === 'undefined') return;
    const pulito = pulisciIncollato(html);
    if (!pulito) return;
    e.preventDefault();
    document.execCommand('insertHTML', false, pulito);
}

/** HTML degli appunti senza gli stili del documento di partenza ('' se non resta niente). */
function pulisciIncollato(html) {
    const corpo = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: INCOLLA_TAG, ALLOWED_ATTR: INCOLLA_ATTR, ALLOW_DATA_ATTR: false, RETURN_DOM: true
    });

    corpo.querySelectorAll('[style]').forEach(el => {
        if (el.style.display === 'none') el.remove();
    });

    // Immagini locali del documento (file:///...): chi riceve non le vedrebbe
    corpo.querySelectorAll('img').forEach(img => {
        if (!/^(https?:|data:image\/)/i.test(img.getAttribute('src') || '')) img.remove();
    });

    // Con white-space: pre* gli a capo del testo si vedono: diventano <br>
    const testi = [];
    const giro = document.createTreeWalker(corpo, NodeFilter.SHOW_TEXT);
    while (giro.nextNode()) testi.push(giro.currentNode);
    testi.forEach(t => {
        if (!t.data.includes('\n') || !t.data.trim() || t.parentElement.closest('pre')) return;
        let el = t.parentElement;
        while (el && !/white-space/.test(el.getAttribute('style') || '')) el = el.parentElement;
        if (!el || !/white-space(-collapse)?\s*:\s*(pre|break-spaces)/i.test(el.getAttribute('style'))) return;
        const righe = document.createDocumentFragment();
        t.data.split(/\r?\n/).forEach((riga, i) => {
            if (i) righe.appendChild(document.createElement('br'));
            righe.appendChild(document.createTextNode(riga));
        });
        t.replaceWith(righe);
    });

    // Grassetto, corsivo... scritti come stile diventano tag; poi via ogni stile
    corpo.querySelectorAll('[style]').forEach(el => {
        const st = el.style;
        const peso = st.fontWeight;
        const riga = `${st.textDecoration} ${st.textDecorationLine}`;
        const tag = [];
        if (!el.querySelector(INCOLLA_BLOCCHI)) {
            if (peso === 'bold' || peso === 'bolder' || parseInt(peso, 10) >= 600) tag.push('b');
            if (/italic|oblique/.test(st.fontStyle)) tag.push('i');
            if (/underline/.test(riga) && el.tagName !== 'A') tag.push('u');
            if (/line-through/.test(riga)) tag.push('s');
        }
        if (el.textContent.trim()) {
            tag.forEach(nome => {
                const nuovo = document.createElement(nome);
                nuovo.append(...el.childNodes);
                el.appendChild(nuovo);
            });
        }
        // Google Documenti avvolge tutto in <b style="font-weight:normal">
        if (/^(B|STRONG)$/.test(el.tagName) && (peso === 'normal' || parseInt(peso, 10) < 600)) {
            el.replaceWith(...el.childNodes);
            return;
        }
        el.removeAttribute('style');
    });

    corpo.querySelectorAll('span, font').forEach(el => el.replaceWith(...el.childNodes));
    corpo.querySelectorAll('p').forEach(p => {
        const div = document.createElement('div');
        if (p.getAttribute('align')) div.setAttribute('align', p.getAttribute('align'));
        div.append(...p.childNodes);
        p.replaceWith(div);
    });

    return corpo.textContent.trim() || corpo.querySelector('img, table, hr') ? corpo.innerHTML.trim() : '';
}

// ==================== COMANDI EDITOR ====================
/**
 * Esegui comando di formattazione sull'editor
 */
function editorCommand(command, value = null) {
    if (!emailEditor) return;
    
    document.execCommand(command, false, value);
    emailEditor.focus();
    updateHiddenTextarea();
}

/**
 * Inserisci link
 */
function insertLink() {
    if (!emailEditor) return;
    
    const url = prompt('Inserisci URL:');
    if (url) {
        const text = prompt('Testo del link (lascia vuoto per usare l\'URL):', url);
        const linkText = text || url;
        
        const linkHtml = `<a href="${url}" style="color: #0066cc; text-decoration: underline;">${linkText}</a>`;
        document.execCommand('insertHTML', false, linkHtml);
        emailEditor.focus();
        updateHiddenTextarea();
    }
}

/**
 * Inserisci immagine
 */
function insertImage() {
    if (!emailEditor) return;
    
    const url = prompt('Inserisci URL dell\'immagine:');
    if (url) {
        const alt = prompt('Testo alternativo (alt):', 'Immagine');
        const width = prompt('Larghezza (px, lascia vuoto per auto):', '');
        
        let imgHtml = `<img src="${url}" alt="${alt}"`;
        if (width) imgHtml += ` width="${width}"`;
        imgHtml += ` style="max-width: 100%; height: auto;" border="0">`;
        
        document.execCommand('insertHTML', false, imgHtml);
        emailEditor.focus();
        updateHiddenTextarea();
    }
}

/**
 * Cancella formattazione
 */
function clearFormatting() {
    if (!emailEditor) return;
    
    if (confirm('Cancellare tutta la formattazione? Il testo rimarrà ma perderà stili e formattazione.')) {
        // La firma resta com'è: si cambia o si toglie dalla scelta "Firma"
        const copia = emailEditor.cloneNode(true);
        const firme = Array.from(copia.querySelectorAll('[data-firma]'));
        firme.forEach(f => f.remove());
        const textOnly = copia.textContent || copia.innerText;
        emailEditor.innerHTML = `<div>${escapeHtml(textOnly).replace(/\n/g, '<br>')}</div>`;
        firme.forEach(f => emailEditor.appendChild(f));
        emailEditor.focus();
        updateHiddenTextarea();
    }
}

// ==================== INIZIALIZZAZIONE AUTOMATICA ====================
document.addEventListener('DOMContentLoaded', function() {
    // Inizializza automaticamente se il container esiste
    if (document.getElementById('emailEditorContainer')) {
        initEmailEditor();
    }
});
