import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

// Kleines Redis im Speicher statt einzelner Rückgabewerte: geprüft wird das Zusammenspiel.
const speicher = vi.hoisted(() => ({hashes: new Map<string, Map<string, string>>(), locks: new Set<string>()}));

vi.mock('./redis.service.js', () => {
    const hash = (key: string) => {
        if (!speicher.hashes.has(key)) speicher.hashes.set(key, new Map());
        return speicher.hashes.get(key)!;
    };
    return {
        default: {
            getHashAll: async (key: string) => Object.fromEntries(hash(key)),
            getHashField: async (key: string, feld: string) => hash(key).get(feld) ?? null,
            setHashField: async (key: string, feld: string, wert: string) => { hash(key).set(feld, wert); },
            setHashFieldIfAbsent: async (key: string, feld: string, wert: string) => {
                if (hash(key).has(feld)) return false;
                hash(key).set(feld, wert);
                return true;
            },
            incrementHashField: async (key: string, feld: string) => {
                const neu = Number(hash(key).get(feld) ?? 0) + 1;
                hash(key).set(feld, String(neu));
                return neu;
            },
            setIfAbsent: async (key: string) => {
                if (speicher.locks.has(key)) return false;
                speicher.locks.add(key);
                return true;
            },
        }
    };
});

import tierchenService, {berechneZustand, HUNGRIG_BIS, SATT_BIS, ZUFRIEDEN_BIS} from './tierchen.service.js';
import {TIERCHEN_ARTEN} from '../data/tierchen.js';

const vergeben = () => speicher.hashes.get('TIERCHEN:VERGEBEN')!;

describe('tierchen.service', () => {
    beforeEach(() => {
        speicher.hashes.clear();
        speicher.locks.clear();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('vergibt jede Art genau einmal, auch wenn alle gleichzeitig suchen', async () => {
        const ergebnisse = await Promise.all(TIERCHEN_ARTEN.map((_, i) => tierchenService.suche(`user-${i}`)));

        const arten = ergebnisse.map(e => e.status === 'gefunden' ? e.tierchen.art.id : e.status);
        expect(new Set(arten)).toEqual(new Set(TIERCHEN_ARTEN.map(art => art.id)));
    });

    it('nimmt bei einem verlorenen Wettlauf ein anderes Tier', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0); // beide greifen zuerst nach demselben

        const [a, b] = await Promise.all([tierchenService.suche('a'), tierchenService.suche('b')]);

        expect(a.status).toBe('gefunden');
        expect(b.status).toBe('gefunden');
        expect(vergeben().size).toBe(2);
    });

    it('meldet, wenn kein Tier mehr frei ist', async () => {
        speicher.hashes.set('TIERCHEN:VERGEBEN', new Map(TIERCHEN_ARTEN.map(art => [art.id, 'wer-anders'])));

        expect(await tierchenService.suche('neu')).toEqual({status: 'keins_mehr_frei'});
    });

    it('gibt einer Person kein zweites Tier', async () => {
        await tierchenService.suche('a');
        speicher.locks.clear(); // Lock längst abgelaufen

        expect((await tierchenService.suche('a')).status).toBe('schon_da');
        expect(vergeben().size).toBe(1);
    });

    it('gibt auch bei doppelt abgeschicktem Befehl nur ein Tier', async () => {
        const status = (await Promise.all([tierchenService.suche('a'), tierchenService.suche('a')])).map(e => e.status);

        expect(status.filter(s => s === 'gefunden')).toHaveLength(1);
        expect(vergeben().size).toBe(1);
    });

    it('behält ein Tier, dessen Art aus der Liste geflogen ist', async () => {
        speicher.hashes.set('TIERCHEN:VERGEBEN', new Map([['abgeschafft', 'a']]));

        expect((await tierchenService.getTierchen('a'))?.art).toEqual({id: 'abgeschafft', name: 'ein Tierchen unbekannter Art'});
        expect((await tierchenService.suche('a')).status).toBe('schon_da');
    });

    it('liefert null ohne Tier', async () => {
        expect(await tierchenService.getTierchen('a')).toBeNull();
    });

    it('merkt sich Spitzname und Streicheleinheiten', async () => {
        await tierchenService.suche('a');
        await tierchenService.setSpitzname('a', 'Brunhilde');
        await tierchenService.streichle('a', 'b');
        await tierchenService.streichle('a', 'c');

        expect(await tierchenService.getTierchen('a')).toMatchObject({spitzname: 'Brunhilde', gestreichelt: 2, zustand: 'satt'});
    });

    it('zählt pro Person und Tier höchstens ein Streicheln, solange der Marker lebt', async () => {
        await tierchenService.suche('a');

        expect(await tierchenService.streichle('a', 'b')).toBe(true);
        expect(await tierchenService.streichle('a', 'b')).toBe(false);
        expect(await tierchenService.streichle('a', 'a')).toBe(true);

        expect((await tierchenService.getTierchen('a'))?.gestreichelt).toBe(2);
    });

    it('merkt sich, wann das Tier zugelaufen ist, und überschreibt es beim Füttern nicht', async () => {
        vi.useFakeTimers({now: new Date('2027-01-10T12:00:00Z')});
        const ergebnis = await tierchenService.suche('a');
        vi.setSystemTime(new Date('2027-01-15T12:00:00Z'));
        await tierchenService.fuettere('a');
        vi.useRealTimers();

        const adoptiert = new Date('2027-01-10T12:00:00Z').getTime();
        expect(ergebnis).toMatchObject({status: 'gefunden', tierchen: {adoptiertAm: adoptiert}});
        expect((await tierchenService.getTierchen('a'))?.adoptiertAm).toBe(adoptiert);
    });

    it('listet für die Galerie alle vergebenen Tierchen samt Spitznamen', async () => {
        await tierchenService.suche('a');
        await tierchenService.suche('b');
        await tierchenService.setSpitzname('b', 'Brunhilde');

        const alle = await tierchenService.alleTierchen();

        expect(alle.map(t => [t.userId, t.spitzname])).toEqual(expect.arrayContaining([['a', null], ['b', 'Brunhilde']]));
        expect(alle).toHaveLength(2);
        expect(new Set(alle.map(t => t.art.id)).size).toBe(2);
    });

    it('lässt sich auch nach einem Jahr mit einmal Füttern versöhnen', async () => {
        vi.useFakeTimers({now: new Date('2027-01-10T12:00:00Z')});
        await tierchenService.suche('a');
        vi.setSystemTime(new Date('2028-01-10T12:00:00Z'));
        expect((await tierchenService.getTierchen('a'))?.zustand).toBe('wald');

        await tierchenService.fuettere('a');

        expect((await tierchenService.getTierchen('a'))?.zustand).toBe('satt');
    });

    it.each([
        [0, 'satt'],
        [SATT_BIS - 1, 'satt'],
        [SATT_BIS, 'zufrieden'],
        [ZUFRIEDEN_BIS, 'hungrig'],
        [HUNGRIG_BIS, 'wald'],
    ])('%d ms nach dem Füttern ist es %s', (vergangen, zustand) => {
        expect(berechneZustand(1000, 1000 + vergangen)).toBe(zustand);
    });

    it('hat nur eindeutige Arten mit Artikel im Namen', () => {
        expect(new Set(TIERCHEN_ARTEN.map(art => art.id)).size).toBe(TIERCHEN_ARTEN.length);
        expect(new Set(TIERCHEN_ARTEN.map(art => art.name)).size).toBe(TIERCHEN_ARTEN.length);
        for (const {name} of TIERCHEN_ARTEN) expect(name).toMatch(/^(ein|eine|der|die|das|drei) /);
    });
});
