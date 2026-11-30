import {monitorEventLoopDelay} from 'node:perf_hooks';

// Misst, wie spät eine Interaction beim Bot ankommt. Discord gibt für die erste Antwort 3 Sekunden,
// danach scheitert jedes reply/update mit "Unknown interaction" (10062). Seit Oktober 2026 kamen
// Ping-Pong-Klicks mehrfach 3,2 bis 15,7 s nach dem Erzeugen an, obwohl der Handler vor dem update
// auf nichts wartet. Die Zeit geht also VOR dem Handler verloren: Discord-Gateway, blockierte
// Event-Loop oder ausgelasteter Host. Diese Logzeile soll das unterscheiden (Details:
// docs/features/pingpong.md, "Verspätete Klicks").

// Ab hier wird gemeldet. Deutlich unter den 3 s, damit auch die knapp gutgegangenen Klicks sichtbar
// werden, sonst sähe man nur die gescheiterten.
export const MELDESCHWELLE_MS = 1500;

// Zeichnet auf, wie lange die Event-Loop jeweils blockiert war. Läuft dauerhaft mit, die Kosten sind
// ein Timer alle 20 ms in libuv. Hält den Prozess nicht am Leben.
const schleife = monitorEventLoopDelay({resolution: 20});
schleife.enable();
let schleifeSeit = Date.now();

interface GemesseneInteraction {
    createdTimestamp: number;
    client: {ws: {ping: number}};
    customId?: string;
    commandName?: string;
}

// Was für eine Interaction das war, ohne IDs: aus "pingpong-doppel:dabei:123…:offen" wird
// "pingpong-doppel:dabei:offen". Die customIds tragen sonst nur feste Aktionsnamen, keine Texte.
export function interaktionsKennung(interaction: {customId?: string, commandName?: string}): string {
    if (interaction.customId !== undefined) {
        return interaction.customId.split(':').filter(teil => teil !== '' && !/^\d+$/.test(teil)).join(':');
    }
    if (interaction.commandName !== undefined) return `/${interaction.commandName}`;
    return 'unbekannt';
}

// Die Logzeile für eine verspätete Interaction, oder null, wenn sie rechtzeitig kam. Setzt die
// Event-Loop-Messung danach zurück: die nächste Meldung sagt dann, was seitdem war.
export function beschreibeVerspaetung(interaction: GemesseneInteraction, jetzt = Date.now()): string | null {
    const verspaetung = jetzt - interaction.createdTimestamp;
    // So herum, damit auch NaN (Zeitstempel fehlt) als "nichts zu melden" gilt: die Messung läuft vor
    // jedem Handler und darf den Verteiler nie stören.
    if (!(verspaetung >= MELDESCHWELLE_MS)) return null;

    // Der Histogramm-Wert ist in Nanosekunden. Ohne einen einzigen Messpunkt meldet er einen
    // Riesenwert statt 0, deshalb die Prüfung auf count.
    const maxSchleifeMs = schleife.count > 0 ? Math.round(schleife.max / 1e6) : 0;
    const sekundenSeit = Math.round((jetzt - schleifeSeit) / 1000);
    schleife.reset();
    schleifeSeit = jetzt;

    return `Interaction kam ${verspaetung} ms nach dem Klick an (${interaktionsKennung(interaction)}): `
        + `Gateway-Ping ${interaction.client.ws.ping} ms, `
        + `längste Event-Loop-Blockade ${maxSchleifeMs} ms in den letzten ${sekundenSeit} s`;
}
