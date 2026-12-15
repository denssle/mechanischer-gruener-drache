import {beforeEach, describe, expect, it, vi} from 'vitest';

vi.mock('./redis.service.js', () => ({
    default: {setHashField: vi.fn(), setHashFieldIfAbsent: vi.fn(), getHashAll: vi.fn()},
}));

import redisService from './redis.service.js';
import pingPongSpieleService, {PingPongSpiel} from './pingPongSpiele.service.js';

const spiel = (zeit: Date): PingPongSpiel =>
    ({zeit: zeit.getTime(), art: 'duell', sieger: ['1'], verlierer: ['2'], satz: {sieger: 3, verlierer: 1}});

describe('pingPongSpieleService', () => {
    beforeEach(() => {
        vi.mocked(redisService.getHashAll).mockResolvedValue({});
    });

    it('legt ein Spiel unter seinem Jahr und der Nachrichten-ID ab', async () => {
        const s = spiel(new Date(2026, 11, 31, 23, 59));
        await pingPongSpieleService.merke('m1', s);
        expect(redisService.setHashField).toHaveBeenCalledWith('PING_PONG:SPIELE:2026', 'm1', JSON.stringify(s));
    });

    it('trennt die Jahre nach lokaler Zeit', async () => {
        await pingPongSpieleService.merke('m1', spiel(new Date(2027, 0, 1, 0, 1)));
        expect(redisService.setHashField).toHaveBeenCalledWith('PING_PONG:SPIELE:2027', 'm1', expect.any(String));
    });

    it('überschreibt beim Nachtragen nichts', async () => {
        vi.mocked(redisService.setHashFieldIfAbsent).mockResolvedValue(false);
        expect(await pingPongSpieleService.trageNach('m1', spiel(new Date(2026, 7, 1)))).toBe(false);
        expect(redisService.setHashField).not.toHaveBeenCalled();
    });

    it('liefert die Spiele nach Zeit sortiert und überspringt Unlesbares', async () => {
        const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const frueh = spiel(new Date(2026, 7, 1));
        const spaet = spiel(new Date(2026, 8, 1));
        vi.mocked(redisService.getHashAll).mockResolvedValue({
            b: JSON.stringify(spaet), kaputt: '{', leer: '{}', a: JSON.stringify(frueh),
        });
        expect(await pingPongSpieleService.getSpiele(2026)).toEqual([frueh, spaet]);
        expect(warnung).toHaveBeenCalledTimes(2);
        warnung.mockRestore();
    });
});
