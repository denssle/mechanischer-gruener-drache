import { describe, it, expect, vi } from 'vitest';

vi.mock('../handlers/teamWahl.handler.js', () => ({
    default: {
        handlePosten: vi.fn(),
    }
}));

import teamWahlHandler from '../handlers/teamWahl.handler.js';
import teamwahlCommand from './teamwahl.command.js';

describe('teamwahl.command', () => {
    it('leitet execute an teamWahlHandler.handlePosten weiter', async () => {
        const interaction = {} as any;

        await teamwahlCommand.execute(interaction);

        expect(teamWahlHandler.handlePosten).toHaveBeenCalledWith(interaction);
    });
});
