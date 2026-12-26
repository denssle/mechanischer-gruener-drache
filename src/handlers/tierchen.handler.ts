import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonInteraction,
    ButtonStyle,
    ChatInputCommandInteraction,
    escapeMarkdown,
    Guild,
    MessageFlags,
    ModalBuilder,
    ModalSubmitInteraction,
    TextInputBuilder,
    TextInputStyle,
} from 'discord.js';
import tierchenService, {bekanntePersoenlichkeit, Tierchen, Zustand} from '../services/tierchen.service.js';
import {Gassi} from '../services/gassi.service.js';
import {holeAnzeigenamen} from '../services/anzeigename.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {formatTag, tagesbeginn} from '../services/zeit.service.js';
import {teileInNachrichten} from '../services/nachricht.service.js';
import {FUND_ZEILEN, FUTTER_ZEILEN, SATT_ZEILEN, SPIEL_ZEILEN, STREICHEL_ZEILEN, TAUF_ZEILEN, TIERCHEN_ARTEN, WALD_ZEILEN} from '../data/tierchen.js';
import {jahreszeitVon, TIERCHEN_JAHRESZEITEN} from '../data/tierchenJahreszeiten.js';
import {Reaktionen, TIERCHEN_REAKTIONEN} from '../data/tierchenReaktionen.js';

// Bedient wird das Tierchen über Buttons unter `/tierchen anzeigen`, nicht über eigene Befehle
// (seit 2026-12-18, siehe docs/features/tierchen.md). Wem das Tier gehört, steht in der customId:
// kein Redis-Zwischenspeicher, und die Buttons funktionieren auch an alten Nachrichten noch.

export const MAX_SPITZNAME = 32;

// Wie oft statt einer allgemeinen Zeile die eigene der Tierart kommt. Seltener als die allgemeinen,
// weil es je Art meist nur eine eigene Zeile gibt: bei 0.6 (bis 1.124.0) las man sie bei jedem
// zweiten Klick (Feedback 2026-12-25, mehr Abwechslung).
export const CHANCE_EIGENE_REAKTION = 0.35;
// Wie oft eine Zeile zur Persönlichkeit kommt, sobald man sie kennt. Vorher nie, sonst wäre sie verraten.
export const CHANCE_PERSOENLICHKEIT = 0.3;
// Wie oft eine Zeile zur Jahreszeit kommt, auf Kosten der allgemeinen.
export const CHANCE_JAHRESZEIT = 0.15;

export const BUTTON_PREFIX = 'tierchen:';
// Gehört tierchenPingPong.handler, steht hier wegen des Buttons auf der Karte (sonst Importzyklus).
export const PINGPONG_PREFIX = 'tierchen-pingpong:';
export const RUNDLAUF_PREFIX = 'tierchen-rundlauf:';
export const MODAL_PREFIX = 'tierchen-taufen:';
const FELD_SPITZNAME = 'spitzname';

type Aktion = 'finden' | 'fuettern' | 'streicheln' | 'spielen' | 'taufen';

const ZUSTAND_ZEILEN: Record<Zustand, string> = {
    satt: 'Satt und rundum zufrieden.',
    zufrieden: 'Gut drauf, ein Happen ginge aber schon.',
    hungrig: 'Hat Hunger und schmollt ein bisschen.',
    wald: 'Ist beleidigt in den Wald gezogen. Mit Futter lässt es sich zurücklocken.',
};

export const TIERCHEN_HILFE =
    `**Tierchen-Befehle**\n` +
    `\`/tierchen anzeigen\` – zeigt dein Tierchen, mit \`person\` das von jemand anderem. Alle sehen die Karte, mit \`privat\` nur du. Darunter liegen die Buttons:\n` +
    `- **Füttern** und **Taufen** (Spitzname, jederzeit änderbar) gehen nur beim eigenen Tierchen\n` +
    `- **Streicheln** geht bei allen. Pro Person und Tierchen zählt höchstens ein Streicheln pro Stunde, gefreut wird sich trotzdem jedes Mal\n` +
    `- **Spielen** auf der Karte von jemand anderem: dein Tierchen spielt mit diesem hier. Gezählt wird höchstens einmal pro Stunde und Paar\n` +
    `- **Ping-Pong** auf der Karte von jemand anderem: dein Tierchen fordert dieses hier heraus. Wer zuerst drei Punkte hat, gewinnt, mit eurer Bestenliste hat das nichts zu tun\n` +
    `- **Ping-Pong** auf deiner eigenen Karte: eröffnet einen **Rundlauf** für alle, 3 bis 8 Tierchen rennen um die Platte\n` +
    `Nach dem Füttern bringt es dir manchmal ein **Fundstück** mit. Das neueste hütet es, bis es etwas Besseres findet.\n` +
    `Zum **Gassi gehen** kommt es bei deinem Sport mit: Jeder Tag mit einem Eintrag über \`/sport eintragen\` oder im Sport-Kanal ist eine Runde, egal ob Kilometer oder Minuten.\n` +
    `Jedes Tierchen hat eine eigene Persönlichkeit. Welche, zeigt sich, wenn ihr euch eine Weile kennt.\n` +
    `Wer noch keins hat, bekommt dort den Button **Tierchen finden**: dir läuft ein zufälliges Tier oder Monster zu. Jedes gibt es nur einmal, und du behältst, was du bekommst.\n` +
    `\`/tierchen alle\` – wer welches Tierchen hat, mit \`zeigen\` für alle\n` +
    `\`/tierchen hilfe\` – diese Übersicht\n\n` +
    `Keine Sorge: Sterben kann es nicht. Wer lange nicht da war, füttert es einfach, und alles ist wieder gut.`;

// Namen und Spitznamen sind Freitext, den andere setzen: keine Antwort darf jemanden anpingen.
export const OHNE_PING = {parse: [] as const};
export const nurFuerDich = (content: string) => ({content, flags: MessageFlags.Ephemeral as const});

// Mitten im Satz, passt als "wer" und als "gegen wen".
export function tierName(tierchen: Tierchen, mensch: string): string {
    return tierchen.spitzname ? `**${escapeMarkdown(tierchen.spitzname, {maskedLink: true})}**` : `das Tierchen von **${mensch}**`;
}

function beschreibe(tierchen: Tierchen, besitzer: string): string {
    return tierchen.spitzname
        ? `**${escapeMarkdown(tierchen.spitzname, {maskedLink: true})}** (${tierchen.art.name})`
        : `Das Tierchen von **${besitzer}** (${tierchen.art.name})`;
}

// Die Zeile nach dem Streicheln, als zwei ganze Sätze: Wer streichelt wen, dann reagiert das Tier mit
// "Es …". Vorher stand dort "Anna streichelt. Das Tierchen von Bernd (…) …": der Punkt nach
// "streichelt" las sich falsch, und das Tier zweimal zu nennen wäre holprig (Feedback 2026-12-25).
// "Es" passt zu jeder Art, weil es sich auf "das Tierchen" bezieht, auch bei der Wolke oder drei Asseln.
export function streichelSatz(tierchen: Tierchen, besitzer: string, streichler: string, eigenes: boolean, reaktion: string): string {
    const spitzname = tierchen.spitzname ? `**${escapeMarkdown(tierchen.spitzname, {maskedLink: true})}**` : null;
    const wen = eigenes
        ? `das eigene Tierchen${spitzname ? ` ${spitzname}` : ''}`
        : spitzname ? `${spitzname}, das Tierchen von **${besitzer}**` : `das Tierchen von **${besitzer}**`;
    return `**${streichler}** streichelt ${wen} (${tierchen.art.name}). Es ${reaktion}`;
}

// Zwei Tiere spielen: "Brunhilde, das Tierchen von Anna (…), spielt mit Wölkchen (…). <Szene>"
// Der Gast wird mit seinem Menschen genannt, wem das andere Tier gehört, steht schon auf der Karte.
export function spielSatz(gast: Tierchen, gastMensch: string, gastgeber: Tierchen, besitzer: string, szene: string): string {
    const name = (t: Tierchen) => t.spitzname ? `**${escapeMarkdown(t.spitzname, {maskedLink: true})}**` : null;
    const wer = name(gast)
        ? `${name(gast)}, das Tierchen von **${gastMensch}** (${gast.art.name}),`
        : `Das Tierchen von **${gastMensch}** (${gast.art.name})`;
    return `${wer} spielt mit ${name(gastgeber) ?? `dem Tierchen von **${besitzer}**`} (${gastgeber.art.name}). ${szene}`;
}

// Ein Wurf für alles: erst der Anteil der Art, dann der der Persönlichkeit (vor dem Kennenlernen allgemein),
// dann der der Jahreszeit, der Rest ist allgemein.
function waehleReaktion(tierchen: Tierchen, besitzerId: string, anlass: keyof Reaktionen, allgemein: readonly string[]): string {
    const wurf = Math.random();
    const eigene = TIERCHEN_REAKTIONEN[tierchen.art.id]?.[anlass] ?? [];
    if (wurf < CHANCE_EIGENE_REAKTION) return waehleZufaellig(eigene.length > 0 ? eigene : allgemein);
    if (wurf < CHANCE_EIGENE_REAKTION + CHANCE_PERSOENLICHKEIT) {
        return waehleZufaellig(bekanntePersoenlichkeit(tierchen, besitzerId)?.[anlass] ?? allgemein);
    }
    if (wurf < CHANCE_EIGENE_REAKTION + CHANCE_PERSOENLICHKEIT + CHANCE_JAHRESZEIT) {
        return waehleZufaellig(TIERCHEN_JAHRESZEITEN[jahreszeitVon(new Date())][anlass]);
    }
    return waehleZufaellig(allgemein);
}

export function buttonId(aktion: Aktion, besitzerId: string): string {
    return `${BUTTON_PREFIX}${aktion}:${besitzerId}`;
}

export function pingPongId(aktion: 'herausfordern' | 'annehmen' | 'ablehnen', ...userIds: string[]): string {
    return `${PINGPONG_PREFIX}${[aktion, ...userIds].join(':')}`;
}

export function rundlaufId(aktion: 'eroeffnen' | 'beitreten' | 'verlassen' | 'starten' | 'absagen', lobbyId = ''): string {
    return `${RUNDLAUF_PREFIX}${aktion}:${lobbyId}`;
}

function baueButtons(besitzerId: string): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(buttonId('fuettern', besitzerId)).setLabel('Füttern').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(buttonId('streicheln', besitzerId)).setLabel('Streicheln').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(buttonId('spielen', besitzerId)).setLabel('Spielen').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(pingPongId('herausfordern', besitzerId)).setLabel('Ping-Pong').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(buttonId('taufen', besitzerId)).setLabel('Taufen').setStyle(ButtonStyle.Secondary),
    );
}

// Wer noch kein Tier hat, bekommt das nur für sich, mit dem Button zum Finden.
export const findenAngebot = (userId: string, text: string) => ({
    ...nurFuerDich(text),
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder()
        .setCustomId(buttonId('finden', userId)).setLabel('Tierchen finden').setStyle(ButtonStyle.Primary))],
});

// Alter in Kalendertagen (Ortszeit), nicht in 24-Stunden-Blöcken: wer abends adoptiert, ist am
// nächsten Morgen "seit gestern" dabei. Gerundet wegen der 23- und 25-Stunden-Tage der Zeitumstellung.
export function tageDabei(adoptiertAm: number, jetzt: Date): number {
    const differenz = tagesbeginn(formatTag(jetzt)).getTime() - tagesbeginn(formatTag(new Date(adoptiertAm))).getTime();
    return Math.round(differenz / (24 * 60 * 60 * 1000));
}

// Ganze Jahre, wenn heute Adoptionstag ist, sonst 0. Wer am 29. Februar kam, feiert in
// Nicht-Schaltjahren am 28.
export function adoptionsjahre(adoptiertAm: number, jetzt: Date): number {
    const adoptiert = new Date(adoptiertAm);
    const jahre = jetzt.getFullYear() - adoptiert.getFullYear();
    if (jahre <= 0 || jetzt.getMonth() !== adoptiert.getMonth()) return 0;
    const letzterTagImMonat = new Date(jetzt.getFullYear(), jetzt.getMonth() + 1, 0).getDate();
    return jetzt.getDate() === Math.min(adoptiert.getDate(), letzterTagImMonat) ? jahre : 0;
}

export function alterszeile(adoptiertAm: number | null, jetzt: Date): string | null {
    if (adoptiertAm === null) return null;
    const jahre = adoptionsjahre(adoptiertAm, jetzt);
    if (jahre > 0) return `Heute ist Adoptionstag: seit ${jahre} ${jahre === 1 ? 'Jahr' : 'Jahren'} zuhause!`;
    const tage = tageDabei(adoptiertAm, jetzt);
    if (tage <= 0) return 'Seit heute dabei.';
    return tage === 1 ? 'Seit gestern dabei.' : `Seit ${tage} Tagen dabei.`;
}

// Ohne Sport fehlt die Zeile einfach: kein "war noch nie draußen", das wäre ein Vorwurf.
export function gassiZeile({runden, kilometer, minuten}: Gassi): string {
    const zahl = (wert: number) => wert.toLocaleString('de-DE', {maximumFractionDigits: 2});
    const strecke = [
        ...(kilometer > 0 ? [`${zahl(kilometer)} km`] : []),
        ...(minuten > 0 ? [`${zahl(minuten)} ${minuten === 1 ? 'Minute' : 'Minuten'}`] : []),
    ].join(' und ');
    return `Schon ${runden === 1 ? 'eine Runde' : `${zahl(runden)} Runden`} Gassi gegangen: ${strecke}.`;
}

// Der Lieblingsspielgefährte, bewusst ohne Zahl: daraus soll kein Wettbewerb werden.
export function lieblingsZeile(spitzname: string | null, mensch: string): string {
    return spitzname
        ? `Spielt am liebsten mit **${escapeMarkdown(spitzname, {maskedLink: true})}**, dem Tierchen von **${mensch}**.`
        : `Spielt am liebsten mit dem Tierchen von **${mensch}**.`;
}

// Die Karte eines Tierchens: Zustand oben, darunter optional, was zuletzt passiert ist. Jeder Klick
// baut sie aus dem aktuellen Stand neu, eine veraltete Karte heilt also beim nächsten Klick.
// `namen` kommt aus holeNamen und enthält auch den Menschen des Lieblingsspielgefährten.
export function baueKarte(tierchen: Tierchen, besitzerId: string, namen: Map<string, string>, zuletzt?: string) {
    const besitzer = namen.get(besitzerId)!;
    const persoenlichkeit = bekanntePersoenlichkeit(tierchen, besitzerId);
    const zeilen = [
        beschreibe(tierchen, besitzer),
        ...(tierchen.spitzname ? [`Zuhause bei: ${besitzer}`] : []),
        ...[alterszeile(tierchen.adoptiertAm, new Date())].filter((zeile): zeile is string => zeile !== null),
        ...(persoenlichkeit ? [`Scheint ziemlich ${persoenlichkeit.eigenschaft} zu sein.`] : []),
        ZUSTAND_ZEILEN[tierchen.zustand],
        tierchen.gestreichelt === 0 ? 'Wurde noch nie gestreichelt.' : `Bisher ${tierchen.gestreichelt}-mal gestreichelt.`,
        ...(tierchen.gespielt > 0 ? [`Schon ${tierchen.gespielt}-mal mit anderen gespielt.`] : []),
        ...(tierchen.pingpongSiege > 0 ? [`Hat schon ${tierchen.pingpongSiege === 1 ? 'einmal' : `${tierchen.pingpongSiege}-mal`} an der Platte gewonnen.`] : []),
        ...(tierchen.liebling ? [lieblingsZeile(tierchen.liebling.spitzname, namen.get(tierchen.liebling.besitzerId)!)] : []),
        ...(tierchen.fundstueck ? [`Hütet gerade: ${tierchen.fundstueck.name}.`] : []),
        ...(tierchen.gassi ? [gassiZeile(tierchen.gassi)] : []),
    ];
    return {
        content: zeilen.join('\n') + (zuletzt ? `\n\n${zuletzt}` : ''),
        components: [baueButtons(besitzerId)],
        allowedMentions: OHNE_PING,
    };
}

// Alle Namen für eine Karte in einem Abruf: fehlen sie im Cache, fragt holeAnzeigenamen Discord nur einmal.
async function holeNamen(guild: Guild | null, tierchen: Tierchen, userIds: string[]): Promise<Map<string, string>> {
    const ids = new Set([...userIds, ...(tierchen.liebling ? [tierchen.liebling.besitzerId] : [])]);
    return holeAnzeigenamen(guild, [...ids], 'Tierchen');
}

// Die Vorstellung nach dem Finden. Als Funktion ersetzt, nicht als Text: in einem Text-Ersatz liest
// replace `$&`, `$'` und `$$` als Sonderzeichen, ein Anzeigename wie "Lea$'" verstümmelte die Zeile.
export function fundZeile(vorlage: string, name: string): string {
    return vorlage.replace('{name}', () => name);
}

class TierchenHandler {
    async handleAnzeigen(interaction: ChatInputCommandInteraction) {
        const besitzerId = interaction.options.getUser('person')?.id ?? interaction.user.id;
        const tierchen = await tierchenService.getTierchen(besitzerId);
        if (!tierchen) {
            if (besitzerId !== interaction.user.id) return interaction.reply(nurFuerDich('Diese Person hat noch kein Tierchen.'));
            return interaction.reply(findenAngebot(interaction.user.id, 'Du hast noch kein Tierchen. Magst du schauen, wer dir zuläuft?'));
        }
        // Standardmäßig für alle, damit man sein Tierchen herumzeigen kann. 1.124.0 war die Karte
        // standardmäßig privat, das kam nicht gut an (2026-12-25). Nur für sich selbst mit `privat`.
        // Erst zurückmelden, dann den Namen holen: der kann Discord fragen müssen, und nach 3 Sekunden
        // ist die Interaktion verfallen (Review 2026-12-25).
        await interaction.deferReply({flags: interaction.options.getBoolean('privat') ? MessageFlags.Ephemeral : undefined});
        return interaction.editReply(baueKarte(tierchen, besitzerId, await holeNamen(interaction.guild, tierchen, [besitzerId])));
    }

    // Die Galerie: wer welches Tierchen hat. Anders als die Karte standardmäßig nur für die Person selbst,
    // sonst postet sie eine lange Liste in den Kanal. Namen als Text statt Pings (holeAnzeigenamen),
    // bei vielen Tieren auf mehrere Nachrichten verteilt statt gekürzt.
    async handleAlle(interaction: ChatInputCommandInteraction) {
        const flags = interaction.options.getBoolean('zeigen') ? undefined : MessageFlags.Ephemeral;
        // Die Namen kommen bei vielen Leuten in mehreren Abrufen, das kann dauern.
        await interaction.deferReply({flags});
        const alle = await tierchenService.alleTierchen();
        if (alle.length === 0) {
            return interaction.editReply('Noch hat niemand ein Tierchen. Mit `/tierchen anzeigen` kannst du das ändern.');
        }
        const namen = await holeAnzeigenamen(interaction.guild, alle.map(t => t.userId), 'Tierchen');
        const zeilen = alle
            .map(t => ({name: namen.get(t.userId)!, t}))
            .sort((a, b) => a.name.localeCompare(b.name, 'de'))
            .map(({name, t}) => t.spitzname
                ? `**${name}**: ${escapeMarkdown(t.spitzname, {maskedLink: true})} (${t.art.name})`
                : `**${name}**: ${t.art.name}`);
        const kopf = `**Die Tierchen vom Server** (${alle.length} von ${TIERCHEN_ARTEN.length} haben ein Zuhause)`;
        const [erste, ...rest] = teileInNachrichten([kopf, ...zeilen]);
        await interaction.editReply({content: erste, allowedMentions: OHNE_PING});
        for (const nachricht of rest) {
            await interaction.followUp({content: nachricht, flags, allowedMentions: OHNE_PING});
        }
    }

    async handleHilfe(interaction: ChatInputCommandInteraction) {
        return interaction.reply({content: TIERCHEN_HILFE, flags: MessageFlags.Ephemeral});
    }

    async handleButton(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(BUTTON_PREFIX)) return;
        const [aktion, besitzerId] = interaction.customId.slice(BUTTON_PREFIX.length).split(':') as [Aktion, string];
        switch (aktion) {
            case 'finden':
                return this.finden(interaction);
            case 'fuettern':
                return this.fuettern(interaction, besitzerId);
            case 'streicheln':
                return this.streicheln(interaction, besitzerId);
            case 'spielen':
                return this.spielen(interaction, besitzerId);
            case 'taufen':
                return this.oeffneTaufe(interaction, besitzerId);
        }
    }

    async handleModal(interaction: ModalSubmitInteraction) {
        if (!interaction.customId.startsWith(MODAL_PREFIX)) return;
        const besitzerId = interaction.customId.slice(MODAL_PREFIX.length);
        if (besitzerId !== interaction.user.id) return interaction.reply(nurFuerDich('Taufen darf nur der eigene Mensch.'));

        const spitzname = interaction.fields.getTextInputValue(FELD_SPITZNAME).replace(/\s+/g, ' ').trim();
        if (spitzname.length === 0 || spitzname.length > MAX_SPITZNAME) {
            return interaction.reply(nurFuerDich(`Der Spitzname braucht 1 bis ${MAX_SPITZNAME} Zeichen.`));
        }
        const tierchen = await tierchenService.getTierchen(besitzerId);
        if (!tierchen) return interaction.reply(nurFuerDich('Du hast noch kein Tierchen.'));

        await (interaction.isFromMessage() ? interaction.deferUpdate() : interaction.deferReply());
        await tierchenService.setSpitzname(besitzerId, spitzname);
        const getauft = {...tierchen, spitzname};
        return interaction.editReply(baueKarte(getauft, besitzerId, await holeNamen(interaction.guild, getauft, [besitzerId]),
            `${beschreibe(getauft, '')} ${waehleZufaellig(TAUF_ZEILEN)}`));
    }

    // Die Suche gilt immer für die Person, die klickt: der Button hängt an einer ephemeren Nachricht.
    // Nach dem deferUpdate gehen Hinweise nur an die klickende Person per followUp.
    private async finden(interaction: ButtonInteraction) {
        await interaction.deferUpdate();
        const ergebnis = await tierchenService.suche(interaction.user.id);
        switch (ergebnis.status) {
            case 'suche_laeuft':
                return interaction.followUp(nurFuerDich('Du suchst doch schon. Einen Moment noch.'));
            case 'keins_mehr_frei':
                return interaction.followUp(nurFuerDich('Der Wald ist leer, alle Tierchen haben schon ein Zuhause. Schau später nochmal vorbei.'));
            case 'schon_da':
                return interaction.followUp(nurFuerDich(
                    `Du hast schon ein Tierchen: ${ergebnis.tierchen.art.name}. Getauscht wird nicht, es hat dich längst ins Herz geschlossen.`));
            case 'gefunden': {
                const namen = await holeNamen(interaction.guild, ergebnis.tierchen, [interaction.user.id]);
                const name = namen.get(interaction.user.id)!;
                await interaction.editReply({content: 'Im Gebüsch raschelt es ...', components: []});
                return interaction.followUp(baueKarte(ergebnis.tierchen, interaction.user.id, namen,
                    `${fundZeile(waehleZufaellig(FUND_ZEILEN), name)} Einen Spitznamen gibt es mit **Taufen**.`));
            }
        }
    }

    private async fuettern(interaction: ButtonInteraction, besitzerId: string) {
        if (besitzerId !== interaction.user.id) {
            return interaction.reply(nurFuerDich('Füttern darf nur der eigene Mensch. Streicheln geht aber immer.'));
        }
        await interaction.deferUpdate();
        const gefuettert = await tierchenService.fuettereWennNoetig(besitzerId);
        if (!gefuettert) return interaction.followUp(nurFuerDich('Dieses Tierchen gibt es nicht mehr.'));

        const {tierchen, ergebnis, mitgebracht} = gefuettert;
        const namen = await holeNamen(interaction.guild, tierchen, [besitzerId]);
        const besitzer = namen.get(besitzerId)!;
        const wer = beschreibe(tierchen, besitzer);
        const reaktion = ergebnis === 'satt' ? `${wer} ${waehleZufaellig(SATT_ZEILEN)}`
            : ergebnis === 'zurueckgelockt' ? `${wer} ${waehleZufaellig(WALD_ZEILEN)}`
            : `${wer} ${waehleReaktion(tierchen, besitzerId, 'futter', FUTTER_ZEILEN)}`;
        const zuletzt = mitgebracht ? `${reaktion}\nUnd es hat dir etwas mitgebracht: **${mitgebracht.name}**. ${mitgebracht.geschichte}` : reaktion;
        // Ein sattes Tier wurde nicht gefüttert, das zählt auch nicht als Begegnung.
        const aktuell = {...tierchen, zustand: 'satt' as const, fundstueck: mitgebracht ?? tierchen.fundstueck, begegnungen: tierchen.begegnungen + (ergebnis === 'satt' ? 0 : 1)};
        return interaction.editReply(baueKarte(aktuell, besitzerId, namen, zuletzt));
    }

    private async streicheln(interaction: ButtonInteraction, besitzerId: string) {
        await interaction.deferUpdate();
        const tierchen = await tierchenService.getTierchen(besitzerId);
        if (!tierchen) return interaction.followUp(nurFuerDich('Dieses Tierchen gibt es nicht mehr.'));

        const namen = await holeNamen(interaction.guild, tierchen, [besitzerId, interaction.user.id]);
        const besitzer = namen.get(besitzerId)!;
        const streichler = namen.get(interaction.user.id)!;
        if (tierchen.zustand === 'wald') {
            return interaction.followUp(nurFuerDich(`${beschreibe(tierchen, besitzer)} ist gerade beleidigt im Wald. Da hilft nur Futter vom eigenen Menschen.`));
        }
        const gezaehlt = await tierchenService.streichle(besitzerId, interaction.user.id);
        const neu = gezaehlt ? 1 : 0;
        const aktuell = {...tierchen, gestreichelt: tierchen.gestreichelt + neu, begegnungen: tierchen.begegnungen + neu};
        return interaction.editReply(baueKarte(aktuell, besitzerId, namen,
            streichelSatz(tierchen, besitzer, streichler, besitzerId === interaction.user.id,
                waehleReaktion(tierchen, besitzerId, 'streicheln', STREICHEL_ZEILEN))));
    }

    // Das Tier der klickenden Person spielt mit dem Tier auf der Karte. Ohne Zustimmung und ohne Ping, wie
    // das Streicheln.
    private async spielen(interaction: ButtonInteraction, besitzerId: string) {
        const gastId = interaction.user.id;
        if (besitzerId === gastId) {
            return interaction.reply(nurFuerDich(
                'Zum Spielen braucht es zwei. Such dir mit `/tierchen anzeigen` und `person` ein anderes Tierchen aus und klick dort auf **Spielen**.'));
        }
        await interaction.deferUpdate();
        const [gastgeber, gast] = await Promise.all([tierchenService.getTierchen(besitzerId), tierchenService.getTierchen(gastId)]);
        if (!gastgeber) return interaction.followUp(nurFuerDich('Dieses Tierchen gibt es nicht mehr.'));
        if (!gast) return interaction.followUp(findenAngebot(gastId, 'Zum Mitspielen brauchst du selbst ein Tierchen. Magst du schauen, wer dir zuläuft?'));
        if (gast.zustand === 'wald') {
            return interaction.followUp(nurFuerDich('Dein Tierchen ist gerade beleidigt im Wald. Füttere es einmal, dann spielt es wieder mit.'));
        }

        const namen = await holeNamen(interaction.guild, gastgeber, [besitzerId, gastId]);
        const besitzer = namen.get(besitzerId)!;
        if (gastgeber.zustand === 'wald') {
            return interaction.followUp(nurFuerDich(`${beschreibe(gastgeber, besitzer)} ist gerade beleidigt im Wald und mag nicht spielen.`));
        }
        const neu = await tierchenService.spiele(besitzerId, gastId) ? 1 : 0;
        const aktuell = {...gastgeber, gespielt: gastgeber.gespielt + neu, begegnungen: gastgeber.begegnungen + neu};
        return interaction.editReply(baueKarte(aktuell, besitzerId, namen,
            spielSatz(gast, namen.get(gastId)!, gastgeber, besitzer, waehleZufaellig(SPIEL_ZEILEN))));
    }

    private async oeffneTaufe(interaction: ButtonInteraction, besitzerId: string) {
        if (besitzerId !== interaction.user.id) return interaction.reply(nurFuerDich('Taufen darf nur der eigene Mensch.'));
        const tierchen = await tierchenService.getTierchen(besitzerId);
        if (!tierchen) return interaction.reply(nurFuerDich('Dieses Tierchen gibt es nicht mehr.'));

        const feld = new TextInputBuilder()
            .setCustomId(FELD_SPITZNAME)
            .setLabel('Spitzname')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(MAX_SPITZNAME);
        // Ein leeres value lehnt Discord ab, deshalb nur setzen, wenn es schon einen Namen gibt.
        if (tierchen.spitzname) feld.setValue(tierchen.spitzname);
        return interaction.showModal(new ModalBuilder()
            .setCustomId(`${MODAL_PREFIX}${besitzerId}`)
            .setTitle('Tierchen taufen')
            .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(feld)));
    }
}

export default new TierchenHandler();
