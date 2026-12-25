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
    {
        id: 'verschlafen',
        eigenschaft: 'verschlafen',
        futter: [
            'schläft mit dem ersten Bissen im Mund ein und kaut trotzdem weiter.',
            'hält das für Frühstück, egal wie spät es ist.',
            'gähnt, isst, gähnt und benutzt den leeren Napf als Kopfkissen.',
            'isst mit geschlossenen Augen und trifft erstaunlich gut.',
        ],
        streicheln: [
            'ist nach drei Sekunden eingeschlafen.',
            'murmelt „nur noch fünf Minuten“ und meint damit das Streicheln.',
            'wacht kurz auf, nickt zufrieden und döst weiter.',
            'träumt offenbar schon davon und merkt den Unterschied nicht.',
        ],
    },
    {
        id: 'dramatisch',
        eigenschaft: 'dramatisch',
        futter: [
            'sinkt vor dem Napf nieder und flüstert ein ergriffenes „Endlich“.',
            'isst, als wäre es die letzte Mahlzeit vor einer langen Reise.',
            'hält vor dem ersten Bissen eine stumme, aber ergreifende Rede.',
            'seufzt nach jedem Bissen so, dass man applaudieren möchte.',
        ],
        streicheln: [
            'fällt vor Rührung in Ohnmacht und schaut, ob es alle gesehen haben.',
            'hat noch nie, wirklich noch nie so etwas Schönes erlebt. Seit gestern.',
            'legt eine Pause ein, damit der Moment wirken kann.',
            'verlangt anschließend einen Vorhang.',
        ],
    },
    {
        id: 'schuechtern',
        eigenschaft: 'schüchtern',
        futter: [
            'wartet, bis niemand hinschaut, und dann ist der Napf plötzlich leer.',
            'isst ganz leise, um niemanden zu stören.',
            'versteckt sich hinter dem Napf und futtert von dort aus.',
            'traut sich an das Futter heran, erschrickt und traut sich nochmal.',
        ],
        streicheln: [
            'schaut verlegen weg, rückt aber keinen Millimeter ab.',
            'wird ein bisschen rot, soweit das geht.',
            'versteckt sich kurz und kommt dann ganz langsam wieder hervor.',
            'sagt nichts, freut sich aber sehr laut nach innen.',
        ],
    },
    {
        id: 'stur',
        eigenschaft: 'stur',
        futter: [
            'isst erst, als du aufhörst, darum zu bitten.',
            'besteht auf dem anderen Napf. Es gibt keinen anderen Napf.',
            'frisst alles auf, aber ausdrücklich aus eigenem Entschluss.',
            'schiebt den Napf exakt dorthin zurück, wo gestern gegessen wurde.',
        ],
        streicheln: [
            'bestimmt selbst, wann Schluss ist. Jetzt jedenfalls nicht.',
            'dreht sich weg, damit du die richtige Stelle triffst.',
            'behauptet, das nicht zu brauchen, und bleibt trotzdem liegen.',
            'rührt sich nicht vom Fleck, bis die andere Seite auch dran war.',
        ],
    },
    {
        id: 'frech',
        eigenschaft: 'frech',
        futter: [
            'klaut dir beim Füttern auch noch dein Pausenbrot.',
            'isst auf, versteckt den Napf und beschwert sich über den fehlenden Napf.',
            'grinst mit vollem Mund.',
            'behauptet, heute noch gar nichts bekommen zu haben.',
        ],
        streicheln: [
            'stibitzt dabei unauffällig einen Knopf.',
            'kitzelt zurück.',
            'streckt kurz die Zunge heraus und hält dann wieder still.',
            'tut ganz brav und bindet dabei deine Schnürsenkel zusammen.',
        ],
    },
    {
        id: 'vornehm',
        eigenschaft: 'vornehm',
        futter: [
            'erkundigt sich nach dem passenden Wein.',
            'tupft sich nach jedem Bissen ab.',
            'isst nur, wenn der Napf im rechten Winkel zur Tischkante steht.',
            'lobt die Küche und lässt Grüße ausrichten.',
        ],
        streicheln: [
            'gewährt diese Audienz ausnahmsweise ohne Termin.',
            'nickt huldvoll und bittet um etwas mehr Gefühl links.',
            'findet das unter aller Würde und bitte noch fünf Minuten länger.',
            'richtet danach in aller Ruhe die Frisur, ob vorhanden oder nicht.',
        ],
    },
    {
        id: 'philosophisch',
        eigenschaft: 'philosophisch',
        futter: [
            'fragt sich, ob der Napf halb voll oder halb leer ist, und klärt das durch Aufessen.',
            'betrachtet einen Krümel sehr lange und isst dann das große Ganze.',
            'kaut bedächtig und erkennt dabei etwas Wichtiges. Es ist Hunger.',
            'grübelt, ob Futter noch Futter ist, wenn niemand hinschaut.',
        ],
        streicheln: [
            'überlegt, wer hier eigentlich wen streichelt.',
            'hat soeben den Sinn des Lebens gefunden. Es ist diese Hand.',
            'schaut in die Ferne und versteht plötzlich alles. Dann ist es wieder weg.',
            'schweigt so tiefgründig, dass man fast mitschreiben möchte.',
        ],
    },
    {
        id: 'eitel',
        eigenschaft: 'eitel',
        futter: [
            'betrachtet erst das eigene Spiegelbild im Napf und isst dann drumherum.',
            'isst nur von der Schokoladenseite aus.',
            'achtet beim Essen sehr auf gutes Licht.',
            'macht nach dem Essen eine Drehung, damit alle etwas davon haben.',
        ],
        streicheln: [
            'findet völlig zu Recht, dass das längst fällig war.',
            'hält die Schokoladenseite hin. Es sind alle Seiten.',
            'glänzt danach noch ein bisschen mehr und weiß das auch.',
            'erwartet dazu bitte auch ein paar Komplimente.',
        ],
    },
    {
        id: 'misstrauisch',
        eigenschaft: 'misstrauisch',
        futter: [
            'lässt dich zuerst probieren.',
            'umrundet den Napf dreimal, bevor es losgeht.',
            'isst alles auf, behält dich dabei aber im Auge.',
            'vermutet eine Falle, aber eine sehr leckere.',
        ],
        streicheln: [
            'fragt sich, was du damit bezweckst, und lässt es vorerst laufen.',
            'kontrolliert danach, ob noch alles dran ist.',
            'entspannt sich langsam, aber unter Vorbehalt.',
            'führt über jede Streicheleinheit heimlich Buch.',
        ],
    },
    {
        id: 'hilfsbereit',
        eigenschaft: 'hilfsbereit',
        futter: [
            'bringt den leeren Napf selbst zurück und möchte auch noch abtrocknen.',
            'bietet dir die Hälfte an und meint das ernst.',
            'hilft beim Aufräumen, indem alles aufgegessen wird.',
            'hält dir beim Einfüllen die Dose fest. Es dauert dadurch doppelt so lange.',
        ],
        streicheln: [
            'streichelt zurück, so gut es eben geht.',
            'fragt, ob du auch mal eine Pause brauchst.',
            'rückt sich so zurecht, dass du es bequem hast.',
            'bietet sich danach als Armlehne an.',
        ],
    },
];
