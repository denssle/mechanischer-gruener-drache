import {
    ADVENTS_AUFGABEN, ADVENTS_REGELN, ADVENTSSONNTAG_ZEILEN, AufgabeId, BESCHERUNG, NIKOLAUS_ZEILE, RegelId,
} from './inhalte.js';

// Die reine Logik des Adventskalenders (docs/features/adventskalender.md): welches Türchen wann dran
// ist, wer eine Aufgabe schafft, wie eine Regel die Punkte ändert, und die Texte. Ohne Discord und
// ohne Redis, alles hängt am übergebenen Datum - der Kalender läuft jedes Jahr wieder von selbst.

// Das Türchen geht um Mitternacht auf, also dann, wenn seine Regel bzw. Aufgabe zu gelten beginnt
// (User-Entscheidung 2026-12-06). Bis 1.110.x kam es erst um 6 Uhr: ein Rundlauf um 00:03 bekam den
// Außenseiter-Bonus des 6.12., bevor ihn jemand angekündigt hatte.
// Geht ein Aufgaben-Türchen erst ab dieser Stunde raus (oder an seinem Tag gar nicht), gilt die
// Aufgabe am Folgetag noch einmal. Sonst bliebe nach einem späten Deploy oder einem Ausfall kaum
// Zeit, sie zu schaffen.
export const NACHHOL_STUNDE = 12;
export const LETZTES_TUERCHEN = 24;
// Bis hierhin kann eine Aufgabe in den Folgetag verlängert werden: am 24. steht der Endstand im
// Post, danach darf kein Stern mehr dazukommen.
const LETZTES_VERLAENGERBARES = LETZTES_TUERCHEN - 2;
const MAX_STERNE_ZWISCHENSTAND = 10;
const MAX_ZEICHEN = 1900;

export type Spielart = 'duell' | 'ansage' | 'taktik' | 'rundlauf' | 'doppel';

export type Tuerchen =
    | {nummer: number, art: 'aufgabe', id: AufgabeId, text: string}
    | {nummer: number, art: 'regel', id: RegelId, titel: string, text: string};
export type AufgabenTuerchen = Extract<Tuerchen, {art: 'aufgabe'}>;

// Was ein Spiel für den Kalender ausmacht - die einzige Beschreibung, die der Ping-Pong-Code liefern
// muss. Beim Rundlauf sind Sieger und Verlierer die beiden Finalisten: das Finale ist das einzige
// echte Match, wie bei der Siegesserie.
export interface AdventSpiel {
    art: Spielart;
    teilnehmer: string[];
    sieger: string[];
    verlierer: string[];
    // Endstand der Ballwechsel (beim Rundlauf des Finales). null bei einem Taktikduell, das die
    // Aktionen entschieden haben - dort gab es keinen Satz.
    satz: {sieger: number, verlierer: number} | null;
    // Nur beim Doppel: offene Lobby mit ausgelosten Teams.
    gelost?: boolean;
    punkteVorher: Map<string, number>;
}

export interface PunkteKontext {
    art: Spielart;
    gewonnen: boolean;
    aussenseiter: boolean;
    zuNull: boolean;
}

export interface SterneEintrag {
    userId: string;
    sterne: number;
}

const DUELL_ARTEN: Spielart[] = ['duell', 'ansage', 'taktik'];

function satzIst(spiel: AdventSpiel, sieger: number, verlierer: number): boolean {
    return spiel.satz?.sieger === sieger && spiel.satz.verlierer === verlierer;
}

// Die Logik zu jeder Aufgabe aus inhalte.ts. Record über alle IDs: fehlt eine, schlägt der
// Typecheck an. Rückgabe: wer die Aufgabe mit diesem Spiel geschafft hat.
const AUFGABEN_PRUEFUNG: Record<AufgabeId, (spiel: AdventSpiel) => string[]> = {
    'mitspielen': (s) => s.teilnehmer,
    'duell-sieg': (s) => DUELL_ARTEN.includes(s.art) ? s.sieger : [],
    'duell-normal': (s) => s.art === 'duell' ? s.sieger : [],
    'ansage-mit': (s) => s.art === 'ansage' ? s.teilnehmer : [],
    'ansage-sieg': (s) => s.art === 'ansage' ? s.sieger : [],
    'taktik-mit': (s) => s.art === 'taktik' ? s.teilnehmer : [],
    'taktik-sieg': (s) => s.art === 'taktik' ? s.sieger : [],
    'doppel-mit': (s) => s.art === 'doppel' ? s.teilnehmer : [],
    'doppel-sieg': (s) => s.art === 'doppel' ? s.sieger : [],
    'doppel-gelost': (s) => s.art === 'doppel' && s.gelost ? s.sieger : [],
    'rundlauf-mit': (s) => s.art === 'rundlauf' ? s.teilnehmer : [],
    'rundlauf-gross': (s) => s.art === 'rundlauf' && s.teilnehmer.length >= 5 ? s.teilnehmer : [],
    'rundlauf-finale': (s) => s.art === 'rundlauf' ? [...s.sieger, ...s.verlierer] : [],
    'rundlauf-sieg': (s) => s.art === 'rundlauf' ? s.sieger : [],
    'zu-null': (s) => s.satz?.verlierer === 0 ? s.sieger : [],
    'knapp': (s) => satzIst(s, 3, 2) ? s.sieger : [],
    'knapp-verloren': (s) => satzIst(s, 3, 2) ? s.verlierer : [],
    'trostpflaster': (s) => s.verlierer,
    'aussenseiter': (s) => s.sieger.filter(id => istAussenseiterSieg(s, id)),
};

// Wie eine Regel eine einzelne Punkteänderung verändert, VOR dem Clamp auf 0 (der bleibt beim
// Ping-Pong-Code, niemand fällt unter 0). Auch hier ein Record über alle IDs.
const REGEL_WIRKUNG: Record<RegelId, (delta: number, k: PunkteKontext) => number> = {
    'doppelt': (d) => d * 2,
    'trostpreis': (d) => Math.max(0, d),
    'aussenseiter': (d, k) => k.aussenseiter ? d + 1 : d,
    'rundlauf-bescherung': (d, k) => k.art === 'rundlauf' ? d + 1 : d,
    'doppel-tag': (d, k) => k.art === 'doppel' && k.gewonnen ? d + 1 : d,
    'grossmaul-tag': (d, k) => k.art === 'ansage' && k.gewonnen ? d + 1 : d,
    'taktik-tag': (d, k) => k.art === 'taktik' && k.gewonnen ? d + 1 : d,
    'zu-null-tag': (d, k) => k.zuNull ? d + 1 : d,
    'bescherung': (d, k) => Math.max(0, d) + (k.gewonnen ? 1 : 0),
};

export function istAussenseiterSieg(spiel: AdventSpiel, userId: string): boolean {
    const eigene = spiel.punkteVorher.get(userId) ?? 0;
    return spiel.sieger.includes(userId)
        && spiel.verlierer.some(gegner => (spiel.punkteVorher.get(gegner) ?? 0) > eigene);
}

export function kontextFuer(spiel: AdventSpiel, userId: string): PunkteKontext {
    const gewonnen = spiel.sieger.includes(userId);
    return {
        art: spiel.art,
        gewonnen,
        aussenseiter: istAussenseiterSieg(spiel, userId),
        zuNull: gewonnen && spiel.satz?.verlierer === 0,
    };
}

function istWochenende(datum: Date): boolean {
    return datum.getDay() === 0 || datum.getDay() === 6;
}

// Deterministisch gemischt: dieselbe Reihenfolge bei jedem Neustart, jedes Jahr eine andere.
// mulberry32, für ein paar Dutzend Einträge mehr als genug.
export function mische<T>(liste: readonly T[], startwert: number): T[] {
    let zustand = startwert >>> 0;
    const zufall = () => {
        zustand = (zustand + 0x6D2B79F5) >>> 0;
        let t = zustand;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ergebnis = [...liste];
    for (let i = ergebnis.length - 1; i > 0; i--) {
        const j = Math.floor(zufall() * (i + 1));
        [ergebnis[i], ergebnis[j]] = [ergebnis[j], ergebnis[i]];
    }
    return ergebnis;
}

// Das Türchen mit dieser Nummer im Jahr, oder null außerhalb von 1 bis 24. Werktage ziehen der Reihe
// nach aus den gemischten Aufgaben, Wochenenden aus den gemischten Regeln.
export function tuerchenNummer(jahr: number, nummer: number): Tuerchen | null {
    if (nummer < 1 || nummer > LETZTES_TUERCHEN) return null;
    if (nummer === LETZTES_TUERCHEN) {
        return {nummer, art: 'regel', id: BESCHERUNG.id, titel: BESCHERUNG.titel, text: BESCHERUNG.text};
    }

    const wochenende = istWochenende(new Date(jahr, 11, nummer));
    let vorherigeGleicheTage = 0;
    for (let tag = 1; tag < nummer; tag++) {
        if (istWochenende(new Date(jahr, 11, tag)) === wochenende) vorherigeGleicheTage++;
    }

    if (wochenende) {
        const regeln = mische(ADVENTS_REGELN, jahr * 2 + 1);
        const regel = regeln[vorherigeGleicheTage % regeln.length];
        return {nummer, art: 'regel', id: regel.id, titel: regel.titel, text: regel.text};
    }
    const aufgaben = mische(ADVENTS_AUFGABEN, jahr * 2);
    const aufgabe = aufgaben[vorherigeGleicheTage % aufgaben.length];
    return {nummer, art: 'aufgabe', id: aufgabe.id, text: aufgabe.text};
}

export function tuerchenFuer(datum: Date): Tuerchen | null {
    if (datum.getMonth() !== 11) return null;
    return tuerchenNummer(datum.getFullYear(), datum.getDate());
}

// Die Regel, die heute gilt, oder null (Aufgaben-Tag oder kein Advent).
export function regelFuer(datum: Date): {id: RegelId, titel: string} | null {
    const tuerchen = tuerchenFuer(datum);
    return tuerchen?.art === 'regel' ? {id: tuerchen.id, titel: tuerchen.titel} : null;
}

export function passePunkteAn(regel: RegelId | null, delta: number, kontext: PunkteKontext): number {
    return regel ? REGEL_WIRKUNG[regel](delta, kontext) : delta;
}

// Gilt die Aufgabe dieses Türchens am Folgetag noch? Ja, wenn sie erst ab NACHHOL_STUNDE oder an
// einem späteren Tag gepostet wurde (nachgeholt). `postZeiten`: Türchennummer -> Zeitpunkt (ms).
export function istVerlaengert(jahr: number, nummer: number, postZeiten: Map<number, number>): boolean {
    const zeit = postZeiten.get(nummer);
    if (zeit === undefined || nummer > LETZTES_VERLAENGERBARES) return false;
    const gepostet = new Date(zeit);
    const eigenerTag = new Date(jahr, 11, nummer);
    return gepostet.getTime() >= new Date(jahr, 11, nummer + 1).getTime()
        || (gepostet >= eigenerTag && gepostet.getHours() >= NACHHOL_STUNDE);
}

// Welche Aufgaben heute einen Stern bringen: die des Tages und, falls verlängert, die von gestern.
export function offeneAufgaben(jetzt: Date, postZeiten: Map<number, number>): AufgabenTuerchen[] {
    const heute = tuerchenFuer(jetzt);
    if (!heute) return [];
    const offen: AufgabenTuerchen[] = [];
    const gestern = tuerchenNummer(jetzt.getFullYear(), heute.nummer - 1);
    if (gestern?.art === 'aufgabe' && istVerlaengert(jetzt.getFullYear(), gestern.nummer, postZeiten)) {
        offen.push(gestern);
    }
    if (heute.art === 'aufgabe') offen.push(heute);
    return offen;
}

// Wer mit diesem Spiel die Aufgabe schafft, jede Person einmal.
export function pruefeAufgabe(aufgabe: AufgabeId, spiel: AdventSpiel): string[] {
    return [...new Set(AUFGABEN_PRUEFUNG[aufgabe](spiel))];
}

// Datum des vierten Advents: der Sonntag vor dem 25. Dezember (Heiligabend selbst, wenn er einer ist).
function vierterAdvent(jahr: number): Date {
    const heiligabend = new Date(jahr, 11, 24);
    return new Date(jahr, 11, 24 - heiligabend.getDay());
}

// 1 bis 4, wenn heute ein Adventssonntag ist, sonst null.
export function adventssonntag(datum: Date): number | null {
    if (datum.getDay() !== 0) return null;
    const vierter = vierterAdvent(datum.getFullYear());
    const wochenVorher = Math.round((vierter.getTime() - new Date(datum.getFullYear(), datum.getMonth(), datum.getDate()).getTime())
        / (7 * 24 * 60 * 60 * 1000));
    return wochenVorher >= 0 && wochenVorher <= 3 ? 4 - wochenVorher : null;
}

export function besondereZeilen(datum: Date): string[] {
    const zeilen: string[] = [];
    if (datum.getMonth() === 11 && datum.getDate() === 6) zeilen.push(NIKOLAUS_ZEILE);
    const sonntag = adventssonntag(datum);
    if (sonntag !== null) zeilen.push(ADVENTSSONNTAG_ZEILEN[sonntag]);
    return zeilen;
}

// Steht in jedem Post (außer am ersten Tag und am 24.), damit auch Spätstarter wissen, wofür sie sammeln.
export const STERNE_ZWECK = 'Wozu die Sterne? An Heiligabend wird jeder Stern zu einem Punkt in der Dezember-Season.';

function zaehle(sterne: number): string {
    return sterne === 1 ? '1 Stern' : `${sterne} Sterne`;
}

function verbinde(teile: string[]): string {
    return teile.length <= 1 ? teile.join('') : `${teile.slice(0, -1).join(', ')} und ${teile[teile.length - 1]}`;
}

// Die Zeile im Spielergebnis, damit niemand über ungewohnte Punkte rätselt: welche Regel gilt und
// was sie bei DIESEM Spiel verändert hat. Bis 1.110.0 stand nur der Name da, und am 5./6.12. hieß es
// "es gibt keine Bonuspunkte", obwohl jeder Bonus gebucht war. `wirkung` je Person, ohne Nullen:
// `ohne` = Änderung des Stands ohne Regel, `mit` = mit Regel (beide mit Untergrenze 0).
// Steht in einer bearbeiteten Nachricht, also sind <@id> in Ordnung.
export interface RegelWirkung {userId: string, ohne: number, mit: number}
export function formatRegelZeile(regel: {titel: string}, wirkung: RegelWirkung[] = []): string {
    if (wirkung.length === 0) return `Adventsregel heute: **${regel.titel}**, bei diesem Spiel ohne Wirkung.`;
    return `Adventsregel heute: **${regel.titel}**, dadurch ${wirkung.map(beschreibeWirkung).join(', ')}.`;
}

// Bei Verlusten nicht "+1" schreiben: wer am Trostpreis- oder Bescherungstag verliert, bekommt keinen
// Punkt, er verliert nur keinen. "+1" stünde neben einem unveränderten Stand und läse sich wie ein Fehler.
function punkte(n: number): string {
    return n === 1 ? '1 Punkt' : `${n} Punkte`;
}
function beschreibeWirkung({userId, ohne, mit}: RegelWirkung): string {
    const wer = `<@${userId}>`;
    if (ohne < 0) {
        if (mit === 0) return `${wer} verliert nichts`;
        if (mit > 0) return `${wer} **+${mit}** statt eines Verlusts`;
        return `${wer} verliert ${punkte(Math.abs(mit - ohne))} ${mit > ohne ? 'weniger' : 'mehr'}`;
    }
    return mit > ohne ? `${wer} **+${mit - ohne}** extra` : `${wer} bekommt ${punkte(ohne - mit)} weniger`;
}

// Die Zeile im Spielergebnis, wenn jemand einen Stern bekommen hat, mit dem neuen Stand. Steht in
// einer bearbeiteten Nachricht, also sind <@id> in Ordnung (Bearbeitungen benachrichtigen niemanden).
export function formatSternZeile(nummer: number, neu: {userId: string, stand: number}[]): string | null {
    if (neu.length === 0) return null;
    if (neu.length === 1) {
        return `Türchen ${nummer} geschafft: <@${neu[0].userId}> bekommt einen Stern, jetzt ${zaehle(neu[0].stand)}.`;
    }
    const wer = verbinde(neu.map(({userId, stand}) => `<@${userId}> (jetzt ${stand})`));
    return `Türchen ${nummer} geschafft: ${wer} bekommen je einen Stern.`;
}

export interface TuerchenPost {
    tuerchen: Tuerchen;
    datum: Date;
    // Die Aufgabe von gestern, die heute noch gilt - nachgeholt (Post war ausgefallen) oder verlängert
    // (Post kam spät). null, wenn gestern keine offene Aufgabe hatte.
    gestern: {tuerchen: AufgabenTuerchen, nachgeholt: boolean} | null;
    // Wer die gestrige Aufgabe bisher geschafft hat (Namen). null: gestern gab es keine Aufgabe.
    gesternGeschafft: {nummer: number, namen: string[]} | null;
    sterne: SterneEintrag[];
    namen: Map<string, string>;
}

// Der Post des Tages. Namen statt <@id>: ein neuer Post würde sonst pingen bzw. "Unbekannter
// Benutzer" zeigen (siehe CLAUDE.md, allowedMentions).
export function baueTuerchenText(post: TuerchenPost): string {
    const {tuerchen, datum} = post;
    const zeilen = [`**Ping-Pong-Adventskalender, Türchen ${tuerchen.nummer}**`, ...besondereZeilen(datum)];

    if (tuerchen.nummer === 1) {
        zeilen.push('Bis Heiligabend geht hier jede Nacht um Mitternacht ein Türchen auf: unter der '
            + 'Woche mit einer Aufgabe, die einen Stern bringt, am Wochenende mit einer Regel für alle Spiele. '
            + 'An Heiligabend wird jeder Stern zu einem Punkt in der Dezember-Season, und hier steht, '
            + 'wer die meisten gesammelt hat.');
    }

    if (tuerchen.art === 'aufgabe') {
        zeilen.push(`Aufgabe des Tages: ${tuerchen.text}`);
        const verlaengert = datum.getHours() >= NACHHOL_STUNDE && tuerchen.nummer <= LETZTES_VERLAENGERBARES;
        zeilen.push(verlaengert
            ? 'Das Türchen ist heute spät dran, deshalb gilt die Aufgabe auch morgen noch. Ein Stern pro Person.'
            : 'Wer das heute schafft, bekommt einen Stern. Ein Stern pro Person.');
    } else {
        zeilen.push(`Regel des Tages: **${tuerchen.titel}**. ${tuerchen.text}`);
        zeilen.push('Die Regel gilt heute bis Mitternacht.');
    }

    if (post.gestern) {
        const {tuerchen: alt, nachgeholt} = post.gestern;
        zeilen.push(nachgeholt
            ? `Nachgeholt: Türchen ${alt.nummer} ist gestern ausgefallen. Seine Aufgabe gilt heute noch: ${alt.text}`
            : `Türchen ${alt.nummer} gilt heute auch noch: ${alt.text}`);
    }

    if (post.gesternGeschafft) {
        const {nummer, namen} = post.gesternGeschafft;
        zeilen.push(namen.length > 0
            ? `Türchen ${nummer} geschafft haben bisher: ${verbinde(namen)}.`
            : `Türchen ${nummer} hat bisher niemand geschafft.`);
    }

    const name = (userId: string) => post.namen.get(userId) ?? 'unbekannt';
    if (tuerchen.nummer === LETZTES_TUERCHEN) {
        zeilen.push('', ...baueEndstand(post.sterne, name));
    } else {
        if (post.sterne.length > 0) {
            const stand = post.sterne.slice(0, MAX_STERNE_ZWISCHENSTAND)
                .map(e => `${name(e.userId)} ${e.sterne}`).join(' · ');
            zeilen.push('', `Sterne bisher: ${stand}`);
        }
        // Am ersten Tag sagt es die Einleitung schon.
        if (tuerchen.nummer > 1) zeilen.push(STERNE_ZWECK);
    }

    return kuerze(zeilen.join('\n'));
}

function kuerze(text: string): string {
    return text.length <= MAX_ZEICHEN ? text : `${text.slice(0, MAX_ZEICHEN - 1)}…`;
}

function baueEndstand(sterne: SterneEintrag[], name: (userId: string) => string): string[] {
    if (sterne.length === 0) {
        return ['In diesem Advent hat niemand einen Stern geholt. Vielleicht im nächsten Jahr.'];
    }

    const vorn = sterne.filter(e => e.sterne === sterne[0].sterne).map(e => name(e.userId));
    const gratulation = vorn.length === 1
        ? `Herzlichen Glückwunsch, ${vorn[0]}!`
        : `Platz eins teilen sich ${verbinde(vorn)}. Herzlichen Glückwunsch!`;

    const zeilen = ['**Endstand der Sterne**'];
    // Platz für die Gratulation und den Rest des Posts freihalten; ganze Zeilen weglassen statt schneiden.
    let laenge = zeilen[0].length + gratulation.length + 400;
    let platz = 0;
    for (let i = 0; i < sterne.length; i++) {
        // Gleichstand teilt sich den Platz (1, 1, 3), sonst wäre die Reihenfolge innerhalb Zufall.
        if (i === 0 || sterne[i].sterne !== sterne[i - 1].sterne) platz = i + 1;
        const zeile = `${platz}. ${name(sterne[i].userId)}: ${zaehle(sterne[i].sterne)}`;
        if (laenge + zeile.length + 1 > MAX_ZEICHEN) break;
        zeilen.push(zeile);
        laenge += zeile.length + 1;
    }

    zeilen.push('', 'Jeder Stern ist jetzt ein Punkt in der Dezember-Season.', gratulation);
    return zeilen;
}
