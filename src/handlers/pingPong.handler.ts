import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonInteraction,
    ButtonStyle,
    ChatInputCommandInteraction,
    Client,
    DiscordAPIError,
    Message,
    MessageFlags,
    MessageMentionOptions,
    RESTJSONErrorCodes
} from "discord.js";
import redisService from "../services/redis.service.js";
import {formatMonat, monatsSchluessel} from "./pingPongSeason.handler.js";
import pingPongService, {PING_PONG_KEYS, PUNKTE_SCHLANGE} from "../services/pingPong.service.js";
// Nur für das persönliche Morgengruß-Emoji in der Bestenliste. greeting.handler nutzt client
// ausschließlich in Methodenkörpern - die Zirkular-Import-Falle greift also nicht.
import greetingHandler, {emojiFuerNachricht} from "./greeting.handler.js";
import {
    beschreibeFehler, fehlerFuersLog, istAntwortVerbraucht, istDiscordAussetzer, istSchonBeantwortet, warneUndWeiter,
} from "../services/fehler.service.js";
import {interaktionsKennung} from "../services/verspaetung.service.js";
import {starteAdventRunde} from "../adventskalender/runde.js";
import {AdventSpiel, Spielart} from "../adventskalender/kalender.js";
import {holeAnzeigenamen, UNBEKANNTER_NAME} from "../services/anzeigename.service.js";
import {
    ABFUHR_BOT,
    ABFUHR_COOLDOWN,
    ABFUHR_SELBST,
    ABLEHNUNGEN,
    ABSAGEN,
    ANSAGE_ERFUELLT,
    ANSAGE_GEPLATZT,
    ANSAGE_HERAUSFORDERUNGEN,
    DUELL_FLAVORS_ALLGEMEIN,
    DUELL_FLAVORS_KLAR,
    DUELL_FLAVORS_KNAPP,
    DUELL_FLAVORS_ZU_NULL,
    HERAUSFORDERUNGEN,
    PARTNER_SPRINGT_AB,
    PECH_BEENDET,
    PECH_LAEUFT,
    PECH_REKORD,
    RUNDLAUF_SIEGE,
    SERIE_ENDET,
    SERIE_LAEUFT,
    SERIE_REKORD,
    TAKTIK_FLAVORS,
    TAKTIK_HERAUSFORDERUNGEN
} from "../data/pingpongTexte.js";
import {ErfolgsAnlass, formatErfolgsUebersicht, pruefeErfolge} from "./pingPongErfolge.handler.js";
import {waehleZufaellig} from "../services/zufall.service.js";
import lobbyService from "../services/lobby.service.js";
import {istBelegt, nacheinander} from "../services/warteschlange.service.js";
import pingPongSpieleService, {PingPongSpiel} from "../services/pingPongSpiele.service.js";
import {teileInNachrichten} from "../services/nachricht.service.js";
import teamService, {teamwertungLaeuft} from "../services/team.service.js";

// Nach jeder Herausforderung darf man erst nach Ablauf dieser Zeit wieder aufschlagen -
// verhindert, dass jemand den halben Server in Serie herausfordert.
const COOLDOWN_SECONDS = 30;

// Wer in einer BEARBEITETEN Nachricht steht, darf "erwähnt" werden. Hintergrund (gemessen
// 2026-11-15): seit der Client-Voreinstellung {parse: []} (STANDARD_MENTIONS) lässt Discord das
// mentions-Feld der Nachricht leer, die App muss die Namen dann aus ihrem eigenen Speicher
// holen und zeigt bei allen, die sie gerade nicht kennt, "Unbekannter Benutzer" - in einer
// Rundlauf-Lobby mit 8 Leuten standen 8 IDs im Text und 0 im mentions-Feld. Die Freigabe füllt
// das Feld. Sie gilt NUR für Bearbeitungen (Lobby-Stand, Absage, Ergebnis), weil eine Bearbeitung
// niemanden benachrichtigt - live geprüft am 2026-11-15 (Rundlauf mit 5 Leuten), offiziell
// dokumentiert ist es nicht, siehe docs/features/pingpong.md. Eine neue Nachricht würde mit
// derselben Freigabe pingen; dort stehen Namen als Text (anzeigename.service).
// Freigegeben werden nur die User-IDs, die im Text stehen - Rollen und @everyone bleiben zu.
export function erwaehnteUser(content: string): MessageMentionOptions {
    return {users: [...new Set([...content.matchAll(/<@!?(\d+)>/g)].map(treffer => treffer[1]))]};
}

// Erfolgs-Anlässe für ein entschiedenes Match zwischen zwei Personen, aus deren Serienstand.
// `siegerExtra` trägt, was nur den Sieger betrifft (Taktik-Aktion, Rundlauf-Größe).
function matchAnlaesse(stand: SerienStand, art: Spielart, satz: AdventSpiel['satz'], punkteNachher: Map<string, number>,
                       siegerExtra: Partial<ErfolgsAnlass> = {}): ErfolgsAnlass[] {
    return [
        {
            userId: stand.siegerId, art, gewonnen: true, punkteNachher: punkteNachher.get(stand.siegerId) ?? 0,
            satz: satz && {eigene: satz.sieger, gegner: satz.verlierer},
            siegesserie: stand.serie, beendetePechstraehne: stand.beendetePechstraehne,
            ...siegerExtra,
        },
        {
            userId: stand.verliererId, art, gewonnen: false, punkteNachher: punkteNachher.get(stand.verliererId) ?? 0,
            satz: satz && {eigene: satz.verlierer, gegner: satz.sieger},
            pechstraehne: stand.pechstraehne,
        },
    ];
}

// Hängt die Zeilen des Adventskalenders an ein Ergebnis, jede auf eine eigene Zeile.
function haengeAn(zeilen: string[]): string {
    return zeilen.length > 0 ? `\n${zeilen.join('\n')}` : '';
}

// Was eine Ping-Pong-Nachricht nach einer Bearbeitung zeigt.
type PingPongInhalt = {content: string, components: ActionRowBuilder<ButtonBuilder>[]};

// Auf welchem Weg die Nachricht bearbeitet wurde. Nur über die Interaction ist sie danach auch über
// editReply erreichbar; nach dem Ausweg (siehe bearbeite) gilt die Interaction für discord.js als
// unbeantwortet, und jede weitere Änderung muss ebenfalls über die Nachricht laufen.
export type Antwortweg = 'interaction' | 'nachricht';

// Jede Bearbeitung einer Ping-Pong-Nachricht läuft hierüber, siehe erwaehnteUser.
//
// Ausweg bei Discord-Aussetzern (seit 1.110.0): die Antwort auf einen Klick muss binnen 3 s bei
// Discord sein. Kam der Klick zu spät an (10062) oder antwortet Discord mit 5xx bzw. gar nicht, ging
// der Klick bisher verloren - kein Beitritt, kein Start (2026-12-05: ein Rundlauf um 20:46 kam erst
// um 00:03 zustande). Jetzt bearbeitet der Bot seine eigene Nachricht direkt, das hat keine Frist.
// Wer geklickt hat, sieht trotzdem "Interaktion fehlgeschlagen", aber der Klick zählt.
// 40060 heißt: die erste Antwort war doch angekommen (discord.js hat nur wiederholt), es ist alles da.
export async function bearbeite(interaction: ButtonInteraction, inhalt: PingPongInhalt): Promise<Antwortweg> {
    let weg: Antwortweg;
    try {
        weg = await schreibeBearbeitung(interaction, inhalt);
    } catch (error) {
        // Auch nach einem Fehler kann die Änderung bei Discord angekommen sein.
        lobbyService.merkeUnklar(interaction.message.id);
        throw error;
    }
    // Der nächste Klick kann noch eine ältere Kopie der Nachricht mitbringen, siehe lobby.service.
    lobbyService.merkeStand(interaction.message.id, {content: inhalt.content, offen: inhalt.components.length > 0});
    return weg;
}

async function schreibeBearbeitung(interaction: ButtonInteraction, inhalt: PingPongInhalt): Promise<Antwortweg> {
    const mitFreigabe = {...inhalt, allowedMentions: erwaehnteUser(inhalt.content)};
    if (bestaetigungGescheitert.has(interaction)) {
        await interaction.message.edit(mitFreigabe);
        return 'nachricht';
    }
    try {
        if (interaction.deferred) {
            await interaction.editReply(mitFreigabe);
        } else {
            await interaction.update(mitFreigabe);
        }
        return 'interaction';
    } catch (error) {
        if (istSchonBeantwortet(error)) {
            console.warn(`Ping-Pong: Klick-Antwort (${interaktionsKennung(interaction)}) kam trotz Fehler an: ${beschreibeFehler(error)}`);
            return 'nachricht';
        }
        if (!istDiscordAussetzer(error)) throw error;
        console.warn(`Ping-Pong: Klick-Antwort (${interaktionsKennung(interaction)}) gescheitert, `
            + `bearbeite die Nachricht direkt: ${beschreibeFehler(error)}`);
        await interaction.message.edit(mitFreigabe);
        return 'nachricht';
    }
}

// Klicks, deren frühe Bestätigung gescheitert ist. Ob sie bei Discord doch ankam, ist offen; ein update
// danach bekäme im ungünstigen Fall 40060 und sähe damit aus wie zugestellt. Deshalb schreibt
// schreibeBearbeitung für sie gleich über die Nachricht.
const bestaetigungGescheitert = new WeakSet<ButtonInteraction>();

async function bestaetigeFrueh(interaction: ButtonInteraction): Promise<void> {
    try {
        await interaction.deferUpdate();
    } catch (error) {
        bestaetigungGescheitert.add(interaction);
        console.warn(`Ping-Pong: Klick (${interaktionsKennung(interaction)}) nicht vorab bestätigt: ${beschreibeFehler(error)}`);
    }
}

// Ein Klick auf eine Lobby: einer nach dem anderen je Nachricht. Muss er warten, wird er vorher bestätigt,
// sonst läuft beim Anstehen Discords 3-Sekunden-Frist ab. Ohne Andrang bleibt es bei einem einzigen Aufruf.
// Angestellt wird sofort, nicht erst nach der Bestätigung, damit die Reihenfolge der Klicks erhalten bleibt.
async function stelleKlickAn(interaction: ButtonInteraction, bearbeiteKlick: () => Promise<unknown>): Promise<void> {
    const schlange = `lobby:${interaction.message.id}`;
    const bestaetigung = istBelegt(schlange) ? bestaetigeFrueh(interaction) : null;
    await nacheinander(schlange, async () => {
        await bestaetigung;
        await bearbeiteKlick();
    });
}

// Eine Antwort, die nur die klickende Person sieht. Nach einer frühen Bestätigung geht das nur per followUp.
async function antworteEphemer(interaction: ButtonInteraction, antwort: {content: string, flags: MessageFlags.Ephemeral}) {
    return interaction.deferred ? interaction.followUp(antwort) : interaction.reply(antwort);
}

// Der Stand einer Lobby für einen Klick, oder null, wenn sie inzwischen gestartet oder abgesagt ist
// (dann ist der Klick hier schon beantwortet). Ohne die Prüfung schriebe ein Beitritt, der sich mit dem
// Start überschneidet, wieder eine offene Lobby über das laufende Spiel.
// Nur innerhalb von nacheinander aufrufen, sonst ist der Stand gleich wieder alt.
async function holeOffeneLobby(interaction: ButtonInteraction): Promise<string | null> {
    let stand = lobbyService.holeStand(interaction.message);
    if (stand === null) {
        // Die letzte Bearbeitung ist gescheitert, vielleicht aber doch angekommen: Discord fragen.
        const frisch = await interaction.message.fetch();
        stand = {content: frisch.content, offen: frisch.components.length > 0};
        lobbyService.merkeStand(frisch.id, stand);
    }
    if (stand.offen) return stand.content;
    await antworteEphemer(interaction, {
        content: 'Zu spät – die Runde ist schon gestartet oder abgesagt.',
        flags: MessageFlags.Ephemeral
    });
    return null;
}

// Jede weitere Änderung nach bearbeite (Ergebnis, Hinweis): auf dem Weg, den bearbeite genommen
// hat. Scheitert editReply an einem Aussetzer, ebenfalls direkt über die Nachricht.
export async function bearbeiteErneut(interaction: ButtonInteraction, weg: Antwortweg, inhalt: PingPongInhalt | string) {
    const voll = typeof inhalt === 'string' ? {content: inhalt, components: []} : inhalt;
    const mitFreigabe = {...voll, allowedMentions: erwaehnteUser(voll.content)};
    if (weg === 'interaction') {
        try {
            await interaction.editReply(mitFreigabe);
            return;
        } catch (error) {
            if (!istDiscordAussetzer(error)) throw error;
            console.warn(`Ping-Pong: Ergebnis (${interaktionsKennung(interaction)}) nicht über die Interaction `
                + `zustellbar, bearbeite die Nachricht direkt: ${beschreibeFehler(error)}`);
        }
    }
    await interaction.message.edit(mitFreigabe);
}

// Der catch-Block aller Ping-Pong-Slash-Befehle: eine Logzeile (Discord-Fehler kurz, Programmfehler
// mit Stacktrace) und, wenn das noch geht, eine ephemere Ersatz-Antwort. Scheitert die auch, bleibt
// es bei einer Warnung; sonst reichte der Handler den zweiten Fehler ans Auffangnetz weiter, und aus
// einem langsamen Discord wurden drei Stacktraces (2026-12-05, siehe istAntwortVerbraucht).
export async function meldeBefehlsFehler(interaction: ChatInputCommandInteraction, logText: string,
                                         error: unknown, antwort: string): Promise<void> {
    console.error(logText, fehlerFuersLog(error));
    if (interaction.replied || istAntwortVerbraucht(error)) return;
    const ersatz = interaction.deferred
        ? interaction.editReply(antwort)
        : interaction.reply({content: antwort, flags: MessageFlags.Ephemeral});
    await ersatz.catch(warneUndWeiter(`Ping-Pong: Ersatz-Antwort nach "${logText.replace(/:$/, '')}" nicht zustellbar`));
}

// Was jede Auswertung abliefert: die Ergebnisnachricht und den Datensatz fürs Spielprotokoll. `spiel` ist
// Pflicht, damit eine neue Spielart nicht still im Jahresrückblick fehlt (der Compiler meldet es).
interface Spielergebnis {
    content: string;
    components: [];
    spiel: Omit<PingPongSpiel, 'zeit'>;
}

// Duell: gespielt wird auf POINTS_TO_WIN gewonnene Ballwechsel (je 50/50, wie das Solo-Spiel).
// Der Sieger bekommt einen Punkt für die Bestenliste, der Verlierer verliert einen - aber
// nie unter 0 (niemand soll ins Minus gespielt werden können).
const POINTS_TO_WIN = 3;
const DUELL_WIN = 1;
const DUELL_LOSS = 1;

// Herausforderer- und Gegner-ID stecken direkt in der customId (wie bei den Button-Rollen)
// - dadurch braucht das Duell keinen Redis-State und überlebt einen Bot-Neustart.
// Doppeltes Annehmen verhindert das Entfernen der Buttons beim ersten Klick.
const DUELL_PREFIX = 'pingpong-duell:';

// Ansage-Duell (eigener Befehl neben dem normalen Duell): der Herausforderer sagt vorher den eigenen
// Sieg an - der Befehl IST die Ansage, es gibt nichts zu wählen. Gespielt wird wie immer rein
// zufällig: Prahlerei erfüllt bringt einen Punkt extra, Prahlerei blamiert kostet einen zusätzlich.
// Bonus und Malus sind bewusst gleich groß (Erwartungswert null) - sonst wäre das Ansage-Duell
// strikt besser als das normale und würde es verdrängen. Eine Ansage "ich verliere" gibt es
// bewusst nicht: mit Bonus UND Malus käme sie rechnerisch immer auf 0 heraus (risikofreie
// Versicherung), das wäre eine tote Option.
// EINSCHRÄNKUNG, bewusst hingenommen: der Erwartungswert ist erst ab 2 Punkten null. Wer bei 0 oder
// 1 Punkt steht, dem schluckt der Clamp auf 0 (siehe DUELL_LOSS) einen Teil des Malus - dort ist das
// Ansage-Duell tatsächlich die bessere Wahl. Das ist die gleiche Linie wie beim Season-Titel:
// mitspielen darf sich lohnen (siehe Kommentar am Season-Block).
const ANSAGE_PREFIX = 'pingpong-ansage:';
const ANSAGE_BONUS = 1;
const ANSAGE_MALUS = 1;

// Taktikduell (eigener Befehl): beide wählen verdeckt eine Aktion, die Kombination entscheidet -
// Schere-Stein-Papier im Ringschluss. Die Wahl des Herausforderers steckt in der customId, die des
// Herausgeforderten ist der Button, den er klickt: also ebenfalls kein Redis-State.
// Bewusst hingenommen: technisch Versierte könnten die Wahl aus dem API-Payload lesen - im Client
// ist sie unsichtbar, und für eine Community-Spielerei reicht das.
const TAKTIK_PREFIX = 'pingpong-taktik:';

export type TaktikAktion = 'schmetterball' | 'konter' | 'lupfer';

export const TAKTIK_AKTIONEN: TaktikAktion[] = ['schmetterball', 'konter', 'lupfer'];

export const TAKTIK_LABELS: Record<TaktikAktion, string> = {
    schmetterball: 'Schmetterball',
    konter: 'Konter',
    lupfer: 'Lupfer',
};

// Ringschluss: Schmetterball schlägt Lupfer, Lupfer schlägt Konter, Konter schlägt Schmetterball.
const SCHLAEGT: Record<TaktikAktion, TaktikAktion> = {
    schmetterball: 'lupfer',
    lupfer: 'konter',
    konter: 'schmetterball',
};

export function entscheideTaktik(herausforderer: TaktikAktion, gegner: TaktikAktion): 'herausforderer' | 'gegner' | 'gleich' {
    if (herausforderer === gegner) return 'gleich';
    return SCHLAEGT[herausforderer] === gegner ? 'herausforderer' : 'gegner';
}

// Die Ansage-Zeile fürs Ergebnis - null beim normalen Duell (da wurde nichts angesagt).
export function formatAnsage(istAnsageDuell: boolean, herausfordererId: string, herausfordererGewinnt: boolean): string | null {
    if (!istAnsageDuell) return null;

    return herausfordererGewinnt
        ? waehleZufaellig(ANSAGE_ERFUELLT)(`<@${herausfordererId}>`, ANSAGE_BONUS)
        : waehleZufaellig(ANSAGE_GEPLATZT)(`<@${herausfordererId}>`, ANSAGE_MALUS);
}

// Siegesserie: laufender Zähler pro User (hoch bei Sieg, weg bei Niederlage) plus die längste
// je erreichte Serie als persönlicher Rekord. Erwähnt wird sie erst ab MIN_SERIE - eine "Serie"
// von einem einzelnen Duell ist keine. Dieselbe Schwelle filtert `/pingpong serienrekorde`
// (einschließend: eine Serie von genau MIN_SERIE gehört in die Liste) - exportiert, damit der
// Test die Grenze an derselben Zahl prüft, statt sie abzuschreiben.
export const MIN_SERIE = 2;

// Abschluss-Zeilen fürs Ergebnis, nach Spielstand: allgemeine plus die zum Abstand passenden
// (3:0, 3:1, 3:2). Texte in data/pingpongTexte.ts. Exportiert + getestet.
export const DUELL_FLAVOR_POOLS = {
    zuNull: [...DUELL_FLAVORS_ALLGEMEIN, ...DUELL_FLAVORS_ZU_NULL],
    klar: [...DUELL_FLAVORS_ALLGEMEIN, ...DUELL_FLAVORS_KLAR],
    knapp: [...DUELL_FLAVORS_ALLGEMEIN, ...DUELL_FLAVORS_KNAPP],
} as const;

export function randomDuellFlavor(verliererPunkte: number): string {
    const pool = verliererPunkte <= 0 ? DUELL_FLAVOR_POOLS.zuNull
        : verliererPunkte >= POINTS_TO_WIN - 1 ? DUELL_FLAVOR_POOLS.knapp
            : DUELL_FLAVOR_POOLS.klar;
    return waehleZufaellig(pool);
}

// Simuliert das Match: Ballwechsel für Ballwechsel 50/50, bis einer POINTS_TO_WIN erreicht.
// Exportiert + getestet - die Punktevergabe hängt daran.
export function spieleDuell(): { herausfordererPunkte: number; gegnerPunkte: number } {
    let herausfordererPunkte = 0;
    let gegnerPunkte = 0;

    while (herausfordererPunkte < POINTS_TO_WIN && gegnerPunkte < POINTS_TO_WIN) {
        if (Math.random() < 0.5) {
            herausfordererPunkte++;
        } else {
            gegnerPunkte++;
        }
    }

    return {herausfordererPunkte, gegnerPunkte};
}

export interface SerienStand {
    siegerId: string;
    verliererId: string;
    serie: number;
    istNeuerRekord: boolean;
    beendeteSerie: number;
    // Das Spiegelbild für die Niederlagen: die laufende Pechsträhne des Verlierers, ob sie sein
    // bisher längste ist, und die Pechsträhne, die der Sieger mit diesem Sieg beendet hat.
    pechstraehne: number;
    istNeuerPechRekord: boolean;
    beendetePechstraehne: number;
}

// Baut die Serien-Zeile fürs Duell-Ergebnis - oder null, wenn es nichts zu erzählen gibt
// (erster Sieg des Siegers, Verlierer hatte auch nichts laufen). Exportiert + getestet.
export function formatSerie({siegerId, verliererId, serie, istNeuerRekord, beendeteSerie,
                                pechstraehne, istNeuerPechRekord, beendetePechstraehne}: SerienStand): string | null {
    const saetze: string[] = [];

    // Zuerst die gute Nachricht des Siegers: ein Sieg nach langer Durststrecke ist erzählenswert.
    if (beendetePechstraehne >= MIN_SERIE) {
        saetze.push(waehleZufaellig(PECH_BEENDET)(`<@${siegerId}>`, beendetePechstraehne));
    }

    if (serie >= MIN_SERIE) {
        saetze.push(waehleZufaellig(SERIE_LAEUFT)(`<@${siegerId}>`, serie));
        if (istNeuerRekord) {
            saetze.push(waehleZufaellig(SERIE_REKORD));
        }
    }

    if (beendeteSerie >= MIN_SERIE) {
        saetze.push(waehleZufaellig(SERIE_ENDET)(`<@${verliererId}>`, beendeteSerie));
    }

    if (pechstraehne >= MIN_SERIE) {
        saetze.push(waehleZufaellig(PECH_LAEUFT)(`<@${verliererId}>`, pechstraehne));
        if (istNeuerPechRekord) {
            saetze.push(waehleZufaellig(PECH_REKORD));
        }
    }

    return saetze.length > 0 ? saetze.join(' ') : null;
}

// Rundlauf ("Chinesisch", auch Ringelpitz): alle stehen gleichzeitig an der Platte und laufen
// reihum drumherum - wer den Ball nicht zurückbringt, fliegt raus. Das geht weiter, bis zwei übrig
// sind; die tragen ein normales Match aus (spieleDuell, derselbe Zufall wie beim Duell).
//
// Anders als die Duelle braucht der Rundlauf eine TEILNEHMERLISTE, und die passt nicht in eine
// customId (100 Zeichen, eine einzige Discord-ID belegt davon schon 18). Sie steht deshalb in der
// Lobby-Nachricht selbst - der Bot liest seinen eigenen Text zurück (parseTeilnehmer). Damit bleibt
// auch der Rundlauf zustandslos und übersteht einen Neustart, genau wie die Duelle; gespeichert
// wird erst das Ergebnis. Aus demselben Grund steht die Liste auf einer EIGENEN Zeile mit festem
// Marker: so kann der übrige Text geändert werden, ohne dass das Parsen bricht.
const RUNDLAUF_PREFIX = 'pingpong-rundlauf:';
const TEILNEHMER_MARKER = 'An der Platte';

// /pingpong rundlaeufe braucht einen Wegweiser zu den Lobbys (siehe PING_PONG_KEYS.rundlaufOffen).
// Mit der Gilde vorn, damit die Liste nur Runden des eigenen Servers zeigt.
export function rundlaufListenEintrag(guildId: string | null, channelId: string, messageId: string): string {
    return `${guildId}:${channelId}:${messageId}`;
}

// Mehr Zeilen passen nicht sicher in eine Nachricht.
const MAX_GELISTETE_RUNDLAEUFE = 15;
// Discord lehnt längere Nachrichten ab. Mit echten Links reichen dafür schon gut zehn Zeilen.
const MAX_NACHRICHT_ZEICHEN = 2000;

// Lobbys laufen nie ab, auch eine vergessene bleibt offen. Nach einer Woche fliegt sie aus der
// Liste (spielbar bleibt sie), sonst füllen Karteileichen die Liste für immer.
const RUNDLAUF_LISTE_MAX_ALTER_MS = 7 * 24 * 60 * 60 * 1000;

// Unter drei Leuten ist es kein Rundlauf, sondern ein Duell (dafür gibt es `herausfordern`).
// Die Obergrenze hält Nachricht und Punkteverteilung im Rahmen - an einer Platte ist irgendwann
// schlicht kein Platz mehr.
export const MIN_RUNDLAUF = 3;
export const MAX_RUNDLAUF = 10;

// Beide Finalisten bekommen einen Punkt extra: das Finale ist die eigentliche Leistung, und ohne
// den Bonus wäre der Sprung vom letzten Ausgeschiedenen ins Finale nicht mehr wert als jedes
// andere Weiterkommen.
const RUNDLAUF_FINAL_BONUS = 1;

// Die Teilnehmerzeile der Lobby - Gegenstück zu parseTeilnehmer. Die Reihenfolge ist die
// Beitrittsreihenfolge, also die Aufstellung um die Platte.
export function formatTeilnehmerZeile(teilnehmer: string[]): string {
    return `${TEILNEHMER_MARKER} (${teilnehmer.length}): ${teilnehmer.map(id => `<@${id}>`).join(' ')}`;
}

// Liest die Teilnehmer aus der Lobby-Nachricht zurück (siehe RUNDLAUF_PREFIX). Bewusst nur aus der
// Marker-Zeile: der Eröffner wird im Text darüber ebenfalls erwähnt und stünde sonst doppelt drin.
// Doppelte IDs fliegen trotzdem raus - eine Platte, eine Person.
export function parseTeilnehmer(inhalt: string): string[] {
    return idsAusZeile(inhalt, TEILNEHMER_MARKER);
}

// Die IDs aus der ersten Zeile, die mit `marker` beginnt - Grundlage aller Lobbys, die ihren
// Zustand in der eigenen Nachricht tragen (Rundlauf, Doppel).
function idsAusZeile(inhalt: string, marker: string): string[] {
    const zeile = inhalt.split('\n').find(z => z.startsWith(marker));
    if (!zeile) return [];

    const ids = [...zeile.matchAll(/<@!?(\d+)>/g)].map(treffer => treffer[1]);
    return [...new Set(ids)];
}

export interface RundlaufErgebnis {
    // Aufsteigend nach Platzierung: vorne der als Erstes Ausgeschiedene, hinten der Sieger.
    reihenfolge: string[];
    // Das Finale der letzten beiden, aus Sicht des Siegers.
    finalSatz: {siegerPunkte: number; verliererPunkte: number};
}

// Spielt den Rundlauf durch: Runde für Runde fliegt zufällig eine Person raus (jeder Ball ist wie
// im Duell ein Münzwurf, nur eben reihum), bis zwei übrig sind - die spielen ein echtes Match.
// Exportiert + getestet, die Punktevergabe hängt daran.
export function spieleRundlauf(teilnehmer: string[]): RundlaufErgebnis {
    const imSpiel = [...teilnehmer];
    const reihenfolge: string[] = [];

    while (imSpiel.length > 2) {
        const [ausgeschieden] = imSpiel.splice(Math.floor(Math.random() * imSpiel.length), 1);
        reihenfolge.push(ausgeschieden);
    }

    const {herausfordererPunkte, gegnerPunkte} = spieleDuell();
    const ersterGewinnt = herausfordererPunkte > gegnerPunkte;
    const [erster, zweiter] = imSpiel;

    reihenfolge.push(ersterGewinnt ? zweiter : erster, ersterGewinnt ? erster : zweiter);

    return {
        reihenfolge,
        finalSatz: {
            siegerPunkte: Math.max(herausfordererPunkte, gegnerPunkte),
            verliererPunkte: Math.min(herausfordererPunkte, gegnerPunkte),
        },
    };
}

// Punkte je Platz, in derselben Reihenfolge wie RundlaufErgebnis.reihenfolge (also der als Erstes
// Ausgeschiedene zuerst). Roh bekommt jeder so viele Punkte, wie er Mitspieler überlebt hat, dazu
// den Finalisten-Bonus - bei fünf Leuten also 0 / 1 / 2 / 4 / 5.
//
// Davon wird der (gerundete) Schnitt abgezogen, aus 0/1/2/4/5 wird also -2/-1/0/+2/+3. Grund: ein
// Duell ist Nullsumme (+1/-1), ein Rundlauf ohne Abzug würde bei fünf Leuten 12 Punkte in die
// Season schütten und die Duelle in der Bestenliste verdrängen - dieselbe Überlegung wie bei
// ANSAGE_BONUS/ANSAGE_MALUS. Weil Punkte ganzzahlig sind, geht die Rechnung nicht immer glatt auf:
// es bleibt ein Rest von weniger als der halben Teilnehmerzahl stehen (bei fünf Leuten +2). Das ist
// gewollte Ungenauigkeit statt Bruchrechnung in der Bestenliste.
export function rundlaufPunkte(anzahl: number): number[] {
    const roh = Array.from({length: anzahl}, (_, platz) =>
        platz + (platz >= anzahl - 2 ? RUNDLAUF_FINAL_BONUS : 0));

    const abzug = Math.round(roh.reduce((summe, wert) => summe + wert, 0) / anzahl);
    return roh.map(punkte => punkte - abzug);
}

// Vorzeichenbehaftete Anzeige der Punkteänderung - die 0 bekommt bewusst ein ±, sonst liest sich
// die Zeile, als wäre die Änderung vergessen worden.
export function formatDelta(delta: number): string {
    if (delta > 0) return `+${delta}`;
    if (delta < 0) return `${delta}`;
    return '±0';
}

// Doppel (2 gegen 2): wie der Rundlauf eine Lobby, deren Zustand in der Nachricht steht. Zwei Arten,
// ein Befehl: MIT `partner` sind die Teams fest (Team 1 = Eröffner + Partner, die Gegner-Plätze
// werden benannt oder von den ersten Freiwilligen besetzt), OHNE Partner ist es eine offene Lobby,
// und der Bot lost die Teams aus, sobald vier dabei sind. Die Art steht in der customId
// (`pingpong-doppel:{aktion}:{eroeffnerId}:{fest|offen}`), weil sich beide Lobbys anders lesen.
//
// Anders als beim Rundlauf gibt es KEINEN Start-Button: bei genau vier Plätzen ist klar, wann es
// losgeht. Das hat eine Kehrseite - klicken der vierte und ein fünfter gleichzeitig, sähen beide
// eine Lobby mit drei Leuten und würden beide ein Match auslösen. Deshalb der Lock in
// PING_PONG_KEYS.spielStart.
const DOPPEL_PREFIX = 'pingpong-doppel:';
const TEAM_1_MARKER = 'Team 1';
const TEAM_2_MARKER = 'Team 2';
const ZUSAGE_MARKER = 'Zusage fehlt';
export const DOPPEL_GROESSE = 4;
// Der Lock muss nur das Zeitfenster zwischen zwei Klicks abdecken; danach sind die Buttons ohnehin weg.
const SPIEL_LOCK_SECONDS = 60;

export type DoppelModus = 'fest' | 'offen';

// Zustand einer Lobby mit festen Teams. `ausstehend` sind eingeladene Personen (Partner, benannte
// Gegner), die ihren Platz schon haben, aber noch nicht zugesagt haben.
export interface DoppelLobby {
    team1: string[];
    team2: string[];
    ausstehend: string[];
}

const mentions = (ids: string[]) => ids.map(id => `<@${id}>`).join(' ');

// Die Zustandszeilen der festen Lobby - Gegenstück zu parseDoppelLobby.
export function formatDoppelZeilen({team1, team2, ausstehend}: DoppelLobby): string {
    const frei = 2 - team2.length;
    const zeilen = [
        `${TEAM_1_MARKER}: ${mentions(team1)}`,
        `${TEAM_2_MARKER}: ${mentions(team2)}${frei > 0 ? `${team2.length > 0 ? ' · ' : ''}noch ${frei} ${frei === 1 ? 'Platz' : 'Plätze'} frei` : ''}`,
    ];
    if (ausstehend.length > 0) {
        zeilen.push(`${ZUSAGE_MARKER}: ${mentions(ausstehend)}`);
    }
    return zeilen.join('\n');
}

export function parseDoppelLobby(inhalt: string): DoppelLobby {
    return {
        team1: idsAusZeile(inhalt, TEAM_1_MARKER),
        team2: idsAusZeile(inhalt, TEAM_2_MARKER),
        ausstehend: idsAusZeile(inhalt, ZUSAGE_MARKER),
    };
}

// Mischt die vier Leute der offenen Lobby (Fisher-Yates) und teilt sie in zwei Teams.
export function loseTeams(spieler: string[]): [string[], string[]] {
    const gemischt = [...spieler];
    for (let i = gemischt.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [gemischt[i], gemischt[j]] = [gemischt[j], gemischt[i]];
    }
    const haelfte = gemischt.length / 2;
    return [gemischt.slice(0, haelfte), gemischt.slice(haelfte)];
}

class PingPongHandler {

    async handleHerausfordern(interaction: ChatInputCommandInteraction) {
        return this.starteDuell(interaction, DUELL_PREFIX,
            (herausfordererId, gegnerId) =>
                `${waehleZufaellig(HERAUSFORDERUNGEN)(`<@${herausfordererId}>`, `<@${gegnerId}>`)}\n`
                + `Gespielt wird auf **${POINTS_TO_WIN}** gewonnene Ballwechsel. `
                + `Der Sieg bringt **+${DUELL_WIN}** Punkt, die Niederlage kostet **${DUELL_LOSS}** (nie unter 0).`,
            'Fehler beim Erstellen der Ping-Pong-Herausforderung:');
    }

    // Ansage-Duell: derselbe Zufalls-Match wie beim normalen Duell, aber der Herausforderer sagt mit
    // dem Befehl den eigenen Sieg an - va banque. Geht es auf, gibt es einen Punkt extra; geht es
    // schief, kostet es einen zusätzlich (siehe ANSAGE_BONUS/ANSAGE_MALUS).
    async handleAnsageduell(interaction: ChatInputCommandInteraction) {
        return this.starteDuell(interaction, ANSAGE_PREFIX,
            (herausfordererId, gegnerId) =>
                `${waehleZufaellig(ANSAGE_HERAUSFORDERUNGEN)(`<@${herausfordererId}>`, `<@${gegnerId}>`)}\n`
                + `Gespielt wird auf **${POINTS_TO_WIN}** gewonnene Ballwechsel (Sieg **+${DUELL_WIN}**, `
                + `Niederlage **-${DUELL_LOSS}**, nie unter 0). Geht die Ansage auf, gibt es **+${ANSAGE_BONUS}** Punkt extra – `
                + `geht sie daneben, kostet die große Klappe **${ANSAGE_MALUS}** Punkt zusätzlich.`,
            'Fehler beim Erstellen des Ping-Pong-Ansage-Duells:');
    }

    // Gemeinsamer Ablauf von `herausfordern` und `ansageduell`: Gegner lesen, Cooldown prüfen,
    // Annehmen/Ablehnen-Buttons mit dem jeweiligen customId-Prefix posten. Die beiden Befehle
    // unterscheiden sich NUR im Prefix und im Ankündigungstext - das Taktikduell nicht, es hat
    // vier Buttons und die Aktion in der customId und bleibt deshalb eigenständig.
    async starteDuell(interaction: ChatInputCommandInteraction, prefix: string,
                      baueText: (herausfordererId: string, gegnerId: string) => string,
                      fehlerText: string) {
        try {
            const herausforderer = interaction.user;
            const gegner = interaction.options.getUser('gegner', true);

            const abfuhr = await this.pruefeUndSetzeCooldown(herausforderer.id, gegner);
            if (abfuhr) {
                return await interaction.reply({content: abfuhr, flags: MessageFlags.Ephemeral});
            }

            const row = this.baueDuellButtons(`${prefix}annehmen:${herausforderer.id}:${gegner.id}`,
                `${prefix}ablehnen:${herausforderer.id}:${gegner.id}`);

            // Die Herausforderung soll genau die herausgeforderte Person erreichen.
            return await interaction.reply({
                content: baueText(herausforderer.id, gegner.id),
                components: [row],
                allowedMentions: {users: [gegner.id]},
            });
        } catch (error) {
            await meldeBefehlsFehler(interaction, fehlerText, error, 'Es gab einen Fehler beim Ausführen des Befehls.');
        }
    }

    // Gemeinsame Vorprüfung beider Duell-Befehle. Gibt den Text der ephemeren Abfuhr zurück -
    // oder null, wenn losgespielt werden darf (dann ist der Cooldown gleich mit gesetzt).
    // Der Cooldown ist absichtlich für beide Duell-Arten derselbe Key, sonst könnte man
    // abwechselnd über zwei Befehle spammen.
    async pruefeUndSetzeCooldown(herausfordererId: string, gegner: {id: string, bot: boolean}): Promise<string | null> {
        if (gegner.id === herausfordererId) {
            return waehleZufaellig(ABFUHR_SELBST);
        }

        if (gegner.bot) {
            return waehleZufaellig(ABFUHR_BOT);
        }

        return this.pruefeCooldown(herausfordererId);
    }

    // Der Cooldown allein, ohne Gegner-Prüfung: der Rundlauf hat keinen benannten Gegner, teilt
    // sich den Key aber mit den Duellen - sonst könnte man abwechselnd über mehrere Befehle spammen.
    async pruefeCooldown(userId: string): Promise<string | null> {
        const remaining = await redisService.getTimeToLive(PING_PONG_KEYS.cooldown(userId));
        if (remaining > 0) {
            return waehleZufaellig(ABFUHR_COOLDOWN)(remaining);
        }

        await redisService.setWithExpiry(PING_PONG_KEYS.cooldown(userId), '1', COOLDOWN_SECONDS);
        return null;
    }

    baueDuellButtons(annehmenId: string, ablehnenId: string): ActionRowBuilder<ButtonBuilder> {
        const annehmen = new ButtonBuilder()
            .setCustomId(annehmenId)
            .setLabel('Annehmen')
            .setStyle(ButtonStyle.Success);

        const ablehnen = new ButtonBuilder()
            .setCustomId(ablehnenId)
            .setLabel('Ablehnen')
            .setStyle(ButtonStyle.Secondary);

        return new ActionRowBuilder<ButtonBuilder>().addComponents(annehmen, ablehnen);
    }

    // Einstiegspunkt für die Buttons beider Duell-Arten - sie unterscheiden sich nur darin, ob
    // hinter der Gegner-ID noch eine Ansage in der customId steht.
    async handleDuellButton(interaction: ButtonInteraction) {
        const prefix = [DUELL_PREFIX, ANSAGE_PREFIX].find(p => interaction.customId.startsWith(p));
        if (!prefix) return;

        try {
            const [aktion, herausfordererId, gegnerId] = interaction.customId.slice(prefix.length).split(':');
            const istAnsageDuell = prefix === ANSAGE_PREFIX;

            // Nur der Herausgeforderte darf über die Herausforderung entscheiden.
            if (interaction.user.id !== gegnerId) {
                return await interaction.reply({
                    content: 'Diese Herausforderung gilt nicht dir.',
                    flags: MessageFlags.Ephemeral
                });
            }

            if (aktion === 'ablehnen') {
                return await bearbeite(interaction, {
                    content: waehleZufaellig(ABLEHNUNGEN)(`<@${gegnerId}>`, `<@${herausfordererId}>`),
                    components: []
                });
            }

            return await this.spieleEinmal(interaction, {belegt: 'Das Duell läuft schon.', laeuft: 'Das Duell läuft ...'},
                () => this.werteDuellAus(herausfordererId, gegnerId, istAnsageDuell));
        } catch (error) {
            console.error('Fehler beim Austragen des Ping-Pong-Duells:', fehlerFuersLog(error));
            if (!interaction.replied && !istAntwortVerbraucht(error)) {
                await interaction.reply({
                    content: 'Das Duell konnte nicht ausgetragen werden.',
                    flags: MessageFlags.Ephemeral
                }).catch(warneUndWeiter('Ping-Pong: Fehlermeldung zum Duell nicht zustellbar'));
            }
        }
    }

    // Spielt ein angenommenes Duell und baut die Ergebnisnachricht.
    async werteDuellAus(herausfordererId: string, gegnerId: string, istAnsageDuell: boolean)
        : Promise<Spielergebnis> {
        const {herausfordererPunkte, gegnerPunkte} = spieleDuell();
        const herausfordererGewinnt = herausfordererPunkte > gegnerPunkte;
        const siegerId = herausfordererGewinnt ? herausfordererId : gegnerId;
        const verliererId = herausfordererGewinnt ? gegnerId : herausfordererId;

        // Ansage-Duell: nur der Herausforderer hat angesagt. Erfüllt er sie, ist er der Sieger
            // und bekommt den Bonus; verliert er, ist er der Verlierer und zahlt den Malus obendrauf.
        const bonusFuerSieger = istAnsageDuell && herausfordererGewinnt ? ANSAGE_BONUS : 0;
        const malusFuerVerlierer = istAnsageDuell && !herausfordererGewinnt ? ANSAGE_MALUS : 0;
        const spielSatz = {
            sieger: Math.max(herausfordererPunkte, gegnerPunkte),
            verlierer: Math.min(herausfordererPunkte, gegnerPunkte),
        };

        const spiel: Spielergebnis['spiel'] = {
            art: istAnsageDuell ? 'ansage' : 'duell', sieger: [siegerId], verlierer: [verliererId], satz: spielSatz,
            ...(istAnsageDuell ? {ansager: herausfordererId} : {}),
        };

        const {punkteZeile, serienZeile, erfolgsZeilen, adventZeilen} = await this.trageErgebnisEin(siegerId, verliererId, {
            spiel,
            bonusFuerSieger,
            zusatzFuerVerlierer: -malusFuerVerlierer,
        });

        const satz = herausfordererGewinnt
            ? `${herausfordererPunkte}:${gegnerPunkte}`
            : `${gegnerPunkte}:${herausfordererPunkte}`;

        const ansageZeile = formatAnsage(istAnsageDuell, herausfordererId, herausfordererGewinnt);

        return {
            content: `**<@${siegerId}> gewinnt ${satz} gegen <@${verliererId}>.**\n`
                + `${randomDuellFlavor(Math.min(herausfordererPunkte, gegnerPunkte))}\n`
                + (ansageZeile ? `${ansageZeile}\n` : '')
                + punkteZeile
                + (serienZeile ? `\n${serienZeile}` : '')
                + haengeAn(erfolgsZeilen)
                + haengeAn(adventZeilen),
            components: [],
            spiel,
        };
    }

    // Punkte + Siegesserie nach einem entschiedenen Match - von allen drei Duell-Arten geteilt.
    // `zusatzFuerVerlierer` ist der (negative) Ansage-Malus; der Clamp auf 0 greift erst danach,
    // damit auch ein doppelter Abzug niemanden ins Minus spielt. Der Adventskalender verändert die
    // Punkte ebenfalls vor dem Clamp (starteAdventRunde, außerhalb des Advents ohne Wirkung).
    // `spiel` ist der Datensatz fürs Spielprotokoll: aus ihm kommen Spielart, Satz und Taktik-Aktion,
    // und die Verlaufs-Erfolge rechnen ihn schon mit, bevor er im Protokoll steht.
    async trageErgebnisEin(siegerId: string, verliererId: string, optionen: {
        spiel: Spielergebnis['spiel'], bonusFuerSieger?: number, zusatzFuerVerlierer?: number,
    }): Promise<{punkteZeile: string, serienZeile: string | null, erfolgsZeilen: string[], adventZeilen: string[]}> {
        const {spiel, bonusFuerSieger = 0, zusatzFuerVerlierer = 0} = optionen;
        const {art, satz} = spiel;
        const siegerAktion = spiel.aktionen?.[siegerId];
        const siegerScore = await this.getScore(siegerId);
        const verliererScore = await this.getScore(verliererId);
        const advent = starteAdventRunde({
            art, teilnehmer: [siegerId, verliererId], sieger: [siegerId], verlierer: [verliererId], satz,
            punkteVorher: new Map([[siegerId, siegerScore], [verliererId, verliererScore]]),
        });

        const neuerSiegerScore = await this.updateScore(siegerId,
            Math.max(0, siegerScore + advent.passeAn(siegerId, DUELL_WIN + bonusFuerSieger)), siegerScore);
        const neuerVerliererScore = await this.updateScore(verliererId,
            Math.max(0, verliererScore + advent.passeAn(verliererId, -DUELL_LOSS + zusatzFuerVerlierer)), verliererScore);

        const serienStand = await this.verarbeiteSerie(siegerId, verliererId);
        const erfolgsZeilen = await pruefeErfolge(matchAnlaesse(serienStand, art, satz,
            new Map([[siegerId, neuerSiegerScore], [verliererId, neuerVerliererScore]]),
            siegerAktion ? {taktikAktion: siegerAktion} : {}), {zeit: Date.now(), ...spiel});
        const adventZeilen = await advent.abschluss();

        return {
            punkteZeile: `<@${siegerId}>: **${neuerSiegerScore}** Punkte · <@${verliererId}>: **${neuerVerliererScore}** Punkte`,
            serienZeile: formatSerie(serienStand),
            erfolgsZeilen,
            adventZeilen,
        };
    }


    // Taktikduell: eigener Befehl, bei dem beide Seiten verdeckt eine Aktion wählen. Die Wahl des
    // Herausforderers steht schon in der customId der Buttons, die des Herausgeforderten ergibt sich
    // daraus, welchen der drei Aktions-Buttons er klickt - dadurch bleibt auch das zustandslos.
    async handleTaktikduell(interaction: ChatInputCommandInteraction) {
        try {
            const herausforderer = interaction.user;
            const gegner = interaction.options.getUser('gegner', true);
            const aktion = interaction.options.getString('aktion', true) as TaktikAktion;

            const abfuhr = await this.pruefeUndSetzeCooldown(herausforderer.id, gegner);
            if (abfuhr) {
                return await interaction.reply({content: abfuhr, flags: MessageFlags.Ephemeral});
            }

            const buttons = TAKTIK_AKTIONEN.map(a => new ButtonBuilder()
                .setCustomId(`${TAKTIK_PREFIX}${a}:${herausforderer.id}:${gegner.id}:${aktion}`)
                .setLabel(TAKTIK_LABELS[a])
                .setStyle(ButtonStyle.Primary));

            buttons.push(new ButtonBuilder()
                .setCustomId(`${TAKTIK_PREFIX}ablehnen:${herausforderer.id}:${gegner.id}:${aktion}`)
                .setLabel('Ablehnen')
                .setStyle(ButtonStyle.Secondary));

            const row = new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);

            return await interaction.reply({
                content: `${waehleZufaellig(TAKTIK_HERAUSFORDERUNGEN)(`<@${herausforderer.id}>`, `<@${gegner.id}>`)}\n`
                    + `<@${gegner.id}>, wähle deine Antwort: **Schmetterball** übertrumpft den Lupfer, `
                    + `der **Lupfer** übertrumpft den Konter, der **Konter** übertrumpft den Schmetterball. `
                    + `Wählt ihr dasselbe, entscheidet ein Ballwechsel.\n`
                    + `Der Sieg bringt **+${DUELL_WIN}** Punkt, die Niederlage kostet **${DUELL_LOSS}** (nie unter 0).`,
                components: [row],
                allowedMentions: {users: [gegner.id]},
            });
        } catch (error) {
            await meldeBefehlsFehler(interaction, 'Fehler beim Erstellen des Ping-Pong-Taktikduells:', error, 'Es gab einen Fehler beim Ausführen des Befehls.');
        }
    }

    async handleTaktikButton(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(TAKTIK_PREFIX)) return;

        try {
            const [gegnerAktion, herausfordererId, gegnerId, herausfordererAktion] =
                interaction.customId.slice(TAKTIK_PREFIX.length).split(':');

            if (interaction.user.id !== gegnerId) {
                return await interaction.reply({
                    content: 'Diese Herausforderung gilt nicht dir.',
                    flags: MessageFlags.Ephemeral
                });
            }

            if (gegnerAktion === 'ablehnen') {
                return await bearbeite(interaction, {
                    content: waehleZufaellig(ABLEHNUNGEN)(`<@${gegnerId}>`, `<@${herausfordererId}>`),
                    components: []
                });
            }

            return await this.spieleEinmal(interaction, {belegt: 'Das Duell läuft schon.', laeuft: 'Das Duell läuft ...'},
                () => this.werteTaktikAus(herausfordererId, gegnerId,
                    herausfordererAktion as TaktikAktion, gegnerAktion as TaktikAktion));
        } catch (error) {
            console.error('Fehler beim Austragen des Ping-Pong-Taktikduells:', fehlerFuersLog(error));
            if (!interaction.replied && !istAntwortVerbraucht(error)) {
                await interaction.reply({
                    content: 'Das Duell konnte nicht ausgetragen werden.',
                    flags: MessageFlags.Ephemeral
                }).catch(warneUndWeiter('Ping-Pong: Fehlermeldung zum Duell nicht zustellbar'));
            }
        }
    }

    // Wertet ein angenommenes Taktikduell aus und baut die Ergebnisnachricht.
    async werteTaktikAus(herausfordererId: string, gegnerId: string,
                         herausfordererAktion: TaktikAktion, gegnerAktion: TaktikAktion)
        : Promise<Spielergebnis> {
        const ausgang = entscheideTaktik(herausfordererAktion, gegnerAktion);

        // Gleiche Aktion = Patt: dann entscheidet wie beim normalen Duell der Zufall.
        const {herausfordererPunkte, gegnerPunkte} = spieleDuell();
        const herausfordererGewinnt = ausgang === 'gleich'
            ? herausfordererPunkte > gegnerPunkte
            : ausgang === 'herausforderer';

        const siegerId = herausfordererGewinnt ? herausfordererId : gegnerId;
        const verliererId = herausfordererGewinnt ? gegnerId : herausfordererId;

        // Nur ein Patt geht über den Ballwechsel; entscheiden die Aktionen, gibt es keinen Satz.
        const spielSatz = ausgang === 'gleich'
            ? {sieger: Math.max(herausfordererPunkte, gegnerPunkte), verlierer: Math.min(herausfordererPunkte, gegnerPunkte)}
            : null;

        const spiel: Spielergebnis['spiel'] = {
            art: 'taktik', sieger: [siegerId], verlierer: [verliererId], satz: spielSatz,
            aktionen: {[herausfordererId]: herausfordererAktion, [gegnerId]: gegnerAktion},
        };

        const {punkteZeile, serienZeile, erfolgsZeilen, adventZeilen} = await this.trageErgebnisEin(siegerId, verliererId, {spiel});

        const wahlZeile = `<@${herausfordererId}>: **${TAKTIK_LABELS[herausfordererAktion]}** `
            + `· <@${gegnerId}>: **${TAKTIK_LABELS[gegnerAktion]}**`;

        const entscheidung = ausgang === 'gleich'
            ? `Dieselbe Aktion – der Ballwechsel entscheidet, ${herausfordererGewinnt ? herausfordererPunkte : gegnerPunkte}:`
                + `${herausfordererGewinnt ? gegnerPunkte : herausfordererPunkte} für <@${siegerId}>. `
                + randomDuellFlavor(Math.min(herausfordererPunkte, gegnerPunkte))
            : `**${TAKTIK_LABELS[herausfordererGewinnt ? herausfordererAktion : gegnerAktion]}** `
                + `übertrumpft **${TAKTIK_LABELS[herausfordererGewinnt ? gegnerAktion : herausfordererAktion]}**. `
                + waehleZufaellig(TAKTIK_FLAVORS[herausfordererGewinnt ? herausfordererAktion : gegnerAktion]);

        return {
            content: `${wahlZeile}\n`
                + `${entscheidung}\n`
                + `**<@${siegerId}> gewinnt gegen <@${verliererId}>.**\n`
                + punkteZeile
                + (serienZeile ? `\n${serienZeile}` : '')
                + haengeAn(erfolgsZeilen)
                + haengeAn(adventZeilen),
            components: [],
            spiel,
        };
    }

    // Rundlauf: eine offene Lobby statt einer gezielten Herausforderung. Wer mitspielen will,
    // stellt sich per Button dazu; gestartet wird von Hand, weil niemand wissen kann, wer noch
    // dazukommt. Der Eröffner steht von Anfang an mit an der Platte (er hat aufgerufen).
    async handleRundlauf(interaction: ChatInputCommandInteraction) {
        try {
            const abfuhr = await this.pruefeCooldown(interaction.user.id);
            if (abfuhr) {
                return await interaction.reply({content: abfuhr, flags: MessageFlags.Ephemeral});
            }

            const antwort = await interaction.reply({
                content: this.baueLobbyText(interaction.user.id, [interaction.user.id]),
                components: [this.baueRundlaufButtons(interaction.user.id)],
                withResponse: true,
            });
            const lobby = antwort.resource?.message;
            if (lobby) {
                await this.merkeOffenenRundlauf(lobby);
            }
        } catch (error) {
            // Die Lobby steht (discord.js hat nach einem Timeout nur wiederholt, siehe
            // istSchonBeantwortet), es fehlt nur ihr Eintrag für /pingpong rundlaeufe.
            if (istSchonBeantwortet(error)) {
                console.warn(`Ping-Pong: Rundlauf-Lobby kam trotz Fehler an, hole sie nach: ${beschreibeFehler(error)}`);
                const lobby = await interaction.fetchReply()
                    .catch(warneUndWeiter('Ping-Pong: Rundlauf-Lobby nicht nachladbar, sie fehlt in /pingpong rundlaeufe'));
                if (lobby) await this.merkeOffenenRundlauf(lobby);
                return;
            }
            await meldeBefehlsFehler(interaction, 'Fehler beim Eröffnen des Ping-Pong-Rundlaufs:', error, 'Es gab einen Fehler beim Ausführen des Befehls.');
        }
    }

    // Trägt die Lobby in die Liste für /pingpong rundlaeufe ein. Scheitert das, ist die Runde
    // trotzdem spielbar - sie fehlt nur in der Liste. Deshalb hier gefangen statt im Eröffnen,
    // dessen catch sonst eine Fehlermeldung hinter die schon gepostete Lobby hängen würde.
    async merkeOffenenRundlauf(lobby: Message) {
        try {
            await redisService.setSortedSet(PING_PONG_KEYS.rundlaufOffen,
                rundlaufListenEintrag(lobby.guildId, lobby.channelId, lobby.id), lobby.createdTimestamp);
        } catch (error) {
            console.error('Rundlauf konnte nicht in die Liste der offenen Runden:', error);
        }
    }

    async vergissOffenenRundlauf(lobby: Message) {
        try {
            await redisService.removeFromSortedSet(PING_PONG_KEYS.rundlaufOffen,
                rundlaufListenEintrag(lobby.guildId, lobby.channelId, lobby.id));
        } catch (error) {
            // Halb so wild: /pingpong rundlaeufe erkennt die fertige Runde an den fehlenden Buttons.
            console.error('Rundlauf konnte nicht aus der Liste der offenen Runden:', error);
        }
    }

    // Alle offenen Rundläufe dieses Servers als Sprungmarken. Jede Lobby wird frisch geholt - nur
    // so stimmt die Teilnehmerzahl, und nur so fällt auf, was inzwischen gelöscht oder (falls das
    // Austragen beim Start mal scheiterte) längst gespielt ist. Das wird dabei gleich aufgeräumt.
    async handleRundlaeufe(interaction: ChatInputCommandInteraction) {
        // Bis zu 15 Lobbys werden einzeln bei Discord geholt, nach einem Neustart ohne Cache. Das
        // kann die 3 Sekunden reißen, in denen eine Interaction beantwortet sein muss.
        await interaction.deferReply({flags: MessageFlags.Ephemeral});

        try {
            // Neueste zuerst: getSortedSetAll liefert aufsteigend, und nach dem Limit ist Schluss.
            const eintraege = (await redisService.getSortedSetAll(PING_PONG_KEYS.rundlaufOffen)).reverse();
            const aeltesteErlaubte = Date.now() - RUNDLAUF_LISTE_MAX_ALTER_MS;
            const lobbys: {teilnehmer: string[], lobby: Message}[] = [];

            for (const {value, score} of eintraege) {
                const [guildId, channelId, messageId] = value.split(':');
                if (guildId !== interaction.guildId) continue;

                if (score < aeltesteErlaubte) {
                    await redisService.removeFromSortedSet(PING_PONG_KEYS.rundlaufOffen, value);
                    continue;
                }

                const lobby = await this.holeRundlaufLobby(interaction.client, value, channelId, messageId);
                if (!lobby) continue;

                lobbys.push({teilnehmer: parseTeilnehmer(lobby.content), lobby});
                if (lobbys.length >= MAX_GELISTETE_RUNDLAEUFE) break;
            }

            // Der Eröffner mit Namen, nicht als Erwähnung (siehe anzeigename.service).
            const namen = await holeAnzeigenamen(interaction.guild,
                lobbys.map(({teilnehmer}) => teilnehmer[0]), '/pingpong rundlaeufe');
            const zeilen = lobbys.map(({teilnehmer, lobby}, index) =>
                `${index + 1}. Runde von ${namen.get(teilnehmer[0]) ?? UNBEKANNTER_NAME} – ${teilnehmer.length}/${MAX_RUNDLAUF} `
                + `an der Platte${teilnehmer.includes(interaction.user.id) ? ' (**du bist dabei**)' : ''}, eröffnet <t:${Math.floor(lobby.createdTimestamp / 1000)}:R> – ${lobby.url}`);

            // Neueste zuerst, also fallen bei Überlänge die ältesten Runden hinten weg.
            const baueListe = () => `**Offene Rundläufe**\n\n${zeilen.join('\n')}`;
            while (zeilen.length > 1 && baueListe().length > MAX_NACHRICHT_ZEICHEN) zeilen.pop();

            const content = zeilen.length > 0
                ? baueListe()
                : 'Gerade ist kein Rundlauf offen. Mit `/pingpong rundlauf` machst du selbst einen auf.';

            // Ephemer (eine Nachschlage-Antwort, kein Kanalpost) - die Mentions zeigen nur Namen.
            return await interaction.editReply({content, allowedMentions: {parse: []}});
        } catch (error) {
            await meldeBefehlsFehler(interaction, 'Fehler beim Auflisten der offenen Rundläufe:', error, 'Es gab einen Fehler beim Ausführen des Befehls.');
        }
    }

    // Die Lobby-Nachricht, oder null, wenn sie nicht mehr offen ist. Aus der Liste fliegt sie nur,
    // wenn das sicher ist (Nachricht/Kanal gelöscht, Buttons weg) - ein Netzwerkfehler oder ein
    // fehlendes Leserecht lässt den Eintrag stehen, sonst verschwände eine laufende Runde.
    async holeRundlaufLobby(discord: Client, eintrag: string, channelId: string, messageId: string): Promise<Message | null> {
        try {
            const kanal = await discord.channels.fetch(channelId);
            if (!kanal?.isTextBased()) {
                await redisService.removeFromSortedSet(PING_PONG_KEYS.rundlaufOffen, eintrag);
                return null;
            }
            const lobby = await kanal.messages.fetch(messageId);
            if (lobby.components.length === 0) {
                await redisService.removeFromSortedSet(PING_PONG_KEYS.rundlaufOffen, eintrag);
                return null;
            }
            return lobby;
        } catch (error) {
            const weg = error instanceof DiscordAPIError && (error.code === RESTJSONErrorCodes.UnknownMessage
                || error.code === RESTJSONErrorCodes.UnknownChannel);
            if (weg) {
                await redisService.removeFromSortedSet(PING_PONG_KEYS.rundlaufOffen, eintrag);
            } else {
                console.warn(`Rundlauf-Lobby ${eintrag} nicht abrufbar:`, error);
            }
            return null;
        }
    }

    // Der Lobby-Text wird bei jedem Beitritt neu gebaut - die Teilnehmerzeile am Ende ist zugleich
    // der Speicherort der Runde (siehe parseTeilnehmer).
    baueLobbyText(eroeffnerId: string, teilnehmer: string[]): string {
        return `<@${eroeffnerId}> eröffnet einen **Rundlauf** – Chinesisch, einmal rund um die Platte.\n`
            + `Alle spielen gleichzeitig: reihum wird angenommen, wer den Ball nicht zurückbringt, fliegt raus. `
            + `Am Ende tragen die letzten beiden ein Match auf **${POINTS_TO_WIN}** gewonnene Ballwechsel aus.\n`
            + `Punkte nach Platzierung – die vorderen Plätze gewinnen, die hinteren zahlen drauf (nie unter 0), `
            + `die beiden Finalisten bekommen **+${RUNDLAUF_FINAL_BONUS}** extra.\n`
            + `Ab **${MIN_RUNDLAUF}** Personen kann <@${eroeffnerId}> losspielen, mehr als **${MAX_RUNDLAUF}** passen nicht an die Platte.\n\n`
            + formatTeilnehmerZeile(teilnehmer);
    }

    baueRundlaufButtons(eroeffnerId: string): ActionRowBuilder<ButtonBuilder> {
        return new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
                .setCustomId(`${RUNDLAUF_PREFIX}beitreten:${eroeffnerId}`)
                .setLabel('An die Platte')
                .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
                .setCustomId(`${RUNDLAUF_PREFIX}verlassen:${eroeffnerId}`)
                .setLabel('Doch nicht')
                .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
                .setCustomId(`${RUNDLAUF_PREFIX}starten:${eroeffnerId}`)
                .setLabel('Losspielen')
                .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
                .setCustomId(`${RUNDLAUF_PREFIX}abbrechen:${eroeffnerId}`)
                .setLabel('Abbrechen')
                .setStyle(ButtonStyle.Danger),
        );
    }

    // Eigener Einstiegspunkt wie handleTaktikButton (in interaction.handler.ts zusätzlich
    // verkabelt, jeder Button-Handler prüft sein Prefix selbst). Der Zustand kommt aus der
    // Nachricht, nicht aus der customId - dort steht nur, wer die Runde eröffnet hat.
    async handleRundlaufButton(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(RUNDLAUF_PREFIX)) return;
        await stelleKlickAn(interaction, () => this.bearbeiteRundlaufKlick(interaction));
    }

    async bearbeiteRundlaufKlick(interaction: ButtonInteraction) {
        try {
            const inhalt = await holeOffeneLobby(interaction);
            if (inhalt === null) return;

            const [aktion, eroeffnerId] = interaction.customId.slice(RUNDLAUF_PREFIX.length).split(':');
            const teilnehmer = parseTeilnehmer(inhalt);
            const istEroeffner = interaction.user.id === eroeffnerId;

            if (aktion === 'abbrechen') {
                if (!istEroeffner) {
                    return await antworteEphemer(interaction, {
                        content: 'Nur wer den Rundlauf eröffnet hat, kann ihn absagen.',
                        flags: MessageFlags.Ephemeral
                    });
                }
                await bearbeite(interaction, {
                    content: waehleZufaellig(ABSAGEN)(`<@${eroeffnerId}>`, 'den Rundlauf'),
                    components: []
                });
                return await this.vergissOffenenRundlauf(interaction.message);
            }

            if (aktion === 'beitreten') {
                if (teilnehmer.includes(interaction.user.id)) {
                    return await antworteEphemer(interaction, {
                        content: 'Du stehst schon an der Platte.',
                        flags: MessageFlags.Ephemeral
                    });
                }
                if (teilnehmer.length >= MAX_RUNDLAUF) {
                    return await antworteEphemer(interaction, {
                        content: `An der Platte ist kein Platz mehr – mehr als ${MAX_RUNDLAUF} Leute werden zum Gedränge.`,
                        flags: MessageFlags.Ephemeral
                    });
                }
                return await bearbeite(interaction, {
                    content: this.baueLobbyText(eroeffnerId, [...teilnehmer, interaction.user.id]),
                    components: [this.baueRundlaufButtons(eroeffnerId)],
                });
            }

            if (aktion === 'verlassen') {
                // Der Eröffner ist der Gastgeber: ginge er, bliebe eine Runde stehen, die niemand
                // mehr starten kann (der Start hängt an seiner ID in der customId).
                if (istEroeffner) {
                    return await antworteEphemer(interaction, {
                        content: 'Du hast die Runde eröffnet – wenn du nicht mehr magst, sag sie über **Abbrechen** ab.',
                        flags: MessageFlags.Ephemeral
                    });
                }
                if (!teilnehmer.includes(interaction.user.id)) {
                    return await antworteEphemer(interaction, {
                        content: 'Du stehst gar nicht an der Platte.',
                        flags: MessageFlags.Ephemeral
                    });
                }
                return await bearbeite(interaction, {
                    content: this.baueLobbyText(eroeffnerId, teilnehmer.filter(id => id !== interaction.user.id)),
                    components: [this.baueRundlaufButtons(eroeffnerId)],
                });
            }

            if (!istEroeffner) {
                return await antworteEphemer(interaction, {
                    content: 'Nur wer den Rundlauf eröffnet hat, startet ihn auch.',
                    flags: MessageFlags.Ephemeral
                });
            }
            if (teilnehmer.length < MIN_RUNDLAUF) {
                return await antworteEphemer(interaction, {
                    content: `Zu zweit ist das ein Duell, kein Rundlauf – es braucht mindestens **${MIN_RUNDLAUF}** Leute `
                        + `(\`/pingpong herausfordern\` wäre der richtige Befehl).`,
                    flags: MessageFlags.Ephemeral
                });
            }

            return await this.spieleEinmal(interaction,
                {belegt: 'Der Rundlauf läuft schon.', laeuft: 'Der Rundlauf läuft ...'},
                () => this.spieleUndWerteRundlaufAus(teilnehmer),
                () => this.vergissOffenenRundlauf(interaction.message));
        } catch (error) {
            console.error('Fehler beim Austragen des Ping-Pong-Rundlaufs:', fehlerFuersLog(error));
            if (!interaction.replied && !istAntwortVerbraucht(error)) {
                await antworteEphemer(interaction, {
                    content: 'Der Rundlauf konnte nicht ausgetragen werden.',
                    flags: MessageFlags.Ephemeral
                }).catch(warneUndWeiter('Ping-Pong: Fehlermeldung zum Rundlauf nicht zustellbar'));
            }
        }
    }

    // Gemeinsamer Abschluss ALLER Spielarten: erst die Buttons weg, dann buchen. Der Lock fängt den
    // Doppelklick ab, die Reihenfolge den Rest: scheitert das Buchen mittendrin, gibt es keinen Button
    // mehr, der die schon gebuchten Punkte ein zweites Mal vergeben könnte. Deshalb auch kein Rückweg
    // in die Lobby, halb gebucht ist besser als doppelt. Nur wenn schon das update scheitert, ist
    // nichts passiert: dann wird der Lock frei, und ein neuer Klick darf es versuchen.
    async spieleEinmal(interaction: ButtonInteraction, texte: {belegt: string, laeuft: string},
                       auswerten: () => Promise<Spielergebnis>,
                       nachButtons?: () => Promise<void>) {
        const lock = PING_PONG_KEYS.spielStart(interaction.message.id);

        if (!await redisService.setIfAbsent(lock, '1', SPIEL_LOCK_SECONDS)) {
            return antworteEphemer(interaction, {content: texte.belegt, flags: MessageFlags.Ephemeral});
        }

        let weg: Antwortweg;
        try {
            weg = await bearbeite(interaction, {content: texte.laeuft, components: []});
        } catch (error) {
            await redisService.delete(lock);
            throw error;
        }

        await nachButtons?.();

        let ergebnis: Spielergebnis;
        try {
            // Nacheinander über ALLE Spiele, nicht nur dieses: dieselbe Person kann in zweien stecken.
            ergebnis = await nacheinander(PUNKTE_SCHLANGE, auswerten);
        } catch (error) {
            console.error('Fehler beim Auswerten eines Ping-Pong-Spiels:', fehlerFuersLog(error));
            await bearbeiteErneut(interaction, weg,
                'Beim Auswerten ist etwas schiefgelaufen, das Spiel ist beendet. '
                + 'Ein Teil der Punkte kann schon gebucht sein.'
            ).catch(warneUndWeiter('Ping-Pong: Hinweis auf gescheiterte Auswertung nicht zustellbar'));
            return;
        }

        const {spiel, ...inhalt} = ergebnis;
        // Das Protokoll ist nur Futter für den Jahresrückblick: scheitert es, zählt das Spiel trotzdem.
        await pingPongSpieleService.merke(interaction.message.id, {zeit: Date.now(), ...spiel})
            .catch(warneUndWeiter('Ping-Pong: Spiel nicht im Protokoll vermerkt'));

        // Gebucht ist ab hier alles. Scheitert nur die Anzeige, darf das nicht wie eine gescheiterte
        // Auswertung aussehen (bis 1.110.0 stand dann "Ein Teil der Punkte kann schon gebucht sein").
        await bearbeiteErneut(interaction, weg, inhalt)
            .catch(warneUndWeiter(`Ping-Pong: Ergebnis (${interaktionsKennung(interaction)}) gebucht, aber nicht anzeigbar`));
    }

    // Spielt die Runde durch, schreibt die Punkte fort und baut die Ergebnisnachricht. Getrennt von
    // handleRundlaufButton, damit der Ablauf ohne Discord-Interaction testbar bleibt.
    async spieleUndWerteRundlaufAus(teilnehmer: string[]): Promise<Spielergebnis> {
        const {reihenfolge, finalSatz} = spieleRundlauf(teilnehmer);
        const punkte = rundlaufPunkte(reihenfolge.length);

        const siegerId = reihenfolge[reihenfolge.length - 1];
        const finalVerliererId = reihenfolge[reihenfolge.length - 2];

        // Bewusst der Reihe nach statt parallel: getScore legt fehlende Einzelkeys selbst an, und
        // zwei gleichzeitige Schreibvorgänge auf denselben Key sind unnötiges Risiko. Erst alle
        // Stände lesen, dann schreiben: der Adventskalender vergleicht die Stände VOR dem Spiel.
        const punkteVorher = new Map<string, number>();
        for (const userId of reihenfolge) {
            punkteVorher.set(userId, await this.getScore(userId));
        }

        const advent = starteAdventRunde({
            art: 'rundlauf', teilnehmer: reihenfolge, sieger: [siegerId], verlierer: [finalVerliererId],
            satz: {sieger: finalSatz.siegerPunkte, verlierer: finalSatz.verliererPunkte}, punkteVorher,
        });
        const zeilen: string[] = [];
        const punkteNachher = new Map<string, number>();
        for (let platz = reihenfolge.length - 1; platz >= 0; platz--) {
            const userId = reihenfolge[platz];
            const vorher = punkteVorher.get(userId)!;
            const neuerScore = await this.updateScore(userId,
                Math.max(0, vorher + advent.passeAn(userId, punkte[platz])), vorher);
            punkteNachher.set(userId, neuerScore);

            // Was wirklich gebucht wurde, nicht die gerechnete Änderung: wer bei 0 steht, las sonst
            // "-5 → 0", und an Regel-Tagen widersprach die Zeile der Adventsregel-Zeile darunter.
            zeilen.push(`${reihenfolge.length - platz}. <@${userId}> **${formatDelta(neuerScore - vorher)}** → ${neuerScore} Punkte`);
        }

        // Die Serie richtet sich nach dem Finale: das ist das einzige echte Match im Rundlauf.
        // Wer vorher rausgeflogen ist, verliert seine laufende Serie also nicht - er hat auch
        // gegen niemanden verloren.
        const serienStand = await this.verarbeiteSerie(siegerId, finalVerliererId);
        const serienZeile = formatSerie(serienStand);

        const spiel: Spielergebnis['spiel'] = {
            art: 'rundlauf', sieger: [siegerId], verlierer: reihenfolge.slice(0, -1).reverse(),
            satz: {sieger: finalSatz.siegerPunkte, verlierer: finalSatz.verliererPunkte},
        };

        // Wer vor dem Finale rausflog, hat kein Match gespielt: nur Punkte zählen für die Erfolge
        // (und im Spielprotokoll die Teilnahme).
        const erfolgsZeilen = await pruefeErfolge([
            ...reihenfolge.slice(0, -2).map((userId): ErfolgsAnlass => ({
                userId, art: 'rundlauf', gewonnen: false, satz: null, punkteNachher: punkteNachher.get(userId) ?? 0,
            })),
            ...matchAnlaesse(serienStand, 'rundlauf', {sieger: finalSatz.siegerPunkte, verlierer: finalSatz.verliererPunkte},
                punkteNachher, {teilnehmerzahl: reihenfolge.length}),
        ], {zeit: Date.now(), ...spiel});

        const adventZeilen = await advent.abschluss();

        // Discord zeigt an der Nachricht nur, wann die Lobby eröffnet wurde - bis zum Start
        // können Stunden vergehen. Der Timestamp rendert beim Betrachter in dessen Ortszeit.
        const gespieltUm = Math.floor(Date.now() / 1000);

        return {
            content: `**${waehleZufaellig(RUNDLAUF_SIEGE)(`<@${siegerId}>`)}**\n`
                + `Im Finale gegen <@${finalVerliererId}> steht es am Ende ${finalSatz.siegerPunkte}:${finalSatz.verliererPunkte}. `
                + `${randomDuellFlavor(finalSatz.verliererPunkte)}\n\n`
                + zeilen.join('\n')
                + (serienZeile ? `\n\n${serienZeile}` : '')
                + (erfolgsZeilen.length > 0 ? `\n\n${erfolgsZeilen.join('\n')}` : '')
                + (adventZeilen.length > 0 ? `\n\n${adventZeilen.join('\n')}` : '')
                + `\n\n_Gespielt <t:${gespieltUm}:f>._`,
            components: [],
            spiel,
        };
    }

    // Doppel: mit `partner` feste Teams (benannte Gegner optional), ohne eine offene Lobby mit
    // ausgelosten Teams (siehe DOPPEL_PREFIX). Den Cooldown bekommt nur der Eröffner - wie beim
    // Duell hat niemand sonst etwas angezettelt.
    async handleDoppel(interaction: ChatInputCommandInteraction) {
        try {
            const eroeffnerId = interaction.user.id;
            const partner = interaction.options.getUser('partner');
            const gegner = [interaction.options.getUser('gegner1'), interaction.options.getUser('gegner2')]
                .filter(user => user !== null);

            if (!partner && gegner.length > 0) {
                return await interaction.reply({
                    content: 'Gegner lassen sich nur zusammen mit einem festen `partner` festlegen – '
                        + 'ohne Partner lost der Bot die Teams aus.',
                    flags: MessageFlags.Ephemeral
                });
            }

            const abfuhr = this.pruefeDoppelBesetzung(eroeffnerId, partner ? [partner, ...gegner] : [])
                ?? await this.pruefeCooldown(eroeffnerId);
            if (abfuhr) {
                return await interaction.reply({content: abfuhr, flags: MessageFlags.Ephemeral});
            }

            if (!partner) {
                return await interaction.reply({
                    content: this.baueOffenenDoppelText(eroeffnerId, [eroeffnerId]),
                    components: [this.baueDoppelButtons(eroeffnerId, 'offen')],
                });
            }

            const gegnerIds = gegner.map(user => user.id);
            return await interaction.reply({
                content: this.baueFestenDoppelText(eroeffnerId, {
                    team1: [eroeffnerId, partner.id],
                    team2: gegnerIds,
                    ausstehend: [partner.id, ...gegnerIds],
                }),
                components: [this.baueDoppelButtons(eroeffnerId, 'fest')],
                // Wer eingeladen ist, muss es mitbekommen, sonst sagt niemand zu.
                allowedMentions: {users: [partner.id, ...gegnerIds]},
            });
        } catch (error) {
            await meldeBefehlsFehler(interaction, 'Fehler beim Eröffnen des Ping-Pong-Doppels:', error, 'Es gab einen Fehler beim Ausführen des Befehls.');
        }
    }

    // Die benannten Mitspieler: niemand doppelt, nicht man selbst, keine Bots.
    pruefeDoppelBesetzung(eroeffnerId: string, benannt: {id: string, bot: boolean}[]): string | null {
        if (benannt.some(user => user.id === eroeffnerId)) {
            return 'Du stehst schon selbst an der Platte – such dir für die anderen Plätze jemand anderen.';
        }
        if (benannt.some(user => user.bot)) {
            return 'Bots haben keine Hände. Stell dir ein Team aus Fleisch und Blut zusammen.';
        }
        if (new Set(benannt.map(user => user.id)).size !== benannt.length) {
            return 'Eine Person kann nur einen Platz besetzen.';
        }
        return null;
    }

    baueFestenDoppelText(eroeffnerId: string, lobby: DoppelLobby): string {
        const [, partnerId] = lobby.team1;
        return `<@${eroeffnerId}> sucht zusammen mit <@${partnerId}> Gegner für ein **Doppel**.\n`
            + `Wer eingeladen ist, sagt über **Dabei** zu; freie Gegner-Plätze bekommt, wer zuerst klickt. `
            + `Sobald alle vier zugesagt haben, geht es los.\n`
            + this.doppelRegelZeile() + '\n\n'
            + formatDoppelZeilen(lobby);
    }

    baueOffenenDoppelText(eroeffnerId: string, teilnehmer: string[]): string {
        return `<@${eroeffnerId}> eröffnet ein **Doppel** mit ausgelosten Teams.\n`
            + `Wer mitspielen will, klickt auf **Dabei** – sobald ${DOPPEL_GROESSE} an der Platte stehen, `
            + `lost der Bot die Teams aus und das Match beginnt.\n`
            + this.doppelRegelZeile() + '\n\n'
            + formatTeilnehmerZeile(teilnehmer);
    }

    doppelRegelZeile(): string {
        return `Gespielt wird auf **${POINTS_TO_WIN}** gewonnene Ballwechsel. Jede Person im Siegerteam bekommt `
            + `**+${DUELL_WIN}** Punkt, jede im Verliererteam verliert **${DUELL_LOSS}** (nie unter 0).`;
    }

    baueDoppelButtons(eroeffnerId: string, modus: DoppelModus): ActionRowBuilder<ButtonBuilder> {
        return new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
                .setCustomId(`${DOPPEL_PREFIX}dabei:${eroeffnerId}:${modus}`)
                .setLabel('Dabei')
                .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
                .setCustomId(`${DOPPEL_PREFIX}raus:${eroeffnerId}:${modus}`)
                .setLabel('Doch nicht')
                .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
                .setCustomId(`${DOPPEL_PREFIX}abbrechen:${eroeffnerId}:${modus}`)
                .setLabel('Abbrechen')
                .setStyle(ButtonStyle.Danger),
        );
    }

    // Eigener Einstiegspunkt wie beim Rundlauf (in interaction.handler.ts zusätzlich verkabelt).
    async handleDoppelButton(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(DOPPEL_PREFIX)) return;
        await stelleKlickAn(interaction, () => this.bearbeiteDoppelKlick(interaction));
    }

    async bearbeiteDoppelKlick(interaction: ButtonInteraction) {
        try {
            const inhalt = await holeOffeneLobby(interaction);
            if (inhalt === null) return;

            const [aktion, eroeffnerId, modus] = interaction.customId.slice(DOPPEL_PREFIX.length).split(':');
            const userId = interaction.user.id;

            if (aktion === 'abbrechen') {
                if (userId !== eroeffnerId) {
                    return await antworteEphemer(interaction, {
                        content: 'Nur wer das Doppel eröffnet hat, kann es absagen.',
                        flags: MessageFlags.Ephemeral
                    });
                }
                return await bearbeite(interaction, {
                    content: waehleZufaellig(ABSAGEN)(`<@${eroeffnerId}>`, 'das Doppel'),
                    components: []
                });
            }

            // Wie beim Rundlauf: ginge der Eröffner, bliebe eine Lobby stehen, die niemand absagen kann.
            if (aktion === 'raus' && userId === eroeffnerId) {
                return await antworteEphemer(interaction, {
                    content: 'Du hast das Doppel eröffnet – wenn du nicht mehr magst, sag es über **Abbrechen** ab.',
                    flags: MessageFlags.Ephemeral
                });
            }

            return modus === 'offen'
                ? await this.bearbeiteOffenesDoppel(interaction, inhalt, aktion, eroeffnerId)
                : await this.bearbeiteFestesDoppel(interaction, inhalt, aktion, eroeffnerId);
        } catch (error) {
            console.error('Fehler beim Austragen des Ping-Pong-Doppels:', fehlerFuersLog(error));
            if (!interaction.replied && !istAntwortVerbraucht(error)) {
                await antworteEphemer(interaction, {
                    content: 'Das Doppel konnte nicht ausgetragen werden.',
                    flags: MessageFlags.Ephemeral
                }).catch(warneUndWeiter('Ping-Pong: Fehlermeldung zum Doppel nicht zustellbar'));
            }
        }
    }

    async bearbeiteOffenesDoppel(interaction: ButtonInteraction, inhalt: string, aktion: string, eroeffnerId: string) {
        const userId = interaction.user.id;
        const teilnehmer = parseTeilnehmer(inhalt);

        if (aktion === 'raus') {
            if (!teilnehmer.includes(userId)) {
                return antworteEphemer(interaction, {content: 'Du stehst gar nicht an der Platte.', flags: MessageFlags.Ephemeral});
            }
            return bearbeite(interaction, {
                content: this.baueOffenenDoppelText(eroeffnerId, teilnehmer.filter(id => id !== userId)),
                components: [this.baueDoppelButtons(eroeffnerId, 'offen')],
            });
        }

        if (teilnehmer.includes(userId)) {
            return antworteEphemer(interaction, {content: 'Du stehst schon an der Platte.', flags: MessageFlags.Ephemeral});
        }

        const neu = [...teilnehmer, userId];
        if (neu.length < DOPPEL_GROESSE) {
            return bearbeite(interaction, {
                content: this.baueOffenenDoppelText(eroeffnerId, neu),
                components: [this.baueDoppelButtons(eroeffnerId, 'offen')],
            });
        }

        const [team1, team2] = loseTeams(neu);
        return this.starteDoppel(interaction, team1, team2, true);
    }

    async bearbeiteFestesDoppel(interaction: ButtonInteraction, inhalt: string, aktion: string, eroeffnerId: string) {
        const userId = interaction.user.id;
        const lobby = parseDoppelLobby(inhalt);
        const [, partnerId] = lobby.team1;
        const istDabei = [...lobby.team1, ...lobby.team2].includes(userId);

        if (aktion === 'raus') {
            // Das Team ist fest - springt der Partner ab, gibt es kein Doppel mehr.
            if (userId === partnerId) {
                return bearbeite(interaction, {
                    content: waehleZufaellig(PARTNER_SPRINGT_AB)(`<@${partnerId}>`, `<@${eroeffnerId}>`),
                    components: []
                });
            }
            if (!lobby.team2.includes(userId)) {
                return antworteEphemer(interaction, {content: 'Du bist gar nicht dabei.', flags: MessageFlags.Ephemeral});
            }
            // Ein Gegner (eingeladen oder freiwillig) gibt seinen Platz frei, der Rest bleibt stehen.
            return bearbeite(interaction, {
                content: this.baueFestenDoppelText(eroeffnerId, {
                    team1: lobby.team1,
                    team2: lobby.team2.filter(id => id !== userId),
                    ausstehend: lobby.ausstehend.filter(id => id !== userId),
                }),
                components: [this.baueDoppelButtons(eroeffnerId, 'fest')],
            });
        }

        let neu: DoppelLobby;
        if (lobby.ausstehend.includes(userId)) {
            neu = {...lobby, ausstehend: lobby.ausstehend.filter(id => id !== userId)};
        } else if (istDabei) {
            return antworteEphemer(interaction, {content: 'Du bist schon dabei.', flags: MessageFlags.Ephemeral});
        } else if (lobby.team2.length >= 2) {
            return antworteEphemer(interaction, {
                content: 'Beide Gegner-Plätze sind schon vergeben.',
                flags: MessageFlags.Ephemeral
            });
        } else {
            neu = {...lobby, team2: [...lobby.team2, userId]};
        }

        if (neu.team2.length < 2 || neu.ausstehend.length > 0) {
            return bearbeite(interaction, {
                content: this.baueFestenDoppelText(eroeffnerId, neu),
                components: [this.baueDoppelButtons(eroeffnerId, 'fest')],
            });
        }

        return this.starteDoppel(interaction, neu.team1, neu.team2, false);
    }

    // Der Lock verhindert, dass zwei gleichzeitige Klicks zwei Matches auslösen (siehe DOPPEL_PREFIX).
    async starteDoppel(interaction: ButtonInteraction, team1: string[], team2: string[], gelost: boolean) {
        return this.spieleEinmal(interaction,
            {belegt: 'Zu spät – das Doppel ist gerade voll geworden und läuft schon.', laeuft: 'Das Doppel läuft ...'},
            () => this.spieleUndWerteDoppelAus(team1, team2, gelost));
    }

    // Spielt das Match, schreibt Punkte und Serien fort und baut die Ergebnisnachricht. Getrennt vom
    // Button-Handler, damit der Ablauf ohne Discord-Interaction testbar bleibt (Muster Rundlauf).
    async spieleUndWerteDoppelAus(team1: string[], team2: string[], gelost: boolean)
        : Promise<Spielergebnis> {
        const {herausfordererPunkte, gegnerPunkte} = spieleDuell();
        const team1Gewinnt = herausfordererPunkte > gegnerPunkte;
        const sieger = team1Gewinnt ? team1 : team2;
        const verlierer = team1Gewinnt ? team2 : team1;

        // Der Reihe nach wie beim Rundlauf - getScore legt fehlende Einzelkeys selbst an. Erst lesen,
        // dann schreiben, damit der Adventskalender die Stände vor dem Spiel vergleichen kann.
        const punkteVorher = new Map<string, number>();
        for (const id of [...sieger, ...verlierer]) {
            punkteVorher.set(id, await this.getScore(id));
        }

        const advent = starteAdventRunde({
            art: 'doppel', teilnehmer: [...sieger, ...verlierer], sieger, verlierer, gelost, punkteVorher,
            satz: {sieger: Math.max(herausfordererPunkte, gegnerPunkte), verlierer: Math.min(herausfordererPunkte, gegnerPunkte)},
        });
        const punkte: string[] = [];
        const punkteNachher = new Map<string, number>();
        for (const id of [...sieger, ...verlierer]) {
            const delta = advent.passeAn(id, sieger.includes(id) ? DUELL_WIN : -DUELL_LOSS);
            const vorher = punkteVorher.get(id)!;
            const neuerScore = await this.updateScore(id, Math.max(0, vorher + delta), vorher);
            punkteNachher.set(id, neuerScore);
            punkte.push(`<@${id}>: **${neuerScore}**`);
        }

        // Die Serie zählt wie im Duell (User-Entscheidung): beide Sieger zählen hoch, beide Verlierer
        // verlieren ihre. Die Paarung ist beliebig - verarbeiteSerie fasst jede Seite nur für sich an.
        const serienZeilen: string[] = [];
        const anlaesse: ErfolgsAnlass[] = [];
        const doppelSatz = {sieger: Math.max(herausfordererPunkte, gegnerPunkte), verlierer: Math.min(herausfordererPunkte, gegnerPunkte)};
        for (let i = 0; i < sieger.length; i++) {
            const stand = await this.verarbeiteSerie(sieger[i], verlierer[i]);
            const zeile = formatSerie(stand);
            if (zeile) serienZeilen.push(zeile);
            anlaesse.push(...matchAnlaesse(stand, 'doppel', doppelSatz, punkteNachher));
        }
        const erfolgsZeilen = await pruefeErfolge(anlaesse, {zeit: Date.now(), art: 'doppel', sieger, verlierer, satz: doppelSatz});

        const team = (ids: string[]) => ids.map(id => `<@${id}>`).join(' & ');
        const satz = `${Math.max(herausfordererPunkte, gegnerPunkte)}:${Math.min(herausfordererPunkte, gegnerPunkte)}`;

        return {
            content: (gelost ? `Das Los stellt die Teams: ${team(team1)} gegen ${team(team2)}.\n` : '')
                + `**${team(sieger)} gewinnen ${satz} gegen ${team(verlierer)}.**\n`
                + `${randomDuellFlavor(Math.min(herausfordererPunkte, gegnerPunkte))}\n`
                + `Punkte: ${punkte.join(' · ')}`
                + (serienZeilen.length > 0 ? `\n${serienZeilen.join('\n')}` : '')
                + haengeAn(erfolgsZeilen)
                + haengeAn(await advent.abschluss()),
            components: [],
            spiel: {art: 'doppel', sieger, verlierer, satz: doppelSatz},
        };
    }

    // Schreibt Siegesserie und Pechsträhne beider Seiten fort - zwei Spiegelbilder: der Sieger zählt
    // seine Siegesserie hoch und beendet seine Pechsträhne, der Verlierer umgekehrt. Die Rekorde
    // halten wir jeweils separat, damit sie die abgerissene Serie überdauern.
    async verarbeiteSerie(siegerId: string, verliererId: string): Promise<SerienStand> {
        const beendeteSerie = await this.beendeSerie(PING_PONG_KEYS.serie(verliererId));
        const beendetePechstraehne = await this.beendeSerie(PING_PONG_KEYS.pechstraehne(siegerId));

        const sieg = await this.zaehleSerieHoch(PING_PONG_KEYS.serie(siegerId), PING_PONG_KEYS.rekord(siegerId),
            rekord => pingPongService.setRekordBestenliste(siegerId, rekord));
        const pech = await this.zaehleSerieHoch(PING_PONG_KEYS.pechstraehne(verliererId),
            PING_PONG_KEYS.pechRekord(verliererId),
            rekord => pingPongService.setPechRekordBestenliste(verliererId, rekord));

        return {
            siegerId,
            verliererId,
            serie: sieg.stand,
            istNeuerRekord: sieg.istNeuerRekord,
            beendeteSerie,
            pechstraehne: pech.stand,
            istNeuerPechRekord: pech.istNeuerRekord,
            beendetePechstraehne,
        };
    }

    // Löscht eine laufende Serie und liefert, wie lang sie war (0 = es lief keine).
    async beendeSerie(serieKey: string): Promise<number> {
        const laenge = this.convertScoreToNumber(await redisService.get(serieKey) ?? 0);
        if (laenge > 0) {
            await redisService.delete(serieKey);
        }
        return laenge;
    }

    // Zählt eine Serie hoch (INCR legt den Key bei Bedarf selbst an) und schreibt Rekord und Rangliste
    // fort - für Siege und Niederlagen derselbe Ablauf. `istNeuerRekord` erst ab MIN_SERIE: ein
    // "Rekord" von einem einzigen Spiel wäre Lärm (gespeichert wird die 1 trotzdem).
    async zaehleSerieHoch(serieKey: string, rekordKey: string, schreibeRangliste: (rekord: number) => Promise<void>)
        : Promise<{stand: number, istNeuerRekord: boolean}> {
        const stand = await redisService.increment(serieKey);
        const bisherigerRekord = this.convertScoreToNumber(await redisService.get(rekordKey) ?? 0);
        const istNeuerRekord = stand > bisherigerRekord;

        if (istNeuerRekord) {
            await redisService.set(rekordKey, stand.toString());
        }

        // Rangliste bewusst bei JEDEM Spiel mitschreiben, nicht nur bei einem neuen Rekord: das
        // Sorted Set der Siegesserien kam später dazu als die Einzelkeys, und so wandern die
        // Bestandsrekorde nach und nach von allein hinein, statt eine einmalige Migration per SCAN zu
        // brauchen. zAdd setzt den Wert, mehrfach mit demselben Rekord zu schreiben ist also folgenlos.
        await schreibeRangliste(Math.max(stand, bisherigerRekord));

        return {stand, istNeuerRekord: istNeuerRekord && stand >= MIN_SERIE};
    }

    async getSerie(userId: string): Promise<number> {
        return this.convertScoreToNumber(await redisService.get(PING_PONG_KEYS.serie(userId)) ?? 0);
    }

    // Kein Logging hier: der Score wird bei jedem Duell zweimal gelesen, und die Logs sind auf
    // Uberspace persistiert und über /config/logs einsehbar - das war reines Rauschen genau dort,
    // wo man im Problemfall nachsieht.
    // Punkte ohne Spiel gutschreiben - bisher nur für den Adventskalender (Sterne werden an Heiligabend
    // zu Punkten). Läuft über getScore/updateScore, damit beide Speicherorte des Scores bedient werden.
    async schreibeGut(userId: string, punkte: number): Promise<number> {
        return nacheinander(PUNKTE_SCHLANGE, async () => {
            const vorher = await this.getScore(userId);
            return this.updateScore(userId, Math.max(0, vorher + punkte), vorher);
        });
    }

    async getScore(userId: string): Promise<number> {
        const score = await redisService.get(PING_PONG_KEYS.score(userId));

        if (!score) {
            return this.updateScore(userId, 0, 0);
        }
        return this.convertScoreToNumber(score);
    }

    // `vorher` ist Pflicht und nicht optional: aus der Differenz entsteht die Team-Gutschrift (wer Punkte
    // bekommt, bekommt sie auch fürs Team, siehe team.service). Ein neuer Aufrufer, der den alten Stand
    // nicht mitgibt, soll am Typ scheitern statt still keine Teampunkte zu vergeben. Alle Aufrufer laufen
    // in der PUNKTE_SCHLANGE, die Gutschrift damit auch. Scheitert nur sie, zählt das Spiel trotzdem.
    async updateScore(userId: string, score: number, vorher: number): Promise<number> {
        const newScore: number = this.convertScoreToNumber(await redisService.set(PING_PONG_KEYS.score(userId), score.toString()))
        await this.setHighscore(userId, newScore);
        if (newScore > vorher) {
            await teamService.schreibeGut(userId, newScore - vorher, monatsSchluessel(new Date()))
                .catch(warneUndWeiter(`Ping-Pong: Teampunkte für ${userId} nicht gutgeschrieben`));
        }
        return newScore;
    }

    convertScoreToNumber(score: string | number): number {
        if (!score || isNaN(Number(score))) {
            return 0;
        }
        return Number(score);
    }

    async setHighscore(userId: string, newScore: number) {
        await redisService.setSortedSet(PING_PONG_KEYS.highscore, userId, newScore)
    }

    // Der Team-Stand als eine Zeile unter der Bestenliste, z.B. "Teams: 🔥 Feuer 12 · 💧 Wasser 9 · …". Das
    // Emoji steht nur hier, nicht vor jedem Namen: dort sitzt schon das persönliche Morgengruß-Emoji.
    // null, solange die Teamwertung nicht läuft (TEAM_START) oder kein Team eine Rolle hat (nicht
    // eingerichtet). Teams ohne Rolle fehlen in der Zeile.
    async baueTeamZeile(): Promise<string | null> {
        if (!teamwertungLaeuft(monatsSchluessel(new Date()))) return null;
        const [teams, stand] = await Promise.all([teamService.holeTeams(), teamService.holeStand()]);
        const teile = stand
            .map(({team, punkte}) => ({team: teams.find(t => t.id === team)!, punkte}))
            .filter(({team}) => team.rolleId)
            .map(({team, punkte}) => `${team.emoji} ${team.name} ${punkte}`);
        return teile.length > 0 ? `Teams: ${teile.join(' · ')}` : null;
    }

    async handlePingPongHighscore(interaction: ChatInputCommandInteraction) {
        try {
            // 0-Punkte-Einträge raus: getScore legt jeden Duell-Teilnehmer im Sorted Set an, und wer
            // seine erste Partie nach dem Season-Reset verliert, steht dort mit 0 (der Abzug wird auf
            // 0 geklemmt). In einer Bestenliste haben solche Zeilen nichts zu suchen - waehleSieger
            // filtert aus demselben Grund.
            const highscore = (await redisService.getSortedSet(PING_PONG_KEYS.highscore)).filter(eintrag => eintrag.score > 0);
            // Die Liste nennt die laufende Season - sonst wundert sich am Monatsersten jemand
            // über die plötzlich leere Bestenliste.
            const ueberschrift = `**Bestenliste ${formatMonat(monatsSchluessel(new Date()))}**`;
            // Ein Fehler beim Team-Stand darf die Bestenliste nicht kosten.
            const teamZeile = await this.baueTeamZeile().catch(warneUndWeiter('Bestenliste: Team-Stand nicht abrufbar'));

            if (highscore.length === 0) {
                // Teampunkte ohne persönliche gibt es: wer gewinnt und danach verliert, steht wieder bei 0,
                // das Team behält den Punkt. Dann steht der Team-Stand trotzdem da.
                return await interaction.reply({
                    content: `${ueberschrift}\nNoch keine Punkte in dieser Season – fordert euch heraus!`
                        + (teamZeile ? `\n\n${teamZeile}` : ''),
                    allowedMentions: {parse: []},
                });
            }

            const namen = await holeAnzeigenamen(interaction.guild, highscore.map(item => item.value), 'Bestenliste');
            const serien = await Promise.all(
                highscore.map(item => this.getSerie(item.value))
            );
            // Persönliches Emoji aus dem Morgengruß als kleines Erkennungszeichen vor dem Namen -
            // dieselbe Rangfolge wie beim Gruß (manuell > gelernt > abgeleitet), die Methode wirft
            // nie (Fallback für alle). Funktionales Item-Icon wie die Sport-Aktivitäts-Labels,
            // keine Dekoration.
            const emojis = await greetingHandler.holePersoenlicheEmojis(highscore.map(item => item.value));

            const message = highscore
                .map((item, index) => {
                    const displayName = namen.get(item.value) ?? UNBEKANNTER_NAME;
                    const serie = serien[index] >= MIN_SERIE ? ` (${serien[index]} in Folge)` : '';
                    const emoji = emojiFuerNachricht(emojis[item.value], interaction.guild, item.value);
                    return `${index + 1}. ${emoji} ${displayName} - ${item.score}${serie}`;
                })
                .join('\n');

            // allowedMentions ist PFLICHT: die Zeilen tragen Anzeigenamen (Server oder gespeicherte
            // Userdaten), und die setzt jede Person selbst. Ein Anzeigename wie `<@…>` würde sonst
            // bei jedem Aufruf der Bestenliste jemanden anpingen (Nutzer-Mentions brauchen dafür
            // keinerlei Sonderrechte). Hier ist keine einzige Mention gewollt, also alles aus -
            // dasselbe Muster wie in der Ruhmeshalle nebenan.
            return await interaction.reply({
                content: `${ueberschrift}\n${message}\n`
                    + (teamZeile ? `\n${teamZeile}\n` : '')
                    + `Am Monatsende gewinnt Platz eins die Champion-Rolle`
                    + (teamZeile ? ` und das beste Team einen Platz in der Ruhmeshalle` : '')
                    + `, danach starten alle wieder bei 0 (frühere Sieger: \`/pingpong ruhmeshalle\`).`,
                allowedMentions: {parse: []},
            });
        } catch (error) {
            await meldeBefehlsFehler(interaction, 'Fehler beim Abrufen der Ping-Pong-Bestenliste:', error,
                'Es gab einen Fehler beim Abrufen der Highscores.');
        }
    }

    // Die längsten je erreichten Siegesserien - anders als die Bestenliste NICHT saisonal: der
    // Rekord überdauert sowohl die abgerissene Serie als auch den monatlichen Reset.
    async handleSerienrekorde(interaction: ChatInputCommandInteraction) {
        return this.zeigeSerienRangliste(interaction, {
            lade: () => pingPongService.getRekordBestenliste(),
            ueberschrift: '**Längste Siegesserien**',
            leer: `Noch keine Serie von mindestens ${MIN_SERIE} Siegen – da ist die Bestmarke frei.`,
            einheit: 'Siege in Folge',
            fehler: 'Die Serienrekorde konnten nicht abgerufen werden.',
        });
    }

    // Das Spiegelbild: die längsten je erlittenen Niederlagenserien, ebenfalls ohne Reset.
    async handlePechstraehnen(interaction: ChatInputCommandInteraction) {
        return this.zeigeSerienRangliste(interaction, {
            lade: () => pingPongService.getPechRekordBestenliste(),
            ueberschrift: '**Längste Pechsträhnen**',
            leer: `Noch niemand hat ${MIN_SERIE} Duelle in Folge verloren – bemerkenswert.`,
            einheit: 'Niederlagen in Folge',
            fehler: 'Die Pechsträhnen konnten nicht abgerufen werden.',
        });
    }

    // Gemeinsame Anzeige beider Serien-Ranglisten (Siege und Niederlagen).
    async zeigeSerienRangliste(interaction: ChatInputCommandInteraction, liste: {
        lade: () => Promise<{value: string; score: number}[]>,
        ueberschrift: string,
        leer: string,
        einheit: string,
        fehler: string,
    }) {
        try {
            // Rekorde unter MIN_SERIE raus: eine "Serie" von 1 hat jede Person, die je ein Duell
            // gespielt hat - das wären dieselben Karteileichen wie die 0-Punkte-Einträge in der
            // Bestenliste. Erzählt wird eine Serie ohnehin erst ab 2 (siehe formatSerie).
            const rekorde = (await liste.lade()).filter(eintrag => eintrag.score >= MIN_SERIE);

            if (rekorde.length === 0) {
                return await interaction.reply({
                    content: `${liste.ueberschrift}\n${liste.leer}`,
                    allowedMentions: {parse: []},
                });
            }

            const namen = await holeAnzeigenamen(interaction.guild, rekorde.map(item => item.value),
                liste.ueberschrift.replaceAll('*', ''));
            const emojis = await greetingHandler.holePersoenlicheEmojis(rekorde.map(item => item.value));

            const message = rekorde
                .map((item, index) => {
                    const displayName = namen.get(item.value) ?? UNBEKANNTER_NAME;
                    const emoji = emojiFuerNachricht(emojis[item.value], interaction.guild, item.value);
                    return `${index + 1}. ${emoji} ${displayName} - **${item.score}** ${liste.einheit}`;
                })
                .join('\n');

            // allowedMentions ist PFLICHT wie in der Bestenliste: die Zeilen tragen den selbst
            // gewählten `displayName`, ein Name wie `<@…>` würde sonst bei jedem Aufruf jemanden anpingen.
            return await interaction.reply({
                content: `${liste.ueberschrift}\n${message}\n`
                    + `Die Bestmarke bleibt vom Monatswechsel unberührt – anders als die Punkte in \`/pingpong bestenliste\`.`,
                allowedMentions: {parse: []},
            });
        } catch (error) {
            await meldeBefehlsFehler(interaction, `Fehler beim Abrufen der Ping-Pong-Rangliste (${liste.einheit}):`, error,
                liste.fehler);
        }
    }

    // /pingpong erfolge [person]: was jemand freigeschaltet hat und was noch offen ist. Seit 1.122.0
    // ephemer (User-Wunsch): die Übersicht ist auf mehrere Nachrichten angewachsen, öffentlich wäre
    // das Kanal-Rauschen. Angegeben wird weiter über die Freischalt-Zeile im Ergebnis. Der Name kommt
    // als Text, nicht als Erwähnung.
    async handleErfolge(interaction: ChatInputCommandInteraction) {
        try {
            const person = interaction.options.getUser('person') ?? interaction.user;
            if (person.bot) {
                return await interaction.reply({content: 'Bots spielen kein Ping-Pong.', flags: MessageFlags.Ephemeral});
            }

            const erfolge = new Set(await pingPongService.getErfolge(person.id));
            const namen = await holeAnzeigenamen(interaction.guild, [person.id], 'Ping-Pong-Erfolge');

            // Seit 1.122.0 passen nicht mehr alle Erfolge samt Bedingung in eine Nachricht.
            const [erste, ...rest] = teileInNachrichten(
                formatErfolgsUebersicht(namen.get(person.id) ?? UNBEKANNTER_NAME, erfolge));
            await interaction.reply({content: erste, allowedMentions: {parse: []}, flags: MessageFlags.Ephemeral});
            for (const nachricht of rest) {
                await interaction.followUp({content: nachricht, allowedMentions: {parse: []}, flags: MessageFlags.Ephemeral});
            }
            return;
        } catch (error) {
            await meldeBefehlsFehler(interaction, 'Fehler beim Abrufen der Ping-Pong-Erfolge:', error,
                'Es gab einen Fehler beim Abrufen der Erfolge.');
        }
    }

    async handleHilfe(interaction: ChatInputCommandInteraction) {
        return interaction.reply({
            content:
                `**Ping-Pong-Befehle**\n\n` +
                `**/pingpong herausfordern** – Duell gegen eine andere Person: sie nimmt per Button an, `
                + `gespielt wird auf ${POINTS_TO_WIN} gewonnene Ballwechsel (Sieg +${DUELL_WIN}, Niederlage -${DUELL_LOSS}, nie unter 0)\n` +
                `**/pingpong ansageduell** – Wie das Duell, aber du sagst den eigenen Sieg vorher an: `
                + `gewinnst du, gibt es **+${ANSAGE_BONUS}** Punkt extra – verlierst du, kostet es **${ANSAGE_MALUS}** Punkt zusätzlich\n` +
                `**/pingpong taktikduell** – Duell mit verdeckter Aktion: Schmetterball schlägt Lupfer, `
                + `Lupfer schlägt Konter, Konter schlägt Schmetterball (bei gleicher Wahl entscheidet der Ballwechsel)\n` +
                `**/pingpong rundlauf** – Rundlauf („Chinesisch") für mehrere: alle stellen sich per Button an die Platte, `
                + `dann fliegt Runde für Runde einer raus, bis die letzten beiden das Finale ausspielen. `
                + `Punkte nach Platzierung – die vorderen Plätze gewinnen, die hinteren zahlen drauf, `
                + `die beiden Finalisten bekommen **+${RUNDLAUF_FINAL_BONUS}** extra (mindestens ${MIN_RUNDLAUF}, höchstens ${MAX_RUNDLAUF} Leute)\n` +
                `**/pingpong rundlaeufe** – Alle offenen Rundläufe mit Link zum Mitmachen\n` +
                `**/pingpong doppel** – Doppel zu viert auf ${POINTS_TO_WIN} gewonnene Ballwechsel: mit \`partner\` als festes Team `
                + `(optional mit \`gegner1\`/\`gegner2\`), ohne Partner lost der Bot `
                + `die Teams aus. Punkte und Siegesserie pro Kopf wie im Duell\n` +
                `**/pingpong bestenliste** – Die Top 10 der laufenden Season, mit laufender Siegesserie\n` +
                `**/pingpong ruhmeshalle** – Champions und Siegerteams der vergangenen Monate\n` +
                `**/pingpong serienrekorde** · **/pingpong pechstraehnen** – Die längsten je erreichten Sieges- `
                + `bzw. Niederlagenserien (übersteht den Reset)\n` +
                `**/pingpong erfolge** – Freigeschaltete und offene Erfolge, mit \`person\` auch von anderen\n` +
                `**/pingpong rueckblick** – Dein Ping-Pong-Jahr, schonungslos\n` +
                `**/pingpong hilfe** – Zeigt diese Übersicht\n\n` +
                `**Seasons:** Die Punkte laufen monatsweise. Am Monatsende bekommt Platz eins die `
                + `Champion-Rolle und einen Eintrag in der Ruhmeshalle, danach starten alle wieder bei 0. `
                + `Bei Gleichstand entscheidet das Los.\n`
                + `**Teams:** Gewonnene Punkte zählen auch fürs Team, das beste kommt in die Ruhmeshalle.`,
            flags: MessageFlags.Ephemeral,
        });
    }
}

export default new PingPongHandler();
