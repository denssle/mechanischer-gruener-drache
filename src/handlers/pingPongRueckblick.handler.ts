import {ChatInputCommandInteraction, MessageFlags} from 'discord.js';
import type {Spielart} from '../adventskalender/kalender.js';
import {
    Eigenart, KAUM_GESPIELT, PERSOENLICHKEIT_DURCHSCHNITT, PERSOENLICHKEITEN, QUOTE_HOCH, QUOTE_MITTE, QUOTE_NIEDRIG,
    SPIELART_SPRUCH, SPORT_MEHR, SPORT_NIE, SPORT_WENIGER,
} from '../data/pingpongRueckblickTexte.js';
import {holeAnzeigenamen, UNBEKANNTER_NAME} from '../services/anzeigename.service.js';
import pingPongSpieleService, {PingPongSpiel} from '../services/pingPongSpiele.service.js';
import sportService from '../services/sport.service.js';
import {formatTag} from '../services/zeit.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {meldeBefehlsFehler} from './pingPong.handler.js';

// /pingpong rueckblick: der Jahresrückblick als Parodie. Liest nur das Spielprotokoll
// (pingPongSpiele.service.ts), gerechnet wird bei jedem Aufruf neu.
// Details: docs/features/pingpong.md, Abschnitt "Jahresrückblick".

const MINUTEN_PRO_SPIEL = 1.5;
// Darunter sind Quote, Gegner und Persönlichkeit nur Rauschen: dann gibt es die Kurzfassung.
const MIN_SPIELE = 10;
// So viele gemeinsame Matches braucht es für Angstgegner, Lieblingsopfer und Doppelpartner.
const MIN_BEGEGNUNGEN = 5;
// Ab diesem Vielfachen des Server-Durchschnitts gilt etwas als Eigenart.
const AUFFAELLIG_AB = 1.2;

const SPIELART_NAMEN: Record<Spielart, string> = {
    duell: 'Duell', ansage: 'Ansage-Duell', taktik: 'Taktikduell', rundlauf: 'Rundlauf', doppel: 'Doppel',
};

interface Bilanz {
    id: string;
    siege: number;
    niederlagen: number;
}

export interface Rueckblick {
    spiele: number;
    // Platz nach Anzahl der Spiele; bei Gleichstand teilen sich alle den besseren.
    rang: number;
    spielerzahl: number;
    siege: number;
    niederlagen: number;
    vorFinaleRaus: number;
    gegner: Bilanz[];
    partner: Bilanz[];
    lieblingsart: {art: Spielart, anzahl: number};
    aktivsterTag: {tag: string, anzahl: number};
    ansagen: {gesamt: number, geplatzt: number};
    eigenart: Eigenart | null;
    ersterTag: Date;
}

export interface SportBilanz {
    kanalId: string | null;
    minuten: number;
    kilometer: number;
}

const beteiligte = (spiel: PingPongSpiel) => [...spiel.sieger, ...spiel.verlierer];

// Das Match aus Sicht einer Person, null ohne eigenes Match: im Rundlauf spielen nur die beiden im Finale
// gegeneinander (dieselbe Linie wie bei Serien und Erfolgen).
function matchVon(spiel: PingPongSpiel, userId: string): {gewonnen: boolean, gegner: string[], partner: string[]} | null {
    const verlierer = spiel.art === 'rundlauf' ? spiel.verlierer.slice(0, 1) : spiel.verlierer;
    const gewonnen = spiel.sieger.includes(userId);
    if (!gewonnen && !verlierer.includes(userId)) return null;
    const [eigene, andere] = gewonnen ? [spiel.sieger, verlierer] : [verlierer, spiel.sieger];
    return {gewonnen, gegner: andere, partner: eigene.filter(id => id !== userId)};
}

function eigenartenVon(spiel: PingPongSpiel, userId: string): Eigenart[] {
    const stunde = new Date(spiel.zeit).getHours();
    const arten: Eigenart[] = stunde >= 23 || stunde < 5 ? ['nacht'] : [];
    const aktion = spiel.aktionen?.[userId];
    if (aktion) arten.push(aktion);
    // Herausgefordert zu werden macht noch kein Großmaul: hier zählt nur, wer angesagt hat.
    if (spiel.art === 'ansage' ? spiel.ansager === userId : spiel.art !== 'taktik') arten.push(spiel.art);
    return arten;
}

function zaehle<T>(werte: T[]): Map<T, number> {
    const zaehler = new Map<T, number>();
    for (const wert of werte) zaehler.set(wert, (zaehler.get(wert) ?? 0) + 1);
    return zaehler;
}

function haeufigstes<T>(werte: T[]): [T, number] {
    return [...zaehle(werte)].reduce((bisher, eintrag) => eintrag[1] > bisher[1] ? eintrag : bisher);
}

// Was macht die Person auffällig öfter als der Server im Schnitt? Der Vergleich statt fester Schwellen,
// sonst hätten fast alle dieselbe Persönlichkeit (nämlich die beliebteste Spielart).
function findeEigenart(alle: PingPongSpiel[], eigene: PingPongSpiel[], userId: string): Eigenart | null {
    const teilnahmen = alle.reduce((summe, spiel) => summe + beteiligte(spiel).length, 0);
    const imServer = zaehle(alle.flatMap(spiel => beteiligte(spiel).flatMap(id => eigenartenVon(spiel, id))));

    let beste: {eigenart: Eigenart, faktor: number} | null = null;
    for (const [eigenart, anzahl] of zaehle(eigene.flatMap(spiel => eigenartenVon(spiel, userId)))) {
        // Dreimal Lupfer ist noch kein Charakterzug.
        if (anzahl < MIN_BEGEGNUNGEN) continue;
        const faktor = (anzahl / eigene.length) / (imServer.get(eigenart)! / teilnahmen);
        if (faktor >= AUFFAELLIG_AB && faktor > (beste?.faktor ?? 0)) beste = {eigenart, faktor};
    }
    return beste?.eigenart ?? null;
}

// Reine Funktion, exportiert + getestet. null, wenn die Person in diesen Spielen nicht vorkommt.
export function werteJahrAus(alle: PingPongSpiel[], userId: string): Rueckblick | null {
    const eigene = alle.filter(spiel => beteiligte(spiel).includes(userId));
    if (eigene.length === 0) return null;

    const jePerson = zaehle(alle.flatMap(beteiligte));
    const gegner = new Map<string, Bilanz>();
    const partner = new Map<string, Bilanz>();
    const verbuche = (wo: Map<string, Bilanz>, ids: string[], gewonnen: boolean) => {
        for (const id of ids) {
            const bilanz = wo.get(id) ?? {id, siege: 0, niederlagen: 0};
            if (gewonnen) bilanz.siege++; else bilanz.niederlagen++;
            wo.set(id, bilanz);
        }
    };

    let siege = 0;
    let niederlagen = 0;
    for (const spiel of eigene) {
        const match = matchVon(spiel, userId);
        if (!match) continue;
        if (match.gewonnen) siege++; else niederlagen++;
        verbuche(gegner, match.gegner, match.gewonnen);
        verbuche(partner, match.partner, match.gewonnen);
    }

    const [art, artAnzahl] = haeufigstes(eigene.map(spiel => spiel.art));
    const [tag, tagAnzahl] = haeufigstes(eigene.map(spiel => formatTag(new Date(spiel.zeit))));
    const ansagen = eigene.filter(spiel => spiel.ansager === userId);

    return {
        spiele: eigene.length,
        rang: 1 + [...jePerson.values()].filter(anzahl => anzahl > eigene.length).length,
        spielerzahl: jePerson.size,
        siege,
        niederlagen,
        vorFinaleRaus: eigene.length - siege - niederlagen,
        gegner: [...gegner.values()],
        partner: [...partner.values()],
        lieblingsart: {art, anzahl: artAnzahl},
        aktivsterTag: {tag, anzahl: tagAnzahl},
        ansagen: {gesamt: ansagen.length, geplatzt: ansagen.filter(spiel => !spiel.sieger.includes(userId)).length},
        eigenart: findeEigenart(alle, eigene, userId),
        ersterTag: new Date(Math.min(...alle.map(spiel => spiel.zeit))),
    };
}

const anzahlVon = (anzahl: number, einzahl: string, mehrzahl: string) => `${zahl(anzahl)} ${anzahl === 1 ? einzahl : mehrzahl}`;

const zahl = (wert: number, stellen = 0) => wert.toLocaleString('de-DE', {maximumFractionDigits: stellen});

export function formatDauer(minuten: number): string {
    if (minuten < 90) return `${zahl(minuten, 1)} ${minuten === 1 ? 'Minute' : 'Minuten'}`;
    const stunden = minuten / 60;
    return `${zahl(stunden, stunden < 10 ? 1 : 0)} Stunden`;
}

const tagUndMonat = (datum: Date) => datum.toLocaleDateString('de-DE', {day: 'numeric', month: 'long'});

function formatSport(sport: SportBilanz, pingPongMinuten: number, jahr: number): string {
    // Einträge lassen sich auf 0 korrigieren, deshalb zählt die Summe, nicht die Anzahl.
    if (sport.minuten === 0 && sport.kilometer === 0) return waehleZufaellig(SPORT_NIE);
    const teile = [
        sport.minuten > 0 ? `**${formatDauer(sport.minuten)}**` : null,
        sport.kilometer > 0 ? `**${zahl(sport.kilometer, 1)} km**` : null,
    ].filter(teil => teil !== null);
    const protokoll = `Im Sport-Protokoll stehen für ${jahr} ${teile.join(' und ')}.`;
    // Ohne eingetragene Minuten lässt sich die Zeit nicht vergleichen, dann bleibt es bei der Zahl.
    if (sport.minuten === 0) return protokoll;
    return `${protokoll} ${waehleZufaellig(sport.minuten > pingPongMinuten ? SPORT_MEHR : SPORT_WENIGER)}`;
}

const begegnungen = (bilanz: Bilanz) => bilanz.siege + bilanz.niederlagen;

function hoechste(bilanzen: Bilanz[], wert: (bilanz: Bilanz) => number): Bilanz | null {
    return bilanzen.reduce<Bilanz | null>((beste, b) => beste === null || wert(b) > wert(beste) ? b : beste, null);
}

// Die Personen, die im Text vorkommen. Getrennt vom Text, damit nur deren Namen geholt werden.
export function findeRollen(r: Rueckblick) {
    const oft = r.gegner.filter(b => begegnungen(b) >= MIN_BEGEGNUNGEN);
    return {
        stammgegner: hoechste(oft, begegnungen),
        angstgegner: hoechste(oft.filter(b => b.niederlagen > b.siege), b => b.niederlagen - b.siege),
        lieblingsopfer: hoechste(oft.filter(b => b.siege > b.niederlagen), b => b.siege - b.niederlagen),
        partner: hoechste(r.partner.filter(b => begegnungen(b) >= MIN_BEGEGNUNGEN), b => b.siege / begegnungen(b)),
    };
}

// Reine Textfunktion, exportiert + getestet. Die Namen sind schon Markdown-entschärft (holeAnzeigenamen).
export function formatRueckblick(r: Rueckblick, jahr: number, userId: string, namen: Map<string, string>,
                                 sport: SportBilanz): string {
    const name = (id: string) => namen.get(id) ?? UNBEKANNTER_NAME;
    const minuten = r.spiele * MINUTEN_PRO_SPIEL;
    const sportkanal = sport.kanalId ? `in <#${sport.kanalId}>` : 'im Sport-Kanal';

    const absaetze = [
        `**Ping-Pong Eingewickelt ${jahr}: ${name(userId)}**`,
        `Du hast **${formatDauer(minuten)}** mit Ping-Pong verbracht. Das wäre ${sportkanal} besser aufgehoben gewesen. `
            + formatSport(sport, minuten, jahr),
    ];

    if (r.spiele < MIN_SPIELE) {
        absaetze.push(`Das waren **${r.spiele}** ${r.spiele === 1 ? 'Spiel' : 'Spiele'}. ${waehleZufaellig(KAUM_GESPIELT)}`);
    } else {
        const prozent = Math.ceil(r.rang / r.spielerzahl * 100);
        absaetze.push(`**${zahl(r.spiele)} Spiele:** Damit gehörst du zu den aktivsten **${prozent} %** `
            + `von ${r.spielerzahl} Leuten an der Platte.`
            + (r.rang === 1 ? ' Platz eins. Niemand hat mehr Zeit verschwendet als du.' : ''));

        const matches = r.siege + r.niederlagen;
        if (matches > 0) {
            const quote = r.siege / matches * 100;
            const spruch = quote >= 53 ? QUOTE_HOCH : quote <= 47 ? QUOTE_NIEDRIG : QUOTE_MITTE;
            absaetze.push(`**${anzahlVon(r.siege, 'Sieg', 'Siege')}, ${anzahlVon(r.niederlagen, 'Niederlage', 'Niederlagen')}** (${zahl(quote)} % gewonnen). `
                + waehleZufaellig(spruch)
                + (r.vorFinaleRaus > 0 ? ` Dazu bist du ${zahl(r.vorFinaleRaus)}-mal im Rundlauf rausgeflogen, bevor es ernst wurde.` : ''));
        }

        const {stammgegner, angstgegner, lieblingsopfer, partner} = findeRollen(r);
        const leute = [
            stammgegner && `Am häufigsten gegenüber: **${name(stammgegner.id)}**, ${begegnungen(stammgegner)}-mal. Ihr könntet auch einfach reden.`,
            angstgegner && `Angstgegner: **${name(angstgegner.id)}** (${angstgegner.siege}:${angstgegner.niederlagen}). Das Wort „Revanche“ nutzt sich langsam ab.`,
            lieblingsopfer && `Lieblingsopfer: **${name(lieblingsopfer.id)}** (${lieblingsopfer.siege}:${lieblingsopfer.niederlagen}). Eine Entschuldigung wäre angebracht.`,
            partner && `Bestes Doppel: mit **${name(partner.id)}**, ${partner.siege} von ${begegnungen(partner)} gewonnen. Wer wen getragen hat, klärt ihr unter euch.`,
        ].filter(zeile => zeile !== null);
        if (leute.length > 0) absaetze.push(leute.join('\n'));

        const {art, anzahl} = r.lieblingsart;
        const [tagJahr, tagMonat, tagTag] = r.aktivsterTag.tag.split('-').map(Number);
        absaetze.push(`Lieblingsspielart: **${SPIELART_NAMEN[art]}** (${zahl(anzahl)}-mal). ${SPIELART_SPRUCH[art]}\n`
            + `Schlimmster Tag: **${tagUndMonat(new Date(tagJahr, tagMonat - 1, tagTag))}** mit ${anzahlVon(r.aktivsterTag.anzahl, 'Spiel', 'Spielen')}. `
            + 'An dem Tag hättest du auch aufräumen können.'
            + (r.ansagen.gesamt >= MIN_BEGEGNUNGEN
                ? `\nGroße Worte: **${r.ansagen.gesamt}** Siege angesagt, **${r.ansagen.geplatzt}** davon geplatzt.`
                : ''));

        const typ = r.eigenart && r.eigenart !== 'taktik' ? PERSOENLICHKEITEN[r.eigenart] : PERSOENLICHKEIT_DURCHSCHNITT;
        absaetze.push(`Deine Ping-Pong-Persönlichkeit: **${typ.name}**. ${typ.text}`);
    }

    // Wer nicht seit Januar mitgezählt wird, soll das wissen (2026 beginnt das Protokoll erst im Juli).
    const seit = r.ersterTag.getMonth() > 0 ? `Mitgezählt seit dem ${tagUndMonat(r.ersterTag)}. ` : '';
    absaetze.push(`_${seit}${zahl(MINUTEN_PRO_SPIEL, 1)} Minuten pro Spiel, gestoppt vom Netztroll._`);
    return absaetze.join('\n\n');
}

// Ab diesem Tag gibt es den neuen Rückblick, bis dahin den vom Vorjahr (User-Entscheidung). Monat wie bei
// Date nullbasiert.
export const STICHTAG = {monat: 11, tag: 12};

export function rueckblickJahr(jetzt: Date): number {
    const stichtag = new Date(jetzt.getFullYear(), STICHTAG.monat, STICHTAG.tag);
    return jetzt >= stichtag ? jetzt.getFullYear() : jetzt.getFullYear() - 1;
}

class PingPongRueckblickHandler {
    // Öffentlich (User-Wunsch: ein Roast braucht Publikum), aber nur für sich selbst: niemand wird
    // ungefragt von anderen vorgeführt. Deshalb keine Option `person` wie bei den Erfolgen.
    async handleRueckblick(interaction: ChatInputCommandInteraction) {
        try {
            const userId = interaction.user.id;
            const jahr = rueckblickJahr(new Date());
            const rueckblick = werteJahrAus(await pingPongSpieleService.getSpiele(jahr), userId);
            if (!rueckblick) {
                return await interaction.reply({
                    content: `Für ${jahr} steht kein einziges Ping-Pong-Spiel von dir im Protokoll. `
                        + 'Entweder hast du ein Leben, oder du kennst `/pingpong herausfordern` noch nicht.',
                    flags: MessageFlags.Ephemeral,
                });
            }

            const rollen = Object.values(findeRollen(rueckblick)).filter(bilanz => bilanz !== null);
            const [namen, sport] = await Promise.all([
                holeAnzeigenamen(interaction.guild, [userId, ...rollen.map(bilanz => bilanz.id)], 'Ping-Pong-Rückblick'),
                this.holeSport(userId, jahr),
            ]);

            return await interaction.reply({
                content: formatRueckblick(rueckblick, jahr, userId, namen, sport),
                allowedMentions: {parse: []},
            });
        } catch (error) {
            await meldeBefehlsFehler(interaction, 'Fehler beim Erstellen des Ping-Pong-Rückblicks:', error,
                'Der Rückblick konnte nicht erstellt werden. Vielleicht ist es besser so.');
        }
    }

    async holeSport(userId: string, jahr: number): Promise<SportBilanz> {
        const [kanalId, alle] = await Promise.all([sportService.getAnnouncementChannel(), sportService.getUserEntries(userId)]);
        const eintraege = alle.filter(eintrag => new Date(eintrag.createdAt).getFullYear() === jahr);
        return {
            kanalId,
            minuten: eintraege.reduce((summe, eintrag) => summe + (eintrag.minutes ?? 0), 0),
            kilometer: eintraege.reduce((summe, eintrag) => summe + eintrag.kilometers, 0),
        };
    }
}

export default new PingPongRueckblickHandler();
