import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

// Kleines Redis im Speicher statt einzelner Rückgabewerte: geprüft wird das Zusammenspiel.
const speicher = vi.hoisted(() => ({hashes: new Map<string, Map<string, string>>(), locks: new Set<string>(), listen: new Map<string, string[]>(), sets: new Map<string, Set<string>>()}));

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
            addToList: async (key: string, wert: string) => {
                if (!speicher.listen.has(key)) speicher.listen.set(key, []);
                speicher.listen.get(key)!.push(wert);
            },
            addToSet: async (key: string, wert: string) => {
                if (!speicher.sets.has(key)) speicher.sets.set(key, new Set());
                const vorher = speicher.sets.get(key)!.size;
                speicher.sets.get(key)!.add(wert);
                return speicher.sets.get(key)!.size > vorher;
            },
            setIfAbsent: async (key: string) => {
                if (speicher.locks.has(key)) return false;
                speicher.locks.add(key);
                return true;
            },
        }
    };
});

vi.mock('./gassi.service.js', () => ({holeGassi: vi.fn().mockResolvedValue(null)}));

// Standardmäßig bringt es nichts mit, sonst hinge das Protokoll in den Tests vom Zufall ab.
vi.mock('./fundstueck.service.js', async (original) => ({
    ...await original<typeof import('./fundstueck.service.js')>(),
    wuerfleFundstueck: vi.fn().mockReturnValue(null),
}));

import {holeGassi} from './gassi.service.js';
import {wuerfleFundstueck} from './fundstueck.service.js';
import tierchenService, {berechneZustand, HUNGRIG_BIS, persoenlichkeitVon, SATT_BIS, waehleLiebling, ZUFRIEDEN_BIS} from './tierchen.service.js';
import {TIERCHEN_ARTEN} from '../data/tierchen.js';
import {TIERCHEN_FUNDSTUECKE} from '../data/tierchenFundstuecke.js';
import {TIERCHEN_PERSOENLICHKEITEN} from '../data/tierchenPersoenlichkeiten.js';

const vergeben = () => speicher.hashes.get('TIERCHEN:VERGEBEN')!;

describe('tierchen.service', () => {
    beforeEach(() => {
        speicher.hashes.clear();
        speicher.locks.clear();
        speicher.listen.clear();
        speicher.sets.clear();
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

    it('zählt einen Doppelklick auf Füttern nur einmal', async () => {
        vi.useFakeTimers({now: new Date('2027-01-10T12:00:00Z')});
        await tierchenService.suche('a');
        vi.setSystemTime(new Date('2027-01-11T12:00:00Z'));

        const ergebnisse = await Promise.all([tierchenService.fuettereWennNoetig('a'), tierchenService.fuettereWennNoetig('a')]);

        expect(ergebnisse.map(e => e?.ergebnis)).toEqual(['gefuettert', 'satt']);
        expect(speicher.hashes.get('TIERCHEN:FUETTER_ZAHL')!.get('a')).toBe('1');
        const protokoll = speicher.listen.get('TIERCHEN:PROTOKOLL:2027')!.map(e => JSON.parse(e).aktion);
        expect(protokoll.filter(a => a === 'gefuettert')).toHaveLength(1);
    });

    it('meldet beim Füttern ohne Tier null und lockt aus dem Wald zurück', async () => {
        expect(await tierchenService.fuettereWennNoetig('niemand')).toBeNull();
        vi.useFakeTimers({now: new Date('2027-01-10T12:00:00Z')});
        await tierchenService.suche('a');
        vi.setSystemTime(new Date('2027-02-10T12:00:00Z'));

        expect((await tierchenService.fuettereWennNoetig('a'))?.ergebnis).toBe('zurueckgelockt');
    });

    it('zählt Füttern und Streicheln je Person und merkt sich, wessen Tiere jemand gestreichelt hat', async () => {
        await tierchenService.suche('a');
        await tierchenService.suche('b');
        await tierchenService.fuettere('a');
        await tierchenService.fuettere('a', true);
        await tierchenService.streichle('a', 'c');
        await tierchenService.streichle('b', 'c');
        await tierchenService.streichle('b', 'c');

        expect(speicher.hashes.get('TIERCHEN:FUETTER_ZAHL')!.get('a')).toBe('2');
        // Die Vergabe zählt nicht als Füttern.
        expect(speicher.hashes.get('TIERCHEN:FUETTER_ZAHL')!.has('b')).toBe(false);
        expect(speicher.hashes.get('TIERCHEN:STREICHEL_ZAHL')!.get('c')).toBe('2');
        expect([...speicher.sets.get('TIERCHEN:GESTREICHELTE:c')!].sort()).toEqual(['a', 'b']);
    });

    it('schreibt ins Protokoll des Jahres, nur IDs und keine Spitznamen', async () => {
        vi.useFakeTimers({now: new Date('2027-03-01T12:00:00Z')});
        await tierchenService.suche('a');
        await tierchenService.setSpitzname('a', 'Brunhilde');
        await tierchenService.merkeSatt('a');
        await tierchenService.merkeSatt('a');
        await tierchenService.streichle('a', 'b');
        await tierchenService.streichle('a', 'b');

        const protokoll = speicher.listen.get('TIERCHEN:PROTOKOLL:2027')!.map(e => JSON.parse(e));
        expect(protokoll.map(e => [e.aktion, e.von, e.tier])).toEqual([
            ['gefunden', 'a', 'a'], ['getauft', 'a', 'a'], ['satt', 'a', 'a'], ['gestreichelt', 'b', 'a'],
        ]);
        expect(protokoll[0].art).toBe([...vergeben().keys()][0]);
        expect(JSON.stringify(protokoll)).not.toContain('Brunhilde');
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

    it('zählt Spielen für beide Tiere, aber je Paar nur einmal pro Stunde, egal wer klickt', async () => {
        await tierchenService.suche('a');
        await tierchenService.suche('b');

        expect(await tierchenService.spiele('a', 'b')).toBe(true);
        expect(await tierchenService.spiele('a', 'b')).toBe(false);
        expect(await tierchenService.spiele('b', 'a')).toBe(false);
        expect(await tierchenService.spiele('a', 'c')).toBe(true);

        expect(await tierchenService.getTierchen('a')).toMatchObject({gespielt: 2, begegnungen: 2});
        expect(await tierchenService.getTierchen('b')).toMatchObject({gespielt: 1, begegnungen: 1});
        expect(Object.fromEntries(speicher.hashes.get('TIERCHEN:SPIELGEFAEHRTEN:a')!)).toEqual({b: '1', c: '1'});
        const gespielt = [...speicher.listen.values()].flat().map(e => JSON.parse(e)).filter(e => e.aktion === 'gespielt');
        expect(gespielt).toMatchObject([{von: 'b', tier: 'a'}, {von: 'c', tier: 'a'}]);
    });

    it('kürt den Lieblingsspielgefährten erst ab drei Spielen, mit aktuellem Spitznamen', async () => {
        await tierchenService.suche('a');
        await tierchenService.suche('b');
        await tierchenService.setSpitzname('b', 'Wölkchen');
        for (let i = 1; i <= 3; i++) {
            expect((await tierchenService.getTierchen('a'))?.liebling).toBeNull();
            speicher.locks.clear(); // die Stunde ist um
            await tierchenService.spiele('a', 'b');
        }

        expect((await tierchenService.getTierchen('a'))?.liebling).toEqual({besitzerId: 'b', spitzname: 'Wölkchen'});
    });

    it('nimmt den häufigsten Spielgefährten und bleibt bei Gleichstand bei demselben', () => {
        // Als Zahl verglichen: als Text wäre "9" größer als "10".
        expect(waehleLiebling({b: '9', c: '10', d: '2'})).toBe('c');
        expect(waehleLiebling({b: '4', c: '4'})).toBe('b');
        expect(waehleLiebling({c: '4', b: '4'})).toBe('b');
        expect(waehleLiebling({})).toBeNull();
    });

    it('merkt sich beim Füttern nur das neueste Fundstück und zählt alle', async () => {
        vi.useFakeTimers({now: new Date('2027-01-10T12:00:00Z')});
        const [knopf, socke] = TIERCHEN_FUNDSTUECKE;
        await tierchenService.suche('a');
        vi.setSystemTime(new Date('2027-01-11T12:00:00Z'));
        vi.mocked(wuerfleFundstueck).mockReturnValueOnce(knopf);
        expect((await tierchenService.fuettereWennNoetig('a'))?.mitgebracht).toBe(knopf);
        vi.setSystemTime(new Date('2027-01-12T12:00:00Z'));
        vi.mocked(wuerfleFundstueck).mockReturnValueOnce(socke);
        await tierchenService.fuettereWennNoetig('a');

        expect(wuerfleFundstueck).toHaveBeenLastCalledWith('knopf');
        expect((await tierchenService.getTierchen('a'))?.fundstueck).toBe(socke);
        expect(speicher.hashes.get('TIERCHEN:FUNDSTUECK_ZAHL')!.get('a')).toBe('2');
        const protokoll = speicher.listen.get('TIERCHEN:PROTOKOLL:2027')!.map(e => JSON.parse(e)).filter(e => e.aktion === 'mitgebracht');
        expect(protokoll).toMatchObject([{von: 'a', fundstueck: 'knopf'}, {von: 'a', fundstueck: 'socke'}]);

        // Satt gibt es nichts, sonst lohnte sich Dauerklicken.
        vi.mocked(wuerfleFundstueck).mockClear();
        expect((await tierchenService.fuettereWennNoetig('a'))?.mitgebracht).toBeNull();
        expect(wuerfleFundstueck).not.toHaveBeenCalled();
    });

    it('holt die Gassirunden seit der Adoption', async () => {
        vi.useFakeTimers({now: new Date('2027-01-10T12:00:00Z')});
        await tierchenService.suche('a');
        const gassi = {runden: 2, kilometer: 8, minuten: 30};
        vi.mocked(holeGassi).mockResolvedValueOnce(gassi);

        expect((await tierchenService.getTierchen('a'))?.gassi).toEqual(gassi);
        expect(holeGassi).toHaveBeenLastCalledWith('a', Date.parse('2027-01-10T12:00:00Z'));
    });

    it('zeigt das Tier auch, wenn die Sporteinträge nicht zu laden sind', async () => {
        await tierchenService.suche('a');
        const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.mocked(holeGassi).mockRejectedValueOnce(new Error('Redis weg'));

        expect(await tierchenService.getTierchen('a')).toMatchObject({zustand: 'satt', gassi: null});
        expect(warnung).toHaveBeenCalled();
    });

    it('zählt Füttern und Streicheln zusammen als Begegnungen', async () => {
        await tierchenService.suche('a');
        expect((await tierchenService.getTierchen('a'))?.begegnungen).toBe(0);

        await tierchenService.fuettere('a');
        await tierchenService.streichle('a', 'b');
        await tierchenService.streichle('a', 'b');

        expect((await tierchenService.getTierchen('a'))?.begegnungen).toBe(2);
    });

    // Feste Werte: ändert sich die Ableitung, bekämen alle Tiere still eine andere Persönlichkeit.
    it('leitet die Persönlichkeit immer gleich ab', () => {
        expect(['1', '2', '3'].map(id => persoenlichkeitVon(id, 'kellerassel').id)).toEqual(['eitel', 'verschlafen', 'vornehm']);
    });

    it('verteilt alle Persönlichkeiten halbwegs gleichmäßig', () => {
        const anzahl = new Map<string, number>();
        for (const art of TIERCHEN_ARTEN) {
            const {id} = persoenlichkeitVon('123456789012345678', art.id);
            anzahl.set(id, (anzahl.get(id) ?? 0) + 1);
        }
        expect(anzahl.size).toBe(TIERCHEN_PERSOENLICHKEITEN.length);
        expect(Math.min(...anzahl.values())).toBeGreaterThan(TIERCHEN_ARTEN.length / TIERCHEN_PERSOENLICHKEITEN.length / 2);
    });

    it('hat nur eindeutige Arten mit Artikel im Namen', () => {
        expect(new Set(TIERCHEN_ARTEN.map(art => art.id)).size).toBe(TIERCHEN_ARTEN.length);
        expect(new Set(TIERCHEN_ARTEN.map(art => art.name)).size).toBe(TIERCHEN_ARTEN.length);
        for (const {name} of TIERCHEN_ARTEN) expect(name).toMatch(/^(ein|eine|der|die|das|drei) /);
    });

    it('zählt beim Ping-Pong jeden Sieg, das gemeinsame Spielen aber nur einmal pro Stunde', async () => {
        await tierchenService.suche('a');
        await tierchenService.suche('b');

        const match = {herausfordererId: 'b', gegnerId: 'a', siegerId: 'a'};
        await tierchenService.spielePingPong(match);
        await tierchenService.spielePingPong(match);

        expect(await tierchenService.getTierchen('a')).toMatchObject({pingpongSiege: 2, gespielt: 1, begegnungen: 1});
        expect(await tierchenService.getTierchen('b')).toMatchObject({pingpongSiege: 0, gespielt: 1, begegnungen: 1});
        const ereignisse = [...speicher.listen.values()].flat().map(zeile => JSON.parse(zeile));
        // Angestoßen hat es b, auch wenn a gewonnen hat.
        expect(ereignisse.filter(e => e.aktion === 'gespielt')).toEqual([expect.objectContaining({von: 'b', tier: 'a'})]);
        expect(ereignisse.filter(e => e.aktion === 'pingpong')).toEqual([expect.objectContaining({von: 'a', tier: 'b'}), expect.objectContaining({von: 'a', tier: 'b'})]);
    });

    it('zählt einen Rundlauf je Tier nur einmal als Spielen, macht aber alle zu Spielgefährten', async () => {
        for (const id of ['a', 'b', 'c']) await tierchenService.suche(id);

        await tierchenService.spieleRundlauf(['a', 'b', 'c'], 'b');
        // Gleich nochmal: der Sieg zählt, das Spielen erst nach der Stundenpause wieder.
        await tierchenService.spieleRundlauf(['a', 'b', 'c'], 'b');

        expect(await tierchenService.getTierchen('a')).toMatchObject({pingpongSiege: 0, gespielt: 1, begegnungen: 1});
        expect(await tierchenService.getTierchen('b')).toMatchObject({pingpongSiege: 2, gespielt: 1, begegnungen: 1});
        expect(Object.fromEntries(speicher.hashes.get('TIERCHEN:SPIELGEFAEHRTEN:a')!)).toEqual({b: '1', c: '1'});
        const ereignisse = [...speicher.listen.values()].flat().map(zeile => JSON.parse(zeile));
        expect(ereignisse.filter(e => e.aktion === 'rundlauf')[0]).toMatchObject({von: 'b', tier: 'b', mitspieler: ['a', 'b', 'c']});
        expect(ereignisse.filter(e => e.aktion === 'gespielt')).toEqual([]);
    });
});
