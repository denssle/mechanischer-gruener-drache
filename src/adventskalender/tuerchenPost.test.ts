import {describe, it, expect, vi, beforeEach} from 'vitest';

const kanal = vi.hoisted(() => ({
    type: 0,
    isSendable: vi.fn(() => true),
    send: vi.fn(async (_nachricht: {content: string, allowedMentions: unknown}) => ({})),
}));

vi.mock('../client.js', () => ({
    default: {
        channels: {fetch: vi.fn(async () => kanal)},
        guilds: {cache: {get: vi.fn(() => undefined)}},
    },
}));

vi.mock('../services/pingPong.service.js', () => ({default: {getKanal: vi.fn()}}));

vi.mock('./adventskalender.service.js', () => ({
    default: {
        getPostZeiten: vi.fn(),
        setPostZeit: vi.fn(),
        entfernePostZeit: vi.fn(),
        getGeschafft: vi.fn(),
        getSterne: vi.fn(),
        markiereEingeloest: vi.fn(),
    },
}));

vi.mock('../handlers/pingPong.handler.js', () => ({
    default: {schreibeGut: vi.fn(async (_userId: string, punkte: number) => 10 + punkte)},
}));

vi.mock('../services/anzeigename.service.js', () => ({
    holeAnzeigenamen: vi.fn(async (_guild: unknown, ids: string[]) => new Map(ids.map(id => [id, `Name${id}`]))),
}));

import pingPongService from '../services/pingPong.service.js';
import pingPongHandler from '../handlers/pingPong.handler.js';
import adventskalenderService from './adventskalender.service.js';
import {NACHHOL_STUNDE, tuerchenNummer} from './kalender.js';
import tuerchenPost from './tuerchenPost.js';

const um = (tag: number, stunde: number) => new Date(2026, 11, tag, stunde);
const gesendet = () => kanal.send.mock.calls[0][0].content;

// 2026: der 1. bis 4. Dezember sind Werktage (Aufgaben), der 5. ein Samstag (Regel).
describe('posteTuerchen', () => {
    beforeEach(() => {
        vi.mocked(pingPongService.getKanal).mockResolvedValue('kanal-1');
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map());
        vi.mocked(adventskalenderService.getGeschafft).mockResolvedValue([]);
        vi.mocked(adventskalenderService.getSterne).mockResolvedValue([{userId: '1', sterne: 2}]);
    });

    it('postet das Türchen ohne Ping und merkt sich die Zeit', async () => {
        const jetzt = um(2, 0);
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map([[1, um(1, 0).getTime()]]));

        await tuerchenPost.posteTuerchen(jetzt);

        expect(kanal.send).toHaveBeenCalledWith(expect.objectContaining({allowedMentions: {parse: []}}));
        expect(gesendet()).toContain('Türchen 2');
        expect(gesendet()).toContain('Name1 2');
        expect(adventskalenderService.setPostZeit).toHaveBeenCalledWith(2026, 2, jetzt.getTime());
    });

    // Seit 1.110.1 um Mitternacht, wenn die Regel bzw. Aufgabe des Tages zu gelten beginnt.
    it('postet gleich nach Mitternacht, außerhalb des Advents nichts', async () => {
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map([[1, um(1, 0).getTime()]]));
        await tuerchenPost.posteTuerchen(new Date(2026, 11, 2, 0, 0, 30));
        expect(gesendet()).toContain('Türchen 2');
        kanal.send.mockClear();

        await tuerchenPost.posteTuerchen(um(25, 12));
        await tuerchenPost.posteTuerchen(new Date(2026, 6, 1, 12));
        expect(kanal.send).not.toHaveBeenCalled();
    });

    it('postet jedes Türchen nur einmal', async () => {
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map([[2, 1]]));
        await tuerchenPost.posteTuerchen(um(2, 12));
        expect(kanal.send).not.toHaveBeenCalled();
    });

    // Fallback: wird der Kanal im Lauf des Tages gesetzt, soll das Türchen noch kommen.
    it('setzt ohne Kanal keinen Marker', async () => {
        vi.mocked(pingPongService.getKanal).mockResolvedValue(null);
        await tuerchenPost.posteTuerchen(um(2, 12));
        expect(kanal.send).not.toHaveBeenCalled();
        expect(adventskalenderService.setPostZeit).not.toHaveBeenCalled();
    });

    // Review 2026-12-06: fiel Redis zwischen Senden und Markieren aus, kam das Türchen doppelt.
    it('markiert vor dem Senden', async () => {
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map([[1, um(1, 0).getTime()]]));
        vi.mocked(adventskalenderService.setPostZeit).mockImplementationOnce(async () => {
            expect(kanal.send).not.toHaveBeenCalled();
        });
        await tuerchenPost.posteTuerchen(um(2, 12));
        expect(adventskalenderService.setPostZeit).toHaveBeenCalledTimes(1);
        expect(kanal.send).toHaveBeenCalledTimes(1);
    });

    it('sendet nicht, wenn sich das Türchen nicht markieren lässt', async () => {
        vi.mocked(adventskalenderService.setPostZeit).mockRejectedValueOnce(new Error('Redis weg'));
        await expect(tuerchenPost.posteTuerchen(um(2, 12))).rejects.toThrow('Redis weg');
        expect(kanal.send).not.toHaveBeenCalled();
    });

    // Fallback: der nächste Timer-Lauf versucht es erneut.
    it('gibt den Marker wieder frei, wenn das Senden scheitert', async () => {
        kanal.send.mockRejectedValueOnce(new Error('Discord weg'));
        await expect(tuerchenPost.posteTuerchen(um(2, 12))).rejects.toThrow('Discord weg');
        expect(adventskalenderService.entfernePostZeit).toHaveBeenCalledWith(2026, 2);
    });

    it('gibt beim Nachholen beide Marker frei, wenn das Senden scheitert', async () => {
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map([[1, um(1, 0).getTime()]]));
        kanal.send.mockRejectedValueOnce(new Error('Discord weg'));
        await expect(tuerchenPost.posteTuerchen(um(3, 0))).rejects.toThrow('Discord weg');
        expect(adventskalenderService.entfernePostZeit).toHaveBeenCalledWith(2026, 3);
        expect(adventskalenderService.entfernePostZeit).toHaveBeenCalledWith(2026, 2);
    });

    it('sagt im Log, was zu tun ist, wenn der Marker nach gescheitertem Senden hängen bleibt', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        kanal.send.mockRejectedValueOnce(new Error('Discord weg'));
        vi.mocked(adventskalenderService.entfernePostZeit).mockRejectedValueOnce(new Error('Redis weg'));

        // Der ursprüngliche Fehler geht weiter nach oben, nicht der beim Aufräumen.
        await expect(tuerchenPost.posteTuerchen(um(2, 12))).rejects.toThrow('Discord weg');
        expect(error).toHaveBeenCalledWith(expect.stringContaining('Feld 2 aus ADVENTSKALENDER:2026:GEPOSTET löschen'));
        error.mockRestore();
    });

    it('postet nicht in einen Kanal, in den man nicht schreiben kann', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        kanal.isSendable.mockReturnValueOnce(false);

        await tuerchenPost.posteTuerchen(um(2, 12));

        expect(kanal.send).not.toHaveBeenCalled();
        expect(adventskalenderService.setPostZeit).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('kein Kanal zum Schreiben'));
        warn.mockRestore();
    });

    it('holt ein ausgefallenes Aufgaben-Türchen nach und markiert es als heute gepostet', async () => {
        const jetzt = um(3, 0);
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map([[1, um(1, 0).getTime()]]));

        await tuerchenPost.posteTuerchen(jetzt);

        expect(gesendet()).toContain(`Nachgeholt: Türchen 2 ist gestern ausgefallen. Seine Aufgabe gilt heute noch: ${
            (tuerchenNummer(2026, 2) as {text: string}).text}`);
        expect(adventskalenderService.setPostZeit).toHaveBeenCalledWith(2026, 3, jetzt.getTime());
        expect(adventskalenderService.setPostZeit).toHaveBeenCalledWith(2026, 2, jetzt.getTime());
        // Ein ausgefallenes Türchen hat niemand geschafft, die Zeile wäre nur Lärm.
        expect(gesendet()).not.toContain('geschafft haben');
    });

    it('nennt eine verlängerte Aufgabe von gestern und wer sie geschafft hat', async () => {
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(
            new Map([[1, um(1, NACHHOL_STUNDE + 2).getTime()]]));
        vi.mocked(adventskalenderService.getGeschafft).mockResolvedValue(['7', '8']);

        await tuerchenPost.posteTuerchen(um(2, 0));

        expect(gesendet()).toContain('Türchen 1 gilt heute auch noch');
        expect(gesendet()).toContain('Türchen 1 geschafft haben bisher: Name7 und Name8.');
        expect(adventskalenderService.getGeschafft).toHaveBeenCalledWith(2026, 1);
    });

    it('sagt bei einem späten Post, dass die Aufgabe morgen noch gilt', async () => {
        vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map([[1, um(1, 0).getTime()]]));

        await tuerchenPost.posteTuerchen(um(2, NACHHOL_STUNDE + 3));

        expect(gesendet()).toContain('auch morgen noch');
    });

    describe('Sterne werden an Heiligabend zu Punkten', () => {
        beforeEach(() => {
            vi.mocked(adventskalenderService.getSterne).mockResolvedValue([
                {userId: 'a', sterne: 5}, {userId: 'b', sterne: 2},
            ]);
            vi.mocked(adventskalenderService.markiereEingeloest).mockResolvedValue(true);
        });

        it('schreibt jedem seine Sterne als Punkte gut und sagt es im Post', async () => {
            const log = vi.spyOn(console, 'log').mockImplementation(() => {});

            await tuerchenPost.posteTuerchen(um(24, 0));

            expect(pingPongHandler.schreibeGut).toHaveBeenCalledWith('a', 5);
            expect(pingPongHandler.schreibeGut).toHaveBeenCalledWith('b', 2);
            expect(adventskalenderService.markiereEingeloest).toHaveBeenCalledWith(2026, 'a');
            expect(log).toHaveBeenCalledWith('Adventskalender: 5 Sterne von a als Punkte gutgeschrieben, jetzt 15');
            expect(gesendet()).toContain('Jeder Stern ist jetzt ein Punkt in der Dezember-Season.');
            log.mockRestore();
        });

        // Ein wiederholter Lauf (Post gescheitert, Neustart) darf niemanden doppelt bedenken.
        it('überspringt, wer schon eingelöst hat', async () => {
            vi.mocked(adventskalenderService.markiereEingeloest).mockImplementation(async (_jahr, userId) => userId === 'b');

            await tuerchenPost.posteTuerchen(um(24, 0));

            expect(pingPongHandler.schreibeGut).toHaveBeenCalledTimes(1);
            expect(pingPongHandler.schreibeGut).toHaveBeenCalledWith('b', 2);
        });

        it('löst auch ohne Kanal ein', async () => {
            vi.mocked(pingPongService.getKanal).mockResolvedValue(null);

            await tuerchenPost.posteTuerchen(um(24, 0));

            expect(pingPongHandler.schreibeGut).toHaveBeenCalledTimes(2);
            expect(kanal.send).not.toHaveBeenCalled();
        });

        it('löst an anderen Tagen und nach dem Post nichts ein', async () => {
            await tuerchenPost.posteTuerchen(um(23, 23));
            vi.mocked(adventskalenderService.getPostZeiten).mockResolvedValue(new Map([[24, 1]]));
            await tuerchenPost.posteTuerchen(um(24, 12));

            expect(adventskalenderService.markiereEingeloest).not.toHaveBeenCalled();
        });
    });

    it('holt am 24. nichts mehr nach', async () => {
        await tuerchenPost.posteTuerchen(um(24, 0));

        expect(gesendet()).toContain('Endstand');
        expect(gesendet()).not.toContain('Nachgeholt');
        expect(adventskalenderService.setPostZeit).toHaveBeenCalledTimes(1);
    });
});
