import type {TaktikAktion} from '../handlers/pingPong.handler.js';
import type {Spielart} from '../adventskalender/kalender.js';

// Texte für /pingpong rueckblick, die Parodie auf die Jahresrückblicke der Streamingdienste. Roasten ist
// hier der Auftrag (User-Wunsch), aber nur übers Spielen - nie über Person, Aussehen oder Können im Leben.
// Geschlechtsneutral, emojifrei. Zahlen und Namen setzt der Handler.

export const SPORT_NIE = [
    'Echten Sport hast du in dem Jahr kein einziges Mal eingetragen. Der Klickfinger zählt nicht.',
    'Im Sport-Protokoll steht für dich in dem Jahr: nichts. Die Platte war wohl näher.',
    'Echter Sport in dem Jahr: keiner eingetragen. Aber das Handgelenk ist bestimmt topfit.',
];

export const SPORT_WENIGER = [
    'Der Netztroll hat mitgerechnet und lacht.',
    'Die Reihenfolge deiner Prioritäten ist damit geklärt.',
    'Dein Schrittzähler würde gern mit dir reden.',
];

export const SPORT_MEHR = [
    'Das ist mehr als Ping-Pong. Verdächtig vernünftig.',
    'Mehr Sport als Ping-Pong, der Netztroll ist enttäuscht von dir.',
];

export const QUOTE_HOCH = [
    'Es ist ein Münzwurf, und du hältst es für Talent.',
    'Reines Glück, aber erzähl ruhig allen, es sei die Rückhand.',
];

export const QUOTE_MITTE = [
    'Eine Münze hätte dasselbe geschafft, nur schneller.',
    'Der statistische Durchschnitt hat angerufen, er will sein Gesicht zurück.',
];

export const QUOTE_NIEDRIG = [
    'Das Spiel ist ein Münzwurf. Du verlierst gegen eine Münze.',
    'Der Zufall ist fair zu allen. Bei dir macht er eine Ausnahme.',
];

export const SPIELART_SPRUCH: Record<Spielart, string> = {
    duell: 'Der Klassiker, für alle, die sich nichts trauen.',
    ansage: 'Große Klappe, gleiche Gewinnchance.',
    taktik: 'Schere, Stein, Papier, aber mit Schläger und Selbstüberschätzung.',
    rundlauf: 'Im Kreis rennen und das Strategie nennen.',
    doppel: 'So ist wenigstens immer jemand anderes schuld.',
};

// "Ping-Pong-Persönlichkeit": gewählt wird, was jemand im Vergleich zum ganzen Server auffällig oft macht.
export type Eigenart = Spielart | TaktikAktion | 'nacht';

export const PERSOENLICHKEITEN: Record<Exclude<Eigenart, 'taktik'>, {name: string, text: string}> = {
    duell: {name: 'Traditionsbewusster Sturkopf', text: 'Fünf Spielarten, und du nimmst die erste.'},
    ansage: {name: 'Großmaul mit Schläger', text: 'Erst reden, dann verlieren, dann weiterreden.'},
    schmetterball: {name: 'Cholerischer Schmetterball', text: 'Jedes Problem ist ein Ball, der zu fest geschlagen gehört.'},
    konter: {name: 'Passiv-aggressiver Konter', text: 'Du fängst nie an, aber du hast auch nie vergessen, wer es war.'},
    lupfer: {name: 'Melancholischer Lupfer', text: 'Hoch, langsam, ein bisschen traurig, und keiner weiß, wohin.'},
    rundlauf: {name: 'Hamster im Rundlauf', text: 'Immer in Bewegung, nie irgendwo angekommen.'},
    doppel: {name: 'Teamgeist mit Ausrede', text: 'Siege gehören euch beiden, Niederlagen der anderen Hälfte.'},
    nacht: {name: 'Nachtaktiver Netztroll', text: 'Schlaf ist für Leute ohne offene Herausforderung.'},
};

export const PERSOENLICHKEIT_DURCHSCHNITT =
    {name: 'Menschgewordener Münzwurf', text: 'In jeder Statistik genau in der Mitte. Das ist fast schon wieder besonders.'};

export const KAUM_GESPIELT = [
    'Für eine richtige Auswertung reicht das nicht. Für ein Leben neben der Platte schon, Glückwunsch.',
    'Andere nennen das Desinteresse, wir nennen es einen gesunden Umgang mit Ping-Pong.',
];

// Die jährliche Ankündigung im Ping-Pong-Kanal. Jede Fassung nennt Jahr und Befehl (eigener Test).
export const RUECKBLICK_ANKUENDIGUNGEN: ((jahr: number) => string)[] = [
    j => `**Ping-Pong Eingewickelt ${j} ist da.** Der Netztroll hat mitgeschrieben, das ganze Jahr. `
        + 'Wie viele Stunden du an der Platte gelassen hast, verrät dir `/pingpong rueckblick`. Auf eigene Gefahr.',
    j => `**Dein Ping-Pong-Jahr ${j}, eingewickelt und mit Schleife.** Niemand hat danach gefragt, hier ist es trotzdem: `
        + '`/pingpong rueckblick` zeigt Angstgegner, schlimmsten Tag und verlorene Lebenszeit.',
    j => `**Ping-Pong Eingewickelt ${j}:** Andere bekommen einen Rückblick auf ihre Lieblingslieder. `
        + 'Du bekommst `/pingpong rueckblick`. Es tut uns nur ein bisschen leid.',
];
