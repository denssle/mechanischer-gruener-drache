import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('../services/pingPong.service.js', () => ({
    default: {
        getErfolge: vi.fn(),
        schalteErfolgFrei: vi.fn(),
        merkeTaktikSieg: vi.fn(),
        merkeSeasonUeber100: vi.fn(),
        getLastSeason: vi.fn(),
    },
}));

vi.mock('../services/pingPongSpiele.service.js', () => ({default: {getAlleSpiele: vi.fn()}}));

// Die echte Auflösung zieht client mit, hier genügt: gibt es das Emoji oder nicht.
vi.mock('../services/serverEmoji.service.js', () => ({serverEmoji: vi.fn(() => null)}));

import pingPongService from '../services/pingPong.service.js';
import pingPongSpieleService, {PingPongSpiel} from '../services/pingPongSpiele.service.js';
import {serverEmoji} from '../services/serverEmoji.service.js';
import {teileInNachrichten} from '../services/nachricht.service.js';
import {ERFOLGE_KOMPLETT, ERFOLGE_LEER, FREISCHALTUNGEN} from '../data/pingpongTexte.js';
import {
    baueVerlauf,
    erfuellteVerlaufsErfolge,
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
    ermittleNeueErfolge(anlass(felder), new Set(bisher), {taktikSiege: new Set(taktik)});

// --- Spielprotokoll-Bausteine ---------------------------------------------------------------------

// Lokale Zeit (wie auf dem Host): Tag im Dezember 2026, Stunde, Minute.
const um = (tag: number, stunde = 18, minute = 0) => new Date(2026, 11, tag, stunde, minute).getTime();
let uhr = um(1);
// Jedes Spiel eine Minute nach dem vorigen, damit die Reihenfolge stimmt.
const naechsteZeit = () => (uhr += 60_000);

const duell = (sieger: string, verlierer: string, satz: [number, number] = [3, 1],
               extra: Partial<PingPongSpiel> = {}): PingPongSpiel => ({
    zeit: naechsteZeit(), art: 'duell', sieger: [sieger], verlierer: [verlierer],
    satz: {sieger: satz[0], verlierer: satz[1]}, ...extra,
});
// Aus Sicht von '111': gewonnen oder verloren gegen `gegner`.
const sieg = (gegner = '222', satz: [number, number] = [3, 1], extra: Partial<PingPongSpiel> = {}) =>
    duell('111', gegner, satz, extra);
const niederlage = (gegner = '222', satz: [number, number] = [3, 1], extra: Partial<PingPongSpiel> = {}) =>
    duell(gegner, '111', satz, extra);
const wiederhole = (anzahl: number, spiel: () => PingPongSpiel) => Array.from({length: anzahl}, spiel);

const erfuellt = (spiele: PingPongSpiel[], userId = '111') => erfuellteVerlaufsErfolge(baueVerlauf(userId, spiele));

describe('ERFOLGE', () => {
    // Die IDs stehen in Redis - eine doppelte ID würde zwei Erfolge zu einem verschmelzen.
    it('hat eindeutige IDs und Namen', () => {
        expect(new Set(ERFOLGE.map(e => e.id)).size).toBe(ERFOLGE.length);
        expect(new Set(ERFOLGE.map(e => e.name)).size).toBe(ERFOLGE.length);
    });

    it('hat genau eine Quelle je Erfolg (Spiel oder Protokoll)', () => {
        for (const erfolg of ERFOLGE) {
            expect(Boolean(erfolg.erreicht) !== Boolean(erfolg.imVerlauf), erfolg.id).toBe(true);
        }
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

    // Anders als die Stufen nur bei genau dieser Zahl: wer drüber ist, muss wieder dort landen.
    it('vergibt 67 und 69 nur bei genau diesem Punktestand', () => {
        expect(neu({punkteNachher: 66})).not.toContain('punkte-67');
        expect(neu({punkteNachher: 67})).toContain('punkte-67');
        expect(neu({punkteNachher: 68})).not.toEqual(expect.arrayContaining(['punkte-67']));
        expect(neu({gewonnen: false, satz: null, punkteNachher: 69})).toContain('punkte-69');
        expect(neu({punkteNachher: 70})).not.toEqual(expect.arrayContaining(['punkte-69']));
    });

    it('vergibt den Wiederholungstäter ab drei Seasons mit 100 Punkten', () => {
        const mit = (seasons: number) => ermittleNeueErfolge(anlass({punkteNachher: 100}), new Set(), {seasonsUeber100: seasons});
        expect(mit(2)).not.toContain('wiederholungstaeter');
        expect(mit(3)).toContain('wiederholungstaeter');
    });

    it('übernimmt die Verlaufs-Erfolge, die das Protokoll meldet', () => {
        const ids = ermittleNeueErfolge(anlass({gewonnen: false, satz: null}), new Set(['spiele-100']),
            {imVerlauf: new Set(['spiele-100', 'spiele-500'])});
        expect(ids).toEqual(['spiele-500']);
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

describe('baueVerlauf', () => {
    it('trennt Teilnahmen von Matches: im Rundlauf zählt nur das Finale als Match', () => {
        const rundlauf: PingPongSpiel = {
            zeit: naechsteZeit(), art: 'rundlauf', sieger: ['333'], verlierer: ['222', '111', '444'],
            satz: {sieger: 3, verlierer: 1},
        };
        expect(baueVerlauf('111', [rundlauf])).toMatchObject({spiele: [rundlauf], matches: []});
        expect(baueVerlauf('222', [rundlauf]).matches).toMatchObject([{gewonnen: false, gegner: ['333']}]);
    });

    it('dreht den Satz auf die Sicht der Person', () => {
        expect(baueVerlauf('111', [niederlage('222', [3, 2])]).matches[0].satz).toEqual({eigene: 2, gegner: 3});
        expect(baueVerlauf('111', [sieg('222', [3, 0])]).matches[0].satz).toEqual({eigene: 3, gegner: 0});
    });

    it('merkt sich, wessen Siegesserie die Person beendet hat', () => {
        const serie = wiederhole(5, () => duell('222', '333'));
        expect(baueVerlauf('111', [...serie, sieg('222')]).matches[0].beendeteGegnerSerie).toBe(5);
        // Eine Niederlage dazwischen setzt die Serie zurück, wie in verarbeiteSerie.
        expect(baueVerlauf('111', [...serie, duell('333', '222'), sieg('222')]).matches[0].beendeteGegnerSerie).toBe(0);
    });
});

describe('Verlaufs-Erfolge', () => {
    it('Serien von Spielständen: 2:3, 3:2 und 3:0 in Folge', () => {
        const knapp = () => niederlage('222', [3, 2]);
        expect(erfuellt(wiederhole(2, knapp))).not.toContain('knapp-3');
        expect(erfuellt(wiederhole(3, knapp))).toContain('knapp-3');
        expect(erfuellt([knapp(), knapp(), niederlage(), knapp()])).not.toContain('knapp-3');
        expect(erfuellt(wiederhole(5, knapp))).toContain('netz-fluch-5');

        expect(erfuellt(wiederhole(5, () => sieg('222', [3, 2])))).toContain('netz-liebling-5');
        expect(erfuellt(wiederhole(3, () => sieg('222', [3, 0])))).toContain('abriss-3');
        // Ein Taktikduell ohne Satz unterbricht die Folge, es ist auch ein Match.
        expect(erfuellt([sieg('222', [3, 0]), sieg('222', [3, 0]), {...sieg(), art: 'taktik', satz: null}, sieg('222', [3, 0])]))
            .not.toContain('abriss-3');
    });

    it('0:3 verloren: einmal und fünfzigmal', () => {
        expect(erfuellt([niederlage('222', [3, 0])])).toContain('netz-opfer');
        expect(erfuellt([sieg('222', [3, 0])])).not.toContain('netz-opfer');
        expect(erfuellt(wiederhole(49, () => niederlage('222', [3, 0])))).not.toContain('ball-schuld-50');
        expect(erfuellt(wiederhole(50, () => niederlage('222', [3, 0])))).toContain('ball-schuld-50');
    });

    it('Abfolgen: Netztroll weint, Achterbahn, Totalschaden', () => {
        expect(erfuellt([...wiederhole(10, niederlage), sieg()])).toContain('netz-weint');
        expect(erfuellt([...wiederhole(9, niederlage), sieg()])).not.toContain('netz-weint');

        const wechsel = Array.from({length: 10}, (_, i) => i % 2 === 0 ? niederlage() : sieg());
        expect(erfuellt(wechsel)).toContain('achterbahn');
        expect(erfuellt(wechsel.slice(0, 9))).not.toContain('achterbahn');

        expect(erfuellt([...wiederhole(5, sieg), ...wiederhole(5, niederlage)])).toContain('totalschaden');
        expect(erfuellt([...wiederhole(5, niederlage), ...wiederhole(5, sieg)])).not.toContain('totalschaden');
    });

    it('Alle gegen mich: fünf verschiedene Gegner in einer Pechsträhne', () => {
        const fuenf = ['2', '3', '4', '5', '6'].map(gegner => niederlage(gegner));
        expect(erfuellt(fuenf)).toContain('alle-gegen-mich');
        expect(erfuellt(wiederhole(5, () => niederlage('222')))).not.toContain('alle-gegen-mich');
        expect(erfuellt([...fuenf.slice(0, 4), sieg(), niederlage('6')])).not.toContain('alle-gegen-mich');
    });

    it('Revanche: gewonnen gegen jemanden, gegen den das Match davor verloren ging', () => {
        expect(erfuellt([niederlage('222'), sieg('333'), sieg('222')])).toContain('revanche');
        expect(erfuellt([niederlage('222'), sieg('222', [3, 1]), sieg('222')]).has('revanche')).toBe(true);
        expect(erfuellt([sieg('222'), sieg('222')])).not.toContain('revanche');
        expect(erfuellt([niederlage('222'), sieg('333')])).not.toContain('revanche');
    });

    it('Serienkiller: eine Siegesserie von mindestens fünf beendet', () => {
        expect(erfuellt([...wiederhole(5, () => duell('222', '333')), sieg('222')])).toContain('serienkiller');
        expect(erfuellt([...wiederhole(4, () => duell('222', '333')), sieg('222')])).not.toContain('serienkiller');
    });

    it('Rundlauf: der ewige Zweite ist, wer das Finale verliert', () => {
        const zweiter = (): PingPongSpiel => ({
            zeit: naechsteZeit(), art: 'rundlauf', sieger: ['222'], verlierer: ['111', '333'], satz: {sieger: 3, verlierer: 1},
        });
        expect(erfuellt(wiederhole(50, zweiter))).toContain('zweiter-50');
        expect(erfuellt(wiederhole(49, zweiter))).not.toContain('zweiter-50');
        expect(erfuellt(wiederhole(50, zweiter), '333')).not.toContain('zweiter-50');
    });

    it('Taktik: zehn Siege je Aktion, die Aktion der Gegenseite zählt nicht', () => {
        const taktik = (aktion: 'schmetterball' | 'konter' | 'lupfer') => () =>
            sieg('222', [3, 1], {art: 'taktik', satz: null, aktionen: {'111': aktion, '222': 'lupfer'}});
        expect(erfuellt(wiederhole(10, taktik('schmetterball')))).toContain('schmetterball-10');
        expect(erfuellt(wiederhole(10, taktik('konter')))).toContain('konter-10');
        expect(erfuellt(wiederhole(9, taktik('lupfer')))).not.toContain('lupfer-10');
        expect(erfuellt(wiederhole(10, taktik('konter')), '222')).not.toContain('lupfer-10');
    });

    it('Große Klappe zählt nur selbst angesagte Niederlagen', () => {
        const geplatzt = () => niederlage('222', [3, 1], {art: 'ansage', ansager: '111'});
        const herausgefordert = () => niederlage('222', [3, 1], {art: 'ansage', ansager: '222'});
        expect(erfuellt(wiederhole(25, geplatzt))).toContain('grosse-klappe-25');
        expect(erfuellt(wiederhole(25, herausgefordert))).not.toContain('grosse-klappe-25');
    });

    it('Doppel: derselbe Partner und viele verschiedene', () => {
        const doppel = (partner: string): PingPongSpiel => ({
            zeit: naechsteZeit(), art: 'doppel', sieger: ['111', partner], verlierer: ['8', '9'], satz: {sieger: 3, verlierer: 1},
        });
        expect(erfuellt(wiederhole(25, () => doppel('222')))).toContain('duo-25');
        expect(erfuellt(wiederhole(24, () => doppel('222')))).not.toContain('duo-25');
        const partner = Array.from({length: 10}, (_, i) => doppel(`p${i}`));
        expect(erfuellt(partner)).toContain('partnertausch-10');
        expect(erfuellt(partner.slice(1))).not.toContain('partnertausch-10');
    });

    it('Mengen: Spiele, Spiele an einem Tag, Erzfeind, Gegner und Besiegte', () => {
        uhr = um(9, 6, 0);
        expect(erfuellt(wiederhole(99, sieg))).not.toContain('spiele-100');
        expect([...erfuellt(wiederhole(100, sieg))]).toEqual(expect.arrayContaining(['spiele-100', 'tag-100']));

        // 100 Spiele, aber über zwei Tage verteilt.
        uhr = um(10, 23, 0);
        expect(erfuellt(wiederhole(100, sieg))).not.toContain('tag-100');

        expect(erfuellt(wiederhole(250, () => niederlage('222')))).toContain('erzfeind-250');
        expect(erfuellt(wiederhole(249, () => niederlage('222')))).not.toContain('erzfeind-250');

        const gegner = (anzahl: number, spiel: (id: string) => PingPongSpiel) =>
            Array.from({length: anzahl}, (_, i) => spiel(`g${i}`));
        expect(erfuellt(gegner(20, id => niederlage(id)))).toContain('gegner-20');
        expect(erfuellt(gegner(19, id => niederlage(id)))).not.toContain('gegner-20');
        expect(erfuellt(gegner(10, id => sieg(id)))).toContain('besiegt-10');
        expect(erfuellt(gegner(10, id => sieg(id)))).not.toContain('besiegt-15');
        expect(erfuellt(gegner(15, id => sieg(id)))).toContain('besiegt-15');
    });

    it('Uhrzeiten zählen nur bei einem Sieg, in lokaler Zeit', () => {
        const siegUm = (stunde: number, minute = 0) => sieg('222', [3, 1], {zeit: um(5, stunde, minute)});
        expect(erfuellt([siegUm(13, 4)])).toContain('uhrzeit-1304');
        expect(erfuellt([siegUm(13, 5)])).not.toContain('uhrzeit-1304');
        expect(erfuellt([niederlage('222', [3, 1], {zeit: um(5, 13, 4)})])).not.toContain('uhrzeit-1304');

        expect(erfuellt([siegUm(0)])).toContain('nachtschwaermer');
        expect(erfuellt([siegUm(3, 59)])).toContain('nachtschwaermer');
        expect(erfuellt([siegUm(4)])).not.toContain('nachtschwaermer');

        expect(erfuellt([siegUm(5)])).toContain('frueh-uebt-sich');
        expect(erfuellt([siegUm(6, 59)])).toContain('frueh-uebt-sich');
        expect(erfuellt([siegUm(7)])).not.toContain('frueh-uebt-sich');
    });

    it('Die Platte gehört mir: alle fünf Spielarten an einem Tag gewonnen', () => {
        const arten = ['duell', 'ansage', 'taktik', 'rundlauf', 'doppel'] as const;
        const tag = (t: number) => arten.map((art, i): PingPongSpiel => ({
            zeit: um(t, 12, i), art, sieger: ['111', ...(art === 'doppel' ? ['333'] : [])],
            verlierer: art === 'doppel' ? ['8', '9'] : ['222'], satz: {sieger: 3, verlierer: 1},
        }));
        expect(erfuellt(tag(7))).toContain('platte-gehoert-mir');
        // Dieselben fünf, aber über zwei Tage verteilt.
        expect(erfuellt([...tag(7).slice(0, 3), ...tag(8).slice(3)])).not.toContain('platte-gehoert-mir');
    });
});

describe('formatFreischaltung', () => {
    beforeEach(() => {
        vi.mocked(serverEmoji).mockReturnValue(null);
    });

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

    it('setzt das Server-Emoji vor den Namen, fehlt es, steht nur der Name', () => {
        expect(formatFreischaltung('111', ['punkte-67'])).toContain('**Six Seven** –');
        expect(serverEmoji).toHaveBeenCalledWith('67');

        vi.mocked(serverEmoji).mockReturnValue('<:67:123>');
        expect(formatFreischaltung('111', ['punkte-67'])).toContain('<:67:123> **Six Seven** –');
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
    const text = (name: string, freigeschaltet: string[]) => formatErfolgsUebersicht(name, new Set(freigeschaltet)).join('\n');

    // Die Übersicht listet jeden Erfolg samt Bedingung und passt längst nicht mehr in eine Nachricht.
    // Der Aufrufer teilt sie, jedes Stück muss unter Discords 2000 Zeichen bleiben (32 = längster Name).
    it('lässt sich in Nachrichten unter dem Discord-Limit teilen', () => {
        const name = 'x'.repeat(32);
        for (const freigeschaltet of [[], ERFOLGE.map(e => e.id), [ERFOLGE[0].id]]) {
            for (const nachricht of teileInNachrichten(formatErfolgsUebersicht(name, new Set(freigeschaltet)))) {
                expect(nachricht.length).toBeLessThanOrEqual(2000);
            }
        }
    });

    it('trennt Freigeschaltetes und Offenes', () => {
        const uebersicht = text('Asca', ['serie-3']);
        expect(uebersicht).toContain(`**Erfolge von Asca** (1 von ${ERFOLGE.length})`);
        expect(uebersicht.indexOf('**Hattrick**')).toBeLessThan(uebersicht.indexOf('Noch offen:'));
        expect(uebersicht).toContain('**Zu null** – Ein Match 3:0 gewonnen.');
    });

    it('ermutigt, wenn noch nichts da ist, und gratuliert, wenn alles da ist', () => {
        const leer = text('Asca', []);
        expect(ERFOLGE_LEER.some(zeile => leer.includes(zeile))).toBe(true);
        expect(leer).not.toContain('Freigeschaltet:');

        const alles = text('Asca', ERFOLGE.map(e => e.id));
        expect(ERFOLGE_KOMPLETT.some(zeile => alles.includes(zeile))).toBe(true);
        expect(alles).not.toContain('Noch offen');
    });

    it('lässt unbekannte IDs still weg', () => {
        expect(text('Asca', ['gibt-es-nicht'])).toContain(`(0 von ${ERFOLGE.length})`);
    });
});

describe('pruefeErfolge', () => {
    const jetzt = um(20, 18, 30);
    // Das gerade gespielte Spiel passend zum Standard-Anlass: 111 schlägt 222.
    const aktuell = (extra: Partial<PingPongSpiel> = {}): PingPongSpiel =>
        ({zeit: jetzt, art: 'duell', sieger: ['111'], verlierer: ['222'], satz: {sieger: 3, verlierer: 1}, ...extra});

    beforeEach(() => {
        vi.mocked(pingPongService.getErfolge).mockResolvedValue([]);
        vi.mocked(pingPongService.schalteErfolgFrei).mockResolvedValue(true);
        vi.mocked(pingPongService.merkeTaktikSieg).mockResolvedValue([]);
        vi.mocked(pingPongService.merkeSeasonUeber100).mockResolvedValue(1);
        vi.mocked(pingPongService.getLastSeason).mockResolvedValue('2026-12');
        vi.mocked(pingPongSpieleService.getAlleSpiele).mockResolvedValue([]);
    });

    it('schaltet frei und liefert eine Zeile je Person mit Neuem', async () => {
        const zeilen = await pruefeErfolge([
            anlass({userId: '111', satz: {eigene: 3, gegner: 0}}),
            anlass({userId: '222', gewonnen: false, satz: {eigene: 0, gegner: 3}}),
        ], aktuell({satz: {sieger: 3, verlierer: 0}}));

        // 222 bekommt die Opfergabe aus dem Protokoll: das laufende Spiel zählt schon mit.
        expect(zeilen).toEqual([freischaltung('111', ['duell-sieg', 'zu-null']), freischaltung('222', ['netz-opfer'])]);
        expect(pingPongService.schalteErfolgFrei).toHaveBeenCalledWith('111', 'duell-sieg');
        expect(pingPongService.schalteErfolgFrei).toHaveBeenCalledWith('111', 'zu-null');
        expect(pingPongSpieleService.getAlleSpiele).toHaveBeenCalledTimes(1);
    });

    // Laufen zwei Spiele derselben Person gleichzeitig, hat das andere den Erfolg schon eingetragen.
    it('verkündet nur, was SADD als neu meldet', async () => {
        vi.mocked(pingPongService.schalteErfolgFrei).mockResolvedValueOnce(false);

        const zeilen = await pruefeErfolge([anlass({satz: {eigene: 3, gegner: 0}})], aktuell());

        expect(zeilen).toEqual([freischaltung('111', ['zu-null'])]);
    });

    it('merkt sich Taktik-Aktionen nur bei einem Sieg', async () => {
        await pruefeErfolge([anlass({art: 'taktik', satz: null, taktikAktion: 'konter'})], aktuell());
        expect(pingPongService.merkeTaktikSieg).toHaveBeenCalledWith('111', 'konter');

        vi.mocked(pingPongService.merkeTaktikSieg).mockClear();
        await pruefeErfolge([anlass({art: 'taktik', satz: null, gewonnen: false, taktikAktion: 'konter'})], aktuell());
        expect(pingPongService.merkeTaktikSieg).not.toHaveBeenCalled();
    });

    it('merkt sich die laufende Season ab 100 Punkten', async () => {
        await pruefeErfolge([anlass({punkteNachher: 99})], aktuell());
        expect(pingPongService.merkeSeasonUeber100).not.toHaveBeenCalled();

        vi.mocked(pingPongService.merkeSeasonUeber100).mockResolvedValue(3);
        vi.mocked(pingPongService.getErfolge).mockResolvedValue(['dreistellig']);
        const zeilen = await pruefeErfolge([anlass({punkteNachher: 100})], aktuell());
        expect(pingPongService.merkeSeasonUeber100).toHaveBeenCalledWith('111', '2026-12');
        expect(zeilen).toEqual([freischaltung('111', ['wiederholungstaeter'])]);
    });

    // Das Protokoll reicht bis Juli 2026 zurück: was schon vorher erfüllt war, käme sonst beim ersten
    // Spiel nach dem Deploy als Riesenliste und sprengte das Ergebnis.
    it('trägt schon vorher Erfülltes gesammelt nach, statt es einzeln zu verkünden', async () => {
        vi.mocked(pingPongService.getErfolge).mockResolvedValue(['duell-sieg']);
        vi.mocked(pingPongSpieleService.getAlleSpiele).mockResolvedValue([
            ...wiederhole(96, () => sieg('222')), ...wiederhole(3, () => duell('222', '111', [3, 0])),
        ]);

        const zeilen = await pruefeErfolge([anlass({userId: '111'}), anlass({userId: '222', gewonnen: false})], aktuell());

        // spiele-100 macht erst dieses Spiel voll -> volle Zeile. Die 0:3-Erfolge waren schon da -> Nachtrag.
        expect(zeilen[0]).toEqual(freischaltung('111', ['spiele-100']));
        expect(zeilen[0]).not.toContain('Opfergabe');
        expect(zeilen.at(-1)).toMatch(/^Aus früheren Spielen nachgetragen: <@111> \(\d+\), <@222> \(\d+\)\./);
        expect(pingPongService.schalteErfolgFrei).toHaveBeenCalledWith('111', 'netz-opfer');
    });

    it('ohne Protokoll fallen nur die Verlaufs-Erfolge aus', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(pingPongSpieleService.getAlleSpiele).mockRejectedValueOnce(new Error('Redis weg'));

        const zeilen = await pruefeErfolge([anlass({gewonnen: false, satz: {eigene: 0, gegner: 3}, punkteNachher: 10})],
            aktuell({sieger: ['222'], verlierer: ['111'], satz: {sieger: 3, verlierer: 0}}));

        expect(zeilen).toEqual([freischaltung('111', ['zweistellig'])]);
        expect(zeilen[0]).not.toContain('Opfergabe');
        expect(error).toHaveBeenCalledWith(expect.stringContaining('Spielprotokoll'), expect.any(Error));
        error.mockRestore();
    });

    it('wirft nie und prüft die übrigen Personen weiter', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(pingPongService.getErfolge).mockRejectedValueOnce(new Error('Redis weg'));

        const zeilen = await pruefeErfolge([anlass({userId: '111'}), anlass({userId: '222'})],
            aktuell({art: 'doppel', sieger: ['111', '222'], verlierer: ['8', '9']}));

        expect(zeilen).toEqual([freischaltung('222', ['duell-sieg'])]);
        expect(error).toHaveBeenCalledWith(expect.stringContaining('Erfolge für 111'), expect.any(Error));
        error.mockRestore();
    });
});
