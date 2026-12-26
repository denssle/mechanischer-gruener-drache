import redisService from './redis.service.js';
import {Schlag, TIERCHEN_SCHLAEGE} from '../data/tierchenPingPong.js';

// Das Match und seine Marker. Siege und gemeinsames Spielen bucht tierchen.service (spielePingPong).

const KEYS = {
    // Marker: diese Person hat jene gerade herausgefordert. Bremst Pings, siehe HERAUSFORDERUNG_PAUSE_SEKUNDEN.
    herausgefordert: (vonId: string, anId: string) => `TIERCHEN:HERAUSGEFORDERT:${vonId}:${anId}`,
    // Marker: diese Person hat gerade irgendwen herausgefordert, siehe PERSON_PAUSE_SEKUNDEN.
    pause: (vonId: string) => `TIERCHEN:PINGPONG_PAUSE:${vonId}`,
    // Marker je Herausforderungs-Nachricht: sie wird nur einmal beantwortet.
    beantwortet: (nachrichtId: string) => `TIERCHEN:PINGPONG_LOCK:${nachrichtId}`,
};

export const GEWINNPUNKTE = 3;
// Die Herausforderung pingt. Bleibt sie liegen oder wird abgelehnt, gibt es die nächste erst danach.
export const HERAUSFORDERUNG_PAUSE_SEKUNDEN = 10 * 60;
// Damit niemand den halben Server der Reihe nach anpingt (wie COOLDOWN_SECONDS beim Ping-Pong der Menschen).
export const PERSON_PAUSE_SEKUNDEN = 30;
const LOCK_SEKUNDEN = 60;

export interface Ballwechsel {
    // Spielstand NACH diesem Ballwechsel, links steht das herausfordernde Tier.
    stand: [number, number];
    punktFuer: 0 | 1;
    schlag: Schlag;
}

// Wer zuerst drei Punkte hat. Jeder Ballwechsel ist 50/50, unabhängig von Art, Persönlichkeit und Hunger.
// Kein Schlag kommt in einem Match zweimal vor.
export function spieleMatch(): {verlauf: Ballwechsel[]; sieger: 0 | 1} {
    const schlaege = [...TIERCHEN_SCHLAEGE];
    const verlauf: Ballwechsel[] = [];
    const stand: [number, number] = [0, 0];
    while (Math.max(...stand) < GEWINNPUNKTE) {
        const punktFuer = Math.random() < 0.5 ? 0 : 1;
        stand[punktFuer]++;
        const [schlag] = schlaege.splice(Math.floor(Math.random() * schlaege.length), 1);
        verlauf.push({stand: [...stand], punktFuer, schlag});
    }
    return {verlauf, sieger: stand[0] === GEWINNPUNKTE ? 0 : 1};
}

class TierchenPingPongService {
    // Setzt bei 'frei' gleich beide Marker. Erst das Paar, dann die Person: wer nur beim selben Tier zu früh
    // dran ist, darf sofort ein anderes herausfordern.
    async pruefeHerausforderung(vonId: string, anId: string): Promise<'frei' | 'gerade_erst' | 'pause'> {
        if (!await redisService.setIfAbsent(KEYS.herausgefordert(vonId, anId), '1', HERAUSFORDERUNG_PAUSE_SEKUNDEN)) return 'gerade_erst';
        if (await this.beginnePause(vonId)) return 'frei';
        await redisService.delete(KEYS.herausgefordert(vonId, anId));
        return 'pause';
    }

    // Die Herausforderung kam nicht im Kanal an: als wäre nichts gewesen.
    async nimmHerausforderungZurueck(vonId: string, anId: string): Promise<void> {
        await redisService.delete(KEYS.herausgefordert(vonId, anId));
        await this.beendePause(vonId);
    }

    // Die kurze Pause je Person, geteilt mit dem Eröffnen eines Rundlaufs. false, wenn sie noch läuft.
    async beginnePause(userId: string): Promise<boolean> {
        return redisService.setIfAbsent(KEYS.pause(userId), '1', PERSON_PAUSE_SEKUNDEN);
    }

    async beendePause(userId: string): Promise<void> {
        await redisService.delete(KEYS.pause(userId));
    }

    // Nach einem Match, für beide Richtungen: die andere Person kann kurz vorher selbst (erfolglos)
    // herausgefordert haben. Die kurze Pause je Person bleibt.
    async gibRevancheFrei(a: string, b: string): Promise<void> {
        await redisService.delete(KEYS.herausgefordert(a, b));
        await redisService.delete(KEYS.herausgefordert(b, a));
    }

    // false, wenn ein anderer Klick auf dieselbe Nachricht schneller war.
    async beanspruche(nachrichtId: string): Promise<boolean> {
        return redisService.setIfAbsent(KEYS.beantwortet(nachrichtId), '1', LOCK_SEKUNDEN);
    }

    // Die Antwort kam nicht bei Discord an, der nächste Klick darf es wieder versuchen.
    async gibFrei(nachrichtId: string): Promise<void> {
        await redisService.delete(KEYS.beantwortet(nachrichtId));
    }
}

export default new TierchenPingPongService();
