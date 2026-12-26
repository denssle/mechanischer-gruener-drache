import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {MessageFlags} from 'discord.js';

vi.mock('../services/tierchen.service.js', async (original) => ({
    ...await original<typeof import('../services/tierchen.service.js')>(),
    default: {suche: vi.fn(), getTierchen: vi.fn(), setSpitzname: vi.fn(), fuettere: vi.fn(), streichle: vi.fn(), alleTierchen: vi.fn(), merkeSatt: vi.fn(), fuettereWennNoetig: vi.fn(), spiele: vi.fn()}
}));
vi.mock('../services/anzeigename.service.js', () => ({
    holeAnzeigenamen: vi.fn(async (_guild: unknown, ids: string[]) => new Map(ids.map(id => [id, `Name-${id}`])))
}));

import tierchenService, {KENNENLERN_BEGEGNUNGEN, persoenlichkeitVon} from '../services/tierchen.service.js';
import tierchenHandler, {adoptionsjahre, alterszeile, buttonId, fundZeile, gassiZeile, MODAL_PREFIX, spielSatz, streichelSatz, tageDabei, TIERCHEN_HILFE} from './tierchen.handler.js';
import {FUND_ZEILEN, FUTTER_ZEILEN, SATT_ZEILEN, SPIEL_ZEILEN, STREICHEL_ZEILEN, TAUF_ZEILEN, TIERCHEN_ARTEN, WALD_ZEILEN} from '../data/tierchen.js';
import {TIERCHEN_REAKTIONEN} from '../data/tierchenReaktionen.js';
import {jahreszeitVon, TIERCHEN_JAHRESZEITEN} from '../data/tierchenJahreszeiten.js';
import {TIERCHEN_FUNDSTUECKE} from '../data/tierchenFundstuecke.js';
import {TIERCHEN_PERSOENLICHKEITEN} from '../data/tierchenPersoenlichkeiten.js';

const ASSEL = {art: {id: 'kellerassel', name: 'eine leicht feuchte Kellerassel'}, spitzname: null, zustand: 'zufrieden', gestreichelt: 0, gespielt: 0, pingpongSiege: 0, begegnungen: 0, adoptiertAm: null, fundstueck: null, liebling: null, gassi: null} as const;

const slash = ({person, zeigen, privat}: {person?: string; zeigen?: boolean; privat?: boolean} = {}) => ({
    user: {id: 'ich'},
    guild: {},
    options: {
        getUser: vi.fn().mockReturnValue(person ? {id: person} : null),
        getBoolean: vi.fn((name: string) => (name === 'privat' ? privat : zeigen) ?? null),
    },
    reply: vi.fn(),
    deferReply: vi.fn(),
    editReply: vi.fn(),
    followUp: vi.fn(),
} as any);

const klick = (aktion: Parameters<typeof buttonId>[0], besitzerId = 'ich', von = 'ich') => ({
    customId: buttonId(aktion, besitzerId),
    user: {id: von},
    guild: {},
    reply: vi.fn(),
    update: vi.fn(),
    deferUpdate: vi.fn(),
    editReply: vi.fn(),
    followUp: vi.fn(),
    showModal: vi.fn(),
} as any);

const modal = (spitzname: string, besitzerId = 'ich', {ausNachricht = true} = {}) => ({
    customId: `${MODAL_PREFIX}${besitzerId}`,
    user: {id: 'ich'},
    guild: {},
    fields: {getTextInputValue: vi.fn().mockReturnValue(spitzname)},
    isFromMessage: () => ausNachricht,
    reply: vi.fn(),
    update: vi.fn(),
    deferUpdate: vi.fn(),
    deferReply: vi.fn(),
    editReply: vi.fn(),
} as any);

const erste = (fn: any) => fn.mock.calls[0][0];
const buttonIds = (antwort: any) => antwort.components.flatMap((row: any) => row.toJSON().components.map((b: any) => b.custom_id));

describe('TierchenHandler', () => {
    beforeEach(() => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL});
        vi.mocked(tierchenService.streichle).mockResolvedValue(true);
        // Wie der echte Service: nachsehen, dann je nach Zustand füttern.
        vi.mocked(tierchenService.fuettereWennNoetig).mockImplementation(async (userId: string) => {
            const tierchen = await tierchenService.getTierchen(userId);
            if (!tierchen) return null;
            return {tierchen, ergebnis: tierchen.zustand === 'satt' ? 'satt' : tierchen.zustand === 'wald' ? 'zurueckgelockt' : 'gefuettert', mitgebracht: null};
        });
    });

    describe('anzeigen', () => {
        it('zeigt die Karte mit Spitzname, Zuhause, Zustand, Streicheleinheiten und den fünf Buttons', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, spitzname: 'Brunhilde', zustand: 'hungrig', gestreichelt: 7});
            const interaction = slash({person: 'du'});

            await tierchenHandler.handleAnzeigen(interaction);

            const antwort = erste(interaction.editReply);
            expect(antwort.content).toBe(
                '**Brunhilde** (eine leicht feuchte Kellerassel)\nZuhause bei: Name-du\nHat Hunger und schmollt ein bisschen.\nBisher 7-mal gestreichelt.');
            expect(buttonIds(antwort)).toEqual(['tierchen:fuettern:du', 'tierchen:streicheln:du', 'tierchen:spielen:du', 'tierchen-pingpong:herausfordern:du', 'tierchen:taufen:du']);
            expect(antwort.allowedMentions).toEqual({parse: []});
        });

        it('zeigt die Karte standardmäßig allen, damit man sein Tierchen herumzeigen kann', async () => {
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.deferReply).flags).toBeUndefined();
            expect(erste(interaction.editReply).allowedMentions).toEqual({parse: []});
        });

        it('zeigt die Karte mit privat nur der Person selbst, mit allen Buttons', async () => {
            const interaction = slash({privat: true});

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.deferReply).flags).toBe(MessageFlags.Ephemeral);
            expect(buttonIds(erste(interaction.editReply))).toEqual(['tierchen:fuettern:ich', 'tierchen:streicheln:ich', 'tierchen:spielen:ich', 'tierchen-pingpong:herausfordern:ich', 'tierchen:taufen:ich']);
        });

        it('bietet ohne eigenes Tier nur dir den Button zum Finden an', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue(null);
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
            expect(buttonIds(erste(interaction.reply))).toEqual(['tierchen:finden:ich']);
        });

        it('meldet, wenn die gewählte Person kein Tier hat', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue(null);
            const interaction = slash({person: 'du'});

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.reply)).toEqual({content: 'Diese Person hat noch kein Tierchen.', flags: MessageFlags.Ephemeral});
        });
    });

    describe('alle', () => {
        const tier = (userId: string, nummer: number, spitzname: string | null = null) => ({userId, art: TIERCHEN_ARTEN[nummer], spitzname});

        it('listet alle nach Namen sortiert, ohne Ping und nur für dich', async () => {
            vi.mocked(tierchenService.alleTierchen).mockResolvedValue([tier('zora', 0), tier('anna', 1, '**Brunhilde**')]);
            const interaction = slash();

            await tierchenHandler.handleAlle(interaction);

            expect(erste(interaction.deferReply)).toEqual({flags: MessageFlags.Ephemeral});
            const antwort = erste(interaction.editReply);
            expect(antwort.allowedMentions).toEqual({parse: []});
            expect(antwort.content.split('\n')).toEqual([
                `**Die Tierchen vom Server** (2 von ${TIERCHEN_ARTEN.length} haben ein Zuhause)`,
                `**Name-anna**: \\*\\*Brunhilde\\*\\* (${TIERCHEN_ARTEN[1].name})`,
                `**Name-zora**: ${TIERCHEN_ARTEN[0].name}`,
            ]);
        });

        it('postet mit zeigen für alle', async () => {
            vi.mocked(tierchenService.alleTierchen).mockResolvedValue([tier('anna', 0)]);
            const interaction = slash({zeigen: true});

            await tierchenHandler.handleAlle(interaction);

            expect(erste(interaction.deferReply)).toEqual({flags: undefined});
        });

        it('verteilt eine lange Liste auf mehrere Nachrichten, ohne jemanden wegzulassen', async () => {
            vi.mocked(tierchenService.alleTierchen).mockResolvedValue(TIERCHEN_ARTEN.slice(0, 250).map((_, i) => tier(`u${String(i).padStart(3, '0')}`, i)));
            const interaction = slash();

            await tierchenHandler.handleAlle(interaction);

            const nachrichten = [erste(interaction.editReply).content, ...interaction.followUp.mock.calls.map((c: any) => c[0].content)];
            expect(nachrichten.length).toBeGreaterThan(1);
            expect(nachrichten.every((n: string) => n.length <= 2000)).toBe(true);
            expect(nachrichten.join('\n').match(/\*\*Name-u/g)).toHaveLength(250);
            for (const call of interaction.followUp.mock.calls) {
                expect(call[0]).toMatchObject({flags: MessageFlags.Ephemeral, allowedMentions: {parse: []}});
            }
        });

        it('sagt freundlich Bescheid, wenn noch niemand eins hat', async () => {
            vi.mocked(tierchenService.alleTierchen).mockResolvedValue([]);
            const interaction = slash();

            await tierchenHandler.handleAlle(interaction);

            expect(erste(interaction.editReply)).toContain('Noch hat niemand ein Tierchen');
        });
    });

    it('ignoriert fremde Buttons und Modals', async () => {
        const button = {...klick('fuettern'), customId: 'duell:annehmen:1'};
        const fremdesModal = {...modal('x'), customId: 'bash-modal:neu'};

        await tierchenHandler.handleButton(button);
        await tierchenHandler.handleModal(fremdesModal);

        expect(button.reply).not.toHaveBeenCalled();
        expect(fremdesModal.reply).not.toHaveBeenCalled();
        expect(tierchenService.getTierchen).not.toHaveBeenCalled();
    });

    describe('finden', () => {
        it('räumt die ephemere Nachricht auf und stellt das neue Tier öffentlich mit Buttons vor', async () => {
            vi.mocked(tierchenService.suche).mockResolvedValue({status: 'gefunden', tierchen: {...ASSEL, zustand: 'satt'}});
            const interaction = klick('finden');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.suche).toHaveBeenCalledWith('ich');
            expect(erste(interaction.editReply).components).toEqual([]);
            const vorstellung = erste(interaction.followUp);
            expect(vorstellung.content).toContain('eine leicht feuchte Kellerassel');
            expect(vorstellung.content).toContain('**Name-ich**');
            expect(FUND_ZEILEN.some(zeile => vorstellung.content.includes(zeile.replace('{name}', 'Name-ich')))).toBe(true);
            expect(vorstellung.allowedMentions).toEqual({parse: []});
            expect(vorstellung.flags).toBeUndefined();
            expect(buttonIds(vorstellung)).toContain('tierchen:fuettern:ich');
        });

        it.each([
            [{status: 'schon_da', tierchen: {...ASSEL}}, 'Getauscht wird nicht'],
            [{status: 'keins_mehr_frei'}, 'Der Wald ist leer'],
            [{status: 'suche_laeuft'}, 'Du suchst doch schon'],
        ] as const)('antwortet bei %o nur der Person selbst', async (ergebnis, text) => {
            vi.mocked(tierchenService.suche).mockResolvedValue(ergebnis);
            const interaction = klick('finden');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.followUp).content).toContain(text);
            expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
            expect(interaction.editReply).not.toHaveBeenCalled();
        });
    });

    describe('füttern', () => {
        it('füttert ein hungriges Tier und aktualisiert die Karte', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'hungrig'});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.fuettereWennNoetig).toHaveBeenCalledWith('ich');
            expect(erste(interaction.editReply).content).toContain('Satt und rundum zufrieden.');
            expect(erste(interaction.editReply).allowedMentions).toEqual({parse: []});
        });

        it('lässt ein sattes Tier in Ruhe', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'satt'});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.editReply).content).toContain('Satt und rundum zufrieden.');
            expect(SATT_ZEILEN.some(zeile => erste(interaction.editReply).content.endsWith(zeile))).toBe(true);
        });

        it('holt das Tier aus dem Wald zurück', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'wald'});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.fuettereWennNoetig).toHaveBeenCalledWith('ich');
            expect(WALD_ZEILEN.some(zeile => erste(interaction.editReply).content.endsWith(zeile))).toBe(true);
        });

        it('geht bei fremden Tieren nicht', async () => {
            const interaction = klick('fuettern', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.fuettereWennNoetig).not.toHaveBeenCalled();
            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
            expect(interaction.editReply).not.toHaveBeenCalled();
        });
    });

    describe('streicheln', () => {
        it('geht bei fremden Tieren und nennt, wer gestreichelt hat', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, gestreichelt: 4});
            const interaction = klick('streicheln', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.streichle).toHaveBeenCalledWith('du', 'ich');
            const karte = erste(interaction.editReply);
            expect(karte.content).toContain('Bisher 5-mal gestreichelt.');
            expect(karte.content).toContain('**Name-ich** streichelt das Tierchen von **Name-du** (eine leicht feuchte Kellerassel). Es ');
            expect(karte.allowedMentions).toEqual({parse: []});
        });

        it('freut sich auch innerhalb der Stunde, zählt dann aber nicht weiter', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, gestreichelt: 4});
            vi.mocked(tierchenService.streichle).mockResolvedValue(false);
            const interaction = klick('streicheln', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.editReply).content).toContain('Bisher 4-mal gestreichelt.');
            expect(erste(interaction.editReply).content).toContain('**Name-ich** streichelt');
        });

        it.each([
            [false, null, '**Anna** streichelt das Tierchen von **Bernd** (eine leicht feuchte Kellerassel). Es genießt es sichtlich.'],
            [false, 'Brun*hilde', '**Anna** streichelt **Brun\\*hilde**, das Tierchen von **Bernd** (eine leicht feuchte Kellerassel). Es genießt es sichtlich.'],
            [true, null, '**Anna** streichelt das eigene Tierchen (eine leicht feuchte Kellerassel). Es genießt es sichtlich.'],
            [true, 'Brunhilde', '**Anna** streichelt das eigene Tierchen **Brunhilde** (eine leicht feuchte Kellerassel). Es genießt es sichtlich.'],
        ] as const)('baut zwei ganze Sätze und nennt das Tier nur einmal (eigenes: %s, Spitzname: %s)', (eigenes, spitzname, erwartet) => {
            expect(streichelSatz({...ASSEL, spitzname}, 'Bernd', 'Anna', eigenes, 'genießt es sichtlich.')).toBe(erwartet);
        });

        it('geht nicht, solange das Tier im Wald ist', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'wald'});
            const interaction = klick('streicheln', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.streichle).not.toHaveBeenCalled();
            expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
        });

        it('kommt mit einer Art ohne eigene Reaktionen klar', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, art: {id: 'abgeschafft', name: 'ein Tierchen unbekannter Art'}});
            // Fester Wurf auf die Zeilen der Art: ohne ihn kam in 15 % der Fälle eine zur Jahreszeit.
            const zufall = vi.spyOn(Math, 'random').mockReturnValue(0);
            const interaction = klick('streicheln');

            await tierchenHandler.handleButton(interaction);
            zufall.mockRestore();

            expect(STREICHEL_ZEILEN.some(zeile => erste(interaction.editReply).content.endsWith(zeile))).toBe(true);
        });
    });

    it.each([
        ['fuettern', 'futter', FUTTER_ZEILEN],
        ['streicheln', 'streicheln', STREICHEL_ZEILEN],
    ] as const)('%s zeigt je nach Würfel die eigene oder eine allgemeine Reaktion', async (aktion, anlass, allgemein) => {
        const zufall = vi.spyOn(Math, 'random').mockReturnValue(0);
        const eigene = klick(aktion);
        await tierchenHandler.handleButton(eigene);
        zufall.mockReturnValue(0.99);
        const andere = klick(aktion);
        await tierchenHandler.handleButton(andere);
        zufall.mockRestore();

        expect(erste(eigene.editReply).content).toContain(TIERCHEN_REAKTIONEN.kellerassel[anlass][0]);
        expect(allgemein.some(zeile => erste(andere.editReply).content.endsWith(zeile))).toBe(true);
    });

    // Eine neue Art ohne Reaktionen (oder ein Tippfehler in der id) fiele sonst nie auf.
    it('kennt für jede Art eigene Reaktionen und keine für unbekannte', () => {
        expect(Object.keys(TIERCHEN_REAKTIONEN).sort()).toEqual(TIERCHEN_ARTEN.map(art => art.id).sort());
        for (const {futter, streicheln} of Object.values(TIERCHEN_REAKTIONEN)) {
            expect(futter.length).toBeGreaterThan(0);
            expect(streicheln.length).toBeGreaterThan(0);
        }
    });

    describe('Alter und Adoptionstag', () => {
        const am = (text: string) => new Date(text).getTime();

        it('zeigt das Alter auf der Karte', async () => {
            vi.useFakeTimers({now: new Date('2027-01-20T12:00:00')});
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, adoptiertAm: am('2027-01-08T09:00:00')});
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);
            vi.useRealTimers();

            expect(erste(interaction.editReply).content.split('\n')[1]).toBe('Seit 12 Tagen dabei.');
        });

        it('zählt Kalendertage, nicht 24-Stunden-Blöcke', () => {
            expect(alterszeile(am('2027-01-08T23:30:00'), new Date('2027-01-08T23:59:00'))).toBe('Seit heute dabei.');
            expect(alterszeile(am('2027-01-08T23:30:00'), new Date('2027-01-09T00:10:00'))).toBe('Seit gestern dabei.');
            // Über die Umstellung auf Sommerzeit (28.03.2027) hinweg, der Tag dort hat 23 Stunden.
            expect(tageDabei(am('2027-03-27T12:00:00'), new Date('2027-03-29T12:00:00'))).toBe(2);
        });

        it('feiert den Adoptionstag einmal im Jahr', () => {
            const adoptiert = am('2026-12-25T18:00:00');
            expect(alterszeile(adoptiert, new Date('2027-12-25T08:00:00'))).toBe('Heute ist Adoptionstag: seit 1 Jahr zuhause!');
            expect(alterszeile(adoptiert, new Date('2028-12-25T08:00:00'))).toBe('Heute ist Adoptionstag: seit 2 Jahren zuhause!');
            expect(alterszeile(adoptiert, new Date('2027-12-26T08:00:00'))).toBe('Seit 366 Tagen dabei.');
            expect(adoptionsjahre(adoptiert, new Date('2026-12-25T20:00:00'))).toBe(0);
        });

        it('feiert Schalttags-Tierchen in anderen Jahren am 28. Februar', () => {
            const adoptiert = am('2028-02-29T12:00:00');
            expect(adoptionsjahre(adoptiert, new Date('2029-02-28T12:00:00'))).toBe(1);
            expect(adoptionsjahre(adoptiert, new Date('2032-02-28T12:00:00'))).toBe(0);
            expect(adoptionsjahre(adoptiert, new Date('2032-02-29T12:00:00'))).toBe(4);
        });

        it('lässt die Zeile weg, wenn der Zeitpunkt fehlt', async () => {
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.editReply).content).not.toContain('dabei');
        });
    });

    // Die allgemeinen Zeilen stehen hinter jeder Art und beim Streicheln hinter "Es": Verb vorn, also
    // klein, mit Punkt am Ende, und kein Pronomen fürs Tier (das passte nicht zu jedem Subjekt).
    it.each([
        ['FUTTER_ZEILEN', FUTTER_ZEILEN], ['SATT_ZEILEN', SATT_ZEILEN], ['STREICHEL_ZEILEN', STREICHEL_ZEILEN],
        ['WALD_ZEILEN', WALD_ZEILEN], ['TAUF_ZEILEN', TAUF_ZEILEN],
        ...TIERCHEN_PERSOENLICHKEITEN.flatMap(p => [[`${p.id} (Futter)`, p.futter], [`${p.id} (Streicheln)`, p.streicheln]] as [string, string[]][]),
        ...Object.entries(TIERCHEN_JAHRESZEITEN).flatMap(([name, j]) => [[`${name} (Futter)`, j.futter], [`${name} (Streicheln)`, j.streicheln]] as [string, string[]][]),
    ] as [string, readonly string[]][])('%s sind Satzteile, die hinter jedes Tier passen', (_name, zeilen) => {
        expect(new Set(zeilen).size).toBe(zeilen.length);
        for (const zeile of zeilen) {
            expect(zeile).toMatch(/^[a-zäöü]/);
            expect(zeile).toMatch(/[.!?]$/);
            // Wortgrenzen per \p{L}: \b kennt keine Umlaute und hielte das "er" in "größer" für ein Wort.
            expect(zeile).not.toMatch(/(?<!\p{L})(er|sie|sein|seine[nmrs]?|ihr|ihre[nmrs]?|ihm|ihn)(?!\p{L})/iu);
        }
    });

    it('setzt den Namen in die Fund-Zeile, auch mit $-Zeichen darin', () => {
        expect(fundZeile('**{name}** hat ein neues Tierchen gefunden.', "Lea$'")).toBe("**Lea$'** hat ein neues Tierchen gefunden.");
        expect(fundZeile('**{name}** ist da.', 'A$&B$$')).toBe('**A$&B$$** ist da.');
    });

    // Vor allem Weiteren zurückmelden: Redis und Namensabruf dürfen die 3 Sekunden nicht auffressen.
    it.each(['fuettern', 'streicheln', 'finden'] as const)('%s meldet sich bei Discord, bevor es rechnet', async (aktion) => {
        const interaction = klick(aktion);
        const reihenfolge: string[] = [];
        interaction.deferUpdate.mockImplementation(async () => { reihenfolge.push('defer'); });
        if (aktion === 'finden') {
            vi.mocked(tierchenService.suche).mockImplementationOnce(async () => { reihenfolge.push('redis'); return {status: 'suche_laeuft'}; });
        } else {
            vi.mocked(tierchenService.getTierchen).mockImplementationOnce(async () => { reihenfolge.push('redis'); return {...ASSEL}; });
        }

        await tierchenHandler.handleButton(interaction);

        expect(reihenfolge[0]).toBe('defer');
        expect(reihenfolge).toContain('redis');
    });

    it('jede Fund-Zeile nennt die Person', () => {
        for (const zeile of FUND_ZEILEN) expect(zeile).toContain('**{name}**');
    });

    describe('spielen', () => {
        const paar = (gastgeber: object | null, gast: object | null) =>
            vi.mocked(tierchenService.getTierchen).mockImplementation(async id => (id === 'du' ? gastgeber : gast) as any);

        it('lässt das eigene Tier mit dem auf der Karte spielen und zählt es', async () => {
            paar({...ASSEL, gespielt: 2}, {...ASSEL, spitzname: 'Brunhilde'});
            vi.mocked(tierchenService.spiele).mockResolvedValue(true);
            const interaction = klick('spielen', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.spiele).toHaveBeenCalledWith('du', 'ich');
            const karte = erste(interaction.editReply);
            expect(karte.content).toContain('Schon 3-mal mit anderen gespielt.');
            expect(karte.content).toContain('**Brunhilde**, das Tierchen von **Name-ich** (eine leicht feuchte Kellerassel), spielt mit dem Tierchen von **Name-du** (');
            expect(karte.allowedMentions).toEqual({parse: []});
            expect(buttonIds(karte)).toContain('tierchen:spielen:du');
        });

        it('spielt innerhalb der Stunde weiter, zählt aber nicht', async () => {
            paar({...ASSEL, gespielt: 2}, {...ASSEL});
            vi.mocked(tierchenService.spiele).mockResolvedValue(false);
            const interaction = klick('spielen', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.editReply).content).toContain('Schon 2-mal mit anderen gespielt.');
            expect(erste(interaction.editReply).content).toContain('spielt mit');
        });

        it('erklärt auf der eigenen Karte nur dir, wie es geht', async () => {
            const interaction = klick('spielen');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.spiele).not.toHaveBeenCalled();
            expect(erste(interaction.reply)).toMatchObject({flags: MessageFlags.Ephemeral, content: expect.stringContaining('braucht es zwei')});
        });

        it('bietet ohne eigenes Tier den Button zum Finden an, für die klickende Person', async () => {
            paar({...ASSEL}, null);
            const interaction = klick('spielen', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.spiele).not.toHaveBeenCalled();
            expect(erste(interaction.followUp).flags).toBe(MessageFlags.Ephemeral);
            expect(buttonIds(erste(interaction.followUp))).toEqual(['tierchen:finden:ich']);
        });

        it.each([
            ['das eigene', {...ASSEL}, {...ASSEL, zustand: 'wald'}, 'Dein Tierchen'],
            ['das andere', {...ASSEL, zustand: 'wald'}, {...ASSEL}, 'Das Tierchen von **Name-du**'],
        ])('geht nicht, wenn %s Tier im Wald ist', async (_wer, gastgeber, gast, text) => {
            paar(gastgeber, gast);
            const interaction = klick('spielen', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.spiele).not.toHaveBeenCalled();
            expect(interaction.editReply).not.toHaveBeenCalled();
            expect(erste(interaction.followUp)).toMatchObject({flags: MessageFlags.Ephemeral, content: expect.stringContaining(text)});
        });

        it('entschärft Spitznamen und nennt beide Tiere', () => {
            expect(spielSatz({...ASSEL}, 'Anna', {...ASSEL, spitzname: 'Wölk*chen'}, 'Bernd', 'Es geht wild zu.'))
                .toBe('Das Tierchen von **Anna** (eine leicht feuchte Kellerassel) spielt mit **Wölk\\*chen** (eine leicht feuchte Kellerassel). Es geht wild zu.');
        });

        it('hat nur ganze, verschiedene Sätze als Szenen', () => {
            expect(new Set(SPIEL_ZEILEN).size).toBe(SPIEL_ZEILEN.length);
            for (const zeile of SPIEL_ZEILEN) expect(zeile).toMatch(/^[A-ZÄÖÜ].*[.!?]$/);
        });
    });

    it.each([[0, null], [1, 'Hat schon einmal an der Platte gewonnen.'], [4, 'Hat schon 4-mal an der Platte gewonnen.']])(
        'zeigt %d Ping-Pong-Siege auf der Karte', async (pingpongSiege, zeile) => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, pingpongSiege});
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            const zeilen = erste(interaction.editReply).content.split('\n');
            expect(zeilen.filter((z: string) => z.includes('Platte'))).toEqual(zeile ? [zeile] : []);
        });

    it('hält die Hilfe unter Discords 2000 Zeichen', () => {
        expect(TIERCHEN_HILFE.length).toBeLessThanOrEqual(2000);
    });

    describe('Lieblingsspielgefährte', () => {
        it.each([
            ['Wölk*chen', 'Spielt am liebsten mit **Wölk\\*chen**, dem Tierchen von **Name-du**.'],
            [null, 'Spielt am liebsten mit dem Tierchen von **Name-du**.'],
        ])('steht auf der Karte (Spitzname: %s)', async (spitzname, zeile) => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, liebling: {besitzerId: 'du', spitzname}});
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.editReply).content.split('\n')).toContain(zeile);
        });

        it.each(['fuettern', 'streicheln'] as const)('bleibt auch nach %s auf der Karte', async aktion => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, liebling: {besitzerId: 'du', spitzname: null}});
            const interaction = klick(aktion);

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.editReply).content).toContain('Spielt am liebsten mit dem Tierchen von **Name-du**.');
        });

        it('fehlt, solange es keinen gibt', async () => {
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.editReply).content).not.toContain('am liebsten');
        });
    });

    describe('Fundstücke', () => {
        const [knopf, socke] = TIERCHEN_FUNDSTUECKE;

        it('erzählt nach dem Füttern, was es mitgebracht hat, und hütet ab dann das neue Stück', async () => {
            vi.mocked(tierchenService.fuettereWennNoetig).mockResolvedValue({
                tierchen: {...ASSEL, zustand: 'hungrig', fundstueck: socke}, ergebnis: 'gefuettert', mitgebracht: knopf});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            const {content} = erste(interaction.editReply);
            expect(content).toContain('\nHütet gerade: einen Knopf.\n');
            expect(content.endsWith(`\nUnd es hat dir etwas mitgebracht: **einen Knopf**. ${knopf.geschichte}`)).toBe(true);
            expect(content).not.toContain('Socke');
        });

        it('hütet das alte Stück weiter, wenn nichts Neues dabei ist', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, fundstueck: socke});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.editReply).content).toContain('Hütet gerade: eine einzelne Socke.');
            expect(erste(interaction.editReply).content).not.toContain('mitgebracht');
        });

        it('fehlt auf der Karte, solange es nichts gefunden hat', async () => {
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.editReply).content).not.toContain('Hütet');
        });
    });

    describe('Gassi', () => {
        it('steht mit Kilometern und Minuten auf der Karte', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, gassi: {runden: 12, kilometer: 48.5, minuten: 90}});
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.editReply).content).toContain('\nSchon 12 Runden Gassi gegangen: 48,5 km und 90 Minuten.');
        });

        it('fehlt ohne Sport ganz, statt einen Vorwurf daraus zu machen', async () => {
            const interaction = slash();

            await tierchenHandler.handleAnzeigen(interaction);

            expect(erste(interaction.editReply).content).not.toContain('Gassi');
        });

        it('nennt nur, was es gibt, und kennt die Einzahl', () => {
            expect(gassiZeile({runden: 1, kilometer: 5, minuten: 0})).toBe('Schon eine Runde Gassi gegangen: 5 km.');
            expect(gassiZeile({runden: 2, kilometer: 0, minuten: 45})).toBe('Schon 2 Runden Gassi gegangen: 45 Minuten.');
            // Summen aus Kommazahlen: 0.1 + 0.2 darf nicht als 0,30000000000000004 dastehen.
            expect(gassiZeile({runden: 1, kilometer: 0.1 + 0.2, minuten: 1})).toBe('Schon eine Runde Gassi gegangen: 0,3 km und 1 Minute.');
        });
    });

    describe('Persönlichkeit', () => {
        const persoenlichkeit = persoenlichkeitVon('du', ASSEL.art.id);
        const zeile = `Scheint ziemlich ${persoenlichkeit.eigenschaft} zu sein.`;
        const kurzDavor = {...ASSEL, gestreichelt: KENNENLERN_BEGEGNUNGEN - 1, begegnungen: KENNENLERN_BEGEGNUNGEN - 1};
        afterEach(() => { vi.restoreAllMocks(); });

        it('steht erst nach genug Begegnungen auf der Karte', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...kurzDavor});
            const vorher = slash({person: 'du'});
            await tierchenHandler.handleAnzeigen(vorher);
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...kurzDavor, begegnungen: KENNENLERN_BEGEGNUNGEN});
            const nachher = slash({person: 'du'});
            await tierchenHandler.handleAnzeigen(nachher);

            expect(erste(vorher.editReply).content).not.toContain('Scheint ziemlich');
            expect(erste(nachher.editReply).content).toContain(zeile);
        });

        it.each([[true, true], [false, false]])('zeigt sich beim entscheidenden Streicheln nur, wenn es zählt (%s)', async (gezaehlt, sichtbar) => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...kurzDavor});
            vi.mocked(tierchenService.streichle).mockResolvedValue(gezaehlt);
            const interaction = klick('streicheln', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.editReply).content.includes(zeile)).toBe(sichtbar);
        });

        it.each([['hungrig', true], ['satt', false]] as const)('Füttern zählt als Begegnung, außer das Tier ist satt (%s)', async (zustand, sichtbar) => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...kurzDavor, zustand});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.editReply).content.includes('Scheint ziemlich')).toBe(sichtbar);
        });

        it.each([[0, false], [KENNENLERN_BEGEGNUNGEN, true]])('bringt eigene Reaktionen erst nach dem Kennenlernen (%d Begegnungen)', async (begegnungen, eigene) => {
            vi.spyOn(Math, 'random').mockReturnValue(0.5); // zwischen Art (bis 0.35) und allgemein (ab 0.65)
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, begegnungen});
            const interaction = klick('streicheln', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            const content = erste(interaction.editReply).content;
            expect(persoenlichkeit.streicheln.some(z => content.endsWith(z))).toBe(eigene);
            expect(STREICHEL_ZEILEN.some(z => content.endsWith(z))).toBe(!eigene);
        });
    });

    describe('Jahreszeiten', () => {
        afterEach(() => {
            vi.useRealTimers();
            vi.restoreAllMocks();
        });

        it.each([
            ['2027-02-28T23:59:00', 'winter'], ['2027-03-01T00:00:00', 'fruehling'], ['2027-05-31T23:59:00', 'fruehling'],
            ['2027-06-01T00:00:00', 'sommer'], ['2027-09-01T00:00:00', 'herbst'], ['2027-11-30T23:59:00', 'herbst'],
            ['2026-12-01T00:00:00', 'winter'], ['2027-01-15T12:00:00', 'winter'],
        ])('%s ist %s', (datum, jahreszeit) => {
            expect(jahreszeitVon(new Date(datum))).toBe(jahreszeit);
        });

        it.each([
            ['fuettern', 'futter', '2027-01-15T12:00:00', 'winter'],
            ['streicheln', 'streicheln', '2027-07-15T12:00:00', 'sommer'],
        ] as const)('%s bringt auch Zeilen zur Jahreszeit', async (aktion, anlass, datum, jahreszeit) => {
            vi.useFakeTimers({now: new Date(datum)});
            vi.spyOn(Math, 'random').mockReturnValue(0.7); // zwischen Persönlichkeit (bis 0.65) und allgemein (ab 0.8)
            const interaction = klick(aktion);

            await tierchenHandler.handleButton(interaction);

            const content = erste(interaction.editReply).content;
            expect(TIERCHEN_JAHRESZEITEN[jahreszeit][anlass].some(z => content.endsWith(z))).toBe(true);
        });
    });

    describe('taufen', () => {
        it('öffnet beim eigenen Tier das Eingabefenster, vorbefüllt mit dem alten Namen', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, spitzname: 'Brunhilde'});
            const interaction = klick('taufen');

            await tierchenHandler.handleButton(interaction);

            const fenster = erste(interaction.showModal).toJSON();
            expect(fenster.custom_id).toBe(`${MODAL_PREFIX}ich`);
            expect(fenster.components[0].components[0].value).toBe('Brunhilde');
        });

        it('lässt beim ersten Taufen das Feld leer', async () => {
            const interaction = klick('taufen');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.showModal).toJSON().components[0].components[0].value).toBeUndefined();
        });

        it('geht bei fremden Tieren nicht', async () => {
            const interaction = klick('taufen', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(interaction.showModal).not.toHaveBeenCalled();
            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
        });

        it('räumt Leerzeichen auf, entschärft Markdown und aktualisiert die Karte', async () => {
            const interaction = modal('  **Brun\n hilde** ');

            await tierchenHandler.handleModal(interaction);

            expect(tierchenService.setSpitzname).toHaveBeenCalledWith('ich', '**Brun hilde**');
            expect(erste(interaction.editReply).content).toContain('\\*\\*Brun hilde\\*\\*');
            expect(erste(interaction.editReply).allowedMentions).toEqual({parse: []});
        });

        it('antwortet neu, wenn das Fenster nicht an einer Nachricht hing', async () => {
            const interaction = modal('Brunhilde', 'ich', {ausNachricht: false});

            await tierchenHandler.handleModal(interaction);

            expect(erste(interaction.editReply).content).toContain('**Brunhilde**');
        });

        it.each(['   ', 'x'.repeat(33)])('lehnt "%s" ab', async (spitzname) => {
            const interaction = modal(spitzname);

            await tierchenHandler.handleModal(interaction);

            expect(tierchenService.setSpitzname).not.toHaveBeenCalled();
            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
        });

        it('tauft kein fremdes Tier, auch nicht mit einer gebastelten customId', async () => {
            const interaction = modal('Brunhilde', 'du');

            await tierchenHandler.handleModal(interaction);

            expect(tierchenService.setSpitzname).not.toHaveBeenCalled();
        });
    });
});
