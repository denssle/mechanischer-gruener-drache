import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('./adventskalender.service.js', () => ({
    default: {
        getPostZeiten: vi.fn(),
        vergibStern: vi.fn(),
    },
}));

import adventskalenderService from './adventskalender.service.js';
import {AdventSpiel, formatRegelZeile, NACHHOL_STUNDE, pruefeAufgabe, tuerchenFuer, tuerchenNummer} from './kalender.js';
import {starteAdventRunde} from './runde.js';

const spiel: AdventSpiel = {
    art: 'duell', teilnehmer: ['a', 'b'], sieger: ['a'], verlierer: ['b'], satz: {sieger: 3, verlierer: 1},
    punkteVorher: new Map([['a', 0], ['b', 0]]),
};

// Feste Tage aus dem Kalender 2026 statt fester Nummern: so bleibt der Test richtig, auch wenn
// inhalte.ts wächst und die Reihenfolge sich verschiebt.
const tage2026 = Array.from({length: 23}, (_, i) => new Date(2026, 11, i + 1, 12));
const mitspielTag = [2026, 2027, 2028, 2029].flatMap(jahr => Array.from({length: 23}, (_, i) => new Date(jahr, 11, i + 1, 12)))
    .find(d => tuerchenFuer(d)?.id === 'mitspielen')!;
const doppeltTag = [2026, 2027, 2028, 2029].flatMap(jahr => Array.from({length: 23}, (_, i) => new Date(jahr, 11, i + 1, 12)))
    .find(d => tuerchenFuer(d)?.id === 'doppelt')!;

describe('starteAdventRunde', () => {
    beforeEach(() => {
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map());
        vi.mocked(adventskalenderService.vergibStern).mockResolvedValue(1);
    });

    it('ist außerhalb des Advents wirkungslos', async () => {
        const runde = starteAdventRunde(spiel, new Date(2026, 6, 1));

        expect(runde.passeAn('a', 1)).toBe(1);
        expect(runde.passeAn('b', -1)).toBe(-1);
        expect(await runde.abschluss()).toEqual([]);
        expect(adventskalenderService.vergibStern).not.toHaveBeenCalled();
    });

    it('wendet an einem Regel-Tag die Regel an und nennt, was sie bewirkt hat', async () => {
        const runde = starteAdventRunde({...spiel, punkteVorher: new Map([['a', 5], ['b', 5]])}, doppeltTag);

        expect(runde.passeAn('a', 1)).toBe(2);
        expect(runde.passeAn('b', -1)).toBe(-2);
        expect(await runde.abschluss()).toEqual(['Adventsregel heute: **Doppelt oder nichts**, dadurch <@a> **+1** extra, <@b> verliert 1 Punkt mehr.']);
    });

    // Die Untergrenze 0 rechnet die Wirkung mit: b steht bei 1 und verliert ohne Regel 1, mit Regel
    // ebenfalls nur 1 (nicht 2). Steht die Wirkung nur in der Rechnung, nicht im Stand, wird sie nicht genannt.
    it('nennt nur Wirkung, die im Stand ankommt', async () => {
        const runde = starteAdventRunde({...spiel, punkteVorher: new Map([['a', 0], ['b', 1]])}, doppeltTag);

        runde.passeAn('a', 1);
        runde.passeAn('b', -1);

        expect(await runde.abschluss()).toEqual(['Adventsregel heute: **Doppelt oder nichts**, dadurch <@a> **+1** extra.']);
    });

    it('sagt, wenn die Regel bei diesem Spiel nichts bewirkt hat', async () => {
        const runde = starteAdventRunde({...spiel, punkteVorher: new Map([['a', 0], ['b', 0]])}, doppeltTag);

        runde.passeAn('b', -1);

        expect(await runde.abschluss()).toEqual(['Adventsregel heute: **Doppelt oder nichts**, bei diesem Spiel ohne Wirkung.']);
    });

    it('vergibt an einem Aufgaben-Tag Sterne mit Stand und Logzeile', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.mocked(adventskalenderService.vergibStern).mockImplementation(async (_j, _n, userId) => userId === 'a' ? 4 : null);

        const zeilen = await starteAdventRunde(spiel, mitspielTag).abschluss();

        const nummer = mitspielTag.getDate();
        expect(zeilen).toEqual([`Türchen ${nummer} geschafft: <@a> bekommt einen Stern, jetzt 4 Sterne.`]);
        expect(log).toHaveBeenCalledWith(`Adventskalender: Stern für Türchen ${nummer} an a, jetzt 4`);
        log.mockRestore();
    });

    it('vergibt auch für die verlängerte Aufgabe von gestern einen eigenen Stern', async () => {
        // Zwei Aufgaben-Tage hintereinander, der erste spät gepostet; dazu ein Spiel, mit dem jemand
        // die gestrige Aufgabe schafft (ein großer Rundlauf deckt die meisten ab).
        const heute = tage2026.find(d => {
            const vortag = tuerchenNummer(2026, d.getDate() - 1);
            return d.getDate() > 1 && tuerchenFuer(d)!.art === 'aufgabe' && vortag?.art === 'aufgabe'
                && pruefeAufgabe(vortag.id, {...spiel, art: 'rundlauf', teilnehmer: ['a', 'b', 'c', 'd', 'e'],
                    satz: {sieger: 3, verlierer: 2}}).length > 0;
        })!;
        const gestern = heute.getDate() - 1;
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(
            new Map([[gestern, new Date(2026, 11, gestern, NACHHOL_STUNDE + 1).getTime()]]));
        const alleSchaffenEs: AdventSpiel = {...spiel, art: 'rundlauf', teilnehmer: ['a', 'b', 'c', 'd', 'e'],
            satz: {sieger: 3, verlierer: 2}};

        await starteAdventRunde(alleSchaffenEs, heute).abschluss();

        const erwartet = [gestern, heute.getDate()].flatMap(nummer => {
            const t = tuerchenNummer(2026, nummer)!;
            return t.art === 'aufgabe' ? pruefeAufgabe(t.id, alleSchaffenEs).map(userId => [2026, nummer, userId]) : [];
        });
        expect(vi.mocked(adventskalenderService.vergibStern).mock.calls).toEqual(erwartet);
        expect(erwartet.some(([, nummer]) => nummer === gestern)).toBe(true);
    });

    it('lässt das Spiel heil, wenn das Speichern scheitert', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(adventskalenderService.vergibStern).mockRejectedValue(new Error('Redis weg'));

        expect(await starteAdventRunde(spiel, mitspielTag).abschluss()).toEqual([]);
        expect(error).toHaveBeenCalledWith('Fehler beim Vergeben der Adventssterne:', expect.any(Error));
        error.mockRestore();
    });
});

describe('formatRegelZeile', () => {
    // Bescherung und Trostpreis: wer verliert, bekommt keinen Punkt, er verliert nur keinen.
    it('schreibt bei verhinderten Verlusten "verliert nichts" statt "+1"', () => {
        expect(formatRegelZeile({titel: 'Bescherung'}, [
            {userId: 'a', ohne: 1, mit: 2},
            {userId: 'b', ohne: -1, mit: 0},
        ])).toBe('Adventsregel heute: **Bescherung**, dadurch <@a> **+1** extra, <@b> verliert nichts.');
    });

    // Heute von keiner Regel erreicht, aber die Zeile soll auch dann stimmen.
    it('nennt einen Gewinn statt eines Verlusts und einen verkleinerten Gewinn mit Verb', () => {
        expect(formatRegelZeile({titel: 'X'}, [{userId: 'b', ohne: -1, mit: 1}, {userId: 'a', ohne: 3, mit: 1}]))
            .toBe('Adventsregel heute: **X**, dadurch <@b> **+1** statt eines Verlusts, <@a> bekommt 2 Punkte weniger.');
    });

    it('nennt auch teilweise verhinderte Verluste', () => {
        expect(formatRegelZeile({titel: 'X'}, [{userId: 'b', ohne: -3, mit: -1}]))
            .toBe('Adventsregel heute: **X**, dadurch <@b> verliert 2 Punkte weniger.');
    });
});
