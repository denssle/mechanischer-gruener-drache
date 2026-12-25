import {describe, it, expect, vi} from 'vitest';

vi.mock('../handlers/tierchen.handler.js', () => ({
    default: {
        handleAnzeigen: vi.fn(),
        handleAlle: vi.fn(),
        handleHilfe: vi.fn(),
    }
}));

import tierchenHandler from '../handlers/tierchen.handler.js';
import tierchenCommand from './tierchen.command.js';

const subcommands = tierchenCommand.data.toJSON().options!.map(option => option.name);

describe('tierchen.command', () => {
    it('findet überhaupt Subcommands', () => {
        expect(subcommands).toHaveLength(3);
    });

    // Drift-Test: jeder definierte Subcommand muss im switch bei seiner Methode landen.
    it.each(subcommands)('leitet "%s" an die passende Handler-Methode weiter', async (name) => {
        const interaction = {options: {getSubcommand: () => name}} as any;
        const methode = `handle${name[0].toUpperCase()}${name.slice(1)}`;

        await tierchenCommand.execute(interaction);

        expect((tierchenHandler as any)[methode]).toHaveBeenCalledWith(interaction);
    });
});
