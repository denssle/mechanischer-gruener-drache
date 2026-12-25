// Gleichzeitige Klicks auf dieselbe Lobby (Rundlauf, Doppel). Der Zustand der Lobby steht in ihrer
// Nachricht, und jeder Klick bringt eine Kopie davon mit, wie sie BEIM KLICKEN aussah. Klicken zwei
// Leute kurz nacheinander, kennt der zweite Klick den ersten noch nicht und schriebe ihn wieder raus
// (gemeldet 2026-12-24). Dagegen braucht es beides:
//   1. nacheinander (warteschlange.service): pro Nachricht läuft immer nur ein Klick.
//   2. holeStand (hier): gelesen wird, was der Bot zuletzt geschrieben hat, nicht die Kopie aus dem Klick.
// Beides liegt nur im Speicher. Das reicht, weil genau ein Bot-Prozess läuft und nur er seine
// Nachrichten bearbeitet; nach einem Neustart gilt wieder der Text der Nachricht.

export interface LobbyStand {
    content: string;
    // false, sobald die Buttons weg sind (gestartet oder abgesagt).
    offen: boolean;
}

// So lange kann ein Klick mit veralteter Kopie noch eintreffen (gemessen: meist 2 bis 4 s, einmal
// 16 s). Danach ist die Kopie aus dem Klick wieder aktuell und der gemerkte Stand überflüssig.
export const STAND_GILT_MS = 60_000;

class LobbyService {
    private readonly staende = new Map<string, {stand: LobbyStand | null, zeit: number}>();

    merkeStand(messageId: string, stand: LobbyStand): void {
        this.merke(messageId, stand);
    }

    // Eine Bearbeitung ist gescheitert, und niemand weiß, ob sie bei Discord trotzdem ankam. Weder der
    // gemerkte Stand noch die Kopie aus dem nächsten Klick sind dann verlässlich.
    merkeUnklar(messageId: string): void {
        this.merke(messageId, null);
    }

    private merke(messageId: string, stand: LobbyStand | null): void {
        const jetzt = Date.now();
        for (const [id, {zeit}] of this.staende) {
            if (jetzt - zeit > STAND_GILT_MS) this.staende.delete(id);
        }
        this.staende.set(messageId, {stand, zeit: jetzt});
    }

    // null heißt: unklar, der Aufrufer muss die Nachricht frisch von Discord holen.
    holeStand(nachricht: {id: string, content: string}): LobbyStand | null {
        const gemerkt = this.staende.get(nachricht.id);
        if (gemerkt && Date.now() - gemerkt.zeit <= STAND_GILT_MS) {
            return gemerkt.stand;
        }
        return {content: nachricht.content, offen: true};
    }

    // Für Tests: dort tragen viele Nachrichten dieselbe ID.
    vergissAlles(): void {
        this.staende.clear();
    }
}

export default new LobbyService();
