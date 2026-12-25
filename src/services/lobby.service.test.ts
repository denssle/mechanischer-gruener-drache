import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import lobbyService, {STAND_GILT_MS} from './lobby.service.js';

describe('lobbyService', () => {
    beforeEach(() => lobbyService.vergissAlles());
    afterEach(() => vi.useRealTimers());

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

        it('kennt nach einer gescheiterten Bearbeitung keinen Stand mehr, bis wieder einer gemerkt wird', () => {
            lobbyService.merkeStand('m1', {content: 'alt', offen: true});
            lobbyService.merkeUnklar('m1');
            expect(lobbyService.holeStand({id: 'm1', content: 'kopie'})).toBeNull();

            lobbyService.merkeStand('m1', {content: 'neu', offen: true});
            expect(lobbyService.holeStand({id: 'm1', content: 'kopie'})).toEqual({content: 'neu', offen: true});
        });
    });
});
