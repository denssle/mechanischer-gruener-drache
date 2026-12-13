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
    (g, h) => `${g} tut so, als hätte die Herausforderung von ${h} nie existiert.`,
    (g, h) => `${g} hat sich gerade den Schläger-Arm verknackst. Angeblich. ${h} bleibt allein.`,
    (g, h) => `Kein Match: ${g} lässt ${h} an der Platte stehen. Der Netztroll ist enttäuscht.`,
];

// Abgesagte Lobby (Rundlauf, Doppel). `spiel` steht im Akkusativ: "den Rundlauf", "das Doppel".
export const ABSAGEN: ((eroeffner: string, spiel: string) => string)[] = [
    (e, s) => `${e} sagt ${s} ab. Die Platte bleibt heute leer.`,
    (e, s) => `${e} sagt ${s} ab – die Schläger wandern zurück in den Schrank.`,
    (e, s) => `${e} pfeift ${s} ab, bevor der erste Ball fliegt.`,
    (e, s) => `Abgesagt: ${e} zieht ${s} zurück. Das Netz darf heute durchhängen.`,
    (e, s) => `${e} bläst ${s} ab. Die Bälle rollen zurück in die Kiste.`,
    (e, s) => `${e} hat es sich anders überlegt – ${s} fällt aus.`,
];

// Ansage-Duell: der Herausforderer hatte den eigenen Sieg angekündigt. Jede Zeile muss die
// Punktzahl nennen - sie ist die eigentliche Information, der Rest ist Verpackung.
export const ANSAGE_ERFUELLT: ((herausforderer: string, bonus: number) => string)[] = [
    (h, b) => `Ansage erfüllt: ${h} hatte den eigenen Sieg angekündigt – **+${b}** Punkt extra.`,
    (h, b) => `Gesagt, getan: ${h} hatte es angekündigt und liefert – **+${b}** Punkt extra.`,
    (h, b) => `Große Worte, große Taten: ${h} bekommt für die erfüllte Ansage **+${b}** Punkt extra.`,
    (h, b) => `Wie angekündigt. ${h} kassiert für die Ansage **+${b}** Punkt extra.`,
    (h, b) => `${h} hat nicht zu viel versprochen – **+${b}** Punkt extra für die Ansage.`,
    (h, b) => `Angesagt und abgeliefert: ${h} bekommt **+${b}** Punkt extra.`,
];

export const ANSAGE_GEPLATZT: ((herausforderer: string, malus: number) => string)[] = [
    (h, m) => `Große Klappe: ${h} hatte den eigenen Sieg angekündigt – **-${m}** Punkt zusätzlich.`,
    (h, m) => `Das war wohl nichts: die Siegansage von ${h} kostet **-${m}** Punkt zusätzlich.`,
    (h, m) => `Wer den Mund zu voll nimmt …: ${h} zahlt für die geplatzte Ansage **-${m}** Punkt zusätzlich.`,
    (h, m) => `Ansage verfehlt. ${h} hatte den Sieg schon versprochen – **-${m}** Punkt zusätzlich.`,
    (h, m) => `Hochmut kommt vor dem Fall: die Ansage kostet ${h} **-${m}** Punkt zusätzlich.`,
    (h, m) => `Der Netztroll hat die Ansage von ${h} gehört und war dagegen – **-${m}** Punkt zusätzlich.`,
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


// Kopfzeile der Herausforderung (Duell). Die Regelzeile darunter bleibt fest, das ist die
// eigentliche Information. Beide Erwähnungen müssen drin sein: die Nachricht ist NEU und pingt
// genau den Gegner (allowedMentions am Aufruf), der Herausforderer steht als Absender drin.
export const HERAUSFORDERUNGEN: ((herausforderer: string, gegner: string) => string)[] = [
    (h, g) => `${h} fordert ${g} zu einem Ping-Pong-Duell heraus.`,
    (h, g) => `${h} legt den Ball auf die Platte und schaut ${g} herausfordernd an.`,
    (h, g) => `${h} wirft ${g} den Fehdehandschuh hin. Genauer gesagt: einen Schläger.`,
    (h, g) => `${h} hat Lust auf ein Match – und ${g} steht gerade so günstig an der Platte.`,
    (h, g) => `Herausforderung! ${h} will sich mit ${g} an der Platte messen.`,
    (h, g) => `${h} klopft zweimal auf die Platte. ${g}, das gilt dir.`,
    (h, g) => `${h} bittet ${g} zum Duell. Der Netztroll hat schon Popcorn geholt.`,
];

// Ansage-Duell: der Herausforderer kündigt den eigenen Sieg an. Jede Zeile muss das sagen,
// sonst versteht niemand, warum es Bonus und Malus gibt.
export const ANSAGE_HERAUSFORDERUNGEN: ((herausforderer: string, gegner: string) => string)[] = [
    (h, g) => `${h} fordert ${g} zu einem Ansage-Duell heraus und kündigt schon mal den **eigenen Sieg** an.`,
    (h, g) => `${h} zeigt auf ${g} und verkündet: „Den hol ich mir.“ Angesagt ist der **eigene Sieg**.`,
    (h, g) => `Große Worte von ${h}: gegen ${g} steht der **eigene Sieg** angeblich schon fest.`,
    (h, g) => `${h} fordert ${g} heraus und wettet gleich auf den **eigenen Sieg**. Mutig.`,
    (h, g) => `${h} kündigt an, ${g} vom Tisch zu fegen – der **eigene Sieg** ist angesagt.`,
];

// Taktikduell: der Herausforderer hat sich schon verdeckt entschieden, jetzt ist der Gegner dran.
export const TAKTIK_HERAUSFORDERUNGEN: ((herausforderer: string, gegner: string) => string)[] = [
    (h, g) => `${h} fordert ${g} zu einem Taktikduell heraus und hat sich verdeckt für eine Aktion entschieden.`,
    (h, g) => `${h} hat einen Plan, verrät ihn aber nicht. ${g} ist zum Taktikduell geladen.`,
    (h, g) => `${h} hält den Schläger hinterm Rücken und fordert ${g} zum Taktikduell. Die Aktion steht schon fest.`,
    (h, g) => `Taktikduell! ${h} hat schon gewählt und schaut ${g} mit Pokerface an.`,
];

// Serienzeile im Ergebnis (formatSerie). Jede Fassung nennt Person und Zahl, das ist die
// Information; die Rekord-Sätze stehen direkt dahinter und kommen deshalb ohne Namen aus.
// Die Zahl ist immer mindestens 2 (MIN_SERIE), Plural passt also.
export const SERIE_LAEUFT: ((person: string, anzahl: number) => string)[] = [
    (p, n) => `${p} ist jetzt **${n} Duelle in Folge** ungeschlagen.`,
    (p, n) => `${p} gewinnt das **${n}. Duell in Folge**.`,
    (p, n) => `${p} läuft heiß: **${n} Siege in Folge**.`,
    (p, n) => `Wer stoppt ${p}? **${n} Siege in Folge** und kein Ende in Sicht.`,
    (p, n) => `${p} hat jetzt **${n} Duelle in Folge** gewonnen.`,
];

export const SERIE_REKORD = [
    'Das ist ein neuer persönlicher Rekord.',
    'So weit kam es noch nie – neuer persönlicher Rekord.',
    'Persönliche Bestmarke, frisch aufgestellt.',
    'Neuer persönlicher Rekord. Der Netztroll notiert es widerwillig.',
];

export const SERIE_ENDET: ((person: string, anzahl: number) => string)[] = [
    (p, n) => `Die Serie von ${p} endet nach **${n} Siegen**.`,
    (p, n) => `Aus und vorbei: die Serie von ${p} reißt nach **${n} Siegen**.`,
    (p, n) => `${p} muss sich nach **${n} Siegen** in Folge wieder geschlagen geben.`,
    (p, n) => `Nach **${n} Siegen** ist für ${p} Schluss mit ungeschlagen.`,
];

export const PECH_LAEUFT: ((person: string, anzahl: number) => string)[] = [
    (p, n) => `${p} hat jetzt **${n} Duelle in Folge** verloren.`,
    (p, n) => `Für ${p} ist es die **${n}. Niederlage in Folge**. Kopf hoch.`,
    (p, n) => `${p} sammelt Niederlagen: **${n} in Folge**. Die nächste Partie wird besser.`,
    (p, n) => `**${n} Niederlagen in Folge** für ${p} – irgendwann muss der Ball ja mal mitspielen.`,
];

export const PECH_REKORD = [
    'So lang war die Pechsträhne noch nie.',
    'Eine Pechsträhne in Rekordlänge. Der Netztroll hat ein schlechtes Gewissen.',
    'Längste Pechsträhne bisher – ab hier kann es nur besser werden.',
];

// Beendete Pechsträhne: gute Nachricht für den Sieger, gern etwas feierlich.
export const PECH_BEENDET: ((person: string, anzahl: number) => string)[] = [
    (p, n) => `${p} beendet eine Pechsträhne von **${n} Niederlagen**.`,
    (p, n) => `Endlich! ${p} gewinnt wieder, nach **${n} Niederlagen** in Folge.`,
    (p, n) => `Die Durststrecke ist vorbei: ${p} bricht nach **${n} Niederlagen** den Bann.`,
    (p, n) => `Nach **${n} Niederlagen** in Folge jubelt ${p} wieder.`,
];

// Ephemere Abfuhren vor dem Spiel (nur die Person selbst sieht sie).
export const ABFUHR_SELBST = [
    'Gegen dich selbst zu spielen ist auf Dauer langweilig. Such dir jemanden.',
    'Gegen dich selbst gewinnst du immer – und verlierst auch immer. Such dir jemanden.',
    'Die Platte hat zwei Seiten. Auf die andere gehört jemand anderes.',
    'Selbstgespräche ja, Selbstduelle nein. Fordere jemand anderen heraus.',
];

export const ABFUHR_BOT = [
    'Bots haben keine Hände. Fordere jemanden aus Fleisch und Blut heraus.',
    'Bots spielen kein Ping-Pong, die zählen nur die Punkte. Fordere einen Menschen heraus.',
    'Der Bot hält sich lieber ans Schiedsrichtern. Such dir jemanden aus Fleisch und Blut.',
];

// Cooldown: `sekunden` ist die Restzeit und muss drinstehen.
export const ABFUHR_COOLDOWN: ((sekunden: number) => string)[] = [
    s => `Kurz durchatmen – du kannst in **${s}s** wieder aufschlagen.`,
    s => `Der Schläger muss noch abkühlen: **${s}s**.`,
    s => `Trink erst mal einen Schluck Wasser. In **${s}s** geht es weiter.`,
    s => `Nicht so hastig – noch **${s}s** bis zur nächsten Herausforderung.`,
];

// Doppel mit festem Team: der Partner springt ab, das Doppel fällt aus.
export const PARTNER_SPRINGT_AB: ((partner: string, eroeffner: string) => string)[] = [
    (p, e) => `${p} springt ab – das Doppel mit ${e} fällt aus.`,
    (p, e) => `${p} lässt ${e} allein an der Platte stehen. Das Doppel fällt aus.`,
    (p, e) => `Ohne ${p} kein Team: das Doppel mit ${e} ist abgesagt.`,
];

// Kopfzeile des Rundlauf-Ergebnisses, steht fett über der Finalzeile.
export const RUNDLAUF_SIEGE: ((sieger: string) => string)[] = [
    s => `${s} gewinnt den Rundlauf.`,
    s => `${s} bleibt als letzte Person an der Platte stehen und gewinnt den Rundlauf.`,
    s => `Runde um Runde, und am Ende steht ${s} – Sieg im Rundlauf.`,
    s => `Der Rundlauf geht an ${s}.`,
    s => `${s} dreht die schnellsten Runden und gewinnt den Rundlauf.`,
];
