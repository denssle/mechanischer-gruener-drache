// Was der Bot nach einem Update im Neuigkeiten-Kanal erzählt, neueste Version zuerst. Von Hand geschrieben
// für die Leute auf dem Server: was können SIE jetzt Neues tun? Keine Technik, keine Emojis.
//
// Jede neue Funktion (x.y.0) braucht hier einen Eintrag, das prüft neuigkeiten.handler.test.ts. Gibt es
// nichts zu erzählen (reine Admin- oder Technik-Sache), bekommt sie bewusst `punkte: []`: dann bleibt der
// Bot still. Fehlerbehebungen (x.y.1 …) nur eintragen, wenn sie jemandem auffallen.
export interface Neuigkeit {
    version: string;
    punkte: string[];
}

export const NEUIGKEITEN: Neuigkeit[] = [
    {
        version: '1.134.0',
        punkte: [
            'Es gibt jetzt vier Teams: Feuer, Wasser, Luft und Erde. Ihr sucht euch eins per Button aus und könnt einmal im Monat wechseln. Mitmachen ist freiwillig.',
            'Ab Januar zählt jeder Ping-Pong-Punkt, den ihr holt, auch für euer Team. Den Stand seht ihr in der Bestenliste, das beste Team des Monats kommt in die Ruhmeshalle.',
        ],
    },
    {
        version: '1.133.0',
        punkte: ['Eure Tierchen können jetzt auch Rundlauf spielen: Klick bei `/tierchen anzeigen` auf deiner eigenen Karte auf **Ping-Pong** und eröffne eine Runde. Ab drei Tierchen geht es rund um die Platte.'],
    },
    {
        version: '1.132.0',
        punkte: ['Eure Tierchen können jetzt Ping-Pong gegeneinander spielen: Ruf mit `/tierchen anzeigen` und `person` die Karte von jemand anderem auf und klick auf **Ping-Pong**. Für eure eigene Bestenliste zählt das nicht, für die Ehre schon.'],
    },
    {
        version: '1.131.0',
        punkte: ['Eure Tierchen bringen euch nach dem Füttern manchmal etwas mit. Was sie gerade hüten, steht auf der Karte bei `/tierchen anzeigen`. Fragt lieber nicht, wo sie es herhaben.'],
    },
    {
        version: '1.130.0',
        punkte: [
            'Eure Tierchen merken jetzt, welche Jahreszeit ist. Beim Füttern und Streicheln kann also ein winziger Schal auftauchen.',
            'Wer oft genug miteinander spielt, wird Lieblingsspielgefährte und steht auf der Karte des Tierchens.',
        ],
    },
    {
        version: '1.129.0',
        punkte: [
            'Eure Tierchen können jetzt miteinander spielen: Ruf mit `/tierchen anzeigen` und `person` die Karte von jemand anderem auf und klick auf **Spielen**.',
            'Eure Tierchen gehen jetzt mit euch Gassi: Jeder Tag, an dem ihr Sport eintragt, zählt als Runde, egal ob Kilometer oder Minuten. Zu sehen bei `/tierchen anzeigen`.',
        ],
    },
    {
        version: '1.128.0',
        punkte: ['Eure Tierchen haben jetzt eine Persönlichkeit. Welche, zeigt sich erst, wenn ihr euch besser kennt: Füttern und Streicheln helfen, auch das Streicheln durch andere.'],
    },
    {
        version: '1.127.0',
        punkte: ['Bei `/camp ressourcen` zeige ich dir jetzt auch, wie viele Kilometer und Aktivitätsminuten du für Baumaterial und Vorräte benötigst.'],
    },
    {
        version: '1.126.0',
        punkte: ['Alle Hilfetexte (`/hilfe`, `/spielwelt`, `/sport hilfe` und so weiter) siehst jetzt nur noch du selbst. Weniger Spam im Channel, und nachschlagen geht, so oft du magst.'],
    },
    {
        version: '1.125.0',
        punkte: ['Ab jetzt melde ich mich hier selbst, wenn ich etwas Neues gelernt habe.'],
    },
];
