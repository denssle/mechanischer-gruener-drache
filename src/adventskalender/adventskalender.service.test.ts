import {describe, it, expect, vi} from 'vitest';

vi.mock('../services/redis.service.js', () => ({
    default: {
        getHashAll: vi.fn(),
        setHashField: vi.fn(),
        deleteHashField: vi.fn(),
        addToSet: vi.fn(),
        getSetMembers: vi.fn(),
        incrementSortedSet: vi.fn(),
        getSortedSetAll: vi.fn(),
    },
}));

import redisService from '../services/redis.service.js';
import adventskalenderService from './adventskalender.service.js';

describe('adventskalenderService', () => {
    it('liest und schreibt die Post-Zeiten je Türchen', async () => {
        vi.mocked(redisService.getHashAll).mockResolvedValue({'1': '1000', '3': '2000'});

        expect(await adventskalenderService.getPostZeiten(2026)).toEqual(new Map([[1, 1000], [3, 2000]]));
        await adventskalenderService.setPostZeit(2026, 4, 3000);

        expect(redisService.getHashAll).toHaveBeenCalledWith('ADVENTSKALENDER:2026:GEPOSTET');
        expect(redisService.setHashField).toHaveBeenCalledWith('ADVENTSKALENDER:2026:GEPOSTET', '4', '3000');
    });

    // Der Schlüssel steht auch im Logtext von tuerchenPost.gibMarkerFrei, zum Löschen von Hand.
    it('entfernt eine Post-Zeit wieder', async () => {
        await adventskalenderService.entfernePostZeit(2026, 4);
        expect(redisService.deleteHashField).toHaveBeenCalledWith('ADVENTSKALENDER:2026:GEPOSTET', '4');
    });

    it('vergibt einen Stern je Türchen nur einmal und liefert den neuen Stand', async () => {
        vi.mocked(redisService.addToSet).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
        vi.mocked(redisService.incrementSortedSet).mockResolvedValue(3);

        expect(await adventskalenderService.vergibStern(2026, 2, 'user-1')).toBe(3);
        expect(await adventskalenderService.vergibStern(2026, 2, 'user-1')).toBeNull();

        expect(redisService.addToSet).toHaveBeenCalledWith('ADVENTSKALENDER:2026:GESCHAFFT', '2:user-1');
        expect(redisService.incrementSortedSet).toHaveBeenCalledTimes(1);
        expect(redisService.incrementSortedSet).toHaveBeenCalledWith('ADVENTSKALENDER:2026:STERNE', 'user-1', 1);
    });

    // "2:" darf nicht auf "12:" oder "22:" passen.
    it('liefert, wer ein bestimmtes Türchen geschafft hat', async () => {
        vi.mocked(redisService.getSetMembers).mockResolvedValue(['2:a', '12:b', '2:c', '22:d']);

        expect(await adventskalenderService.getGeschafft(2026, 2)).toEqual(['a', 'c']);
    });

    it('markiert das Einlösen je Person und Jahr', async () => {
        vi.mocked(redisService.addToSet).mockResolvedValue(true);

        expect(await adventskalenderService.markiereEingeloest(2026, 'user-1')).toBe(true);
        expect(redisService.addToSet).toHaveBeenCalledWith('ADVENTSKALENDER:2026:EINGELOEST', 'user-1');
    });

    it('liefert die Sterne des Jahres, die meisten zuerst', async () => {
        vi.mocked(redisService.getSortedSetAll).mockResolvedValue([
            {value: 'wenig', score: 1}, {value: 'viel', score: 4},
        ] as any);

        expect(await adventskalenderService.getSterne(2027)).toEqual([
            {userId: 'viel', sterne: 4}, {userId: 'wenig', sterne: 1},
        ]);
        expect(redisService.getSortedSetAll).toHaveBeenCalledWith('ADVENTSKALENDER:2027:STERNE');
    });
});
