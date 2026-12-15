import {describe, it, expect, vi} from 'vitest';

vi.mock('../handlers/tierchen.handler.js', () => ({
    MAX_SPITZNAME: 32,
    default: {
        handleFinden: vi.fn(),
        handleTaufen: vi.fn(),
        handleFuettern: vi.fn(),
        handleStreicheln: vi.fn(),
        handleAnzeigen: vi.fn(),
        handleHilfe: vi.fn(),
    }
}));

import tierchenHandler from '../handlers/tierchen.handler.js';
import tierchenCommand from './tierchen.command.js';

const subcommands = tierchenCommand.data.toJSON().options!.map(option => option.name);

describe('tierchen.command', () => {
    it('findet überhaupt Subcommands', () => {
        expect(subcommands).toHaveLength(6);
    });

    // Drift-Test: jeder definierte Subcommand muss im switch bei seiner Methode landen.
    it.each(subcommands)('leitet "%s" an die passende Handler-Methode weiter', async (name) => {
        const interaction = {options: {getSubcommand: () => name}} as any;
        const methode = `handle${name[0].toUpperCase()}${name.slice(1)}`;

        await tierchenCommand.execute(interaction);

        expect((tierchenHandler as any)[methode]).toHaveBeenCalledWith(interaction);
    });
});
