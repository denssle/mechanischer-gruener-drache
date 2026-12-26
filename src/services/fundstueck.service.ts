import {Fundstueck, TIERCHEN_FUNDSTUECKE} from '../data/tierchenFundstuecke.js';
import {waehleZufaellig} from './zufall.service.js';

// Wie oft das Tier beim Füttern etwas mitbringt. Gefüttert wird höchstens zweimal am Tag (so lange hält
// "satt"), das macht grob alle paar Tage ein Fundstück.
export const CHANCE_FUNDSTUECK = 0.25;

// null = diesmal nichts. Nie dasselbe Stück, das es gerade schon hütet.
export function wuerfleFundstueck(aktuelleId: string | null): Fundstueck | null {
    if (Math.random() >= CHANCE_FUNDSTUECK) return null;
    return waehleZufaellig(TIERCHEN_FUNDSTUECKE.filter(stueck => stueck.id !== aktuelleId));
}

export function findeFundstueck(id: string | null): Fundstueck | null {
    return TIERCHEN_FUNDSTUECKE.find(stueck => stueck.id === id) ?? null;
}
