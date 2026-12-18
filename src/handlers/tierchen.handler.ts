import {ChatInputCommandInteraction, escapeMarkdown, MessageFlags} from 'discord.js';
import tierchenService, {Tierchen, Zustand} from '../services/tierchen.service.js';
import {holeAnzeigenamen} from '../services/anzeigename.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {FUTTER_ZEILEN, SATT_ZEILEN, STREICHEL_ZEILEN} from '../data/tierchen.js';
import {Reaktionen, TIERCHEN_REAKTIONEN} from '../data/tierchenReaktionen.js';

export const MAX_SPITZNAME = 32;

// Wie oft statt einer allgemeinen Zeile die eigene der Tierart kommt. Nicht immer, sonst liest man
// bei nur einer eigenen Zeile jedes Mal dasselbe.
export const CHANCE_EIGENE_REAKTION = 0.6;

const ZUSTAND_ZEILEN: Record<Zustand, string> = {
    satt: 'Satt und rundum zufrieden.',
    zufrieden: 'Gut drauf, ein Happen ginge aber schon.',
    hungrig: 'Hat Hunger und schmollt ein bisschen.',
    wald: 'Ist beleidigt in den Wald gezogen. Mit Futter lässt es sich zurücklocken.',
};

const KEIN_EIGENES = 'Du hast noch kein Tierchen. Mit `/tierchen finden` schaust du, wer dir zuläuft.';

const TIERCHEN_HILFE =
    `**Tierchen-Befehle**\n` +
    `\`/tierchen finden\` – dir läuft ein zufälliges Tier oder Monster zu. Jedes gibt es nur einmal, und du behältst, was du bekommst.\n` +
    `\`/tierchen taufen\` – gib ihm einen Spitznamen (jederzeit änderbar)\n` +
    `\`/tierchen fuettern\` – füttere dein Tierchen\n` +
    `\`/tierchen streicheln\` – streichle deins oder mit \`person\` das von jemand anderem\n` +
    `\`/tierchen anzeigen\` – wie es deinem Tierchen geht, mit \`person\` dem von jemand anderem\n` +
    `\`/tierchen hilfe\` – diese Übersicht\n\n` +
    `Keine Sorge: Sterben kann es nicht. Wer lange nicht da war, füttert es einfach, und alles ist wieder gut.`;

// Namen und Spitznamen sind Freitext, den andere setzen: keine Antwort darf jemanden anpingen.
const oeffentlich = (content: string) => ({content, allowedMentions: {parse: [] as const}});
const nurFuerDich = (content: string) => ({content, flags: MessageFlags.Ephemeral as const});

function beschreibe(tierchen: Tierchen, besitzer: string): string {
    return tierchen.spitzname
        ? `**${escapeMarkdown(tierchen.spitzname, {maskedLink: true})}** (${tierchen.art.name})`
        : `Das Tierchen von **${besitzer}** (${tierchen.art.name})`;
}

function waehleReaktion(tierchen: Tierchen, anlass: keyof Reaktionen, allgemein: readonly string[]): string {
    const eigene = TIERCHEN_REAKTIONEN[tierchen.art.id]?.[anlass] ?? [];
    return waehleZufaellig(eigene.length > 0 && Math.random() < CHANCE_EIGENE_REAKTION ? eigene : allgemein);
}

class TierchenHandler {
    async handleFinden(interaction: ChatInputCommandInteraction) {
        const ergebnis = await tierchenService.suche(interaction.user.id);
        switch (ergebnis.status) {
            case 'suche_laeuft':
                return interaction.reply(nurFuerDich('Du suchst doch schon. Einen Moment noch.'));
            case 'keins_mehr_frei':
                return interaction.reply(nurFuerDich('Der Wald ist leer, alle Tierchen haben schon ein Zuhause. Schau später nochmal vorbei.'));
            case 'schon_da':
                return interaction.reply(nurFuerDich(
                    `Du hast schon ein Tierchen: ${ergebnis.tierchen.art.name}. Getauscht wird nicht, es hat dich längst ins Herz geschlossen.`));
            case 'gefunden': {
                const name = await this.besitzerName(interaction, interaction.user.id);
                return interaction.reply(oeffentlich(
                    `Im Gebüsch raschelt es, und **${name}** hat ein neues Tierchen: **${ergebnis.tierchen.art.name}**.\n` +
                    `Einen Spitznamen gibt es mit \`/tierchen taufen\`.`));
            }
        }
    }

    async handleTaufen(interaction: ChatInputCommandInteraction) {
        const spitzname = interaction.options.getString('spitzname', true).replace(/\s+/g, ' ').trim();
        if (spitzname.length === 0 || spitzname.length > MAX_SPITZNAME) {
            return interaction.reply(nurFuerDich(`Der Spitzname braucht 1 bis ${MAX_SPITZNAME} Zeichen.`));
        }
        const tierchen = await tierchenService.getTierchen(interaction.user.id);
        if (!tierchen) return interaction.reply(nurFuerDich(KEIN_EIGENES));

        await tierchenService.setSpitzname(interaction.user.id, spitzname);
        return interaction.reply(oeffentlich(`${beschreibe({...tierchen, spitzname}, '')} hört ab jetzt auf diesen Namen. Meistens.`));
    }

    async handleFuettern(interaction: ChatInputCommandInteraction) {
        const userId = interaction.user.id;
        const tierchen = await tierchenService.getTierchen(userId);
        if (!tierchen) return interaction.reply(nurFuerDich(KEIN_EIGENES));

        const wer = beschreibe(tierchen, await this.besitzerName(interaction, userId));
        if (tierchen.zustand === 'satt') {
            return interaction.reply(oeffentlich(`${wer} ${waehleZufaellig(SATT_ZEILEN)}`));
        }
        await tierchenService.fuettere(userId);
        return interaction.reply(oeffentlich(tierchen.zustand === 'wald'
            ? `${wer} kommt aus dem Wald zurück, frisst alles auf und tut so, als wäre nie etwas gewesen.`
            : `${wer} ${waehleReaktion(tierchen, 'futter', FUTTER_ZEILEN)}`));
    }

    async handleStreicheln(interaction: ChatInputCommandInteraction) {
        const gefunden = await this.holeGewaehltes(interaction);
        if (!gefunden) return;
        const {tierchen, besitzerId, wer} = gefunden;
        if (tierchen.zustand === 'wald') {
            return interaction.reply(oeffentlich(`${wer} ist gerade beleidigt im Wald. Da hilft nur Futter vom eigenen Menschen.`));
        }
        await tierchenService.streichle(besitzerId);
        return interaction.reply(oeffentlich(`${wer} ${waehleReaktion(tierchen, 'streicheln', STREICHEL_ZEILEN)}`));
    }

    async handleAnzeigen(interaction: ChatInputCommandInteraction) {
        const gefunden = await this.holeGewaehltes(interaction);
        if (!gefunden) return;
        const {tierchen, besitzer, wer} = gefunden;
        return interaction.reply(oeffentlich([
            wer,
            ...(tierchen.spitzname ? [`Zuhause bei: ${besitzer}`] : []),
            ZUSTAND_ZEILEN[tierchen.zustand],
            tierchen.gestreichelt === 0 ? 'Wurde noch nie gestreichelt.' : `Bisher ${tierchen.gestreichelt}-mal gestreichelt.`,
        ].join('\n')));
    }

    async handleHilfe(interaction: ChatInputCommandInteraction) {
        return interaction.reply(TIERCHEN_HILFE);
    }

    // Das Tier der Option `person`, sonst das eigene. Gibt es keins, ist danach schon geantwortet (null).
    private async holeGewaehltes(interaction: ChatInputCommandInteraction) {
        const besitzerId = interaction.options.getUser('person')?.id ?? interaction.user.id;
        const tierchen = await tierchenService.getTierchen(besitzerId);
        if (!tierchen) {
            await interaction.reply(nurFuerDich(besitzerId === interaction.user.id ? KEIN_EIGENES : 'Diese Person hat noch kein Tierchen.'));
            return null;
        }
        const besitzer = await this.besitzerName(interaction, besitzerId);
        return {tierchen, besitzerId, besitzer, wer: beschreibe(tierchen, besitzer)};
    }

    private async besitzerName(interaction: ChatInputCommandInteraction, userId: string): Promise<string> {
        return (await holeAnzeigenamen(interaction.guild, [userId], 'Tierchen')).get(userId)!;
    }
}

export default new TierchenHandler();
