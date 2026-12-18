import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MessageFlags} from 'discord.js';

vi.mock('../services/tierchen.service.js', () => ({
    default: {suche: vi.fn(), getTierchen: vi.fn(), setSpitzname: vi.fn(), fuettere: vi.fn(), streichle: vi.fn()}
}));
vi.mock('../services/anzeigename.service.js', () => ({
    holeAnzeigenamen: vi.fn(async (_guild: unknown, ids: string[]) => new Map(ids.map(id => [id, `Name-${id}`])))
}));

import tierchenService from '../services/tierchen.service.js';
import tierchenHandler, {buttonId, MODAL_PREFIX} from './tierchen.handler.js';
import {FUTTER_ZEILEN, SATT_ZEILEN, STREICHEL_ZEILEN, TIERCHEN_ARTEN} from '../data/tierchen.js';
import {TIERCHEN_REAKTIONEN} from '../data/tierchenReaktionen.js';

const ASSEL = {art: {id: 'kellerassel', name: 'eine leicht feuchte Kellerassel'}, spitzname: null, zustand: 'zufrieden', gestreichelt: 0} as const;

const slash = ({person}: {person?: string} = {}) => ({
    user: {id: 'ich'},
    guild: {},
    options: {getUser: vi.fn().mockReturnValue(person ? {id: person} : null)},
    reply: vi.fn(),
} as any);

const klick = (aktion: Parameters<typeof buttonId>[0], besitzerId = 'ich', von = 'ich') => ({
    customId: buttonId(aktion, besitzerId),
    user: {id: von},
    guild: {},
    reply: vi.fn(),
    update: vi.fn(),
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
} as any);

const erste = (fn: any) => fn.mock.calls[0][0];
const buttonIds = (antwort: any) => antwort.components.flatMap((row: any) => row.toJSON().components.map((b: any) => b.custom_id));

describe('TierchenHandler', () => {
    beforeEach(() => {
        vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL});
        vi.mocked(tierchenService.streichle).mockResolvedValue(true);
    });

    describe('anzeigen', () => {
        it('zeigt die Karte mit Spitzname, Zuhause, Zustand, Streicheleinheiten und den drei Buttons', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, spitzname: 'Brunhilde', zustand: 'hungrig', gestreichelt: 7});
            const interaction = slash({person: 'du'});

            await tierchenHandler.handleAnzeigen(interaction);

            const antwort = erste(interaction.reply);
            expect(antwort.content).toBe(
                '**Brunhilde** (eine leicht feuchte Kellerassel)\nZuhause bei: Name-du\nHat Hunger und schmollt ein bisschen.\nBisher 7-mal gestreichelt.');
            expect(buttonIds(antwort)).toEqual(['tierchen:fuettern:du', 'tierchen:streicheln:du', 'tierchen:taufen:du']);
            expect(antwort.allowedMentions).toEqual({parse: []});
            expect(antwort.flags).toBeUndefined();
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
            expect(erste(interaction.update).components).toEqual([]);
            const vorstellung = erste(interaction.followUp);
            expect(vorstellung.content).toContain('eine leicht feuchte Kellerassel');
            expect(vorstellung.content).toContain('**Name-ich** hat ein neues Tierchen gefunden');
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

            expect(erste(interaction.reply).content).toContain(text);
            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
            expect(interaction.update).not.toHaveBeenCalled();
        });
    });

    describe('füttern', () => {
        it('füttert ein hungriges Tier und aktualisiert die Karte', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'hungrig'});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.fuettere).toHaveBeenCalledWith('ich');
            expect(erste(interaction.update).content).toContain('Satt und rundum zufrieden.');
            expect(erste(interaction.update).allowedMentions).toEqual({parse: []});
        });

        it('lässt ein sattes Tier in Ruhe', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'satt'});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.fuettere).not.toHaveBeenCalled();
            expect(SATT_ZEILEN.some(zeile => erste(interaction.update).content.endsWith(zeile))).toBe(true);
        });

        it('holt das Tier aus dem Wald zurück', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'wald'});
            const interaction = klick('fuettern');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.fuettere).toHaveBeenCalledWith('ich');
            expect(erste(interaction.update).content).toContain('kommt aus dem Wald zurück');
        });

        it('geht bei fremden Tieren nicht', async () => {
            const interaction = klick('fuettern', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.fuettere).not.toHaveBeenCalled();
            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
            expect(interaction.update).not.toHaveBeenCalled();
        });
    });

    describe('streicheln', () => {
        it('geht bei fremden Tieren und nennt, wer gestreichelt hat', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, gestreichelt: 4});
            const interaction = klick('streicheln', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.streichle).toHaveBeenCalledWith('du', 'ich');
            const karte = erste(interaction.update);
            expect(karte.content).toContain('Bisher 5-mal gestreichelt.');
            expect(karte.content).toContain('**Name-ich** streichelt. Das Tierchen von **Name-du**');
            expect(karte.allowedMentions).toEqual({parse: []});
        });

        it('freut sich auch innerhalb der Stunde, zählt dann aber nicht weiter', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, gestreichelt: 4});
            vi.mocked(tierchenService.streichle).mockResolvedValue(false);
            const interaction = klick('streicheln', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(erste(interaction.update).content).toContain('Bisher 4-mal gestreichelt.');
            expect(erste(interaction.update).content).toContain('streichelt.');
        });

        it('geht nicht, solange das Tier im Wald ist', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, zustand: 'wald'});
            const interaction = klick('streicheln', 'du', 'ich');

            await tierchenHandler.handleButton(interaction);

            expect(tierchenService.streichle).not.toHaveBeenCalled();
            expect(erste(interaction.reply).flags).toBe(MessageFlags.Ephemeral);
        });

        it('kommt mit einer Art ohne eigene Reaktionen klar', async () => {
            vi.mocked(tierchenService.getTierchen).mockResolvedValue({...ASSEL, art: {id: 'abgeschafft', name: 'ein Tierchen unbekannter Art'}});
            const interaction = klick('streicheln');

            await tierchenHandler.handleButton(interaction);

            expect(STREICHEL_ZEILEN.some(zeile => erste(interaction.update).content.endsWith(zeile))).toBe(true);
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

        expect(erste(eigene.update).content).toContain(TIERCHEN_REAKTIONEN.kellerassel[anlass][0]);
        expect(allgemein.some(zeile => erste(andere.update).content.endsWith(zeile))).toBe(true);
    });

    // Eine neue Art ohne Reaktionen (oder ein Tippfehler in der id) fiele sonst nie auf.
    it('kennt für jede Art eigene Reaktionen und keine für unbekannte', () => {
        expect(Object.keys(TIERCHEN_REAKTIONEN).sort()).toEqual(TIERCHEN_ARTEN.map(art => art.id).sort());
        for (const {futter, streicheln} of Object.values(TIERCHEN_REAKTIONEN)) {
            expect(futter.length).toBeGreaterThan(0);
            expect(streicheln.length).toBeGreaterThan(0);
        }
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
            expect(erste(interaction.update).content).toContain('\\*\\*Brun hilde\\*\\*');
            expect(erste(interaction.update).allowedMentions).toEqual({parse: []});
        });

        it('antwortet neu, wenn das Fenster nicht an einer Nachricht hing', async () => {
            const interaction = modal('Brunhilde', 'ich', {ausNachricht: false});

            await tierchenHandler.handleModal(interaction);

            expect(erste(interaction.reply).content).toContain('**Brunhilde**');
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
