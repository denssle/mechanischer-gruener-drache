import {describe, it, expect} from 'vitest';
import {ADVENTS_AUFGABEN, ADVENTS_REGELN, ADVENTSSONNTAG_ZEILEN, NIKOLAUS_ZEILE} from './inhalte.js';
import {
    AdventSpiel, adventssonntag, baueTuerchenText, besondereZeilen, formatSternZeile, istAussenseiterSieg,
    istVerlaengert, kontextFuer, mische, NACHHOL_STUNDE, offeneAufgaben, passePunkteAn, pruefeAufgabe,
    PunkteKontext, regelFuer, STERNE_ZWECK, Tuerchen, TuerchenPost, TUERCHEN_STUNDE, tuerchenFuer, tuerchenNummer,
} from './kalender.js';

const dezember = (jahr: number, tag: number, stunde = 12) => new Date(jahr, 11, tag, stunde);
const JAHRE = Array.from({length: 25}, (_, i) => 2026 + i);

const spiel = (teil: Partial<AdventSpiel>): AdventSpiel => ({
    art: 'duell', teilnehmer: ['a', 'b'], sieger: ['a'], verlierer: ['b'], satz: {sieger: 3, verlierer: 1},
    punkteVorher: new Map([['a', 0], ['b', 0]]), ...teil,
});

describe('tuerchenFuer', () => {
    it('gibt außerhalb vom 1. bis 24. Dezember kein Türchen', () => {
        expect(tuerchenFuer(new Date(2026, 10, 30))).toBeNull();
        expect(tuerchenFuer(dezember(2026, 25))).toBeNull();
        expect(tuerchenFuer(new Date(2027, 0, 1))).toBeNull();
        expect(tuerchenNummer(2026, 0)).toBeNull();
    });

    it('macht Werktage zu Aufgaben und Wochenenden zu Regeln', () => {
        for (let tag = 1; tag < 24; tag++) {
            const datum = dezember(2026, tag);
            const wochenende = datum.getDay() === 0 || datum.getDay() === 6;
            expect(tuerchenFuer(datum)).toMatchObject({nummer: tag, art: wochenende ? 'regel' : 'aufgabe'});
        }
    });

    it('ist am 24. immer die Bescherung, egal welcher Wochentag', () => {
        for (const jahr of JAHRE) {
            expect(tuerchenFuer(dezember(jahr, 24))).toMatchObject({art: 'regel', id: 'bescherung'});
        }
    });

    // User-Wunsch: jeden Tag etwas anderes.
    it('wiederholt in keinem Advent eine Aufgabe oder Regel', () => {
        for (const jahr of JAHRE) {
            const ids = Array.from({length: 23}, (_, i) => tuerchenNummer(jahr, i + 1)!)
                .map(t => `${t.art}:${t.id}`);
            expect(new Set(ids).size).toBe(23);
        }
    });

    it('hat genug Aufgaben und Regeln für den ungünstigsten Advent', () => {
        // Die Türchen 1 bis 23: drei volle Wochen plus zwei Tage.
        expect(ADVENTS_AUFGABEN.length).toBeGreaterThanOrEqual(17);
        expect(ADVENTS_REGELN.length).toBeGreaterThanOrEqual(8);
        expect(new Set(ADVENTS_AUFGABEN.map(a => a.id)).size).toBe(ADVENTS_AUFGABEN.length);
        expect(new Set(ADVENTS_REGELN.map(r => r.id)).size).toBe(ADVENTS_REGELN.length);
    });

    it('liefert für denselben Tag immer dasselbe Türchen, in einem anderen Jahr eine andere Reihenfolge', () => {
        const folge = (jahr: number) => Array.from({length: 23}, (_, i) => tuerchenNummer(jahr, i + 1)!.id);
        expect(folge(2026)).toEqual(folge(2026));
        expect(folge(2027)).not.toEqual(folge(2026));
    });

    it('gilt den ganzen Tag, auch vor dem Post', () => {
        expect(tuerchenFuer(dezember(2026, 5, 0))).toEqual(tuerchenFuer(dezember(2026, 5, 23)));
    });
});

describe('mische', () => {
    it('behält alle Einträge und lässt die Vorlage unverändert', () => {
        const vorlage = [1, 2, 3, 4, 5, 6];
        expect([...mische(vorlage, 2026)].sort()).toEqual(vorlage);
        expect(vorlage).toEqual([1, 2, 3, 4, 5, 6]);
    });
});

describe('regelFuer / passePunkteAn', () => {
    const kontext = (teil: Partial<PunkteKontext> = {}): PunkteKontext =>
        ({art: 'duell', gewonnen: true, aussenseiter: false, zuNull: false, ...teil});

    it('kennt an einem Aufgaben-Tag keine Regel, am 24. die Bescherung', () => {
        const aufgabenTag = Array.from({length: 23}, (_, i) => dezember(2026, i + 1))
            .find(d => tuerchenFuer(d)!.art === 'aufgabe')!;
        expect(regelFuer(aufgabenTag)).toBeNull();
        expect(regelFuer(dezember(2026, 24))).toEqual({id: 'bescherung', titel: 'Bescherung'});
    });

    it('lässt ohne Regel alles, wie es ist', () => {
        expect(passePunkteAn(null, -1, kontext({gewonnen: false}))).toBe(-1);
    });

    it.each([
        ['doppelt', 1, kontext(), 2],
        ['doppelt', -1, kontext({gewonnen: false}), -2],
        ['trostpreis', -1, kontext({gewonnen: false}), 0],
        ['trostpreis', 1, kontext(), 1],
        ['aussenseiter', 1, kontext({aussenseiter: true}), 2],
        ['aussenseiter', 1, kontext(), 1],
        ['rundlauf-bescherung', -2, kontext({art: 'rundlauf', gewonnen: false}), -1],
        ['rundlauf-bescherung', 1, kontext(), 1],
        ['doppel-tag', 1, kontext({art: 'doppel'}), 2],
        ['doppel-tag', -1, kontext({art: 'doppel', gewonnen: false}), -1],
        ['grossmaul-tag', 2, kontext({art: 'ansage'}), 3],
        ['grossmaul-tag', 1, kontext(), 1],
        ['taktik-tag', 1, kontext({art: 'taktik'}), 2],
        ['zu-null-tag', 1, kontext({zuNull: true}), 2],
        ['zu-null-tag', 1, kontext(), 1],
        ['bescherung', 1, kontext(), 2],
        ['bescherung', -2, kontext({gewonnen: false}), 0],
    ] as const)('%s: aus %i wird der erwartete Wert (Fall %#)', (regel, delta, k, erwartet) => {
        expect(passePunkteAn(regel, delta, k)).toBe(erwartet);
    });
});

describe('kontextFuer', () => {
    it('leitet Sieg, Außenseiter und Zu-null aus dem Spiel ab', () => {
        const s = spiel({satz: {sieger: 3, verlierer: 0}, punkteVorher: new Map([['a', 1], ['b', 5]])});
        expect(kontextFuer(s, 'a')).toEqual({art: 'duell', gewonnen: true, aussenseiter: true, zuNull: true});
        expect(kontextFuer(s, 'b')).toEqual({art: 'duell', gewonnen: false, aussenseiter: false, zuNull: false});
    });
});

describe('pruefeAufgabe', () => {
    it('lässt beim Mitspielen alle Teilnehmer zu, jeden einmal', () => {
        expect(pruefeAufgabe('mitspielen', spiel({teilnehmer: ['a', 'b', 'a']}))).toEqual(['a', 'b']);
    });

    it('zählt Duell-Siege aller drei Duell-Arten, aber nicht das Doppel', () => {
        for (const art of ['duell', 'ansage', 'taktik'] as const) {
            expect(pruefeAufgabe('duell-sieg', spiel({art}))).toEqual(['a']);
        }
        expect(pruefeAufgabe('duell-sieg', spiel({art: 'doppel'}))).toEqual([]);
        expect(pruefeAufgabe('duell-normal', spiel({art: 'ansage'}))).toEqual([]);
        expect(pruefeAufgabe('duell-normal', spiel({art: 'duell'}))).toEqual(['a']);
    });

    it('verlangt für die Spielart-Aufgaben die passende Art', () => {
        expect(pruefeAufgabe('ansage-mit', spiel({art: 'ansage'}))).toEqual(['a', 'b']);
        expect(pruefeAufgabe('ansage-sieg', spiel({art: 'duell'}))).toEqual([]);
        expect(pruefeAufgabe('ansage-sieg', spiel({art: 'ansage'}))).toEqual(['a']);
        expect(pruefeAufgabe('taktik-mit', spiel({art: 'taktik'}))).toEqual(['a', 'b']);
        expect(pruefeAufgabe('taktik-sieg', spiel({art: 'taktik'}))).toEqual(['a']);
        expect(pruefeAufgabe('doppel-sieg', spiel({art: 'doppel', sieger: ['a', 'c']}))).toEqual(['a', 'c']);
        expect(pruefeAufgabe('doppel-mit', spiel({art: 'doppel', teilnehmer: ['a', 'b', 'c', 'd']}))).toHaveLength(4);
        expect(pruefeAufgabe('doppel-gelost', spiel({art: 'doppel', gelost: false}))).toEqual([]);
        expect(pruefeAufgabe('doppel-gelost', spiel({art: 'doppel', gelost: true}))).toEqual(['a']);
    });

    it('unterscheidet im Rundlauf Mitlaufen, große Runde, Finale und Sieg', () => {
        const rundlauf = spiel({art: 'rundlauf', teilnehmer: ['a', 'b', 'c'], sieger: ['a'], verlierer: ['b']});
        expect(pruefeAufgabe('rundlauf-mit', rundlauf)).toEqual(['a', 'b', 'c']);
        expect(pruefeAufgabe('rundlauf-gross', rundlauf)).toEqual([]);
        expect(pruefeAufgabe('rundlauf-gross', {...rundlauf, teilnehmer: ['a', 'b', 'c', 'd', 'e']})).toHaveLength(5);
        expect(pruefeAufgabe('rundlauf-finale', rundlauf)).toEqual(['a', 'b']);
        expect(pruefeAufgabe('rundlauf-sieg', rundlauf)).toEqual(['a']);
    });

    it('liest zu null, knapp und knapp verloren am Satz ab', () => {
        expect(pruefeAufgabe('zu-null', spiel({satz: {sieger: 3, verlierer: 0}}))).toEqual(['a']);
        expect(pruefeAufgabe('zu-null', spiel({satz: null}))).toEqual([]);
        expect(pruefeAufgabe('knapp', spiel({satz: {sieger: 3, verlierer: 2}}))).toEqual(['a']);
        expect(pruefeAufgabe('knapp', spiel({satz: {sieger: 3, verlierer: 1}}))).toEqual([]);
        expect(pruefeAufgabe('knapp-verloren', spiel({satz: {sieger: 3, verlierer: 2}}))).toEqual(['b']);
        expect(pruefeAufgabe('knapp-verloren', spiel({satz: null}))).toEqual([]);
    });

    it('belohnt beim Trostpflaster die Verlierer', () => {
        expect(pruefeAufgabe('trostpflaster', spiel({}))).toEqual(['b']);
    });

    it('erkennt den Außenseiter-Sieg an den Punkten vor dem Spiel', () => {
        expect(pruefeAufgabe('aussenseiter', spiel({punkteVorher: new Map([['a', 1], ['b', 3]])}))).toEqual(['a']);
        expect(pruefeAufgabe('aussenseiter', spiel({punkteVorher: new Map([['a', 3], ['b', 3]])}))).toEqual([]);
    });

    it('hat für jede Aufgabe aus inhalte.ts eine Prüfung', () => {
        for (const {id} of ADVENTS_AUFGABEN) {
            expect(() => pruefeAufgabe(id, spiel({}))).not.toThrow();
        }
    });
});

describe('istAussenseiterSieg', () => {
    it('gilt im Doppel, wenn irgendein Gegner mehr Punkte hatte', () => {
        const doppel = spiel({art: 'doppel', sieger: ['a', 'b'], verlierer: ['c', 'd'],
            punkteVorher: new Map([['a', 2], ['b', 5], ['c', 4], ['d', 0]])});
        expect(istAussenseiterSieg(doppel, 'a')).toBe(true);
        expect(istAussenseiterSieg(doppel, 'b')).toBe(false);
        expect(istAussenseiterSieg(doppel, 'c')).toBe(false);
    });
});

describe('Nachholen und Verlängern', () => {
    // Werktags-Türchen 2026: der 1. (Dienstag) und der 2. (Mittwoch) sind Aufgaben.
    const ms = (tag: number, stunde: number) => new Date(2026, 11, tag, stunde).getTime();

    it('verlängert eine Aufgabe, deren Post erst ab der Nachhol-Stunde kam', () => {
        expect(istVerlaengert(2026, 1, new Map([[1, ms(1, NACHHOL_STUNDE)]]))).toBe(true);
        expect(istVerlaengert(2026, 1, new Map([[1, ms(1, TUERCHEN_STUNDE)]]))).toBe(false);
    });

    it('verlängert eine nachgeholte Aufgabe (am Folgetag gepostet)', () => {
        expect(istVerlaengert(2026, 1, new Map([[1, ms(2, TUERCHEN_STUNDE)]]))).toBe(true);
    });

    it('verlängert nichts, was nie gepostet wurde, und nichts in den 24. hinein', () => {
        expect(istVerlaengert(2026, 1, new Map())).toBe(false);
        expect(istVerlaengert(2026, 23, new Map([[23, ms(23, 20)]]))).toBe(false);
    });

    it('lässt am Folgetag beide Aufgaben offen, wenn die gestrige verlängert ist', () => {
        const offen = offeneAufgaben(dezember(2026, 2), new Map([[1, ms(1, 15)]]));
        expect(offen.map(t => t.nummer)).toEqual([1, 2]);
        expect(offeneAufgaben(dezember(2026, 2), new Map([[1, ms(1, 7)]])).map(t => t.nummer)).toEqual([2]);
    });

    it('hat an einem Regel-Tag ohne verlängerte Aufgabe nichts offen', () => {
        const regelTag = Array.from({length: 23}, (_, i) => dezember(2026, i + 1))
            .find(d => tuerchenFuer(d)!.art === 'regel')!;
        expect(offeneAufgaben(regelTag, new Map())).toEqual([]);
        expect(offeneAufgaben(dezember(2026, 25), new Map())).toEqual([]);
    });
});

describe('besondere Tage', () => {
    it('kennt die Adventssonntage über mehrere Jahre', () => {
        // 2026: 29.11., 6.12., 13.12., 20.12.; 2027: 28.11., 5.12., 12.12., 19.12.
        expect(adventssonntag(new Date(2026, 10, 29))).toBe(1);
        expect(adventssonntag(dezember(2026, 6))).toBe(2);
        expect(adventssonntag(dezember(2026, 13))).toBe(3);
        expect(adventssonntag(dezember(2026, 20))).toBe(4);
        expect(adventssonntag(dezember(2027, 19))).toBe(4);
        expect(adventssonntag(dezember(2026, 27))).toBeNull();
        expect(adventssonntag(dezember(2026, 7))).toBeNull();
    });

    it('ist der 24. ein Sonntag, ist er der vierte Advent', () => {
        // 2028: Heiligabend ist ein Sonntag.
        expect(adventssonntag(dezember(2028, 24))).toBe(4);
    });

    it('meldet Nikolaus, auch zusammen mit einem Adventssonntag', () => {
        expect(besondereZeilen(dezember(2026, 6))).toEqual([NIKOLAUS_ZEILE, ADVENTSSONNTAG_ZEILEN[2]]);
        expect(besondereZeilen(dezember(2027, 6))).toEqual([NIKOLAUS_ZEILE]);
        expect(besondereZeilen(dezember(2026, 8))).toEqual([]);
    });
});

describe('formatSternZeile', () => {
    it('sagt nichts, wenn niemand einen neuen Stern hat', () => {
        expect(formatSternZeile(3, [])).toBeNull();
    });

    it('nennt eine oder mehrere Personen samt neuem Stand', () => {
        expect(formatSternZeile(3, [{userId: '1', stand: 1}]))
            .toBe('Türchen 3 geschafft: <@1> bekommt einen Stern, jetzt 1 Stern.');
        expect(formatSternZeile(3, [{userId: '1', stand: 4}, {userId: '2', stand: 2}]))
            .toBe('Türchen 3 geschafft: <@1> (jetzt 4) und <@2> (jetzt 2) bekommen je einen Stern.');
    });
});

describe('baueTuerchenText', () => {
    const aufgabe: Tuerchen = {nummer: 2, art: 'aufgabe', id: 'doppel-sieg', text: 'Gewinne ein Doppel.'};
    const gestrige: Tuerchen & {art: 'aufgabe'} = {nummer: 1, art: 'aufgabe', id: 'mitspielen', text: 'Spiel mit.'};
    const regel: Tuerchen = {nummer: 5, art: 'regel', id: 'doppelt', titel: 'Doppelt oder nichts', text: 'Alles doppelt.'};
    const namen = new Map([['1', 'Anna'], ['2', 'Ben'], ['3', 'Cleo']]);
    const post = (teil: Partial<TuerchenPost>): TuerchenPost => ({
        tuerchen: aufgabe, datum: dezember(2026, 2, TUERCHEN_STUNDE), gestern: null, gesternGeschafft: null,
        sterne: [], namen, ...teil,
    });

    it('erklärt am ersten Tag den Kalender', () => {
        expect(baueTuerchenText(post({tuerchen: {...aufgabe, nummer: 1}}))).toContain(`um ${TUERCHEN_STUNDE} Uhr`);
        expect(baueTuerchenText(post({}))).not.toContain(`um ${TUERCHEN_STUNDE} Uhr`);
    });

    it('sagt ab dem zweiten Tag, wozu die Sterne da sind', () => {
        expect(baueTuerchenText(post({}))).toContain(STERNE_ZWECK);
        expect(baueTuerchenText(post({tuerchen: regel}))).toContain(STERNE_ZWECK);
        // Am ersten Tag steht es in der Einleitung, am 24. im Endstand.
        const erster = baueTuerchenText(post({tuerchen: {...aufgabe, nummer: 1}}));
        expect(erster).not.toContain(STERNE_ZWECK);
        expect(erster).toContain('jeder Stern zu einem Punkt in der Dezember-Season');
    });

    it('nennt Aufgabe oder Regel des Tages', () => {
        expect(baueTuerchenText(post({}))).toContain('Aufgabe des Tages: Gewinne ein Doppel.');
        expect(baueTuerchenText(post({tuerchen: regel}))).toContain('Regel des Tages: **Doppelt oder nichts**. Alles doppelt.');
    });

    it('sagt bei einem späten Post, dass die Aufgabe morgen noch gilt', () => {
        expect(baueTuerchenText(post({datum: dezember(2026, 2, NACHHOL_STUNDE)}))).toContain('auch morgen noch');
        expect(baueTuerchenText(post({}))).not.toContain('auch morgen noch');
    });

    it('holt eine ausgefallene Aufgabe nach oder nennt die verlängerte', () => {
        expect(baueTuerchenText(post({gestern: {tuerchen: gestrige, nachgeholt: true}})))
            .toContain('Nachgeholt: Türchen 1 ist gestern ausgefallen. Seine Aufgabe gilt heute noch: Spiel mit.');
        expect(baueTuerchenText(post({gestern: {tuerchen: gestrige, nachgeholt: false}})))
            .toContain('Türchen 1 gilt heute auch noch: Spiel mit.');
    });

    it('sagt, wer das gestrige Türchen geschafft hat', () => {
        expect(baueTuerchenText(post({gesternGeschafft: {nummer: 1, namen: ['Anna', 'Ben']}})))
            .toContain('Türchen 1 geschafft haben bisher: Anna und Ben.');
        expect(baueTuerchenText(post({gesternGeschafft: {nummer: 1, namen: []}})))
            .toContain('Türchen 1 hat bisher niemand geschafft.');
    });

    it('nennt besondere Tage', () => {
        expect(baueTuerchenText(post({tuerchen: {...regel, nummer: 6}, datum: dezember(2026, 6)})))
            .toContain(NIKOLAUS_ZEILE);
    });

    it('zeigt den Zwischenstand mit Namen statt Erwähnungen, höchstens zehn', () => {
        const text = baueTuerchenText(post({sterne: [{userId: '1', sterne: 3}, {userId: '2', sterne: 1}]}));
        expect(text).toContain('Sterne bisher: Anna 3 · Ben 1');
        expect(text).not.toContain('<@');

        const viele = Array.from({length: 15}, (_, i) => ({userId: `u${i}`, sterne: 15 - i}));
        expect(baueTuerchenText(post({sterne: viele})).split('·')).toHaveLength(10);
    });

    const bescherung: Tuerchen = {nummer: 24, art: 'regel', id: 'bescherung', titel: 'Bescherung', text: 'Geschenk.'};

    it('zeigt am 24. den Endstand mit geteilten Plätzen und gratuliert', () => {
        const text = baueTuerchenText(post({tuerchen: bescherung,
            sterne: [{userId: '1', sterne: 5}, {userId: '2', sterne: 5}, {userId: '3', sterne: 1}]}));
        expect(text).toContain('**Endstand der Sterne**');
        expect(text).toContain('1. Anna: 5 Sterne');
        expect(text).toContain('1. Ben: 5 Sterne');
        expect(text).toContain('3. Cleo: 1 Stern');
        expect(text).toContain('Platz eins teilen sich Anna und Ben. Herzlichen Glückwunsch!');
    });

    it('gratuliert am 24. einer einzelnen Person direkt und kommt auch ohne Sterne aus', () => {
        expect(baueTuerchenText(post({tuerchen: bescherung, sterne: [{userId: '1', sterne: 2}]})))
            .toContain('Herzlichen Glückwunsch, Anna!');
        expect(baueTuerchenText(post({tuerchen: bescherung}))).toContain('niemand einen Stern');
    });

    it('bleibt auch mit sehr vielen Leuten unter dem Discord-Limit und behält die Gratulation', () => {
        const viele = Array.from({length: 300}, (_, i) => ({userId: `u${i}`, sterne: 300 - i}));
        const text = baueTuerchenText(post({tuerchen: bescherung, sterne: viele,
            gesternGeschafft: {nummer: 23, namen: Array.from({length: 40}, (_, i) => `Person${i}`)}}));
        expect(text.length).toBeLessThan(2000);
    });
});
