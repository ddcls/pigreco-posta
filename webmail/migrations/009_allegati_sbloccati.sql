-- PiGreco Posta
-- Copyright (C) 2026 Criscione Enzo
-- SPDX-License-Identifier: AGPL-3.0-or-later
--
-- Questo programma è software libero: puoi ridistribuirlo e/o modificarlo
-- secondo i termini della GNU Affero General Public License come pubblicata
-- dalla Free Software Foundation, versione 3 della licenza o (a tua scelta)
-- qualsiasi versione successiva.
--
-- Questo programma è distribuito nella speranza che sia utile, ma SENZA
-- ALCUNA GARANZIA; senza neppure la garanzia implicita di COMMERCIABILITÀ
-- o di IDONEITÀ PER UN PARTICOLARE SCOPO. Vedi la GNU Affero General
-- Public License per i dettagli.
--
-- Dovresti aver ricevuto una copia della GNU Affero General Public License
-- insieme a questo programma (file LICENSE). In caso contrario, vedi
-- <https://www.gnu.org/licenses/>.

-- Allegati pericolosi sbloccati dall'amministratore (lib/SicurezzaAllegati.php,
-- allegati_sicurezza.php): vale per il file (SHA-256). Le righe non si
-- cancellano: sono il registro di chi ha sbloccato che cosa e quando.
-- Importa con: mysql -u root -p webmail_digitale < migrations/009_allegati_sbloccati.sql
-- Nel container docker "webmail" viene applicata da sola all'avvio.

CREATE TABLE IF NOT EXISTS `allegati_sbloccati` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `sha256` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `nome` varchar(255) NOT NULL,
  `motivi` varchar(1000) NOT NULL DEFAULT '',
  `account_id` int(11) DEFAULT NULL COMMENT 'Casella da cui è stato sbloccato',
  `mittente` varchar(255) NOT NULL DEFAULT '',
  `oggetto` varchar(255) NOT NULL DEFAULT '',
  `sbloccato_da` int(11) DEFAULT NULL,
  `utente` varchar(50) NOT NULL COMMENT 'Nome utente, resta anche se l''utente viene eliminato',
  `sbloccato_il` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `ribloccato_il` datetime DEFAULT NULL COMMENT 'NULL = sbloccato',
  `ribloccato_utente` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_sha256` (`sha256`),
  CONSTRAINT `fk_as_account` FOREIGN KEY (`account_id`) REFERENCES `mail_accounts` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_as_utente` FOREIGN KEY (`sbloccato_da`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
