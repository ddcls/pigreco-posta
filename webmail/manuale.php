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
 * manuale.php - Il manuale di PiGreco Posta (manuale/manuale.pdf), da leggere
 * nel browser: voce "Manuale" del menu utente, per ogni utente della webmail.
 *
 * Il PDF sta nella cartella manuale/ accanto a webmail/: nel container è
 * montata in sola lettura in /var/www/manuale (docker-compose.yml), in
 * un'installazione senza Docker è la stessa cartella del codice. "?scarica=1"
 * lo fa scaricare invece di aprirlo.
 */

require_once __DIR__ . '/check_auth.php';
require_once __DIR__ . '/lib/manuale.php';

$file = percorsoManuale();
if ($file === null) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo "Il manuale non è installato su questo server (manca manuale/manuale.pdf).\n";
    exit;
}

$scarica = ($_GET['scarica'] ?? '') === '1';
header('Content-Type: application/pdf');
header('Content-Length: ' . filesize($file));
header('Content-Disposition: ' . ($scarica ? 'attachment' : 'inline') . '; filename="manuale-pigreco-posta.pdf"');
header('Cache-Control: private, max-age=3600');
readfile($file);
