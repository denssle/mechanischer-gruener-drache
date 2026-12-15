import {readFileSync} from 'fs';
// Import aus dem gebauten dist/, wie config-vorschau.ts: Parser und Speicher sind damit dieselben wie im Bot.
import {liesSpielAusNachricht} from '../dist/services/pingPongNachricht.js';
import pingPongSpieleService from '../dist/services/pingPongSpiele.service.js';
import redisService from '../dist/services/redis.service.js';
import {formatTag} from '../dist/services/zeit.service.js';

// Einmaliger Import der Ping-Pong-Spiele vor dem Spielprotokoll, aus den Ergebnisnachrichten im
// Discord-Verlauf. Läuft auf dem Uberspace im Projektordner:
//   npm run import:pingpong                  Probelauf, schreibt nichts
//   npm run import:pingpong -- --schreiben   trägt ein
// Das npm-Skript baut dist-scripts/ erst, der Deploy liefert nur Quellcode und der Host baut nur dist/.
// Darf mehrfach laufen: vorhandene Spiele bleiben unangetastet. Gibt nur Zahlen aus, keine Inhalte.
// Details: docs/features/pingpong.md, Abschnitt "Jahresrückblick".

const SCHREIBEN = process.argv.includes('--schreiben');
const PVP_START = Date.parse('2026-07-10T22:00:00Z');
const START_ID = (BigInt(PVP_START) - 1420070400000n) << 22n;
const {BOT_TOKEN, GUILD_ID, CLIENT_ID} = JSON.parse(readFileSync('config.json', 'utf8')) as Record<string, string>;

interface Kanal {
    id: string;
    type: number;
    last_message_id?: string | null;
}

interface Nachricht {
    id: string;
    content: string;
    timestamp: string;
    edited_timestamp: string | null;
    author: {id: string};
    interaction?: {name: string, user: {id: string}};
}

const warte = (ms: number) => new Promise(fertig => setTimeout(fertig, ms));

async function hole<T>(pfad: string): Promise<T> {
    for (let versuch = 0; versuch < 6; versuch++) {
        const antwort = await fetch(`https://discord.com/api/v10${pfad}`, {headers: {Authorization: `Bot ${BOT_TOKEN}`}});
        if (antwort.status === 429) {
            const {retry_after} = await antwort.json() as {retry_after: number};
            await warte(retry_after * 1000 + 500);
            continue;
        }
        if (antwort.status >= 500) {
            await warte(2000);
            continue;
        }
        if (!antwort.ok) throw new Error(`Discord antwortet mit ${antwort.status}`);
        const daten = await antwort.json() as T;
        // Luft lassen: der laufende Bot benutzt dasselbe Token.
        if (Number(antwort.headers.get('x-ratelimit-remaining') ?? 9) <= 1) {
            await warte(Number(antwort.headers.get('x-ratelimit-reset-after') ?? 1) * 1000 + 100);
        }
        await warte(150);
        return daten;
    }
    throw new Error('Discord antwortet nach sechs Versuchen nicht');
}

async function holeKanaele(): Promise<Kanal[]> {
    const kanaele = await hole<Kanal[]>(`/guilds/${GUILD_ID}/channels`);
    const {threads} = await hole<{threads: Kanal[]}>(`/guilds/${GUILD_ID}/threads/active`);
    const alle = [...kanaele.filter(k => [0, 2, 5, 13].includes(k.type)), ...threads];
    for (const kanal of kanaele.filter(k => [0, 5, 15].includes(k.type))) {
        try {
            alle.push(...(await hole<{threads: Kanal[]}>(`/channels/${kanal.id}/threads/archived/public?limit=100`)).threads);
        } catch (error) {
            uebersprungeneKanaele++;
            console.warn('Archivierte Threads eines Kanals nicht lesbar:', error instanceof Error ? error.message : error);
        }
    }
    return [...new Map(alle.map(k => [k.id, k])).values()]
        .filter(k => k.last_message_id && BigInt(k.last_message_id) >= START_ID);
}

const jeMonat = new Map<string, number>();
let gefunden = 0;
let neu = 0;
let uebersprungeneKanaele = 0;

if (SCHREIBEN) await redisService.connect();
console.log(SCHREIBEN ? 'Import läuft ...' : 'Probelauf, es wird nichts geschrieben ...');

for (const kanal of await holeKanaele()) {
    let vor = '';
    for (;;) {
        let seite: Nachricht[];
        try {
            seite = await hole<Nachricht[]>(`/channels/${kanal.id}/messages?limit=100${vor && `&before=${vor}`}`);
        } catch (error) {
            uebersprungeneKanaele++;
            console.warn('Ein Kanal ist nicht (vollständig) lesbar:', error instanceof Error ? error.message : error);
            break;
        }
        for (const nachricht of seite) {
            if (BigInt(nachricht.id) < START_ID || nachricht.author.id !== CLIENT_ID) continue;
            const ansager = nachricht.interaction?.name === 'pingpong ansageduell' ? nachricht.interaction.user.id : null;
            const spiel = liesSpielAusNachricht(nachricht.content, ansager);
            if (!spiel) continue;

            // Das Ergebnis ist eine Bearbeitung der Herausforderung: gespielt wurde, als bearbeitet wurde.
            const zeit = Date.parse(nachricht.edited_timestamp ?? nachricht.timestamp);
            gefunden++;
            const monat = formatTag(new Date(zeit)).slice(0, 7);
            jeMonat.set(monat, (jeMonat.get(monat) ?? 0) + 1);
            if (SCHREIBEN && await pingPongSpieleService.trageNach(nachricht.id, {zeit, ...spiel})) neu++;
        }
        const aelteste = seite.at(-1)?.id;
        if (!aelteste || seite.length < 100 || BigInt(aelteste) < START_ID) break;
        vor = aelteste;
    }
}

for (const [monat, anzahl] of [...jeMonat].sort()) console.log(`${monat}: ${anzahl}`);
console.log(`Gefunden: ${gefunden}, neu eingetragen: ${neu}, nicht lesbare Kanäle: ${uebersprungeneKanaele}`);
// Gibt die Ankündigung für 2026 frei (pingPongRueckblickPost.handler.ts), aber nur nach vollständigem Import.
if (SCHREIBEN && gefunden > 0 && uebersprungeneKanaele === 0 && await pingPongSpieleService.getAngekuendigt() === null) {
    await pingPongSpieleService.setAngekuendigt(2025);
    console.log('Ankündigung des Jahresrückblicks freigegeben, der Bot postet sie in der nächsten Minute.');
}
process.exit(uebersprungeneKanaele > 0 ? 1 : 0);
