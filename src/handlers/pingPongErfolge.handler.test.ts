import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('../services/pingPong.service.js', () => ({
    default: {
        getErfolge: vi.fn(),
        schalteErfolgFrei: vi.fn(),
        merkeTaktikSieg: vi.fn(),
    },
}));

import pingPongService from '../services/pingPong.service.js';
import {ERFOLGE_KOMPLETT, ERFOLGE_LEER, FREISCHALTUNGEN} from '../data/pingpongTexte.js';
import {
    ERFOLGE,
    ErfolgsAnlass,
    ermittleNeueErfolge,
    formatErfolgsUebersicht,
    formatFreischaltung,
    pruefeErfolge,
} from './pingPongErfolge.handler.js';

const anlass = (felder: Partial<ErfolgsAnlass> = {}): ErfolgsAnlass => ({
    userId: '111', art: 'duell', gewonnen: true, satz: {eigene: 3, gegner: 1}, punkteNachher: 1, ...felder,
});
// Der Wortlaut der Freischalt-Zeile wechselt; jede Fassung nennt die Person und jeden Erfolg
// samt Bedingung ("**Name** – Beschreibung").
const freischaltung = (userId: string, ids: string[]) => expect.toSatisfy((text: string) =>
    text.includes(`<@${userId}>`)
    && ids.every(id => {
        const erfolg = ERFOLGE.find(e => e.id === id)!;
        return text.includes(`**${erfolg.name}** – ${erfolg.beschreibung}`);
    }));

const neu = (felder: Partial<ErfolgsAnlass>, bisher: string[] = [], taktik: string[] = []) =>
    ermittleNeueErfolge(anlass(felder), new Set(bisher), new Set(taktik));

describe('ERFOLGE', () => {
    // Die IDs stehen in Redis - eine doppelte ID würde zwei Erfolge zu einem verschmelzen.
    it('hat eindeutige IDs und Namen', () => {
        expect(new Set(ERFOLGE.map(e => e.id)).size).toBe(ERFOLGE.length);
        expect(new Set(ERFOLGE.map(e => e.name)).size).toBe(ERFOLGE.length);
    });
});

describe('ermittleNeueErfolge', () => {
    it('schaltet den Sieg der jeweiligen Spielart frei', () => {
        expect(neu({art: 'duell'})).toContain('duell-sieg');
        expect(neu({art: 'ansage'})).toContain('ansage-sieg');
        expect(neu({art: 'taktik', satz: null})).toContain('taktik-sieg');
        expect(neu({art: 'rundlauf'})).toContain('rundlauf-sieg');
        expect(neu({art: 'doppel'})).toContain('doppel-sieg');
        expect(neu({art: 'duell', gewonnen: false})).not.toContain('duell-sieg');
    });

    it('liefert nichts, was die Person schon hat', () => {
        expect(neu({art: 'duell'}, ['duell-sieg'])).not.toContain('duell-sieg');
    });

    it('erkennt die Spielstände', () => {
        expect(neu({satz: {eigene: 3, gegner: 0}})).toContain('zu-null');
        expect(neu({satz: {eigene: 3, gegner: 2}})).toContain('krimi');
        expect(neu({satz: {eigene: 3, gegner: 1}})).not.toEqual(expect.arrayContaining(['zu-null']));
        expect(neu({gewonnen: false, satz: {eigene: 2, gegner: 3}})).toEqual(['netztroll']);
        expect(neu({gewonnen: false, satz: {eigene: 0, gegner: 3}})).toEqual([]);
        // Ohne Satz (Taktik nach Aktion, Rundlauf vor dem Finale) kein Spielstand-Erfolg.
        expect(neu({satz: null})).not.toEqual(expect.arrayContaining(['zu-null']));
        expect(neu({gewonnen: false, satz: null})).toEqual([]);
    });

    it('erkennt Serien ab der jeweiligen Länge', () => {
        expect(neu({siegesserie: 2})).not.toContain('serie-3');
        expect(neu({siegesserie: 3})).toContain('serie-3');
        expect(neu({siegesserie: 10})).toEqual(expect.arrayContaining(['serie-3', 'serie-5', 'serie-10']));
        expect(neu({beendetePechstraehne: 4})).not.toContain('comeback');
        expect(neu({beendetePechstraehne: 5})).toContain('comeback');
        expect(neu({gewonnen: false, satz: null, pechstraehne: 10})).toEqual(['unverwuestlich']);
    });

    it('vergibt den Taktikfuchs erst mit der dritten Aktion', () => {
        expect(neu({art: 'taktik'}, [], ['lupfer', 'konter'])).not.toContain('taktikfuchs');
        expect(neu({art: 'taktik'}, [], ['lupfer', 'konter', 'schmetterball'])).toContain('taktikfuchs');
    });

    it('verlangt für Volles Haus einen gewonnenen Rundlauf mit sechs Leuten', () => {
        expect(neu({art: 'rundlauf', teilnehmerzahl: 5})).not.toContain('volles-haus');
        expect(neu({art: 'rundlauf', teilnehmerzahl: 6})).toContain('volles-haus');
        expect(neu({art: 'rundlauf', teilnehmerzahl: 6, gewonnen: false, satz: null})).not.toContain('volles-haus');
    });

    it('zählt Punkte auch bei einer Niederlage', () => {
        expect(neu({gewonnen: false, satz: null, punkteNachher: 10})).toEqual(['zweistellig']);
        expect(neu({punkteNachher: 25})).toEqual(expect.arrayContaining(['zweistellig', 'viertelhundert']));
        expect(neu({punkteNachher: 25})).not.toContain('halbes-hundert');
    });

    // Wer schon weit über einer Stufe steht, bekommt beim nächsten Spiel alle darunter auf einmal.
    it('schaltet die hohen Punktestufen gestaffelt frei', () => {
        const stufen = ['zweistellig', 'viertelhundert', 'halbes-hundert', 'dreiviertel', 'dreistellig', 'legende'];
        const punkte = (n: number) => neu({punkteNachher: n}).filter(id => stufen.includes(id));

        expect(punkte(80)).toEqual(stufen.slice(0, 4));
        expect(punkte(100)).toEqual(stufen.slice(0, 5));
        expect(punkte(149)).toEqual(stufen.slice(0, 5));
        expect(punkte(150)).toEqual(stufen);
        expect(neu({punkteNachher: 150}, stufen.slice(0, 4))).toEqual(expect.arrayContaining(['dreistellig', 'legende']));
    });

    it('vergibt den Allrounder, sobald die fünfte Spielart dazukommt', () => {
        const vier = ['duell-sieg', 'ansage-sieg', 'taktik-sieg', 'rundlauf-sieg'];
        expect(neu({art: 'doppel'}, vier)).toEqual(expect.arrayContaining(['doppel-sieg', 'allrounder']));
        expect(neu({art: 'duell'}, vier)).not.toContain('allrounder');
        expect(neu({art: 'doppel'}, [...vier, 'doppel-sieg', 'allrounder'])).not.toContain('allrounder');
    });

    it('liefert in der Reihenfolge der Liste', () => {
        const ids = neu({art: 'doppel', satz: {eigene: 3, gegner: 0}, siegesserie: 3},
            ['duell-sieg', 'ansage-sieg', 'taktik-sieg', 'rundlauf-sieg']);
        const reihenfolge = ERFOLGE.map(e => e.id);
        expect(ids).toEqual([...ids].sort((a, b) => reihenfolge.indexOf(a) - reihenfolge.indexOf(b)));
        expect(ids).toEqual(['doppel-sieg', 'allrounder', 'zu-null', 'serie-3']);
    });
});

describe('formatFreischaltung', () => {
    it('nennt Person und Namen der Erfolge, egal welche Fassung', () => {
        for (let i = 0; i < 30; i++) {
            expect(formatFreischaltung('111', ['serie-3', 'zu-null'])).toEqual(freischaltung('111', ['serie-3', 'zu-null']));
        }
    });

    it('nennt die Bedingung: einer in der Zeile, mehrere als Liste darunter', () => {
        const einer = formatFreischaltung('111', ['serie-3']);
        expect(einer).toContain('**Hattrick** – Drei Siege in Folge.');
        expect(einer).not.toContain('\n');

        const mehrere = formatFreischaltung('111', ['serie-3', 'zu-null']);
        expect(mehrere).toContain('\n- **Hattrick** – Drei Siege in Folge.');
        expect(mehrere).toContain('\n- **Zu null** – Ein Match 3:0 gewonnen.');
    });

    it('jede Fassung nennt Person und Liste genau einmal', () => {
        for (const fassung of FREISCHALTUNGEN) {
            for (const anzahl of [1, 2]) {
                const text = fassung('<@111>', 'LISTE', anzahl);
                expect(text.split('<@111>')).toHaveLength(2);
                expect(text.split('LISTE')).toHaveLength(2);
            }
        }
    });
});

describe('formatErfolgsUebersicht', () => {
    // Die Übersicht listet jeden Erfolg samt Bedingung - mit jedem neuen wächst sie. Discord
    // nimmt höchstens 2000 Zeichen, gemessen mit dem längsten möglichen Anzeigenamen (32).
    it('bleibt mit allen Erfolgen unter dem Discord-Limit von 2000 Zeichen', () => {
        const name = 'x'.repeat(32);
        const laengste = Math.max(
            formatErfolgsUebersicht(name, new Set()).length,
            formatErfolgsUebersicht(name, new Set(ERFOLGE.map(e => e.id))).length,
            formatErfolgsUebersicht(name, new Set([ERFOLGE[0].id])).length,
        );
        expect(laengste).toBeLessThan(2000);
    });

    it('trennt Freigeschaltetes und Offenes', () => {
        const text = formatErfolgsUebersicht('Asca', new Set(['serie-3']));
        expect(text).toContain(`**Erfolge von Asca** (1 von ${ERFOLGE.length})`);
        expect(text.indexOf('**Hattrick**')).toBeLessThan(text.indexOf('Noch offen:'));
        expect(text).toContain('**Zu null** – Ein Match 3:0 gewonnen.');
    });

    it('ermutigt, wenn noch nichts da ist, und gratuliert, wenn alles da ist', () => {
        const leer = formatErfolgsUebersicht('Asca', new Set());
        expect(ERFOLGE_LEER.some(zeile => leer.includes(zeile))).toBe(true);
        expect(leer).not.toContain('Freigeschaltet:');

        const alles = formatErfolgsUebersicht('Asca', new Set(ERFOLGE.map(e => e.id)));
        expect(ERFOLGE_KOMPLETT.some(zeile => alles.includes(zeile))).toBe(true);
        expect(alles).not.toContain('Noch offen');
    });

    it('lässt unbekannte IDs still weg', () => {
        expect(formatErfolgsUebersicht('Asca', new Set(['gibt-es-nicht']))).toContain(`(0 von ${ERFOLGE.length})`);
    });

    // Discord nimmt höchstens 2000 Zeichen. Ein langer Name (32 Zeichen ist Discords Grenze) eingerechnet.
    it('bleibt unter dem Discord-Limit', () => {
        expect(formatErfolgsUebersicht('x'.repeat(32), new Set()).length).toBeLessThanOrEqual(2000);
        expect(formatErfolgsUebersicht('x'.repeat(32), new Set(['serie-3'])).length).toBeLessThanOrEqual(2000);
    });
});

describe('pruefeErfolge', () => {
    beforeEach(() => {
        vi.mocked(pingPongService.getErfolge).mockResolvedValue([]);
        vi.mocked(pingPongService.schalteErfolgFrei).mockResolvedValue(true);
        vi.mocked(pingPongService.merkeTaktikSieg).mockResolvedValue([]);
    });

    it('schaltet frei und liefert eine Zeile je Person mit Neuem', async () => {
        const zeilen = await pruefeErfolge([
            anlass({userId: '111', satz: {eigene: 3, gegner: 0}}),
            anlass({userId: '222', gewonnen: false, satz: {eigene: 0, gegner: 3}}),
        ]);

        expect(zeilen).toEqual([freischaltung('111', ['duell-sieg', 'zu-null'])]);
        expect(pingPongService.schalteErfolgFrei).toHaveBeenCalledWith('111', 'duell-sieg');
        expect(pingPongService.schalteErfolgFrei).toHaveBeenCalledWith('111', 'zu-null');
    });

    // Laufen zwei Spiele derselben Person gleichzeitig, hat das andere den Erfolg schon eingetragen.
    it('verkündet nur, was SADD als neu meldet', async () => {
        vi.mocked(pingPongService.schalteErfolgFrei).mockResolvedValueOnce(false);

        const zeilen = await pruefeErfolge([anlass({satz: {eigene: 3, gegner: 0}})]);

        expect(zeilen).toEqual([freischaltung('111', ['zu-null'])]);
    });

    it('merkt sich Taktik-Aktionen nur bei einem Sieg', async () => {
        await pruefeErfolge([anlass({art: 'taktik', satz: null, taktikAktion: 'konter'})]);
        expect(pingPongService.merkeTaktikSieg).toHaveBeenCalledWith('111', 'konter');

        vi.mocked(pingPongService.merkeTaktikSieg).mockClear();
        await pruefeErfolge([anlass({art: 'taktik', satz: null, gewonnen: false, taktikAktion: 'konter'})]);
        expect(pingPongService.merkeTaktikSieg).not.toHaveBeenCalled();
    });

    it('wirft nie und prüft die übrigen Personen weiter', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(pingPongService.getErfolge).mockRejectedValueOnce(new Error('Redis weg'));

        const zeilen = await pruefeErfolge([anlass({userId: '111'}), anlass({userId: '222'})]);

        expect(zeilen).toEqual([freischaltung('222', ['duell-sieg'])]);
        expect(error).toHaveBeenCalledWith(expect.stringContaining('Erfolge für 111'), expect.any(Error));
        error.mockRestore();
    });
});
