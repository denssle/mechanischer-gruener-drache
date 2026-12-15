import onlineService from '../services/online.service.js';
import drachenHandler from './drachen.handler.js';

// Regelmäßiger Abruf der Kriegerliste. Es gibt keine Push-API, also Polling - angestoßen vom EINEN
// 60-s-Timer in index.ts (kein zweiter Mechanismus), die Taktung macht diese Datei selbst.
//
// Einziger Abnehmer ist derzeit die Drachentötungs-Gratulation (bis 1.114.0 auch /beobachten). Die
// Abhängigkeit läuft nur in EINE Richtung: der Poller kennt seinen Abnehmer, der Abnehmer ihn nicht.

// Wie oft list.php wirklich abgerufen wird. Bewusst nicht im Minutentakt: die Seite gehört nicht
// uns, ~288 Abrufe am Tag sind ein höflicher Kompromiss. Sehr kurze Sitzungen können dafür
// zwischen zwei Abrufen durchrutschen.
export const POLL_INTERVALL_MS = 5 * 60 * 1000;

class OnlinePollHandler {
    // Zeitpunkt des letzten Abrufs. Bewusst NUR im Speicher, kein Redis-Marker wie bei den
    // Tagesaufgaben: ein verpasster Poll wird nicht nachgeholt (der Online-Stand von vorhin ist
    // wertlos), und nach einem Neustart darf sofort wieder gepollt werden.
    #letzterPoll = 0;

    // Wird vom 60-s-Timer angestupst und entscheidet selbst, ob wirklich etwas zu tun ist.
    async poll(): Promise<void> {
        try {
            if (Date.now() - this.#letzterPoll < POLL_INTERVALL_MS) return;

            // Ohne Abnehmer wird lotgd.de gar nicht erst behelligt. Der Zeitstempel wandert auch dann
            // weiter, sonst liefe die Bedarfsabfrage jede Minute statt alle fünf.
            const gebraucht = await drachenHandler.brauchtOnlineStand();
            this.#letzterPoll = Date.now();
            if (!gebraucht) return;

            // Abruf/Markup kaputt (null): nichts weiterreichen, auch keine leere Liste.
            const data = await onlineService.getOnline();
            if (!data) return;

            await drachenHandler.pruefeLevel(data.players);
        } catch (error) {
            console.error('Fehler beim Abrufen des Online-Stands:', error);
        }
    }
}

export default new OnlinePollHandler();
