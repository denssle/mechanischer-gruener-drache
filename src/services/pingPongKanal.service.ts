import {SendableChannels} from 'discord.js';
import client from '../client.js';
import pingPongService from './pingPong.service.js';
import {holeOderWarne} from './fehler.service.js';

// Der über /config gesetzte Ping-Pong-Kanal, bereit zum Schreiben. Abnehmer: Adventskalender und die
// Ankündigung des Jahresrückblicks. `was` nennt im Log, welcher Post zurückgestellt wird.
// Ohne gesetzten Kanal bewusst keine Logzeile: er ist optional, und die Timer laufen jede Minute.
//
// /config lässt nur Text- und Ankündigungskanäle zu. Die Prüfung hier ist die zweite Linie, falls doch
// etwas anderes in Redis steht: lieber eine klare Logzeile als ein Fehler beim Senden.
export async function holePingPongKanal(was: string): Promise<SendableChannels | null> {
    const kanalId = await pingPongService.getKanal();
    if (!kanalId) return null;
    const kanal = await holeOderWarne(client.channels.fetch(kanalId),
        `Ping-Pong-Kanal ${kanalId} nicht abrufbar, ${was} wird zurückgestellt`);
    if (!kanal) return null;
    if (!kanal.isSendable()) {
        console.warn(`Ping-Pong-Kanal ${kanalId} ist kein Kanal zum Schreiben (Typ ${kanal.type}), `
            + `${was} wird zurückgestellt. In /config einen Textkanal wählen.`);
        return null;
    }
    return kanal;
}
