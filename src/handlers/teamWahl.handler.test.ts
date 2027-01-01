import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {MessageFlags, PermissionFlagsBits} from 'discord.js';

vi.mock('../client.js', () => ({default: {guilds: {cache: new Map()}}}));
vi.mock('../../config.json', () => ({default: {GUILD_ID: 'guild-1'}}));

// Der Speicher der Teams als einfacher Zustand, damit auch gleichzeitige Klicks echt durchspielen.
const speicher = vi.hoisted(() => ({
    rollen: {feuer: 'r-feuer', wasser: 'r-wasser', luft: 'r-luft', erde: 'r-erde'} as Record<string, string | null>,
    beigetreten: new Set<string>(),
    wechsel: new Map<string, string>(),
}));
vi.mock('../services/team.service.js', async (importOriginal) => {
    const echt = await importOriginal<typeof import('../services/team.service.js')>();
    return {
        ...echt,
        default: {
            holeTeams: vi.fn(async () => echt.TEAMS.map(team => ({
                ...team, rolleId: speicher.rollen[team.id], emoji: team.vorgabeEmoji,
            }))),
            istSchonBeigetreten: vi.fn(async (id: string) => speicher.beigetreten.has(id)),
            merkeBeitritt: vi.fn(async (id: string) => { speicher.beigetreten.add(id); }),
            getLetzterWechsel: vi.fn(async (id: string) => speicher.wechsel.get(id) ?? null),
            merkeWechsel: vi.fn(async (id: string, monat: string) => { speicher.wechsel.set(id, monat); }),
        },
    };
});

import teamService from '../services/team.service.js';
import teamWahlHandler, {baueTeamWahlText, naechsterMonat, TEAM_WAHL_PREFIX} from './teamWahl.handler.js';

// Ein Mitglied mit echter Rollenliste: add/remove verändern sie, wie Discord es täte.
function mitglied(rollen: string[]) {
    const liste = new Set(rollen);
    return {
        id: 'u1',
        liste,
        roles: {
            cache: {has: (rolle: string) => liste.has(rolle)},
            add: vi.fn(async (rolle: string) => { liste.add(rolle); }),
            remove: vi.fn(async (rolle: string) => { liste.delete(rolle); }),
        },
    };
}

function guild(member: ReturnType<typeof mitglied>, optionen: {rechte?: boolean; zuHoch?: boolean} = {}) {
    return {
        roles: {cache: {has: (id: string) => Object.values(speicher.rollen).includes(id)}},
        members: {
            me: {
                permissions: {has: () => optionen.rechte ?? true},
                roles: {highest: {comparePositionTo: () => optionen.zuHoch ? -1 : 1}},
            },
            fetch: vi.fn(async () => member),
        },
    };
}

function klick(team: string, member: ReturnType<typeof mitglied>, optionen = {}) {
    return {
        customId: `${TEAM_WAHL_PREFIX}${team}`,
        user: {id: 'u1'},
        member: null,
        guild: guild(member, optionen),
        reply: vi.fn(async () => undefined),
        deferReply: vi.fn(async () => undefined),
        editReply: vi.fn(async () => undefined),
    } as any;
}

// Klicks antworten per editReply (nach deferReply), /teamwahl per reply.
const antwort = (interaction: any): string =>
    (interaction.editReply?.mock.calls[0] ?? interaction.reply.mock.calls[0])[0].content;

describe('teamWahl.handler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2027, 0, 10, 12, 0));
        speicher.rollen = {feuer: 'r-feuer', wasser: 'r-wasser', luft: 'r-luft', erde: 'r-erde'};
        speicher.beigetreten.clear();
        speicher.wechsel.clear();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('naechsterMonat zählt über den Jahreswechsel', () => {
        expect(naechsterMonat('2027-01')).toBe('2027-02');
        expect(naechsterMonat('2027-09')).toBe('2027-10');
        expect(naechsterMonat('2027-12')).toBe('2028-01');
    });

    it('der Teamwahl-Text nennt den Start nur, solange nicht gezählt wird', () => {
        expect(baueTeamWahlText('2026-12')).toContain('Gezählt wird ab Januar 2027.');
        expect(baueTeamWahlText('2027-01')).not.toContain('Gezählt wird');
    });

    describe('Klick', () => {
        it('ignoriert fremde Buttons', async () => {
            const interaction = {customId: 'role-toggle:123', reply: vi.fn()} as any;

            await teamWahlHandler.handleButton(interaction);

            expect(interaction.reply).not.toHaveBeenCalled();
        });

        it('der erste Beitritt ist frei und verbraucht keinen Wechsel', async () => {
            const member = mitglied(['andere']);
            const interaction = klick('feuer', member);

            await teamWahlHandler.handleButton(interaction);

            expect(member.roles.add).toHaveBeenCalledWith('r-feuer');
            expect(teamService.merkeBeitritt).toHaveBeenCalledWith('u1');
            expect(teamService.merkeWechsel).not.toHaveBeenCalled();
            expect(antwort(interaction)).toBe('Willkommen in Team Feuer!');
            expect(interaction.deferReply).toHaveBeenCalledWith({flags: MessageFlags.Ephemeral});
        });

        it('ein Wechsel nimmt die alte Rolle weg und verbraucht den Wechsel des Monats', async () => {
            speicher.beigetreten.add('u1');
            const member = mitglied(['r-wasser']);
            const interaction = klick('feuer', member);

            await teamWahlHandler.handleButton(interaction);

            expect([...member.liste]).toEqual(['r-feuer']);
            expect(teamService.merkeWechsel).toHaveBeenCalledWith('u1', '2027-01');
            expect(antwort(interaction)).toBe('Du bist von Team Wasser zu Team Feuer gewechselt. Der nächste Wechsel geht ab Februar 2027.');
        });

        it('lehnt einen zweiten Wechsel im selben Monat ab', async () => {
            speicher.beigetreten.add('u1');
            speicher.wechsel.set('u1', '2027-01');
            const member = mitglied(['r-wasser']);
            const interaction = klick('feuer', member);

            await teamWahlHandler.handleButton(interaction);

            expect(member.roles.add).not.toHaveBeenCalled();
            expect(member.roles.remove).not.toHaveBeenCalled();
            expect(antwort(interaction)).toBe('Diesen Monat hast du schon gewechselt. Ab Februar 2027 geht es wieder.');
        });

        it('erlaubt im nächsten Monat wieder einen Wechsel', async () => {
            speicher.beigetreten.add('u1');
            speicher.wechsel.set('u1', '2026-12');
            const member = mitglied(['r-wasser']);

            await teamWahlHandler.handleButton(klick('feuer', member));

            expect([...member.liste]).toEqual(['r-feuer']);
        });

        it('Austreten geht auch nach einem Wechsel im selben Monat', async () => {
            speicher.beigetreten.add('u1');
            speicher.wechsel.set('u1', '2027-01');
            const member = mitglied(['r-feuer']);
            const interaction = klick('austreten', member);

            await teamWahlHandler.handleButton(interaction);

            expect(member.roles.remove).toHaveBeenCalledWith('r-feuer');
            expect(member.roles.add).not.toHaveBeenCalled();
            expect(antwort(interaction)).toBe('Du bist aus Team Feuer ausgetreten. Ein neuer Beitritt zählt als Wechsel.');
        });

        it('Austreten ohne Team ändert nichts', async () => {
            const member = mitglied([]);
            const interaction = klick('austreten', member);

            await teamWahlHandler.handleButton(interaction);

            expect(member.roles.remove).not.toHaveBeenCalled();
            expect(antwort(interaction)).toBe('Du bist in keinem Team.');
        });

        // Regression aus dem Review vom 2026-12-26: der wiederholte Klick nach "Interaktion fehlgeschlagen"
        // trat früher aus, und der Wechsel des Monats war schon verbraucht.
        it('ein wiederholter Klick aufs eigene Team ändert nichts', async () => {
            speicher.beigetreten.add('u1');
            speicher.wechsel.set('u1', '2027-01');
            const member = mitglied(['r-feuer']);
            const interaction = klick('feuer', member);

            await teamWahlHandler.handleButton(interaction);

            expect(member.roles.remove).not.toHaveBeenCalled();
            expect(member.roles.add).not.toHaveBeenCalled();
            expect([...member.liste]).toEqual(['r-feuer']);
            expect(antwort(interaction)).toBe('Du bist schon in Team Feuer.');
        });

        it('meldet sich sofort zurück, noch bevor die Rollen gesetzt werden', async () => {
            const member = mitglied([]);
            const interaction = klick('feuer', member);
            let zurueckgemeldet = false;
            interaction.deferReply.mockImplementation(async () => { zurueckgemeldet = true; });
            member.roles.add.mockImplementation(async (rolle: string) => {
                expect(zurueckgemeldet).toBe(true);
                member.liste.add(rolle);
            });

            await teamWahlHandler.handleButton(interaction);

            expect(interaction.deferReply).toHaveBeenCalledWith({flags: MessageFlags.Ephemeral});
            expect(interaction.reply).not.toHaveBeenCalled();
        });

        it('ein Wiedereintritt nach dem Austritt zählt als Wechsel', async () => {
            speicher.beigetreten.add('u1');
            const member = mitglied([]);
            const interaction = klick('luft', member);

            await teamWahlHandler.handleButton(interaction);

            expect(teamService.merkeWechsel).toHaveBeenCalledWith('u1', '2027-01');
            expect(antwort(interaction)).toBe('Willkommen zurück in Team Luft! Das war dein Wechsel für diesen Monat, der nächste geht ab Februar 2027.');
        });

        it('sagt vor dem Start dazu, ab wann gezählt wird', async () => {
            vi.setSystemTime(new Date(2026, 11, 28, 12, 0));
            const interaction = klick('erde', mitglied([]));

            await teamWahlHandler.handleButton(interaction);

            expect(antwort(interaction)).toBe('Willkommen in Team Erde! Gezählt wird ab Januar 2027.');
        });

        it('räumt auch eine von Hand doppelt vergebene Rolle mit auf', async () => {
            const member = mitglied(['r-wasser', 'r-luft']);

            await teamWahlHandler.handleButton(klick('feuer', member));

            expect([...member.liste]).toEqual(['r-feuer']);
        });

        it('lehnt ab, solange ein Team keine Rolle hat', async () => {
            speicher.rollen.erde = null;
            const member = mitglied([]);
            const interaction = klick('feuer', member);

            await teamWahlHandler.handleButton(interaction);

            expect(member.roles.add).not.toHaveBeenCalled();
            expect(antwort(interaction)).toContain('Für Erde ist auf /config noch keine (gültige) Rolle gesetzt.');
        });

        it('lehnt ab, wenn eine Team-Rolle über der Bot-Rolle steht', async () => {
            const member = mitglied([]);
            const interaction = klick('feuer', member, {zuHoch: true});

            await teamWahlHandler.handleButton(interaction);

            expect(member.roles.add).not.toHaveBeenCalled();
            expect(antwort(interaction)).toContain('Hierarchie');
        });

        // Ohne Schlange lasen beide Klicks "noch nicht gewechselt" und wechselten zweimal im Monat.
        it('lässt bei zwei gleichzeitigen Klicks nur einen Wechsel durch', async () => {
            speicher.beigetreten.add('u1');
            const member = mitglied(['r-wasser']);
            const erster = klick('feuer', member);
            const zweiter = klick('luft', member);

            await Promise.all([teamWahlHandler.handleButton(erster), teamWahlHandler.handleButton(zweiter)]);

            expect([...member.liste]).toEqual(['r-feuer']);
            expect(antwort(zweiter)).toContain('Diesen Monat hast du schon gewechselt.');
        });
    });

    describe('/teamwahl', () => {
        function befehl(optionen: {admin?: boolean; member?: ReturnType<typeof mitglied>} = {}) {
            return {
                memberPermissions: {has: (recht: bigint) => recht === PermissionFlagsBits.Administrator && (optionen.admin ?? true)},
                guild: guild(optionen.member ?? mitglied([])),
                channel: {isTextBased: () => true, send: vi.fn(async () => undefined)},
                reply: vi.fn(async () => undefined),
            } as any;
        }

        it('ist nur für Admins', async () => {
            const interaction = befehl({admin: false});

            await teamWahlHandler.handlePosten(interaction);

            expect(interaction.channel.send).not.toHaveBeenCalled();
            expect(antwort(interaction)).toContain('Administrator-Rechte');
        });

        it('postet die vier Buttons und pingt niemanden', async () => {
            const interaction = befehl();

            await teamWahlHandler.handlePosten(interaction);

            const gesendet = interaction.channel.send.mock.calls[0][0];
            const buttons = gesendet.components[0].toJSON().components;
            expect(buttons.map((button: any) => [button.custom_id, button.label, button.emoji?.name])).toEqual([
                ['team-wahl:feuer', 'Feuer', '🔥'],
                ['team-wahl:wasser', 'Wasser', '💧'],
                ['team-wahl:luft', 'Luft', '💨'],
                ['team-wahl:erde', 'Erde', '🌍'],
                ['team-wahl:austreten', 'Austreten', undefined],
            ]);
            expect(gesendet.allowedMentions).toEqual({parse: []});
            expect(gesendet.content).toContain('Teamwahl');
            expect(interaction.reply).toHaveBeenCalledWith({content: 'Teamwahl gepostet.', flags: MessageFlags.Ephemeral});
        });

        it('postet nichts, solange nicht alle Rollen gesetzt sind', async () => {
            speicher.rollen.luft = null;
            const interaction = befehl();

            await teamWahlHandler.handlePosten(interaction);

            expect(interaction.channel.send).not.toHaveBeenCalled();
            expect(antwort(interaction)).toContain('Für Luft ist auf /config noch keine (gültige) Rolle gesetzt.');
        });

        it('postet nichts ohne das Recht, Rollen zu verwalten', async () => {
            const interaction = befehl();
            interaction.guild = guild(mitglied([]), {rechte: false});

            await teamWahlHandler.handlePosten(interaction);

            expect(interaction.channel.send).not.toHaveBeenCalled();
            expect(antwort(interaction)).toContain('Rollen verwalten');
        });
    });
});
