import {Reaktionen} from './tierchenReaktionen.js';

// Zusätzliche Futter- und Streichelzeilen je Jahreszeit, nur Flavor. Es gelten dieselben Regeln wie in
// data/tierchen.ts: Satzteile hinter dem Tier (beim Streicheln hinter "Es"), Verb vorn, kein
// "er/sie/sein/ihr" fürs Tier, passend auch für Stein und Wolke. Jede Zeile muss ihre ganzen drei Monate
// lang stimmen, also keine Feiertage: Weihnachten im Februar wäre komisch.
export type Jahreszeit = 'fruehling' | 'sommer' | 'herbst' | 'winter';

// Meteorologisch, nach Ortszeit: der Winter beginnt am 1. Dezember.
export function jahreszeitVon(datum: Date): Jahreszeit {
    const monat = datum.getMonth() + 1;
    if (monat >= 3 && monat <= 5) return 'fruehling';
    if (monat >= 6 && monat <= 8) return 'sommer';
    if (monat >= 9 && monat <= 11) return 'herbst';
    return 'winter';
}

export const TIERCHEN_JAHRESZEITEN: Record<Jahreszeit, Reaktionen> = {
    fruehling: {
        futter: [
            'garniert das Futter mit einem Gänseblümchen und isst beides.',
            'hat Frühlingsgefühle. Für den Napf.',
            'niest einmal kräftig, und das Futter ist überall. Pollensaison.',
            'macht erst Frühjahrsputz im Napf und lässt sich dann nachfüllen.',
            'verlangt, dass ab jetzt draußen gegessen wird.',
            'vergräbt einen Krümel und wartet, dass ein Futterbaum daraus wächst.',
            'isst im ersten Sonnenstrahl des Tages und rückt dem Licht Stück für Stück hinterher.',
            'behauptet, das sei gegen die Frühjahrsmüdigkeit, und schläft danach ein.',
        ],
        streicheln: [
            'blüht richtig auf.',
            'riecht nach Regen und frischem Gras.',
            'steckt voller Blütenstaub und verteilt alles großzügig weiter.',
            'schüttelt den letzten Rest Winter ab.',
            'summt etwas, das nach Frühling klingt.',
            'trägt einen Blumenkranz und tut, als wäre das ganz normal.',
            'ist frühjahrsmüde und nutzt die Hand als Kissen.',
            'wird von einem Schmetterling besucht und hält ganz, ganz still.',
        ],
    },
    sommer: {
        futter: [
            'hätte lieber Eis gehabt, isst aber trotzdem alles auf.',
            'trägt das Futter in den Schatten und kommt erst abends wieder.',
            'verteidigt das Futter tapfer gegen eine Wespe.',
            'besteht auf ein Schirmchen im Napf.',
            'macht aus dem Futter ein Picknick, mit Decke und allem.',
            'fragt, ob man das auch grillen kann.',
            'isst im Planschbecken. Das Futter ist jetzt Suppe.',
            'findet, bei der Hitze zählt eine Wassermelone als Getränk.',
        ],
        streicheln: [
            'ist von der Sonne ganz warm.',
            'trägt eine viel zu große Sonnenbrille, auch beim Streicheln.',
            'zerfließt. Ob vor Glück oder vor Hitze, bleibt offen.',
            'riecht nach Sonnencreme.',
            'hat überall Sand. Wirklich überall.',
            'genießt den Schatten, den die Hand wirft, mindestens genauso.',
            'bittet darum, dabei auch ein bisschen zu fächeln.',
            'liegt faul in der Sonne und macht genau dafür Platz.',
        ],
    },
    herbst: {
        futter: [
            'versteckt die Hälfte für den Winter und vergisst sofort, wo.',
            'wünscht sich das nächste Mal etwas mit Kürbis.',
            'isst unter einer Decke, während draußen der Regen prasselt.',
            'legt zum Futter noch drei Kastanien. Nur fürs Auge.',
            'frisst sich ein kleines Winterpolster an. Rein vorsorglich.',
            'pustet das Laub vom Napf und legt los.',
            'findet, das Futter schmeckt nach Pilzen, und meint das als Kompliment.',
            'verlangt Nachschlag, weil es draußen schon so früh dunkel wird.',
        ],
        streicheln: [
            'raschelt. Da steckt noch ein ganzer Laubhaufen drin.',
            'hat eine Kastanie dabei und überreicht das gute Stück feierlich.',
            'wird vom Wind fast umgepustet und hält sich an der Hand fest.',
            'trägt einen winzigen Regenhut.',
            'riecht nach Laub, Regen und ein bisschen nach Abenteuer.',
            'springt danach vor lauter Freude in den nächsten Laubhaufen.',
            'macht es sich gemütlich. Draußen ist Nebel, hier ist es gut.',
            'ist etwas klamm vom Regen, aber bester Laune.',
        ],
    },
    winter: {
        futter: [
            'wärmt sich erst einmal am Napf auf.',
            'isst mit winzigen Handschuhen. Es dauert ewig.',
            'verputzt alles und fragt nach heißem Kakao.',
            'findet, das Futter gehört ab jetzt ans Bett geliefert.',
            'streut etwas Schnee darüber und nennt es Puderzucker.',
            'kommt kurz unter der Decke hervor, frisst und verschwindet wieder.',
            'schiebt den Schal beiseite, frisst alles auf und mummelt sich wieder ein.',
            'hat eine Schneeflocke im Futter gefunden und ist begeistert.',
        ],
        streicheln: [
            'trägt einen winzigen Schal und ist sehr stolz darauf.',
            'ist noch ein bisschen verschneit.',
            'findet die Hand kalt, will aber trotzdem mehr.',
            'taut langsam auf.',
            'kuschelt sich tiefer in die Decke und lässt nur eine kleine Stelle frei.',
            'macht vor Freude einen Schneeengel, notfalls auch ohne Schnee.',
            'trägt eine Bommelmütze. Die Bommel darf auch gestreichelt werden.',
            'beschließt, bis zum Frühling genau hier zu bleiben.',
        ],
    },
};
