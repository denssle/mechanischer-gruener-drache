import {afterEach, describe, expect, it, vi} from 'vitest';

vi.mock('./redis.service.js', () => ({default: {setIfAbsent: vi.fn().mockResolvedValue(true), delete: vi.fn()}}));

import redisService from './redis.service.js';
import tierchenPingPongService, {GEWINNPUNKTE, HERAUSFORDERUNG_PAUSE_SEKUNDEN, spieleMatch} from './tierchenPingPong.service.js';
import {PINGPONG_ABLEHNUNGEN, PINGPONG_ENDE_ZEILEN, TIERCHEN_SCHLAEGE} from '../data/tierchenPingPong.js';

describe('tierchenPingPong.service', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it.each([[0, 0, [3, 0]], [0.99, 1, [0, 3]]])('Wurf %d: Tier %d gewinnt glatt', (wurf, sieger, ergebnis) => {
        vi.spyOn(Math, 'random').mockReturnValue(wurf);

        const match = spieleMatch();

        expect(match.sieger).toBe(sieger);
        expect(match.verlauf.at(-1)!.stand).toEqual(ergebnis);
        expect(match.verlauf.every(b => b.punktFuer === sieger)).toBe(true);
    });

    it('zählt jeden Ballwechsel einzeln hoch, endet bei drei Punkten und wiederholt keinen Schlag', () => {
        for (let i = 0; i < 200; i++) {
            const {verlauf, sieger} = spieleMatch();
            verlauf.forEach(({stand}, nr) => expect(stand[0] + stand[1]).toBe(nr + 1));
            const ende = verlauf.at(-1)!.stand;
            expect(ende[sieger]).toBe(GEWINNPUNKTE);
            expect(ende[1 - sieger]).toBeLessThan(GEWINNPUNKTE);
            expect(new Set(verlauf.map(b => b.schlag)).size).toBe(verlauf.length);
        }
    });

    it('bremst Herausforderungen je Richtung und gibt die Revanche wieder frei', async () => {
        await tierchenPingPongService.darfHerausfordern('a', 'b');
        await tierchenPingPongService.gibRevancheFrei('a', 'b');

        expect(redisService.setIfAbsent).toHaveBeenCalledWith('TIERCHEN:HERAUSGEFORDERT:a:b', '1', HERAUSFORDERUNG_PAUSE_SEKUNDEN);
        expect(redisService.delete).toHaveBeenCalledWith('TIERCHEN:HERAUSGEFORDERT:a:b');
    });

    it('hat nur eindeutige, ganze Sätze ohne Pronomen fürs Tier und genug Schläge für ein Match', () => {
        expect(new Set(TIERCHEN_SCHLAEGE.map(s => s.name)).size).toBe(TIERCHEN_SCHLAEGE.length);
        expect(TIERCHEN_SCHLAEGE.length).toBeGreaterThanOrEqual(2 * GEWINNPUNKTE - 1);
        for (const zeile of [...TIERCHEN_SCHLAEGE.map(s => s.text), ...PINGPONG_ENDE_ZEILEN, ...PINGPONG_ABLEHNUNGEN]) {
            expect(zeile).toMatch(/^[A-ZÄÖÜ].*[.!?]$/);
            expect(zeile).not.toMatch(/\b(Pfoten?|Fell|Schwanz|Ohren|seine[mnrs]?|ihre[mnrs]?)\b/);
        }
    });
});
