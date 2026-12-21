import {randomUUID} from 'node:crypto';
import redisService from './redis.service.js';
import {CommunityEvent} from '../types/communityEvent.js';

const KEYS = {
    // Hash: Feld = Event-ID, Wert = JSON {timestamp, title?}
    alle: 'EVENT:ALLE',
    // Bis 1.120.0 gab es genau ein Event unter diesem Key. Wird beim ersten Lesen in den Hash
    // übernommen und dann gelöscht (siehe uebernimmAltesEvent).
    altesEvent: 'EVENT:NEXT',
};

// Feste ID für das übernommene Alt-Event: macht die Übernahme per HSETNX wiederholbar, ohne dass
// zwei gleichzeitige Lesezugriffe das Event doppelt anlegen.
const ALT_ID = 'alt';

type GespeichertesEvent = Omit<CommunityEvent, 'id'>;

// Beginn des Tages (lokale Zeit des Hosts = Europe/Berlin), zu dem `jetzt` gehört. Ein Event bleibt
// bis zum Ende seines Tages stehen ("es ist so weit"), erst danach räumt getEvents es weg.
export function tagesbeginn(jetzt: number): number {
    const d = new Date(jetzt);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}

// Gültiges JSON ist noch kein Event: `null`, eine Zahl oder ein Objekt ohne Timestamp (etwa von Hand
// per redis-cli eingetragen) würde sonst beim Vergleich werfen oder als <t:NaN:F> in der Antwort landen.
function leseEvent(json: string): GespeichertesEvent | null {
    let wert: unknown;
    try {
        wert = JSON.parse(json);
    } catch {
        return null;
    }
    if (typeof wert !== 'object' || wert === null) return null;
    const {timestamp, title} = wert as Record<string, unknown>;
    if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return null;
    return typeof title === 'string' && title ? {timestamp, title} : {timestamp};
}

class EventService {
    async addEvent(timestamp: number, title?: string): Promise<string> {
        const id = randomUUID();
        const event: GespeichertesEvent = {timestamp};
        if (title) event.title = title;
        await redisService.setHashField(KEYS.alle, id, JSON.stringify(event));
        return id;
    }

    // Alle Events von heute an, aufsteigend nach Termin. Vergangene Tage werden dabei gelöscht.
    async getEvents(jetzt: number = Date.now()): Promise<CommunityEvent[]> {
        await this.uebernimmAltesEvent();
        const roh = await redisService.getHashAll(KEYS.alle);
        const grenze = tagesbeginn(jetzt);
        const events: CommunityEvent[] = [];
        for (const [id, json] of Object.entries(roh)) {
            const gespeichert = leseEvent(json);
            if (!gespeichert) {
                console.warn(`Event ${id}: gespeicherter Wert ist kein gültiges Event, wird übersprungen`);
                continue;
            }
            if (gespeichert.timestamp < grenze) {
                await redisService.deleteHashField(KEYS.alle, id);
                continue;
            }
            events.push({id, ...gespeichert});
        }
        return events.sort((a, b) => a.timestamp - b.timestamp);
    }

    async removeEvent(id: string): Promise<void> {
        await redisService.deleteHashField(KEYS.alle, id);
    }

    private async uebernimmAltesEvent(): Promise<void> {
        const alt = await redisService.get(KEYS.altesEvent);
        if (!alt) return;
        await redisService.setHashFieldIfAbsent(KEYS.alle, ALT_ID, alt);
        await redisService.delete(KEYS.altesEvent);
    }
}

export default new EventService();
