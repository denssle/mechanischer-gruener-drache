import pjson from '../../package.json' with {type: 'json'};
import client from '../client.js';
import {Neuigkeit, NEUIGKEITEN} from '../data/neuigkeiten.js';
import {beschreibeFehler, holeOderWarne} from '../services/fehler.service.js';
import {teileInNachrichten} from '../services/nachricht.service.js';
import neuigkeitenService from '../services/neuigkeiten.service.js';

// Erzählt nach einem Update im Neuigkeiten-Kanal, was es Neues gibt. Angestoßen vom 60-s-Timer in
// index.ts, nur von dort importiert (client-Import).

// Numerisch je Stelle: als Text verglichen wäre 1.99.0 neuer als 1.125.0.
export function vergleicheVersionen(a: string, b: string): number {
    const [x, y] = [a, b].map(version => version.split('.').map(Number));
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

// Alles nach `zuletzt` bis einschließlich `aktuell`. Ohne `zuletzt` (allererster Post) nur der neueste
// Eintrag, sonst käme zum Einstand die ganze Geschichte.
export function offeneNeuigkeiten(liste: Neuigkeit[], zuletzt: string | null, aktuell: string): Neuigkeit[] {
    const bisJetzt = liste.filter(eintrag =>
        eintrag.punkte.length > 0 && vergleicheVersionen(eintrag.version, aktuell) <= 0);
    return zuletzt === null
        ? bisJetzt.slice(0, 1)
        : bisJetzt.filter(eintrag => vergleicheVersionen(eintrag.version, zuletzt) > 0);
}

export function baueNachrichten(eintraege: Neuigkeit[]): string[] {
    return teileInNachrichten(eintraege.flatMap((eintrag, index) => [
        `${index > 0 ? '\n' : ''}**Neu in Version ${eintrag.version}**`,
        ...eintrag.punkte.map(punkt => `- ${punkt}`),
    ]));
}

class NeuigkeitenHandler {
    async posteNeuigkeiten(aktuell: string = pjson.version, liste: Neuigkeit[] = NEUIGKEITEN): Promise<void> {
        const zuletzt = await neuigkeitenService.getLetzteVersion();
        // Auch nach dem Zurückrollen auf eine ältere Version bleibt der Marker stehen.
        if (zuletzt !== null && vergleicheVersionen(zuletzt, aktuell) >= 0) return;

        const kanalId = await neuigkeitenService.getChannel();
        if (!kanalId) {
            // Abgeschaltet: Marker mitziehen, sonst käme beim Wiedereinschalten alles Verpasste auf einmal.
            // Ohne Marker war noch nie ein Kanal gesetzt, dann bleibt es dabei (siehe offeneNeuigkeiten).
            if (zuletzt !== null) await neuigkeitenService.setLetzteVersion(aktuell);
            return;
        }

        const offen = offeneNeuigkeiten(liste, zuletzt, aktuell);
        if (offen.length === 0) {
            await neuigkeitenService.setLetzteVersion(aktuell);
            return;
        }

        const kanal = await holeOderWarne(client.channels.fetch(kanalId),
            `Neuigkeiten-Kanal ${kanalId} nicht abrufbar, Neuigkeiten werden zurückgestellt`);
        if (!kanal) return;
        if (!kanal.isSendable()) {
            console.warn(`Neuigkeiten-Kanal ${kanalId} ist kein Kanal zum Schreiben (Typ ${kanal.type}), `
                + 'Neuigkeiten werden zurückgestellt. In /config einen Textkanal wählen.');
            return;
        }

        // Erst markieren, dann senden (wie das Adventstürchen): lieber einmal gar nicht als jede Minute.
        await neuigkeitenService.setLetzteVersion(aktuell);
        let gesendet = 0;
        try {
            for (const content of baueNachrichten(offen)) {
                // Feste Kennung je Version und Teil: Kam die Nachricht trotz Timeout oder 5xx an, legt Discord
                // beim Nachholen keine zweite an (gilt laut Discord für einige Minuten).
                await kanal.send({
                    content, allowedMentions: {parse: []}, nonce: `neu-${aktuell}-${gesendet}`, enforceNonce: true,
                });
                gesendet++;
            }
        } catch (error) {
            // Nur nachholen, wenn noch nichts angekommen ist, sonst stünde der Anfang jede Minute neu da.
            if (gesendet === 0) {
                await neuigkeitenService.setLetzteVersion(zuletzt).catch(markerFehler => {
                    console.error(`Neuigkeiten zu ${aktuell} wurden nicht gepostet, gelten aber als gepostet `
                        + `(Marker nicht zurücksetzbar: ${beschreibeFehler(markerFehler)}).`);
                });
            }
            throw error;
        }
    }
}

export default new NeuigkeitenHandler();
