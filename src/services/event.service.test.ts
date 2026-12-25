import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./redis.service.js', () => ({
    default: {
        get: vi.fn(),
        delete: vi.fn(),
        setHashField: vi.fn(),
        setHashFieldIfAbsent: vi.fn(),
        getHashAll: vi.fn(),
        deleteHashField: vi.fn(),
    }
}));

import redisService from './redis.service.js';
import eventService, { tagesbeginn } from './event.service.js';

describe('EventService', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(redisService.get).mockResolvedValue(null);
        vi.mocked(redisService.getHashAll).mockResolvedValue({});
    });

    it('legt ein Event mit Titel unter einer neuen ID im Hash an', async () => {
        const id = await eventService.addEvent(1700000000000, 'LAN-Party');

        expect(id).toMatch(/^[0-9a-f-]{36}$/);
        expect(redisService.setHashField).toHaveBeenCalledWith(
            'EVENT:ALLE', id, JSON.stringify({ timestamp: 1700000000000, title: 'LAN-Party' })
        );
    });

    it('legt ein Event ohne Titel ohne title-Feld an', async () => {
        const id = await eventService.addEvent(1700000000000);

        expect(redisService.setHashField).toHaveBeenCalledWith('EVENT:ALLE', id, JSON.stringify({ timestamp: 1700000000000 }));
    });

    it('vergibt für jedes Event eine eigene ID', async () => {
        const a = await eventService.addEvent(1);
        const b = await eventService.addEvent(1);
        expect(a).not.toBe(b);
    });

    it('liefert die Events aufsteigend nach Termin', async () => {
        const jetzt = new Date(2026, 11, 21, 12, 0).getTime();
        vi.mocked(redisService.getHashAll).mockResolvedValue({
            b: JSON.stringify({ timestamp: jetzt + 2 * 86400000, title: 'Später' }),
            a: JSON.stringify({ timestamp: jetzt + 86400000 }),
        });

        expect(await eventService.getEvents(jetzt)).toEqual([
            { id: 'a', timestamp: jetzt + 86400000 },
            { id: 'b', timestamp: jetzt + 2 * 86400000, title: 'Später' },
        ]);
    });

    it('behält Events von heute, auch wenn die Uhrzeit schon vorbei ist', async () => {
        const jetzt = new Date(2026, 11, 21, 23, 0).getTime();
        const heuteFrueh = new Date(2026, 11, 21, 0, 0).getTime();
        vi.mocked(redisService.getHashAll).mockResolvedValue({ a: JSON.stringify({ timestamp: heuteFrueh }) });

        expect(await eventService.getEvents(jetzt)).toEqual([{ id: 'a', timestamp: heuteFrueh }]);
        expect(redisService.deleteHashField).not.toHaveBeenCalled();
    });

    it('löscht Events von gestern und früher', async () => {
        const jetzt = new Date(2026, 11, 21, 0, 5).getTime();
        const gesternAbend = new Date(2026, 11, 20, 23, 59).getTime();
        vi.mocked(redisService.getHashAll).mockResolvedValue({ alt: JSON.stringify({ timestamp: gesternAbend }) });

        expect(await eventService.getEvents(jetzt)).toEqual([]);
        expect(redisService.deleteHashField).toHaveBeenCalledWith('EVENT:ALLE', 'alt');
    });

    it('überspringt kaputte Einträge, statt zu werfen', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.mocked(redisService.getHashAll).mockResolvedValue({ kaputt: 'kein json' });

        expect(await eventService.getEvents()).toEqual([]);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('kaputt'));
    });

    it('überspringt gültiges JSON ohne brauchbaren Timestamp, statt zu werfen', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const jetzt = new Date(2026, 11, 21, 12, 0).getTime();
        vi.mocked(redisService.getHashAll).mockResolvedValue({
            nullwert: 'null',
            zahl: '42',
            ohne: JSON.stringify({ title: 'Ohne Termin' }),
            text: JSON.stringify({ timestamp: 'morgen' }),
            gut: JSON.stringify({ timestamp: jetzt + 86400000, title: 'Gut' }),
        });

        expect(await eventService.getEvents(jetzt)).toEqual([{ id: 'gut', timestamp: jetzt + 86400000, title: 'Gut' }]);
        expect(warn).toHaveBeenCalledTimes(4);
    });

    it('übernimmt das alte Einzel-Event aus EVENT:NEXT und löscht den alten Key', async () => {
        const alt = JSON.stringify({ timestamp: 1700000000000, title: 'X' });
        vi.mocked(redisService.get).mockResolvedValue(alt);

        await eventService.getEvents(1600000000000);

        expect(redisService.get).toHaveBeenCalledWith('EVENT:NEXT');
        expect(redisService.setHashFieldIfAbsent).toHaveBeenCalledWith('EVENT:ALLE', 'alt', alt);
        expect(redisService.delete).toHaveBeenCalledWith('EVENT:NEXT');
    });

    it('fasst ohne altes Einzel-Event nichts an', async () => {
        await eventService.getEvents();

        expect(redisService.setHashFieldIfAbsent).not.toHaveBeenCalled();
        expect(redisService.delete).not.toHaveBeenCalled();
    });

    it('entfernt ein Event über seine ID', async () => {
        await eventService.removeEvent('abc');

        expect(redisService.deleteHashField).toHaveBeenCalledWith('EVENT:ALLE', 'abc');
    });

    it('tagesbeginn liefert Mitternacht des Tages', () => {
        expect(tagesbeginn(new Date(2026, 11, 21, 15, 30).getTime())).toBe(new Date(2026, 11, 21).getTime());
    });
});
