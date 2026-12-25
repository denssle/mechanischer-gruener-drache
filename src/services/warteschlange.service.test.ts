import {describe, expect, it} from 'vitest';
import {istBelegt, nacheinander} from './warteschlange.service.js';

describe('nacheinander', () => {
    it('lässt die zweite Aufgabe derselben Nachricht warten, eine andere Nachricht nicht', async () => {
        const ablauf: string[] = [];
        let weiter!: () => void;
        const erste = nacheinander('m1', async () => {
            await new Promise<void>(resolve => { weiter = resolve; });
            ablauf.push('erste');
        });
        const zweite = nacheinander('m1', async () => { ablauf.push('zweite'); });
        await nacheinander('m2', async () => { ablauf.push('andere'); });

        expect(ablauf).toEqual(['andere']);
        weiter();
        await Promise.all([erste, zweite]);
        expect(ablauf).toEqual(['andere', 'erste', 'zweite']);
    });

    it('macht nach einer gescheiterten Aufgabe weiter und meldet den Fehler nur ihrem Aufrufer', async () => {
        const erste = nacheinander('m1', async () => { throw new Error('kaputt'); });
        const zweite = nacheinander('m1', async () => 'ok');

        await expect(erste).rejects.toThrow('kaputt');
        await expect(zweite).resolves.toBe('ok');
    });
});

describe('istBelegt', () => {
    it('meldet eine Schlange nur, solange darin etwas läuft', async () => {
        expect(istBelegt('m1')).toBe(false);
        const lauf = nacheinander('m1', async () => undefined);
        expect(istBelegt('m1')).toBe(true);
        await lauf;
        expect(istBelegt('m1')).toBe(false);
    });
});
