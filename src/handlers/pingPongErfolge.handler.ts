import type {Spielart} from '../adventskalender/kalender.js';
import type {TaktikAktion} from './pingPong.handler.js';
import pingPongService from '../services/pingPong.service.js';
import pingPongSpieleService, {PingPongSpiel} from '../services/pingPongSpiele.service.js';
import {matchVon} from '../services/pingPongMatch.service.js';
import {serverEmoji} from '../services/serverEmoji.service.js';
import {formatTag} from '../services/zeit.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {ERFOLGE_KOMPLETT, ERFOLGE_LEER, FREISCHALTUNGEN} from '../data/pingpongTexte.js';

// Ping-Pong-Erfolge (Achievements): freischaltbar, ohne Einfluss auf die Punkte - also keine
// Balancing-Frage. Zwei Quellen: was das gerade gespielte Spiel liefert (Spielart, Satz, Serien,
// Punktestand) und seit 1.122.0 das Spielprotokoll (alles, was über viele Spiele zählt). Gespeichert
// wird nur, WAS freigeschaltet ist, nie vom Season-Reset berührt.
// Details: docs/features/pingpong.md, Abschnitt "Erfolge".
//
// Importiert vom Duell-Handler nur Typen (zur Laufzeit entfernt), damit kein Importzyklus entsteht:
// pingPong.handler ruft hier `pruefeErfolge` auf.

// Was ein Spiel über EINE Person weiß. Felder ohne Wert = in diesem Spiel nicht zutreffend
// (z.B. keine Serie für Rundlauf-Teilnehmer, die vor dem Finale rausgeflogen sind).
export interface ErfolgsAnlass {
    userId: string;
    art: Spielart;
    gewonnen: boolean;
    // Satz aus Sicht der Person. null, wenn kein Ballwechsel entschieden hat (Taktikduell nach
    // Aktion) oder die Person kein Match gespielt hat (Rundlauf vor dem Finale).
    satz: {eigene: number, gegner: number} | null;
    punkteNachher: number;
    siegesserie?: number;
    pechstraehne?: number;
    beendetePechstraehne?: number;
    // Nur beim Sieg im Taktikduell: mit welcher Aktion.
    taktikAktion?: TaktikAktion;
    // Nur im Rundlauf.
    teilnehmerzahl?: number;
}

// Ein Match aus dem Spielprotokoll, aus Sicht der Person.
export interface VerlaufsMatch {
    spiel: PingPongSpiel;
    gewonnen: boolean;
    gegner: string[];
    partner: string[];
    satz: {eigene: number, gegner: number} | null;
    // Die längste Siegesserie eines Gegners, die dieses Match beendet hat (0 ohne Sieg).
    beendeteGegnerSerie: number;
}

// Alles, was das Spielprotokoll über eine Person weiß, chronologisch.
export interface Verlauf {
    userId: string;
    // Jede Teilnahme, auch wer im Rundlauf vor dem Finale rausflog.
    spiele: PingPongSpiel[];
    // Nur echte Matches (im Rundlauf das Finale), dieselbe Linie wie bei Serien und Rückblick.
    matches: VerlaufsMatch[];
}

interface ErfolgsKontext {
    // Alle Aktionen, mit denen die Person je ein Taktikduell gewonnen hat (dieses Spiel eingerechnet).
    taktikSiege: ReadonlySet<string>;
    // In wie vielen Seasons die Person 100 Punkte erreicht hat (dieses Spiel eingerechnet).
    seasonsUeber100: number;
    // Die IDs aller Verlaufs-Erfolge, die das Protokoll samt diesem Spiel erfüllt.
    imVerlauf: ReadonlySet<string>;
}

interface Erfolg {
    // Die ID steht in Redis: NIE umbenennen, sonst verlieren alle diesen Erfolg. Name und
    // Beschreibung dürfen sich ändern.
    id: string;
    name: string;
    beschreibung: string;
    // Name eines Server-Emojis, das vor dem Namen steht (User-Wunsch, Ausnahme von der
    // Emoji-Sparsamkeit in der Rolle eines Item-Icons). Fehlt es auf dem Server, steht nur der Name.
    emoji?: string;
    // Genau eine der beiden Quellen: das gerade gespielte Spiel oder das Spielprotokoll.
    erreicht?: (anlass: ErfolgsAnlass, kontext: ErfolgsKontext) => boolean;
    imVerlauf?: (verlauf: Verlauf) => boolean;
}

const sieg = (art: Spielart) => (a: ErfolgsAnlass) => a.gewonnen && a.art === art;

// --- Bausteine für die Verlaufs-Erfolge ---------------------------------------------------------

const knappVerloren = (m: VerlaufsMatch) => !m.gewonnen && m.satz !== null && m.satz.eigene === m.satz.gegner - 1;
const knappGewonnen = (m: VerlaufsMatch) => m.gewonnen && m.satz !== null && m.satz.gegner === m.satz.eigene - 1;
const zuNullGewonnen = (m: VerlaufsMatch) => m.gewonnen && m.satz?.gegner === 0;
const zuNullVerloren = (m: VerlaufsMatch) => !m.gewonnen && m.satz?.eigene === 0;

// Wie viele Matches am Stück erfüllen die Bedingung höchstens?
function laengsteFolge(matches: VerlaufsMatch[], passt: (m: VerlaufsMatch) => boolean): number {
    let laengste = 0;
    let aktuell = 0;
    for (const match of matches) {
        aktuell = passt(match) ? aktuell + 1 : 0;
        laengste = Math.max(laengste, aktuell);
    }
    return laengste;
}

// Gibt es irgendwo Matches am Stück mit genau diesem Ausgang (true = gewonnen)?
function hatAbfolge(matches: VerlaufsMatch[], muster: boolean[]): boolean {
    const ausgaenge = matches.map(m => m.gewonnen);
    for (let start = 0; start + muster.length <= ausgaenge.length; start++) {
        if (muster.every((gewonnen, i) => ausgaenge[start + i] === gewonnen)) return true;
    }
    return false;
}

const mal = (anzahl: number, ausgang: boolean) => Array<boolean>(anzahl).fill(ausgang);

function zaehle<T>(werte: T[]): Map<T, number> {
    const zaehler = new Map<T, number>();
    for (const wert of werte) zaehler.set(wert, (zaehler.get(wert) ?? 0) + 1);
    return zaehler;
}

const meiste = <T>(werte: T[]) => Math.max(0, ...zaehle(werte).values());
const verschiedene = <T>(werte: T[]) => new Set(werte).size;
const siege = (v: Verlauf) => v.matches.filter(m => m.gewonnen);
const tagVon = (spiel: PingPongSpiel) => formatTag(new Date(spiel.zeit));

// Ein Sieg zu einer bestimmten Uhrzeit (lokal, Host = Europe/Berlin).
const siegUm = (passt: (stunde: number, minute: number) => boolean) => (v: Verlauf) => siege(v).some(m => {
    const zeit = new Date(m.spiel.zeit);
    return passt(zeit.getHours(), zeit.getMinutes());
});

const taktikSiege = (aktion: TaktikAktion) => (v: Verlauf) =>
    siege(v).filter(m => m.spiel.art === 'taktik' && m.spiel.aktionen?.[v.userId] === aktion).length >= 10;

// Hintereinander verloren, und unter den Gegnern dieser Pechsträhne fünf verschiedene.
function alleGegenMich(v: Verlauf): boolean {
    let gegner = new Set<string>();
    for (const match of v.matches) {
        gegner = match.gewonnen ? new Set() : new Set([...gegner, ...match.gegner]);
        if (gegner.size >= 5) return true;
    }
    return false;
}

// Gewonnen gegen jemanden, gegen den das Match davor verloren ging.
function revanche(v: Verlauf): boolean {
    const zuletztGewonnen = new Map<string, boolean>();
    for (const match of v.matches) {
        if (match.gewonnen && match.gegner.some(id => zuletztGewonnen.get(id) === false)) return true;
        for (const id of match.gegner) zuletztGewonnen.set(id, match.gewonnen);
    }
    return false;
}

// An einem Tag in allen fünf Spielarten gewonnen.
function platteGehoertMir(v: Verlauf): boolean {
    const artenJeTag = new Map<string, Set<Spielart>>();
    for (const match of siege(v)) {
        const tag = tagVon(match.spiel);
        const arten = artenJeTag.get(tag) ?? new Set<Spielart>();
        arten.add(match.spiel.art);
        if (arten.size >= 5) return true;
        artenJeTag.set(tag, arten);
    }
    return false;
}

// Reihenfolge = Anzeigereihenfolge in /pingpong erfolge und in der Freischalt-Zeile.
// Schwellen der Verlaufs-Erfolge (1.122.0) am Spielprotokoll gemessen (Stand 2026-12-22, 3.493 Spiele,
// 24 Leute): Rekord 133 Spiele an einem Tag, 471 Matches gegen dieselbe Person, 21 verschiedene Gegner.
export const ERFOLGE: Erfolg[] = [
    {id: 'duell-sieg', name: 'Aufschlag', beschreibung: 'Ein Duell gewonnen.', erreicht: sieg('duell')},
    {id: 'ansage-sieg', name: 'Große Worte, große Taten', beschreibung: 'Ein Ansage-Duell gewonnen.', erreicht: sieg('ansage')},
    {id: 'taktik-sieg', name: 'Durchschaut', beschreibung: 'Ein Taktikduell gewonnen.', erreicht: sieg('taktik')},
    {id: 'rundlauf-sieg', name: 'Letzte Person an der Platte', beschreibung: 'Einen Rundlauf gewonnen.', erreicht: sieg('rundlauf')},
    {id: 'doppel-sieg', name: 'Teamgeist', beschreibung: 'Ein Doppel gewonnen.', erreicht: sieg('doppel')},
    // "allrounder" prüft ermittleNeueErfolge gesondert, er hängt an den fünf darüber.
    {id: 'allrounder', name: 'Allrounder', beschreibung: 'In jeder Spielart mindestens einmal gewonnen.', erreicht: () => false},
    {id: 'platte-gehoert-mir', name: 'Die Platte gehört mir', beschreibung: 'An einem Tag in jeder Spielart gewonnen.',
        imVerlauf: platteGehoertMir},

    {id: 'zu-null', name: 'Zu null', beschreibung: 'Ein Match 3:0 gewonnen.',
        erreicht: a => a.gewonnen && a.satz?.gegner === 0},
    {id: 'abriss-3', name: 'Abrisskommando', beschreibung: 'Drei Matches in Folge 3:0 gewonnen.',
        imVerlauf: v => laengsteFolge(v.matches, zuNullGewonnen) >= 3},
    {id: 'krimi', name: 'Nervenstark', beschreibung: 'Ein Match 3:2 gewonnen.',
        erreicht: a => a.gewonnen && a.satz !== null && a.satz.gegner === a.satz.eigene - 1},
    {id: 'netz-liebling-5', name: 'Liebling des Netztrolls', beschreibung: 'Fünf Matches in Folge 3:2 gewonnen.',
        imVerlauf: v => laengsteFolge(v.matches, knappGewonnen) >= 5},
    {id: 'netztroll', name: 'Vom Netztroll verschaukelt', beschreibung: 'Ein Match 2:3 verloren.',
        erreicht: a => !a.gewonnen && a.satz !== null && a.satz.eigene === a.satz.gegner - 1},
    {id: 'knapp-3', name: 'Knapp daneben ist auch vorbei', beschreibung: 'Drei Matches in Folge 2:3 verloren.',
        imVerlauf: v => laengsteFolge(v.matches, knappVerloren) >= 3},
    {id: 'netz-fluch-5', name: 'Fluch des Netztrolls', beschreibung: 'Fünf Matches in Folge 2:3 verloren.',
        imVerlauf: v => laengsteFolge(v.matches, knappVerloren) >= 5},
    {id: 'netz-opfer', name: 'Opfergabe an den Netztroll', beschreibung: 'Ein Match 0:3 verloren.',
        imVerlauf: v => v.matches.some(zuNullVerloren)},
    {id: 'ball-schuld-50', name: 'Der Ball ist schuld!', beschreibung: '50 Matches 0:3 verloren.',
        imVerlauf: v => v.matches.filter(zuNullVerloren).length >= 50},

    {id: 'serie-3', name: 'Hattrick', beschreibung: 'Drei Siege in Folge.', erreicht: a => (a.siegesserie ?? 0) >= 3},
    {id: 'serie-5', name: 'Nicht zu bremsen', beschreibung: 'Fünf Siege in Folge.', erreicht: a => (a.siegesserie ?? 0) >= 5},
    {id: 'serie-10', name: 'Unantastbar', beschreibung: 'Zehn Siege in Folge.', erreicht: a => (a.siegesserie ?? 0) >= 10},
    {id: 'serienkiller', name: 'Serienkiller', beschreibung: 'Die Siegesserie eines Gegners von mindestens fünf Siegen beendet.',
        imVerlauf: v => v.matches.some(m => m.beendeteGegnerSerie >= 5)},
    {id: 'comeback', name: 'Comeback', beschreibung: 'Eine Pechsträhne von mindestens fünf Niederlagen mit einem Sieg beendet.',
        erreicht: a => (a.beendetePechstraehne ?? 0) >= 5},
    {id: 'netz-weint', name: 'Der Netztroll weint', beschreibung: 'Nach zehn Niederlagen in Folge wieder gewonnen.',
        imVerlauf: v => hatAbfolge(v.matches, [...mal(10, false), true])},
    {id: 'unverwuestlich', name: 'Unverwüstlich', beschreibung: 'Zehn Niederlagen in Folge eingesteckt.',
        erreicht: a => (a.pechstraehne ?? 0) >= 10},
    {id: 'alle-gegen-mich', name: 'Alle gegen mich', beschreibung: 'Hintereinander gegen fünf verschiedene Personen verloren.',
        imVerlauf: alleGegenMich},
    {id: 'achterbahn', name: 'Achterbahnfahrt', beschreibung: 'Zehn Matches in Folge abwechselnd gewonnen und verloren.',
        imVerlauf: v => hatAbfolge(v.matches, mal(5, true).flatMap(() => [true, false]))
            || hatAbfolge(v.matches, mal(5, true).flatMap(() => [false, true]))},
    {id: 'totalschaden', name: 'Emotionaler Totalschaden', beschreibung: 'Direkt nach fünf Siegen in Folge fünf Niederlagen in Folge.',
        imVerlauf: v => hatAbfolge(v.matches, [...mal(5, true), ...mal(5, false)])},
    {id: 'revanche', name: 'Revanche gelungen', beschreibung: 'Gegen jemanden gewonnen, gegen den das Match davor verloren ging.',
        imVerlauf: revanche},

    {id: 'taktikfuchs', name: 'Taktikfuchs', beschreibung: 'Mit Schmetterball, Konter und Lupfer je ein Taktikduell gewonnen.',
        erreicht: (_a, {taktikSiege}) => taktikSiege.size >= 3},
    {id: 'schmetterball-10', name: 'Schmetterlingseffekt', beschreibung: 'Zehn Taktikduelle mit einem Schmetterball gewonnen.',
        imVerlauf: taktikSiege('schmetterball')},
    {id: 'konter-10', name: 'Retourkutsche', beschreibung: 'Zehn Taktikduelle mit einem Konter gewonnen.',
        imVerlauf: taktikSiege('konter')},
    {id: 'lupfer-10', name: 'Überflieger', beschreibung: 'Zehn Taktikduelle mit einem Lupfer gewonnen.',
        imVerlauf: taktikSiege('lupfer')},
    {id: 'grosse-klappe-25', name: 'Große Klappe, nichts dahinter', beschreibung: '25 selbst angesagte Ansage-Duelle verloren.',
        imVerlauf: v => v.matches.filter(m => !m.gewonnen && m.spiel.art === 'ansage' && m.spiel.ansager === v.userId).length >= 25},
    {id: 'volles-haus', name: 'Volles Haus', beschreibung: 'Einen Rundlauf mit mindestens sechs Leuten gewonnen.',
        erreicht: a => a.gewonnen && a.art === 'rundlauf' && (a.teilnehmerzahl ?? 0) >= 6},
    {id: 'zweiter-50', name: 'Der ewige Zweite', beschreibung: '50-mal Zweiter im Rundlauf geworden.',
        imVerlauf: v => v.spiele.filter(s => s.art === 'rundlauf' && s.verlierer[0] === v.userId).length >= 50},
    {id: 'duo-25', name: 'Eingespieltes Duo', beschreibung: '25 Doppel mit demselben Teampartner gewonnen.',
        imVerlauf: v => meiste(siege(v).filter(m => m.spiel.art === 'doppel').flatMap(m => m.partner)) >= 25},
    {id: 'partnertausch-10', name: 'Partnertausch', beschreibung: 'Mit zehn verschiedenen Teampartnern ein Doppel gewonnen.',
        imVerlauf: v => verschiedene(siege(v).filter(m => m.spiel.art === 'doppel').flatMap(m => m.partner)) >= 10},

    {id: 'spiele-100', name: 'Inventar der Turnhalle', beschreibung: '100 Spiele bestritten.', imVerlauf: v => v.spiele.length >= 100},
    {id: 'spiele-500', name: 'Lebenslanges Plattenrecht', beschreibung: '500 Spiele bestritten.', imVerlauf: v => v.spiele.length >= 500},
    {id: 'spiele-1000', name: 'Ping-Pong-Urgestein', beschreibung: '1.000 Spiele bestritten.', imVerlauf: v => v.spiele.length >= 1000},
    {id: 'tag-100', name: 'Ich kann jederzeit aufhören', beschreibung: '100 Spiele an einem Tag bestritten.',
        imVerlauf: v => meiste(v.spiele.map(tagVon)) >= 100},
    {id: 'erzfeind-250', name: 'Erzfeindschaft', beschreibung: '250 Matches gegen dieselbe Person gespielt.',
        imVerlauf: v => meiste(v.matches.flatMap(m => m.gegner)) >= 250},
    {id: 'gegner-20', name: 'Schlägersammler', beschreibung: 'Gegen 20 verschiedene Personen gespielt.',
        imVerlauf: v => verschiedene(v.matches.flatMap(m => m.gegner)) >= 20},
    {id: 'besiegt-10', name: 'Trophäensammler', beschreibung: 'Gegen zehn verschiedene Personen gewonnen.',
        imVerlauf: v => verschiedene(siege(v).flatMap(m => m.gegner)) >= 10},
    {id: 'besiegt-15', name: 'Schreckgespenst der Platte', beschreibung: 'Gegen 15 verschiedene Personen gewonnen.',
        imVerlauf: v => verschiedene(siege(v).flatMap(m => m.gegner)) >= 15},

    {id: 'frueh-uebt-sich', name: 'Früh übt sich', beschreibung: 'Zwischen 5 und 7 Uhr ein Match gewonnen.',
        imVerlauf: siegUm(stunde => stunde >= 5 && stunde < 7)},
    {id: 'uhrzeit-1304', name: '1304', beschreibung: 'Um 13:04 Uhr ein Match gewonnen.',
        imVerlauf: siegUm((stunde, minute) => stunde === 13 && minute === 4)},
    {id: 'nachtschwaermer', name: 'Nachtschwärmer', beschreibung: 'Zwischen Mitternacht und 4 Uhr ein Match gewonnen.',
        imVerlauf: siegUm(stunde => stunde < 4)},

    {id: 'zweistellig', name: 'Zweistellig', beschreibung: 'In einer Season zehn Punkte erreicht.', erreicht: a => a.punkteNachher >= 10},
    {id: 'viertelhundert', name: 'Viertelhundert', beschreibung: 'In einer Season 25 Punkte erreicht.', erreicht: a => a.punkteNachher >= 25},
    // Seit 1.114.0: die Spitze lag schon im Dezember 2026 bei 80+ Punkten pro Season.
    {id: 'halbes-hundert', name: 'Halbes Hundert', beschreibung: 'In einer Season 50 Punkte erreicht.', erreicht: a => a.punkteNachher >= 50},
    {id: 'punkte-67', name: 'Six Seven', beschreibung: 'In einer Season auf genau 67 Punkten gelandet.', emoji: '67',
        erreicht: a => a.punkteNachher === 67},
    {id: 'punkte-69', name: 'Nice', beschreibung: 'In einer Season auf genau 69 Punkten gelandet.', emoji: '69',
        erreicht: a => a.punkteNachher === 69},
    {id: 'dreiviertel', name: 'Dreiviertel', beschreibung: 'In einer Season 75 Punkte erreicht.', erreicht: a => a.punkteNachher >= 75},
    {id: 'dreistellig', name: 'Dreistellig', beschreibung: 'In einer Season 100 Punkte erreicht.', erreicht: a => a.punkteNachher >= 100},
    {id: 'wiederholungstaeter', name: 'Wiederholungstäter', beschreibung: 'In drei verschiedenen Seasons 100 Punkte erreicht.',
        erreicht: (_a, {seasonsUeber100}) => seasonsUeber100 >= 3},
    {id: 'legende', name: 'Legende der Platte', beschreibung: 'In einer Season 150 Punkte erreicht.', erreicht: a => a.punkteNachher >= 150},
];

const SPIELART_SIEGE = ['duell-sieg', 'ansage-sieg', 'taktik-sieg', 'rundlauf-sieg', 'doppel-sieg'];

// Baut den Verlauf einer Person aus dem Spielprotokoll (chronologisch). Die Siegesserien laufen dabei
// für alle mit, wie in verarbeiteSerie: Sieger zählen hoch, wer das Match verliert, fällt auf 0 (im
// Rundlauf nur das Finale). Daraus ergibt sich, wessen Serie die Person beendet hat. Rein, exportiert.
export function baueVerlauf(userId: string, alle: PingPongSpiel[]): Verlauf {
    const serien = new Map<string, number>();
    const spiele: PingPongSpiel[] = [];
    const matches: VerlaufsMatch[] = [];
    for (const spiel of alle) {
        if (spiel.sieger.includes(userId) || spiel.verlierer.includes(userId)) spiele.push(spiel);
        const match = matchVon(spiel, userId);
        if (match) {
            const satz = spiel.satz && (match.gewonnen
                ? {eigene: spiel.satz.sieger, gegner: spiel.satz.verlierer}
                : {eigene: spiel.satz.verlierer, gegner: spiel.satz.sieger});
            const beendeteGegnerSerie = match.gewonnen ? Math.max(0, ...match.gegner.map(id => serien.get(id) ?? 0)) : 0;
            matches.push({spiel, ...match, satz, beendeteGegnerSerie});
        }
        for (const id of spiel.sieger) serien.set(id, (serien.get(id) ?? 0) + 1);
        for (const id of spiel.art === 'rundlauf' ? spiel.verlierer.slice(0, 1) : spiel.verlierer) serien.set(id, 0);
    }
    return {userId, spiele, matches};
}

// Welche Verlaufs-Erfolge erfüllt dieser Verlauf? Rein, exportiert + getestet.
export function erfuellteVerlaufsErfolge(verlauf: Verlauf): Set<string> {
    return new Set(ERFOLGE.filter(e => e.imVerlauf?.(verlauf)).map(e => e.id));
}

// Reine Funktion: welche Erfolge schaltet dieses Spiel frei, die die Person noch nicht hat?
// Exportiert + getestet.
export function ermittleNeueErfolge(anlass: ErfolgsAnlass, bisher: ReadonlySet<string>,
                                    kontext: Partial<ErfolgsKontext> = {}): string[] {
    const voll: ErfolgsKontext = {taktikSiege: new Set(), seasonsUeber100: 0, imVerlauf: new Set(), ...kontext};
    const neu = ERFOLGE
        .filter(erfolg => !bisher.has(erfolg.id)
            && (erfolg.erreicht?.(anlass, voll) || voll.imVerlauf.has(erfolg.id)))
        .map(erfolg => erfolg.id);

    const alle = new Set([...bisher, ...neu]);
    if (!bisher.has('allrounder') && SPIELART_SIEGE.every(id => alle.has(id))) {
        neu.push('allrounder');
    }
    // In Anzeigereihenfolge, auch wenn der Allrounder oben nachträglich dazukam.
    return ERFOLGE.map(e => e.id).filter(id => neu.includes(id));
}

export function erfolgsName(id: string): string | undefined {
    return ERFOLGE.find(e => e.id === id)?.name;
}

// "**Hattrick**", bei Erfolgen mit Server-Emoji davor das Emoji.
function anzeigeName(erfolg: Erfolg): string {
    const emoji = erfolg.emoji ? serverEmoji(erfolg.emoji) : null;
    return emoji ? `${emoji} **${erfolg.name}**` : `**${erfolg.name}**`;
}

// Name samt Bedingung, wie in der Übersicht: "**Hattrick** – Drei Siege in Folge."
function mitBedingung(id: string): string {
    const erfolg = ERFOLGE.find(e => e.id === id);
    return erfolg ? `${anzeigeName(erfolg)} – ${erfolg.beschreibung}` : `**${id}**`;
}

// Die Zeile im Ergebnis. Die Erwähnung bleibt <@id>: Ergebnisse sind Bearbeitungen, `erwaehnteUser`
// gibt die Genannten frei, benachrichtigt wird niemand (siehe CLAUDE.md, allowedMentions).
// Der Wortlaut wechselt (data/pingpongTexte.ts), Person und Liste stehen in jeder Fassung.
// Zu jedem Erfolg steht die Bedingung dabei, damit man sieht, wofür es ihn gab (User-Wunsch
// 2026-12-13): einer passt in die Zeile, mehrere werden zur Liste darunter.
export function formatFreischaltung(userId: string, ids: string[]): string {
    const liste = ids.length === 1
        ? mitBedingung(ids[0])
        : ids.map(id => `\n- ${mitBedingung(id)}`).join('');
    return waehleZufaellig(FREISCHALTUNGEN)(`<@${userId}>`, liste, ids.length);
}

// Erfolge, deren Bedingung schon VOR diesem Spiel erfüllt war (das Protokoll reicht bis Juli 2026
// zurück, die Verlaufs-Erfolge gibt es erst seit 1.122.0): eine gemeinsame, knappe Zeile statt der
// vollen Liste, sonst sprengte das erste Ergebnis nach dem Deploy das 2000-Zeichen-Limit.
export function formatNachtrag(nachgetragen: {userId: string, anzahl: number}[]): string {
    const personen = nachgetragen.map(({userId, anzahl}) => `<@${userId}> (${anzahl})`).join(', ');
    return `Aus früheren Spielen nachgetragen: ${personen}. Die Liste steht unter /pingpong erfolge.`;
}

// Prüft die Erfolge aller Beteiligten eines Spiels und schaltet frei, was neu ist. Liefert die
// Zeilen fürs Ergebnis. `spiel` ist das gerade gespielte, es steht noch nicht im Protokoll (das
// schreibt spieleEinmal erst nach der Auswertung). Wirft nie: die Punkte sind zu diesem Zeitpunkt
// schon gebucht, ein Fehler hier darf das Ergebnis nicht kosten - es fehlt dann nur die Zeile (und der
// Erfolg kommt beim nächsten passenden Spiel).
export async function pruefeErfolge(anlaesse: ErfolgsAnlass[], spiel: PingPongSpiel): Promise<string[]> {
    // Einmal für alle Beteiligten. Ohne Protokoll fallen nur die Verlaufs-Erfolge diesmal aus.
    let protokoll: PingPongSpiel[] | null = null;
    try {
        protokoll = await pingPongSpieleService.getAlleSpiele(new Date(spiel.zeit));
    } catch (error) {
        console.error('Ping-Pong: Spielprotokoll für die Erfolge nicht lesbar, Verlaufs-Erfolge fallen diesmal aus:', error);
    }

    const zeilen: string[] = [];
    const nachgetragen: {userId: string, anzahl: number}[] = [];
    for (const anlass of anlaesse) {
        try {
            const bisher = new Set(await pingPongService.getErfolge(anlass.userId));
            const taktikSiege = anlass.gewonnen && anlass.taktikAktion
                ? new Set(await pingPongService.merkeTaktikSieg(anlass.userId, anlass.taktikAktion))
                : new Set<string>();
            // Die laufende Season steht im Monatsmarker der Abrechnung (bis zum Reset die alte).
            const seasonsUeber100 = anlass.punkteNachher >= 100
                ? await pingPongService.merkeSeasonUeber100(anlass.userId,
                    await pingPongService.getLastSeason() ?? formatTag(new Date(spiel.zeit)).slice(0, 7))
                : 0;
            const schonVorher = protokoll ? erfuellteVerlaufsErfolge(baueVerlauf(anlass.userId, protokoll)) : new Set<string>();
            const imVerlauf = protokoll ? erfuellteVerlaufsErfolge(baueVerlauf(anlass.userId, [...protokoll, spiel])) : new Set<string>();

            const verdient: string[] = [];
            const nachzutragen: string[] = [];
            for (const id of ermittleNeueErfolge(anlass, bisher, {taktikSiege, seasonsUeber100, imVerlauf})) {
                // SADD meldet, ob der Eintrag neu war: laufen zwei Spiele derselben Person
                // gleichzeitig, wird ein Erfolg trotzdem nur einmal verkündet.
                if (!await pingPongService.schalteErfolgFrei(anlass.userId, id)) continue;
                (schonVorher.has(id) ? nachzutragen : verdient).push(id);
            }
            if (verdient.length > 0) zeilen.push(formatFreischaltung(anlass.userId, verdient));
            if (nachzutragen.length > 0) nachgetragen.push({userId: anlass.userId, anzahl: nachzutragen.length});
        } catch (error) {
            console.error(`Ping-Pong: Erfolge für ${anlass.userId} konnten nicht geprüft werden:`, error);
        }
    }
    if (nachgetragen.length > 0) zeilen.push(formatNachtrag(nachgetragen));
    return zeilen;
}

// Zeilen für /pingpong erfolge, der Aufrufer verteilt sie auf Nachrichten (seit 1.122.0 passen nicht
// mehr alle Erfolge in eine). `name` ist schon Markdown-entschärft (holeAnzeigenamen).
// Unbekannte IDs (ein Erfolg, den es nicht mehr gibt) fallen still heraus.
export function formatErfolgsUebersicht(name: string, freigeschaltet: ReadonlySet<string>): string[] {
    const zeile = (e: Erfolg) => `${anzeigeName(e)} – ${e.beschreibung}`;
    const hat = ERFOLGE.filter(e => freigeschaltet.has(e.id));
    const offen = ERFOLGE.filter(e => !freigeschaltet.has(e.id));

    return [
        `**Erfolge von ${name}** (${hat.length} von ${ERFOLGE.length})`,
        '',
        ...(hat.length > 0 ? ['Freigeschaltet:', ...hat.map(zeile)] : [waehleZufaellig(ERFOLGE_LEER)]),
        '',
        ...(offen.length > 0 ? ['Noch offen:', ...offen.map(zeile)] : [waehleZufaellig(ERFOLGE_KOMPLETT)]),
    ];
}
