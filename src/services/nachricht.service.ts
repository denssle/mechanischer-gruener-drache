// Discord lehnt Nachrichten über 2000 Zeichen ab, mit Puffer bleiben wir darunter.
const MAX_NACHRICHT = 1900;

// Teilt lange Texte an Zeilengrenzen auf mehrere Nachrichten auf, statt zu kürzen: was am Ende steht,
// darf nicht wegfallen. Abnehmer: /diagnose (Warnungen stehen oft am Ende), /pingpong erfolge (seit
// 1.122.0 zu viele Erfolge für eine Nachricht), /tierchen alle (ein Tier pro Person). Eine einzelne Zeile über dem Limit bleibt ungeteilt.
export function teileInNachrichten(zeilen: string[]): string[] {
    const nachrichten: string[] = [];
    let aktuell = '';
    for (const zeile of zeilen) {
        if (aktuell && aktuell.length + zeile.length + 1 > MAX_NACHRICHT) {
            nachrichten.push(aktuell);
            aktuell = zeile;
        } else {
            aktuell = aktuell ? `${aktuell}\n${zeile}` : zeile;
        }
    }
    return [...nachrichten, aktuell];
}
