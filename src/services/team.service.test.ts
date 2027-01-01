import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('./redis.service.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
        incrementSortedSet: vi.fn(),
        getSortedSetAll: vi.fn(),
        setHashFieldIfAbsent: vi.fn(),
        getHashAll: vi.fn(),
        getHashField: vi.fn(),
        setHashField: vi.fn(),
        addToSet: vi.fn(),
        getSetMembers: vi.fn(),
    },
}));

// Ein Server mit Mitgliedern (je eine Rollenliste) und Server-Emojis.
const server = vi.hoisted(() => ({
    mitglieder: new Map<string, string[]>(),
    emojis: new Map<string, string>(),
}));
vi.mock('../client.js', () => ({
    default: {
        guilds: {
            cache: {
                get: () => ({
                    members: {
                        cache: {
                            get: (id: string) => server.mitglieder.has(id)
                                ? {roles: {cache: {has: (rolle: string) => server.mitglieder.get(id)!.includes(rolle)}}}
                                : undefined,
                        },
                    },
                    emojis: {
                        cache: {
                            get: (id: string) => server.emojis.has(id) ? {toString: () => server.emojis.get(id)} : undefined,
                        },
                    },
                }),
            },
        },
    },
}));
vi.mock('../../config.json', () => ({default: {GUILD_ID: 'guild-1'}}));

import redisService from './redis.service.js';
import client from '../client.js';
import teamService, {emojiMarkup, istButtonEmoji, istTeamId, TEAM_START, TEAMS, teamwertungLaeuft} from './team.service.js';

// Rollen-IDs so, wie sie auf /config gesetzt wären.
const ROLLEN: Record<string, string> = {
    'TEAM:ROLLE:feuer': 'r-feuer',
    'TEAM:ROLLE:wasser': 'r-wasser',
    'TEAM:ROLLE:luft': 'r-luft',
    'TEAM:ROLLE:erde': 'r-erde',
};

describe('istButtonEmoji', () => {
    it('nimmt genau ein Emoji, eine Flagge, eine Tastenkappe oder eine Server-Emoji-ID', () => {
        for (const wert of ['🔥', '💨', '❤️', '👍🏽', '👨‍👩‍👧', '🇩🇪', '1️⃣', '1336646220168433674']) {
            expect(istButtonEmoji(wert), wert).toBe(true);
        }
    });

    // Das ließ deuteEmojiEingabe durch, Discord verwirft es auf einem Button.
    it('lehnt mehrere Emojis, Zeichen davor und einzelne Regionalbuchstaben ab', () => {
        for (const wert of ['🔥🔥', '#🔥', '🇩', '#', '1', 'ab']) {
            expect(istButtonEmoji(wert), wert).toBe(false);
        }
    });
});

describe('team.service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        server.mitglieder.clear();
        server.emojis.clear();
        vi.mocked(redisService.get).mockImplementation(async (key: string) => ROLLEN[key] ?? null);
    });

    it('kennt genau die vier Elemente', () => {
        expect(TEAMS.map(team => team.name)).toEqual(['Feuer', 'Wasser', 'Luft', 'Erde']);
        expect(istTeamId('feuer')).toBe(true);
        expect(istTeamId('holz')).toBe(false);
    });

    it('zählt erst ab dem Startmonat', () => {
        expect(TEAM_START).toBe('2027-01');
        expect(teamwertungLaeuft('2026-12')).toBe(false);
        expect(teamwertungLaeuft('2027-01')).toBe(true);
        expect(teamwertungLaeuft('2028-03')).toBe(true);
    });

    describe('emojiMarkup', () => {
        const guild = () => client.guilds.cache.get('guild-1') as any;

        it('nimmt die Vorgabe, solange keins gesetzt ist', () => {
            expect(emojiMarkup(null, '🔥', guild())).toBe('🔥');
        });

        it('gibt ein Unicode-Emoji unverändert aus', () => {
            expect(emojiMarkup('🐉', '🔥', guild())).toBe('🐉');
        });

        it('macht aus einer Server-Emoji-ID das Markup', () => {
            server.emojis.set('123456789012345678', '<:flamme:123456789012345678>');

            expect(emojiMarkup('123456789012345678', '🔥', guild())).toBe('<:flamme:123456789012345678>');
        });

        // Ein gelöschtes Server-Emoji darf keine Lücke in der Bestenliste hinterlassen.
        it('fällt bei einem gelöschten Server-Emoji auf die Vorgabe zurück', () => {
            expect(emojiMarkup('123456789012345678', '🔥', guild())).toBe('🔥');
        });
    });

    describe('holeTeam', () => {
        it('liefert das Team der einen Team-Rolle', async () => {
            server.mitglieder.set('u1', ['andere-rolle', 'r-luft']);

            expect(await teamService.holeTeam('u1')).toBe('luft');
        });

        it('liefert null ohne Team-Rolle', async () => {
            server.mitglieder.set('u1', ['andere-rolle']);

            expect(await teamService.holeTeam('u1')).toBeNull();
        });

        // Von Hand doppelt vergeben: zählt für keins, statt eins willkürlich zu bevorzugen.
        it('liefert null bei mehr als einer Team-Rolle', async () => {
            server.mitglieder.set('u1', ['r-feuer', 'r-wasser']);

            expect(await teamService.holeTeam('u1')).toBeNull();
        });

        it('liefert null für jemanden, der nicht (mehr) auf dem Server ist', async () => {
            expect(await teamService.holeTeam('weg')).toBeNull();
        });

        it('ignoriert Teams ohne gesetzte Rolle', async () => {
            vi.mocked(redisService.get).mockImplementation(async (key: string) => key === 'TEAM:ROLLE:erde' ? 'r-erde' : null);
            server.mitglieder.set('u1', ['r-erde']);

            expect(await teamService.holeTeam('u1')).toBe('erde');
        });
    });

    describe('schreibeGut', () => {
        it('schreibt dem Team der Person die Punkte gut', async () => {
            server.mitglieder.set('u1', ['r-wasser']);

            await teamService.schreibeGut('u1', 3, '2027-01');

            expect(redisService.incrementSortedSet).toHaveBeenCalledWith('TEAM:PUNKTE', 'wasser', 3);
        });

        it('schreibt vor dem Start nichts gut', async () => {
            server.mitglieder.set('u1', ['r-wasser']);

            await teamService.schreibeGut('u1', 3, '2026-12');

            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });

        it('schreibt ohne Team nichts gut', async () => {
            server.mitglieder.set('u1', []);

            await teamService.schreibeGut('u1', 3, '2027-01');

            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });

        it('schreibt keine Null und nichts Negatives gut', async () => {
            server.mitglieder.set('u1', ['r-wasser']);

            await teamService.schreibeGut('u1', 0, '2027-01');
            await teamService.schreibeGut('u1', -2, '2027-01');

            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });
    });

    describe('holeStand', () => {
        it('liefert alle vier Teams absteigend, fehlende mit 0, Gleichstand in fester Reihenfolge', async () => {
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([
                {value: 'erde', score: 4},
                {value: 'wasser', score: 9},
            ]);

            expect(await teamService.holeStand()).toEqual([
                {team: 'wasser', punkte: 9},
                {team: 'erde', punkte: 4},
                {team: 'feuer', punkte: 0},
                {team: 'luft', punkte: 0},
            ]);
        });
    });

    describe('holeTeams', () => {
        it('liefert Rolle und Emoji je Team, mit Vorgabe, wo nichts gesetzt ist', async () => {
            vi.mocked(redisService.get).mockImplementation(async (key: string) =>
                key === 'TEAM:EMOJI:luft' ? '🌪️' : ROLLEN[key] ?? null);

            const teams = await teamService.holeTeams();

            expect(teams.map(team => [team.id, team.rolleId, team.emoji])).toEqual([
                ['feuer', 'r-feuer', '🔥'],
                ['wasser', 'r-wasser', '💧'],
                ['luft', 'r-luft', '🌪️'],
                ['erde', 'r-erde', '🌍'],
            ]);
        });
    });

    describe('Ruhmeshalle', () => {
        it('schreibt nur in einen leeren Monat (HSETNX)', async () => {
            vi.mocked(redisService.setHashFieldIfAbsent).mockResolvedValue(false);

            expect(await teamService.addRuhmeshalleEintrag('2027-01', 'feuer', 12)).toBe(false);
            expect(redisService.setHashFieldIfAbsent)
                .toHaveBeenCalledWith('TEAM:RUHMESHALLE', '2027-01', JSON.stringify({team: 'feuer', punkte: 12}));
        });

        it('überspringt unlesbare Einträge, statt die Ruhmeshalle mitzureißen', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            vi.mocked(redisService.getHashAll).mockResolvedValue({
                '2027-01': JSON.stringify({team: 'feuer', punkte: 12}),
                '2027-02': 'kaputt',
                '2027-03': JSON.stringify({team: 'holz', punkte: 3}),
            });

            expect(await teamService.getRuhmeshalle()).toEqual([{monat: '2027-01', team: 'feuer', punkte: 12}]);
            expect(warn).toHaveBeenCalledTimes(2);
            warn.mockRestore();
        });
    });

    describe('Beitritt und Wechsel', () => {
        it('merkt sich den ersten Beitritt', async () => {
            vi.mocked(redisService.getSetMembers).mockResolvedValue(['u2']);

            expect(await teamService.istSchonBeigetreten('u1')).toBe(false);
            await teamService.merkeBeitritt('u1');

            expect(redisService.addToSet).toHaveBeenCalledWith('TEAM:BEIGETRETEN', 'u1');
        });

        it('merkt sich den Monat des letzten Wechsels', async () => {
            await teamService.merkeWechsel('u1', '2027-01');

            expect(redisService.setHashField).toHaveBeenCalledWith('TEAM:WECHSEL', 'u1', '2027-01');
        });
    });
});
