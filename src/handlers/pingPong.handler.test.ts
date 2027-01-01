import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {DiscordAPIError, HTTPError, MessageFlags, RESTJSONErrorCodes} from 'discord.js';

const discordCode = (code: number) => new DiscordAPIError({code, message: `Code ${code}`}, code, 400, 'POST', 'x', {});
// Wie in discord.js: nach deferUpdate gehen nur noch editReply und followUp, reply und update werfen.
const mitBestaetigung = (klick: any) => Object.assign(klick, {
    deferred: false,
    deferUpdate: vi.fn(async () => { klick.deferred = true; }),
    followUp: vi.fn(async () => undefined),
    reply: vi.fn(async () => { if (klick.deferred) throw new Error('InteractionAlreadyReplied'); }),
    update: vi.fn(async () => { if (klick.deferred) throw new Error('InteractionAlreadyReplied'); }),
});
const http503 = () => new HTTPError(503, 'Service Unavailable', 'POST', 'x', {});

// Namensauflösung ist in anzeigename.service.test.ts geprüft. Hier reicht der gespeicherte Name aus
// dem user.service-Mock, damit die Ranglisten-Tests ihre gewohnten Namen behalten.
vi.mock("../services/anzeigename.service.js", async () => {
    const userService = (await import("../services/user.service.js")).default;
    return {
        UNBEKANNTER_NAME: 'unbekannt',
        holeAnzeigenamen: vi.fn(async (_guild: unknown, ids: string[]) => new Map(await Promise.all(
            ids.map(async id => [id, (await userService.getUser(id))?.displayName ?? 'unbekannt'] as const)))),
    };
});

vi.mock("../services/redis.service.js", () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getSortedSet: vi.fn(),
        setSortedSet: vi.fn(),
        removeFromSortedSet: vi.fn(),
        getTimeToLive: vi.fn(),
        getSortedSetAll: vi.fn(),
        setWithExpiry: vi.fn(),
        setIfAbsent: vi.fn(),
        increment: vi.fn(),
        delete: vi.fn(),
        // Erfolge: ohne Implementierung schlüge die Prüfung fehl und verschwände im eigenen catch.
        addToSet: vi.fn(async () => true),
        getSetMembers: vi.fn(async () => []),
    },
    REDIS_KEYS: {
        PING_PONG: "PING_PONG"
    }
}));

vi.mock("../services/user.service.js", () => ({
    default: {
        getUser: vi.fn(),
    }
}));

// pingPongSeason.handler stellt nur formatMonat/monatsSchluessel für die Bestenlisten-Überschrift -
// mocken, damit dieser Test nicht client/config mitziehen muss.
vi.mock("./pingPongSeason.handler.js", () => ({
    default: {},
    formatMonat: (schluessel: string) => `Monat ${schluessel}`,
    monatsSchluessel: () => '2026-07',
}));

// greeting.handler liefert das persönliche Morgengruß-Emoji für die Bestenliste - mocken, damit
// dieser Test nicht client (via greeting.handler) mitziehen muss. emojiFuerNachricht reicht den
// Wert durch (die echte Auflösung testet greeting.handler.test.ts).
vi.mock("./greeting.handler.js", () => ({
    default: {
        holePersoenlicheEmojis: vi.fn(async (ids: string[]) =>
            Object.fromEntries(ids.map(id => [id, '🌞']))),
    },
    emojiFuerNachricht: (wert: string) => wert,
}));

// Der Adventskalender hängt am echten Datum: im Dezember würde eine Wochenend-Regel sonst die
// erwarteten Punkte dieser Tests verändern. Deshalb wird seine Schnittstelle (starteAdventRunde)
// neutral gemockt; die Anbindung prüft "Adventskalender-Anbindung" unten, den Kalender selbst
// src/adventskalender/*.test.ts.
const advent = vi.hoisted(() => ({
    doppelt: false,
    zeilen: [] as string[],
    spiele: [] as any[],
}));
vi.mock("../adventskalender/runde.js", () => ({
    starteAdventRunde: (spiel: unknown) => {
        advent.spiele.push(spiel);
        return {
            passeAn: (_userId: string, delta: number) => advent.doppelt ? delta * 2 : delta,
            abschluss: async () => advent.zeilen,
        };
    },
}));

// Das Spielprotokoll hat eigene Tests, hier zählt nur, was die Spielarten dort abliefern.
vi.mock("../services/pingPongSpiele.service.js", () => ({
    default: {merke: vi.fn(async () => undefined), getAlleSpiele: vi.fn(async () => [])},
}));
// Server-Emojis (Erfolge 67/69) ziehen client mit; hier gibt es keine.
vi.mock("../services/serverEmoji.service.js", () => ({serverEmoji: () => null}));
// Die Teams haben eigene Tests (team.service.test.ts). Hier zählt, was Ping-Pong an sie abgibt und
// aus ihnen anzeigt. `laeuft` steht für teamwertungLaeuft, standardmäßig aus (wie vor TEAM_START).
const teamMock = vi.hoisted(() => ({
    schreibeGut: vi.fn(async (..._args: unknown[]) => undefined),
    holeTeams: vi.fn(async (): Promise<unknown[]> => []),
    holeStand: vi.fn(async (): Promise<unknown[]> => []),
    laeuft: {wert: false},
}));
vi.mock("../services/team.service.js", () => ({
    default: {schreibeGut: teamMock.schreibeGut, holeTeams: teamMock.holeTeams, holeStand: teamMock.holeStand},
    teamwertungLaeuft: () => teamMock.laeuft.wert,
}));

import redisService from "../services/redis.service.js";
import lobbyService from "../services/lobby.service.js";
import pingPongSpieleService from "../services/pingPongSpiele.service.js";
import {liesSpielAusNachricht} from "../services/pingPongNachricht.js";
import userService from "../services/user.service.js";
import greetingHandler from "./greeting.handler.js";
import pingPongHandler, {
    bearbeite,
    bearbeiteErneut,
    erwaehnteUser,
    meldeBefehlsFehler,
    DUELL_FLAVOR_POOLS,
    entscheideTaktik,
    formatDoppelZeilen,
    loseTeams,
    parseDoppelLobby,
    formatAnsage,
    formatDelta,
    formatSerie,
    formatTeilnehmerZeile,
    MAX_RUNDLAUF,
    MIN_RUNDLAUF,
    MIN_SERIE,
    parseTeilnehmer,
    randomDuellFlavor,
    rundlaufListenEintrag,
    rundlaufPunkte,
    spieleDuell,
    spieleRundlauf,
    TAKTIK_AKTIONEN
} from "./pingPong.handler.js";

describe('PingPongHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Die Lobbys hier tragen alle dieselbe Nachrichten-ID.
        lobbyService.vergissAlles();
        // clearAllMocks leert nur die Aufrufe, nicht die Implementierungen - die Defaults hier
        // setzen, sonst schleppt ein Test seine mockRejectedValue/mockImplementation in den nächsten.
        vi.mocked(redisService.get).mockResolvedValue(null);
        vi.mocked(redisService.set).mockImplementation(async (_key: string, value: string) => value);
        // Standard: kein aktiver Cooldown (Redis liefert -2 wenn der Key nicht existiert).
        vi.mocked(redisService.getTimeToLive).mockResolvedValue(-2);
        // Standard: erste Siegesserie (INCR auf einem noch nicht existierenden Key gibt 1).
        vi.mocked(redisService.increment).mockResolvedValue(1);
        // Standard: kein Advent (keine Regel, keine Sterne).
        advent.doppelt = false;
        advent.zeilen = [];
        advent.spiele = [];
        // Standard: der Doppel-Start-Lock ist frei.
        vi.mocked(redisService.setIfAbsent).mockResolvedValue(true);
        // Standard: noch keine Erfolge, jeder Erfolg ist neu.
        vi.mocked(redisService.getSetMembers).mockResolvedValue([]);
        vi.mocked(redisService.addToSet).mockResolvedValue(true);
    });

    describe('erwaehnteUser', () => {
        it('gibt genau die User-IDs aus dem Text frei, jede einmal', () => {
            expect(erwaehnteUser('<@111> schlägt <@!222> und <@111>')).toEqual({users: ['111', '222']});
        });

        it('gibt weder Rollen noch @everyone frei', () => {
            expect(erwaehnteUser('<@&333> @everyone @here')).toEqual({users: []});
        });
    });

    describe('Flavor-Text', () => {
        it('randomDuellFlavor wählt den Pool nach dem Spielstand', () => {
            for (let i = 0; i < 50; i++) {
                expect(DUELL_FLAVOR_POOLS.zuNull).toContain(randomDuellFlavor(0));
                expect(DUELL_FLAVOR_POOLS.klar).toContain(randomDuellFlavor(1));
                expect(DUELL_FLAVOR_POOLS.knapp).toContain(randomDuellFlavor(2));
            }
        });
    });

    describe('spieleDuell', () => {
        it('endet immer damit, dass genau einer 3 Ballwechsel gewonnen hat', () => {
            for (let i = 0; i < 200; i++) {
                const {herausfordererPunkte, gegnerPunkte} = spieleDuell();

                expect(Math.max(herausfordererPunkte, gegnerPunkte)).toBe(3);
                expect(Math.min(herausfordererPunkte, gegnerPunkte)).toBeLessThan(3);
                expect(herausfordererPunkte).not.toBe(gegnerPunkte);
            }
        });

        it('lässt den Herausforderer gewinnen, wenn jeder Ballwechsel an ihn geht', () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.4);

            expect(spieleDuell()).toEqual({herausfordererPunkte: 3, gegnerPunkte: 0});
        });
    });

    describe('handleHerausfordern', () => {
        const mockInteraction = (gegner: any) => ({
            user: {id: 'user-a'},
            options: {getUser: vi.fn().mockReturnValue(gegner)},
            reply: vi.fn(),
        } as any);

        it('postet die Herausforderung mit Annehmen- und Ablehnen-Button', async () => {
            const interaction = mockInteraction({id: 'user-b', bot: false});

            await pingPongHandler.handleHerausfordern(interaction);

            const reply = interaction.reply.mock.calls[0][0];
            expect(reply.content).toContain('<@user-a>');
            expect(reply.content).toContain('<@user-b>');
            // Der Client pingt per Voreinstellung niemanden, die Herausforderung muss es erlauben.
            expect(reply.allowedMentions).toEqual({users: ['user-b']});

            const buttons = reply.components[0].toJSON().components;
            expect(buttons.map((b: any) => b.custom_id)).toEqual([
                'pingpong-duell:annehmen:user-a:user-b',
                'pingpong-duell:ablehnen:user-a:user-b',
            ]);
            expect(redisService.setWithExpiry).toHaveBeenCalledWith('PING_PONG:COOLDOWN:user-a', '1', 30);
        });

        it('lehnt eine Herausforderung gegen sich selbst ab', async () => {
            const interaction = mockInteraction({id: 'user-a', bot: false});

            await pingPongHandler.handleHerausfordern(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            expect(redisService.setWithExpiry).not.toHaveBeenCalled();
        });

        it('lehnt eine Herausforderung gegen einen Bot ab', async () => {
            const interaction = mockInteraction({id: 'bot-1', bot: true});

            await pingPongHandler.handleHerausfordern(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            expect(redisService.setWithExpiry).not.toHaveBeenCalled();
        });

        it('blockt während eines aktiven Cooldowns', async () => {
            vi.mocked(redisService.getTimeToLive).mockResolvedValue(9);
            const interaction = mockInteraction({id: 'user-b', bot: false});

            await pingPongHandler.handleHerausfordern(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({
                content: expect.stringContaining('9s'),
                flags: MessageFlags.Ephemeral,
            }));
            expect(redisService.setWithExpiry).not.toHaveBeenCalled();
        });
    });

    describe('formatAnsage', () => {
        it('schweigt beim normalen Duell', () => {
            expect(formatAnsage(false, 'user-a', true)).toBeNull();
        });

        it('nennt bei erfüllter und blamierter Ansage Person und Punkte, egal welche Fassung', () => {
            for (let i = 0; i < 20; i++) {
                const erfuellt = formatAnsage(true, 'user-a', true);
                expect(erfuellt).toContain('<@user-a>');
                expect(erfuellt).toContain('**+1**');

                const geplatzt = formatAnsage(true, 'user-a', false);
                expect(geplatzt).toContain('<@user-a>');
                expect(geplatzt).toContain('**-1**');
            }
        });
    });

    describe('handleAnsageduell', () => {
        const mockInteraction = (gegner: any) => ({
            user: {id: 'user-a'},
            options: {getUser: vi.fn().mockReturnValue(gegner)},
            reply: vi.fn(),
        } as any);

        it('postet die Herausforderung mit dem Ansage-Prefix in der customId', async () => {
            const interaction = mockInteraction({id: 'user-b', bot: false});

            await pingPongHandler.handleAnsageduell(interaction);

            const reply = interaction.reply.mock.calls[0][0];
            expect(reply.content).toMatch(/\*\*eigenen? Sieg\*\*/);

            const buttons = reply.components[0].toJSON().components;
            expect(buttons.map((b: any) => b.custom_id)).toEqual([
                'pingpong-ansage:annehmen:user-a:user-b',
                'pingpong-ansage:ablehnen:user-a:user-b',
            ]);
            expect(redisService.setWithExpiry).toHaveBeenCalledWith('PING_PONG:COOLDOWN:user-a', '1', 30);
        });

        it('teilt sich den Cooldown mit dem normalen Duell', async () => {
            vi.mocked(redisService.getTimeToLive).mockResolvedValue(12);
            const interaction = mockInteraction({id: 'user-b', bot: false});

            await pingPongHandler.handleAnsageduell(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({
                content: expect.stringContaining('12s'),
                flags: MessageFlags.Ephemeral,
            }));
        });

        it('lehnt Bots und sich selbst ab', async () => {
            await pingPongHandler.handleAnsageduell(mockInteraction({id: 'user-a', bot: false}));
            await pingPongHandler.handleAnsageduell(mockInteraction({id: 'bot-1', bot: true}));

            expect(redisService.setWithExpiry).not.toHaveBeenCalled();
        });
    });

    describe('handleDuellButton', () => {
        const mockButton = (customId: string, userId: string) => ({
            customId,
            user: {id: userId},
            message: {id: 'duell-1', edit: vi.fn().mockResolvedValue(undefined)},
            update: vi.fn(),
            editReply: vi.fn().mockResolvedValue(undefined),
            reply: vi.fn().mockResolvedValue(undefined),
            replied: false,
        } as any);

        // updateScore liest den neuen Stand aus der Antwort von redisService.set.
        const scoresInRedis = (scores: Record<string, string>) => {
            vi.mocked(redisService.get).mockImplementation(async (key: string) => scores[key] ?? null as any);
            vi.mocked(redisService.set).mockImplementation(async (_key: string, value: string) => value as any);
        };

        it('ignoriert Buttons mit fremdem Prefix', async () => {
            const interaction = mockButton('role-toggle:123', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            expect(interaction.update).not.toHaveBeenCalled();
            expect(interaction.reply).not.toHaveBeenCalled();
        });

        it('lässt nur den Herausgeforderten entscheiden', async () => {
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-c');

            await pingPongHandler.handleDuellButton(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            expect(interaction.update).not.toHaveBeenCalled();
            expect(redisService.set).not.toHaveBeenCalled();
        });

        it('entfernt beim Ablehnen die Buttons und vergibt keine Punkte', async () => {
            const interaction = mockButton('pingpong-duell:ablehnen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            expect(interaction.update).toHaveBeenCalledWith(expect.objectContaining({
                content: expect.stringMatching(/<@user-b>.*<@user-a>/),
                components: [],
            }));
            expect(redisService.set).not.toHaveBeenCalled();
        });

        // Bearbeitungen geben die Genannten frei, sonst zeigt die App "Unbekannter Benutzer"
        // (siehe erwaehnteUser). Mit echten, numerischen IDs - nur die erkennt die Freigabe.
        it('gibt bei Absage und Ergebnis beide Spieler als Erwähnung frei', async () => {
            const absage = mockButton('pingpong-duell:ablehnen:111:222', '222');
            await pingPongHandler.handleDuellButton(absage);
            expect(absage.update.mock.calls[0][0].allowedMentions).toEqual({users: ['222', '111']});

            scoresInRedis({});
            const spiel = mockButton('pingpong-duell:annehmen:111:222', '222');
            await pingPongHandler.handleDuellButton(spiel);
            expect([...spiel.editReply.mock.calls[0][0].allowedMentions.users].sort()).toEqual(['111', '222']);
        });

        it('gibt dem Sieger einen Punkt und zieht dem Verlierer einen ab', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.4); // jeder Ballwechsel geht an den Herausforderer
            scoresInRedis({'user-aPING_PONG': '10', 'user-bPING_PONG': '4'});
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            expect(redisService.set).toHaveBeenCalledWith('user-aPING_PONG', '11');
            expect(redisService.set).toHaveBeenCalledWith('user-bPING_PONG', '3');
            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG', 'user-a', 11);
            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG', 'user-b', 3);

            const update = interaction.editReply.mock.calls[0][0];
            expect(update.content).toContain('<@user-a> gewinnt 3:0 gegen <@user-b>');
            expect(update.components).toEqual([]);
        });

        it('gibt dem Herausforderer einen Extra-Punkt, wenn seine Ansage aufgeht', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.4); // Herausforderer gewinnt
            scoresInRedis({'user-aPING_PONG': '10', 'user-bPING_PONG': '4'});
            const interaction = mockButton('pingpong-ansage:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            // 10 + 1 (Sieg) + 1 (erfüllte Ansage)
            expect(redisService.set).toHaveBeenCalledWith('user-aPING_PONG', '12');
            expect(redisService.set).toHaveBeenCalledWith('user-bPING_PONG', '3');
            expect(interaction.editReply.mock.calls[0][0].content).toMatch(/<@user-a>.*\*\*\+1\*\* Punkt extra/);
        });

        it('zieht dem Herausforderer bei blamierter Ansage einen zweiten Punkt ab', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.9); // Gegner gewinnt
            scoresInRedis({'user-aPING_PONG': '10', 'user-bPING_PONG': '4'});
            const interaction = mockButton('pingpong-ansage:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            // 10 - 1 (Niederlage) - 1 (blamierte Ansage) = 8
            expect(redisService.set).toHaveBeenCalledWith('user-aPING_PONG', '8');
            expect(redisService.set).toHaveBeenCalledWith('user-bPING_PONG', '5');
            expect(interaction.editReply.mock.calls[0][0].content).toMatch(/<@user-a>.*\*\*-1\*\* Punkt zusätzlich/);
        });

        it('spielt auch mit dem Ansage-Malus niemanden ins Minus', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.9); // Gegner gewinnt
            scoresInRedis({'user-aPING_PONG': '1', 'user-bPING_PONG': '0'});
            const interaction = mockButton('pingpong-ansage:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            // 1 - 1 - 1 wäre -1, der Clamp fängt das ab
            expect(redisService.set).toHaveBeenCalledWith('user-aPING_PONG', '0');
        });

        it('erwähnt beim normalen Duell keine Ansage', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.4);
            scoresInRedis({'user-aPING_PONG': '10', 'user-bPING_PONG': '4'});
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            expect(interaction.editReply.mock.calls[0][0].content).not.toContain('Ansage');
        });

        it('hängt die Siegesserie ans Ergebnis, sobald sie läuft', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.4);
            scoresInRedis({'user-aPING_PONG': '10', 'user-bPING_PONG': '4'});
            vi.mocked(redisService.increment).mockResolvedValue(3);
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            expect(interaction.editReply.mock.calls[0][0].content).toMatch(/\*\*3[ .]/);
        });

        it('zieht den Verlierer nicht unter 0 Punkte', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.4);
            scoresInRedis({'user-aPING_PONG': '1', 'user-bPING_PONG': '0'});
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            expect(redisService.set).toHaveBeenCalledWith('user-bPING_PONG', '0');
        });

        it('fängt Fehler ab', async () => {
            vi.mocked(redisService.get).mockRejectedValue(new Error('Redis kaputt'));
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            expect(interaction.update.mock.calls[0][0].components).toEqual([]);
            expect(interaction.editReply.mock.calls[0][0].content).toContain('schiefgelaufen');
        });

        it('trägt einen Doppelklick nur einmal aus', async () => {
            vi.mocked(redisService.setIfAbsent).mockResolvedValue(false);
            scoresInRedis({});
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleDuellButton(interaction);

            expect(redisService.setIfAbsent).toHaveBeenCalledWith('PING_PONG:SPIEL_START:duell-1', '1', expect.any(Number));
            expect(redisService.set).not.toHaveBeenCalled();
            expect(interaction.update).not.toHaveBeenCalled();
            expect(interaction.reply.mock.calls[0][0].content).toContain('läuft schon');
        });

        it('nimmt die Buttons weg, bevor Punkte gebucht werden', async () => {
            const reihenfolge: string[] = [];
            scoresInRedis({});
            vi.mocked(redisService.set).mockImplementation(async (_key: string, value: string) => {
                reihenfolge.push('buchen');
                return value as any;
            });
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');
            interaction.update.mockImplementation(async () => {
                reihenfolge.push('buttons-weg');
            });

            await pingPongHandler.handleDuellButton(interaction);

            expect(reihenfolge[0]).toBe('buttons-weg');
            expect(reihenfolge).toContain('buchen');
        });

        it('gibt den Lock frei, wenn schon das Entfernen der Buttons scheitert', async () => {
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');
            interaction.update.mockRejectedValue(new Error('Unknown interaction'));

            await pingPongHandler.handleDuellButton(interaction);

            expect(redisService.delete).toHaveBeenCalledWith('PING_PONG:SPIEL_START:duell-1');
            expect(redisService.set).not.toHaveBeenCalled();
            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
        });
    });

    describe('formatSerie', () => {
        const stand = (overrides: any) => ({
            siegerId: 'user-a',
            verliererId: 'user-b',
            serie: 1,
            istNeuerRekord: false,
            beendeteSerie: 0,
            pechstraehne: 1,
            istNeuerPechRekord: false,
            beendetePechstraehne: 0,
            ...overrides,
        });

        it('schweigt beim ersten Sieg ohne beendete Gegenserie', () => {
            expect(formatSerie(stand({}))).toBeNull();
        });

        it('nennt die laufende Serie ab zwei Siegen', () => {
            const text = formatSerie(stand({serie: 3}));

            expect(text).toContain('<@user-a>');
            expect(text).toMatch(/\*\*3[ .]/);
            expect(text).not.toContain('<@user-b>');
        });

        it('weist auf einen neuen persönlichen Rekord hin', () => {
            expect(formatSerie(stand({serie: 4, istNeuerRekord: true}))).toMatch(/Rekord|Bestmarke/);
            expect(formatSerie(stand({serie: 4}))).not.toMatch(/Rekord|Bestmarke/);
        });

        it('erwähnt die abgerissene Serie des Verlierers', () => {
            const text = formatSerie(stand({serie: 2, beendeteSerie: 5}));

            expect(text).toContain('<@user-a>');
            expect(text).toMatch(/\*\*2[ .]/);
            expect(text).toContain('<@user-b>');
            expect(text).toContain('**5 Siegen**');
        });

        it('ignoriert eine beendete Serie von nur einem Sieg', () => {
            expect(formatSerie(stand({beendeteSerie: 1}))).toBeNull();
        });

        it('nennt die Pechsträhne des Verlierers ab zwei Niederlagen', () => {
            const text = formatSerie(stand({pechstraehne: 3}));

            expect(text).toContain('<@user-b>');
            expect(text).toMatch(/\*\*3[ .]/);
            expect(text).not.toContain('<@user-a>');
        });

        it('weist auf eine Rekord-Pechsträhne hin', () => {
            expect(formatSerie(stand({pechstraehne: 4, istNeuerPechRekord: true}))).toMatch(/noch nie|Rekord|bisher/);
            expect(formatSerie(stand({pechstraehne: 4}))).not.toMatch(/noch nie|Rekord|bisher/);
        });

        it('erwähnt die Pechsträhne, die der Sieger beendet', () => {
            const text = formatSerie(stand({beendetePechstraehne: 6}));

            expect(text).toContain('<@user-a>');
            expect(text).toContain('**6 Niederlagen**');
            expect(text).not.toContain('<@user-b>');
        });

        it('ignoriert eine beendete Pechsträhne von nur einer Niederlage', () => {
            expect(formatSerie(stand({beendetePechstraehne: 1}))).toBeNull();
        });
    });

    describe('verarbeiteSerie', () => {
        it('zählt den Sieger hoch, löscht die Serie des Verlierers und schreibt den Rekord fort', async () => {
            vi.mocked(redisService.increment).mockResolvedValue(3);
            vi.mocked(redisService.get).mockImplementation(async (key: string) => ({
                'PING_PONG:SERIE:user-b': '5',
                'PING_PONG:REKORD:user-a': '2',
            } as Record<string, string>)[key] ?? null);

            const stand = await pingPongHandler.verarbeiteSerie('user-a', 'user-b');

            expect(redisService.increment).toHaveBeenCalledWith('PING_PONG:SERIE:user-a');
            expect(redisService.delete).toHaveBeenCalledWith('PING_PONG:SERIE:user-b');
            expect(redisService.set).toHaveBeenCalledWith('PING_PONG:REKORD:user-a', '3');
            expect(stand).toMatchObject({
                siegerId: 'user-a',
                verliererId: 'user-b',
                serie: 3,
                istNeuerRekord: true,
                beendeteSerie: 5,
            });
        });

        it('lässt einen bestehenden höheren Rekord unangetastet', async () => {
            vi.mocked(redisService.increment).mockResolvedValue(2);
            vi.mocked(redisService.get).mockImplementation(async (key: string) =>
                key === 'PING_PONG:REKORD:user-a' ? '7' : null);

            const stand = await pingPongHandler.verarbeiteSerie('user-a', 'user-b');

            expect(stand.istNeuerRekord).toBe(false);
            expect(redisService.set).not.toHaveBeenCalledWith('PING_PONG:REKORD:user-a', expect.anything());
        });

        it('meldet den ersten Sieg nicht als Rekord', async () => {
            vi.mocked(redisService.increment).mockResolvedValue(1);
            vi.mocked(redisService.get).mockResolvedValue(null);

            const stand = await pingPongHandler.verarbeiteSerie('user-a', 'user-b');

            // Gespeichert wird die 1 trotzdem, nur erzählt wird sie nicht.
            expect(redisService.set).toHaveBeenCalledWith('PING_PONG:REKORD:user-a', '1');
            expect(stand.istNeuerRekord).toBe(false);
        });

        it('zählt die Pechsträhne des Verlierers hoch und beendet die des Siegers', async () => {
            vi.mocked(redisService.increment).mockImplementation(async (key: string) =>
                key === 'PING_PONG:PECHSTRAEHNE:user-b' ? 4 : 1);
            vi.mocked(redisService.get).mockImplementation(async (key: string) => ({
                'PING_PONG:PECHSTRAEHNE:user-a': '3',
                'PING_PONG:PECHREKORD:user-b': '2',
            } as Record<string, string>)[key] ?? null);

            const stand = await pingPongHandler.verarbeiteSerie('user-a', 'user-b');

            expect(redisService.increment).toHaveBeenCalledWith('PING_PONG:PECHSTRAEHNE:user-b');
            expect(redisService.delete).toHaveBeenCalledWith('PING_PONG:PECHSTRAEHNE:user-a');
            expect(redisService.set).toHaveBeenCalledWith('PING_PONG:PECHREKORD:user-b', '4');
            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG:PECHREKORD_HIGHSCORE', 'user-b', 4);
            expect(stand).toMatchObject({pechstraehne: 4, istNeuerPechRekord: true, beendetePechstraehne: 3});
        });

        it('schreibt auch ohne neuen Pech-Rekord den bestehenden Stand in die Rangliste', async () => {
            vi.mocked(redisService.increment).mockResolvedValue(2);
            vi.mocked(redisService.get).mockImplementation(async (key: string) =>
                key === 'PING_PONG:PECHREKORD:user-b' ? '8' : null);

            const stand = await pingPongHandler.verarbeiteSerie('user-a', 'user-b');

            expect(redisService.set).not.toHaveBeenCalledWith('PING_PONG:PECHREKORD:user-b', expect.anything());
            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG:PECHREKORD_HIGHSCORE', 'user-b', 8);
            expect(stand.istNeuerPechRekord).toBe(false);
        });

        it('löscht nichts, wenn der Verlierer gar keine Serie hatte', async () => {
            vi.mocked(redisService.get).mockResolvedValue(null);

            await pingPongHandler.verarbeiteSerie('user-a', 'user-b');

            expect(redisService.delete).not.toHaveBeenCalled();
        });

        it('schreibt den neuen Rekord auch in die Rangliste', async () => {
            vi.mocked(redisService.increment).mockResolvedValue(4);
            vi.mocked(redisService.get).mockImplementation(async (key: string) =>
                key === 'PING_PONG:REKORD:user-a' ? '2' : null);

            await pingPongHandler.verarbeiteSerie('user-a', 'user-b');

            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG:REKORD_HIGHSCORE', 'user-a', 4);
        });

        // Der Kern der lazy Nachwanderung: das Sorted Set kam nach den Einzelkeys dazu, deshalb
        // wird auch OHNE neuen Rekord der bestehende Wert hineingeschrieben. Ohne das müsste man
        // die Bestandsrekorde per SCAN migrieren - oder sie blieben für immer unsichtbar.
        it('schreibt auch ohne neuen Rekord den bestehenden Stand in die Rangliste', async () => {
            vi.mocked(redisService.increment).mockResolvedValue(2);
            vi.mocked(redisService.get).mockImplementation(async (key: string) =>
                key === 'PING_PONG:REKORD:user-a' ? '9' : null);

            await pingPongHandler.verarbeiteSerie('user-a', 'user-b');

            expect(redisService.set).not.toHaveBeenCalledWith('PING_PONG:REKORD:user-a', expect.anything());
            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG:REKORD_HIGHSCORE', 'user-a', 9);
        });
    });

    describe('handleSerienrekorde', () => {
        const interaction = () => ({reply: vi.fn().mockResolvedValue(undefined), guild: {}} as any);

        it('listet die Rekorde absteigend mit Emoji und ohne Mentions', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                {value: 'user-a', score: 7},
                {value: 'user-b', score: 4},
            ] as any);
            vi.mocked(userService.getUser).mockImplementation(async (id: string) =>
                ({displayName: id === 'user-a' ? 'Tirsis' : 'Acaine'} as any));

            const inter = interaction();
            await pingPongHandler.handleSerienrekorde(inter);

            const antwort = inter.reply.mock.calls[0][0];
            expect(antwort.content).toContain('1. 🌞 Tirsis - **7** Siege in Folge');
            expect(antwort.content).toContain('2. 🌞 Acaine - **4** Siege in Folge');
            // Pflicht: der displayName ist selbst gewählt, ein `<@…>` darin würde sonst pingen.
            expect(antwort.allowedMentions).toEqual({parse: []});
        });

        // Eine "Serie" von 1 hat jede Person mit einem einzigen Sieg - das wären dieselben
        // Karteileichen wie die 0-Punkte-Einträge in der Bestenliste.
        // Die Grenze ist EINSCHLIESSEND (>= MIN_SERIE): eine Serie von genau 2 gehört in die
        // Liste, nur die 1 fliegt raus. Der Leer-Text sagt das auch so ("mindestens 2") - er
        // behauptete zwischenzeitlich "über 2" und war damit um eins daneben.
        it('nimmt eine Serie von genau der Mindestlänge auf und lässt nur kürzere weg', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                {value: 'user-a', score: MIN_SERIE},
                {value: 'user-b', score: MIN_SERIE - 1},
            ] as any);
            vi.mocked(userService.getUser).mockResolvedValue({displayName: 'Tirsis'} as any);

            const inter = interaction();
            await pingPongHandler.handleSerienrekorde(inter);

            const content = inter.reply.mock.calls[0][0].content;
            expect(content).toContain(`1. 🌞 Tirsis - **${MIN_SERIE}** Siege in Folge`);
            expect(content).not.toContain('2.');
        });

        it('meldet eine leere Rangliste, statt eine leere Liste zu posten', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([{value: 'user-a', score: 1}] as any);

            const inter = interaction();
            await pingPongHandler.handleSerienrekorde(inter);

            expect(inter.reply.mock.calls[0][0].content).toContain('Noch keine Serie');
        });

        it('antwortet ephemer, wenn der Abruf scheitert', async () => {
            vi.mocked(redisService.getSortedSet).mockRejectedValue(new Error('Redis weg'));

            const inter = interaction();
            await pingPongHandler.handleSerienrekorde(inter);

            expect(inter.reply).toHaveBeenCalledWith({
                content: 'Die Serienrekorde konnten nicht abgerufen werden.',
                flags: MessageFlags.Ephemeral,
            });
        });
    });

    // Dieselbe Anzeige wie handleSerienrekorde (zeigeSerienRangliste), nur aus der Pech-Rangliste.
    describe('handlePechstraehnen', () => {
        const interaction = () => ({reply: vi.fn().mockResolvedValue(undefined), guild: {}} as any);

        it('listet die Pechsträhnen aus der eigenen Rangliste, ohne Mentions', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                {value: 'user-a', score: 5},
                {value: 'user-b', score: 1},
            ] as any);
            vi.mocked(userService.getUser).mockResolvedValue({displayName: 'Tirsis'} as any);

            const inter = interaction();
            await pingPongHandler.handlePechstraehnen(inter);

            expect(redisService.getSortedSet).toHaveBeenCalledWith('PING_PONG:PECHREKORD_HIGHSCORE');
            const antwort = inter.reply.mock.calls[0][0];
            expect(antwort.content).toContain('Längste Pechsträhnen');
            expect(antwort.content).toContain('1. 🌞 Tirsis - **5** Niederlagen in Folge');
            // Unter MIN_SERIE fliegt raus wie bei den Siegesserien.
            expect(antwort.content).not.toContain('2.');
            expect(antwort.allowedMentions).toEqual({parse: []});
        });

        it('meldet eine leere Rangliste', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([]);

            const inter = interaction();
            await pingPongHandler.handlePechstraehnen(inter);

            expect(inter.reply.mock.calls[0][0].content).toContain(`Noch niemand hat ${MIN_SERIE} Duelle in Folge verloren`);
        });

        it('antwortet ephemer, wenn der Abruf scheitert', async () => {
            vi.mocked(redisService.getSortedSet).mockRejectedValue(new Error('Redis weg'));

            const inter = interaction();
            await pingPongHandler.handlePechstraehnen(inter);

            expect(inter.reply).toHaveBeenCalledWith({
                content: 'Die Pechsträhnen konnten nicht abgerufen werden.',
                flags: MessageFlags.Ephemeral,
            });
        });
    });

    describe('entscheideTaktik', () => {
        it('lässt Schmetterball → Lupfer → Konter → Schmetterball übertrumpfen', () => {
            expect(entscheideTaktik('schmetterball', 'lupfer')).toBe('herausforderer');
            expect(entscheideTaktik('lupfer', 'konter')).toBe('herausforderer');
            expect(entscheideTaktik('konter', 'schmetterball')).toBe('herausforderer');
        });

        it('gibt dem Gegner den Sieg in der Gegenrichtung', () => {
            expect(entscheideTaktik('lupfer', 'schmetterball')).toBe('gegner');
            expect(entscheideTaktik('konter', 'lupfer')).toBe('gegner');
            expect(entscheideTaktik('schmetterball', 'konter')).toBe('gegner');
        });

        it('meldet ein Patt bei gleicher Aktion', () => {
            TAKTIK_AKTIONEN.forEach(aktion => {
                expect(entscheideTaktik(aktion, aktion)).toBe('gleich');
            });
        });
    });

    describe('handleTaktikduell', () => {
        const mockInteraction = (gegner: any, aktion: string) => ({
            user: {id: 'user-a'},
            options: {
                getUser: vi.fn().mockReturnValue(gegner),
                getString: vi.fn().mockReturnValue(aktion),
            },
            reply: vi.fn(),
        } as any);

        it('postet drei Aktions-Buttons plus Ablehnen, mit der eigenen Aktion in der customId', async () => {
            const interaction = mockInteraction({id: 'user-b', bot: false}, 'konter');

            await pingPongHandler.handleTaktikduell(interaction);

            const reply = interaction.reply.mock.calls[0][0];
            expect(reply.allowedMentions).toEqual({users: ['user-b']});
            const buttons = reply.components[0].toJSON().components;

            expect(buttons.map((b: any) => b.custom_id)).toEqual([
                'pingpong-taktik:schmetterball:user-a:user-b:konter',
                'pingpong-taktik:konter:user-a:user-b:konter',
                'pingpong-taktik:lupfer:user-a:user-b:konter',
                'pingpong-taktik:ablehnen:user-a:user-b:konter',
            ]);
            // Die verdeckte Wahl darf nicht im sichtbaren Text stehen.
            expect(reply.content).not.toContain('Konter**:');
            expect(redisService.setWithExpiry).toHaveBeenCalledWith('PING_PONG:COOLDOWN:user-a', '1', 30);
        });

        it('lehnt Bots, sich selbst und aktive Cooldowns ab', async () => {
            await pingPongHandler.handleTaktikduell(mockInteraction({id: 'user-a', bot: false}, 'konter'));
            await pingPongHandler.handleTaktikduell(mockInteraction({id: 'bot-1', bot: true}, 'konter'));

            vi.mocked(redisService.getTimeToLive).mockResolvedValue(7);
            await pingPongHandler.handleTaktikduell(mockInteraction({id: 'user-b', bot: false}, 'konter'));

            expect(redisService.setWithExpiry).not.toHaveBeenCalled();
        });
    });

    describe('handleTaktikButton', () => {
        const mockButton = (customId: string, userId: string) => ({
            customId,
            user: {id: userId},
            message: {id: 'duell-1', edit: vi.fn().mockResolvedValue(undefined)},
            update: vi.fn(),
            editReply: vi.fn().mockResolvedValue(undefined),
            reply: vi.fn().mockResolvedValue(undefined),
            replied: false,
        } as any);

        const scoresInRedis = (scores: Record<string, string>) => {
            vi.mocked(redisService.get).mockImplementation(async (key: string) => scores[key] ?? null as any);
            vi.mocked(redisService.set).mockImplementation(async (_key: string, value: string) => value as any);
        };

        it('ignoriert Buttons mit fremdem Prefix', async () => {
            const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', 'user-b');

            await pingPongHandler.handleTaktikButton(interaction);

            expect(interaction.update).not.toHaveBeenCalled();
        });

        it('lässt nur den Herausgeforderten wählen', async () => {
            const interaction = mockButton('pingpong-taktik:konter:user-a:user-b:lupfer', 'user-c');

            await pingPongHandler.handleTaktikButton(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            expect(interaction.update).not.toHaveBeenCalled();
        });

        it('entfernt beim Ablehnen die Buttons und vergibt keine Punkte', async () => {
            const interaction = mockButton('pingpong-taktik:ablehnen:user-a:user-b:lupfer', 'user-b');

            await pingPongHandler.handleTaktikButton(interaction);

            expect(interaction.update).toHaveBeenCalledWith(expect.objectContaining({components: []}));
            expect(redisService.set).not.toHaveBeenCalled();
        });

        it('gibt bei der Absage beide Spieler als Erwähnung frei', async () => {
            const interaction = mockButton('pingpong-taktik:ablehnen:111:222:lupfer', '222');

            await pingPongHandler.handleTaktikButton(interaction);

            expect(interaction.update.mock.calls[0][0].allowedMentions).toEqual({users: ['222', '111']});
        });

        it('lässt die stärkere Aktion gewinnen und deckt beide Wahlen auf', async () => {
            scoresInRedis({'user-aPING_PONG': '5', 'user-bPING_PONG': '5'});
            // Herausforderer: Lupfer, Gegner: Konter -> Lupfer übertrumpft Konter
            const interaction = mockButton('pingpong-taktik:konter:user-a:user-b:lupfer', 'user-b');

            await pingPongHandler.handleTaktikButton(interaction);

            expect(redisService.set).toHaveBeenCalledWith('user-aPING_PONG', '6');
            expect(redisService.set).toHaveBeenCalledWith('user-bPING_PONG', '4');

            const content = interaction.editReply.mock.calls[0][0].content;
            expect(content).toContain('<@user-a>: **Lupfer**');
            expect(content).toContain('<@user-b>: **Konter**');
            expect(content).toContain('**Lupfer** übertrumpft **Konter**');
            expect(content).toContain('<@user-a> gewinnt gegen <@user-b>');
        });

        it('lässt bei gleicher Aktion den Ballwechsel entscheiden', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.4); // jeder Ballwechsel an den Herausforderer
            scoresInRedis({'user-aPING_PONG': '5', 'user-bPING_PONG': '5'});
            const interaction = mockButton('pingpong-taktik:konter:user-a:user-b:konter', 'user-b');

            await pingPongHandler.handleTaktikButton(interaction);

            const content = interaction.editReply.mock.calls[0][0].content;
            expect(content).toContain('Dieselbe Aktion');
            expect(content).toContain('3:0 für <@user-a>');
            expect(redisService.set).toHaveBeenCalledWith('user-aPING_PONG', '6');
        });

        it('fängt Fehler ab', async () => {
            vi.mocked(redisService.get).mockRejectedValue(new Error('Redis kaputt'));
            const interaction = mockButton('pingpong-taktik:konter:user-a:user-b:lupfer', 'user-b');

            await pingPongHandler.handleTaktikButton(interaction);

            expect(interaction.update.mock.calls[0][0].components).toEqual([]);
            expect(interaction.editReply.mock.calls[0][0].content).toContain('schiefgelaufen');
        });

        it('trägt einen Doppelklick nur einmal aus', async () => {
            vi.mocked(redisService.setIfAbsent).mockResolvedValue(false);
            const interaction = mockButton('pingpong-taktik:konter:user-a:user-b:lupfer', 'user-b');

            await pingPongHandler.handleTaktikButton(interaction);

            expect(redisService.set).not.toHaveBeenCalled();
            expect(interaction.update).not.toHaveBeenCalled();
        });
    });

    describe('handleHilfe', () => {
        it('nennt alle Ping-Pong-Befehle', async () => {
            const interaction = {reply: vi.fn()} as any;

            await pingPongHandler.handleHilfe(interaction);

            const text = interaction.reply.mock.calls[0][0].content;
            expect(text).toContain('/pingpong herausfordern');
            expect(text).toContain('/pingpong ansageduell');
            expect(text).toContain('/pingpong taktikduell');
            expect(text).toContain('/pingpong bestenliste');
            expect(text).toContain('/pingpong hilfe');
        });

        // Die Gruppen-Hilfe wächst mit jedem Modus und hatte bis zur Pechsträhne keinen eigenen
        // Limit-Test (anders als /hilfe) - Discord lehnt längere Nachrichten schlicht ab.
        it('bleibt unter dem Discord-Limit von 2000 Zeichen', async () => {
            const interaction = {reply: vi.fn()} as any;

            await pingPongHandler.handleHilfe(interaction);

            expect(interaction.reply.mock.calls[0][0].content.length).toBeLessThanOrEqual(2000);
        });
    });

    describe('convertScoreToNumber', () => {
        it('gibt 0 zurück für leeren String', () => {
            expect(pingPongHandler.convertScoreToNumber('')).toBe(0);
        });

        it('gibt 0 zurück für NaN', () => {
            expect(pingPongHandler.convertScoreToNumber('abc')).toBe(0);
        });

        it('konvertiert String zu Number', () => {
            expect(pingPongHandler.convertScoreToNumber('42')).toBe(42);
        });

        it('akzeptiert auch direkte Numbers', () => {
            expect(pingPongHandler.convertScoreToNumber(42)).toBe(42);
        });

        it('gibt 0 zurück für 0', () => {
            expect(pingPongHandler.convertScoreToNumber(0)).toBe(0);
        });
    });

    describe('getScore', () => {
        it('liest den gespeicherten Punktestand', async () => {
            vi.mocked(redisService.get).mockResolvedValue('7');

            expect(await pingPongHandler.getScore('user-1')).toBe(7);
            expect(redisService.set).not.toHaveBeenCalled();
        });

        // Legt den Einzelkey UND den Sorted-Set-Eintrag an - daher stehen frisch Angelegte mit 0 in
        // der Bestenliste, die sie deshalb ausfiltert.
        it('legt einen unbekannten User mit 0 an', async () => {
            vi.mocked(redisService.get).mockResolvedValue(null);

            expect(await pingPongHandler.getScore('neu')).toBe(0);
            expect(redisService.set).toHaveBeenCalledWith('neuPING_PONG', '0');
            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG', 'neu', 0);
        });
    });

    describe('Teams', () => {
        const teams = [
            {id: 'feuer', name: 'Feuer', emoji: '🔥', rolleId: 'r-feuer'},
            {id: 'wasser', name: 'Wasser', emoji: '💧', rolleId: 'r-wasser'},
            {id: 'luft', name: 'Luft', emoji: '💨', rolleId: 'r-luft'},
            {id: 'erde', name: 'Erde', emoji: '🌍', rolleId: null},
        ];
        const stand = [
            {team: 'wasser', punkte: 12}, {team: 'feuer', punkte: 9}, {team: 'erde', punkte: 3}, {team: 'luft', punkte: 0},
        ];

        beforeEach(() => {
            teamMock.laeuft.wert = true;
        });
        afterEach(() => {
            teamMock.laeuft.wert = false;
        });

        it('schreibt dem Team die gewonnenen Punkte gut', async () => {
            expect(await pingPongHandler.updateScore('u1', 5, 3)).toBe(5);

            expect(teamMock.schreibeGut).toHaveBeenCalledWith('u1', 2, expect.stringMatching(/^\d{4}-\d{2}$/));
        });

        // Verlorene Punkte ziehen dem Team nichts ab, und wer bei 0 verliert, hat nichts bekommen.
        it('schreibt bei Verlust oder Stillstand nichts gut', async () => {
            await pingPongHandler.updateScore('u1', 2, 3);
            await pingPongHandler.updateScore('u1', 0, 0);

            expect(teamMock.schreibeGut).not.toHaveBeenCalled();
        });

        it('bucht die Punkte auch, wenn die Team-Gutschrift scheitert', async () => {
            teamMock.schreibeGut.mockRejectedValueOnce(new Error('Redis weg'));
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

            expect(await pingPongHandler.updateScore('u1', 4, 3)).toBe(4);

            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG', 'u1', 4);
            expect(warn).toHaveBeenCalledWith(expect.stringContaining('Teampunkte für u1 nicht gutgeschrieben'));
            warn.mockRestore();
        });

        // Auch die Sterne des Adventskalenders sind gewonnene Punkte.
        it('schreibt auch Punkte ohne Spiel dem Team gut', async () => {
            vi.mocked(redisService.get).mockResolvedValueOnce('12');

            await pingPongHandler.schreibeGut('u1', 5);

            expect(teamMock.schreibeGut).toHaveBeenCalledWith('u1', 5, expect.any(String));
        });

        it('baut die Team-Zeile absteigend, Teams ohne Rolle fehlen', async () => {
            teamMock.holeTeams.mockResolvedValueOnce(teams);
            teamMock.holeStand.mockResolvedValueOnce(stand);

            expect(await pingPongHandler.baueTeamZeile()).toBe('Teams: 💧 Wasser 12 · 🔥 Feuer 9 · 💨 Luft 0');
        });

        it('zeigt keine Team-Zeile vor dem Start der Teamwertung', async () => {
            teamMock.laeuft.wert = false;

            expect(await pingPongHandler.baueTeamZeile()).toBeNull();
            expect(teamMock.holeStand).not.toHaveBeenCalled();
        });

        it('zeigt keine Team-Zeile, solange kein Team eine Rolle hat', async () => {
            teamMock.holeTeams.mockResolvedValueOnce(teams.map(team => ({...team, rolleId: null})));
            teamMock.holeStand.mockResolvedValueOnce(stand);

            expect(await pingPongHandler.baueTeamZeile()).toBeNull();
        });

        it('hängt die Team-Zeile an die Bestenliste und nennt das Siegerteam im Schlusssatz', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([{value: 'user-1', score: 42}] as any);
            vi.mocked(userService.getUser).mockResolvedValueOnce({displayName: 'Erster'} as any);
            teamMock.holeTeams.mockResolvedValueOnce(teams);
            teamMock.holeStand.mockResolvedValueOnce(stand);
            const interaction = {reply: vi.fn().mockResolvedValue(undefined)} as any;

            await pingPongHandler.handlePingPongHighscore(interaction);

            const content = interaction.reply.mock.calls[0][0].content;
            expect(content).toContain('Teams: 💧 Wasser 12 · 🔥 Feuer 9 · 💨 Luft 0');
            expect(content).toContain('und das beste Team einen Platz in der Ruhmeshalle');
        });

        // Teampunkte ohne persönliche: gewonnen, dann wieder verloren.
        it('zeigt den Team-Stand auch bei einer Bestenliste ohne Punkte', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([]);
            teamMock.holeTeams.mockResolvedValueOnce(teams);
            teamMock.holeStand.mockResolvedValueOnce(stand);
            const interaction = {reply: vi.fn().mockResolvedValue(undefined)} as any;

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply.mock.calls[0][0].content).toContain('Teams: 💧 Wasser 12');
        });

        it('zeigt die Bestenliste auch, wenn der Team-Stand nicht abrufbar ist', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([{value: 'user-1', score: 42}] as any);
            vi.mocked(userService.getUser).mockResolvedValueOnce({displayName: 'Erster'} as any);
            teamMock.holeTeams.mockRejectedValueOnce(new Error('Redis weg'));
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const interaction = {reply: vi.fn().mockResolvedValue(undefined)} as any;

            await pingPongHandler.handlePingPongHighscore(interaction);

            const content = interaction.reply.mock.calls[0][0].content;
            expect(content).toContain('Erster - 42');
            expect(content).not.toContain('Teams:');
            warn.mockRestore();
        });
    });

    describe('handlePingPongHighscore', () => {
        const mockInteraction = () => ({ reply: vi.fn().mockResolvedValue(undefined) } as any);

        it('meldet wenn es noch keine Highscores gibt', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([]);
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({
                content: expect.stringContaining('Noch keine Punkte in dieser Season'),
                allowedMentions: {parse: []},
            }));
            expect(userService.getUser).not.toHaveBeenCalled();
        });

        it('formatiert die Highscore-Liste absteigend mit gespeichertem Displaynamen', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                { value: 'user-1', score: 42 },
                { value: 'user-2', score: 10 },
            ] as any);
            vi.mocked(userService.getUser)
                .mockResolvedValueOnce({ displayName: 'Erster' } as any)
                .mockResolvedValueOnce({ displayName: 'Zweiter' } as any);
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply.mock.calls[0][0].content).toContain('1. 🌞 Erster - 42\n2. 🌞 Zweiter - 10');
        });

        // Das persönliche Emoji aus dem Morgengruß steht als Erkennungszeichen vor dem Namen -
        // jede Zeile bekommt das Emoji der jeweiligen Person, nicht irgendeins.
        it('stellt jedem Eintrag das persönliche Morgengruß-Emoji voran', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                { value: 'user-1', score: 42 },
                { value: 'user-2', score: 10 },
            ] as any);
            vi.mocked(userService.getUser)
                .mockResolvedValueOnce({ displayName: 'Erster' } as any)
                .mockResolvedValueOnce({ displayName: 'Zweiter' } as any);
            vi.mocked(greetingHandler.holePersoenlicheEmojis).mockResolvedValueOnce({
                'user-1': '☕',
                'user-2': '🌻',
            });
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply.mock.calls[0][0].content).toContain('1. ☕ Erster - 42\n2. 🌻 Zweiter - 10');
        });

        // Der Anzeigename kommt aus den gespeicherten Userdaten und wird von jeder Person selbst
        // gesetzt - ein Name wie `<@…>` würde sonst bei jedem Aufruf jemanden anpingen. Hier ist
        // keine einzige Mention gewollt (anders als in der Ruhmeshalle, die dasselbe Muster nutzt).
        it('unterdrückt jede Mention - der Anzeigename ist selbst gewählt', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                { value: 'user-1', score: 3 },
            ] as any);
            vi.mocked(userService.getUser).mockResolvedValue({ displayName: '<@everyone-troll>' } as any);
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply.mock.calls[0][0].allowedMentions).toEqual({parse: []});
        });

        // Wie der Name ermittelt wird (und was ohne Namen im Log steht), prüft anzeigename.service.test.ts.
        it('zeigt "unbekannt", wenn sich kein Name ermitteln lässt', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                { value: 'user-1', score: 5 },
            ] as any);
            vi.mocked(userService.getUser).mockResolvedValue(null);
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply.mock.calls[0][0].content).toContain('1. 🌞 unbekannt - 5');
        });

        // getScore legt jeden Duell-Teilnehmer im Sorted Set an - wer nach dem Season-Reset seine
        // erste Partie verliert, steht dort mit 0. In der Bestenliste hat das nichts zu suchen.
        it('blendet 0-Punkte-Einträge aus', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                { value: 'user-1', score: 3 },
                { value: 'user-2', score: 0 },
            ] as any);
            vi.mocked(userService.getUser).mockResolvedValue({ displayName: 'Erster' } as any);
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply.mock.calls[0][0].content).toContain('1. 🌞 Erster - 3');
            expect(interaction.reply.mock.calls[0][0].content).not.toContain('user-2');
        });

        it('meldet eine Season ohne Punkte, auch wenn nur 0-Einträge existieren', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([{ value: 'user-2', score: 0 }] as any);
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({
                content: expect.stringContaining('Noch keine Punkte in dieser Season'),
                allowedMentions: {parse: []},
            }));
            expect(userService.getUser).not.toHaveBeenCalled();
        });

        it('sollte Fehler abfangen', async () => {
            vi.mocked(redisService.getSortedSet).mockRejectedValue(new Error('Redis kaputt'));
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: MessageFlags.Ephemeral }));
        });

        it('zeigt eine laufende Siegesserie hinter den Punkten', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([
                { value: 'user-1', score: 42 },
                { value: 'user-2', score: 10 },
            ] as any);
            vi.mocked(userService.getUser)
                .mockResolvedValueOnce({ displayName: 'Erster' } as any)
                .mockResolvedValueOnce({ displayName: 'Zweiter' } as any);
            // user-1 hat eine Serie von 4, user-2 nur einen einzelnen Sieg (wird nicht gezeigt).
            vi.mocked(redisService.get).mockImplementation(async (key: string) => ({
                'PING_PONG:SERIE:user-1': '4',
                'PING_PONG:SERIE:user-2': '1',
            } as Record<string, string>)[key] ?? null);
            const interaction = mockInteraction();

            await pingPongHandler.handlePingPongHighscore(interaction);

            expect(interaction.reply.mock.calls[0][0].content).toContain('1. 🌞 Erster - 42 (4 in Folge)\n2. 🌞 Zweiter - 10');
        });
    });
    describe('Rundlauf', () => {
        const lobbyNachricht = {guildId: 'g1', channelId: 'c1', id: 'm1', createdTimestamp: 1_000};
        const mockCommand = (userId: string) => ({
            user: {id: userId},
            reply: vi.fn().mockResolvedValue({resource: {message: lobbyNachricht}}),
            fetchReply: vi.fn().mockResolvedValue(lobbyNachricht),
            replied: false,
        } as any);

        const mockButton = (customId: string, userId: string, inhalt: string) => mitBestaetigung({
            customId,
            user: {id: userId},
            message: {...lobbyNachricht, content: inhalt, edit: vi.fn().mockResolvedValue(undefined)},
            editReply: vi.fn().mockResolvedValue(undefined),
            replied: false,
        });

        const lobbyInhalt = (teilnehmer: string[]) =>
            pingPongHandler.baueLobbyText('111', teilnehmer);

        // updateScore liest den neuen Stand aus der Antwort von redisService.set.
        const scoresInRedis = (scores: Record<string, string>) => {
            vi.mocked(redisService.get).mockImplementation(async (key: string) => scores[key] ?? null as any);
            vi.mocked(redisService.set).mockImplementation(async (_key: string, value: string) => value as any);
        };

        describe('rundlaufPunkte', () => {
            // Das Beispiel aus der Anforderung: roh 0/1/2/4/5, abzüglich des gerundeten Schnitts (2).
            it('verteilt bei fünf Leuten -2/-1/0/+2/+3', () => {
                expect(rundlaufPunkte(5)).toEqual([-2, -1, 0, 2, 3]);
            });

            it('gibt dem Sieger immer die meisten und dem Erstausgeschiedenen die wenigsten Punkte', () => {
                for (let anzahl = MIN_RUNDLAUF; anzahl <= MAX_RUNDLAUF; anzahl++) {
                    const punkte = rundlaufPunkte(anzahl);

                    expect(punkte).toHaveLength(anzahl);
                    expect(punkte[anzahl - 1]).toBe(Math.max(...punkte));
                    expect(punkte[0]).toBe(Math.min(...punkte));
                    // Aufsteigend: ein späteres Ausscheiden darf nie weniger wert sein.
                    expect([...punkte].sort((a, b) => a - b)).toEqual(punkte);
                }
            });

            // Kern des Balancings: ein Rundlauf darf die Season nicht vollschütten (siehe Kommentar
            // an rundlaufPunkte). Ganzzahlig aufgeht es nicht immer, ±2 sind der akzeptierte Rest.
            it('bleibt in der Summe nahe null', () => {
                for (let anzahl = MIN_RUNDLAUF; anzahl <= MAX_RUNDLAUF; anzahl++) {
                    const summe = rundlaufPunkte(anzahl).reduce((a, b) => a + b, 0);

                    // Mehr als die halbe Teilnehmerzahl kann der Rundungsrest nie sein.
                    expect(Math.abs(summe)).toBeLessThanOrEqual(anzahl / 2);
                }
            });

            it('gibt beiden Finalisten den Bonus gegenüber dem Rest', () => {
                const punkte = rundlaufPunkte(6);

                // Zwischen den regulären Plätzen liegt je 1 Punkt, beim Sprung ins Finale 2.
                expect(punkte[4] - punkte[3]).toBe(2);
                expect(punkte[3] - punkte[2]).toBe(1);
            });
        });

        describe('spieleRundlauf', () => {
            it('scheidet alle bis auf den Sieger aus, jeden genau einmal', () => {
                const teilnehmer = ['a', 'b', 'c', 'd', 'e'];

                const {reihenfolge} = spieleRundlauf(teilnehmer);

                expect(reihenfolge).toHaveLength(5);
                expect([...reihenfolge].sort()).toEqual([...teilnehmer].sort());
            });

            it('entscheidet das Finale per Match - der Sieger hat mehr Ballwechsel', () => {
                const {finalSatz} = spieleRundlauf(['a', 'b', 'c']);

                expect(finalSatz.siegerPunkte).toBeGreaterThan(finalSatz.verliererPunkte);
                expect(finalSatz.siegerPunkte).toBe(3);
            });

            it('kommt auch mit der Mindestbesetzung aus', () => {
                const {reihenfolge} = spieleRundlauf(['a', 'b', 'c']);

                expect(reihenfolge).toHaveLength(3);
            });
        });

        describe('parseTeilnehmer', () => {
            it('liest die Teilnehmerzeile zurück, die formatTeilnehmerZeile geschrieben hat', () => {
                expect(parseTeilnehmer(formatTeilnehmerZeile(['1', '2', '3']))).toEqual(['1', '2', '3']);
            });

            // Der Eröffner wird im Text über der Liste ebenfalls erwähnt - nur die Marker-Zeile zählt.
            it('ignoriert Mentions außerhalb der Teilnehmerzeile', () => {
                expect(parseTeilnehmer(lobbyInhalt(['222']))).toEqual(['222']);
            });

            it('liefert jede ID nur einmal', () => {
                expect(parseTeilnehmer('An der Platte (2): <@7> <@7>')).toEqual(['7']);
            });

            it('liefert eine leere Liste, wenn die Zeile fehlt', () => {
                expect(parseTeilnehmer('Irgendeine andere Nachricht mit <@7>')).toEqual([]);
            });
        });

        describe('formatDelta', () => {
            it('zeigt das Vorzeichen an, die Null als ±0', () => {
                expect(formatDelta(3)).toBe('+3');
                expect(formatDelta(-2)).toBe('-2');
                expect(formatDelta(0)).toBe('±0');
            });
        });

        describe('handleRundlauf', () => {
            // discord.js hat nach einem Timeout wiederholt, die erste Antwort war angekommen.
            it('holt die Lobby nach 40060 nach und trägt sie in die Liste ein, ohne Fehlermeldung', async () => {
                const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
                const error = vi.spyOn(console, 'error').mockImplementation(() => {});
                const interaction = mockCommand('111');
                interaction.reply.mockRejectedValue(discordCode(RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged));

                await pingPongHandler.handleRundlauf(interaction);

                expect(interaction.fetchReply).toHaveBeenCalled();
                expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG:RUNDLAUF_OFFEN', 'g1:c1:m1', 1_000);
                expect(interaction.reply).toHaveBeenCalledTimes(1);
                expect(error).not.toHaveBeenCalled();
                warn.mockRestore();
                error.mockRestore();
            });

            it('eröffnet die Lobby mit dem Eröffner an der Platte', async () => {
                const interaction = mockCommand('111');

                await pingPongHandler.handleRundlauf(interaction);

                const antwort = interaction.reply.mock.calls[0][0];
                expect(parseTeilnehmer(antwort.content)).toEqual(['111']);
                expect(antwort.components).toHaveLength(1);
            });

            // Der Cooldown ist derselbe Key wie bei den Duellen - sonst ließe sich abwechselnd spammen.
            it('greift den Duell-Cooldown ab', async () => {
                vi.mocked(redisService.getTimeToLive).mockResolvedValue(12);
                const interaction = mockCommand('111');

                await pingPongHandler.handleRundlauf(interaction);

                expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
                expect(interaction.reply.mock.calls[0][0].content).toContain('12s');
                expect(redisService.setSortedSet).not.toHaveBeenCalled();
            });

            it('trägt die Lobby in die Liste der offenen Runden ein', async () => {
                await pingPongHandler.handleRundlauf(mockCommand('111'));

                expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG:RUNDLAUF_OFFEN', 'g1:c1:m1', 1_000);
            });

            // Die Lobby steht dann schon im Kanal - eine Fehlermeldung hinterher wäre falsch.
            it('bleibt still, wenn das Eintragen in die Liste scheitert', async () => {
                vi.mocked(redisService.setSortedSet).mockRejectedValueOnce(new Error('Redis kaputt'));
                const interaction = mockCommand('111');

                await pingPongHandler.handleRundlauf(interaction);

                expect(interaction.reply).toHaveBeenCalledTimes(1);
            });
        });

        describe('handleRundlaeufe', () => {
            beforeEach(() => {
                vi.mocked(userService.getUser).mockImplementation(async (id: string) =>
                    ({displayName: `Name-${id}`}) as Awaited<ReturnType<typeof userService.getUser>>);
            });

            // Was Discord für eine Lobby liefert: offen = Buttons noch dran.
            const lobby = (id: string, teilnehmer: string[], offen = true) => ({
                id,
                content: lobbyInhalt(teilnehmer),
                components: offen ? [{}] : [],
                createdTimestamp: 1_700_000_000_000,
                url: `https://discord.com/channels/g1/c1/${id}`,
            });

            const mockListe = (nachrichten: Record<string, unknown>) => {
                const fetch = vi.fn(async (id: string) => {
                    const nachricht = nachrichten[id];
                    if (nachricht instanceof Error) throw nachricht;
                    return nachricht;
                });
                // deferred wie bei discord.js: der Fehlerpfad entscheidet daran zwischen reply und editReply.
                const interaction: any = {
                    guildId: 'g1',
                    user: {id: '999'},
                    deferred: false,
                    client: {channels: {fetch: vi.fn().mockResolvedValue({isTextBased: () => true, messages: {fetch}})}},
                    deferReply: vi.fn(async () => { interaction.deferred = true; }),
                    editReply: vi.fn().mockResolvedValue(undefined),
                };
                return interaction;
            };

            const offeneEintraege = (...werte: string[]) =>
                vi.mocked(redisService.getSortedSetAll).mockResolvedValue(
                    werte.map((value, i) => ({value, score: Date.now() - 1000 + i})) as any);

            const unbekannteNachricht = () => new DiscordAPIError(
                {code: RESTJSONErrorCodes.UnknownMessage, message: 'Unknown Message'},
                RESTJSONErrorCodes.UnknownMessage, 404, 'GET', '/channels/c1/messages/m9', {});

            it('listet offene Runden mit Eröffner, Besetzung und Link', async () => {
                offeneEintraege('g1:c1:m1');
                const interaction = mockListe({m1: lobby('m1', ['111', '222'])});

                await pingPongHandler.handleRundlaeufe(interaction);

                const antwort = interaction.editReply.mock.calls[0][0];
                expect(antwort.content).toContain(`Runde von Name-111 – 2/${MAX_RUNDLAUF} an der Platte`);
                expect(antwort.content).toContain('https://discord.com/channels/g1/c1/m1');
                expect(antwort.content).toContain('<t:1700000000:R>');
                expect(interaction.deferReply).toHaveBeenCalledWith({flags: MessageFlags.Ephemeral});
                expect(antwort.allowedMentions).toEqual({parse: []});
            });

            it('zeigt nur bei den eigenen Runden, dass man schon dabei ist', async () => {
                offeneEintraege('g1:c1:m1', 'g1:c1:m2', 'g1:c1:m3');
                const interaction = mockListe({
                    m1: lobby('m1', ['111', '999']),
                    m2: lobby('m2', ['111', '222']),
                    m3: lobby('m3', ['999']),
                });

                await pingPongHandler.handleRundlaeufe(interaction);

                const zeilen: string[] = interaction.editReply.mock.calls[0][0].content.split('\n');
                const zeile = (id: string) => zeilen.find(z => z.endsWith(`/${id}`));
                expect(zeile('m1')).toContain('du bist dabei');
                expect(zeile('m2')).not.toContain('du bist dabei');
                expect(zeile('m3')).toContain('du bist dabei');
            });

            it('bleibt auch mit langen Namen und echten Links unter dem Discord-Limit', async () => {
                vi.mocked(userService.getUser).mockResolvedValue(
                    {displayName: 'N'.repeat(32)} as Awaited<ReturnType<typeof userService.getUser>>);
                const ids = Array.from({length: 15}, (_, i) => String(1_000_000_000_000_000_000n + BigInt(i)));
                offeneEintraege(...ids.map(id => `g1:c1:${id}`));
                const interaction = mockListe(Object.fromEntries(ids.map(id => [id, {
                    ...lobby(id, ['999']),
                    url: `https://discord.com/channels/${ids[0]}/${ids[0]}/${id}`,
                }])));

                await pingPongHandler.handleRundlaeufe(interaction);

                const content = interaction.editReply.mock.calls[0][0].content;
                expect(content.length).toBeLessThanOrEqual(2000);
                expect(content).toContain(`/${ids[14]}`);
            });

            it('zeigt nur Runden dieses Servers', async () => {
                offeneEintraege('g2:c1:m1');
                const interaction = mockListe({m1: lobby('m1', ['111'])});

                await pingPongHandler.handleRundlaeufe(interaction);

                expect(interaction.editReply.mock.calls[0][0].content).toContain('kein Rundlauf offen');
                expect(interaction.client.channels.fetch).not.toHaveBeenCalled();
            });

            // Sorted Set kommt aufsteigend. Oldest first hieße: alte Karteileichen verdrängen neue Runden.
            it('zeigt am Limit die neuesten Runden, nicht die ältesten', async () => {
                const ids = Array.from({length: 16}, (_, i) => `m${i}`);
                offeneEintraege(...ids.map(id => `g1:c1:${id}`));
                const interaction = mockListe(Object.fromEntries(ids.map(id => [id, lobby(id, ['111'])])));

                await pingPongHandler.handleRundlaeufe(interaction);

                const content = interaction.editReply.mock.calls[0][0].content;
                expect(content.match(/https:/g)).toHaveLength(15);
                expect(content.indexOf('/m15')).toBeLessThan(content.indexOf('/m14'));
                expect(content).not.toMatch(/\/m0\b/);
            });

            it('wirft Runden nach einer Woche aus der Liste, ohne sie bei Discord zu holen', async () => {
                const achtTage = 8 * 24 * 60 * 60 * 1000;
                vi.mocked(redisService.getSortedSetAll).mockResolvedValue([
                    {value: 'g1:c1:m1', score: Date.now() - achtTage},
                    {value: 'g1:c1:m2', score: Date.now()},
                ] as any);
                const interaction = mockListe({m1: lobby('m1', ['111']), m2: lobby('m2', ['222'])});

                await pingPongHandler.handleRundlaeufe(interaction);

                expect(redisService.removeFromSortedSet).toHaveBeenCalledWith('PING_PONG:RUNDLAUF_OFFEN', 'g1:c1:m1');
                const content = interaction.editReply.mock.calls[0][0].content;
                expect(content).toContain('/m2');
                expect(content).not.toContain('/m1');
            });

            it('meldet einen Redis-Fehler über die aufgeschobene Antwort', async () => {
                vi.mocked(redisService.getSortedSetAll).mockRejectedValue(new Error('Redis kaputt'));
                const interaction = mockListe({});

                await pingPongHandler.handleRundlaeufe(interaction);

                expect(interaction.editReply).toHaveBeenCalledWith('Es gab einen Fehler beim Ausführen des Befehls.');
            });

            // Scheiterte das Austragen beim Start, erkennt man die fertige Runde an den fehlenden Buttons.
            it('räumt gespielte und gelöschte Runden aus der Liste', async () => {
                offeneEintraege('g1:c1:m1', 'g1:c1:m9', 'g1:c1:m2');
                const interaction = mockListe({
                    m1: lobby('m1', ['111'], false),
                    m9: unbekannteNachricht(),
                    m2: lobby('m2', ['333']),
                });

                await pingPongHandler.handleRundlaeufe(interaction);

                expect(redisService.removeFromSortedSet).toHaveBeenCalledWith('PING_PONG:RUNDLAUF_OFFEN', 'g1:c1:m1');
                expect(redisService.removeFromSortedSet).toHaveBeenCalledWith('PING_PONG:RUNDLAUF_OFFEN', 'g1:c1:m9');
                const content = interaction.editReply.mock.calls[0][0].content;
                expect(content).toContain('1. Runde von Name-333');
                expect(content).not.toContain('/m1');
            });

            // Ein Netzwerkfehler heißt nicht, dass die Runde weg ist - sie darf nicht aus der Liste fallen.
            it('behält Runden, die nur gerade nicht abrufbar sind', async () => {
                offeneEintraege('g1:c1:m1');
                const interaction = mockListe({m1: new Error('Zeitüberschreitung')});

                await pingPongHandler.handleRundlaeufe(interaction);

                expect(redisService.removeFromSortedSet).not.toHaveBeenCalled();
                expect(interaction.editReply.mock.calls[0][0].content).toContain('kein Rundlauf offen');
            });

            it('baut den Listeneintrag aus Gilde, Kanal und Nachricht', () => {
                expect(rundlaufListenEintrag('g1', 'c1', 'm1')).toBe('g1:c1:m1');
            });
        });

        describe('handleRundlaufButton', () => {
            it('ignoriert Buttons mit fremdem Prefix', async () => {
                const interaction = mockButton('pingpong-duell:annehmen:user-a:user-b', '222', '');

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply).not.toHaveBeenCalled();
            });

            it('stellt eine beitretende Person hinten an die Platte', async () => {
                const interaction = mockButton('pingpong-rundlauf:beitreten:111', '222', lobbyInhalt(['111']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(parseTeilnehmer(interaction.update.mock.calls[0][0].content)).toEqual(['111', '222']);
            });

            // Ohne Freigabe bleibt das mentions-Feld leer und die App zeigt "Unbekannter Benutzer".
            it('gibt bei der Bearbeitung alle Leute an der Platte als Erwähnung frei', async () => {
                const interaction = mockButton('pingpong-rundlauf:beitreten:111', '222', lobbyInhalt(['111']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update.mock.calls[0][0].allowedMentions).toEqual({users: ['111', '222']});
            });

            it('lässt niemanden doppelt an die Platte', async () => {
                const interaction = mockButton('pingpong-rundlauf:beitreten:111', '222',
                    lobbyInhalt(['111', '222']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            });

            it('weist ab, wenn die Platte voll ist', async () => {
                const voll = Array.from({length: MAX_RUNDLAUF}, (_, i) => `${100 + i}`);
                const interaction = mockButton('pingpong-rundlauf:beitreten:111', '999', lobbyInhalt(voll));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply.mock.calls[0][0].content).toContain(`${MAX_RUNDLAUF}`);
            });

            it('nimmt eine Person wieder aus der Liste', async () => {
                const interaction = mockButton('pingpong-rundlauf:verlassen:111', '222',
                    lobbyInhalt(['111', '222', '333']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(parseTeilnehmer(interaction.update.mock.calls[0][0].content)).toEqual(['111', '333']);
            });

            // Ginge der Eröffner, bliebe eine Runde stehen, die niemand mehr starten kann.
            it('verweist den Eröffner beim Verlassen auf Abbrechen', async () => {
                const interaction = mockButton('pingpong-rundlauf:verlassen:111', '111',
                    lobbyInhalt(['111', '222']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply.mock.calls[0][0].content).toContain('Abbrechen');
            });

            it('lässt nur den Eröffner absagen', async () => {
                const fremd = mockButton('pingpong-rundlauf:abbrechen:111', '222', lobbyInhalt(['111', '222']));
                await pingPongHandler.handleRundlaufButton(fremd);
                expect(fremd.update).not.toHaveBeenCalled();

                const eroeffner = mockButton('pingpong-rundlauf:abbrechen:111', '111', lobbyInhalt(['111']));
                await pingPongHandler.handleRundlaufButton(eroeffner);
                expect(eroeffner.update).toHaveBeenCalledWith(expect.objectContaining({components: []}));
                expect(redisService.removeFromSortedSet).toHaveBeenCalledWith('PING_PONG:RUNDLAUF_OFFEN', 'g1:c1:m1');
            });

            it('lässt nur den Eröffner starten', async () => {
                const interaction = mockButton('pingpong-rundlauf:starten:111', '222',
                    lobbyInhalt(['111', '222', '333']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            });

            it('startet nicht unter der Mindestbesetzung', async () => {
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply.mock.calls[0][0].content).toContain(`${MIN_RUNDLAUF}`);
            });

            // Gemeldet 2026-12-24: bei gleichzeitigen Klicks flog wieder raus, wer kurz vorher beigetreten
            // war. Alle Klicks tragen hier dieselbe alte Kopie der Lobby, wie Discord sie dann liefert.
            it('behält bei gleichzeitigen Beitritten alle', async () => {
                const klicks = ['222', '333', '444'].map(id =>
                    mockButton('pingpong-rundlauf:beitreten:111', id, lobbyInhalt(['111'])));

                await Promise.all(klicks.map(klick => pingPongHandler.handleRundlaufButton(klick)));

                expect(parseTeilnehmer(klicks[2].editReply.mock.calls[0][0].content)).toEqual(['111', '222', '333', '444']);
            });

            // Der Klick kann auch erst eintreffen, wenn der vorige schon fertig ist, und trotzdem alt sein.
            it('behält den vorigen Beitritt auch bei einem verspäteten Klick mit alter Kopie', async () => {
                const erster = mockButton('pingpong-rundlauf:beitreten:111', '222', lobbyInhalt(['111']));
                const zweiter = mockButton('pingpong-rundlauf:beitreten:111', '333', lobbyInhalt(['111']));

                await pingPongHandler.handleRundlaufButton(erster);
                await pingPongHandler.handleRundlaufButton(zweiter);

                expect(parseTeilnehmer(zweiter.update.mock.calls[0][0].content)).toEqual(['111', '222', '333']);
            });

            it('überschreibt mit einem Beitritt während des Starts nicht das laufende Spiel', async () => {
                scoresInRedis({});
                const start = mockButton('pingpong-rundlauf:starten:111', '111', lobbyInhalt(['111', '222', '333']));
                const beitritt = mockButton('pingpong-rundlauf:beitreten:111', '444', lobbyInhalt(['111', '222', '333']));

                await Promise.all([start, beitritt].map(klick => pingPongHandler.handleRundlaufButton(klick)));

                expect(start.editReply).toHaveBeenCalled();
                expect(beitritt.update).not.toHaveBeenCalled();
                expect(beitritt.followUp.mock.calls[0][0]).toMatchObject({
                    content: expect.stringContaining('Zu spät'), flags: MessageFlags.Ephemeral,
                });
            });

            // Discord wartet nur 3 s auf eine Antwort, die Zeit in der Schlange zählt mit.
            it('bestätigt einen wartenden Klick sofort, noch bevor er an der Reihe ist', async () => {
                const erster = mockButton('pingpong-rundlauf:beitreten:111', '222', lobbyInhalt(['111']));
                const doppelt = mockButton('pingpong-rundlauf:beitreten:111', '222', lobbyInhalt(['111']));
                let weiter!: () => void;
                erster.update.mockImplementation(() => new Promise<void>(resolve => { weiter = resolve; }));

                const laeufe = [erster, doppelt].map(klick => pingPongHandler.handleRundlaufButton(klick));
                await vi.waitFor(() => expect(erster.update).toHaveBeenCalled());

                expect(erster.deferUpdate).not.toHaveBeenCalled();
                expect(doppelt.deferUpdate).toHaveBeenCalledOnce();
                expect(doppelt.followUp).not.toHaveBeenCalled();
                weiter();
                await Promise.all(laeufe);
                expect(doppelt.followUp.mock.calls[0][0].content).toBe('Du stehst schon an der Platte.');
            });

            it.each([['10062', discordCode(10062)], ['40060', discordCode(40060)], ['503', http503()]])(
                'zählt den Beitritt auch, wenn die frühe Bestätigung mit %s scheitert', async (_name, fehler) => {
                    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
                    const [erster, zweiter] = ['222', '333'].map(id =>
                        mockButton('pingpong-rundlauf:beitreten:111', id, lobbyInhalt(['111'])));
                    zweiter.deferUpdate.mockRejectedValue(fehler);

                    await Promise.all([erster, zweiter].map(klick => pingPongHandler.handleRundlaufButton(klick)));

                    expect(zweiter.update).not.toHaveBeenCalled();
                    expect(parseTeilnehmer(zweiter.message.edit.mock.calls[0][0].content)).toEqual(['111', '222', '333']);
                    warnung.mockRestore();
                });

            // Beide Schreibwege melden einen Fehler, bei Discord steht die Änderung trotzdem.
            it('fragt nach einer gescheiterten Bearbeitung Discord nach dem Stand', async () => {
                const stumm = [vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')].map(s => s.mockImplementation(() => undefined));
                const klick = (id: string) => mockButton('pingpong-rundlauf:beitreten:111', id, lobbyInhalt(['111']));
                const [a, b, c, d] = ['222', '333', '444', '555'].map(klick);
                b.update.mockRejectedValue(http503());
                b.message.edit.mockRejectedValue(http503());
                c.message.fetch = vi.fn(async () => ({id: c.message.id, content: lobbyInhalt(['111', '222', '333']), components: [{}]}));
                d.message.fetch = vi.fn();

                for (const k of [a, b, c, d]) await pingPongHandler.handleRundlaufButton(k);

                expect(parseTeilnehmer(c.update.mock.calls[0][0].content)).toEqual(['111', '222', '333', '444']);
                expect(d.message.fetch).not.toHaveBeenCalled();
                expect(parseTeilnehmer(d.update.mock.calls[0][0].content)).toEqual(['111', '222', '333', '444', '555']);
                stumm.forEach(s => s.mockRestore());
            });

            it('trägt Platzierung und Punkte für alle Teilnehmer ein', async () => {
                scoresInRedis({
                    '111PING_PONG': '10',
                    '222PING_PONG': '10',
                    '333PING_PONG': '10',
                });
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222', '333']));

                await pingPongHandler.handleRundlaufButton(interaction);

                const ergebnis = interaction.editReply.mock.calls[0][0];
                expect(redisService.removeFromSortedSet).toHaveBeenCalledWith('PING_PONG:RUNDLAUF_OFFEN', 'g1:c1:m1');
                expect(ergebnis.components).toEqual([]);
                expect([...ergebnis.allowedMentions.users].sort()).toEqual(['111', '222', '333']);
                // Jeder Teilnehmer steht mit einem Platz in der Ergebnisliste.
                expect(ergebnis.content).toContain('1. <@');
                expect(ergebnis.content).toContain('3. <@');
                for (const id of ['111', '222', '333']) {
                    expect(ergebnis.content).toContain(`<@${id}>`);
                    expect(redisService.set).toHaveBeenCalledWith(`${id}PING_PONG`, expect.any(String));
                }
                // Drei Leute bekommen -2 / ±0 / +1 (siehe rundlaufPunkte), hier also auf je 10 Punkte.
                expect(ergebnis.content).toContain('11 Punkte');
                expect(ergebnis.content).toContain('10 Punkte');
                expect(ergebnis.content).toContain('8 Punkte');
            });

            // Wie bei den Duellen: niemand soll ins Minus gespielt werden können.
            it('klemmt den Abzug bei 0 Punkten ab', async () => {
                scoresInRedis({});
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222', '333']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.editReply.mock.calls[0][0].content).not.toContain('-1 Punkte');
                expect(interaction.editReply.mock.calls[0][0].content).toContain('0 Punkte');
            });

            // Das Finale ist das einzige echte Match - die Serie hängt daran, nicht am Rausfliegen.
            it('schreibt die Siegesserie nur aus dem Finale fort', async () => {
                scoresInRedis({});
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222', '333']));

                await pingPongHandler.handleRundlaufButton(interaction);

                // Genau ein Sieger zählt seine Siegesserie hoch, genau ein Finalverlierer seine
                // Pechsträhne - wer vorher rausfliegt, hat gegen niemanden verloren.
                const hochgezaehlt = vi.mocked(redisService.increment).mock.calls.map(([key]) => key);
                expect(hochgezaehlt.filter(key => key.startsWith('PING_PONG:SERIE:'))).toHaveLength(1);
                expect(hochgezaehlt.filter(key => key.startsWith('PING_PONG:PECHSTRAEHNE:'))).toHaveLength(1);
            });

            // Die Nachricht trägt Discords Zeitstempel der Lobby-Eröffnung, nicht den des Spiels.
            it('hängt den Zeitpunkt des Spiels als Discord-Timestamp an', async () => {
                vi.useFakeTimers({toFake: ['Date']});
                vi.setSystemTime(new Date('2026-10-23T18:30:00Z'));
                try {
                    scoresInRedis({});
                    const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                        lobbyInhalt(['111', '222', '333']));

                    await pingPongHandler.handleRundlaufButton(interaction);

                    const unix = Math.floor(new Date('2026-10-23T18:30:00Z').getTime() / 1000);
                    expect(interaction.editReply.mock.calls[0][0].content).toContain(`<t:${unix}:f>`);
                } finally {
                    vi.useRealTimers();
                }
            });

            it('trägt einen Doppelklick nur einmal aus', async () => {
                vi.mocked(redisService.setIfAbsent).mockResolvedValue(false);
                scoresInRedis({});
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222', '333']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(redisService.setIfAbsent).toHaveBeenCalledWith('PING_PONG:SPIEL_START:m1', '1', expect.any(Number));
                expect(redisService.set).not.toHaveBeenCalled();
                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply.mock.calls[0][0].content).toContain('läuft schon');
            });

            it('nimmt die Buttons weg, bevor Punkte gebucht werden', async () => {
                scoresInRedis({});
                const reihenfolge: string[] = [];
                vi.mocked(redisService.set).mockImplementation(async (_key: string, value: string) => {
                    reihenfolge.push('buchen');
                    return value as any;
                });
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222', '333']));
                interaction.update.mockImplementation(async () => {
                    reihenfolge.push('buttons-weg');
                });

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update.mock.calls[0][0].components).toEqual([]);
                expect(reihenfolge[0]).toBe('buttons-weg');
                expect(reihenfolge).toContain('buchen');
            });

            // Teilbuchung: ein zweiter Durchlauf würde die Punkte doppelt vergeben.
            it('lässt nach gescheitertem Buchen keinen zweiten Start zu', async () => {
                vi.mocked(redisService.get).mockRejectedValue(new Error('Redis kaputt'));
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222', '333']));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(interaction.update.mock.calls[0][0].components).toEqual([]);
                expect(redisService.delete).not.toHaveBeenCalled();
                expect(interaction.editReply.mock.calls[0][0].content).toContain('schiefgelaufen');
            });

            // 2026-12-05: Klicks um 20:46 scheiterten an 503, gespielt wurde erst um 00:03.
            it('spielt nach einem 503 trotzdem und schreibt das Ergebnis direkt in die Nachricht', async () => {
                const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
                vi.mocked(redisService.get).mockResolvedValue('5' as any);
                vi.mocked(redisService.set).mockImplementation(async (_key: string, value: string) => value as any);
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222', '333']));
                interaction.update.mockRejectedValue(http503());

                await pingPongHandler.handleRundlaufButton(interaction);

                const bearbeitungen = interaction.message.edit.mock.calls.map((aufruf: any[]) => aufruf[0]);
                expect(bearbeitungen[0]).toEqual(expect.objectContaining({content: 'Der Rundlauf läuft ...', components: []}));
                expect(bearbeitungen[1].content).toContain('Rundlauf');
                expect(interaction.editReply).not.toHaveBeenCalled();
                expect(redisService.set).toHaveBeenCalled();
                expect(redisService.delete).not.toHaveBeenCalledWith('PING_PONG:SPIEL_START:m1');
                warn.mockRestore();
            });

            it('gibt den Lock frei, wenn schon das Entfernen der Buttons scheitert', async () => {
                const interaction = mockButton('pingpong-rundlauf:starten:111', '111',
                    lobbyInhalt(['111', '222', '333']));
                interaction.update.mockRejectedValue(new Error('Unknown interaction'));

                await pingPongHandler.handleRundlaufButton(interaction);

                expect(redisService.delete).toHaveBeenCalledWith('PING_PONG:SPIEL_START:m1');
                expect(redisService.set).not.toHaveBeenCalled();
                expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            });
        });
    });
    describe('Doppel', () => {
        const user = (id: string, bot = false) => ({id, bot});

        const mockCommand = (userId: string, optionen: Record<string, {id: string, bot: boolean} | null> = {}) => ({
            user: {id: userId},
            options: {getUser: vi.fn((name: string) => optionen[name] ?? null)},
            reply: vi.fn().mockResolvedValue(undefined),
        } as any);

        const mockButton = (customId: string, userId: string, inhalt: string) => mitBestaetigung({
            customId,
            user: {id: userId},
            message: {id: 'msg-1', content: inhalt, edit: vi.fn().mockResolvedValue(undefined)},
            editReply: vi.fn().mockResolvedValue(undefined),
            replied: false,
        });

        const festerInhalt = (team1: string[], team2: string[], ausstehend: string[]) =>
            pingPongHandler.baueFestenDoppelText('111', {team1, team2, ausstehend});
        const offenerInhalt = (teilnehmer: string[]) =>
            pingPongHandler.baueOffenenDoppelText('111', teilnehmer);

        const scoresInRedis = (scores: Record<string, string>) => {
            vi.mocked(redisService.get).mockImplementation(async (key: string) => scores[key] ?? null as any);
            vi.mocked(redisService.set).mockImplementation(async (_key: string, value: string) => value as any);
        };

        describe('formatDoppelZeilen / parseDoppelLobby', () => {
            it('liest die Lobby zurück, die formatDoppelZeilen geschrieben hat', () => {
                const lobby = {team1: ['1', '2'], team2: ['3'], ausstehend: ['2', '3']};
                expect(parseDoppelLobby(formatDoppelZeilen(lobby))).toEqual(lobby);
            });

            // Der Eröffner und der Partner stehen auch im Text darüber - nur die Marker-Zeilen zählen.
            it('ignoriert Mentions außerhalb der Zustandszeilen', () => {
                expect(parseDoppelLobby(festerInhalt(['111', '222'], [], []))).toEqual({
                    team1: ['111', '222'], team2: [], ausstehend: [],
                });
            });

            it('zeigt die freien Gegner-Plätze an', () => {
                expect(formatDoppelZeilen({team1: ['1', '2'], team2: [], ausstehend: []})).toContain('noch 2 Plätze frei');
                expect(formatDoppelZeilen({team1: ['1', '2'], team2: ['3'], ausstehend: []})).toContain('noch 1 Platz frei');
            });
        });

        describe('loseTeams', () => {
            it('teilt vier Leute in zwei Zweierteams, jeden genau einmal', () => {
                const [team1, team2] = loseTeams(['a', 'b', 'c', 'd']);

                expect(team1).toHaveLength(2);
                expect(team2).toHaveLength(2);
                expect([...team1, ...team2].sort()).toEqual(['a', 'b', 'c', 'd']);
            });
        });

        describe('handleDoppel', () => {
            it('eröffnet ohne Partner eine offene Lobby mit dem Eröffner', async () => {
                const interaction = mockCommand('111');

                await pingPongHandler.handleDoppel(interaction);

                const antwort = interaction.reply.mock.calls[0][0];
                expect(parseTeilnehmer(antwort.content)).toEqual(['111']);
                expect(antwort.components[0].components[0].data.custom_id).toBe('pingpong-doppel:dabei:111:offen');
            });

            it('eröffnet mit Partner und Gegnern eine feste Lobby, in der alle noch zusagen müssen', async () => {
                const interaction = mockCommand('111', {partner: user('222'), gegner1: user('333'), gegner2: user('444')});

                await pingPongHandler.handleDoppel(interaction);

                const antwort = interaction.reply.mock.calls[0][0];
                expect(parseDoppelLobby(antwort.content)).toEqual({
                    team1: ['111', '222'], team2: ['333', '444'], ausstehend: ['222', '333', '444'],
                });
                expect(antwort.components[0].components[0].data.custom_id).toBe('pingpong-doppel:dabei:111:fest');
                expect(antwort.allowedMentions).toEqual({users: ['222', '333', '444']});
            });

            it('lehnt Gegner ohne Partner ab', async () => {
                const interaction = mockCommand('111', {gegner1: user('333')});

                await pingPongHandler.handleDoppel(interaction);

                expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
                expect(redisService.setWithExpiry).not.toHaveBeenCalled();
            });

            it.each([
                ['sich selbst', {partner: user('111')}],
                ['einen Bot', {partner: user('222', true)}],
                ['eine Person doppelt', {partner: user('222'), gegner1: user('222')}],
            ])('lehnt %s als Mitspieler ab, ohne den Cooldown zu verbrauchen', async (_fall, optionen) => {
                const interaction = mockCommand('111', optionen);

                await pingPongHandler.handleDoppel(interaction);

                expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
                expect(redisService.setWithExpiry).not.toHaveBeenCalled();
            });

            it('greift den Duell-Cooldown ab', async () => {
                vi.mocked(redisService.getTimeToLive).mockResolvedValue(12);
                const interaction = mockCommand('111');

                await pingPongHandler.handleDoppel(interaction);

                expect(interaction.reply.mock.calls[0][0].content).toContain('12s');
            });

            // 2026-12-05: Discord antwortete erst nach 15 s, discord.js schickte die Lobby ein zweites
            // Mal. Die erste war angekommen; jeder weitere Antwortversuch scheiterte mit 40060 und
            // landete als eigener Stacktrace im Log.
            it('versucht nach 40060 keine Ersatz-Antwort und wirft nicht weiter', async () => {
                const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
                const interaction = mockCommand('111');
                interaction.reply.mockRejectedValue(new DiscordAPIError(
                    {code: RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged, message: 'Interaction has already been acknowledged.'},
                    RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged, 400, 'POST', 'x', {body: {content: 'Lobbytext'}}));

                await expect(pingPongHandler.handleDoppel(interaction)).resolves.toBeUndefined();

                expect(interaction.reply).toHaveBeenCalledTimes(1);
                expect(consoleError).toHaveBeenCalledTimes(1);
                expect(consoleError.mock.calls[0][1]).toContain('Discord-Code 40060');
                consoleError.mockRestore();
            });
        });

        describe('handleDoppelButton', () => {
            it('ignoriert Buttons mit fremdem Prefix', async () => {
                const interaction = mockButton('pingpong-rundlauf:beitreten:111', '222', '');

                await pingPongHandler.handleDoppelButton(interaction);

                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply).not.toHaveBeenCalled();
            });

            it('lässt nur den Eröffner absagen', async () => {
                const fremd = mockButton('pingpong-doppel:abbrechen:111:offen', '222', offenerInhalt(['111', '222']));
                await pingPongHandler.handleDoppelButton(fremd);
                expect(fremd.update).not.toHaveBeenCalled();

                const eroeffner = mockButton('pingpong-doppel:abbrechen:111:offen', '111', offenerInhalt(['111']));
                await pingPongHandler.handleDoppelButton(eroeffner);
                expect(eroeffner.update).toHaveBeenCalledWith(expect.objectContaining({components: []}));
            });

            // Bis 2026-11 stand dort `return bearbeite(...)` ohne await: ein gescheitertes update (z.B.
            // 10062, Klick kam zu spät an) rutschte am catch vorbei ins Auffangnetz des Verteilers.
            it('fängt ein gescheitertes Absagen im eigenen catch ab', async () => {
                const error = vi.spyOn(console, 'error').mockImplementation(() => {});
                const interaction = mockButton('pingpong-doppel:abbrechen:111:offen', '111', offenerInhalt(['111']));
                interaction.update.mockRejectedValueOnce(new Error('Unknown interaction'));

                await expect(pingPongHandler.handleDoppelButton(interaction)).resolves.toBeUndefined();

                expect(error).toHaveBeenCalledWith('Fehler beim Austragen des Ping-Pong-Doppels:', expect.any(Error));
                expect(interaction.reply.mock.calls[0][0].content).toContain('Doppel konnte nicht ausgetragen werden');
                error.mockRestore();
            });

            // 2026-12-05, 20:37: Klick pünktlich, Discord nahm das update zu spät an. Bis 1.110.0 war die
            // Absage dann verloren; jetzt bearbeitet der Bot die Nachricht direkt.
            it('sagt nach 10062 trotzdem ab, über die Nachricht statt die Interaction', async () => {
                const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
                const error = vi.spyOn(console, 'error').mockImplementation(() => {});
                const interaction = mockButton('pingpong-doppel:abbrechen:111:offen', '111', offenerInhalt(['111']));
                interaction.update.mockRejectedValueOnce(discordCode(RESTJSONErrorCodes.UnknownInteraction));

                await pingPongHandler.handleDoppelButton(interaction);

                expect(interaction.message.edit.mock.calls[0][0].content).toMatch(/<@111>.*das Doppel/);
                expect(interaction.message.edit.mock.calls[0][0].components).toEqual([]);
                expect(interaction.reply).not.toHaveBeenCalled();
                expect(error).not.toHaveBeenCalled();
                warn.mockRestore();
                error.mockRestore();
            });

            it('verweist den Eröffner beim Verlassen auf Abbrechen', async () => {
                const interaction = mockButton('pingpong-doppel:raus:111:fest', '111',
                    festerInhalt(['111', '222'], [], ['222']));

                await pingPongHandler.handleDoppelButton(interaction);

                expect(interaction.update).not.toHaveBeenCalled();
                expect(interaction.reply.mock.calls[0][0].content).toContain('Abbrechen');
            });

            describe('offene Lobby', () => {
                it('stellt Beitretende an die Platte, solange noch keine vier da sind', async () => {
                    const interaction = mockButton('pingpong-doppel:dabei:111:offen', '222', offenerInhalt(['111']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(parseTeilnehmer(interaction.update.mock.calls[0][0].content)).toEqual(['111', '222']);
                    expect(interaction.update.mock.calls[0][0].allowedMentions).toEqual({users: ['111', '222']});
                });

                it('lässt niemanden doppelt beitreten', async () => {
                    const interaction = mockButton('pingpong-doppel:dabei:111:offen', '222', offenerInhalt(['111', '222']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(interaction.update).not.toHaveBeenCalled();
                });

                it('nimmt eine Person wieder raus', async () => {
                    const interaction = mockButton('pingpong-doppel:raus:111:offen', '222',
                        offenerInhalt(['111', '222', '333']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(parseTeilnehmer(interaction.update.mock.calls[0][0].content)).toEqual(['111', '333']);
                });

                it('lost beim vierten die Teams aus und spielt sofort', async () => {
                    scoresInRedis({});
                    const interaction = mockButton('pingpong-doppel:dabei:111:offen', '444',
                        offenerInhalt(['111', '222', '333']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    const ergebnis = interaction.editReply.mock.calls[0][0];
                    expect(ergebnis.components).toEqual([]);
                    expect(ergebnis.content).toContain('Das Los stellt die Teams');
                    for (const id of ['111', '222', '333', '444']) {
                        expect(redisService.set).toHaveBeenCalledWith(`${id}PING_PONG`, expect.any(String));
                    }
                });

                it('zählt gleichzeitige Beitritte zusammen und spielt mit allen vieren', async () => {
                    scoresInRedis({});
                    const klicks = ['222', '333', '444'].map(id =>
                        mockButton('pingpong-doppel:dabei:111:offen', id, offenerInhalt(['111'])));

                    await Promise.all(klicks.map(klick => pingPongHandler.handleDoppelButton(klick)));

                    const ergebnis = klicks[2].editReply.mock.calls.at(-1)[0].content;
                    for (const id of ['111', '222', '333', '444']) expect(ergebnis).toContain(`<@${id}>`);
                });

                // Klicken der vierte und ein fünfter gleichzeitig, darf nur EIN Match laufen.
                it('spielt nicht, wenn ein gleichzeitiger Klick schon gestartet hat', async () => {
                    vi.mocked(redisService.setIfAbsent).mockResolvedValue(false);
                    const interaction = mockButton('pingpong-doppel:dabei:111:offen', '444',
                        offenerInhalt(['111', '222', '333']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(redisService.setIfAbsent).toHaveBeenCalledWith('PING_PONG:SPIEL_START:msg-1', '1', expect.any(Number));
                    expect(interaction.update).not.toHaveBeenCalled();
                    expect(redisService.set).not.toHaveBeenCalled();
                    expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
                });
            });

            describe('feste Teams', () => {
                it('nimmt die Zusage des Partners an, ohne schon zu spielen', async () => {
                    const interaction = mockButton('pingpong-doppel:dabei:111:fest', '222',
                        festerInhalt(['111', '222'], [], ['222']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(parseDoppelLobby(interaction.update.mock.calls[0][0].content)).toEqual({
                        team1: ['111', '222'], team2: [], ausstehend: [],
                    });
                });

                it('behält gleichzeitige Zusagen', async () => {
                    const partner = mockButton('pingpong-doppel:dabei:111:fest', '222',
                        festerInhalt(['111', '222'], [], ['222']));
                    const gegner = mockButton('pingpong-doppel:dabei:111:fest', '333',
                        festerInhalt(['111', '222'], [], ['222']));

                    await Promise.all([partner, gegner].map(klick => pingPongHandler.handleDoppelButton(klick)));

                    expect(parseDoppelLobby(gegner.editReply.mock.calls[0][0].content)).toEqual({
                        team1: ['111', '222'], team2: ['333'], ausstehend: [],
                    });
                });

                it('setzt Freiwillige auf freie Gegner-Plätze', async () => {
                    const interaction = mockButton('pingpong-doppel:dabei:111:fest', '333',
                        festerInhalt(['111', '222'], [], ['222']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(parseDoppelLobby(interaction.update.mock.calls[0][0].content).team2).toEqual(['333']);
                });

                it('weist ab, wenn beide Gegner-Plätze vergeben sind', async () => {
                    const interaction = mockButton('pingpong-doppel:dabei:111:fest', '555',
                        festerInhalt(['111', '222'], ['333', '444'], ['333']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(interaction.update).not.toHaveBeenCalled();
                    expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
                });

                it('wartet, bis alle Eingeladenen zugesagt haben', async () => {
                    // Team 2 ist voll, aber der Partner hat noch nicht zugesagt.
                    const interaction = mockButton('pingpong-doppel:dabei:111:fest', '444',
                        festerInhalt(['111', '222'], ['333', '444'], ['222', '444']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(parseDoppelLobby(interaction.update.mock.calls[0][0].content).ausstehend).toEqual(['222']);
                    expect([...interaction.update.mock.calls[0][0].allowedMentions.users].sort())
                        .toEqual(['111', '222', '333', '444']);
                    expect(redisService.setIfAbsent).not.toHaveBeenCalled();
                });

                it('spielt, sobald die letzte Zusage da ist - ohne Auslosung', async () => {
                    scoresInRedis({});
                    const interaction = mockButton('pingpong-doppel:dabei:111:fest', '222',
                        festerInhalt(['111', '222'], ['333', '444'], ['222']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    const ergebnis = interaction.editReply.mock.calls[0][0];
                    expect(ergebnis.components).toEqual([]);
                    expect(ergebnis.content).not.toContain('Das Los');
                    // Die festen Teams bleiben zusammen, egal wer gewinnt.
                    expect(ergebnis.content).toMatch(/<@111> & <@222>|<@222> & <@111>/);
                    expect(ergebnis.content).toMatch(/<@333> & <@444>|<@444> & <@333>/);
                    expect([...ergebnis.allowedMentions.users].sort()).toEqual(['111', '222', '333', '444']);
                });

                it('lässt das Doppel ausfallen, wenn der Partner abspringt', async () => {
                    const interaction = mockButton('pingpong-doppel:raus:111:fest', '222',
                        festerInhalt(['111', '222'], ['333'], []));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(interaction.update).toHaveBeenCalledWith(expect.objectContaining({components: []}));
                });

                it('gibt den Platz eines abspringenden Gegners wieder frei', async () => {
                    const interaction = mockButton('pingpong-doppel:raus:111:fest', '333',
                        festerInhalt(['111', '222'], ['333', '444'], ['333']));

                    await pingPongHandler.handleDoppelButton(interaction);

                    expect(parseDoppelLobby(interaction.update.mock.calls[0][0].content)).toEqual({
                        team1: ['111', '222'], team2: ['444'], ausstehend: [],
                    });
                });
            });

            it('sollte Fehler abfangen', async () => {
                vi.mocked(redisService.get).mockRejectedValue(new Error('Redis kaputt'));
                const interaction = mockButton('pingpong-doppel:dabei:111:offen', '444',
                    offenerInhalt(['111', '222', '333']));

                await pingPongHandler.handleDoppelButton(interaction);

                expect(interaction.update.mock.calls[0][0].components).toEqual([]);
                expect(interaction.editReply.mock.calls[0][0].content).toContain('schiefgelaufen');
            });
        });

        describe('spieleUndWerteDoppelAus', () => {
            it('gibt jeder Person im Siegerteam +1 und nimmt jeder im Verliererteam 1', async () => {
                scoresInRedis({'1PING_PONG': '5', '2PING_PONG': '5', '3PING_PONG': '5', '4PING_PONG': '5'});

                const {content} = await pingPongHandler.spieleUndWerteDoppelAus(['1', '2'], ['3', '4'], false);

                const neu = Object.fromEntries(vi.mocked(redisService.set).mock.calls
                    .filter(([key]) => key.endsWith('PING_PONG'))
                    .map(([key, wert]) => [key, wert]));
                const team1Gewinnt = content.startsWith('**<@1> & <@2> gewinnen');
                expect(neu).toEqual(team1Gewinnt
                    ? {'1PING_PONG': '6', '2PING_PONG': '6', '3PING_PONG': '4', '4PING_PONG': '4'}
                    : {'1PING_PONG': '4', '2PING_PONG': '4', '3PING_PONG': '6', '4PING_PONG': '6'});
            });

            it('klemmt den Abzug bei 0 Punkten ab', async () => {
                scoresInRedis({});

                const {content} = await pingPongHandler.spieleUndWerteDoppelAus(['1', '2'], ['3', '4'], false);

                expect(content).not.toContain('**-1**');
            });

            // User-Entscheidung: die Serie zählt im Doppel wie im Duell, pro Kopf.
            it('schreibt die Siegesserie aller vier fort', async () => {
                scoresInRedis({});

                await pingPongHandler.spieleUndWerteDoppelAus(['1', '2'], ['3', '4'], false);

                const hochgezaehlt = vi.mocked(redisService.increment).mock.calls.map(([key]) => key).sort();
                // Beide Sieger zählen ihre Serie hoch, beide Verlierer ihre Pechsträhne.
                expect([
                    ['PING_PONG:PECHSTRAEHNE:3', 'PING_PONG:PECHSTRAEHNE:4', 'PING_PONG:SERIE:1', 'PING_PONG:SERIE:2'],
                    ['PING_PONG:PECHSTRAEHNE:1', 'PING_PONG:PECHSTRAEHNE:2', 'PING_PONG:SERIE:3', 'PING_PONG:SERIE:4'],
                ]).toContainEqual(hochgezaehlt);
            });
        });
    });

    // Dieselbe Person steckt in zwei Spielen, die im selben Moment gebucht werden.
    describe('Gleichzeitige Buchungen', () => {
        it('verliert keine Punkte bei zwei Spielen und einer Gutschrift zugleich', async () => {
            const speicher = new Map([['1PING_PONG', '50'], ['2PING_PONG', '50'], ['3PING_PONG', '50']]);
            vi.mocked(redisService.setIfAbsent).mockResolvedValue(true);
            vi.mocked(redisService.get).mockImplementation(async (key: string) => speicher.get(key) ?? null);
            vi.mocked(redisService.set).mockImplementation(async (key: string, wert: string) => {
                speicher.set(key, wert);
                return wert;
            });
            const klick = (id: string) => ({
                customId: 'pingpong-duell:annehmen:1:2', user: {id: '2'}, message: {id, content: '', edit: vi.fn()},
                update: vi.fn(), editReply: vi.fn(async () => undefined), reply: vi.fn(), replied: false,
            } as any);
            const spiel = (gegner: string) => async () => {
                await pingPongHandler.trageErgebnisEin('1', gegner, {spiel: {
                    art: 'duell', sieger: ['1'], verlierer: [gegner], satz: {sieger: 3, verlierer: 1},
                }});
                return {content: '', components: [] as [], spiel: {
                    art: 'duell' as const, sieger: ['1'], verlierer: [gegner], satz: {sieger: 3, verlierer: 1},
                }};
            };
            const texte = {belegt: '', laeuft: ''};

            await Promise.all([
                pingPongHandler.spieleEinmal(klick('a'), texte, spiel('2')),
                pingPongHandler.spieleEinmal(klick('b'), texte, spiel('3')),
                pingPongHandler.schreibeGut('1', 20),
            ]);

            expect(speicher.get('1PING_PONG')).toBe('72');
        });
    });

    describe('Adventskalender-Anbindung', () => {
        it('schreibt Punkte ohne Spiel an beiden Speicherorten gut', async () => {
            vi.mocked(redisService.get).mockImplementation(async (key: string) => key === '7PING_PONG' ? '12' : null as any);

            expect(await pingPongHandler.schreibeGut('7', 5)).toBe(17);
            expect(redisService.set).toHaveBeenCalledWith('7PING_PONG', '17');
            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG', '7', 17);
        });

        const scoresInRedis = (scores: Record<string, string>) => {
            vi.mocked(redisService.get).mockImplementation(async (key: string) => scores[key] ?? null as any);
        };

        it('lässt die Regel des Tages die Duell-Punkte verändern und nennt sie im Ergebnis', async () => {
            scoresInRedis({'1PING_PONG': '5', '2PING_PONG': '5'});
            advent.doppelt = true;
            advent.zeilen = ['Adventsregel heute: **Doppelt oder nichts**.'];

            const {content} = await pingPongHandler.werteDuellAus('1', '2', false);

            expect(content).toContain('Adventsregel heute: **Doppelt oder nichts**.');
            // Sieger 5 + 2, Verlierer 5 - 2, egal wer gewinnt.
            expect(content).toMatch(/\*\*7\*\* Punkte/);
            expect(content).toMatch(/\*\*3\*\* Punkte/);
        });

        it('hängt die Sterne-Zeile an und übergibt das Duell vollständig', async () => {
            scoresInRedis({'1PING_PONG': '2', '2PING_PONG': '4'});
            advent.zeilen = ['Türchen 3 geschafft: <@1> bekommt einen Stern, jetzt 1 Stern.'];

            const {content} = await pingPongHandler.werteDuellAus('1', '2', true);

            expect(content).toContain('Türchen 3 geschafft');
            const spiel = advent.spiele[0];
            expect(spiel.art).toBe('ansage');
            expect(spiel.satz.sieger).toBe(3);
            expect(spiel.satz.verlierer).toBeLessThan(3);
            expect(spiel.teilnehmer.sort()).toEqual(['1', '2']);
            expect(spiel.punkteVorher).toEqual(new Map([[spiel.sieger[0], spiel.sieger[0] === '1' ? 2 : 4],
                [spiel.verlierer[0], spiel.verlierer[0] === '1' ? 2 : 4]]));
        });

        it('übergibt beim Taktikduell die Art taktik, ohne Satz, wenn die Aktionen entschieden haben', async () => {
            await pingPongHandler.werteTaktikAus('1', '2', TAKTIK_AKTIONEN[0], TAKTIK_AKTIONEN[1]);

            expect(advent.spiele[0].art).toBe('taktik');
            expect(advent.spiele[0].satz).toBeNull();
        });

        it('übergibt beim Taktik-Patt den Satz des Ballwechsels', async () => {
            await pingPongHandler.werteTaktikAus('1', '2', TAKTIK_AKTIONEN[0], TAKTIK_AKTIONEN[0]);

            expect(advent.spiele[0].satz.sieger).toBe(3);
        });

        it('sagt beim Doppel, ob die Teams gelost waren', async () => {
            await pingPongHandler.spieleUndWerteDoppelAus(['1', '2'], ['3', '4'], true);

            expect(advent.spiele[0].gelost).toBe(true);
        });

        it('übergibt beim Rundlauf alle Teilnehmer und die beiden Finalisten', async () => {
            await pingPongHandler.spieleUndWerteRundlaufAus(['1', '2', '3']);

            const spiel = advent.spiele[0];
            expect(spiel.art).toBe('rundlauf');
            expect(spiel.teilnehmer.sort()).toEqual(['1', '2', '3']);
            expect(spiel.sieger).toHaveLength(1);
            expect(spiel.verlierer).toHaveLength(1);
            expect(spiel.sieger[0]).not.toBe(spiel.verlierer[0]);
        });

        it('verdoppelt mit der Regel auch die Rundlauf-Punkte', async () => {
            scoresInRedis({'1PING_PONG': '9', '2PING_PONG': '9', '3PING_PONG': '9'});
            advent.doppelt = true;
            advent.zeilen = ['Adventsregel heute: **Doppelt oder nichts**.'];

            const {content} = await pingPongHandler.spieleUndWerteRundlaufAus(['1', '2', '3']);

            // Zu dritt sonst -2 / ±0 / +1, verdoppelt -4 / ±0 / +2.
            expect(content).toContain('**+2** → 11 Punkte');
            expect(content).toContain('**-4** → 5 Punkte');
            expect(content).toContain('Adventsregel heute');
        });

        // Die Zeile zeigt, was gebucht wurde: bei 1 Punkt kostet der letzte Platz (verdoppelt -4) nur 1.
        // Vorher stand dort "-4 → 0" neben einer Regelzeile mit anderer Zahl.
        it('zeigt im Rundlauf die gebuchte Änderung, nicht die gerechnete', async () => {
            scoresInRedis({'1PING_PONG': '1', '2PING_PONG': '1', '3PING_PONG': '1'});
            advent.doppelt = true;

            const {content} = await pingPongHandler.spieleUndWerteRundlaufAus(['1', '2', '3']);

            expect(content).toContain('**-1** → 0 Punkte');
            expect(content).not.toContain('**-4**');
        });

        it('übergibt beim Doppel beide Teams und verdoppelt mit der Regel die Punkte', async () => {
            scoresInRedis({'1PING_PONG': '5', '2PING_PONG': '5', '3PING_PONG': '5', '4PING_PONG': '5'});
            advent.doppelt = true;
            advent.zeilen = ['Adventsregel heute: **Doppelt oder nichts**.'];

            const {content} = await pingPongHandler.spieleUndWerteDoppelAus(['1', '2'], ['3', '4'], false);

            const spiel = advent.spiele[0];
            expect(spiel.art).toBe('doppel');
            expect(spiel.teilnehmer.sort()).toEqual(['1', '2', '3', '4']);
            expect(content.match(/\*\*7\*\*/g)).toHaveLength(2);
            expect(content.match(/\*\*3\*\*/g)).toHaveLength(2);
        });

        it('lässt das Ergebnis ohne Advent unverändert', async () => {
            const {content} = await pingPongHandler.werteDuellAus('1', '2', false);

            expect(content).not.toContain('Adventsregel');
            expect(content).not.toContain('Türchen');
        });
    });

    describe('meldeBefehlsFehler', () => {
        const befehl = (status: {replied?: boolean, deferred?: boolean} = {}) => ({
            replied: false, deferred: false, ...status,
            reply: vi.fn().mockResolvedValue(undefined),
            editReply: vi.fn().mockResolvedValue(undefined),
        }) as any;
        const stumm = () => [
            vi.spyOn(console, 'error').mockImplementation(() => {}),
            vi.spyOn(console, 'warn').mockImplementation(() => {}),
        ] as const;

        it('loggt einen Programmfehler mit Stacktrace und antwortet ephemer', async () => {
            const [error] = stumm();
            const interaction = befehl();
            const fehler = new Error('Redis kaputt');

            await meldeBefehlsFehler(interaction, 'Fehler beim Test:', fehler, 'Ging nicht.');

            expect(error).toHaveBeenCalledWith('Fehler beim Test:', fehler);
            expect(interaction.reply).toHaveBeenCalledWith({content: 'Ging nicht.', flags: MessageFlags.Ephemeral});
            vi.restoreAllMocks();
        });

        it('ersetzt eine aufgeschobene Antwort', async () => {
            stumm();
            const interaction = befehl({deferred: true});

            await meldeBefehlsFehler(interaction, 'Fehler beim Test:', new Error('x'), 'Ging nicht.');

            expect(interaction.editReply).toHaveBeenCalledWith('Ging nicht.');
            expect(interaction.reply).not.toHaveBeenCalled();
            vi.restoreAllMocks();
        });

        it('antwortet nicht ein zweites Mal', async () => {
            stumm();
            const interaction = befehl({replied: true});

            await meldeBefehlsFehler(interaction, 'Fehler beim Test:', new Error('x'), 'Ging nicht.');

            expect(interaction.reply).not.toHaveBeenCalled();
            vi.restoreAllMocks();
        });

        // Sonst ginge die Ablehnung an den Verteiler und dessen Auffangnetz versuchte es ein drittes Mal.
        it('schluckt eine scheiternde Ersatz-Antwort mit einer Warnung', async () => {
            const [, warn] = stumm();
            const interaction = befehl();
            interaction.reply.mockRejectedValue(new Error('Service Unavailable'));

            await expect(meldeBefehlsFehler(interaction, 'Fehler beim Test:', new Error('x'), 'Ging nicht.'))
                .resolves.toBeUndefined();

            expect(warn.mock.calls[0][0]).toContain('Service Unavailable');
            vi.restoreAllMocks();
        });
    });

    describe('Ausweg bei Discord-Aussetzern (bearbeite)', () => {
        const klick = () => ({
            customId: 'pingpong-rundlauf:beitreten:111',
            update: vi.fn().mockResolvedValue(undefined),
            editReply: vi.fn().mockResolvedValue(undefined),
            message: {edit: vi.fn().mockResolvedValue(undefined)},
        }) as any;
        const inhalt = {content: '<@111> und <@222> an der Platte', components: []};
        let warn: ReturnType<typeof vi.spyOn>;
        beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });

        it('antwortet normal über die Interaction', async () => {
            const interaction = klick();

            expect(await bearbeite(interaction, inhalt)).toBe('interaction');
            expect(interaction.message.edit).not.toHaveBeenCalled();
            warn.mockRestore();
        });

        it.each([
            ['10062', () => discordCode(RESTJSONErrorCodes.UnknownInteraction)],
            ['503', http503],
            ['Zeitüberschreitung', () => Object.assign(new Error('This operation was aborted'), {name: 'AbortError'})],
        ])('bearbeitet nach %s die Nachricht direkt, mit denselben Freigaben', async (_fall, fehler) => {
            const interaction = klick();
            interaction.update.mockRejectedValue(fehler());

            expect(await bearbeite(interaction, inhalt)).toBe('nachricht');
            expect(interaction.message.edit).toHaveBeenCalledWith({...inhalt, allowedMentions: {users: ['111', '222']}});
            expect(warn.mock.calls[0][0]).toContain('pingpong-rundlauf:beitreten');
            warn.mockRestore();
        });

        // Die erste Antwort war angekommen; ein zweites Bearbeiten wäre unnötig, aber editReply ginge
        // nicht mehr (discord.js hält die Interaction für unbeantwortet).
        it('nimmt 40060 als angekommen und lenkt weitere Änderungen auf die Nachricht', async () => {
            const interaction = klick();
            interaction.update.mockRejectedValue(discordCode(RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged));

            expect(await bearbeite(interaction, inhalt)).toBe('nachricht');
            expect(interaction.message.edit).not.toHaveBeenCalled();
            warn.mockRestore();
        });

        it('reicht andere Fehler weiter, ohne auszuweichen', async () => {
            const interaction = klick();
            interaction.update.mockRejectedValue(discordCode(RESTJSONErrorCodes.MissingPermissions));

            await expect(bearbeite(interaction, inhalt)).rejects.toBeInstanceOf(DiscordAPIError);
            expect(interaction.message.edit).not.toHaveBeenCalled();
            warn.mockRestore();
        });

        it('schreibt nach dem Ausweg auch Folgeänderungen direkt in die Nachricht', async () => {
            const interaction = klick();

            await bearbeiteErneut(interaction, 'nachricht', 'Ergebnis');

            expect(interaction.editReply).not.toHaveBeenCalled();
            expect(interaction.message.edit).toHaveBeenCalledWith({content: 'Ergebnis', components: [], allowedMentions: {users: []}});
            warn.mockRestore();
        });

        it('weicht aus, wenn editReply an einem Aussetzer scheitert', async () => {
            const interaction = klick();
            interaction.editReply.mockRejectedValue(http503());

            await bearbeiteErneut(interaction, 'interaction', inhalt);

            expect(interaction.message.edit).toHaveBeenCalledWith({...inhalt, allowedMentions: {users: ['111', '222']}});
            warn.mockRestore();
        });
    });

    describe('Erfolge im Ergebnis', () => {
        // Erfolge sind bereits freigeschaltet (das Set) bzw. die Taktik-Siege der Person.
        const setsInRedis = (sets: Record<string, string[]>) => {
            vi.mocked(redisService.getSetMembers).mockImplementation(async (key: string) => sets[key] ?? []);
        };

        it('schaltet nach einem 3:0-Duell Aufschlag und Zu null für den Sieger frei', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.1); // Herausforderer gewinnt jeden Ballwechsel

            const {content} = await pingPongHandler.werteDuellAus('111', '222', false);

            expect(content).toMatch(/<@111>[^\n]*\n- \*\*Aufschlag\*\* – Ein Duell gewonnen\.\n- \*\*Zu null\*\* – Ein Match 3:0 gewonnen\./);
            expect(redisService.addToSet).toHaveBeenCalledWith('PING_PONG:ERFOLGE:111', 'duell-sieg');
            // Der Verlierer bekommt nur die Opfergabe aus dem Spielprotokoll: das Spiel zählt dort
            // schon mit, bevor es eingetragen ist.
            const fuer222 = vi.mocked(redisService.addToSet).mock.calls.filter(([key]) => key === 'PING_PONG:ERFOLGE:222');
            expect(fuer222).toEqual([['PING_PONG:ERFOLGE:222', 'netz-opfer']]);
            expect(pingPongSpieleService.getAlleSpiele).toHaveBeenCalledTimes(1);
            vi.mocked(Math.random).mockRestore();
        });

        it('verkündet nichts, was schon freigeschaltet ist', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.1);
            setsInRedis({'PING_PONG:ERFOLGE:111': ['duell-sieg', 'zu-null']});

            const {content} = await pingPongHandler.werteDuellAus('111', '222', false);

            expect(content).not.toContain('**Aufschlag**');
            expect(content).not.toContain('**Zu null**');
            vi.mocked(Math.random).mockRestore();
        });

        it('liefert das Ergebnis auch, wenn die Erfolgsprüfung scheitert', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.1);
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            vi.mocked(redisService.getSetMembers).mockRejectedValue(new Error('Redis weg'));

            const {content} = await pingPongHandler.werteDuellAus('111', '222', false);

            expect(content).toContain('**<@111> gewinnt 3:0 gegen <@222>.**');
            expect(content).not.toContain('**Aufschlag**');
            expect(error).toHaveBeenCalledWith(expect.stringContaining('Erfolge für 111'), expect.any(Error));
            error.mockRestore();
            vi.mocked(Math.random).mockRestore();
        });

        it('merkt sich die Aktion eines Taktik-Siegs und schaltet mit der dritten den Taktikfuchs frei', async () => {
            setsInRedis({'PING_PONG:TAKTIKSIEGE:111': ['schmetterball', 'konter', 'lupfer']});

            // Lupfer schlägt Konter
            const {content} = await pingPongHandler.werteTaktikAus('111', '222', 'lupfer', 'konter');

            expect(redisService.addToSet).toHaveBeenCalledWith('PING_PONG:TAKTIKSIEGE:111', 'lupfer');
            expect(content).toContain('**Durchschaut**');
            expect(content).toContain('**Taktikfuchs**');
        });

        it('zählt im Rundlauf Sieg und Größe der Runde', async () => {
            const {content} = await pingPongHandler.spieleUndWerteRundlaufAus(['1', '2', '3', '4', '5', '6']);

            expect(content).toContain('**Letzte Person an der Platte**');
            expect(content).toContain('**Volles Haus**');
        });

        it('schaltet im Doppel für beide Sieger frei', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.1); // Team 1 gewinnt

            const {content} = await pingPongHandler.spieleUndWerteDoppelAus(['1', '2'], ['3', '4'], false);

            expect(content).toMatch(/<@1>[^\n]*(?:\n- [^\n]*)*\*\*Teamgeist\*\* – /);
            expect(content).toMatch(/<@2>[^\n]*(?:\n- [^\n]*)*\*\*Teamgeist\*\* – /);
            vi.mocked(Math.random).mockRestore();
        });
    });

    describe('handleErfolge', () => {
        const mockInteraction = (person: {id: string, bot: boolean} | null) => ({
            user: {id: 'user-a', bot: false},
            guild: null,
            options: {getUser: vi.fn().mockReturnValue(person)},
            reply: vi.fn().mockResolvedValue(undefined),
            followUp: vi.fn().mockResolvedValue(undefined),
            replied: false,
            deferred: false,
        } as any);

        // Seit 1.122.0 ephemer und auf mehrere Nachrichten verteilt (56 Erfolge passen nicht in eine).
        it('antwortet nur der fragenden Person, auch in den Folge-Nachrichten', async () => {
            vi.mocked(redisService.getSetMembers).mockResolvedValue([]);
            const interaction = mockInteraction(null);

            await pingPongHandler.handleErfolge(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            expect(interaction.followUp).toHaveBeenCalled();
            for (const [nachricht] of [...interaction.reply.mock.calls, ...interaction.followUp.mock.calls]) {
                expect(nachricht).toMatchObject({flags: MessageFlags.Ephemeral, allowedMentions: {parse: []}});
                expect(nachricht.content.length).toBeLessThanOrEqual(2000);
            }
        });

        it('zeigt die eigenen Erfolge ohne Ping', async () => {
            vi.mocked(userService.getUser).mockResolvedValue({displayName: 'Asca'} as any);
            vi.mocked(redisService.getSetMembers).mockResolvedValue(['serie-3']);
            const interaction = mockInteraction(null);

            await pingPongHandler.handleErfolge(interaction);

            expect(redisService.getSetMembers).toHaveBeenCalledWith('PING_PONG:ERFOLGE:user-a');
            const antwort = interaction.reply.mock.calls[0][0];
            expect(antwort.content).toContain('**Erfolge von Asca** (1 von');
            expect(antwort.content).toContain('**Hattrick**');
            expect(antwort.allowedMentions).toEqual({parse: []});
        });

        it('zeigt mit `person` die Erfolge von jemand anderem', async () => {
            const interaction = mockInteraction({id: 'user-b', bot: false});

            await pingPongHandler.handleErfolge(interaction);

            expect(redisService.getSetMembers).toHaveBeenCalledWith('PING_PONG:ERFOLGE:user-b');
        });

        it('lehnt Bots ephemer ab', async () => {
            const interaction = mockInteraction({id: 'bot-1', bot: true});

            await pingPongHandler.handleErfolge(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            expect(redisService.getSetMembers).not.toHaveBeenCalled();
        });
    });
});

describe('Spielprotokoll', () => {
    beforeEach(() => {
        vi.mocked(redisService.get).mockResolvedValue(null);
        vi.mocked(redisService.increment).mockResolvedValue(1);
        vi.mocked(redisService.setIfAbsent).mockResolvedValue(true);
        vi.mocked(redisService.addToSet).mockResolvedValue(true);
        vi.mocked(redisService.getSetMembers).mockResolvedValue([]);
        advent.zeilen = [];
    });

    // Der Import alter Spiele liest genau diese Texte zurück. Mehrere Durchgänge, weil Sieger, Satz und
    // Wortlaut ausgelost werden.
    it.each([
        ['Duell', null, () => pingPongHandler.werteDuellAus('1', '2', false)],
        ['Ansage', '1', () => pingPongHandler.werteDuellAus('1', '2', true)],
        ['Taktik nach Aktion', null, () => pingPongHandler.werteTaktikAus('1', '2', 'lupfer', 'konter')],
        ['Taktik-Patt', null, () => pingPongHandler.werteTaktikAus('1', '2', 'lupfer', 'lupfer')],
        ['Rundlauf', null, () => pingPongHandler.spieleUndWerteRundlaufAus(['1', '2', '3', '4', '5'])],
        ['Doppel fest', null, () => pingPongHandler.spieleUndWerteDoppelAus(['1', '2'], ['3', '4'], false)],
        ['Doppel gelost', null, () => pingPongHandler.spieleUndWerteDoppelAus(['1', '2'], ['3', '4'], true)],
    ] as const)('%s: der Ergebnistext ergibt denselben Datensatz', async (_name, ansager, spiele) => {
        for (let i = 0; i < 20; i++) {
            const {content, spiel} = await spiele();
            expect(liesSpielAusNachricht(content, ansager)).toEqual(spiel);
        }
    });

    it('liest aus Nachrichten ohne Ergebnis nichts', () => {
        expect(liesSpielAusNachricht('<@1> fordert <@2> heraus.', null)).toBeNull();
        expect(liesSpielAusNachricht('Das Duell läuft ...', '1')).toBeNull();
    });

    const duellKlick = () => ({
        customId: 'pingpong-duell:annehmen:1:2', user: {id: '2'}, replied: false,
        message: {id: 'spiel-7', edit: vi.fn()}, update: vi.fn(), editReply: vi.fn(), reply: vi.fn(),
    }) as any;

    it('vermerkt ein Spiel unter der Nachrichten-ID und schickt den Datensatz nicht an Discord', async () => {
        const interaction = duellKlick();
        await pingPongHandler.handleDuellButton(interaction);

        expect(pingPongSpieleService.merke).toHaveBeenCalledWith('spiel-7',
            expect.objectContaining({art: 'duell', zeit: expect.any(Number)}));
        expect(interaction.editReply.mock.calls[0][0]).not.toHaveProperty('spiel');
    });

    it('zeigt das Ergebnis auch, wenn das Protokoll scheitert', async () => {
        const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        vi.mocked(pingPongSpieleService.merke).mockRejectedValueOnce(new Error('Redis weg'));
        const interaction = duellKlick();
        await pingPongHandler.handleDuellButton(interaction);

        expect(interaction.editReply.mock.calls[0][0].content).toContain('gewinnt');
        expect(warnung).toHaveBeenCalled();
        warnung.mockRestore();
    });
});
