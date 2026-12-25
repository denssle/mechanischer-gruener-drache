import redisService from './redis.service.js';
import type {Spielart} from '../adventskalender/kalender.js';
import type {TaktikAktion} from '../handlers/pingPong.handler.js';

// Das Spielprotokoll: jedes ausgetragene Ping-Pong-Spiel als kleiner Datensatz, Grundlage für
// /pingpong rueckblick. Nur IDs und Ergebnis, keine Namen und keine Nachrichtentexte.
// Dokumentiert in docs/datenhaltung.md, Details in docs/features/pingpong.md ("Jahresrückblick").
export interface PingPongSpiel {
    zeit: number; // ms, Zeitpunkt des Ergebnisses
    art: Spielart;
    sieger: string[];
    // Im Rundlauf nach Platz: vorne die Person, die das Finale verloren hat.
    verlierer: string[];
    // null, wenn kein Ballwechsel entschieden hat (Taktikduell nach Aktion).
    satz: {sieger: number, verlierer: number} | null;
    // Nur im Ansage-Duell: wer den Sieg angesagt hat.
    ansager?: string;
    // Nur im Taktikduell: User-ID -> gewählte Aktion.
    aktionen?: Record<string, TaktikAktion>;
}

const KEYS = {
    // Hash je Jahr: Feld = ID der Spiel-Nachricht, Wert = JSON eines PingPongSpiel. Die Nachrichten-ID
    // macht jedes Spiel eindeutig, deshalb kann der Import aus dem Verlauf nichts doppelt anlegen.
    spiele: (jahr: number) => `PING_PONG:SPIELE:${jahr}`,
    // Zuletzt im Kanal angekündigter Jahresrückblick (Jahr). Fehlt er, wartet 2026 noch auf den Import.
    angekuendigt: 'PING_PONG:RUECKBLICK_ANGEKUENDIGT',
};

// Das Protokoll beginnt 2026 (PvP-Start am 11.07., per Import nachgetragen).
const ERSTES_JAHR = 2026;

const schluessel = (spiel: PingPongSpiel) => KEYS.spiele(new Date(spiel.zeit).getFullYear());

class PingPongSpieleService {
    async merke(messageId: string, spiel: PingPongSpiel): Promise<void> {
        await redisService.setHashField(schluessel(spiel), messageId, JSON.stringify(spiel));
    }

    // Für den Import alter Spiele: lässt vorhandene Einträge stehen. true = neu eingetragen.
    async trageNach(messageId: string, spiel: PingPongSpiel): Promise<boolean> {
        return redisService.setHashFieldIfAbsent(schluessel(spiel), messageId, JSON.stringify(spiel));
    }

    async getAngekuendigt(): Promise<number | null> {
        const jahr = await redisService.get(KEYS.angekuendigt);
        return jahr === null ? null : Number(jahr);
    }

    async setAngekuendigt(jahr: number): Promise<void> {
        await redisService.set(KEYS.angekuendigt, String(jahr));
    }

    // Alle Spiele eines Jahres, das älteste zuerst. Unlesbares wird übersprungen (Muster Ruhmeshalle).
    async getSpiele(jahr: number): Promise<PingPongSpiel[]> {
        const spiele: PingPongSpiel[] = [];
        for (const [messageId, wert] of Object.entries(await redisService.getHashAll(KEYS.spiele(jahr)))) {
            try {
                const spiel = JSON.parse(wert) as PingPongSpiel;
                if (typeof spiel.zeit !== 'number' || !Array.isArray(spiel.sieger) || !Array.isArray(spiel.verlierer)) {
                    throw new Error('Felder fehlen');
                }
                spiele.push(spiel);
            } catch {
                console.warn(`Unlesbarer Eintrag im Ping-Pong-Spielprotokoll übersprungen: ${jahr}/${messageId}`);
            }
        }
        return spiele.sort((a, b) => a.zeit - b.zeit);
    }

    // Alle Spiele seit Beginn des Protokolls, das älteste zuerst. Grundlage der Verlaufs-Erfolge,
    // gelesen bei jedem Spiel (Ende 2026 rund 3.500 Einträge, gut 600 KB).
    async getAlleSpiele(jetzt = new Date()): Promise<PingPongSpiel[]> {
        const spiele: PingPongSpiel[] = [];
        for (let jahr = ERSTES_JAHR; jahr <= jetzt.getFullYear(); jahr++) {
            spiele.push(...await this.getSpiele(jahr));
        }
        return spiele;
    }
}

export default new PingPongSpieleService();
