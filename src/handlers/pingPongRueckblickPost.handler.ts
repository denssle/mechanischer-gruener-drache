import {RUECKBLICK_ANKUENDIGUNGEN} from '../data/pingpongRueckblickTexte.js';
import {beschreibeFehler} from '../services/fehler.service.js';
import {holePingPongKanal} from '../services/pingPongKanal.service.js';
import pingPongSpieleService from '../services/pingPongSpiele.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {rueckblickJahr, STICHTAG} from './pingPongRueckblick.handler.js';

// Einmal im Jahr: "Der neue Rückblick ist da". Angestoßen vom 60-s-Timer in index.ts, nur von dort
// importiert (client-Import). Bewusst nur die Ankündigung, keine Auswertung: der Rückblick selbst ist
// persönlich und kommt nur auf Anfrage.

// Am Stichtag erst mittags, um Mitternacht postet schon der Adventskalender in denselben Kanal.
const POST_STUNDE = 12;
// Das erste Jahr steckt zum größten Teil im Import der alten Spiele. Vorher wird nichts angekündigt, sonst
// stünde im Rückblick fast nichts. Der Import gibt den Post frei, indem er den Marker anlegt.
const IMPORT_JAHR = 2026;

class PingPongRueckblickPostHandler {
    // Ein verpasster Post wird nachgeholt, egal wie spät: der Marker nennt das zuletzt angekündigte Jahr.
    async kuendigeAn(jetzt = new Date()): Promise<void> {
        const jahr = rueckblickJahr(jetzt);
        const istStichtag = jetzt.getMonth() === STICHTAG.monat && jetzt.getDate() === STICHTAG.tag;
        if (istStichtag && jetzt.getHours() < POST_STUNDE) return;

        const zuletzt = await pingPongSpieleService.getAngekuendigt();
        if (zuletzt === null ? jahr <= IMPORT_JAHR : zuletzt >= jahr) return;

        const kanal = await holePingPongKanal('Ankündigung des Jahresrückblicks');
        if (!kanal) return;
        // Ein Jahr ohne Spiele hat keinen Rückblick.
        if ((await pingPongSpieleService.getSpiele(jahr)).length === 0) return;

        // Erst markieren, dann senden (wie das Adventstürchen): lieber einmal gar nicht als jede Minute.
        await pingPongSpieleService.setAngekuendigt(jahr);
        try {
            await kanal.send({content: waehleZufaellig(RUECKBLICK_ANKUENDIGUNGEN)(jahr), allowedMentions: {parse: []}});
        } catch (error) {
            await pingPongSpieleService.setAngekuendigt(zuletzt ?? jahr - 1).catch(markerFehler => {
                console.error(`Ping-Pong-Rückblick ${jahr} wurde nicht angekündigt, gilt aber als angekündigt `
                    + `(Marker nicht zurücksetzbar: ${beschreibeFehler(markerFehler)}). `
                    + `Zum Nachholen PING_PONG:RUECKBLICK_ANGEKUENDIGT auf ${jahr - 1} setzen.`);
            });
            throw error;
        }
    }
}

export default new PingPongRueckblickPostHandler();
