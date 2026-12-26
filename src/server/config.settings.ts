import {ChannelType, TextChannel} from 'discord.js';
import {SportMilestone} from '../types/sport.js';
import client from '../client.js';
import config from '../../config.json' with {type: 'json'};
import twitchUserService from '../services/twitch.user.service.js';
import sportService from '../services/sport.service.js';
import sportHandler from '../handlers/sport.handler.js';
import loggingService from '../services/logging.service.js';
import greetingService from '../services/greeting.service.js';
import geburtstagService from '../services/geburtstag.service.js';
import drachenService from '../services/drachen.service.js';
import rollenhinweisService from '../services/rollenhinweis.service.js';
import fehlerMeldungService from '../services/fehlerMeldung.service.js';
import neuigkeitenService from '../services/neuigkeiten.service.js';
import eventService from '../services/event.service.js';
import pingPongService from '../services/pingPong.service.js';
import bashService, {BashAenderung, parseIsoDatum} from '../services/bash.service.js';
import blahajService from '../services/blahaj.service.js';
import teamService, {TEAMS, TeamId} from '../services/team.service.js';
import {ableiteEmoji, GRUSS_EMOJIS} from '../handlers/greeting.handler.js';
import {EMOJI_SHORTCODES} from '../data/emoji-shortcodes.js';

// Sammelt die auf /config bearbeitbaren Admin-Einstellungen als strukturierte Daten fuers
// Web-Rendering. Jedes Feld traegt seinen aktuellen Wert UND seinen Zustand (siehe FeldStatus) -
// bis 2026-07-26 gab es dafuer zusaetzlich eine read-only-Tabelle (sammleEinstellungen), die
// dieselben Werte ein zweites Mal aus Redis las; der Zustand steht jetzt am jeweiligen Formular.
// client wird nur in Funktionskoerpern benutzt (Zirkular-Import-Falle, wie config.router.ts).

// 'ok' = gesetzt und abrufbar, 'warnung' = gesetzt, aber der Kanal/die Rolle existiert nicht (mehr)
// bzw. der Bot kommt nicht dran, 'leer' = nicht gesetzt.
export type FeldStatus = 'ok' | 'warnung' | 'leer';

export interface KanalOption {
    id: string;
    name: string;
    // Nur bei Foren, Sprach- und Stage-Kanälen gesetzt (siehe ART_HINWEIS).
    art?: string;
}

// Sortierschluessel: fuehrende Nicht-Buchstaben/-Zahlen (v.a. Emojis, Symbole, Bindestriche)
// ignorieren. Viele Discord-Kanaele beginnen mit einem Emoji ("🎮-gaming"), das sonst die
// alphabetische Ordnung nach dem eigentlichen Namen zerstoert. Der Anzeigename bleibt unveraendert.
function sortierschluessel(name: string): string {
    return name.replace(/^[^\p{L}\p{N}]+/u, '');
}

// Alle beschreibbaren Text-/Announcement-Kanäle des Servers - Grundlage fuers Auswahl-Dropdown
// (statt Kanal-IDs abtippen zu lassen) UND fuer die Validierung beim Speichern. Announcement-Kanäle
// sind mit drin, weil dort ebenfalls gepostet werden kann (analog addChannelTypes bei /twitch).
export function holeTextKanaele(): KanalOption[] {
    return kanaeleDerArten([ChannelType.GuildText, ChannelType.GuildAnnouncement]);
}

function kanaeleDerArten(arten: ChannelType[]): KanalOption[] {
    const guild = client.guilds.cache.get(config.GUILD_ID);
    if (!guild) {
        return [];
    }
    return guild.channels.cache
        .filter(kanal => arten.includes(kanal.type))
        .map(kanal => {
            const art = ART_HINWEIS[kanal.type];
            return art ? {id: kanal.id, name: kanal.name, art} : {id: kanal.id, name: kanal.name};
        })
        .sort((a, b) => sortierschluessel(a.name).localeCompare(sortierschluessel(b.name), 'de'));
}

// Kurzer Zusatz im Dropdown für Kanäle, die keine gewöhnlichen Textkanäle sind - sonst stehen
// "#ernstes" (Forum) und "#ernstes" (Textkanal) ununterscheidbar untereinander.
const ART_HINWEIS: Partial<Record<ChannelType, string>> = {
    [ChannelType.GuildForum]: 'Forum',
    [ChannelType.GuildVoice]: 'Sprachkanal',
    [ChannelType.GuildStageVoice]: 'Stage',
};

// Wo der Blåhaj still sein kann: überall, wo Leute schreiben. Weiter gefasst als holeTextKanaele,
// denn dort POSTET der Bot, hier hört er nur zu. Foren zählen über ihre Beiträge (das sind Threads,
// der Handler prüft deren Elternkanal), Sprach- und Stage-Kanäle haben einen eigenen Text-Chat.
export function holeStillbareKanaele(): KanalOption[] {
    return kanaeleDerArten([
        ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum,
        ChannelType.GuildVoice, ChannelType.GuildStageVoice,
    ]);
}

export function istStillbarerKanal(kanalId: string): boolean {
    return holeStillbareKanaele().some(kanal => kanal.id === kanalId);
}

// Serverseitige Validierung: nur eine ID aus der bekannten Kanalliste wird akzeptiert. Damit kann
// ueber das Formular kein beliebiger Wert (fremder Kanal, Unsinn) in Redis landen.
export function istGueltigerTextKanal(kanalId: string): boolean {
    return holeTextKanaele().some(kanal => kanal.id === kanalId);
}

// Datengetriebene Liste der ueber /config bearbeitbaren Kanal-Einstellungen. Jede traegt ihren
// Redis-Getter/-Setter - so kommt ein neues Kanal-Feld mit einer Zeile dazu, ohne neue Route/Handler.
// `schluessel` ist die Form-/Routen-Kennung (nur [a-z-], landet im hidden field "feld").
interface KanalService {
    label: string;
    lade: () => Promise<string | null>;
    speichere: (kanalId: string) => Promise<void>;
    // Nur wo "aus" ein gültiger Zustand ist. Das Formular bietet dann eine leere Option an.
    entferne?: () => Promise<void>;
}

const KANAL_SERVICES: Record<string, KanalService> = {
    'protokoll': {
        label: 'Protokoll-Kanal',
        lade: () => loggingService.getLogChannel(),
        speichere: (id) => loggingService.setLogChannel(id),
    },
    'fehler-kanal': {
        label: 'Kanal für Bot-Fehler',
        lade: () => fehlerMeldungService.getChannel(),
        speichere: (id) => fehlerMeldungService.setChannel(id),
    },
    'twitch-kanal': {
        label: 'Twitch-Benachrichtigungskanal',
        lade: () => twitchUserService.getNotificationChannel(),
        speichere: (id) => twitchUserService.setNotificationChannel(id),
    },
    'sport-kanal': {
        label: 'Sport-Ankündigungskanal',
        lade: () => sportService.getAnnouncementChannel(),
        speichere: (id) => sportService.setAnnouncementChannel(id),
    },
    'morgengruss-kanal': {
        label: 'Morgengruß-Kanal',
        lade: () => greetingService.getChannel(),
        speichere: (id) => greetingService.setChannel(id),
    },
    'geburtstag-kanal': {
        label: 'Geburtstagskanal',
        lade: () => geburtstagService.getChannel(),
        speichere: (id) => geburtstagService.setChannel(id),
    },
    'spielwelt-kanal': {
        label: 'Spielwelt-Ankündigungskanal',
        lade: () => drachenService.getChannel(),
        speichere: (id) => drachenService.setChannel(id),
    },
    'rollenhinweis-kanal': {
        label: 'Rollenhinweis-Kanal',
        lade: () => rollenhinweisService.getChannel(),
        speichere: (id) => rollenhinweisService.setChannel(id),
    },
    'rollenhinweis-rollenkanal': {
        label: 'Kanal mit dem Rollen-Button',
        lade: () => rollenhinweisService.getRollenKanal(),
        speichere: (id) => rollenhinweisService.setRollenKanal(id),
    },
    'rollenhinweis-willkommen': {
        label: 'Kanal für den Willkommensgruß',
        lade: () => rollenhinweisService.getWillkommensKanal(),
        speichere: (id) => rollenhinweisService.setWillkommensKanal(id),
        entferne: () => rollenhinweisService.removeWillkommensKanal(),
    },
    'pingpong-kanal': {
        label: 'Ping-Pong-Kanal',
        lade: () => pingPongService.getKanal(),
        speichere: (id) => pingPongService.setKanal(id),
        entferne: () => pingPongService.removeKanal(),
    },
    'neuigkeiten-kanal': {
        label: 'Neuigkeiten-Kanal',
        lade: () => neuigkeitenService.getChannel(),
        speichere: (id) => neuigkeitenService.setChannel(id),
        entferne: () => neuigkeitenService.removeChannel(),
    },
};

export interface KanalFeld {
    schluessel: string;
    label: string;
    aktuelleId: string | null;
    status: FeldStatus;
    abschaltbar?: boolean;
}

export function istKanalFeld(schluessel: string): boolean {
    return Object.prototype.hasOwnProperty.call(KANAL_SERVICES, schluessel);
}

// Jedes Feld inkl. aktuell gesetzter Kanal-ID (rohe ID fuer die Vorauswahl im Dropdown) und
// Zustand. Der Abruf-Check (client.channels.fetch) faengt geloeschte Kanaele bzw. fehlenden Zugriff
// ab - ohne ihn wuerde das Dropdown eine tote ID einfach nicht wiederfinden und stillschweigend
// irgendetwas anderes anzeigen. Alle Felder parallel: sie haengen nicht voneinander ab.
export async function ladeKanalFelder(): Promise<KanalFeld[]> {
    return Promise.all(Object.entries(KANAL_SERVICES).map(async ([schluessel, service]) => {
        const aktuelleId = await service.lade();
        return {
            schluessel,
            label: service.label,
            aktuelleId,
            status: await kanalStatus(aktuelleId),
            abschaltbar: service.entferne !== undefined,
        };
    }));
}

async function kanalStatus(channelId: string | null): Promise<FeldStatus> {
    if (!channelId) {
        return 'leer';
    }
    const channel = await client.channels.fetch(channelId).catch(() => null) as TextChannel | null;
    return channel ? 'ok' : 'warnung';
}

export async function speichereKanal(schluessel: string, kanalId: string): Promise<void> {
    await KANAL_SERVICES[schluessel].speichere(kanalId);
}

// false = dieses Feld lässt sich nicht abschalten, der Aufrufer meldet dann einen Eingabefehler.
export async function entferneKanal(schluessel: string): Promise<boolean> {
    const entferne = KANAL_SERVICES[schluessel].entferne;
    if (!entferne) return false;
    await entferne();
    return true;
}

export interface RollenOption {
    id: string;
    name: string;
}

// Alle Rollen des Servers ausser @everyone (id === guild.id) - fuers Rollen-Dropdown UND als
// Whitelist. Alphabetisch (Emoji-tolerant wie bei den Kanaelen), nicht nach Hierarchie - im
// Dropdown ist alphabetisch leichter zu finden.
export function holeRollen(): RollenOption[] {
    const guild = client.guilds.cache.get(config.GUILD_ID);
    if (!guild) {
        return [];
    }
    return guild.roles.cache
        .filter(rolle => rolle.id !== guild.id)
        .map(rolle => ({id: rolle.id, name: rolle.name}))
        .sort((a, b) => sortierschluessel(a.name).localeCompare(sortierschluessel(b.name), 'de'));
}

export function istGueltigeRolle(rolleId: string): boolean {
    return holeRollen().some(rolle => rolle.id === rolleId);
}

// Datengetrieben wie KANAL_SERVICES: eine neue Rollen-Einstellung ist eine Zeile, keine neue
// Route/Handler. Alle Rollen sind optional (leerer Wert = entfernen), deshalb hat `speichere`
// hier `string | null` statt eines eigenen Entfernen-Pfads.
interface RollenService {
    label: string;
    lade: () => Promise<string | null>;
    speichere: (rolleId: string | null) => Promise<void>;
}

const ROLLEN_SERVICES: Record<string, RollenService> = {
    'twitch-rolle': {
        label: 'Twitch-Benachrichtigungsrolle',
        lade: () => twitchUserService.getNotificationRole(),
        speichere: (id) => id === null
            ? twitchUserService.removeNotificationRole()
            : twitchUserService.setNotificationRole(id),
    },
    'pingpong-champion': {
        label: 'Champion-Rolle',
        lade: () => pingPongService.getChampionRole(),
        speichere: (id) => id === null
            ? pingPongService.removeChampionRole()
            : pingPongService.setChampionRole(id),
    },
    'rollenhinweis-hauptrolle': {
        label: 'Hauptrolle',
        lade: () => rollenhinweisService.getHauptrolle(),
        speichere: (id) => id === null
            ? rollenhinweisService.removeHauptrolle()
            : rollenhinweisService.setHauptrolle(id),
    },
    // Je Team eine Zeile, Schlüssel team-feuer usw. (die Meldungen im Router hängen daran).
    ...Object.fromEntries(TEAMS.map(team => [`team-${team.id}`, {
        label: `Team ${team.name}`,
        lade: () => teamService.getRolle(team.id),
        speichere: (id: string | null) => id === null
            ? teamService.removeRolle(team.id)
            : teamService.setRolle(team.id, id),
    }])),
};

export interface RollenFeld {
    schluessel: string;
    label: string;
    aktuelleId: string | null;
    status: FeldStatus;
}

export function istRollenFeld(schluessel: string): boolean {
    return Object.prototype.hasOwnProperty.call(ROLLEN_SERVICES, schluessel);
}

// Rohe ID (fuer die Vorauswahl im Dropdown) plus Zustand. Die Rollen sind optional, "nicht gesetzt"
// ist also kein Mangel - 'warnung' meint hier: gesetzt, aber die Rolle gibt es nicht mehr.
export async function ladeRollenFelder(): Promise<RollenFeld[]> {
    const guild = client.guilds.cache.get(config.GUILD_ID);
    return Promise.all(Object.entries(ROLLEN_SERVICES).map(async ([schluessel, service]) => {
        const aktuelleId = await service.lade();
        const status: FeldStatus = !aktuelleId
            ? 'leer'
            : guild?.roles.cache.get(aktuelleId) ? 'ok' : 'warnung';
        return {schluessel, label: service.label, aktuelleId, status};
    }));
}

// null = Rolle entfernen (alle Rollen sind optional). Sonst setzen.
export async function speichereRolle(schluessel: string, rolleId: string | null): Promise<void> {
    await ROLLEN_SERVICES[schluessel].speichere(rolleId);
}

// Ein Event, wie die Config-Seite es zeigt: Datum/Uhrzeit schon lokal formatiert (Host = Europe/Berlin).
export interface EventEintrag {
    id: string;
    datum: string;   // TT.MM.JJJJ
    uhrzeit: string; // HH:MM, '' bei Mitternacht (Formular: "ohne Uhrzeit wird Mitternacht angenommen")
    titel: string;
}

function pad2(n: number): string {
    return String(n).padStart(2, '0');
}

// Alle Events ab heute, aufsteigend - getEvents räumt Vergangenes dabei schon weg.
export async function holeEvents(): Promise<EventEintrag[]> {
    const events = await eventService.getEvents();
    return events.map(event => {
        const d = new Date(event.timestamp);
        const mitternacht = d.getHours() === 0 && d.getMinutes() === 0;
        return {
            id: event.id,
            datum: `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`,
            uhrzeit: mitternacht ? '' : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
            titel: event.title ?? '',
        };
    });
}

export async function fuegeEventHinzu(timestamp: number, titel: string | undefined): Promise<void> {
    await eventService.addEvent(timestamp, titel);
}

export async function entferneEvent(id: string): Promise<void> {
    await eventService.removeEvent(id);
}

export interface MitgliedOption {
    id: string;
    name: string;
    // Aktueller Kilometerstand - wird im Dropdown mit angezeigt, damit ein Admin sieht, was er
    // überschreibt (setKilometer ist nicht rückgängig zu machen, siehe holeMitglieder).
    kilometer: number;
}

// Server-Mitglieder (ohne Bots), roh - ohne Redis-Zugriff. Dient als Whitelist beim Speichern;
// alle Mitglieder sind seit dem Start gecacht (loadAllMembers, GuildMembers-Intent).
// Alphabetisch nach Anzeigename (Emoji-tolerant).
function guildMitglieder(): {id: string; name: string}[] {
    const guild = client.guilds.cache.get(config.GUILD_ID);
    if (!guild) {
        return [];
    }
    return guild.members.cache
        .filter(member => !member.user.bot)
        .map(member => ({id: member.id, name: member.displayName}))
        .sort((a, b) => sortierschluessel(a.name).localeCompare(sortierschluessel(b.name), 'de'));
}

// Dieselbe Liste fürs Dropdown, angereichert um den aktuellen Kilometerstand (ein Redis-Read für
// alle zusammen). Wer nichts eingetragen hat, steht mit 0 da.
export async function holeMitglieder(): Promise<MitgliedOption[]> {
    const kilometer = await sportService.getAlleKilometer();
    return guildMitglieder().map(member => ({...member, kilometer: kilometer[member.id] ?? 0}));
}

export function istGueltigesMitglied(userId: string): boolean {
    return guildMitglieder().some(member => member.id === userId);
}

// Die drei summen-ERHÖHENDEN Sport-Aktionen stoßen danach die Meilenstein-Prüfung an - genau wie
// die User-Aktionen im sport.handler. Vor der /config-Migration hing das an den (inzwischen
// entfernten) Admin-Commands; ohne den Aufruf hier bliebe eine überschrittene Schwelle liegen, bis
// zufällig jemand anders etwas einträgt. announceReachedMilestones fängt eigene Fehler ab und darf
// das Speichern deshalb nicht nachträglich scheitern lassen.
export async function speichereKilometer(userId: string, kilometer: number): Promise<void> {
    await sportService.setKilometer(userId, kilometer);
    await sportHandler.announceReachedMilestones();
}

export async function holeLegacyKilometer(): Promise<number> {
    return sportService.getLegacyKilometer();
}

export async function addiereLegacyKilometer(kilometer: number): Promise<void> {
    await sportService.addLegacyKilometer(kilometer);
    await sportHandler.announceReachedMilestones();
}

// 0 entfernt die Bestandskilometer ganz (siehe sportService.setLegacyKilometer). Die
// Meilenstein-Prüfung läuft auch hier: Setzen kann die Summe erhöhen. Verkleinert sie sich, kann
// checkAndMarkReachedMilestones nichts auslösen (es meldet nur erreichte, noch nicht angekündigte).
export async function setzeLegacyKilometer(kilometer: number): Promise<void> {
    await sportService.setLegacyKilometer(kilometer);
    await sportHandler.announceReachedMilestones();
}

export async function holeMeilensteine(): Promise<SportMilestone[]> {
    return sportService.getMilestones();
}

// Wie ein persönliches Morgengruß-Emoji dargestellt wird. Bewusst eine unterschiedene Union statt
// eines fertigen HTML-Schnipsels: das Sammeln bleibt hier (testbar mit Mocks), das Rendern im Router.
// - 'unicode'   : direkt darstellbares Zeichen (👋, ☀️ …)
// - 'custom'    : Server-Emoji; im Hash liegt nur die ID, im Browser braucht es ein <img> (Discord-
//                 Markup wie <:name:id> rendert NUR in Discord, nicht auf einer Webseite)
// - 'unbekannt' : gespeicherte ID, die es auf dem Server nicht mehr gibt (Emoji gelöscht)
export type MorgengrussEmoji =
    | {art: 'unicode'; zeichen: string}
    | {art: 'custom'; url: string; name: string}
    | {art: 'unbekannt'; id: string};

// Woher das angezeigte Emoji stammt - zugleich die Rangfolge beim Gruß (siehe greeting.handler):
// 'manuell' (hier auf /config gesetzt) schlägt 'gelernt' (Historien-Scan) schlägt 'abgeleitet'
// (ableiteEmoji-Fallback). Ohne diese Unterscheidung sähe der Fallback wie eine echte Zuordnung aus,
// und man könnte nicht erkennen, welche Einträge der nächste Lern-Lauf noch ändern kann.
export type EmojiHerkunft = 'manuell' | 'gelernt' | 'abgeleitet';

export interface MorgengrussEintrag {
    id: string;
    name: string;
    herkunft: EmojiHerkunft;
    emoji: MorgengrussEmoji;
    // Was im Bearbeiten-Textfeld stehen soll: das Emoji selbst bzw. `:name:` beim Server-Emoji.
    // Bei einer kaputten Zuordnung (Server-Emoji gelöscht) LEER - dort gibt es nichts Sinnvolles
    // vorzugeben, und ein leeres Pflichtfeld zwingt zu einer bewussten Neueingabe.
    eingabeWert: string;
}

// Custom-Emojis liegen als blanke Snowflake-ID im Hash (siehe werteReaktionenAus: `emoji.id ?? name`),
// Unicode-Emojis als Zeichen. Nur Ziffern = ID, sonst Zeichen.
function deuteEmoji(gespeichert: string): MorgengrussEmoji {
    if (!/^\d+$/.test(gespeichert)) {
        return {art: 'unicode', zeichen: gespeichert};
    }
    const emoji = client.guilds.cache.get(config.GUILD_ID)?.emojis.cache.get(gespeichert);
    return emoji
        ? {art: 'custom', url: emoji.imageURL(), name: emoji.name ?? gespeichert}
        : {art: 'unbekannt', id: gespeichert};
}

// Vorschläge fürs <datalist> am Eingabefeld: der Fallback-Pool, die Server-Emojis als `:name:` und
// alles schon Vergebene. BEWUSST nur Vorschläge, keine Whitelist - eine geschlossene Liste war bis
// 2026-07-26 der Weg und ist daran gescheitert, dass gängige Emojis (🍪) schlicht nicht drin waren.
// Getippt werden darf alles, was deuteEmojiEingabe akzeptiert.
export async function holeEmojiVorschlaege(): Promise<string[]> {
    const vorschlaege = new Set<string>(GRUSS_EMOJIS);

    const guild = client.guilds.cache.get(config.GUILD_ID);
    const serverEmojis = [...(guild?.emojis.cache.values() ?? [])]
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'de'));
    for (const emoji of serverEmojis) {
        if (emoji.name) {
            vorschlaege.add(`:${emoji.name}:`);
        }
    }

    const vergeben = await holeAlleEmojiZuordnungen();
    for (const wert of [...Object.values(vergeben.manuell), ...Object.values(vergeben.gelernt)]) {
        // IDs nicht vorschlagen - als `:name:` stehen die Server-Emojis oben schon drin, und eine
        // ID ohne zugehöriges Emoji gibt es nicht mehr.
        if (!/^\d+$/.test(wert)) {
            vorschlaege.add(wert);
        }
    }

    return [...vorschlaege];
}

// Längenobergrenze für eine Emoji-Eingabe (UTF-16-Einheiten). Zusammengesetzte Emojis (ZWJ-Sequenzen
// wie 👩‍💻, Hautfarben, Flaggen) brauchen mehrere Einheiten; alles darüber ist kein einzelnes Emoji.
const MAX_EMOJI_LAENGE = 16;

// Nur Emoji-Bestandteile - keine Buchstaben, Ziffernfolgen, Leerzeichen oder sonstiger Text.
// ‍ = Zero Width Joiner (verbindet ZWJ-Sequenzen), ️ = Variation Selector-16 (Emoji-Stil).
// Bewusst als Escape geschrieben: als rohes Zeichen wären beide im Quelltext unsichtbar.
const NUR_EMOJI_TEILE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\p{Regional_Indicator}|‍|️)+$/u;
// Mindestens ein "echtes" Emoji-Zeichen: \p{Emoji_Component} allein wäre z.B. auch eine blanke
// Ziffer. ⃣ = Combining Enclosing Keycap, damit 1️⃣ & Co. durchgehen.
const ECHTES_EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}⃣]/u;

// Deutet die Eingabe des Textfelds und gibt zurück, was in Redis landen soll (Unicode-Zeichen ODER
// Custom-Emoji-ID) - oder null, wenn es kein brauchbares Emoji ist. Vier akzeptierte Formen:
//   1. `<:name:id>`    - was Discord beim Kopieren eines Server-Emojis einfügt
//   2. `:name:`        - Server-Emoji über seinen Namen (wird zur ID aufgelöst)
//   3. `:name:`        - Shortcode eines Standard-Emojis (`:cookie:` → 🍪), NUR als Fallback
//   4. das Emoji selbst - beliebiges Unicode-Emoji, auch zusammengesetzt
// Server-Emojis werden gegen die Guild geprüft: eine erfundene ID würde beim Gruß an message.react
// scheitern, das soll hier auffallen und nicht später stillschweigend.
//
// REIHENFOLGE 2 VOR 3 IST ABSICHT: heißt ein Server-Emoji wie ein Standard-Shortcode, gewinnt das
// Server-Emoji. Andersherum änderte sich stillschweigend das Verhalten bestehender Zuordnungen.
export function deuteEmojiEingabe(eingabe: string): string | null {
    const text = eingabe.trim();
    if (!text) {
        return null;
    }

    const guild = client.guilds.cache.get(config.GUILD_ID);
    const alsMarkup = /^<a?:([a-zA-Z0-9_]{2,32}):(\d+)>$/.exec(text);
    if (alsMarkup) {
        return guild?.emojis.cache.has(alsMarkup[2]) ? alsMarkup[2] : null;
    }

    // `+`/`-` zusätzlich erlaubt: Discord-Shortcodes wie `:+1:` tragen sie. Für Server-Emojis
    // ist das folgenlos (deren Namen dürfen sie ohnehin nicht enthalten, die Suche geht dann leer aus).
    const alsName = /^:([a-zA-Z0-9_+-]{2,32}):$/.exec(text);
    if (alsName) {
        const serverEmoji = guild?.emojis.cache.find(emoji => emoji.name === alsName[1])?.id;
        return serverEmoji ?? EMOJI_SHORTCODES[alsName[1].toLowerCase()] ?? null;
    }

    // Die Längengrenze gilt NUR hier: sie soll ein einzelnes Unicode-Emoji von Fließtext trennen.
    // Vor 2026-08-01 stand sie ganz oben und traf damit auch die Formen 1-3 - `<:name:id>` mit einer
    // echten Snowflake (17-19 Ziffern) ist IMMER länger als 16 Zeichen und wurde deshalb ausnahmslos
    // abgelehnt, obwohl die Doku sie als unterstützt führte. Aufgefallen ist es nie, weil der Test
    // eine dreistellige Fantasie-ID benutzte; er nimmt jetzt eine echte.
    if (text.length > MAX_EMOJI_LAENGE) {
        return null;
    }
    return NUR_EMOJI_TEILE.test(text) && ECHTES_EMOJI.test(text) ? text : null;
}

// Eine Handeingabe landet im MANUELLEN Hash, nicht im gelernten: nur so überlebt sie den nächsten
// Historien-Scan (der schreibt ausschließlich in den gelernten Hash).
export async function speichereMorgengrussEmoji(userId: string, wert: string): Promise<void> {
    await greetingService.setManualEmoji(userId, wert);
}

// Beide Zuordnungs-Hashes zusammen holen (zwei Redis-Reads, unabhängig voneinander). Fehlertolerant:
// ein Redis-Problem soll die Seite nicht kosten, dann greift eben überall der abgeleitete Fallback.
async function holeAlleEmojiZuordnungen(): Promise<{
    manuell: Record<string, string>;
    gelernt: Record<string, string>;
}> {
    const leer = () => ({} as Record<string, string>);
    const [manuell, gelernt] = await Promise.all([
        greetingService.getManualEmojis().catch(leer),
        greetingService.getLearnedEmojis().catch(leer),
    ]);
    return {manuell, gelernt};
}

// Umkehrung von deuteEmojiEingabe: die tippbare Form eines dargestellten Emojis. Server-Emojis als
// `:name:`, damit sie ohne ID-Abtippen wieder eingegeben werden können.
function eingabeFuer(emoji: MorgengrussEmoji): string {
    switch (emoji.art) {
        case 'unicode':
            return emoji.zeichen;
        case 'custom':
            return `:${emoji.name}:`;
        case 'unbekannt':
            return '';
    }
}

// Übersicht Person → persönliches Morgengruß-Emoji für /config. Listet ALLE Mitglieder, nicht nur die
// gelernten: wer nichts Gelerntes hat, wird beim Gruß per ableiteEmoji bedient, und ohne diese Zeilen
// fehlte die halbe Belegschaft in der Übersicht. Ein Redis-Read für alle zusammen.
export async function holeMorgengrussEmojis(): Promise<MorgengrussEintrag[]> {
    const {manuell, gelernt} = await holeAlleEmojiZuordnungen();
    return guildMitglieder().map(mitglied => {
        // Dieselbe Rangfolge wie beim Gruß selbst - die Seite soll zeigen, was tatsächlich reagiert.
        const gespeichert = manuell[mitglied.id] ?? gelernt[mitglied.id];
        const herkunft: EmojiHerkunft = manuell[mitglied.id] !== undefined
            ? 'manuell'
            : gelernt[mitglied.id] !== undefined ? 'gelernt' : 'abgeleitet';
        const emoji: MorgengrussEmoji = gespeichert !== undefined
            ? deuteEmoji(gespeichert)
            : {art: 'unicode', zeichen: ableiteEmoji(mitglied.id)};
        return {
            ...mitglied,
            herkunft,
            emoji,
            eingabeWert: eingabeFuer(emoji),
        };
    });
}

export async function entferneMeilenstein(kilometer: number): Promise<void> {
    await sportService.removeMilestone(kilometer);
}

// --- Zitatsammlung (Bash) ---------------------------------------------------------------------
// Die Übersicht ist bewusst NUR hier (kein /bash liste in Discord): eine mit der Zeit wachsende
// Liste braucht Blättern, und zum Redigieren gibt es in Discord keine brauchbaren Formulare.

export interface BashZitatAnzeige {
    nummer: number;
    text: string;
    // Aufgelöste Anzeigenamen statt roher IDs - eine Tabelle voller Zahlen wäre nicht prüfbar.
    // Fällt auf die ID zurück, wenn die Person nicht (mehr) auf dem Server ist.
    person: string;
    ersteller: string;
    kontext: string;
    datum: string;   // 'YYYY-MM-DD' fürs <input type="date">, '' wenn keins hinterlegt
    // Sprunglink zur Originalnachricht ("stimmt das so?"). null bei Zitaten ohne Herkunft.
    quelleUrl: string | null;
}

function nameFuer(userId: string): string {
    return guildMitglieder().find(member => member.id === userId)?.name ?? userId;
}

export async function holeBashZitate(): Promise<BashZitatAnzeige[]> {
    const zitate = await bashService.holeAlle();
    return zitate.map(zitat => ({
        nummer: zitat.nummer,
        text: zitat.text,
        person: nameFuer(zitat.personId),
        ersteller: zitat.erstellerId ? nameFuer(zitat.erstellerId) : '',
        kontext: zitat.kontext ?? '',
        datum: zitat.datum ?? '',
        quelleUrl: zitat.quelle
            ? `https://discord.com/channels/${config.GUILD_ID}/${zitat.quelle.channelId}/${zitat.quelle.messageId}`
            : null,
    }));
}

export async function anzahlBashZitate(): Promise<number> {
    return bashService.anzahl();
}

// Nimmt die Rohwerte aus dem Formular und prüft das Datum, bevor gespeichert wird. false heißt
// "abgelehnt" (leerer Text oder unlesbares Datum) - der Router antwortet dann mit 400, statt still
// etwas Kaputtes zu schreiben. Person/Ersteller/Herkunft bleiben unangetastet (siehe BashAenderung).
export async function speichereBashZitat(nummer: number, text: string, kontext: string, datum: string): Promise<boolean> {
    const geprueft = parseIsoDatum(datum);
    if (!text.trim() || !geprueft.ok) {
        return false;
    }
    const aenderung: BashAenderung = {text: text.trim(), kontext: kontext.trim() || null, datum: geprueft.wert};
    return (await bashService.aktualisiere(nummer, aenderung)) !== null;
}

export async function entferneBashZitat(nummer: number): Promise<void> {
    await bashService.entferne(nummer);
}

// Blåhaj: Kanäle, in denen der Bot still mitrechnet, aber nicht antwortet. Eine Liste statt eines
// Einzelwerts, deshalb nicht in KANAL_SERVICES. Der Name kommt aus dem Kanal-Cache; ein gelöschter
// Kanal bleibt mit seiner ID sichtbar (status 'warnung'), damit man ihn austragen kann.
export interface StillerKanal {
    id: string;
    name: string | null;
    art?: string;
    status: FeldStatus;
}

export async function holeStilleBlahajKanaele(): Promise<StillerKanal[]> {
    const ids = await blahajService.getStilleKanaele();
    const bekannt = new Map(holeStillbareKanaele().map(kanal => [kanal.id, kanal]));
    return ids
        .map((id): StillerKanal => {
            const kanal = bekannt.get(id);
            return kanal
                ? {id, name: kanal.name, ...(kanal.art ? {art: kanal.art} : {}), status: 'ok'}
                : {id, name: null, status: 'warnung'};
        })
        .sort((a, b) => sortierschluessel(a.name ?? '').localeCompare(sortierschluessel(b.name ?? ''), 'de'));
}

export async function fuegeStillenBlahajKanalHinzu(kanalId: string): Promise<void> {
    await blahajService.addStillerKanal(kanalId);
}

export async function entferneStillenBlahajKanal(kanalId: string): Promise<void> {
    await blahajService.removeStillerKanal(kanalId);
}

// Das Emoji je Team auf /config. Gespeichert wird dasselbe wie beim Morgengruß (deuteEmojiEingabe:
// Unicode-Zeichen oder Server-Emoji-ID), leer heißt: die Vorgabe gilt.
export interface TeamEmojiFeld {
    id: TeamId;
    name: string;
    vorgabe: string;
    // Was im Textfeld steht: das Zeichen bzw. `:name:` beim Server-Emoji. Leer, wenn nichts gesetzt ist
    // oder das Server-Emoji gelöscht wurde (dann status 'warnung', der Bot nimmt die Vorgabe).
    eingabeWert: string;
    status: FeldStatus;
}

export async function ladeTeamEmojiFelder(): Promise<TeamEmojiFeld[]> {
    return Promise.all(TEAMS.map(async (team) => {
        const gespeichert = await teamService.getEmoji(team.id);
        const basis = {id: team.id, name: team.name, vorgabe: team.vorgabeEmoji};
        if (!gespeichert) {
            return {...basis, eingabeWert: '', status: 'leer' as const};
        }
        const emoji = deuteEmoji(gespeichert);
        switch (emoji.art) {
            case 'unicode':
                return {...basis, eingabeWert: emoji.zeichen, status: 'ok' as const};
            case 'custom':
                return {...basis, eingabeWert: `:${emoji.name}:`, status: 'ok' as const};
            case 'unbekannt':
                return {...basis, eingabeWert: '', status: 'warnung' as const};
        }
    }));
}

// null = Vorgabe (gespeichertes Emoji entfernen).
export async function speichereTeamEmoji(team: TeamId, wert: string | null): Promise<void> {
    await (wert === null ? teamService.removeEmoji(team) : teamService.setEmoji(team, wert));
}
