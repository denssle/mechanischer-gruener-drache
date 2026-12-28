import redisService from './redis.service.js';
import {spieleMatch} from './tierchenPingPong.service.js';

// Der Rundlauf der Tierchen. Anders als beim Rundlauf der Menschen steht die Runde in Redis und nicht in
// ihrer Nachricht: kein Klick kann eine veraltete Teilnehmerliste mitbringen, und die Nachricht darf die
// Tierchen mit Namen zeigen statt mit <@id>. Gibt es den Eintrag nicht mehr, ist die Runde vorbei.

const KEYS = {
    lobby: (lobbyId: string) => `TIERCHEN:RUNDLAUF:${lobbyId}`,
};

export const MIN_RUNDLAUF_TIERE = 3;
// Weniger als bei den Menschen (10): jedes Tier bekommt im Bericht eine eigene Zeile, und bei 2000 Zeichen ist Schluss.
export const MAX_RUNDLAUF_TIERE = 8;
export const LOBBY_SEKUNDEN = 7 * 24 * 60 * 60;

export interface RundlaufLobby {
    eroeffnerId: string;
    // Besitzer-IDs in der Reihenfolge, in der sie dazugekommen sind.
    teilnehmer: string[];
}

// Runde für Runde fliegt zufällig ein Tier raus, die letzten beiden spielen ein normales Match. Alle haben
// dieselbe Chance, egal welche Art und wer zuerst da war.
export function spieleRundlauf(teilnehmer: readonly string[]) {
    const imSpiel = [...teilnehmer];
    const raus: string[] = [];
    while (imSpiel.length > 2) raus.push(...imSpiel.splice(Math.floor(Math.random() * imSpiel.length), 1));
    const finale = imSpiel as [string, string];
    const match = spieleMatch();
    return {raus, finale, match, siegerId: finale[match.sieger]};
}

// Lesen, ändern und speichern nur innerhalb von nacheinander(rundlaufSchlange(lobbyId), …), sonst überschreibt bei
// gleichzeitigen Klicks der zweite den ersten.
export const rundlaufSchlange = (lobbyId: string) => `tierchen-rundlauf:${lobbyId}`;

class TierchenRundlaufService {
    async hole(lobbyId: string): Promise<RundlaufLobby | null> {
        const wert = await redisService.get(KEYS.lobby(lobbyId));
        return wert === null ? null : JSON.parse(wert) as RundlaufLobby;
    }

    async speichere(lobbyId: string, lobby: RundlaufLobby): Promise<void> {
        await redisService.setWithExpiry(KEYS.lobby(lobbyId), JSON.stringify(lobby), LOBBY_SEKUNDEN);
    }

    async beende(lobbyId: string): Promise<void> {
        await redisService.delete(KEYS.lobby(lobbyId));
    }
}

export default new TierchenRundlaufService();
