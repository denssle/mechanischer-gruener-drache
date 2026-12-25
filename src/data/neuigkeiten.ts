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
