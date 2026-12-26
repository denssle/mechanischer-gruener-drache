import {beforeEach, describe, expect, it, vi} from 'vitest';
import {HTTPError, MessageFlags} from 'discord.js';

vi.mock('../services/tierchen.service.js', async (original) => ({
    ...await original<typeof import('../services/tierchen.service.js')>(),
    default: {getTierchen: vi.fn(), spielePingPong: vi.fn()},
}));
vi.mock('../services/tierchenPingPong.service.js', async (original) => ({
    ...await original<typeof import('../services/tierchenPingPong.service.js')>(),
    default: {pruefeHerausforderung: vi.fn(), nimmHerausforderungZurueck: vi.fn(), gibRevancheFrei: vi.fn(), beanspruche: vi.fn(), gibFrei: vi.fn()},
    spieleMatch: vi.fn(),
}));
vi.mock('../services/anzeigename.service.js', () => ({
    holeAnzeigenamen: vi.fn(async (_guild: unknown, ids: string[]) => new Map(ids.map(id => [id, `Name-${id}`]))),
}));

import tierchenService, {Tierchen} from '../services/tierchen.service.js';
import tierchenPingPongService, {spieleMatch} from '../services/tierchenPingPong.service.js';
import {pingPongId} from './tierchen.handler.js';
import tierchenPingPongHandler, {matchBericht} from './tierchenPingPong.handler.js';
import {TIERCHEN_ARTEN} from '../data/tierchen.js';
import {PINGPONG_ENDE_ZEILEN, TIERCHEN_SCHLAEGE} from '../data/tierchenPingPong.js';

const tier = (name: string, mehr: Partial<Tierchen> = {}): Tierchen => ({
    art: {id: name, name}, spitzname: null, zustand: 'zufrieden', gestreichelt: 0, gespielt: 0, pingpongSiege: 0, begegnungen: 0,
    adoptiertAm: null, fundstueck: null, liebling: null, gassi: null, ...mehr,
});
const [S1, S2, S3, S4] = TIERCHEN_SCHLAEGE;
const DU_GEWINNST = {sieger: 1 as const, verlauf: [
    {stand: [0, 1] as [number, number], punktFuer: 1 as const, schlag: S1},
    {stand: [1, 1] as [number, number], punktFuer: 0 as const, schlag: S2},
    {stand: [1, 2] as [number, number], punktFuer: 1 as const, schlag: S3},
    {stand: [1, 3] as [number, number], punktFuer: 1 as const, schlag: S4},
]};

const klick = (customId: string, von: string) => ({
    customId, user: {id: von}, guild: {}, message: {id: 'nachricht', edit: vi.fn()},
    deferred: false, reply: vi.fn(), deferUpdate: vi.fn(async function (this: any) { this.deferred = true; }), editReply: vi.fn(), followUp: vi.fn(),
} as any);
const erste = (fn: any) => fn.mock.calls[0][0];

describe('TierchenPingPongHandler', () => {
    let tiere: Record<string, Tierchen | null>;
    beforeEach(() => {
        tiere = {ich: tier('ein Stein', {spitzname: 'Gün*ther'}), du: tier('eine Wolke')};
        vi.mocked(tierchenService.getTierchen).mockImplementation(async id => tiere[id] ?? null);
        vi.mocked(tierchenService.spielePingPong).mockResolvedValue();
        vi.mocked(tierchenPingPongService.pruefeHerausforderung).mockResolvedValue('frei');
        vi.mocked(tierchenPingPongService.nimmHerausforderungZurueck).mockResolvedValue();
        vi.mocked(tierchenPingPongService.gibFrei).mockResolvedValue();
        vi.mocked(tierchenPingPongService.beanspruche).mockResolvedValue(true);
        vi.mocked(tierchenPingPongService.gibRevancheFrei).mockResolvedValue();
        vi.mocked(spieleMatch).mockReturnValue(DU_GEWINNST);
    });

    it('lässt fremde Buttons in Ruhe', async () => {
        const interaction = klick('tierchen:spielen:du', 'ich');
        await tierchenPingPongHandler.handleButton(interaction);
        expect(interaction.deferUpdate).not.toHaveBeenCalled();
        expect(interaction.reply).not.toHaveBeenCalled();
    });

    describe('herausfordern', () => {
        const fordere = async (gegner = 'du') => {
            const interaction = klick(pingPongId('herausfordern', gegner), 'ich');
            await tierchenPingPongHandler.handleButton(interaction);
            return interaction;
        };

        it('postet die Herausforderung für alle und pingt nur die herausgeforderte Person', async () => {
            const antwort = erste((await fordere()).followUp);

            expect(antwort.content).toBe('<@du>, **Gün\\*ther** (ein Stein) fordert das Tierchen von **Name-du** (eine Wolke) zum Ping-Pong heraus!');
            expect(antwort.allowedMentions).toEqual({users: ['du']});
            expect(antwort.flags).toBeUndefined();
            expect(antwort.components[0].toJSON().components.map((b: any) => b.custom_id))
                .toEqual(['tierchen-pingpong:annehmen:ich:du', 'tierchen-pingpong:ablehnen:ich:du']);
        });

        it('erklärt auf der eigenen Karte, wie es geht, und bietet einen Rundlauf an', async () => {
            const interaction = await fordere('ich');
            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
            expect(erste(interaction.reply).components[0].toJSON().components[0].custom_id).toBe('tierchen-rundlauf:eroeffnen:');
            expect(interaction.followUp).not.toHaveBeenCalled();
        });

        it.each([
            ['das eigene Tier fehlt', () => { tiere.ich = null; }],
            ['das andere Tier fehlt', () => { tiere.du = null; }],
            ['das eigene Tier im Wald ist', () => { tiere.ich!.zustand = 'wald'; }],
            ['das andere Tier im Wald ist', () => { tiere.du!.zustand = 'wald'; }],
            ['gerade erst herausgefordert wurde', () => { vi.mocked(tierchenPingPongService.pruefeHerausforderung).mockResolvedValue('gerade_erst'); }],
            ['gerade jemand anderes herausgefordert wurde', () => { vi.mocked(tierchenPingPongService.pruefeHerausforderung).mockResolvedValue('pause'); }],
        ])('pingt niemanden, wenn %s', async (_grund, vorbereiten) => {
            vorbereiten();
            const antwort = erste((await fordere()).followUp);
            expect(antwort.flags).toBe(MessageFlags.Ephemeral);
            expect(antwort.content).not.toContain('<@');
        });
    });

    it('sperrt niemanden, wenn die Herausforderung nicht im Kanal ankommt', async () => {
        const interaction = klick(pingPongId('herausfordern', 'du'), 'ich');
        interaction.followUp.mockRejectedValue(new Error('Discord weg'));
        await expect(tierchenPingPongHandler.handleButton(interaction)).rejects.toThrow('Discord weg');
        expect(tierchenPingPongService.nimmHerausforderungZurueck).toHaveBeenCalledWith('ich', 'du');
    });

    describe('annehmen', () => {
        const nimmAn = async (von = 'du') => {
            const interaction = klick(pingPongId('annehmen', 'ich', 'du'), von);
            await tierchenPingPongHandler.handleButton(interaction);
            return interaction;
        };

        it('zeigt das Match ohne Buttons und Ping, zählt den Sieg und gibt die Revanche frei', async () => {
            const antwort = erste((await nimmAn()).editReply);

            expect(antwort.components).toEqual([]);
            expect(antwort.allowedMentions).toEqual({parse: []});
            expect(antwort.content).toContain('**Name-du** gewinnt 3:1.');
            expect(tierchenService.spielePingPong).toHaveBeenCalledExactlyOnceWith({herausfordererId: 'ich', gegnerId: 'du', siegerId: 'du'});
            expect(tierchenPingPongService.gibRevancheFrei).toHaveBeenCalledWith('ich', 'du');
        });

        it.each(['ich', 'fremd'])('geht nicht für %s', async (von) => {
            const interaction = await nimmAn(von);
            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
            expect(tierchenService.spielePingPong).not.toHaveBeenCalled();
        });

        it.each(['ich', 'du'])('lässt die Herausforderung stehen, wenn das Tier von %s inzwischen im Wald ist', async (wer) => {
            tiere[wer]!.zustand = 'wald';
            const interaction = await nimmAn();
            expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
            expect(interaction.editReply).not.toHaveBeenCalled();
            expect(tierchenPingPongService.beanspruche).not.toHaveBeenCalled();
        });

        it('spielt bei einem Doppelklick nur einmal', async () => {
            vi.mocked(tierchenPingPongService.beanspruche).mockResolvedValue(false);
            const interaction = await nimmAn();
            expect(interaction.editReply).not.toHaveBeenCalled();
            expect(tierchenService.spielePingPong).not.toHaveBeenCalled();
        });

        // Bei 5xx kann die erste Antwort angekommen sein: ohne Nachholen stünde das Match da und zählte nicht.
        it('holt das Ergebnis bei einem Discord-Aussetzer über die Nachricht nach und zählt es', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const interaction = klick(pingPongId('annehmen', 'ich', 'du'), 'du');
            interaction.editReply.mockRejectedValue(new HTTPError(503, 'Service Unavailable', 'PATCH', 'x', {}));

            await tierchenPingPongHandler.handleButton(interaction);

            expect(erste(interaction.message.edit)).toEqual(erste(interaction.editReply));
            expect(tierchenService.spielePingPong).toHaveBeenCalledOnce();
            expect(tierchenPingPongService.gibFrei).not.toHaveBeenCalled();
            warn.mockRestore();
        });

        it('zählt nichts und gibt die Nachricht frei, wenn das Ergebnis nicht ankommt', async () => {
            const interaction = klick(pingPongId('annehmen', 'ich', 'du'), 'du');
            interaction.editReply.mockRejectedValue(new Error('Discord weg'));
            await expect(tierchenPingPongHandler.handleButton(interaction)).rejects.toThrow('Discord weg');
            expect(tierchenPingPongService.gibFrei).toHaveBeenCalledWith('nachricht');
            expect(tierchenService.spielePingPong).not.toHaveBeenCalled();
        });

        it('übersteht ein gescheitertes Zählen', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            vi.mocked(tierchenService.spielePingPong).mockRejectedValue(new Error('Redis weg'));
            expect((await nimmAn()).editReply).toHaveBeenCalledOnce();
            expect(warn).toHaveBeenCalled();
            warn.mockRestore();
        });
    });

    describe('ablehnen', () => {
        it.each([['du', 'bleibt der Platte fern'], ['ich', 'zurückgezogen'], ['fremd', null]])('durch %s', async (von, text) => {
            const interaction = klick(pingPongId('ablehnen', 'ich', 'du'), von);
            await tierchenPingPongHandler.handleButton(interaction);
            if (text === null) {
                expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
                expect(interaction.editReply).not.toHaveBeenCalled();
            } else {
                expect(erste(interaction.editReply)).toMatchObject({content: expect.stringContaining(text), components: [], allowedMentions: {parse: []}});
            }
            expect(tierchenService.spielePingPong).not.toHaveBeenCalled();
        });
    });

    it('gibt die Nachricht auch frei, wenn das Ablehnen nicht ankommt', async () => {
        const interaction = klick(pingPongId('ablehnen', 'ich', 'du'), 'du');
        interaction.editReply.mockRejectedValue(new Error('Discord weg'));
        await expect(tierchenPingPongHandler.handleButton(interaction)).rejects.toThrow('Discord weg');
        expect(tierchenPingPongService.gibFrei).toHaveBeenCalledWith('nachricht');
    });

    it('schreibt den Spielbericht mit Stand, Schlägen und Sieger', () => {
        expect(matchBericht([tiere.ich!, tiere.du!], ['Anna', 'Bernd'], DU_GEWINNST, 'Ende.').split('\n')).toEqual([
            '**Tierchen-Ping-Pong:** **Gün\\*ther** (ein Stein) gegen das Tierchen von **Bernd** (eine Wolke)',
            '',
            `0:1 für das Tierchen von **Bernd**: *${S1.name}*. ${S1.text}`,
            `1:1 für **Gün\\*ther**: *${S2.name}*. ${S2.text}`,
            `1:2 für das Tierchen von **Bernd**: *${S3.name}*. ${S3.text}`,
            `1:3 für das Tierchen von **Bernd**: *${S4.name}*. ${S4.text}`,
            '',
            'Das Tierchen von **Bernd** gewinnt 3:1. Ende.',
        ]);
    });

    it('bleibt auch im längsten Fall unter 2000 Zeichen', () => {
        const laengster = [...TIERCHEN_SCHLAEGE].sort((a, b) => b.name.length + b.text.length - a.name.length - a.text.length);
        const art = [...TIERCHEN_ARTEN].sort((a, b) => b.name.length - a.name.length)[0];
        // Ohne Spitznamen ist es länger ("das Tierchen von …"). Der Name kommt schon entschärft an, also doppelt.
        const t = tier('x', {art});
        const mensch = '\\*'.repeat(32);
        const verlauf = [0, 1, 0, 1, 0].map((punktFuer, i) => ({stand: [3, 2] as [number, number], punktFuer: punktFuer as 0 | 1, schlag: laengster[i]}));
        const ende = [...PINGPONG_ENDE_ZEILEN].sort((a, b) => b.length - a.length)[0];
        expect(matchBericht([t, t], [mensch, mensch], {verlauf, sieger: 0}, ende).length).toBeLessThan(2000);
    });
});
