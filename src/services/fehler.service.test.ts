import {describe, it, expect, vi, afterEach} from 'vitest';
import {DiscordAPIError, HTTPError, RESTJSONErrorCodes} from 'discord.js';
import {
    beschreibeFehler, fehlerFuersLog, holeOderWarne, istAntwortVerbraucht, istDiscordAussetzer, istSchonBeantwortet,
    warneUndWeiter,
} from './fehler.service.js';

function discordFehler(code: number, message: string, inhalt: string): DiscordAPIError {
    return new DiscordAPIError(
        {code, message}, code, 404, 'PATCH', 'https://discord.com/api/v10/x',
        {files: undefined, body: {content: inhalt}});
}

describe('beschreibeFehler', () => {
    it('nennt bei Discord-Fehlern Meldung, Code und HTTP-Status', () => {
        const text = beschreibeFehler(discordFehler(RESTJSONErrorCodes.UnknownMember, 'Unknown Member', 'egal'));

        expect(text).toContain('Unknown Member');
        expect(text).toContain(`Discord-Code ${RESTJSONErrorCodes.UnknownMember}`);
        expect(text).toContain('HTTP 404');
    });

    // Der requestBody trägt den Text, den der Bot senden wollte - der gehört nicht ins Log.
    it('lässt den Inhalt der gescheiterten Anfrage weg', () => {
        const text = beschreibeFehler(discordFehler(50001, 'Missing Access', 'geheimer Nachrichtentext'));

        expect(text).not.toContain('geheimer Nachrichtentext');
    });

    it('nimmt bei normalen Fehlern die Meldung und kommt mit Nicht-Fehlern klar', () => {
        expect(beschreibeFehler(new Error('kaputt'))).toBe('kaputt');
        expect(beschreibeFehler('roh')).toBe('roh');
    });
});

describe('fehlerFuersLog', () => {
    it('macht aus einem Discord-Fehler die Kurzbeschreibung ohne Anfrageinhalt', () => {
        const fuersLog = fehlerFuersLog(discordFehler(10062, 'Unknown interaction', 'geheimer Nachrichtentext'));

        expect(fuersLog).toBe('Unknown interaction (Discord-Code 10062, HTTP 404)');
    });

    // 2026-12-05: Discords 503 kam als HTTPError und landete samt Stacktrace und requestBody im Log.
    it('kürzt auch einen HTTPError ohne Discord-Code', () => {
        const fehler = new HTTPError(503, 'Service Unavailable', 'POST', 'https://discord.com/api/v10/x',
            {files: [], body: {content: 'geheimer Nachrichtentext'}});

        expect(fehlerFuersLog(fehler)).toBe('Service Unavailable (HTTP 503)');
        expect(beschreibeFehler(fehler)).not.toContain('geheim');
    });

    // Ein Programmfehler soll mit Stacktrace im Log landen, sonst sucht man ihn blind.
    it('lässt jeden anderen Fehler unverändert', () => {
        const fehler = new TypeError('x is undefined');

        expect(fehlerFuersLog(fehler)).toBe(fehler);
    });
});

describe('warneUndWeiter', () => {
    afterEach(() => vi.restoreAllMocks());

    it('schreibt Kontext und Grund ins Log und liefert null', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const ergebnis = await Promise.reject(new Error('weg'))
            .catch(warneUndWeiter('Kanal 123 nicht abrufbar'));

        expect(ergebnis).toBeNull();
        expect(warn).toHaveBeenCalledWith('Kanal 123 nicht abrufbar: weg');
    });
});

describe('holeOderWarne', () => {
    afterEach(() => vi.restoreAllMocks());

    it('reicht einen gefundenen Wert ohne Logzeile durch', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        expect(await holeOderWarne(Promise.resolve('kanal'), 'Kanal 1')).toBe('kanal');
        expect(warn).not.toHaveBeenCalled();
    });

    it('meldet einen leeren Abruf mit eigenem Grund', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        expect(await holeOderWarne(Promise.resolve(null), 'Kanal 1')).toBeNull();
        expect(warn).toHaveBeenCalledWith('Kanal 1: Discord lieferte nichts zurück');
    });

    it('meldet einen gescheiterten Abruf mit dem Fehler als Grund', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        expect(await holeOderWarne(Promise.reject(discordFehler(50001, 'Missing Access', 'x')), 'Kanal 1')).toBeNull();
        expect(warn).toHaveBeenCalledWith('Kanal 1: Missing Access (Discord-Code 50001, HTTP 404)');
    });
});

describe('istAntwortVerbraucht', () => {
    it.each([
        [RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged, 'Interaction has already been acknowledged.'],
        [RESTJSONErrorCodes.UnknownInteraction, 'Unknown interaction'],
    ])('erkennt Discord-Code %s', (code, meldung) => {
        expect(istAntwortVerbraucht(discordFehler(code, meldung, 'egal'))).toBe(true);
    });

    it('lässt andere Fehler durch, dort lohnt die Ersatz-Antwort', () => {
        expect(istAntwortVerbraucht(discordFehler(50001, 'Missing Access', 'egal'))).toBe(false);
        expect(istAntwortVerbraucht(new Error('Redis kaputt'))).toBe(false);
        expect(istAntwortVerbraucht(undefined)).toBe(false);
    });
});

describe('istDiscordAussetzer / istSchonBeantwortet', () => {
    const http = (status: number) => new HTTPError(status, 'x', 'POST', 'x', {});

    it('erkennt die Aussetzer, nach denen sich das direkte Bearbeiten lohnt', () => {
        expect(istDiscordAussetzer(discordFehler(RESTJSONErrorCodes.UnknownInteraction, 'Unknown interaction', ''))).toBe(true);
        expect(istDiscordAussetzer(http(503))).toBe(true);
        expect(istDiscordAussetzer(Object.assign(new Error('aborted'), {name: 'AbortError'}))).toBe(true);
    });

    it('lässt Fehler durch, die beim direkten Bearbeiten genauso kämen', () => {
        expect(istDiscordAussetzer(discordFehler(50013, 'Missing Permissions', ''))).toBe(false);
        expect(istDiscordAussetzer(http(400))).toBe(false);
        expect(istDiscordAussetzer(new Error('Redis kaputt'))).toBe(false);
    });

    it('erkennt 40060 als schon beantwortet, sonst nichts', () => {
        expect(istSchonBeantwortet(discordFehler(RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged, 'x', ''))).toBe(true);
        expect(istSchonBeantwortet(discordFehler(RESTJSONErrorCodes.UnknownInteraction, 'x', ''))).toBe(false);
    });
});
