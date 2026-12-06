import adventskalenderService from './adventskalender.service.js';
import {
    AdventSpiel, formatRegelZeile, formatSternZeile, kontextFuer, offeneAufgaben, passePunkteAn, pruefeAufgabe,
    regelFuer,
} from './kalender.js';
import {fehlerFuersLog} from '../services/fehler.service.js';

// Die EINZIGE Schnittstelle zwischen Ping-Pong und Adventskalender. Der Ping-Pong-Code beschreibt ein
// Spiel als AdventSpiel, lässt jede Punkteänderung durch passeAn laufen und hängt abschluss() ans
// Ergebnis. Was ein Türchen ist, welche Regel gilt und wie Sterne vergeben werden, weiß er nicht.
// Außerhalb des Advents ist passeAn die Identität und abschluss() leer.
//
// Vertrag: passeAn genau EINMAL je Person und Spiel, mit der gesamten Änderung (Bonus und Malus
// schon eingerechnet), und danach auf 0 begrenzen. Darauf beruht die Regelzeile: sie rechnet die
// Wirkung aus punkteVorher, ein zweiter Aufruf für dieselbe Person überschriebe den ersten.
//
// Bewusst ohne client-Import: pingPong.handler ist über commands/index.js erreichbar (siehe
// CLAUDE.md, Zirkular-Import-Falle). Der Post mit client liegt in tuerchenPost.ts.
export interface AdventRunde {
    passeAn(userId: string, delta: number): number;
    abschluss(): Promise<string[]>;
}

export function starteAdventRunde(spiel: AdventSpiel, jetzt = new Date()): AdventRunde {
    const regel = regelFuer(jetzt);
    // Was die Regel tatsächlich bewirkt hat, für die Regelzeile. Mit der Untergrenze 0 gerechnet, die
    // der Ping-Pong-Code nach passeAn anwendet: wer bei 0 steht, verliert am Trostpreis-Tag nichts,
    // hätte aber auch sonst nichts verloren - das ist keine Wirkung.
    const wirkung = new Map<string, {ohne: number, mit: number}>();
    return {
        passeAn: (userId, delta) => {
            const angepasst = passePunkteAn(regel?.id ?? null, delta, kontextFuer(spiel, userId));
            const vorher = spiel.punkteVorher.get(userId) ?? 0;
            const ohne = Math.max(0, vorher + delta) - vorher;
            const mit = Math.max(0, vorher + angepasst) - vorher;
            if (mit !== ohne) wirkung.set(userId, {ohne, mit});
            return angepasst;
        },
        abschluss: async () => [
            ...(regel ? [formatRegelZeile(regel, [...wirkung].map(([userId, w]) => ({userId, ...w})))] : []),
            ...await vergebeSterne(spiel, jetzt),
        ],
    };
}

// Darf ein Spiel nie kaputt machen: jeder Fehler wird geloggt und kostet nur die Sterne-Zeile.
async function vergebeSterne(spiel: AdventSpiel, jetzt: Date): Promise<string[]> {
    try {
        const jahr = jetzt.getFullYear();
        const offen = offeneAufgaben(jetzt, await adventskalenderService.getPostZeiten(jahr));
        const zeilen: string[] = [];
        for (const tuerchen of offen) {
            const neu: {userId: string, stand: number}[] = [];
            for (const userId of pruefeAufgabe(tuerchen.id, spiel)) {
                const stand = await adventskalenderService.vergibStern(jahr, tuerchen.nummer, userId);
                if (stand === null) continue;
                neu.push({userId, stand});
                // Nachvollziehbarkeit für Admins, falls jemand einen Stern vermisst. Nur IDs.
                console.log(`Adventskalender: Stern für Türchen ${tuerchen.nummer} an ${userId}, jetzt ${stand}`);
            }
            const zeile = formatSternZeile(tuerchen.nummer, neu);
            if (zeile) zeilen.push(zeile);
        }
        return zeilen;
    } catch (error) {
        console.error('Fehler beim Vergeben der Adventssterne:', fehlerFuersLog(error));
        return [];
    }
}
