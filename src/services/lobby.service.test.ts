import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import lobbyService, {STAND_GILT_MS} from './lobby.service.js';

describe('lobbyService', () => {
    beforeEach(() => lobbyService.vergissAlles());
    afterEach(() => vi.useRealTimers());

    describe('nacheinander', () => {
        it('lässt die zweite Aufgabe derselben Nachricht warten, eine andere Nachricht nicht', async () => {
            const ablauf: string[] = [];
            let weiter!: () => void;
            const erste = lobbyService.nacheinander('m1', async () => {
                await new Promise<void>(resolve => { weiter = resolve; });
                ablauf.push('erste');
            });
            const zweite = lobbyService.nacheinander('m1', async () => { ablauf.push('zweite'); });
            await lobbyService.nacheinander('m2', async () => { ablauf.push('andere'); });

            expect(ablauf).toEqual(['andere']);
            weiter();
            await Promise.all([erste, zweite]);
            expect(ablauf).toEqual(['andere', 'erste', 'zweite']);
        });

        it('macht nach einer gescheiterten Aufgabe weiter und meldet den Fehler nur ihrem Aufrufer', async () => {
            const erste = lobbyService.nacheinander('m1', async () => { throw new Error('kaputt'); });
            const zweite = lobbyService.nacheinander('m1', async () => 'ok');

            await expect(erste).rejects.toThrow('kaputt');
            await expect(zweite).resolves.toBe('ok');
        });
    });

    describe('holeStand', () => {
        it('nimmt ohne gemerkten Stand den Text der Nachricht', () => {
            expect(lobbyService.holeStand({id: 'm1', content: 'alt'})).toEqual({content: 'alt', offen: true});
        });

        it('zieht den gemerkten Stand der Kopie aus dem Klick vor, bis er abläuft', () => {
            vi.useFakeTimers();
            lobbyService.merkeStand('m1', {content: 'neu', offen: false});

            expect(lobbyService.holeStand({id: 'm1', content: 'alt'})).toEqual({content: 'neu', offen: false});
            vi.advanceTimersByTime(STAND_GILT_MS + 1);
            expect(lobbyService.holeStand({id: 'm1', content: 'alt'})).toEqual({content: 'alt', offen: true});
        });
    });
});
