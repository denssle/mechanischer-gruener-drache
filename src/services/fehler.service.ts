import {DiscordAPIError, HTTPError} from 'discord.js';

// Kurzbeschreibung eines Fehlers fürs (persistierte) Log: Meldung plus Discord-Code und HTTP-Status,
// daran lässt sich ablesen, WAS schiefging (10007 = Mitglied unbekannt, 50001 = kein Zugriff, …).
// Bewusst nicht das ganze Fehlerobjekt: ein DiscordAPIError trägt den requestBody mit, also den
// Text, den der Bot gerade senden wollte - und der kann fremde Inhalte enthalten (siehe CLAUDE.md,
// Deployment: keine Nachrichteninhalte ins Log).
export function beschreibeFehler(error: unknown): string {
    if (error instanceof DiscordAPIError) {
        return `${error.message} (Discord-Code ${error.code}, HTTP ${error.status})`;
    }
    // Antworten ohne Discord-Fehlercode (503 & Co. bei Discord-Störungen) kommen als HTTPError und
    // tragen den requestBody ebenso mit.
    if (error instanceof HTTPError) {
        return `${error.message} (HTTP ${error.status})`;
    }
    if (error instanceof Error) {
        return error.message;
    }
    return String(error);
}

// Für console.error an Stellen, die auch echte Programmfehler fangen (Auffangnetze, catch-Blöcke der
// Button-Handler): ein DiscordAPIError oder HTTPError wird zur Kurzbeschreibung, alles andere bleibt das
// Fehlerobjekt - bei einem TypeError will man den Stacktrace in /config/logs sehen.
export function fehlerFuersLog(error: unknown): unknown {
    return error instanceof DiscordAPIError || error instanceof HTTPError ? beschreibeFehler(error) : error;
}

// Ob eine Ersatz-Antwort auf dieselbe Interaction noch Sinn hat. Nein bei 40060 (Discord hat schon
// eine Antwort angenommen, z.B. weil discord.js nach einem Timeout erneut gesendet hat, obwohl der
// erste Versuch angekommen war) und 10062 (Token abgelaufen): ein weiterer Versuch scheitert mit
// demselben Code und schreibt nur noch einen Stacktrace ins Log. Am 2026-12-05 so gewesen, drei
// Einträge für einen einzigen langsamen /pingpong doppel.
export const ANTWORT_VERBRAUCHT_CODES: readonly number[] = [40060, 10062];
export function istAntwortVerbraucht(error: unknown): boolean {
    return error instanceof DiscordAPIError && typeof error.code === 'number'
        && ANTWORT_VERBRAUCHT_CODES.includes(error.code);
}

// 40060: Discord hat für diese Interaction schon eine Antwort angenommen. Kommt das beim ersten
// eigenen Versuch, hat discord.js nach einem Timeout erneut gesendet und der erste Versuch war
// angekommen - die Antwort steht also, nur discord.js weiß es nicht (replied bleibt false).
export function istSchonBeantwortet(error: unknown): boolean {
    return error instanceof DiscordAPIError && error.code === 40060;
}

// Ein Aussetzer auf Discords Seite, nach dem sich eine Klick-Antwort lohnt, die nicht über die
// Interaction läuft (message.edit hat keine 3-Sekunden-Frist): 10062 (Klick kam zu spät an oder die
// Antwort zu spät durch), 5xx und Zeitüberschreitung (discord.js hat schon wiederholt). Bei 5xx und
// Timeout ist offen, ob die erste Antwort doch ankam; das Bearbeiten mit demselben Inhalt schadet nicht.
export function istDiscordAussetzer(error: unknown): boolean {
    if (error instanceof DiscordAPIError) return error.code === 10062;
    if (error instanceof HTTPError) return error.status >= 500;
    return error instanceof Error && error.name === 'AbortError';
}

// Für `.catch(...)` an Stellen, die einen Fehler bewusst nicht weiterreichen (Ersatz-Antwort nach
// einem schon geloggten Fehler, Kanal nicht abrufbar, …): der Ablauf geht mit `null` weiter, aber
// der Grund landet im Log, statt still zu verschwinden. `kontext` sagt, was nicht ging und was
// daraus folgt, z.B. "Geburtstagskanal 123 nicht abrufbar, Glückwunsch wird zurückgestellt".
export function warneUndWeiter(kontext: string): (error: unknown) => null {
    return (error: unknown) => {
        console.warn(`${kontext}: ${beschreibeFehler(error)}`);
        return null;
    };
}

// Wie warneUndWeiter, aber für Abrufe, die auch ohne Fehler leer zurückkommen können (discord.js'
// channels.fetch liefert dann null): beide Fälle landen im Log, jeweils mit eigenem Grund.
export async function holeOderWarne<T>(abruf: Promise<T | null>, kontext: string): Promise<T | null> {
    try {
        const wert = await abruf;
        if (wert === null) console.warn(`${kontext}: Discord lieferte nichts zurück`);
        return wert;
    } catch (error) {
        console.warn(`${kontext}: ${beschreibeFehler(error)}`);
        return null;
    }
}
