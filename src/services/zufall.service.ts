// Geteilter Zufallshelfer für wechselnde Texte. Abnehmer: Ping-Pong (Abschlusszeilen, Ablehnung,
// Absage, Ansage, Herausforderungen, Serien, Abfuhren) und die Ping-Pong-Erfolge (Freischalt-Zeile, Übersicht). Eigene Datei, weil das
// Erfolgs-Modul ihn aus dem Duell-Handler nur über einen Importzyklus bekäme.
// Zufällige Zeile aus einer Liste, aber nie zweimal hintereinander dieselbe: bei viel Ping-Pong
// fällt eine Wiederholung direkt untereinander sofort auf. Gemerkt wird pro Liste (Identität des
// Arrays), deshalb sind die gemischten Pools unten feste Konstanten statt jedes Mal neu gebaut.
// Pro Prozess - nach einem Neustart darf es einmal doppelt kommen.
const zuletztGewaehlt = new WeakMap<readonly unknown[], number>();

export function waehleZufaellig<T>(liste: readonly T[]): T {
    const letzter = liste.length > 1 ? zuletztGewaehlt.get(liste) : undefined;
    let index = Math.floor(Math.random() * (liste.length - (letzter === undefined ? 0 : 1)));
    if (letzter !== undefined && index >= letzter) index++;
    zuletztGewaehlt.set(liste, index);
    return liste[index];
}
