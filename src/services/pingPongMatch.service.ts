import type {PingPongSpiel} from './pingPongSpiele.service.js';

// Das Match aus Sicht einer Person, null ohne eigenes Match: im Rundlauf spielen nur die beiden im Finale
// gegeneinander (dieselbe Linie wie bei Serien und Erfolgen). Rein und bewusst nicht im Service des
// Spielprotokolls: dessen Tests mocken das Lesen, die Auswertung soll dabei echt bleiben.
// Abnehmer: Jahresrückblick, Verlaufs-Erfolge.
export function matchVon(spiel: PingPongSpiel, userId: string): {gewonnen: boolean, gegner: string[], partner: string[]} | null {
    const verlierer = spiel.art === 'rundlauf' ? spiel.verlierer.slice(0, 1) : spiel.verlierer;
    const gewonnen = spiel.sieger.includes(userId);
    if (!gewonnen && !verlierer.includes(userId)) return null;
    const [eigene, andere] = gewonnen ? [spiel.sieger, verlierer] : [verlierer, spiel.sieger];
    return {gewonnen, gegner: andere, partner: eigene.filter(id => id !== userId)};
}
