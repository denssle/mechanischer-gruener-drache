import {SendableChannels} from 'discord.js';
import client from '../client.js';
import config from '../../config.json' with {type: 'json'};
import pingPongService from '../services/pingPong.service.js';
import adventskalenderService from './adventskalender.service.js';
import {baueTuerchenText, LETZTES_TUERCHEN, tuerchenFuer, tuerchenNummer, istVerlaengert} from './kalender.js';
import {beschreibeFehler, holeOderWarne} from '../services/fehler.service.js';
import {holeAnzeigenamen} from '../services/anzeigename.service.js';
import pingPongHandler from '../handlers/pingPong.handler.js';

// Der tägliche Post des Adventskalenders, angestoßen vom 60-s-Timer in index.ts. Nur index.ts
// importiert das hier (client-Import, siehe runde.ts).
//
// Fallbacks: scheitert der Post, bleibt das Türchen ungepostet und der nächste Timer-Lauf versucht
// es erneut. Kommt es erst ab NACHHOL_STUNDE raus, gilt die Aufgabe morgen noch. Fiel gestern ein
// Aufgaben-Türchen ganz aus, holt der heutige Post es nach, und es gilt heute noch.
class TuerchenPost {
    async posteTuerchen(jetzt = new Date()): Promise<void> {
        const tuerchen = tuerchenFuer(jetzt);
        if (!tuerchen) return;

        const jahr = jetzt.getFullYear();
        const postZeiten = await adventskalenderService.getPostZeiten(jahr);
        if (postZeiten.has(tuerchen.nummer)) return;

        // Vor dem Kanal: die Punkte stehen den Leuten auch zu, wenn nichts gepostet wird. Scheitert
        // es, bleibt der Post aus und der nächste Timer-Lauf macht weiter, wo es aufgehört hat.
        if (tuerchen.nummer === LETZTES_TUERCHEN) await this.loeseSterneEin(jahr);

        // Ohne Kanal kein Post und kein Marker: wird er im Lauf des Tages gesetzt, kommt das Türchen
        // noch. Bewusst ohne Logzeile, der Kanal ist optional und der Timer läuft jede Minute.
        const kanal = await this.holeKanal();
        if (!kanal) return;

        const gesternRoh = tuerchenNummer(jahr, tuerchen.nummer - 1);
        const gesternAufgabe = gesternRoh?.art === 'aufgabe' ? gesternRoh : null;
        // Am 24. wird nichts mehr nachgeholt: der Endstand steht im Post.
        const nachholen = gesternAufgabe !== null && !postZeiten.has(gesternAufgabe.nummer)
            && tuerchen.nummer < LETZTES_TUERCHEN;
        const verlaengert = gesternAufgabe !== null && istVerlaengert(jahr, gesternAufgabe.nummer, postZeiten);

        const geschafftIds = gesternAufgabe && !nachholen
            ? await adventskalenderService.getGeschafft(jahr, gesternAufgabe.nummer)
            : [];
        const sterne = await adventskalenderService.getSterne(jahr);
        const guild = client.guilds.cache.get(config.GUILD_ID);
        const namen = await holeAnzeigenamen(guild, [...geschafftIds, ...sterne.map(e => e.userId)], 'Adventskalender');

        const text = baueTuerchenText({
            tuerchen,
            datum: jetzt,
            gestern: gesternAufgabe && (nachholen || verlaengert) ? {tuerchen: gesternAufgabe, nachgeholt: nachholen} : null,
            gesternGeschafft: gesternAufgabe && !nachholen
                ? {nummer: gesternAufgabe.nummer, namen: geschafftIds.map(id => namen.get(id) ?? 'unbekannt')}
                : null,
            sterne,
            namen,
        });

        // Erst markieren, dann senden: fiele Redis zwischen Senden und Markieren aus, käme das Türchen
        // beim nächsten Timer-Lauf ein zweites Mal. Scheitert das Senden, wird der Marker wieder
        // entfernt, der nächste Lauf versucht es erneut. Ein nachgeholtes Türchen gilt ab jetzt als
        // heute gepostet - und damit heute noch.
        const nummern = nachholen ? [tuerchen.nummer, gesternAufgabe.nummer] : [tuerchen.nummer];
        for (const nummer of nummern) await adventskalenderService.setPostZeit(jahr, nummer, jetzt.getTime());

        try {
            await kanal.send({content: text, allowedMentions: {parse: []}});
        } catch (error) {
            await this.gibMarkerFrei(jahr, nummern);
            throw error;
        }
    }

    // Lässt sich der Marker nach einem gescheiterten Post nicht entfernen, gilt das Türchen als
    // gepostet, ohne es zu sein. Das kann nur ein Mensch reparieren, deshalb steht im Log, was zu tun ist.
    private async gibMarkerFrei(jahr: number, nummern: number[]): Promise<void> {
        for (const nummer of nummern) {
            try {
                await adventskalenderService.entfernePostZeit(jahr, nummer);
            } catch (error) {
                console.error(`Adventskalender: Türchen ${nummer} wurde nicht gepostet, gilt aber als gepostet `
                    + `(Marker ließ sich nicht entfernen: ${beschreibeFehler(error)}). `
                    + `Zum Nachholen Feld ${nummer} aus ADVENTSKALENDER:${jahr}:GEPOSTET löschen.`);
            }
        }
    }

    // An Heiligabend wird jeder Stern zu einem Punkt in der Season. Erst markieren, dann buchen: bricht
    // es dazwischen ab, fehlen der Person ihre Punkte, aber niemand bekommt sie doppelt.
    async loeseSterneEin(jahr: number): Promise<void> {
        for (const {userId, sterne} of await adventskalenderService.getSterne(jahr)) {
            if (!await adventskalenderService.markiereEingeloest(jahr, userId)) continue;
            const stand = await pingPongHandler.schreibeGut(userId, sterne);
            console.log(`Adventskalender: ${sterne} Sterne von ${userId} als Punkte gutgeschrieben, jetzt ${stand}`);
        }
    }

    // /config lässt nur Text- und Ankündigungskanäle zu. Die Prüfung hier ist die zweite Linie, falls
    // doch etwas anderes in Redis steht: lieber eine klare Logzeile als ein Fehler beim Senden.
    private async holeKanal(): Promise<SendableChannels | null> {
        const kanalId = await pingPongService.getKanal();
        if (!kanalId) return null;
        const kanal = await holeOderWarne(client.channels.fetch(kanalId),
            `Ping-Pong-Kanal ${kanalId} nicht abrufbar, Adventstürchen wird zurückgestellt`);
        if (!kanal) return null;
        if (!kanal.isSendable()) {
            console.warn(`Ping-Pong-Kanal ${kanalId} ist kein Kanal zum Schreiben (Typ ${kanal.type}), `
                + 'Adventstürchen wird zurückgestellt. In /config einen Textkanal wählen.');
            return null;
        }
        return kanal;
    }
}

export default new TuerchenPost();
