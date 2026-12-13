import type {Spielart} from '../adventskalender/kalender.js';
import type {TaktikAktion} from './pingPong.handler.js';
import pingPongService from '../services/pingPong.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {ERFOLGE_KOMPLETT, ERFOLGE_LEER, FREISCHALTUNGEN} from '../data/pingpongTexte.js';

// Ping-Pong-Erfolge (Achievements): freischaltbar, ohne Einfluss auf die Punkte - also keine
// Balancing-Frage. Abgeleitet wird alles aus dem, was ein Spiel ohnehin liefert (Spielart, Satz,
// Serien, Punktestand). Gespeichert wird nur, WAS freigeschaltet ist, nie vom Season-Reset berührt.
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

interface Erfolg {
    // Die ID steht in Redis: NIE umbenennen, sonst verlieren alle diesen Erfolg. Name und
    // Beschreibung dürfen sich ändern.
    id: string;
    name: string;
    beschreibung: string;
    erreicht: (anlass: ErfolgsAnlass, kontext: {taktikSiege: ReadonlySet<string>}) => boolean;
}

const sieg = (art: Spielart) => (a: ErfolgsAnlass) => a.gewonnen && a.art === art;

// Reihenfolge = Anzeigereihenfolge in /pingpong erfolge und in der Freischalt-Zeile.
export const ERFOLGE: Erfolg[] = [
    {id: 'duell-sieg', name: 'Aufschlag', beschreibung: 'Ein Duell gewonnen.', erreicht: sieg('duell')},
    {id: 'ansage-sieg', name: 'Große Worte, große Taten', beschreibung: 'Ein Ansage-Duell gewonnen.', erreicht: sieg('ansage')},
    {id: 'taktik-sieg', name: 'Durchschaut', beschreibung: 'Ein Taktikduell gewonnen.', erreicht: sieg('taktik')},
    {id: 'rundlauf-sieg', name: 'Letzte Person an der Platte', beschreibung: 'Einen Rundlauf gewonnen.', erreicht: sieg('rundlauf')},
    {id: 'doppel-sieg', name: 'Teamgeist', beschreibung: 'Ein Doppel gewonnen.', erreicht: sieg('doppel')},
    // "allrounder" prüft ermittleNeueErfolge gesondert, er hängt an den fünf darüber.
    {id: 'allrounder', name: 'Allrounder', beschreibung: 'In jeder Spielart mindestens einmal gewonnen.', erreicht: () => false},
    {id: 'zu-null', name: 'Zu null', beschreibung: 'Ein Match 3:0 gewonnen.',
        erreicht: a => a.gewonnen && a.satz?.gegner === 0},
    {id: 'krimi', name: 'Nervenstark', beschreibung: 'Ein Match 3:2 gewonnen.',
        erreicht: a => a.gewonnen && a.satz !== null && a.satz.gegner === a.satz.eigene - 1},
    {id: 'netztroll', name: 'Vom Netztroll verschaukelt', beschreibung: 'Ein Match 2:3 verloren.',
        erreicht: a => !a.gewonnen && a.satz !== null && a.satz.eigene === a.satz.gegner - 1},
    {id: 'serie-3', name: 'Hattrick', beschreibung: 'Drei Siege in Folge.', erreicht: a => (a.siegesserie ?? 0) >= 3},
    {id: 'serie-5', name: 'Nicht zu bremsen', beschreibung: 'Fünf Siege in Folge.', erreicht: a => (a.siegesserie ?? 0) >= 5},
    {id: 'serie-10', name: 'Unantastbar', beschreibung: 'Zehn Siege in Folge.', erreicht: a => (a.siegesserie ?? 0) >= 10},
    {id: 'comeback', name: 'Comeback', beschreibung: 'Eine Pechsträhne von mindestens fünf Niederlagen mit einem Sieg beendet.',
        erreicht: a => (a.beendetePechstraehne ?? 0) >= 5},
    {id: 'unverwuestlich', name: 'Unverwüstlich', beschreibung: 'Zehn Niederlagen in Folge eingesteckt.',
        erreicht: a => (a.pechstraehne ?? 0) >= 10},
    {id: 'taktikfuchs', name: 'Taktikfuchs', beschreibung: 'Mit Schmetterball, Konter und Lupfer je ein Taktikduell gewonnen.',
        erreicht: (_a, {taktikSiege}) => taktikSiege.size >= 3},
    {id: 'volles-haus', name: 'Volles Haus', beschreibung: 'Einen Rundlauf mit mindestens sechs Leuten gewonnen.',
        erreicht: a => a.gewonnen && a.art === 'rundlauf' && (a.teilnehmerzahl ?? 0) >= 6},
    {id: 'zweistellig', name: 'Zweistellig', beschreibung: 'In einer Season zehn Punkte erreicht.', erreicht: a => a.punkteNachher >= 10},
    {id: 'viertelhundert', name: 'Viertelhundert', beschreibung: 'In einer Season 25 Punkte erreicht.', erreicht: a => a.punkteNachher >= 25},
    // Seit 1.114.0: die Spitze lag schon im Dezember 2026 bei 80+ Punkten pro Season.
    {id: 'halbes-hundert', name: 'Halbes Hundert', beschreibung: 'In einer Season 50 Punkte erreicht.', erreicht: a => a.punkteNachher >= 50},
    {id: 'dreiviertel', name: 'Dreiviertel', beschreibung: 'In einer Season 75 Punkte erreicht.', erreicht: a => a.punkteNachher >= 75},
    {id: 'dreistellig', name: 'Dreistellig', beschreibung: 'In einer Season 100 Punkte erreicht.', erreicht: a => a.punkteNachher >= 100},
    {id: 'legende', name: 'Legende der Platte', beschreibung: 'In einer Season 150 Punkte erreicht.', erreicht: a => a.punkteNachher >= 150},
];

const SPIELART_SIEGE = ['duell-sieg', 'ansage-sieg', 'taktik-sieg', 'rundlauf-sieg', 'doppel-sieg'];

// Reine Funktion: welche Erfolge schaltet dieses Spiel frei, die die Person noch nicht hat?
// `taktikSiege` = alle Aktionen, mit denen die Person je ein Taktikduell gewonnen hat, dieses Spiel
// schon eingerechnet. Exportiert + getestet.
export function ermittleNeueErfolge(anlass: ErfolgsAnlass, bisher: ReadonlySet<string>,
                                    taktikSiege: ReadonlySet<string> = new Set()): string[] {
    const neu = ERFOLGE
        .filter(erfolg => !bisher.has(erfolg.id) && erfolg.erreicht(anlass, {taktikSiege}))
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

// Name samt Bedingung, wie in der Übersicht: "**Hattrick** – Drei Siege in Folge."
function mitBedingung(id: string): string {
    const erfolg = ERFOLGE.find(e => e.id === id);
    return erfolg ? `**${erfolg.name}** – ${erfolg.beschreibung}` : `**${id}**`;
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

// Prüft die Erfolge aller Beteiligten eines Spiels und schaltet frei, was neu ist. Liefert die
// Zeilen fürs Ergebnis. Wirft nie: die Punkte sind zu diesem Zeitpunkt schon gebucht, ein Fehler
// hier darf das Ergebnis nicht kosten - es fehlt dann nur die Zeile (und der Erfolg kommt beim
// nächsten passenden Spiel).
export async function pruefeErfolge(anlaesse: ErfolgsAnlass[]): Promise<string[]> {
    const zeilen: string[] = [];
    for (const anlass of anlaesse) {
        try {
            const bisher = new Set(await pingPongService.getErfolge(anlass.userId));
            const taktikSiege = anlass.gewonnen && anlass.taktikAktion
                ? new Set(await pingPongService.merkeTaktikSieg(anlass.userId, anlass.taktikAktion))
                : new Set<string>();

            const freigeschaltet: string[] = [];
            for (const id of ermittleNeueErfolge(anlass, bisher, taktikSiege)) {
                // SADD meldet, ob der Eintrag neu war: laufen zwei Spiele derselben Person
                // gleichzeitig, wird ein Erfolg trotzdem nur einmal verkündet.
                if (await pingPongService.schalteErfolgFrei(anlass.userId, id)) freigeschaltet.push(id);
            }
            if (freigeschaltet.length > 0) zeilen.push(formatFreischaltung(anlass.userId, freigeschaltet));
        } catch (error) {
            console.error(`Ping-Pong: Erfolge für ${anlass.userId} konnten nicht geprüft werden:`, error);
        }
    }
    return zeilen;
}

// Text für /pingpong erfolge. `name` ist schon Markdown-entschärft (holeAnzeigenamen).
// Unbekannte IDs (ein Erfolg, den es nicht mehr gibt) fallen still heraus.
export function formatErfolgsUebersicht(name: string, freigeschaltet: ReadonlySet<string>): string {
    const zeile = (e: Erfolg) => `**${e.name}** – ${e.beschreibung}`;
    const hat = ERFOLGE.filter(e => freigeschaltet.has(e.id));
    const offen = ERFOLGE.filter(e => !freigeschaltet.has(e.id));

    return `**Erfolge von ${name}** (${hat.length} von ${ERFOLGE.length})\n\n`
        + (hat.length > 0
            ? `Freigeschaltet:\n${hat.map(zeile).join('\n')}`
            : waehleZufaellig(ERFOLGE_LEER))
        + (offen.length > 0 ? `\n\nNoch offen:\n${offen.map(zeile).join('\n')}` : `\n\n${waehleZufaellig(ERFOLGE_KOMPLETT)}`);
}
