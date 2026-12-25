import redisService, {REDIS_KEYS} from './redis.service.js';

// Season-State des Ping-Pong-Features: die Punkte laufen monatsweise, am Monatswechsel wird
// abgerechnet (Champion-Rolle + Ruhmeshallen-Eintrag), danach werden die Scores zurückgesetzt.
// Enthält den Season-State und die Keys des laufenden Spielbetriebs; die Spiel- und
// Anzeigelogik liegt in pingPong.handler.ts (Duelle) und pingPongSeason.handler.ts (Abrechnung).
// Dokumentiert in docs/datenhaltung.md.

// Keys des laufenden Spielbetriebs. Das Format von `score`/`highscore` ist aus Legacy-Gründen
// festgelegt (`<userId>PING_PONG` bzw. das Sorted Set `PING_PONG`) - eine Änderung würde alle
// bestehenden Punktestände verwaisen lassen. Der Score liegt bewusst DOPPELT (Einzelkey je User
// und Sorted Set); wer ihn schreibt, muss beide Orte bedienen, wer ihn löscht (Season-Reset)
// ebenfalls. Hier statt im Handler, weil sich Duell- und Season-Handler dieselben Keys teilen.
export const PING_PONG_KEYS = {
    score: (userId: string) => userId + REDIS_KEYS.PING_PONG,
    highscore: REDIS_KEYS.PING_PONG,
    cooldown: (userId: string) => `PING_PONG:COOLDOWN:${userId}`,
    serie: (userId: string) => `PING_PONG:SERIE:${userId}`,
    rekord: (userId: string) => `PING_PONG:REKORD:${userId}`,
    // Das Spiegelbild von serie/rekord für Niederlagen in Folge.
    pechstraehne: (userId: string) => `PING_PONG:PECHSTRAEHNE:${userId}`,
    pechRekord: (userId: string) => `PING_PONG:PECHREKORD:${userId}`,
    // Kurzlebiger Lock je Spiel-Nachricht, für alle Spielarten: ein Doppelklick (oder beim Doppel
    // zwei gleichzeitige Klicks) darf nur EIN Spiel austragen. Siehe spieleEinmal.
    spielStart: (messageId: string) => `PING_PONG:SPIEL_START:${messageId}`,
    // Sorted Set der offenen Rundlauf-Lobbys für /pingpong rundlaeufe: Wert "guildId:channelId:messageId",
    // Score = Eröffnungszeitpunkt (ms). Nur ein Wegweiser - der Zustand der Runde bleibt in der Nachricht.
    rundlaufOffen: "PING_PONG:RUNDLAUF_OFFEN",
};

export interface RuhmeshalleEintrag {
    monat: string;   // YYYY-MM
    userId: string;
    punkte: number;
}

const KEYS = {
    // Zuletzt abgerechneter Monat als YYYY-MM. Fehlt er, wurde noch nie abgerechnet - dann setzt
    // rechneSeasonAb ihn ohne Abrechnung auf den laufenden Monat (kein Überraschungs-Reset beim
    // ersten Deploy).
    lastSeason: 'PING_PONG:LAST_SEASON',
    // Hash: Feld = YYYY-MM, Wert = JSON {userId, punkte}. Bewusst nur die ID - der Name wird zur
    // Anzeigezeit aufgelöst, kein eingefrorener Anzeigename.
    ruhmeshalle: 'PING_PONG:RUHMESHALLE',
    // Rolle des amtierenden Champions (über /config gesetzt, optional).
    championRolle: 'PING_PONG:CHAMPION_ROLE',
    // Die persönlichen Serien-Rekorde nochmal als Sorted Set. Quelle bleibt der Einzelkey
    // PING_PONG_KEYS.rekord (den liest das Duell), hier liegen sie nur ranglistenfähig - über
    // Einzelkeys ließe sich nicht sortieren, ohne per SCAN über den halben Keyspace zu laufen.
    // Anders als der Score wird das hier vom Season-Reset NIE angefasst: ein Rekord ist eine
    // persönliche Bestmarke, keine Saisonleistung.
    rekordBestenliste: 'PING_PONG:REKORD_HIGHSCORE',
    // Dasselbe für die längsten Pechsträhnen - ebenfalls nie vom Season-Reset angefasst.
    pechRekordBestenliste: 'PING_PONG:PECHREKORD_HIGHSCORE',
    // Kanal für Ping-Pong-Posts (über /config, optional). Bisher postet nur der Adventskalender
    // (src/adventskalender/) dort; der Kanal gehört trotzdem zu Ping-Pong, nicht zum Kalender.
    kanal: 'PING_PONG:KANAL',
    // Set je Person: die IDs der freigeschalteten Erfolge (pingPongErfolge.handler.ts). Nie vom
    // Season-Reset angefasst - ein Erfolg ist einmal verdient.
    erfolge: (userId: string) => `PING_PONG:ERFOLGE:${userId}`,
    // Set je Person: mit welchen Aktionen sie je ein Taktikduell gewonnen hat (für "Taktikfuchs").
    taktikSiege: (userId: string) => `PING_PONG:TAKTIKSIEGE:${userId}`,
    // Set je Person: die Seasons (Monatsschlüssel), in denen sie 100 Punkte erreicht hat (für
    // "Wiederholungstäter"). Punktestände stehen nicht im Spielprotokoll, deshalb ein eigenes Set.
    seasonsUeber100: (userId: string) => `PING_PONG:SEASONS_100:${userId}`,
};

// Die Warteschlange (warteschlange.service) für alles, was Punkte liest und zurückschreibt: die Auswertung
// aller Spielarten (spieleEinmal), schreibeGut und der Season-Reset. Der Score wird gelesen, verrechnet
// und gesetzt (Untergrenze 0, Adventsregeln), zwei gleichzeitige Buchungen verlören sonst eine.
export const PUNKTE_SCHLANGE = 'pingpong-punkte';

class PingPongService {
    async getLastSeason(): Promise<string | null> {
        return redisService.get(KEYS.lastSeason);
    }

    async setLastSeason(monat: string): Promise<void> {
        await redisService.set(KEYS.lastSeason, monat);
    }

    async getChampionRole(): Promise<string | null> {
        return redisService.get(KEYS.championRolle);
    }

    async setChampionRole(rolleId: string): Promise<void> {
        await redisService.set(KEYS.championRolle, rolleId);
    }

    async removeChampionRole(): Promise<void> {
        await redisService.delete(KEYS.championRolle);
    }

    async getKanal(): Promise<string | null> {
        return redisService.get(KEYS.kanal);
    }

    async setKanal(kanalId: string): Promise<void> {
        await redisService.set(KEYS.kanal, kanalId);
    }

    async removeKanal(): Promise<void> {
        await redisService.delete(KEYS.kanal);
    }

    // Trägt den Champion eines Monats ein - aber nur, wenn für diesen Monat noch keiner feststeht.
    // Der Rückgabewert sagt, ob geschrieben wurde. Grund für den Schutz: bricht die Abrechnung
    // zwischen Eintrag und Reset ab, läuft sie eine Minute später erneut und sähe nur noch die
    // Reste im Sorted Set - ein blindes Überschreiben würde den echten Champion still ersetzen.
    async addRuhmeshalleEintrag(monat: string, userId: string, punkte: number): Promise<boolean> {
        if (await redisService.hashFieldExists(KEYS.ruhmeshalle, monat)) {
            return false;
        }
        await redisService.setHashField(KEYS.ruhmeshalle, monat, JSON.stringify({userId, punkte}));
        return true;
    }

    // Absteigend nach Monat (der jüngste zuerst). Unlesbare Einträge werden übersprungen statt
    // durchgereicht - ein kaputter Wert darf die Ruhmeshalle nicht mitreißen (Muster getAlle()
    // im Geburtstags-Service).
    async getRuhmeshalle(): Promise<RuhmeshalleEintrag[]> {
        const alle = await redisService.getHashAll(KEYS.ruhmeshalle);
        const eintraege: RuhmeshalleEintrag[] = [];

        for (const [monat, wert] of Object.entries(alle)) {
            try {
                const {userId, punkte} = JSON.parse(wert) as {userId?: string; punkte?: number};
                if (typeof userId !== 'string' || typeof punkte !== 'number') {
                    console.warn('Unlesbarer Ruhmeshallen-Eintrag übersprungen:', monat, wert);
                    continue;
                }
                eintraege.push({monat, userId, punkte});
            } catch {
                console.warn('Unlesbarer Ruhmeshallen-Eintrag übersprungen:', monat, wert);
            }
        }

        // YYYY-MM sortiert als String genauso wie chronologisch.
        return eintraege.sort((a, b) => b.monat.localeCompare(a.monat));
    }

    // Schreibt den persönlichen Serien-Rekord in die Rangliste. Bewusst zAdd (setzen) statt
    // zIncrBy: der Rekord IST der Wert, er wird nicht aufsummiert. Wird bei jedem Sieg mit dem
    // aktuellen Stand aufgerufen, nicht nur bei einem neuen Rekord - dadurch wandern die
    // Bestandsrekorde nach und nach von allein hier herein, ohne Migrationsskript und ohne SCAN
    // über `PING_PONG:REKORD:*`. Wer nie wieder spielt, fehlt in der Liste; das ist bei einer
    // Bestenliste kein Verlust.
    async setRekordBestenliste(userId: string, rekord: number): Promise<void> {
        await redisService.setSortedSet(KEYS.rekordBestenliste, userId, rekord);
    }

    // Top 10, absteigend (getSortedSet ist genau dafür da und hart auf 10 begrenzt).
    async getRekordBestenliste(): Promise<{value: string; score: number}[]> {
        return redisService.getSortedSet(KEYS.rekordBestenliste);
    }

    // Die Pechsträhnen-Rangliste, gleiche Mechanik wie die der Siegesserien (zAdd, lazy befüllt).
    async setPechRekordBestenliste(userId: string, rekord: number): Promise<void> {
        await redisService.setSortedSet(KEYS.pechRekordBestenliste, userId, rekord);
    }

    async getPechRekordBestenliste(): Promise<{value: string; score: number}[]> {
        return redisService.getSortedSet(KEYS.pechRekordBestenliste);
    }

    async getErfolge(userId: string): Promise<string[]> {
        return redisService.getSetMembers(KEYS.erfolge(userId));
    }

    // true = der Erfolg war neu. SADD entscheidet das in einem Schritt, auch bei gleichzeitigen Spielen.
    async schalteErfolgFrei(userId: string, erfolgId: string): Promise<boolean> {
        return redisService.addToSet(KEYS.erfolge(userId), erfolgId);
    }

    // Merkt sich die Aktion eines Taktik-Siegs und liefert alle bisherigen, diese eingeschlossen.
    async merkeTaktikSieg(userId: string, aktion: string): Promise<string[]> {
        await redisService.addToSet(KEYS.taktikSiege(userId), aktion);
        return redisService.getSetMembers(KEYS.taktikSiege(userId));
    }

    // Merkt sich eine Season mit 100 Punkten und liefert, wie viele es damit insgesamt sind.
    async merkeSeasonUeber100(userId: string, season: string): Promise<number> {
        await redisService.addToSet(KEYS.seasonsUeber100(userId), season);
        return (await redisService.getSetMembers(KEYS.seasonsUeber100(userId))).length;
    }
}

export default new PingPongService();
