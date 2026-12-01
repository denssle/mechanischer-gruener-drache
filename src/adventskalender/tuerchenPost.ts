import {TextChannel} from 'discord.js';
import client from '../client.js';
import config from '../../config.json' with {type: 'json'};
import pingPongService from '../services/pingPong.service.js';
import adventskalenderService from './adventskalender.service.js';
import {baueTuerchenText, LETZTES_TUERCHEN, TUERCHEN_STUNDE, tuerchenFuer, tuerchenNummer, istVerlaengert} from './kalender.js';
import {holeOderWarne} from '../services/fehler.service.js';
import {holeAnzeigenamen} from '../services/anzeigename.service.js';

// Der tägliche Post des Adventskalenders, angestoßen vom 60-s-Timer in index.ts. Nur index.ts
// importiert das hier (client-Import, siehe runde.ts).
//
// Fallbacks: scheitert der Post, bleibt das Türchen ungepostet und der nächste Timer-Lauf versucht
// es erneut. Kommt es erst ab NACHHOL_STUNDE raus, gilt die Aufgabe morgen noch. Fiel gestern ein
// Aufgaben-Türchen ganz aus, holt der heutige Post es nach, und es gilt heute noch.
class TuerchenPost {
    async posteTuerchen(jetzt = new Date()): Promise<void> {
        if (jetzt.getHours() < TUERCHEN_STUNDE) return;
        const tuerchen = tuerchenFuer(jetzt);
        if (!tuerchen) return;

        const jahr = jetzt.getFullYear();
        const postZeiten = await adventskalenderService.getPostZeiten(jahr);
        if (postZeiten.has(tuerchen.nummer)) return;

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
        await kanal.send({content: text, allowedMentions: {parse: []}});

        await adventskalenderService.setPostZeit(jahr, tuerchen.nummer, jetzt.getTime());
        // Ein nachgeholtes Türchen gilt ab jetzt als heute gepostet - und damit heute noch.
        if (nachholen) await adventskalenderService.setPostZeit(jahr, gesternAufgabe.nummer, jetzt.getTime());
    }

    private async holeKanal(): Promise<TextChannel | null> {
        const kanalId = await pingPongService.getKanal();
        if (!kanalId) return null;
        return await holeOderWarne(client.channels.fetch(kanalId),
            `Ping-Pong-Kanal ${kanalId} nicht abrufbar, Adventstürchen wird zurückgestellt`) as TextChannel | null;
    }
}

export default new TuerchenPost();
