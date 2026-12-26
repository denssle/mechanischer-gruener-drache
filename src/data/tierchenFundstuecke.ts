// Reine Daten: was ein Tierchen nach dem Füttern mitbringen kann. Nur Flavor, ohne Werte und ohne
// Seltenheit. Der `name` steht im Akkusativ ("Hütet gerade: einen Knopf."), die `geschichte` ist mindestens
// ein ganzer Satz dahinter. Beides muss zu JEDER Art passen, auch zu Stein und Wolke: keine Körperteile,
// fürs Tier höchstens "es". Die `id` wird gespeichert und bleibt fest, die Texte dürfen sich ändern.
export interface Fundstueck {
    id: string;
    name: string;
    geschichte: string;
}

export const TIERCHEN_FUNDSTUECKE: Fundstueck[] = [
    {id: 'knopf', name: 'einen Knopf', geschichte: 'Du bist dir ziemlich sicher, dass der gestern noch an deiner Jacke war.'},
    {id: 'socke', name: 'eine einzelne Socke', geschichte: 'Die zweite sucht vermutlich auch jemand.'},
    {id: 'stoeckchen', name: 'ein sehr gutes Stöckchen', geschichte: 'Es gibt viele Stöckchen, aber dieses hier ist wirklich sehr gut.'},
    {id: 'kiesel', name: 'einen Kieselstein', geschichte: 'Er sieht aus wie alle anderen. Das zu sagen wäre aber sehr unhöflich.'},
    {id: 'schluessel', name: 'einen rostigen Schlüssel', geschichte: 'Irgendwo steht jetzt jemand vor einer Tür.'},
    {id: 'loeffel', name: 'einen verbogenen Löffel', geschichte: 'Aus der Taverne. Am besten fragt niemand nach.'},
    {id: 'einkaufszettel', name: 'einen fremden Einkaufszettel', geschichte: 'Darauf stehen Eier, Mehl und dreimal unterstrichen: „NICHT WIEDER DEN TROLL FRAGEN“.'},
    {id: 'goldstueck', name: 'ein Goldstück', geschichte: 'Beim Draufbeißen stellt sich heraus: Schokolade.'},
    {id: 'schatzkarte', name: 'eine Schatzkarte', geschichte: 'Das Kreuz liegt genau da, wo der Futternapf steht.'},
    {id: 'zauberstab', name: 'einen Zauberstab', geschichte: 'Bisher kann er nur eins: nach Zimt riechen.'},
    {id: 'gluehwuermchenglas', name: 'ein leeres Marmeladenglas', geschichte: 'Angeblich war darin ein Glühwürmchen, das dringend wegmusste.'},
    {id: 'drachenschuppe', name: 'eine Drachenschuppe', geschichte: 'Der grüne Drache vermisst angeblich keine. Er hat nur sehr lange geschaut.'},
    {id: 'liebesbrief', name: 'einen Liebesbrief', geschichte: 'Er ist an den Bäcker gerichtet und handelt hauptsächlich von Rosinenbrötchen.'},
    {id: 'wegweiser', name: 'einen Wegweiser', geschichte: 'Das erklärt, warum heute so viele Leute im Wald herumirren.'},
    {id: 'teetasse', name: 'eine halbe Teetasse', geschichte: 'Für halb leeren Tee genau das Richtige.'},
    {id: 'murmel', name: 'eine Glasmurmel', geschichte: 'Wer lange genug hineinschaut, sieht die Zukunft. Sie ist rund und etwas unscharf.'},
    {id: 'feder', name: 'eine riesige Feder', geschichte: 'Ihr wollt beide nicht wissen, wie groß der Rest davon ist.'},
    {id: 'hufeisen', name: 'ein Hufeisen', geschichte: 'Bringt Glück. Außer dem Pferd.'},
    {id: 'kartoffel', name: 'eine Kartoffel in Herzform', geschichte: 'Aufessen ist ab jetzt streng verboten.'},
    {id: 'ruestungsteil', name: 'eine Knieplatte', geschichte: 'Irgendein Held hat es heute etwas zugig.'},
    {id: 'nussknacker', name: 'einen Nussknacker', geschichte: 'Die Nüsse dazu hat es leider schon unterwegs verputzt.'},
    {id: 'laterne', name: 'eine kleine Laterne', geschichte: 'Sie geht nur an, wenn niemand hinschaut. Sagt es zumindest.'},
    {id: 'spielkarte', name: 'eine Herzdame', geschichte: 'Am Stammtisch wird gerade jemand des Schummelns beschuldigt.'},
    {id: 'gummiente', name: 'eine Quietscheente', geschichte: 'Sie quietscht. Oft. Auch nachts.'},
    {id: 'steuerbescheid', name: 'einen Steuerbescheid', geschichte: 'Du legst ihn unauffällig dahin zurück, wo er hergekommen ist. Er kommt wieder.'},
    {id: 'trank', name: 'einen Trank ohne Etikett', geschichte: 'Entweder macht er unsichtbar, oder es ist Apfelsaft. Ein Schluck fehlt schon.'},
    {id: 'fahrradklingel', name: 'eine Klingel', geschichte: 'Ab sofort wird geklingelt, wenn der Napf leer ist.'},
    {id: 'stein_mit_gesicht', name: 'einen Stein mit aufgemaltem Gesicht', geschichte: 'Er heißt Günther und wohnt jetzt auch hier.'},
    {id: 'brille', name: 'eine Lesebrille', geschichte: 'Die alte Dame vom Marktplatz grüßt seitdem die Laternen.'},
    {id: 'fahne', name: 'ein winziges Fähnchen', geschichte: 'Euer Zuhause ist hiermit offiziell ein eigenes Königreich.'},
    {id: 'kronkorken', name: 'einen Kronkorken', geschichte: 'Er wird als Orden überreicht. Wofür, bleibt offen, aber du hast ihn dir verdient.'},
    {id: 'pingpongball', name: 'einen Ping-Pong-Ball', geschichte: 'Am Tisch nebenan wird gerade sehr lange über einen verschwundenen Aufschlag diskutiert.'},
    {id: 'perle', name: 'eine schimmernde Perle', geschichte: 'Bei genauerem Hinsehen ist es eine Erbse. Sie schimmert trotzdem.'},
    {id: 'flaschenpost', name: 'eine Flaschenpost', geschichte: 'Auf dem Zettel steht: „Bitte Flasche zurückschicken.“'},
    {id: 'handschuh', name: 'einen linken Handschuh', geschichte: 'Den rechten gibt es bestimmt auch irgendwann. Bestimmt.'},
    {id: 'zahnrad', name: 'ein kleines Zahnrad', geschichte: 'Der mechanische grüne Drache tickt seitdem etwas unregelmäßig.'},
    {id: 'glocke', name: 'ein Glöckchen', geschichte: 'Zwei Straßen weiter wundert sich eine Katze über die plötzliche Stille.'},
    {id: 'kuchenstueck', name: 'ein Stück Kuchen', geschichte: 'Genauer gesagt den Teller, auf dem eben noch ein Stück Kuchen lag.'},
    {id: 'gartenzwerg', name: 'einen Gartenzwerg', geschichte: 'Er schaut dich an. Er schaut dich immer an.'},
    {id: 'seifenblase', name: 'eine Seifenblase', geschichte: 'Bitte jetzt sehr, sehr leise atmen.'},
];
