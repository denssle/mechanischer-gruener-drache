import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

vi.mock('./redis.service.js', () => ({default: {setIfAbsent: vi.fn(), delete: vi.fn()}}));

import redisService from './redis.service.js';
import tierchenPingPongService, {GEWINNPUNKTE, HERAUSFORDERUNG_PAUSE_SEKUNDEN, PERSON_PAUSE_SEKUNDEN, spieleMatch} from './tierchenPingPong.service.js';
import {PINGPONG_ABLEHNUNGEN, PINGPONG_ENDE_ZEILEN, RUNDLAUF_ABSAGEN, RUNDLAUF_RAUS_ZEILEN, TIERCHEN_SCHLAEGE} from '../data/tierchenPingPong.js';

describe('tierchenPingPong.service', () => {
    // Die Marker, die gerade gesetzt sind.
    let marker: Set<string>;
    beforeEach(() => {
        marker = new Set();
        vi.mocked(redisService.setIfAbsent).mockImplementation(async key => !marker.has(key) && !!marker.add(key));
        vi.mocked(redisService.delete).mockImplementation(async key => { marker.delete(key); });
    });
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

    it('bremst je Paar und je Person', async () => {
        expect(await tierchenPingPongService.pruefeHerausforderung('a', 'b')).toBe('frei');
        expect(redisService.setIfAbsent).toHaveBeenCalledWith('TIERCHEN:HERAUSGEFORDERT:a:b', '1', HERAUSFORDERUNG_PAUSE_SEKUNDEN);
        expect(redisService.setIfAbsent).toHaveBeenCalledWith('TIERCHEN:PINGPONG_PAUSE:a', '1', PERSON_PAUSE_SEKUNDEN);

        expect(await tierchenPingPongService.pruefeHerausforderung('a', 'b')).toBe('gerade_erst');
        // Der Reihe nach andere anpingen geht auch nicht, und c ist danach nicht zehn Minuten gesperrt.
        expect(await tierchenPingPongService.pruefeHerausforderung('a', 'c')).toBe('pause');
        expect(marker).not.toContain('TIERCHEN:HERAUSGEFORDERT:a:c');
        // Andere Leute bremst das nicht, auch nicht in Gegenrichtung.
        expect(await tierchenPingPongService.pruefeHerausforderung('b', 'a')).toBe('frei');
    });

    it('lässt "gerade erst" keine Pause für andere Gegner auslösen', async () => {
        marker.add('TIERCHEN:HERAUSGEFORDERT:a:b');
        await tierchenPingPongService.pruefeHerausforderung('a', 'b');
        expect(await tierchenPingPongService.pruefeHerausforderung('a', 'c')).toBe('frei');
    });

    it('nimmt eine nicht angekommene Herausforderung ganz zurück', async () => {
        await tierchenPingPongService.pruefeHerausforderung('a', 'b');
        await tierchenPingPongService.nimmHerausforderungZurueck('a', 'b');
        expect(marker.size).toBe(0);
    });

    it('gibt die Revanche in beide Richtungen frei', async () => {
        await tierchenPingPongService.pruefeHerausforderung('a', 'b');
        await tierchenPingPongService.pruefeHerausforderung('b', 'a');
        await tierchenPingPongService.gibRevancheFrei('a', 'b');
        expect([...marker].filter(key => key.includes('HERAUSGEFORDERT'))).toEqual([]);
    });

    it('lässt eine Nachricht nur einmal beantworten, bis sie freigegeben wird', async () => {
        expect(await tierchenPingPongService.beanspruche('n')).toBe(true);
        expect(await tierchenPingPongService.beanspruche('n')).toBe(false);
        await tierchenPingPongService.gibFrei('n');
        expect(await tierchenPingPongService.beanspruche('n')).toBe(true);
    });

    it('hat nur eindeutige, ganze Sätze ohne Pronomen fürs Tier und genug Schläge für ein Match', () => {
        expect(new Set(TIERCHEN_SCHLAEGE.map(s => s.name)).size).toBe(TIERCHEN_SCHLAEGE.length);
        expect(TIERCHEN_SCHLAEGE.length).toBeGreaterThanOrEqual(2 * GEWINNPUNKTE - 1);
        for (const zeile of [...TIERCHEN_SCHLAEGE.map(s => s.text), ...PINGPONG_ENDE_ZEILEN, ...PINGPONG_ABLEHNUNGEN, ...RUNDLAUF_RAUS_ZEILEN, ...RUNDLAUF_ABSAGEN]) {
            expect(zeile).toMatch(/^[A-ZÄÖÜ].*[.!?]$/);
            expect(zeile).not.toMatch(/\b(Pfoten?|Fell|Schwanz|Ohren|seine[mnrs]?|ihre[mnrs]?)\b/);
        }
    });
});
