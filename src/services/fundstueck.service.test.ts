import {describe, it, expect, vi, afterEach} from 'vitest';
import {CHANCE_FUNDSTUECK, findeFundstueck, wuerfleFundstueck} from './fundstueck.service.js';
import {TIERCHEN_FUNDSTUECKE} from '../data/tierchenFundstuecke.js';

describe('fundstueck.service', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('bringt nur manchmal etwas mit', () => {
        const zufall = vi.spyOn(Math, 'random').mockReturnValue(CHANCE_FUNDSTUECK);
        expect(wuerfleFundstueck(null)).toBeNull();
        zufall.mockReturnValue(CHANCE_FUNDSTUECK - 0.01);
        expect(wuerfleFundstueck(null)).not.toBeNull();
    });

    it('bringt nie das Stück, das es schon hütet', () => {
        vi.spyOn(Math, 'random').mockReturnValue(0);
        const erstes = wuerfleFundstueck(null)!;
        expect(erstes).toBe(TIERCHEN_FUNDSTUECKE[0]);
        expect(wuerfleFundstueck(erstes.id)).toBe(TIERCHEN_FUNDSTUECKE[1]);
    });

    it('findet ein Stück über die ID und kommt mit unbekannten klar', () => {
        expect(findeFundstueck('knopf')?.name).toBe('einen Knopf');
        expect(findeFundstueck('abgeschafft')).toBeNull();
        expect(findeFundstueck(null)).toBeNull();
    });

    it('hat eindeutige IDs, Namen im Akkusativ und ganze Sätze', () => {
        expect(new Set(TIERCHEN_FUNDSTUECKE.map(s => s.id)).size).toBe(TIERCHEN_FUNDSTUECKE.length);
        for (const {name, geschichte} of TIERCHEN_FUNDSTUECKE) {
            expect(name).toMatch(/^(einen|eine|ein) .*[^.!?]$/);
            expect(geschichte).toMatch(/^[A-ZÄÖÜ].*[.!?“]$/);
        }
    });
});
