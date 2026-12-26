import redisService from './redis.service.js';
import {Schlag, TIERCHEN_SCHLAEGE} from '../data/tierchenPingPong.js';

// Das Match und seine Marker. Siege und gemeinsames Spielen bucht tierchen.service (spielePingPong).

const KEYS = {
    // Marker: diese Person hat jene gerade herausgefordert. Bremst Pings, siehe HERAUSFORDERUNG_PAUSE_SEKUNDEN.
    herausgefordert: (vonId: string, anId: string) => `TIERCHEN:HERAUSGEFORDERT:${vonId}:${anId}`,
    // Marker je Herausforderungs-Nachricht: sie wird nur einmal beantwortet.
    beantwortet: (nachrichtId: string) => `TIERCHEN:PINGPONG_LOCK:${nachrichtId}`,
};

export const GEWINNPUNKTE = 3;
// Die Herausforderung pingt. Bleibt sie liegen oder wird abgelehnt, gibt es die nächste erst danach.
export const HERAUSFORDERUNG_PAUSE_SEKUNDEN = 10 * 60;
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
    async darfHerausfordern(vonId: string, anId: string): Promise<boolean> {
        return redisService.setIfAbsent(KEYS.herausgefordert(vonId, anId), '1', HERAUSFORDERUNG_PAUSE_SEKUNDEN);
    }

    // Nach einem angenommenen Match ist die Revanche sofort erlaubt.
    async gibRevancheFrei(vonId: string, anId: string): Promise<void> {
        await redisService.delete(KEYS.herausgefordert(vonId, anId));
    }

    // false, wenn ein anderer Klick auf dieselbe Nachricht schneller war.
    async beanspruche(nachrichtId: string): Promise<boolean> {
        return redisService.setIfAbsent(KEYS.beantwortet(nachrichtId), '1', LOCK_SEKUNDEN);
    }
}

export default new TierchenPingPongService();
