import {describe, expect, it, vi} from 'vitest';

vi.mock('./redis.service.js', () => ({default: {get: vi.fn(), set: vi.fn(), delete: vi.fn()}}));

import redisService from './redis.service.js';
import service from './neuigkeiten.service.js';

describe('neuigkeitenService', () => {
    it('speichert und entfernt den Kanal', async () => {
        await service.setChannel('k1');
        expect(redisService.set).toHaveBeenCalledWith('NEUIGKEITEN:CHANNEL', 'k1');
        await service.removeChannel();
        expect(redisService.delete).toHaveBeenCalledWith('NEUIGKEITEN:CHANNEL');
    });

    it('setzt den Marker, null löscht ihn', async () => {
        await service.setLetzteVersion('1.2.3');
        expect(redisService.set).toHaveBeenCalledWith('NEUIGKEITEN:LETZTE_VERSION', '1.2.3');
        await service.setLetzteVersion(null);
        expect(redisService.delete).toHaveBeenCalledWith('NEUIGKEITEN:LETZTE_VERSION');
    });
});
