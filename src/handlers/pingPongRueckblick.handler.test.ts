import {beforeEach, describe, expect, it, vi} from 'vitest';
import {MessageFlags} from 'discord.js';

vi.mock('../services/anzeigename.service.js', () => ({
    UNBEKANNTER_NAME: 'unbekannt',
    holeAnzeigenamen: vi.fn(async (_guild: unknown, ids: string[]) => new Map(ids.map(id => [id, `Name-${id}`]))),
}));
vi.mock('../services/pingPongSpiele.service.js', () => ({default: {getSpiele: vi.fn()}}));
vi.mock('../services/sport.service.js', () => ({default: {getAnnouncementChannel: vi.fn(), getUserEntries: vi.fn()}}));
vi.mock('./pingPong.handler.js', () => ({meldeBefehlsFehler: vi.fn()}));

import {SPORT_MEHR, SPORT_NIE, SPORT_WENIGER} from '../data/pingpongRueckblickTexte.js';
import pingPongSpieleService, {PingPongSpiel} from '../services/pingPongSpiele.service.js';
import sportService from '../services/sport.service.js';
import {meldeBefehlsFehler} from './pingPong.handler.js';
import rueckblickHandler, {
    findeRollen, formatDauer, formatRueckblick, rueckblickJahr, SportBilanz, werteJahrAus,
} from './pingPongRueckblick.handler.js';

const mittags = new Date(2026, 8, 5, 12).getTime();
const spiel = (sieger: string[], verlierer: string[], rest: Partial<PingPongSpiel> = {}): PingPongSpiel =>
    ({zeit: mittags, art: 'duell', sieger, verlierer, satz: {sieger: 3, verlierer: 1}, ...rest});
const mal = (anzahl: number, s: PingPongSpiel) => Array.from({length: anzahl}, () => s);

const ohneSport: SportBilanz = {kanalId: 'sport-1', minuten: 0, kilometer: 0};
const text = (spiele: PingPongSpiel[], userId: string, sport = ohneSport) => {
    const r = werteJahrAus(spiele, userId)!;
    const namen = new Map([...new Set(spiele.flatMap(s => [...s.sieger, ...s.verlierer]))].map(id => [id, `Name-${id}`]));
    return formatRueckblick(r, 2026, userId, namen, sport);
};

describe('werteJahrAus', () => {
    it('liefert null, wenn die Person nicht mitgespielt hat', () => {
        expect(werteJahrAus([spiel(['1'], ['2'])], '9')).toBeNull();
        expect(werteJahrAus([], '9')).toBeNull();
    });

    it('zählt im Rundlauf nur das Finale als Match', () => {
        const runde = spiel(['1'], ['2', '3'], {art: 'rundlauf'});
        expect(werteJahrAus([runde], '2')).toMatchObject({siege: 0, niederlagen: 1, vorFinaleRaus: 0});
        expect(werteJahrAus([runde], '3')).toMatchObject({siege: 0, niederlagen: 0, vorFinaleRaus: 1, gegner: []});
        expect(werteJahrAus([runde], '1')!.gegner.map(b => b.id)).toEqual(['2']);
    });

    it('trennt im Doppel Partner und Gegner', () => {
        const r = werteJahrAus([spiel(['1', '2'], ['3', '4'], {art: 'doppel'})], '3')!;
        expect(r.partner).toEqual([{id: '4', siege: 0, niederlagen: 1}]);
        expect(r.gegner.map(b => b.id)).toEqual(['1', '2']);
    });

    it('rechnet geplatzte Ansagen nur der Person an, die angesagt hat', () => {
        const spiele = [spiel(['2'], ['1'], {art: 'ansage', ansager: '1'}), spiel(['1'], ['2'], {art: 'ansage', ansager: '1'})];
        expect(werteJahrAus(spiele, '1')!.ansagen).toEqual({gesamt: 2, geplatzt: 1});
        expect(werteJahrAus(spiele, '2')!.ansagen).toEqual({gesamt: 0, geplatzt: 0});
    });

    it('teilt bei Gleichstand den besseren Rang', () => {
        const spiele = [...mal(2, spiel(['1'], ['2'])), spiel(['3'], ['4'])];
        expect(werteJahrAus(spiele, '2')).toMatchObject({rang: 1, spielerzahl: 4});
        expect(werteJahrAus(spiele, '3')).toMatchObject({rang: 3});
    });

    it('erkennt die Eigenart im Vergleich zum Server, nicht an der häufigsten Spielart', () => {
        const spiele = [
            ...mal(100, spiel(['2'], ['3'])),
            ...mal(10, spiel(['1'], ['2'])),
            ...mal(6, spiel(['1'], ['2'], {art: 'taktik', aktionen: {1: 'lupfer', 2: 'konter'}})),
        ];
        const r = werteJahrAus(spiele, '1')!;
        expect(r.lieblingsart.art).toBe('duell');
        expect(r.eigenart).toBe('lupfer');
    });

    it('findet keine Eigenart, wenn alle dasselbe spielen', () => {
        expect(werteJahrAus(mal(20, spiel(['1'], ['2'])), '1')!.eigenart).toBeNull();
    });
});

describe('findeRollen', () => {
    it('braucht fünf Begegnungen und unterscheidet Angstgegner und Lieblingsopfer', () => {
        const rollen = findeRollen(werteJahrAus([
            ...mal(5, spiel(['2'], ['1'])), ...mal(6, spiel(['1'], ['3'])), ...mal(4, spiel(['4'], ['1'])),
        ], '1')!);
        expect(rollen.stammgegner?.id).toBe('3');
        expect(rollen.angstgegner?.id).toBe('2');
        expect(rollen.lieblingsopfer?.id).toBe('3');
        expect(rollen.partner).toBeNull();
    });
});

describe('formatRueckblick', () => {
    it('rechnet 1,5 Minuten pro Spiel und verweist auf den Sport-Kanal', () => {
        expect(text(mal(100, spiel(['1'], ['2'])), '1'))
            .toContain('Du hast **2,5 Stunden** mit Ping-Pong verbracht. Das wäre in <#sport-1> besser aufgehoben gewesen.');
    });

    it('kommt ohne eingestellten Sport-Kanal aus', () => {
        expect(text([spiel(['1'], ['2'])], '1', {...ohneSport, kanalId: null})).toContain('Das wäre im Sport-Kanal besser');
    });

    it('vergleicht mit dem eingetragenen Sport', () => {
        const spiele = mal(20, spiel(['1'], ['2'])); // 30 Minuten
        const enthaeltEine = (t: string, liste: string[]) => liste.some(zeile => t.includes(zeile));
        expect(enthaeltEine(text(spiele, '1'), SPORT_NIE)).toBe(true);
        expect(enthaeltEine(text(spiele, '1', {...ohneSport, minuten: 10}), SPORT_WENIGER)).toBe(true);
        expect(enthaeltEine(text(spiele, '1', {...ohneSport, minuten: 60}), SPORT_MEHR)).toBe(true);
        expect(text(spiele, '1', {...ohneSport, kilometer: 12.5}))
            .toContain('Im Sport-Protokoll stehen für 2026 **12,5 km**.');
    });

    it('beherrscht die Einzahl', () => {
        const spiele = Array.from({length: 10}, (_, i) =>
            spiel(i === 0 ? ['1'] : ['2'], i === 0 ? ['2'] : ['1'], {zeit: new Date(2026, 8, i + 1, 12).getTime()}));
        const t = text(spiele, '1');
        expect(t).toContain('**1 Sieg, 9 Niederlagen**');
        expect(t).toContain('mit 1 Spiel.');
    });

    it('gibt Wenigspielern nur die Kurzfassung', () => {
        const t = text([spiel(['1'], ['2'])], '1');
        expect(t).toContain('Das waren **1** Spiel.');
        expect(t).not.toContain('Persönlichkeit');
    });

    it('nennt den Beginn der Zählung nur, wenn er nicht im Januar liegt', () => {
        expect(text([spiel(['1'], ['2'])], '1')).toContain('Mitgezählt seit dem 5. September.');
        expect(text([spiel(['1'], ['2'], {zeit: new Date(2026, 0, 2, 12).getTime()})], '1')).not.toContain('Mitgezählt');
    });

    // Längster Fall: alle Absätze da, dazu 32 Zeichen lange Namen, von denen jedes entschärft ist.
    it('bleibt auch voll ausgebaut unter 2000 Zeichen', () => {
        const spiele = [
            ...mal(900, spiel(['1'], ['2'], {art: 'ansage', ansager: '1'})),
            ...mal(950, spiel(['3'], ['1'], {art: 'ansage', ansager: '1'})),
            ...mal(800, spiel(['1', '4'], ['5', '6'], {art: 'doppel'})),
            ...mal(700, spiel(['5'], ['6', '1'], {art: 'rundlauf'})),
        ];
        const lang = new Map(['1', '2', '3', '4', '5', '6'].map(id => [id, '\\_'.repeat(32)]));
        const sport = {kanalId: '1'.repeat(20), minuten: 12345, kilometer: 1234.5};
        for (let i = 0; i < 20; i++) {
            const t = formatRueckblick(werteJahrAus(spiele, '1')!, 2026, '1', lang, sport);
            expect(t).toContain('Angstgegner');
            expect(t).toContain('Bestes Doppel');
            expect(t.length).toBeLessThanOrEqual(2000);
        }
    });
});

describe('formatDauer und rueckblickJahr', () => {
    it('wechselt ab 90 Minuten auf Stunden', () => {
        expect(formatDauer(1.5)).toBe('1,5 Minuten');
        expect(formatDauer(90)).toBe('1,5 Stunden');
        expect(formatDauer(2515.5)).toBe('42 Stunden');
    });

    it('wechselt am 12. Dezember auf das neue Jahr', () => {
        expect(rueckblickJahr(new Date(2026, 11, 15))).toBe(2026);
        expect(rueckblickJahr(new Date(2027, 0, 1))).toBe(2026);
        expect(rueckblickJahr(new Date(2027, 11, 11, 23, 59))).toBe(2026);
        expect(rueckblickJahr(new Date(2027, 11, 12))).toBe(2027);
    });
});

describe('handleRueckblick', () => {
    const interaktion = () => ({user: {id: '1'}, guild: null, reply: vi.fn()}) as any;

    beforeEach(() => {
        vi.mocked(sportService.getAnnouncementChannel).mockResolvedValue('sport-1');
        vi.mocked(sportService.getUserEntries).mockResolvedValue([]);
    });

    it('antwortet öffentlich und ohne Pings', async () => {
        vi.mocked(pingPongSpieleService.getSpiele).mockResolvedValue(mal(12, spiel(['1'], ['2'])));
        const interaction = interaktion();
        await rueckblickHandler.handleRueckblick(interaction);

        const antwort = interaction.reply.mock.calls[0][0];
        expect(antwort.allowedMentions).toEqual({parse: []});
        expect(antwort.flags).toBeUndefined();
        expect(antwort.content).toContain('Name-2');
    });

    it('antwortet ephemer, wenn es nichts zu erzählen gibt', async () => {
        vi.mocked(pingPongSpieleService.getSpiele).mockResolvedValue([]);
        const interaction = interaktion();
        await rueckblickHandler.handleRueckblick(interaction);
        expect(interaction.reply.mock.calls[0][0].flags).toBe(MessageFlags.Ephemeral);
    });

    it('meldet Fehler, statt sie durchzureichen', async () => {
        vi.mocked(pingPongSpieleService.getSpiele).mockRejectedValue(new Error('Redis weg'));
        await rueckblickHandler.handleRueckblick(interaktion());
        expect(meldeBefehlsFehler).toHaveBeenCalled();
    });

    it('zählt nur Sporteinträge des Jahres', async () => {
        const eintrag = (createdAt: string) => ({id: 'x', userId: '1', activity: 'laufen', kilometers: 5, minutes: 30, createdAt});
        vi.mocked(sportService.getUserEntries).mockResolvedValue([eintrag('2025-06-01T12:00:00Z'), eintrag('2026-06-01T12:00:00Z')]);
        expect(await rueckblickHandler.holeSport('1', 2026)).toEqual({kanalId: 'sport-1', minuten: 30, kilometer: 5});
    });
});
