import {describe, it, expect, vi} from 'vitest';

vi.mock('./sport.service.js', () => ({default: {getUserEntries: vi.fn()}}));

import sportService from './sport.service.js';
import {berechneGassi, holeGassi} from './gassi.service.js';
import {SportEntry} from '../types/sport.js';

const SEIT = new Date('2026-12-25T18:00:00').getTime();
const eintrag = (wann: string, kilometers: number, minutes?: number): SportEntry =>
    ({id: wann, userId: 'a', activity: 'laufen', kilometers, minutes, createdAt: new Date(wann).toISOString()});

describe('gassi.service', () => {
    it('zählt jeden Tag mit Sport als eine Runde, egal in welcher Einheit', () => {
        expect(berechneGassi([
            eintrag('2026-12-26T09:00:00', 5),
            eintrag('2026-12-26T10:00:00', 5),
            eintrag('2026-12-27T00:10:00', 0, 45),
            eintrag('2026-12-28T12:00:00', 2.5, 30),
        ], SEIT)).toEqual({runden: 3, kilometer: 12.5, minuten: 75});
    });

    it('zählt erst ab der Adoption', () => {
        expect(berechneGassi([eintrag('2026-12-25T17:59:00', 10)], SEIT)).toBeNull();
        expect(berechneGassi([eintrag('2026-12-25T17:59:00', 10), eintrag('2026-12-25T18:00:00', 3)], SEIT))
            .toEqual({runden: 1, kilometer: 3, minuten: 0});
    });

    it('ignoriert auf 0 korrigierte Einträge', () => {
        expect(berechneGassi([eintrag('2026-12-26T09:00:00', 0, 0)], SEIT)).toBeNull();
    });

    it('nimmt nur die Einträge der gefragten Person', async () => {
        vi.mocked(sportService.getUserEntries).mockResolvedValue([eintrag('2026-12-26T09:00:00', 4)]);

        expect(await holeGassi('a', SEIT)).toEqual({runden: 1, kilometer: 4, minuten: 0});
        expect(sportService.getUserEntries).toHaveBeenCalledWith('a');
    });
});
