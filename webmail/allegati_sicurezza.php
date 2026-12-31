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
 * allegati_sicurezza.php - Sblocco degli allegati bloccati (lib/SicurezzaAllegati.php,
 * allegati-sicurezza.js). Solo amministratore, solo POST.
 *
 *   azione=sblocca  account_id, file (uid), folder, index, sha256 (del file visto dall'amministratore),
 *                   conferma=SBLOCCA
 *   azione=riblocca id
 *   azione=registro → {success, righe}
 */

require_once __DIR__ . '/check_auth.php';
require_once __DIR__ . '/lib/MailboxService.php';
require_once __DIR__ . '/lib/AllegatoRichiesto.php';

header('Content-Type: application/json; charset=utf-8');

function sicurezzaErrore(string $messaggio, int $codice): never {
    http_response_code($codice);
    echo json_encode(['success' => false, 'error' => $messaggio], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sicurezzaErrore('Metodo non consentito. Usare POST.', 405);
}
if (!isAdmin()) {
    sicurezzaErrore("Solo l'amministratore può sbloccare un allegato", 403);
}

$utenteId = (int)($_SESSION['user_id'] ?? 0);
$utente = (string)($_SESSION['username'] ?? '');

try {
    switch (requestParam(['azione'])) {
        case 'sblocca':
            if (requestParam(['conferma']) !== 'SBLOCCA') {
                sicurezzaErrore('Per sbloccare scrivi SBLOCCA', 400);
            }
            $allegato = allegatoRichiesto('sicurezzaErrore', false);
            if (!hash_equals($allegato['controllo']['sha256'] ?? '', requestParam(['sha256']))) {
                sicurezzaErrore('L\'email è cambiata: riaprila e riprova', 409);
            }
            if (!SicurezzaAllegati::bloccato($allegato)) {
                sicurezzaErrore('Questo allegato non è bloccato', 409);
            }
            SicurezzaAllegati::sblocca($allegato, (int)getAuthorizedAccountId(requestParam(['account_id', 'user'])),
                $allegato['mittente'], $allegato['oggetto'], $utenteId, $utente);
            echo json_encode(['success' => true]);
            break;
        case 'riblocca':
            if (!SicurezzaAllegati::riblocca((int)requestParam(['id']), $utente)) {
                sicurezzaErrore('Questo file è già bloccato', 409);
            }
            echo json_encode(['success' => true]);
            break;
        case 'registro':
            echo json_encode(['success' => true, 'righe' => SicurezzaAllegati::registro()],
                JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
            break;
        default:
            sicurezzaErrore('Azione non valida', 400);
    }
} catch (Throwable $e) {
    error_log('allegati_sicurezza.php: ' . $e->getMessage());
    sicurezzaErrore('Operazione non riuscita', 500);
}
