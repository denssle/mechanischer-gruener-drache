import type {TaktikAktion} from '../handlers/pingPong.handler.js';
import type {PingPongSpiel} from './pingPongSpiele.service.js';

// Liest ein Spiel aus dem Text seiner Ergebnisnachricht zurück. Gebraucht vom einmaligen Import
// (scripts/import-pingpong-spiele.ts) für die Spiele vor dem Spielprotokoll. Die entscheidenden Zeilen
// sind seit dem PvP-Start am 11.07.2026 unverändert; dass das so bleibt, prüft der Test gegen die
// echten Ausgaben des Duell-Handlers.
//
// `ansager` = wer den Befehl aufgerufen hat, falls es ein Ansage-Duell war (der Text allein verrät die
// Spielart nicht zuverlässig, die Befehlsdaten der Nachricht schon).
export function liesSpielAusNachricht(text: string, ansager: string | null): Omit<PingPongSpiel, 'zeit'> | null {
    const satzAus = (a: string, b: string) =>
        ({sieger: Math.max(Number(a), Number(b)), verlierer: Math.min(Number(a), Number(b))});

    const plaetze = [...text.matchAll(/^\d+\. <@(\d+)> \*\*[^*]*\*\* → \d+ Punkte/gm)].map(t => t[1]);
    if (plaetze.length >= 2) {
        const satz = text.match(/am Ende (\d):(\d)/);
        return {
            art: 'rundlauf', sieger: [plaetze[0]], verlierer: plaetze.slice(1),
            satz: satz ? satzAus(satz[1], satz[2]) : null,
        };
    }

    const doppel = text.match(/\*\*<@(\d+)> & <@(\d+)> gewinnen (\d):(\d) gegen <@(\d+)> & <@(\d+)>/);
    if (doppel) {
        return {
            art: 'doppel', sieger: [doppel[1], doppel[2]], verlierer: [doppel[5], doppel[6]],
            satz: satzAus(doppel[3], doppel[4]),
        };
    }

    const duell = text.match(/\*\*<@(\d+)> gewinnt (\d):(\d) gegen <@(\d+)>/);
    if (duell) {
        const spiel = {sieger: [duell[1]], verlierer: [duell[4]], satz: satzAus(duell[2], duell[3])};
        return ansager ? {art: 'ansage', ...spiel, ansager} : {art: 'duell', ...spiel};
    }

    const taktik = text.match(/\*\*<@(\d+)> gewinnt gegen <@(\d+)>/);
    if (taktik) {
        const satz = text.match(/Ballwechsel entscheidet, (\d):(\d)/);
        const aktionen = [...text.matchAll(/<@(\d+)>: \*\*(Schmetterball|Konter|Lupfer)\*\*/g)]
            .map(t => [t[1], t[2].toLowerCase() as TaktikAktion]);
        return {
            art: 'taktik', sieger: [taktik[1]], verlierer: [taktik[2]],
            satz: satz ? satzAus(satz[1], satz[2]) : null,
            aktionen: Object.fromEntries(aktionen) as Record<string, TaktikAktion>,
        };
    }

    return null;
}
