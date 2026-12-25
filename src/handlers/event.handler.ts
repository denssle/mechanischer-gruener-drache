import {ChatInputCommandInteraction, MessageFlags} from 'discord.js';
import eventService from '../services/event.service.js';
import {CommunityEvent} from '../types/communityEvent.js';

// Parst "TT.MM.JJJJ" (+ optional "HH:MM") in einen Unix-Timestamp in ms. Gibt null bei
// ungültiger Eingabe zurück - inkl. Kalender-Validierung (z.B. 32.13. wird abgelehnt),
// weil new Date() sonst still auf den nächsten gültigen Tag normalisieren würde.
export function parseGermanDateTime(datum: string, uhrzeit: string | null): number | null {
    const dateMatch = datum.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!dateMatch) return null;

    let hours = 0;
    let minutes = 0;
    if (uhrzeit) {
        const timeMatch = uhrzeit.trim().match(/^(\d{1,2}):(\d{2})$/);
        if (!timeMatch) return null;
        hours = Number(timeMatch[1]);
        minutes = Number(timeMatch[2]);
        if (hours > 23 || minutes > 59) return null;
    }

    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const year = Number(dateMatch[3]);

    const date = new Date(year, month - 1, day, hours, minutes, 0, 0);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day
        || date.getHours() !== hours || date.getMinutes() !== minutes) {
        return null;
    }

    return date.getTime();
}

export function formatRemaining(diffMs: number): string {
    const totalMinutes = Math.floor(diffMs / 60000);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;

    const parts: string[] = [];
    if (days > 0) parts.push(`${days} ${days === 1 ? 'Tag' : 'Tage'}`);
    if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'Stunde' : 'Stunden'}`);
    // Minuten nur zeigen, wenn es keine Tage sind (sonst unnötig genau)
    if (minutes > 0 && days === 0) parts.push(`${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'}`);

    if (parts.length === 0) return 'weniger als eine Minute';
    if (parts.length === 1) return parts[0];
    return parts.slice(0, -1).join(', ') + ' und ' + parts[parts.length - 1];
}

// Spielerischer Fallback, wenn kein Event gesetzt ist - eine zufällige Variation von
// "noch viel zu lange", passend zur "Noch X"-Formulierung des echten Countdowns.
export const NO_EVENT_REPLIES = [
    'Noch **viel zu lange**.',
    'Noch **ewig** – am Horizont ist kein Termin in Sicht.',
    'Noch **unbestimmt lange** – die Sterne schweigen.',
    'Noch **gefühlt eine halbe Ewigkeit**.',
    'Noch **so lange, dass es sich nicht in Tagen messen lässt**.',
    'Noch **viel zu lange**. Geduld, junger Drache.',
    'Noch **viel zu lange** … und ehrlich gesagt danach noch etwas länger.',
    'Noch **eine kleine Unendlichkeit**.',
];

export function randomNoEventReply(): string {
    return NO_EVENT_REPLIES[Math.floor(Math.random() * NO_EVENT_REPLIES.length)];
}

// So viele weitere Events listet der Countdown unter "Danach" auf, der Rest wird nur gezählt.
export const MAX_WEITERE_EVENTS = 5;

function unixVon(event: CommunityEvent): number {
    return Math.floor(event.timestamp / 1000);
}

function heuteDaZeile(event: CommunityEvent): string {
    const text = event.title
        ? `**${event.title}** ist da – es ist so weit!`
        : 'Es ist so weit – das Event ist da!';
    return `${text} (Termin war <t:${unixVon(event)}:F>)`;
}

// Titel steht bewusst nicht in einer Präposition ("bis zum {titel}"), sondern nach einem
// Gedankenstrich - so umgeht man Artikel/Genus-Probleme (z.B. "die LAN-Party").
function countdownZeilen(event: CommunityEvent, jetzt: number): string {
    const titelTeil = event.title ? ` – **${event.title}**` : '';
    const unix = unixVon(event);
    return `Noch **${formatRemaining(event.timestamp - jetzt)}** bis zum nächsten Event${titelTeil}!\n` +
        `Termin: <t:${unix}:F> (<t:${unix}:R>)`;
}

function weitereEventsZeilen(weitere: CommunityEvent[]): string {
    const gezeigt = weitere.slice(0, MAX_WEITERE_EVENTS).map(event => {
        const unix = unixVon(event);
        return `- ${event.title ? `**${event.title}** – ` : ''}<t:${unix}:F> (<t:${unix}:R>)`;
    });
    const rest = weitere.length - gezeigt.length;
    if (rest > 0) gezeigt.push(`…und ${rest} ${rest === 1 ? 'weiteres' : 'weitere'}`);
    return `Danach:\n${gezeigt.join('\n')}`;
}

// Baut die Countdown-Antwort: erst alles, was heute schon begonnen hat ("es ist so weit"), dann der
// Countdown zum nächsten anstehenden Event, darunter die weiteren. null = kein Event.
export function baueCountdown(events: CommunityEvent[], jetzt: number): string | null {
    if (events.length === 0) return null;
    const heuteDa = events.filter(event => event.timestamp <= jetzt);
    const kommend = events.filter(event => event.timestamp > jetzt);

    const bloecke = heuteDa.map(heuteDaZeile);
    if (kommend.length > 0) bloecke.push(countdownZeilen(kommend[0], jetzt));
    if (kommend.length > 1) bloecke.push(weitereEventsZeilen(kommend.slice(1)));
    return bloecke.join('\n\n');
}

class EventHandler {
    async handleCountdown(interaction: ChatInputCommandInteraction) {
        const jetzt = Date.now();
        const text = baueCountdown(await eventService.getEvents(jetzt), jetzt);
        if (!text) {
            return interaction.reply(randomNoEventReply());
        }
        // Die Titel sind Freitext von /config: kein Ping daraus, auch wenn sie von Admins kommen.
        return interaction.reply({content: text, allowedMentions: {parse: []}});
    }

    async handleHilfe(interaction: ChatInputCommandInteraction) {
        return interaction.reply({
            content:
                `**Event-Befehle**\n\n` +
                `**/event countdown** – Zeigt, wie lange es noch bis zum nächsten Event dauert, und was danach kommt\n` +
                `**/event hilfe** – Zeigt diese Übersicht`,
            flags: MessageFlags.Ephemeral,
        });
    }
}

export default new EventHandler();
