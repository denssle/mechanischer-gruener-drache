// Führt Aufgaben mit demselben Schlüssel streng nacheinander aus. Gebraucht überall, wo ein Ablauf
// liest, rechnet und zurückschreibt: laufen zwei davon gleichzeitig, überschreibt der zweite den
// ersten (Lobby-Klicks, Ping-Pong-Punkte, Sporteinträge, siehe CLAUDE.md "Geteilte Bausteine").
//
// Nur im Speicher. Das reicht, weil genau ein Bot-Prozess läuft; mit mehreren reichte es nicht mehr.
//
// NIE dieselbe Schlange aus sich selbst heraus betreten: die innere Aufgabe wartete auf die äußere
// und umgekehrt, die Schlange stünde bis zum Neustart. Und nichts Langsames hineinlegen, was nicht
// hineingehört (Discord-Aufrufe), alle dahinter warten mit.
const schlangen = new Map<string, Promise<void>>();

// Eine gescheiterte Aufgabe hält die nächsten nicht auf, ihren Fehler bekommt nur ihr Aufrufer.
export async function nacheinander<T>(schluessel: string, aufgabe: () => Promise<T>): Promise<T> {
    const vorher = schlangen.get(schluessel) ?? Promise.resolve();
    const lauf = vorher.then(aufgabe);
    const ende = lauf.then(() => undefined, () => undefined);
    schlangen.set(schluessel, ende);
    try {
        return await lauf;
    } finally {
        // Nur aufräumen, wenn sich niemand mehr dahinter angestellt hat.
        if (schlangen.get(schluessel) === ende) schlangen.delete(schluessel);
    }
}

// Ob eine neue Aufgabe mit diesem Schlüssel warten müsste.
export function istBelegt(schluessel: string): boolean {
    return schlangen.has(schluessel);
}
