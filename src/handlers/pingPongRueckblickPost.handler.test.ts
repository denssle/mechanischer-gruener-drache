import {beforeEach, describe, expect, it, vi} from 'vitest';

const kanal = vi.hoisted(() => ({send: vi.fn()}));
vi.mock('../services/pingPongKanal.service.js', () => ({holePingPongKanal: vi.fn()}));
vi.mock('../services/pingPongSpiele.service.js', () => ({
    default: {getAngekuendigt: vi.fn(), setAngekuendigt: vi.fn(), getSpiele: vi.fn()},
}));
vi.mock('../services/sport.service.js', () => ({default: {}}));
vi.mock('./pingPong.handler.js', () => ({meldeBefehlsFehler: vi.fn()}));
vi.mock('../services/anzeigename.service.js', () => ({UNBEKANNTER_NAME: 'unbekannt', holeAnzeigenamen: vi.fn()}));

import {RUECKBLICK_ANKUENDIGUNGEN} from '../data/pingpongRueckblickTexte.js';
import {holePingPongKanal} from '../services/pingPongKanal.service.js';
import spiele from '../services/pingPongSpiele.service.js';
import handler from './pingPongRueckblickPost.handler.js';

describe('kuendigeAn', () => {
    beforeEach(() => {
        kanal.send.mockResolvedValue({});
        vi.mocked(holePingPongKanal).mockResolvedValue(kanal as any);
        vi.mocked(spiele.getAngekuendigt).mockResolvedValue(2026);
        vi.mocked(spiele.setAngekuendigt).mockResolvedValue(undefined);
        vi.mocked(spiele.getSpiele).mockResolvedValue([{} as any]);
    });

    it.each([
        ['am Vortag', new Date(2027, 11, 11, 23), 0],
        ['am Stichtag vor zwölf', new Date(2027, 11, 12, 11, 59), 0],
        ['am Stichtag um zwölf', new Date(2027, 11, 12, 12), 1],
        ['nachgeholt früh am nächsten Tag', new Date(2027, 11, 13, 3), 1],
        ['nachgeholt im neuen Jahr', new Date(2028, 1, 1), 1],
    ])('%s', async (_name, jetzt, anzahl) => {
        await handler.kuendigeAn(jetzt);
        expect(kanal.send).toHaveBeenCalledTimes(anzahl);
        if (anzahl) {
            expect(spiele.setAngekuendigt).toHaveBeenCalledWith(2027);
            expect(kanal.send.mock.calls[0][0]).toMatchObject({
                content: expect.stringContaining('2027'), allowedMentions: {parse: []},
            });
        }
    });

    it('postet jedes Jahr nur einmal', async () => {
        vi.mocked(spiele.getAngekuendigt).mockResolvedValue(2027);
        await handler.kuendigeAn(new Date(2027, 11, 20));
        expect(kanal.send).not.toHaveBeenCalled();
    });

    it('wartet 2026 auf den Import und postet danach', async () => {
        vi.mocked(spiele.getAngekuendigt).mockResolvedValue(null);
        await handler.kuendigeAn(new Date(2026, 11, 15));
        expect(kanal.send).not.toHaveBeenCalled();

        vi.mocked(spiele.getAngekuendigt).mockResolvedValue(2025);
        await handler.kuendigeAn(new Date(2026, 11, 15));
        expect(kanal.send).toHaveBeenCalledTimes(1);
    });

    it('hängt in späteren Jahren nicht am Import', async () => {
        vi.mocked(spiele.getAngekuendigt).mockResolvedValue(null);
        await handler.kuendigeAn(new Date(2027, 11, 15));
        expect(kanal.send).toHaveBeenCalledTimes(1);
    });

    it('setzt ohne Kanal oder ohne Spiele keinen Marker', async () => {
        vi.mocked(holePingPongKanal).mockResolvedValueOnce(null);
        await handler.kuendigeAn(new Date(2027, 11, 15));
        vi.mocked(spiele.getSpiele).mockResolvedValue([]);
        await handler.kuendigeAn(new Date(2027, 11, 15));
        expect(spiele.setAngekuendigt).not.toHaveBeenCalled();
    });

    it('gibt den Marker frei, wenn das Senden scheitert', async () => {
        kanal.send.mockRejectedValue(new Error('Discord weg'));
        await expect(handler.kuendigeAn(new Date(2027, 11, 15))).rejects.toThrow('Discord weg');
        expect(spiele.setAngekuendigt).toHaveBeenLastCalledWith(2026);
    });

    it('nennt in jeder Fassung Jahr und Befehl', () => {
        for (const text of RUECKBLICK_ANKUENDIGUNGEN) {
            expect(text(2031)).toContain('2031');
            expect(text(2031)).toContain('`/pingpong rueckblick`');
        }
    });
});
