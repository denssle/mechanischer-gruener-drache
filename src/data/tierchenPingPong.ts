// Texte fürs Tierchen-Ping-Pong (docs/features/tierchen.md). Reiner Flavor, kein Schlag ist besser als ein
// anderer. Jede Zeile muss zu jeder Art passen, auch zu Stein und Wolke: keine Körperteile, kein Pronomen
// fürs Tier.
export interface Schlag {
    name: string;
    text: string;
}

export const TIERCHEN_SCHLAEGE: readonly Schlag[] = [
    {name: 'Der Zögerliche', text: 'Der Ball überlegt es sich über dem Netz dreimal und fällt dann doch auf die richtige Seite.'},
    {name: 'Schielender Schmetterling', text: 'Angetäuscht war links, geplant war rechts, geworden ist es Mitte.'},
    {name: 'Netzroller mit Ansage', text: 'Entschuldigt hat sich niemand.'},
    {name: 'Die lange Bank', text: 'Der Ball wird so lange aufgeschoben, bis niemand mehr mit ihm rechnet.'},
    {name: 'Mondball', text: 'Er kommt wieder runter. Irgendwann. Da ist die Gegenseite schon beim Tee.'},
    {name: 'Doppelter Dorfbrunnen', text: 'Der Ball verschwindet, es plätschert, und dann ist er wieder da.'},
    {name: 'Der Unschuldige', text: 'Der Ball liegt drüben, und keiner will es gewesen sein.'},
    {name: 'Rückwärts eingeparkt', text: 'Drei Versuche, viel Gehupe, aber am Ende sitzt der Ball genau in der Ecke.'},
    {name: 'Stilles Wasser', text: 'Es passiert sehr lange nichts. Das ist die Taktik.'},
    {name: 'Kantenkitzler', text: 'Die Kante kichert, der Ball springt weg, der Punkt zählt.'},
    {name: 'Schnittlauch', text: 'So viel Schnitt im Ball, dass es kurz nach Kräuterquark riecht.'},
    {name: 'Die Steuererklärung', text: 'Niemand versteht, was da gerade passiert ist, aber es wird anerkannt.'},
    {name: 'Bogenlampe', text: 'Sehr hoch, sehr langsam, sehr hübsch. Die Gegenseite schaut nur zu.'},
    {name: 'Der Montagmorgen', text: 'Der Ball kommt schwer in Gang, ist dann aber nicht mehr aufzuhalten.'},
    {name: 'Halber Drache', text: 'Es faucht, es raucht, und der Ball ist an einer Seite etwas dunkler als vorher.'},
    {name: 'Wackelpudding', text: 'Der Ball schlingert so sehr, dass der Gegenseite schwindlig wird.'},
    {name: 'Umweg über Hinterwald', text: 'Der Ball grüßt unterwegs noch die Verwandtschaft und kommt trotzdem rechtzeitig an.'},
    {name: 'Der Höfliche', text: 'Der Ball klopft an, wartet kurz und geht dann einfach durch.'},
    {name: 'Pfannkuchenwender', text: 'Einmal hoch, einmal gedreht, goldbraun gelandet.'},
    {name: 'Türsteher', text: 'Hier kommt heute nichts mehr vorbei. Auch dieser Ball nicht.'},
    {name: 'Das Versehen', text: 'Das war so nicht geplant. Es wird aber sofort so getan.'},
    {name: 'Zugluft', text: 'Irgendwo stand ein Fenster offen. Der Ball hat es genutzt.'},
    {name: 'Große Oper', text: 'Der Ballwechsel hat drei Akte und eine Pause. Am Ende stirbt niemand.'},
    {name: 'Mitternachtssnack', text: 'Heimlich, leise und direkt neben den Kühlschrank.'},
    {name: 'Kartoffelschleuder', text: 'Für einen Moment ist nicht klar, ob das wirklich der Ball war.'},
    {name: 'Der Philosophische', text: 'Kann man einen Ball je wirklich zurückspielen? Die Gegenseite denkt noch nach.'},
    {name: 'Falscher Feierabend', text: 'Alle packen schon ein, da kommt der Ball doch noch.'},
    {name: 'Staubwedel', text: 'Kaum berührt, trotzdem weg. Die Platte ist jetzt auch sauber.'},
    {name: 'Achterbahn', text: 'Hoch, runter, Looping, Punkt. Mindestgröße beachten.'},
    {name: 'Das Ausrufezeichen', text: 'Kurz, laut und nicht zu überhören!'},
];

export const PINGPONG_ENDE_ZEILEN: readonly string[] = [
    'Danach teilen sich die beiden einen Keks.',
    'Der Ball wird gemeinsam gesucht und nicht gefunden.',
    'Beide sind überzeugt, dass es eigentlich andersherum ausging.',
    'Die Revanche ist schon ausgemacht. Den Termin haben beide vergessen.',
    'Es wird sich verbeugt, so gut es eben geht.',
    'Hinterher schlafen beide mitten auf der Platte ein.',
    'Der Pokal ist ein Eierbecher und wird abwechselnd aufbewahrt.',
    'Beide erzählen die Geschichte ab jetzt mit deutlich mehr Publikum.',
    'Die Platte braucht jetzt eine Pause, die beiden nicht.',
    'Worum es ging, weiß schon niemand mehr. Schön war es trotzdem.',
    'Zum Abschied gibt es ein sehr ernstes Nicken.',
    'Der Schiedsrichter war die ganze Zeit eine Topfpflanze. Beschwert hat sich niemand.',
];

export const PINGPONG_ABLEHNUNGEN: readonly string[] = [
    'Heute nicht, das Nickerchen geht vor.',
    'Der Schläger ist gerade in der Wäsche.',
    'Heute lieber nur zuschauen.',
    'Es stehen noch wichtige Termine im Laubhaufen an.',
    'Ein andermal gern, heute ist die Luft irgendwie zu rund.',
];

// Rundlauf: warum ein Tier raus ist, steht hinter "… ist raus."
export const RUNDLAUF_RAUS_ZEILEN: readonly string[] = [
    'Der Ball war schneller. Der Ball ist immer schneller.',
    'In der Kurve geradeaus gelaufen, so etwas passiert.',
    'Kurz stehen geblieben, um die Aussicht zu genießen.',
    'Falsch abgebogen und in der Küche gelandet.',
    'Der Ball wurde gefangen und sofort adoptiert.',
    'Unterwegs lag ein Krümel. Prioritäten.',
    'Einmal zu oft gewunken.',
    'Die Platte wurde versehentlich zweimal umrundet, der Ball nicht.',
    'Der Schläger war die ganze Zeit eine Fliegenklatsche.',
    'Es gab eine Vorfahrtsregel, die niemand kannte.',
    'Der Punkt war schon eingeplant, nur leider falsch herum.',
    'Zwischendurch war kurz Mittagspause.',
    'Der Ball kam mit so viel Schwung, dass Ausweichen klüger war.',
    'Ein sehr eleganter Fehlschlag, die Jury ist gerührt.',
];

export const RUNDLAUF_ABSAGEN: readonly string[] = [
    'Die Platte bleibt heute leer.',
    'Alle gehen zurück in den Garten.',
    'Der Ball rollt allein nach Hause.',
    'Aufgewärmt haben sich trotzdem alle.',
];
