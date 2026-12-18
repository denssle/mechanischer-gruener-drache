import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MessageFlags} from 'discord.js';

vi.mock('../services/tierchen.service.js', () => ({
    default: {suche: vi.fn(), getTierchen: vi.fn(), setSpitzname: vi.fn(), fuettere: vi.fn(), streichle: vi.fn()}
}));
vi.mock('../services/anzeigename.service.js', () => ({
    holeAnzeigenamen: vi.fn(async (_guild: unknown, ids: string[]) => new Map(ids.map(id => [id, `Name-${id}`])))
}));

import tierchenService from '../services/tierchen.service.js';
import tierchenHandler from './tierchen.handler.js';
import {FUTTER_ZEILEN, STREICHEL_ZEILEN, TIERCHEN_ARTEN} from '../data/tierchen.js';
import {TIERCHEN_REAKTIONEN} from '../data/tierchenReaktionen.js';

const ASSEL = {art: {id: 'kellerassel', name: 'eine leicht feuchte Kellerassel'}, spitzname: null, zustand: 'zufrieden', gestreichelt: 0} as const;

const mockInteraction = ({person, spitzname}: {person?: string; spitzname?: string} = {}) => ({
    user: {id: 'ich'},
    guild: {},
    options: {
        getUser: vi.fn().mockReturnValue(person ? {id: person} : null),
        getString: vi.fn().mockReturnValue(spitzname ?? null),
    },
    reply: vi.fn(),
} as any);

const antwort = (interaction: any) => interaction.reply.mock.calls[0][0];

describe('TierchenHandler', () => {
    beforeEach(() => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL});
    });

    it('finden stellt das neue Tier öffentlich und ohne Ping vor', async () => {
        vi.mocked(tierchenService.suche).mockResolvedValue({status: 'gefunden', tierchen: {...ASSEL}});
        const interaction = mockInteraction();

        await tierchenHandler.handleFinden(interaction);

        expect(antwort(interaction).content).toContain('eine leicht feuchte Kellerassel');
        expect(antwort(interaction).content).toContain('Name-ich');
        expect(antwort(interaction).allowedMentions).toEqual({parse: []});
        expect(antwort(interaction).flags).toBeUndefined();
    });

    it.each([
        [{status: 'schon_da', tierchen: {...ASSEL}}, 'Getauscht wird nicht'],
        [{status: 'keins_mehr_frei'}, 'Der Wald ist leer'],
        [{status: 'suche_laeuft'}, 'Du suchst doch schon'],
    ] as const)('finden antwortet bei %o nur der Person selbst', async (ergebnis, text) => {
        vi.mocked(tierchenService.suche).mockResolvedValue(ergebnis);
        const interaction = mockInteraction();

        await tierchenHandler.handleFinden(interaction);

        expect(antwort(interaction).content).toContain(text);
        expect(antwort(interaction).flags).toBe(MessageFlags.Ephemeral);
    });

    it('taufen räumt Leerzeichen auf und entschärft Markdown in der Antwort', async () => {
        const interaction = mockInteraction({spitzname: '  **Brun\n hilde** '});

        await tierchenHandler.handleTaufen(interaction);

        expect(tierchenService.setSpitzname).toHaveBeenCalledWith('ich', '**Brun hilde**');
        expect(antwort(interaction).content).toContain('\\*\\*Brun hilde\\*\\*');
        expect(antwort(interaction).allowedMentions).toEqual({parse: []});
    });

    it.each(['   ', 'x'.repeat(33)])('taufen lehnt "%s" ab', async (spitzname) => {
        const interaction = mockInteraction({spitzname});

        await tierchenHandler.handleTaufen(interaction);

        expect(tierchenService.setSpitzname).not.toHaveBeenCalled();
        expect(antwort(interaction).flags).toBe(MessageFlags.Ephemeral);
    });

    it('taufen und fuettern verweisen ohne Tier auf finden', async () => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue(null);
        for (const handle of ['handleTaufen', 'handleFuettern'] as const) {
            const interaction = mockInteraction({spitzname: 'Brunhilde'});
            await tierchenHandler[handle](interaction);
            expect(antwort(interaction).content).toContain('/tierchen finden');
        }
        expect(tierchenService.setSpitzname).not.toHaveBeenCalled();
        expect(tierchenService.fuettere).not.toHaveBeenCalled();
    });

    it('fuettern füttert ein hungriges Tier', async () => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'hungrig'});

        await tierchenHandler.handleFuettern(mockInteraction());

        expect(tierchenService.fuettere).toHaveBeenCalledWith('ich');
    });

    it('fuettern lässt ein sattes Tier in Ruhe', async () => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'satt'});

        await tierchenHandler.handleFuettern(mockInteraction());

        expect(tierchenService.fuettere).not.toHaveBeenCalled();
    });

    it('fuettern holt das Tier aus dem Wald zurück', async () => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'wald'});
        const interaction = mockInteraction();

        await tierchenHandler.handleFuettern(interaction);

        expect(tierchenService.fuettere).toHaveBeenCalledWith('ich');
        expect(antwort(interaction).content).toContain('kommt aus dem Wald zurück');
    });

    it('streicheln zählt beim Tier der gewählten Person', async () => {
        const interaction = mockInteraction({person: 'du'});

        await tierchenHandler.handleStreicheln(interaction);

        expect(tierchenService.streichle).toHaveBeenCalledWith('du');
        expect(antwort(interaction).content).toContain('Das Tierchen von **Name-du**');
        expect(antwort(interaction).allowedMentions).toEqual({parse: []});
    });

    it('streicheln geht nicht, solange das Tier im Wald ist', async () => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'wald'});

        await tierchenHandler.handleStreicheln(mockInteraction());

        expect(tierchenService.streichle).not.toHaveBeenCalled();
    });

    it.each([
        ['handleFuettern', 'futter', FUTTER_ZEILEN],
        ['handleStreicheln', 'streicheln', STREICHEL_ZEILEN],
    ] as const)('%s zeigt je nach Würfel die eigene oder eine allgemeine Reaktion', async (handle, anlass, allgemein) => {
        const zufall = vi.spyOn(Math, 'random').mockReturnValue(0);
        const eigene = mockInteraction();
        await tierchenHandler[handle](eigene);
        zufall.mockReturnValue(0.99);
        const andere = mockInteraction();
        await tierchenHandler[handle](andere);
        zufall.mockRestore();

        expect(antwort(eigene).content).toContain(TIERCHEN_REAKTIONEN.kellerassel[anlass][0]);
        expect(allgemein.some(zeile => antwort(andere).content.endsWith(zeile))).toBe(true);
    });

    it('streicheln kommt mit einer Art ohne eigene Reaktionen klar', async () => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, art: {id: 'abgeschafft', name: 'ein Tierchen unbekannter Art'}});
        const interaction = mockInteraction();

        await tierchenHandler.handleStreicheln(interaction);

        expect(STREICHEL_ZEILEN.some(zeile => antwort(interaction).content.endsWith(zeile))).toBe(true);
    });

    // Eine neue Art ohne Reaktionen (oder ein Tippfehler in der id) fiele sonst nie auf.
    it('kennt für jede Art eigene Reaktionen und keine für unbekannte', () => {
        expect(Object.keys(TIERCHEN_REAKTIONEN).sort()).toEqual(TIERCHEN_ARTEN.map(art => art.id).sort());
        for (const {futter, streicheln} of Object.values(TIERCHEN_REAKTIONEN)) {
            expect(futter.length).toBeGreaterThan(0);
            expect(streicheln.length).toBeGreaterThan(0);
        }
    });

    it('anzeigen nennt Spitzname, Art, Zuhause, Zustand und Streicheleinheiten', async () => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, spitzname: 'Brunhilde', zustand: 'hungrig', gestreichelt: 7});
        const interaction = mockInteraction({person: 'du'});

        await tierchenHandler.handleAnzeigen(interaction);

        expect(antwort(interaction).content).toBe(
            '**Brunhilde** (eine leicht feuchte Kellerassel)\nZuhause bei: Name-du\nHat Hunger und schmollt ein bisschen.\nBisher 7-mal gestreichelt.');
    });

    it('anzeigen meldet, wenn die gewählte Person kein Tier hat', async () => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue(null);
        const interaction = mockInteraction({person: 'du'});

        await tierchenHandler.handleAnzeigen(interaction);

        expect(interaction.reply).toHaveBeenCalledTimes(1);
        expect(antwort(interaction).content).toBe('Diese Person hat noch kein Tierchen.');
    });
});
