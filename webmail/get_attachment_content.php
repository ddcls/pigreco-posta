<?php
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
 * get_attachment_content.php - Contenuto di un allegato (download o anteprima).
 *
 * Parametri GET:
 * - account_id (o "user"): id dell'account email
 * - file (o "uid"): UID IMAP del messaggio
 * - index: indice allegato (0-based, come in get_email_detail.php)
 * - folder: inbox | sent | draft | junk | trash | imap:<nome cartella>
 * - disposition: "attachment" per forzare il download, altrimenti anteprima
 * - confermato: "1" quando l'utente ha letto l'avviso (allegati "attenzione" e "sospetto", altrimenti 409)
 * Gli allegati bloccati rispondono 403 (lib/SicurezzaAllegati.php).
 */

require_once __DIR__ . '/check_auth.php';
require_once __DIR__ . '/lib/MailboxService.php';
require_once __DIR__ . '/lib/AllegatoRichiesto.php';

function attachmentError($message, $code) {
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    die($message);
}

$attachment = allegatoRichiesto('attachmentError');
if (SicurezzaAllegati::daConfermare($attachment) && requestParam(['confermato']) !== '1') {
    // La pagina chiede conferma prima (allegati-sicurezza.js): qui arriva solo chi la salta
    attachmentError('Allegato da aprire con attenzione. ' . SicurezzaAllegati::spiega($attachment), 409);
}
$content = $attachment['contenuto'];
$filename = $attachment['nome'];
$contentType = $attachment['tipo'] ?: 'application/octet-stream';
$disposition = requestParam(['disposition']) === 'attachment' ? 'attachment' : 'inline';

if ($disposition === 'inline') {
    // Anteprima solo per tipi che il browser mostra senza eseguire codice.
    // HTML, SVG e qualsiasi altro tipo vengono scaricati: aperti inline
    // girerebbero con i permessi della webmail (XSS).
    $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
    $safeInline = [
        'pdf' => 'application/pdf',
        'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg',
        'png' => 'image/png', 'gif' => 'image/gif',
        'bmp' => 'image/bmp', 'webp' => 'image/webp',
        'txt' => 'text/plain; charset=utf-8',
    ];
    if (isset($safeInline[$ext])) {
        $contentType = $safeInline[$ext];
    } else {
        $disposition = 'attachment';
    }
}

$asciiName = preg_replace('/[^\x20-\x7E]|["\\\\]/', '_', $filename);
header('Content-Type: ' . $contentType);
header('Content-Length: ' . strlen($content));
header('Content-Disposition: ' . $disposition . '; filename="' . $asciiName . '"; filename*=UTF-8\'\'' . rawurlencode($filename));
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');

echo $content;
exit;
