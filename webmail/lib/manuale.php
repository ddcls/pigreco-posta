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
 * Dove si trova il PDF del manuale (manuale/manuale.pdf accanto a webmail/),
 * oppure null se non c'è: la voce "Manuale" del menu utente si vede solo se
 * il file esiste (webmail installata da sola senza la cartella manuale/).
 */
function percorsoManuale(): ?string
{
    $file = dirname(__DIR__, 2) . '/manuale/manuale.pdf';
    return is_file($file) && is_readable($file) ? $file : null;
}
