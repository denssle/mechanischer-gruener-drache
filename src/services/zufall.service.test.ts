import {describe, it, expect} from 'vitest';
import {waehleZufaellig} from './zufall.service.js';

describe('waehleZufaellig', () => {
    it('liefert nie zweimal hintereinander dieselbe Zeile', () => {
        const liste = ['a', 'b', 'c'];
        let vorher = waehleZufaellig(liste);
        for (let i = 0; i < 200; i++) {
            const jetzt = waehleZufaellig(liste);
            expect(liste).toContain(jetzt);
            expect(jetzt).not.toBe(vorher);
            vorher = jetzt;
        }
    });

    it('trifft jeden Eintrag einmal, auch den letzten', () => {
        // Der Index-Sprung über den zuletzt gewählten darf den letzten Eintrag nicht aushungern.
        const liste = ['a', 'b', 'c', 'd'];
        const gesehen = new Set<string>();
        for (let i = 0; i < 500; i++) gesehen.add(waehleZufaellig(liste));
        expect(gesehen).toEqual(new Set(liste));
    });

    it('kommt mit einem einzigen Eintrag aus', () => {
        const liste = ['nur'];
        expect(waehleZufaellig(liste)).toBe('nur');
        expect(waehleZufaellig(liste)).toBe('nur');
    });
});
