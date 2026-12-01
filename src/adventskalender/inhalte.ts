// Texte des Ping-Pong-Adventskalenders (docs/features/adventskalender.md). Welche Bedingung bzw.
// welche Punkteänderung zu einer ID gehört, steht in kalender.ts; der Typ dort verlangt für jede ID
// hier eine Umsetzung, ein neuer Eintrag ohne Logik fällt also beim Typecheck auf.
//
// Unter der Woche ist ein Türchen eine Aufgabe (wer sie schafft, bekommt einen Stern), am Wochenende
// eine Regel für alle Spiele. Die Reihenfolge wird je Jahr neu gemischt. Damit sich innerhalb eines
// Advents nichts wiederholt, braucht es mindestens 17 Aufgaben und 8 Regeln: die Türchen 1 bis 23
// haben höchstens 17 Werktage und 8 Wochenendtage (ein Test hält das fest).

export const ADVENTS_AUFGABEN = [
    {id: 'mitspielen', text: 'Spiel heute irgendeine Partie mit, egal welche Spielart.'},
    {id: 'duell-sieg', text: 'Gewinne ein Duell: normal, mit Ansage oder verdeckt.'},
    {id: 'duell-normal', text: 'Gewinne ein ganz normales Duell (`/pingpong herausfordern`).'},
    {id: 'ansage-mit', text: 'Spiel ein Ansageduell mit, egal auf welcher Seite.'},
    {id: 'ansage-sieg', text: 'Gewinne ein Ansageduell, egal auf welcher Seite.'},
    {id: 'taktik-mit', text: 'Spiel ein Taktikduell mit.'},
    {id: 'taktik-sieg', text: 'Gewinne ein Taktikduell.'},
    {id: 'doppel-mit', text: 'Spiel ein Doppel mit.'},
    {id: 'doppel-sieg', text: 'Gewinne ein Doppel.'},
    {id: 'doppel-gelost', text: 'Gewinne ein Doppel mit ausgelosten Teams (offene Lobby).'},
    {id: 'rundlauf-mit', text: 'Lauf bei einem Rundlauf mit.'},
    {id: 'rundlauf-gross', text: 'Lauf bei einem Rundlauf mit mindestens fünf Leuten mit.'},
    {id: 'rundlauf-finale', text: 'Erreich in einem Rundlauf das Finale.'},
    {id: 'rundlauf-sieg', text: 'Gewinne einen Rundlauf.'},
    {id: 'zu-null', text: 'Gewinne eine Partie zu null, also 3:0 (ein Rundlauf-Finale zählt auch).'},
    {id: 'knapp', text: 'Gewinne eine Partie ganz knapp mit 3:2.'},
    {id: 'knapp-verloren', text: 'Verliere eine Partie ganz knapp mit 2:3. Heute zählt die Ehre.'},
    {id: 'trostpflaster', text: 'Verliere eine Partie. Auch das will gelernt sein.'},
    {id: 'aussenseiter', text: 'Gewinne gegen jemanden, der vor dem Spiel mehr Punkte hatte als du.'},
] as const;

export const ADVENTS_REGELN = [
    {id: 'doppelt', titel: 'Doppelt oder nichts',
        text: 'Heute zählt jede Punkteänderung doppelt, im Guten wie im Schlechten.'},
    {id: 'trostpreis', titel: 'Trostpreis',
        text: 'Wer heute verliert, verliert keine Punkte.'},
    {id: 'aussenseiter', titel: 'Außenseiter-Tag',
        text: 'Wer gegen jemanden mit mehr Punkten gewinnt, bekommt einen Punkt extra.'},
    {id: 'rundlauf-bescherung', titel: 'Rundlauf-Bescherung',
        text: 'Im Rundlauf bekommt heute jede Person an der Platte einen Punkt extra.'},
    {id: 'doppel-tag', titel: 'Doppel-Tag',
        text: 'Wer heute ein Doppel gewinnt, bekommt einen Punkt extra.'},
    {id: 'grossmaul-tag', titel: 'Großmaul-Tag',
        text: 'Wer heute ein Ansageduell gewinnt, bekommt einen Punkt extra.'},
    {id: 'taktik-tag', titel: 'Taktik-Tag',
        text: 'Wer heute ein Taktikduell gewinnt, bekommt einen Punkt extra.'},
    {id: 'zu-null-tag', titel: 'Zu-null-Tag',
        text: 'Ein Sieg zu null bringt heute einen Punkt extra.'},
] as const;

// Heiligabend ist immer dasselbe Türchen, unabhängig vom Wochentag: der Endstand der Sterne steht im
// Post, also gibt es an dem Tag keine Aufgabe mehr, sondern ein Geschenk für alle.
export const BESCHERUNG = {
    id: 'bescherung', titel: 'Bescherung',
    text: 'Heute verliert niemand Punkte, und jeder Sieg bringt einen Punkt extra.',
} as const;

// Zusatzzeilen für besondere Tage. Die Adventssonntage berechnet kalender.ts aus dem Datum.
export const NIKOLAUS_ZEILE = 'Heute ist Nikolaus. Hoffentlich steckt in euren Stiefeln mehr als ein Netzroller.';
export const ADVENTSSONNTAG_ZEILEN: Record<number, string> = {
    1: 'Heute ist der erste Advent, die erste Kerze brennt.',
    2: 'Heute ist der zweite Advent, zwei Kerzen brennen schon.',
    3: 'Heute ist der dritte Advent, nur noch eine Kerze fehlt.',
    4: 'Heute ist der vierte Advent, alle vier Kerzen brennen.',
};

export type AufgabeId = typeof ADVENTS_AUFGABEN[number]['id'];
export type RegelId = typeof ADVENTS_REGELN[number]['id'] | typeof BESCHERUNG.id;
