import redisService from '../services/redis.service.js';
import {SterneEintrag} from './kalender.js';

// Speicher des Adventskalenders (docs/datenhaltung.md). Alles je Jahr in eigenen Keys: nichts muss
// zurückgesetzt werden, und ein neuer Advent beginnt von selbst bei null.
const KEYS = {
    // Hash Türchennummer -> Zeitpunkt des Posts (ms). Schutz gegen Doppelposts am Minuten-Timer und
    // Grundlage dafür, ob eine Aufgabe in den Folgetag verlängert wird (kalender.istVerlaengert).
    gepostet: (jahr: number) => `ADVENTSKALENDER:${jahr}:GEPOSTET`,
    // Set "<Türchennummer>:<userId>": wer welches Türchen schon geschafft hat. Prüfen und Eintragen in
    // einem Schritt (SADD), damit zwei Spiele kurz hintereinander keinen zweiten Stern bringen.
    geschafft: (jahr: number) => `ADVENTSKALENDER:${jahr}:GESCHAFFT`,
    // Sorted Set userId -> Sterne.
    sterne: (jahr: number) => `ADVENTSKALENDER:${jahr}:STERNE`,
    // Set der User-IDs, deren Sterne an Heiligabend schon zu Punkten wurden. Je Person, damit ein
    // abgebrochenes Einlösen beim nächsten Versuch weitermacht, ohne jemanden doppelt zu bedenken.
    eingeloest: (jahr: number) => `ADVENTSKALENDER:${jahr}:EINGELOEST`,
};

class AdventskalenderService {
    async getPostZeiten(jahr: number): Promise<Map<number, number>> {
        const roh = await redisService.getHashAll(KEYS.gepostet(jahr));
        return new Map(Object.entries(roh).map(([nummer, zeit]) => [Number(nummer), Number(zeit)]));
    }

    async setPostZeit(jahr: number, nummer: number, zeit: number): Promise<void> {
        await redisService.setHashField(KEYS.gepostet(jahr), String(nummer), String(zeit));
    }

    async entfernePostZeit(jahr: number, nummer: number): Promise<void> {
        await redisService.deleteHashField(KEYS.gepostet(jahr), String(nummer));
    }

    // Ein Stern je Person und Türchen. Liefert den neuen Stand, oder null, wenn die Person das Türchen
    // schon hatte. Erst der Marker, dann der Zähler: scheitert der zweite Schritt, fehlt höchstens
    // ein Stern, es gibt nie zwei.
    async vergibStern(jahr: number, nummer: number, userId: string): Promise<number | null> {
        if (!await redisService.addToSet(KEYS.geschafft(jahr), `${nummer}:${userId}`)) {
            return null;
        }
        return redisService.incrementSortedSet(KEYS.sterne(jahr), userId, 1);
    }

    async getGeschafft(jahr: number, nummer: number): Promise<string[]> {
        const praefix = `${nummer}:`;
        return (await redisService.getSetMembers(KEYS.geschafft(jahr)))
            .filter(eintrag => eintrag.startsWith(praefix))
            .map(eintrag => eintrag.slice(praefix.length));
    }

    // true, wenn die Person ihre Sterne in diesem Jahr noch nicht eingelöst hatte (und jetzt markiert ist).
    async markiereEingeloest(jahr: number, userId: string): Promise<boolean> {
        return redisService.addToSet(KEYS.eingeloest(jahr), userId);
    }

    // Alle Sterne des Jahres, die meisten zuerst (getSortedSetAll liefert aufsteigend).
    async getSterne(jahr: number): Promise<SterneEintrag[]> {
        const eintraege = await redisService.getSortedSetAll(KEYS.sterne(jahr));
        return eintraege.reverse().map(e => ({userId: e.value, sterne: e.score}));
    }
}

export default new AdventskalenderService();
