import {Reaktionen} from './tierchenReaktionen.js';

// Reine Daten: die Persönlichkeiten der Tierchen, unabhängig von der Art und nur Flavor (keine Werte).
// Welche ein Tier hat, leitet tierchen.service.ts aus Person und Art ab, gespeichert wird nichts.
// Die `id` geht in diese Ableitung ein und bleibt deshalb fest. `eigenschaft` muss in "Scheint ziemlich
// … zu sein." passen. Für die Zeilen gelten dieselben Regeln wie in data/tierchen.ts: Satzteile hinter
// dem Tier (beim Streicheln hinter "Es"), Verb vorn, passend auch für Stein und Wolke.
export interface Persoenlichkeit extends Reaktionen {
    id: string;
    eigenschaft: string;
}

export const TIERCHEN_PERSOENLICHKEITEN: Persoenlichkeit[] = [
    {
        id: 'neugierig',
        eigenschaft: 'neugierig',
        futter: [
            'untersucht erst den Napf, dann den Boden darunter und isst schließlich doch.',
            'will wissen, was drin ist, woher es kommt und ob es noch andere Sorten gibt.',
            'probiert jeden Krümel einzeln, rein aus Forschungsinteresse.',
            'schaut beim Essen ständig, was du da eigentlich machst.',
        ],
        streicheln: [
            'untersucht dabei ganz genau, wie so eine Hand funktioniert.',
            'will wissen, ob die andere Hand das auch kann.',
            'hält still, aber nur, um besser beobachten zu können.',
            'entdeckt dabei etwas Spannendes in deinem Ärmel.',
        ],
    },
    {
        id: 'verschmust',
        eigenschaft: 'verschmust',
        futter: [
            'isst nur, wenn du dabei ganz nah sitzen bleibst.',
            'lässt das Futter kurz stehen, um erst einmal zu kuscheln.',
            'futtert zufrieden und lehnt sich dabei an dich.',
            'bedankt sich für das Futter mit einer sehr langen Umarmung.',
        ],
        streicheln: [
            'hat genau darauf den ganzen Tag gewartet.',
            'klebt jetzt an dieser Hand und bleibt da auch.',
            'kuschelt so entschlossen zurück, dass Weggehen keine Option mehr ist.',
            'meldet sich sofort für die nächste Runde an.',
        ],
    },
    {
        id: 'tollpatschig',
        eigenschaft: 'tollpatschig',
        futter: [
            'fällt in den Napf und isst sich von dort aus nach draußen.',
            'wirft den Napf um und tut so, als gehöre das zum Rezept.',
            'verfehlt das Futter zweimal knapp und trifft beim dritten Mal.',
            'hat danach überall Futter, nur nicht mehr im Napf.',
        ],
        streicheln: [
            'kippt vor Freude um und nimmt eine Vase mit.',
            'will sich elegant anlehnen und verfehlt die Hand.',
            'verheddert sich dabei irgendwie in sich selbst.',
            'plumpst einmal herunter und möchte dann bitte weitermachen.',
        ],
    },
    {
        id: 'verfressen',
        eigenschaft: 'verfressen',
        futter: [
            'ist fertig, bevor du „guten Appetit“ sagen kannst.',
            'fragt nach dem Hauptgang, das war ja wohl die Vorspeise.',
            'leckt den Napf so sauber, dass Spülen sich erübrigt.',
            'hat das Futter schon gehört, als die Dose noch zu war.',
        ],
        streicheln: [
            'durchsucht die Hand unauffällig nach Snacks.',
            'freut sich, hätte aber auch ein Käsebrot genommen.',
            'knabbert ganz vorsichtig an einem Finger. Nur zur Probe.',
            'schaut dabei unverwandt in Richtung Küche.',
        ],
    },
    {
        id: 'chaotisch',
        eigenschaft: 'chaotisch',
        futter: [
            'isst den Nachtisch zuerst, dann die Serviette und dann das Futter.',
            'verteilt das Futter nach einem System, das niemand versteht.',
            'rennt mitten im Essen los, kommt zurück und weiß nicht mehr, warum.',
            'baut aus dem Futter einen Turm und isst sich von unten nach oben.',
        ],
        streicheln: [
            'freut sich, erschrickt vor der eigenen Freude und freut sich weiter.',
            'dreht drei Runden im Kreis und hält dann verkehrt herum still.',
            'hat danach aus unerklärlichen Gründen eine Socke dabei.',
            'schläft ein, wacht auf und feiert, alles in zehn Sekunden.',
        ],
    },
    {
        id: 'abenteuerlustig',
        eigenschaft: 'abenteuerlustig',
        futter: [
            'packt die Hälfte als Proviant für die nächste Expedition ein.',
            'schleicht sich an den Napf an und erlegt das Futter heldenhaft.',
            'isst im Stehen, denn das nächste Abenteuer wartet nicht.',
            'tauft den Napf „Basislager“ und stärkt sich für den Aufstieg.',
        ],
        streicheln: [
            'nutzt den Arm sofort als Kletterroute.',
            'genießt die kurze Rast und plant dabei schon die nächste Reise.',
            'erklärt deine Schulter zum Gipfel und will hinauf.',
            'erzählt dabei stumm, aber sehr eindrücklich von großen Taten.',
        ],
    },
];
