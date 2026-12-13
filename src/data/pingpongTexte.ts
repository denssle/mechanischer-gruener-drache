// Reine Daten - ausgewählt wird über services/zufall.service.ts (`waehleZufaellig`, nie
// zweimal hintereinander dieselbe Zeile aus einer Liste).
// Emojifrei wie alle Bot-Antworten. Namen setzt der Handler, die Abschlusszeilen kommen ohne aus.

// Abschlusszeilen fürs Ergebnis. Sie stehen unter "X gewinnt 3:1 gegen Y" und passen deshalb zu
// Duell, Ansage-Duell, Rundlauf-Finale UND Doppel: keine Einzelperson ("der Sieger") ansprechen,
// sonst klingt es im Doppel schief. Der Handler mischt die allgemeinen mit denen zum Spielstand.
export const DUELL_FLAVORS_ALLGEMEIN = [
    'Der letzte Ball landet unerreichbar in der Ecke.',
    'Ein Schmetterball zum Schluss – Spiel, Satz, Sieg.',
    'Der entscheidende Aufschlag sitzt.',
    'Der Ballwechsel zieht sich, dann fällt der Punkt.',
    'Ein Netzroller entscheidet das Match.',
    'Der Rückhand-Topspin kommt aus dem Nichts.',
    'Ein Kantenball, ein kurzes Schulterzucken, ein Sieg.',
    'Ein Stoppball kurz hinters Netz, und es ist vorbei.',
    'Am Ende entscheidet die ruhigere Hand.',
    'Der Ball kommt flach, schnell und unerreichbar.',
    'Den letzten Ball hätte selbst der Grüne Drache nicht mehr erwischt.',
    'In der Schenke wird schon die nächste Runde eingeschenkt.',
    'Ein Aufschlag mit so viel Schnitt, dass er fast rückwärts springt.',
    'Der Ball streift die Netzkante und fällt auf die richtige Seite.',
    // Der Netztroll: Community-Meme aus "Netzroller". Er wohnt unterm Netz und schubst Bälle
    // über die Kante. Bitte drin lassen.
    'Netzroller! Irgendwo unter der Platte kichert der Netztroll.',
    'Der Netztroll hat sich heute für eine Seite entschieden. Bestechung wird nicht ausgeschlossen.',
    'Der Ball kippt über die Netzkante. Der Netztroll war wieder fleißig.',
];

export const DUELL_FLAVORS_ZU_NULL = [
    'Zu null – kurzer Prozess.',
    'Drei Ballwechsel, drei Punkte. Da blieb nicht mal Zeit, den Schläger nachzujustieren.',
    'Ohne Gegenpunkt. Der Ball hat sich heute offenbar für eine Seite entschieden.',
    'Glatt durchgezogen, der Gegenseite bleibt nur der Applaus.',
    'Das war weniger ein Match als eine Vorführung.',
    'Kein einziger Punkt abgegeben – die Platte gehörte heute nur einer Seite.',
];

export const DUELL_FLAVORS_KLAR = [
    'Ein Punkt Gegenwehr, dann ist die Sache klar.',
    'Kurz wackelt es, dann sitzt der Rhythmus wieder.',
    'Solide runtergespielt – nicht spektakulär, aber wirkungsvoll.',
    'Der Ehrenpunkt fällt, mehr ist nicht drin.',
    'Der Anschlusspunkt macht kurz Hoffnung, der nächste Aufschlag nimmt sie wieder.',
    'Eine klare Sache, mit einem kleinen Schreckmoment zwischendurch.',
];

export const DUELL_FLAVORS_KNAPP = [
    'Entscheidungsball! Alle halten den Atem an, dann ist es vorbei.',
    'Ein Krimi bis zum Schluss, am Ende entscheidet ein Hauch.',
    'Hin und her, her und hin – und dann jubelt doch nur eine Seite.',
    'Knapper geht es nicht. Das Wort „Revanche" liegt schon in der Luft.',
    'Zwei zu zwei, letzter Ball, Kantenball. Mehr Drama passt nicht an eine Platte.',
    'Beim Matchball zittert der Schläger – und hält.',
    'Fünf Ballwechsel, alle umkämpft. Verloren hat hier eigentlich niemand so richtig.',
    'Beim Matchball greift der Netztroll ein. Beschwerden bitte direkt an ihn, er wohnt unterm Netz.',
];

// Taktikduell: eine Zeile zur siegreichen Aktion, angehängt an "**Konter** übertrumpft **Schmetterball**."
// Schlüssel = die Aktion, die gewonnen hat (Schmetterball schlägt Lupfer, Lupfer schlägt Konter,
// Konter schlägt Schmetterball - siehe SCHLAEGT im Handler).
export const TAKTIK_FLAVORS: Record<'schmetterball' | 'lupfer' | 'konter', string[]> = {
    schmetterball: [
        'Der Lupfer steigt zu hoch und wird gnadenlos versenkt.',
        'Wer lupft, lädt zum Schmettern ein.',
        'Hoher Ball, harte Antwort.',
        'Der Ball hängt einen Moment zu lange in der Luft.',
    ],
    lupfer: [
        'Der Konter wartet auf Tempo, der Lupfer kommt ganz ohne.',
        'Der Ball tropft kurz hinters Netz, der Konter läuft ins Leere.',
        'Ganz sanft gespielt – die Konterstellung steht umsonst bereit.',
        'Manchmal gewinnt, wer am wenigsten Kraft aufwendet.',
    ],
    konter: [
        'Der Schmetterball kommt mit Wucht und geht doppelt so schnell zurück.',
        'Viel Kraft, wenig Glück: der Konter nimmt das Tempo dankbar mit.',
        'Wer voll durchzieht, muss mit dem Rückweg rechnen.',
        'Die Wucht des Schmetterballs landet am Ende auf der falschen Seite.',
    ],
};

// Abgelehnte Herausforderung (Duell, Ansage- und Taktikduell). Die Erwähnungen bleiben als
// <@id> stehen: die Nachricht wird bearbeitet, `erwaehnteUser` gibt genau diese beiden frei.
export const ABLEHNUNGEN: ((gegner: string, herausforderer: string) => string)[] = [
    (g, h) => `${g} lehnt die Herausforderung von ${h} ab. Kein Duell heute.`,
    (g, h) => `${g} winkt ab. ${h} muss sich jemand anderen für die Platte suchen.`,
    (g, h) => `${g} lässt den Schläger heute liegen – keine Partie gegen ${h}.`,
    (g, h) => `${g} hat gerade Besseres vor als ein Duell mit ${h}. Vielleicht ein andermal.`,
    (g, h) => `${g} verschiebt das Duell mit ${h} auf unbestimmte Zeit.`,
    (g, h) => `Abgelehnt: ${g} passt diesmal, ${h} bleibt ohne Gegner.`,
];

// Abgesagte Lobby (Rundlauf, Doppel). `spiel` steht im Akkusativ: "den Rundlauf", "das Doppel".
export const ABSAGEN: ((eroeffner: string, spiel: string) => string)[] = [
    (e, s) => `${e} sagt ${s} ab. Die Platte bleibt heute leer.`,
    (e, s) => `${e} sagt ${s} ab – die Schläger wandern zurück in den Schrank.`,
    (e, s) => `${e} pfeift ${s} ab, bevor der erste Ball fliegt.`,
    (e, s) => `Abgesagt: ${e} zieht ${s} zurück. Das Netz darf heute durchhängen.`,
];

// Ansage-Duell: der Herausforderer hatte den eigenen Sieg angekündigt. Jede Zeile muss die
// Punktzahl nennen - sie ist die eigentliche Information, der Rest ist Verpackung.
export const ANSAGE_ERFUELLT: ((herausforderer: string, bonus: number) => string)[] = [
    (h, b) => `Ansage erfüllt: ${h} hatte den eigenen Sieg angekündigt – **+${b}** Punkt extra.`,
    (h, b) => `Gesagt, getan: ${h} hatte es angekündigt und liefert – **+${b}** Punkt extra.`,
    (h, b) => `Große Worte, große Taten: ${h} bekommt für die erfüllte Ansage **+${b}** Punkt extra.`,
    (h, b) => `Wie angekündigt. ${h} kassiert für die Ansage **+${b}** Punkt extra.`,
];

export const ANSAGE_GEPLATZT: ((herausforderer: string, malus: number) => string)[] = [
    (h, m) => `Große Klappe: ${h} hatte den eigenen Sieg angekündigt – **-${m}** Punkt zusätzlich.`,
    (h, m) => `Das war wohl nichts: die Siegansage von ${h} kostet **-${m}** Punkt zusätzlich.`,
    (h, m) => `Wer den Mund zu voll nimmt …: ${h} zahlt für die geplatzte Ansage **-${m}** Punkt zusätzlich.`,
    (h, m) => `Ansage verfehlt. ${h} hatte den Sieg schon versprochen – **-${m}** Punkt zusätzlich.`,
];

// Erfolge (pingPongErfolge.handler.ts). Die Freischalt-Zeile steht im Ergebnis: `person` ist die
// Erwähnung <@id>, `liste` die fett gesetzten Namen ("**Hattrick**, **Zu null**"), `anzahl` deren
// Zahl. Jede Fassung muss Person und Liste nennen, das ist die eigentliche Information.
export const FREISCHALTUNGEN: ((person: string, liste: string, anzahl: number) => string)[] = [
    (p, l) => `Neu freigeschaltet für ${p}: ${l}`,
    (p, l) => `${p} schaltet frei: ${l}`,
    (p, l, n) => `${n === 1 ? 'Neuer Erfolg' : 'Neue Erfolge'} für ${p}: ${l}`,
    (p, l) => `Das kommt in die Vitrine von ${p}: ${l}`,
    (p, l) => `${p} hat sich etwas verdient: ${l}`,
    (p, l) => `Frisch freigeschaltet bei ${p}: ${l}`,
    (p, l) => `Neues für die Sammlung von ${p}: ${l}`,
    (p, l) => `Der Netztroll nickt anerkennend. ${p} schaltet frei: ${l}`,
];

// /pingpong erfolge, wenn noch nichts freigeschaltet ist - ermutigend, nie spöttisch.
export const ERFOLGE_LEER = [
    'Noch nichts freigeschaltet – jedes Spiel ist eine Chance.',
    'Die Vitrine ist noch leer. Die Platte wartet.',
    'Noch kein Erfolg. Der erste ist meistens nur ein Spiel entfernt.',
    'Hier ist noch Platz. Ziemlich viel Platz.',
    'Noch alles offen – und damit alles drin.',
];

// /pingpong erfolge, wenn alles freigeschaltet ist.
export const ERFOLGE_KOMPLETT = [
    'Alles geschafft. Respekt.',
    'Alles freigeschaltet. Selbst der Netztroll ist beeindruckt.',
    'Komplett. Mehr gibt die Platte gerade nicht her.',
    'Die Vitrine ist voll. Für neue Erfolge muss angebaut werden.',
];

