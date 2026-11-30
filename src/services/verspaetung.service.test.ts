import {describe, it, expect} from 'vitest';
import {beschreibeVerspaetung, interaktionsKennung, MELDESCHWELLE_MS} from './verspaetung.service.js';

const JETZT = Date.now();

const interaction = (verspaetungMs: number, extra: {customId?: string, commandName?: string} = {}) => ({
    createdTimestamp: JETZT - verspaetungMs,
    client: {ws: {ping: 42}},
    ...extra,
});

describe('interaktionsKennung', () => {
    it('lässt aus einer customId alle IDs weg, Aktion und Art bleiben', () => {
        expect(interaktionsKennung({customId: 'pingpong-doppel:dabei:1575599253173182554:offen'}))
            .toBe('pingpong-doppel:dabei:offen');
    });

    it('lässt bei einer Button-Rolle nur den Prefix stehen', () => {
        expect(interaktionsKennung({customId: 'role-toggle:123456789012345678'})).toBe('role-toggle');
    });

    it('nennt Slash-Commands beim Namen', () => {
        expect(interaktionsKennung({commandName: 'pingpong'})).toBe('/pingpong');
    });

    it('fällt ohne customId und Befehl auf "unbekannt" zurück', () => {
        expect(interaktionsKennung({})).toBe('unbekannt');
    });
});

describe('beschreibeVerspaetung', () => {
    it('meldet nichts unter der Schwelle', () => {
        expect(beschreibeVerspaetung(interaction(MELDESCHWELLE_MS - 1), JETZT)).toBeNull();
    });

    it('meldet ab der Schwelle Verspätung, Kennung, Gateway-Ping und Event-Loop-Blockade', () => {
        const zeile = beschreibeVerspaetung(
            interaction(3170, {customId: 'pingpong-doppel:dabei:1575599253173182554:offen'}), JETZT);

        expect(zeile).toContain('3170 ms nach dem Klick');
        expect(zeile).toContain('(pingpong-doppel:dabei:offen)');
        expect(zeile).toContain('Gateway-Ping 42 ms');
        expect(zeile).toMatch(/längste Event-Loop-Blockade \d+ ms in den letzten \d+ s/);
        expect(zeile).not.toContain('1575599253173182554');
    });

    it('meldet nichts, wenn der Zeitstempel fehlt, statt den Verteiler zu stören', () => {
        expect(beschreibeVerspaetung({createdTimestamp: undefined as unknown as number, client: {ws: {ping: 0}}}))
            .toBeNull();
    });
});
