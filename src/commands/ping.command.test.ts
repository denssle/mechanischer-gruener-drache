import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../handlers/pingPong.handler.js', () => ({
    default: {
        handleHerausfordern: vi.fn(),
        handleAnsageduell: vi.fn(),
        handleTaktikduell: vi.fn(),
        handleRundlauf: vi.fn(),
        handleRundlaeufe: vi.fn(),
        handleDoppel: vi.fn(),
        handlePingPongHighscore: vi.fn(),
        handleSerienrekorde: vi.fn(),
        handlePechstraehnen: vi.fn(),
        handleErfolge: vi.fn(),
        handleHilfe: vi.fn(),
    }
}));

vi.mock('../handlers/pingPongSeason.handler.js', () => ({
    default: {handleRuhmeshalle: vi.fn()}
}));

vi.mock('../handlers/pingPongRueckblick.handler.js', () => ({
    default: {handleRueckblick: vi.fn()}
}));

import pingPongRueckblickHandler from '../handlers/pingPongRueckblick.handler.js';
import pingPongHandler from '../handlers/pingPong.handler.js';
import pingPongSeasonHandler from '../handlers/pingPongSeason.handler.js';
import pingCommand from './ping.command.js';

const mockInteraction = (subcommand: string) => ({
    options: { getSubcommand: vi.fn().mockReturnValue(subcommand) },
} as any);

describe('ping.command', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        ['herausfordern', 'handleHerausfordern'],
        ['ansageduell', 'handleAnsageduell'],
        ['taktikduell', 'handleTaktikduell'],
        ['rundlauf', 'handleRundlauf'],
        ['rundlaeufe', 'handleRundlaeufe'],
        ['doppel', 'handleDoppel'],
        ['bestenliste', 'handlePingPongHighscore'],
        ['serienrekorde', 'handleSerienrekorde'],
        ['pechstraehnen', 'handlePechstraehnen'],
        ['erfolge', 'handleErfolge'],
        ['hilfe', 'handleHilfe'],
    ] as const)('leitet Subcommand "%s" an pingPongHandler.%s weiter', async (subcommand, method) => {
        const interaction = mockInteraction(subcommand);

        await pingCommand.execute(interaction);

        expect(pingPongHandler[method]).toHaveBeenCalledWith(interaction);
    });

    it('leitet Subcommand "ruhmeshalle" an den Season-Handler weiter', async () => {
        const interaction = mockInteraction('ruhmeshalle');

        await pingCommand.execute(interaction);

        expect(pingPongSeasonHandler.handleRuhmeshalle).toHaveBeenCalledWith(interaction);
    });

    it('leitet Subcommand "rueckblick" an den Rückblick-Handler weiter', async () => {
        const interaction = mockInteraction('rueckblick');

        await pingCommand.execute(interaction);

        expect(pingPongRueckblickHandler.handleRueckblick).toHaveBeenCalledWith(interaction);
    });

    it('tut nichts bei einem unbekannten Subcommand', async () => {
        await pingCommand.execute(mockInteraction('nicht-existent'));

        expect(pingPongHandler.handleHerausfordern).not.toHaveBeenCalled();
        expect(pingPongHandler.handleAnsageduell).not.toHaveBeenCalled();
        expect(pingPongHandler.handleTaktikduell).not.toHaveBeenCalled();
        expect(pingPongHandler.handleRundlauf).not.toHaveBeenCalled();
        expect(pingPongHandler.handleDoppel).not.toHaveBeenCalled();
        expect(pingPongHandler.handlePingPongHighscore).not.toHaveBeenCalled();
        expect(pingPongHandler.handleSerienrekorde).not.toHaveBeenCalled();
        expect(pingPongHandler.handlePechstraehnen).not.toHaveBeenCalled();
        expect(pingPongHandler.handleErfolge).not.toHaveBeenCalled();
        expect(pingPongSeasonHandler.handleRuhmeshalle).not.toHaveBeenCalled();
        expect(pingPongHandler.handleHilfe).not.toHaveBeenCalled();
    });

    it('registriert alle im SlashCommandBuilder definierten Subcommands auch im Dispatch', () => {
        const definedSubcommands = pingCommand.data.options.map((option) => option.toJSON().name);

        expect(definedSubcommands.sort()).toEqual(['ansageduell', 'bestenliste', 'doppel', 'erfolge', 'herausfordern', 'hilfe', 'pechstraehnen', 'rueckblick', 'ruhmeshalle', 'rundlaeufe', 'rundlauf', 'serienrekorde', 'taktikduell']);
    });
});
