import {describe, it, expect, vi, beforeEach} from 'vitest';

const fetchUser = vi.hoisted(() => vi.fn());
vi.mock('../client.js', () => ({default: {users: {fetch: fetchUser}}}));

import {DM_GESCHLOSSEN, sendeDm} from './dm.service.js';

describe('sendeDm', () => {
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');

    beforeEach(() => {
        warn.mockImplementation(() => {});
        error.mockImplementation(() => {});
    });

    it('schickt den Text an die Person und meldet Erfolg', async () => {
        const send = vi.fn().mockResolvedValue(undefined);
        fetchUser.mockResolvedValue({send});

        expect(await sendeDm('u1', 'Hallo', 'Test')).toBe(true);
        expect(fetchUser).toHaveBeenCalledWith('u1');
        expect(send).toHaveBeenCalledWith('Hallo');
    });

    // Geschlossene DMs sind Alltag: warn statt error, sonst landen sie im Fehler-Kanal.
    it('meldet geschlossene DMs als false und nur als Warnung', async () => {
        fetchUser.mockResolvedValue({
            send: vi.fn().mockRejectedValue(Object.assign(new Error('zu'), {code: DM_GESCHLOSSEN})),
        });

        expect(await sendeDm('u1', 'Hallo', 'Test')).toBe(false);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(error).not.toHaveBeenCalled();
    });

    it('meldet jeden anderen Fehler als false und als Fehler', async () => {
        fetchUser.mockRejectedValue(new Error('Netzwerk weg'));

        expect(await sendeDm('u1', 'Hallo', 'Test')).toBe(false);
        expect(error).toHaveBeenCalledTimes(1);
    });
});
