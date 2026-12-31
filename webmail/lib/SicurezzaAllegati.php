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

require_once __DIR__ . '/../config/db_config.php';

/**
 * Allegati pericolosi: che cosa si può fare con un allegato, dopo l'esame di
 * controllo_allegati.py (campo "controllo" di ogni allegato di parseRawEmail())
 * e gli sblocchi dell'amministratore (tabella allegati_sbloccati).
 *
 * Livelli: bloccato (non esce dalla webmail), sospetto e attenzione (serve la
 * conferma di chi lo apre), normale. Lo sblocco vale per il file (SHA-256),
 * in qualunque email si trovi, e lo porta da "bloccato" ad "attenzione".
 */
final class SicurezzaAllegati
{
    private const LIVELLI = ['normale', 'attenzione', 'sospetto', 'bloccato'];

    /** Aggiorna il campo "controllo" degli allegati con gli sblocchi. */
    public static function applica(array $allegati): array
    {
        $bloccati = [];
        foreach ($allegati as &$a) {
            $c = $a['controllo'] ?? null;
            if (!is_array($c) || !in_array($c['livello'] ?? '', self::LIVELLI, true)) {
                // Senza esito non è "normale": non è stato controllato
                $c = ['livello' => 'attenzione', 'motivi' => ['non controllato'], 'non_controllato' => true];
            }
            $a['controllo'] = $c;
            if ($c['livello'] === 'bloccato' && !empty($c['sha256'])) {
                $bloccati[$c['sha256']] = true;
            }
        }
        unset($a);
        if (!$bloccati) {
            return $allegati;
        }
        $sbloccati = self::sbloccati(array_keys($bloccati));
        foreach ($allegati as &$a) {
            if ($a['controllo']['livello'] === 'bloccato' && isset($sbloccati[$a['controllo']['sha256'] ?? ''])) {
                $a['controllo']['livello'] = 'attenzione';
                $a['controllo']['sbloccato'] = $sbloccati[$a['controllo']['sha256']];
            }
        }
        unset($a);
        return $allegati;
    }

    public static function bloccato(array $allegato): bool
    {
        return ($allegato['controllo']['livello'] ?? '') === 'bloccato';
    }

    public static function daConfermare(array $allegato): bool
    {
        return in_array($allegato['controllo']['livello'] ?? '', ['attenzione', 'sospetto'], true);
    }

    /** "nome: motivo; motivo", per i messaggi. */
    public static function spiega(array $allegato): string
    {
        $motivi = implode('; ', $allegato['controllo']['motivi'] ?? []);
        return ($allegato['filename'] ?? 'allegato') . ($motivi !== '' ? ': ' . $motivi : '');
    }

    /** @return array<string, array{da:string, il:string}> per SHA-256 */
    private static function sbloccati(array $impronte): array
    {
        try {
            $conn = getDBConnection();
            $segni = implode(',', array_fill(0, count($impronte), '?'));
            $stmt = $conn->prepare("SELECT sha256, utente, DATE_FORMAT(sbloccato_il, '%d/%m/%Y %H:%i') AS il
                FROM allegati_sbloccati WHERE ribloccato_il IS NULL AND sha256 IN ($segni)");
            $stmt->bind_param(str_repeat('s', count($impronte)), ...$impronte);
            $stmt->execute();
            $esito = [];
            foreach ($stmt->get_result() as $r) {
                $esito[$r['sha256']] = ['da' => $r['utente'], 'il' => $r['il']];
            }
            $stmt->close();
            return $esito;
        } catch (Throwable $e) {
            // Registro non leggibile: resta bloccato
            error_log('SicurezzaAllegati: ' . $e->getMessage());
            return [];
        }
    }

    public static function sblocca(array $allegato, int $accountId, string $mittente, string $oggetto, int $utenteId, string $utente): void
    {
        $c = $allegato['controllo'];
        if (self::sbloccati([$c['sha256']])) {
            return;
        }
        $nome = mb_substr((string)$allegato['filename'], 0, 255);
        $motivi = mb_substr(implode('; ', $c['motivi']), 0, 1000);
        $mittente = mb_substr($mittente, 0, 255);
        $oggetto = mb_substr($oggetto, 0, 255);
        $stmt = getDBConnection()->prepare('INSERT INTO allegati_sbloccati
            (sha256, nome, motivi, account_id, mittente, oggetto, sbloccato_da, utente) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $stmt->bind_param('sssissis', $c['sha256'], $nome, $motivi, $accountId, $mittente, $oggetto, $utenteId, $utente);
        self::esegui($stmt);
        $stmt->close();
    }

    /** mysqli qui non lancia eccezioni (config/db_config.php): uno sblocco non registrato è un errore. */
    private static function esegui(mysqli_stmt $stmt): void
    {
        if (!$stmt->execute()) {
            throw new RuntimeException($stmt->error);
        }
    }

    /** Torna bloccato; la riga resta come registro. */
    public static function riblocca(int $id, string $utente): bool
    {
        $stmt = getDBConnection()->prepare('UPDATE allegati_sbloccati SET ribloccato_il = NOW(), ribloccato_utente = ?
            WHERE id = ? AND ribloccato_il IS NULL');
        $stmt->bind_param('si', $utente, $id);
        self::esegui($stmt);
        $fatto = $stmt->affected_rows > 0;
        $stmt->close();
        return $fatto;
    }

    /** Registro degli sblocchi, dal più recente. */
    public static function registro(): array
    {
        return getDBConnection()->query("SELECT s.id, s.nome, s.motivi, s.mittente, s.oggetto, s.utente, a.email AS casella,
                DATE_FORMAT(s.sbloccato_il, '%d/%m/%Y %H:%i') AS sbloccato_il,
                DATE_FORMAT(s.ribloccato_il, '%d/%m/%Y %H:%i') AS ribloccato_il, s.ribloccato_utente
            FROM allegati_sbloccati s LEFT JOIN mail_accounts a ON a.id = s.account_id
            ORDER BY s.id DESC LIMIT 500")->fetch_all(MYSQLI_ASSOC);
    }
}
