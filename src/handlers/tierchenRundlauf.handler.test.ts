import {beforeEach, describe, expect, it, vi} from 'vitest';
import {HTTPError, MessageFlags} from 'discord.js';

// Redis im Speicher: geprüft wird das Zusammenspiel von Runde, Schlange und Pause.
const redis = vi.hoisted(() => new Map<string, string>());
vi.mock('../services/redis.service.js', () => ({default: {
    get: vi.fn(async (key: string) => redis.get(key) ?? null),
    setWithExpiry: vi.fn(async (key: string, wert: string) => { redis.set(key, wert); }),
    setIfAbsent: vi.fn(async (key: string, wert: string) => !redis.has(key) && !!redis.set(key, wert)),
    delete: vi.fn(async (key: string) => { redis.delete(key); }),
}}));
vi.mock('../services/tierchen.service.js', async (original) => ({
    ...await original<typeof import('../services/tierchen.service.js')>(),
    default: {getTierchen: vi.fn(), spieleRundlauf: vi.fn()},
}));
vi.mock('../services/anzeigename.service.js', () => ({
    holeAnzeigenamen: vi.fn(async (_guild: unknown, ids: string[]) => new Map(ids.map(id => [id, `Name-${id}`]))),
}));

import tierchenService, {Tierchen} from '../services/tierchen.service.js';
import {MAX_RUNDLAUF_TIERE, spieleRundlauf} from '../services/tierchenRundlauf.service.js';
import {rundlaufId} from './tierchen.handler.js';
import tierchenRundlaufHandler, {lobbyText, Mitspieler, rundlaufBericht} from './tierchenRundlauf.handler.js';
import {TIERCHEN_ARTEN} from '../data/tierchen.js';
import {PINGPONG_ENDE_ZEILEN, RUNDLAUF_RAUS_ZEILEN, TIERCHEN_SCHLAEGE} from '../data/tierchenPingPong.js';

const tier = (name: string, mehr: Partial<Tierchen> = {}): Tierchen => ({
    art: {id: name, name}, spitzname: null, zustand: 'zufrieden', gestreichelt: 0, gespielt: 0, pingpongSiege: 0, begegnungen: 0,
    adoptiertAm: null, fundstueck: null, liebling: null, gassi: null, ...mehr,
});
const LOBBY = 'TIERCHEN:RUNDLAUF:runde';
const PAUSE = 'TIERCHEN:PINGPONG_PAUSE:chef';
const runde = (...teilnehmer: string[]) => redis.set(LOBBY, JSON.stringify({eroeffnerId: 'chef', teilnehmer}));
const teilnehmer = () => redis.has(LOBBY) ? JSON.parse(redis.get(LOBBY)!).teilnehmer : null;
const laengster = (texte: readonly string[]) => [...texte].sort((a, b) => b.length - a.length);

const klick = (aktion: Parameters<typeof rundlaufId>[0], von: string) => ({
    customId: rundlaufId(aktion, aktion === 'eroeffnen' ? '' : 'runde'), id: 'runde', user: {id: von}, guild: {},
    message: {id: 'nachricht', edit: vi.fn(), fetch: vi.fn()},
    deferred: false, reply: vi.fn(), deferUpdate: vi.fn(async function (this: any) { this.deferred = true; }), editReply: vi.fn().mockResolvedValue({}), followUp: vi.fn(),
} as any);
const klicke = async (aktion: Parameters<typeof rundlaufId>[0], von: string) => {
    const interaction = klick(aktion, von);
    await tierchenRundlaufHandler.handleButton(interaction);
    return interaction;
};
const erste = (fn: any) => fn.mock.calls[0][0];

describe('TierchenRundlaufHandler', () => {
    let tiere: Record<string, Tierchen | null>;
    beforeEach(() => {
        redis.clear();
        tiere = {};
        vi.mocked(tierchenService.getTierchen).mockImplementation(async id => id in tiere ? tiere[id] : tier(`Tier-${id}`));
        vi.mocked(tierchenService.spieleRundlauf).mockResolvedValue();
    });

    it('lässt fremde Buttons in Ruhe', async () => {
        const interaction = {...klick('beitreten', 'a'), customId: 'tierchen-pingpong:annehmen:a:b'};
        await tierchenRundlaufHandler.handleButton(interaction);
        expect(interaction.deferUpdate).not.toHaveBeenCalled();
    });

    describe('eröffnen', () => {
        it('postet die Runde für alle, ohne Ping, und die eröffnende Person ist dabei', async () => {
            const antwort = erste((await klicke('eroeffnen', 'chef')).followUp);

            expect(antwort.flags).toBeUndefined();
            expect(antwort.allowedMentions).toEqual({parse: []});
            expect(antwort.content).toContain('An der Platte (1):\n- Das Tierchen von **Name-chef** (Tier-chef)');
            expect(antwort.components[0].toJSON().components.map((b: any) => b.custom_id)).toEqual(
                ['tierchen-rundlauf:beitreten:runde', 'tierchen-rundlauf:verlassen:runde', 'tierchen-rundlauf:starten:runde', 'tierchen-rundlauf:absagen:runde']);
            expect(teilnehmer()).toEqual(['chef']);
        });

        it.each([
            ['das Tier fehlt', () => { tiere.chef = null; }],
            ['das Tier im Wald ist', () => { tiere.chef = tier('x', {zustand: 'wald'}); }],
            ['gerade erst eröffnet oder herausgefordert wurde', () => { redis.set(PAUSE, '1'); }],
        ])('geht nicht, wenn %s', async (_grund, vorbereiten) => {
            vorbereiten();
            const interaction = await klicke('eroeffnen', 'chef');
            expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
            expect(teilnehmer()).toBeNull();
        });

        it('sperrt niemanden, wenn die Runde nicht im Kanal ankommt', async () => {
            const interaction = klick('eroeffnen', 'chef');
            interaction.followUp.mockRejectedValue(new Error('Discord weg'));
            await expect(tierchenRundlaufHandler.handleButton(interaction)).rejects.toThrow('Discord weg');
            expect(redis.has(PAUSE)).toBe(false);
            expect(teilnehmer()).toBeNull();
        });

        it('lässt die Runde nach einem Aussetzer spielbar, sie kann trotzdem im Kanal stehen', async () => {
            const interaction = klick('eroeffnen', 'chef');
            interaction.followUp.mockRejectedValue(new HTTPError(503, 'Service Unavailable', 'POST', 'x', {}));
            await expect(tierchenRundlaufHandler.handleButton(interaction)).rejects.toThrow();
            expect(teilnehmer()).toEqual(['chef']);
        });
    });

    describe('beitreten und verlassen', () => {
        it('verliert bei gleichzeitigen Klicks niemanden', async () => {
            runde('chef');
            await Promise.all(['a', 'b', 'c', 'd'].map(id => klicke('beitreten', id)));
            expect(teilnehmer().sort()).toEqual(['a', 'b', 'c', 'chef', 'd']);
        });

        it('lässt höchstens acht an die Platte, auch gleichzeitig', async () => {
            runde('chef');
            await Promise.all(Array.from({length: 12}, (_, i) => klicke('beitreten', `t${i}`)));
            expect(teilnehmer()).toHaveLength(MAX_RUNDLAUF_TIERE);
        });

        it('nimmt niemanden doppelt, zeichnet die Runde aber neu', async () => {
            runde('chef', 'a');
            const interaction = await klicke('beitreten', 'a');
            expect(teilnehmer()).toEqual(['chef', 'a']);
            expect(interaction.editReply).toHaveBeenCalledOnce();
            expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
        });

        it.each([['fehlt', null], ['im Wald ist', tier('x', {zustand: 'wald'})]])('geht nicht, wenn das eigene Tier %s', async (_grund, t) => {
            runde('chef');
            tiere.a = t;
            const interaction = await klicke('beitreten', 'a');
            expect(teilnehmer()).toEqual(['chef']);
            expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
        });

        it('verarbeitet Klicks in Klickreihenfolge, auch wenn die erste Bestätigung länger dauert', async () => {
            runde('chef');
            const erster = klick('beitreten', 'a');
            erster.deferUpdate = vi.fn(async () => { await new Promise(fertig => setTimeout(fertig, 20)); erster.deferred = true; });
            await Promise.all([tierchenRundlaufHandler.handleButton(erster), klicke('verlassen', 'a')]);
            expect(teilnehmer()).toEqual(['chef']);
        });

        it('zählt den Klick auch, wenn Discord die Bestätigung nicht annimmt', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            runde('chef');
            const interaction = klick('beitreten', 'a');
            interaction.deferUpdate = vi.fn().mockRejectedValue(new Error('Unknown interaction'));
            await tierchenRundlaufHandler.handleButton(interaction);
            expect(teilnehmer()).toEqual(['chef', 'a']);
            expect(erste(interaction.message.edit).content).toContain('An der Platte (2)');
            expect(interaction.editReply).not.toHaveBeenCalled();
            warn.mockRestore();
        });

        it.each([
            ['verlassen, ohne dabei zu sein', 'verlassen', 'a', ['chef']],
            ['volle Platte', 'beitreten', 'a', ['chef', '1', '2', '3', '4', '5', '6', '7']],
            ['zu wenige beim Start', 'starten', 'chef', ['chef']],
        ] as const)('zeichnet die Liste neu, falls sie veraltet dasteht: %s', async (_fall, aktion, von, dabei) => {
            runde(...dabei);
            const interaction = await klicke(aktion, von);
            expect(erste(interaction.editReply).content).toContain(`An der Platte (${dabei.length})`);
            expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
        });

        it('lässt gehen, wer dabei ist, aber nicht die eröffnende Person', async () => {
            runde('chef', 'a');
            await klicke('verlassen', 'a');
            await klicke('verlassen', 'chef');
            await klicke('verlassen', 'fremd');
            expect(teilnehmer()).toEqual(['chef']);
        });
    });

    describe('losspielen', () => {
        it('spielt mit allen, beendet die Runde und zählt danach', async () => {
            runde('chef', 'a', 'b', 'c');
            const interaction = await klicke('starten', 'chef');

            const antwort = erste(interaction.editReply);
            expect(antwort.components).toEqual([]);
            expect(antwort.allowedMentions).toEqual({parse: []});
            expect(antwort.content.match(/ist raus\./g)).toHaveLength(2);
            const [ids, sieger] = vi.mocked(tierchenService.spieleRundlauf).mock.calls[0];
            expect(ids).toEqual(['chef', 'a', 'b', 'c']);
            expect(antwort.content).toContain(`**Name-${sieger}** gewinnt 3:`);
            expect(teilnehmer()).toBeNull();
        });

        it('spielt bei einem Doppelklick nur einmal', async () => {
            runde('chef', 'a', 'b');
            const [, zweiter] = await Promise.all([klicke('starten', 'chef'), klicke('starten', 'chef')]);
            expect(tierchenService.spieleRundlauf).toHaveBeenCalledOnce();
            expect(erste(zweiter.followUp).content).toContain('schon gespielt');
        });

        it.each([['fremde Leute', 'a', ['chef', 'a', 'b']], ['zu wenige', 'chef', ['chef', 'a']]])('geht nicht für %s', async (_grund, von, dabei) => {
            runde(...dabei);
            expect(erste((await klicke('starten', von)).followUp).flags).toBe(MessageFlags.Ephemeral);
            expect(tierchenService.spieleRundlauf).not.toHaveBeenCalled();
            expect(teilnehmer()).toEqual(dabei);
        });

        it('nimmt Tiere aus dem Wald erst von der Liste und startet beim nächsten Klick', async () => {
            runde('chef', 'a', 'b', 'c');
            tiere.b = tier('x', {zustand: 'wald'});

            await klicke('starten', 'chef');
            expect(tierchenService.spieleRundlauf).not.toHaveBeenCalled();
            expect(teilnehmer()).toEqual(['chef', 'a', 'c']);

            await klicke('starten', 'chef');
            expect(tierchenService.spieleRundlauf).toHaveBeenCalledOnce();
        });

        it('öffnet die Runde wieder und zählt nichts, wenn das Ergebnis nicht ankommt', async () => {
            runde('chef', 'a', 'b');
            const interaction = klick('starten', 'chef');
            interaction.editReply.mockRejectedValue(new Error('Discord weg'));
            await expect(tierchenRundlaufHandler.handleButton(interaction)).rejects.toThrow('Discord weg');
            expect(teilnehmer()).toEqual(['chef', 'a', 'b']);
            expect(tierchenService.spieleRundlauf).not.toHaveBeenCalled();
        });
    });

    it('sagt nach dem Aussortieren, wenn es jetzt zu wenige sind', async () => {
        runde('chef', 'a', 'b');
        tiere.b = tier('x', {zustand: 'wald'});
        expect(erste((await klicke('starten', 'chef')).followUp).content).toContain('zu wenige');
    });

    it.each([[1, true], [0, false]])('räumt eine eingeschlafene Runde auf, aber keinen fertigen Bericht (%d Buttonreihen)', async (reihen, weg) => {
        const interaction = klick('beitreten', 'a');
        const nachricht = {components: Array(reihen).fill({}), edit: vi.fn()};
        interaction.message.fetch.mockResolvedValue(nachricht);
        await tierchenRundlaufHandler.handleButton(interaction);
        expect(nachricht.edit).toHaveBeenCalledTimes(weg ? 1 : 0);
        expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
    });

    it('sagt nur für die eröffnende Person ab', async () => {
        runde('chef', 'a');
        await klicke('absagen', 'a');
        expect(teilnehmer()).toEqual(['chef', 'a']);
        const interaction = await klicke('absagen', 'chef');
        expect(teilnehmer()).toBeNull();
        expect(erste(interaction.editReply)).toMatchObject({content: expect.stringContaining('abgesagt'), components: []});
    });

    it('gibt allen dieselbe Chance und lässt niemanden verschwinden', () => {
        const siege: Record<string, number> = {a: 0, b: 0, c: 0, d: 0};
        for (let i = 0; i < 8000; i++) {
            const {raus, finale, siegerId} = spieleRundlauf(['a', 'b', 'c', 'd']);
            expect([...raus, ...finale].sort()).toEqual(['a', 'b', 'c', 'd']);
            siege[siegerId]++;
        }
        // Erwartet 2000 je Tier, Streuung rund 39: die Schranke liegt über sieben Streuungen weit weg.
        for (const zahl of Object.values(siege)) expect(Math.abs(zahl - 2000)).toBeLessThan(300);
    });

    it('bleibt auch im längsten Fall unter 2000 Zeichen', () => {
        const art = [...TIERCHEN_ARTEN].sort((a, b) => b.name.length - a.name.length)[0];
        const mensch = '\\*'.repeat(32);
        const ids = Array.from({length: MAX_RUNDLAUF_TIERE}, (_, i) => String(i));
        const alle = new Map<string, Mitspieler>(ids.map(id => [id, {tierchen: tier('x', {art}), mensch}]));
        const schlag = [...TIERCHEN_SCHLAEGE].sort((a, b) => b.name.length + b.text.length - a.name.length - a.text.length)[0];
        const bericht = rundlaufBericht(alle, {
            raus: ids.slice(2), finale: ['0', '1'], siegerId: '0', match: {sieger: 0, verlauf: [{stand: [3, 2], punktFuer: 0, schlag}]},
        }, laengster(RUNDLAUF_RAUS_ZEILEN), laengster(PINGPONG_ENDE_ZEILEN)[0]);
        expect(bericht.length).toBeLessThan(2000);
        expect(lobbyText(mensch, [...alle.values()]).length).toBeLessThan(2000);
    });
});
