import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('./redis.service.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
        hashFieldExists: vi.fn(async () => false),
        setHashField: vi.fn(),
        getHashAll: vi.fn(),
        setSortedSet: vi.fn(),
        getSortedSet: vi.fn(),
        incrementSortedSet: vi.fn(),
        addToSet: vi.fn(async () => true),
        getSetMembers: vi.fn(async () => []),
    },
    REDIS_KEYS: {PING_PONG: 'PING_PONG'}
}));

import redisService from './redis.service.js';
import pingPongService, {PING_PONG_KEYS} from './pingPong.service.js';

describe('pingPongService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // Legacy-Format: eine Änderung würde alle bestehenden Punktestände verwaisen lassen.
    it('haelt die Key-Formate des laufenden Spielbetriebs fest', () => {
        expect(PING_PONG_KEYS.score('user-1')).toBe('user-1PING_PONG');
        expect(PING_PONG_KEYS.highscore).toBe('PING_PONG');
        expect(PING_PONG_KEYS.cooldown('user-1')).toBe('PING_PONG:COOLDOWN:user-1');
        expect(PING_PONG_KEYS.serie('user-1')).toBe('PING_PONG:SERIE:user-1');
        expect(PING_PONG_KEYS.rekord('user-1')).toBe('PING_PONG:REKORD:user-1');
        expect(PING_PONG_KEYS.pechstraehne('user-1')).toBe('PING_PONG:PECHSTRAEHNE:user-1');
        expect(PING_PONG_KEYS.pechRekord('user-1')).toBe('PING_PONG:PECHREKORD:user-1');
    });

    it('liest und schreibt den Monatsmarker', async () => {
        vi.mocked(redisService.get).mockResolvedValue('2026-06');
        expect(await pingPongService.getLastSeason()).toBe('2026-06');
        expect(redisService.get).toHaveBeenCalledWith('PING_PONG:LAST_SEASON');

        await pingPongService.setLastSeason('2026-07');
        expect(redisService.set).toHaveBeenCalledWith('PING_PONG:LAST_SEASON', '2026-07');
    });

    it('setzt, liest und entfernt die Champion-Rolle', async () => {
        vi.mocked(redisService.get).mockResolvedValue('rolle-1');
        expect(await pingPongService.getChampionRole()).toBe('rolle-1');
        expect(redisService.get).toHaveBeenCalledWith('PING_PONG:CHAMPION_ROLE');

        await pingPongService.setChampionRole('rolle-1');
        expect(redisService.set).toHaveBeenCalledWith('PING_PONG:CHAMPION_ROLE', 'rolle-1');

        await pingPongService.removeChampionRole();
        expect(redisService.delete).toHaveBeenCalledWith('PING_PONG:CHAMPION_ROLE');
    });

    it('speichert einen Ruhmeshallen-Eintrag als JSON unter dem Monat', async () => {
        vi.mocked(redisService.hashFieldExists).mockResolvedValue(false);

        await expect(pingPongService.addRuhmeshalleEintrag('2026-06', 'user-1', 12)).resolves.toBe(true);
        expect(redisService.setHashField).toHaveBeenCalledWith(
            'PING_PONG:RUHMESHALLE', '2026-06', JSON.stringify({userId: 'user-1', punkte: 12})
        );
    });

    // Schutz gegen eine zweite Abrechnung desselben Monats (Abbruch zwischen Eintrag und Reset):
    // sonst wuerde der echte Champion still durch einen Uebriggebliebenen ersetzt.
    it('ueberschreibt einen bestehenden Monat nicht', async () => {
        vi.mocked(redisService.hashFieldExists).mockResolvedValue(true);

        await expect(pingPongService.addRuhmeshalleEintrag('2026-06', 'anderer', 1)).resolves.toBe(false);
        expect(redisService.setHashField).not.toHaveBeenCalled();
    });

    it('gibt die Ruhmeshalle absteigend nach Monat zurück', async () => {
        vi.mocked(redisService.getHashAll).mockResolvedValue({
            '2026-05': JSON.stringify({userId: 'user-2', punkte: 9}),
            '2026-06': JSON.stringify({userId: 'user-1', punkte: 12}),
            '2025-12': JSON.stringify({userId: 'user-3', punkte: 4}),
        });

        expect(await pingPongService.getRuhmeshalle()).toEqual([
            {monat: '2026-06', userId: 'user-1', punkte: 12},
            {monat: '2026-05', userId: 'user-2', punkte: 9},
            {monat: '2025-12', userId: 'user-3', punkte: 4},
        ]);
    });

    // Ein kaputter Wert darf die Ruhmeshalle nicht mitreißen (Muster getAlle() im Geburtstags-Service).
    it('überspringt unlesbare Einträge, statt sie durchzureichen', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.mocked(redisService.getHashAll).mockResolvedValue({
            '2026-06': JSON.stringify({userId: 'user-1', punkte: 12}),
            '2026-05': 'kein json',
            '2026-04': JSON.stringify({punkte: 3}),
        });

        expect(await pingPongService.getRuhmeshalle()).toEqual([
            {monat: '2026-06', userId: 'user-1', punkte: 12},
        ]);
        expect(warn).toHaveBeenCalledTimes(2);
        warn.mockRestore();
    });

    it('kommt mit einer leeren Ruhmeshalle klar', async () => {
        vi.mocked(redisService.getHashAll).mockResolvedValue({});
        expect(await pingPongService.getRuhmeshalle()).toEqual([]);
    });

    describe('Serien-Rekord-Rangliste', () => {
        // zAdd (setzen), nicht zIncrBy: der Rekord IST der Wert und wird nicht aufsummiert -
        // sonst stünde nach dem zweiten Schreiben die Summe beider Serien in der Liste.
        it('setzt den Rekord, statt ihn aufzusummieren', async () => {
            await pingPongService.setRekordBestenliste('user-1', 6);

            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG:REKORD_HIGHSCORE', 'user-1', 6);
            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });

        it('liest die Rangliste aus dem eigenen Sorted Set', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([{value: 'user-1', score: 6}] as any);

            expect(await pingPongService.getRekordBestenliste()).toEqual([{value: 'user-1', score: 6}]);
            expect(redisService.getSortedSet).toHaveBeenCalledWith('PING_PONG:REKORD_HIGHSCORE');
        });
    });

    describe('Pechsträhnen-Rangliste', () => {
        it('setzt den Rekord, statt ihn aufzusummieren', async () => {
            await pingPongService.setPechRekordBestenliste('user-1', 5);

            expect(redisService.setSortedSet).toHaveBeenCalledWith('PING_PONG:PECHREKORD_HIGHSCORE', 'user-1', 5);
            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });

        it('liest die Rangliste aus dem eigenen Sorted Set', async () => {
            vi.mocked(redisService.getSortedSet).mockResolvedValue([{value: 'user-1', score: 5}] as any);

            expect(await pingPongService.getPechRekordBestenliste()).toEqual([{value: 'user-1', score: 5}]);
            expect(redisService.getSortedSet).toHaveBeenCalledWith('PING_PONG:PECHREKORD_HIGHSCORE');
        });
    });

    describe('Ping-Pong-Kanal', () => {
        it('liest, setzt und entfernt den Ping-Pong-Kanal', async () => {
            vi.mocked(redisService.get).mockResolvedValue('kanal-1');
            expect(await pingPongService.getKanal()).toBe('kanal-1');
            await pingPongService.setKanal('kanal-2');
            await pingPongService.removeKanal();

            expect(redisService.get).toHaveBeenCalledWith('PING_PONG:KANAL');
            expect(redisService.set).toHaveBeenCalledWith('PING_PONG:KANAL', 'kanal-2');
            expect(redisService.delete).toHaveBeenCalledWith('PING_PONG:KANAL');
        });
    });

    // Die Keys sind ein Format in Redis: wer sie ändert, lässt alle freigeschalteten Erfolge verwaisen.
    describe('Erfolge', () => {
        it('liest und schaltet frei im Set der Person', async () => {
            vi.mocked(redisService.getSetMembers).mockResolvedValueOnce(['serie-3']);

            expect(await pingPongService.getErfolge('111')).toEqual(['serie-3']);
            expect(await pingPongService.schalteErfolgFrei('111', 'zu-null')).toBe(true);

            expect(redisService.getSetMembers).toHaveBeenCalledWith('PING_PONG:ERFOLGE:111');
            expect(redisService.addToSet).toHaveBeenCalledWith('PING_PONG:ERFOLGE:111', 'zu-null');
        });

        it('merkt sich Taktik-Siege und liefert alle bisherigen', async () => {
            vi.mocked(redisService.getSetMembers).mockResolvedValueOnce(['lupfer', 'konter']);

            expect(await pingPongService.merkeTaktikSieg('111', 'konter')).toEqual(['lupfer', 'konter']);
            expect(redisService.addToSet).toHaveBeenCalledWith('PING_PONG:TAKTIKSIEGE:111', 'konter');
        });
    });
});
