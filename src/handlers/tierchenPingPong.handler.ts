import {ActionRowBuilder, ButtonBuilder, ButtonInteraction, ButtonStyle, InteractionEditReplyOptions, MessageEditOptions} from 'discord.js';
import tierchenService, {Tierchen} from '../services/tierchen.service.js';
import tierchenPingPongService, {spieleMatch} from '../services/tierchenPingPong.service.js';
import {holeAnzeigenamen} from '../services/anzeigename.service.js';
import {beschreibeFehler, istDiscordAussetzer, warneUndWeiter} from '../services/fehler.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {PINGPONG_ABLEHNUNGEN, PINGPONG_ENDE_ZEILEN} from '../data/tierchenPingPong.js';
import {findenAngebot, nurFuerDich, OHNE_PING, PINGPONG_PREFIX, pingPongId, rundlaufId, tierName} from './tierchen.handler.js';

// Zwei Tierchen an der Platte (seit 1.132.0, siehe docs/features/tierchen.md). Hat mit dem Ping-Pong der
// Menschen bewusst nichts zu tun: keine Punkte, keine Serien, keine Erfolge, keine Teams.

export const gross = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const mitArt = (tierchen: Tierchen, mensch: string) => `${tierName(tierchen, mensch)} (${tierchen.art.name})`;

function baueAntwortButtons(vonId: string, anId: string): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(pingPongId('annehmen', vonId, anId)).setLabel('Annehmen').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(pingPongId('ablehnen', vonId, anId)).setLabel('Ablehnen').setStyle(ButtonStyle.Secondary),
    );
}

export function matchBericht(tiere: [Tierchen, Tierchen], menschen: [string, string], {verlauf, sieger}: ReturnType<typeof spieleMatch>, ende: string): string {
    const [a, b] = verlauf[verlauf.length - 1].stand;
    return [
        `**Tierchen-Ping-Pong:** ${mitArt(tiere[0], menschen[0])} gegen ${mitArt(tiere[1], menschen[1])}`,
        '',
        ...verlauf.map(({stand, punktFuer, schlag}) =>
            `${stand.join(':')} für ${tierName(tiere[punktFuer], menschen[punktFuer])}: *${schlag.name}*. ${schlag.text}`),
        '',
        `${gross(tierName(tiere[sieger], menschen[sieger]))} gewinnt ${Math.max(a, b)}:${Math.min(a, b)}. ${ende}`,
    ].join('\n');
}

// Bearbeitet die angeklickte Nachricht (nach deferUpdate). Bei einem Aussetzer ist offen, ob es ankam,
// deshalb derselbe Inhalt nochmal direkt über die Nachricht (wie schreibeBearbeitung im Ping-Pong der
// Menschen). Auch für den Rundlauf der Tierchen. Geht nicht bei ephemeren Nachrichten.
export async function schreibeInNachricht(interaction: ButtonInteraction, inhalt: InteractionEditReplyOptions & MessageEditOptions): Promise<void> {
    try {
        await interaction.editReply(inhalt);
    } catch (error) {
        if (!istDiscordAussetzer(error)) throw error;
        console.warn(`Tierchen-Ping-Pong: Antwort gescheitert, bearbeite die Nachricht direkt: ${beschreibeFehler(error)}`);
        await interaction.message.edit(inhalt);
    }
}

// Schreibt die Antwort über die Herausforderung, danach sind die Buttons weg. Scheitert das, wird die
// Nachricht wieder freigegeben: der nächste Klick darf es neu versuchen, statt "schon entschieden" zu lesen.
async function beantworte(interaction: ButtonInteraction, content: string): Promise<void> {
    try {
        await schreibeInNachricht(interaction, {content, components: [], allowedMentions: OHNE_PING});
    } catch (error) {
        await tierchenPingPongService.gibFrei(interaction.message.id).catch(warneUndWeiter('Tierchen-Ping-Pong: Nachricht nicht freigegeben'));
        throw error;
    }
}

class TierchenPingPongHandler {
    async handleButton(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(PINGPONG_PREFIX)) return;
        const [aktion, vonId, anId] = interaction.customId.slice(PINGPONG_PREFIX.length).split(':');
        switch (aktion) {
            // Auf der Karte steht nur, wessen Tier es ist. Herausgefordert wird im Namen der klickenden Person.
            case 'herausfordern':
                return this.herausfordern(interaction, vonId);
            case 'annehmen':
                return this.annehmen(interaction, vonId, anId);
            case 'ablehnen':
                return this.ablehnen(interaction, vonId, anId);
        }
    }

    private async herausfordern(interaction: ButtonInteraction, gegnerId: string) {
        const vonId = interaction.user.id;
        if (gegnerId === vonId) {
            return interaction.reply({
                ...nurFuerDich('Gegen sich selbst spielt es sich schlecht. Für ein Duell such dir mit `/tierchen anzeigen` und `person` ein anderes Tierchen aus und klick dort auf **Ping-Pong**. '
                    + 'Oder du eröffnest einen Rundlauf für alle hier im Kanal.'),
                components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
                    new ButtonBuilder().setCustomId(rundlaufId('eroeffnen')).setLabel('Rundlauf eröffnen').setStyle(ButtonStyle.Primary))],
            });
        }
        await interaction.deferUpdate();
        const [meins, gegner] = await Promise.all([tierchenService.getTierchen(vonId), tierchenService.getTierchen(gegnerId)]);
        if (!gegner) return interaction.followUp(nurFuerDich('Dieses Tierchen gibt es nicht mehr.'));
        if (!meins) return interaction.followUp(findenAngebot(vonId, 'Für die Platte brauchst du selbst ein Tierchen. Magst du schauen, wer dir zuläuft?'));
        if (meins.zustand === 'wald') {
            return interaction.followUp(nurFuerDich('Dein Tierchen ist gerade beleidigt im Wald. Füttere es einmal, dann kommt es wieder an die Platte.'));
        }
        if (gegner.zustand === 'wald') {
            return interaction.followUp(nurFuerDich('Dieses Tierchen ist gerade beleidigt im Wald und mag nicht spielen.'));
        }
        // Vor den Markern: scheitert es hier, ist noch nichts gesperrt.
        const namen = await holeAnzeigenamen(interaction.guild, [vonId, gegnerId], 'Tierchen-Ping-Pong');
        const pruefung = await tierchenPingPongService.pruefeHerausforderung(vonId, gegnerId);
        if (pruefung === 'pause') {
            return interaction.followUp(nurFuerDich('Immer ein Tierchen nach dem anderen. In einer halben Minute kannst du das nächste herausfordern.'));
        }
        if (pruefung === 'gerade_erst') {
            return interaction.followUp(nurFuerDich('Du hast dieses Tierchen gerade erst herausgefordert. Warte ein paar Minuten, dann geht es wieder.'));
        }

        // Der einzige gewollte Ping bei den Tierchen: ohne ihn bekäme niemand mit, dass jemand wartet.
        try {
            return await interaction.followUp({
                content: `<@${gegnerId}>, ${mitArt(meins, namen.get(vonId)!)} fordert ${mitArt(gegner, namen.get(gegnerId)!)} zum Ping-Pong heraus!`,
                components: [baueAntwortButtons(vonId, gegnerId)],
                allowedMentions: {users: [gegnerId]},
            });
        } catch (error) {
            await tierchenPingPongService.nimmHerausforderungZurueck(vonId, gegnerId).catch(warneUndWeiter('Tierchen-Ping-Pong: Pause nicht aufgehoben'));
            throw error;
        }
    }

    private async annehmen(interaction: ButtonInteraction, vonId: string, anId: string) {
        if (interaction.user.id !== anId) return interaction.reply(nurFuerDich('Annehmen darf nur, wer herausgefordert wurde.'));
        await interaction.deferUpdate();
        const [a, b] = await Promise.all([tierchenService.getTierchen(vonId), tierchenService.getTierchen(anId)]);
        if (!a || !b) return interaction.followUp(nurFuerDich('Eins der beiden Tierchen gibt es nicht mehr.'));
        // Zwischen Herausforderung und Annahme können Wochen liegen. Die Buttons bleiben, nach dem Füttern geht es.
        if (b.zustand === 'wald') return interaction.followUp(nurFuerDich('Dein Tierchen ist gerade beleidigt im Wald. Füttere es einmal, dann könnt ihr loslegen.'));
        if (a.zustand === 'wald') return interaction.followUp(nurFuerDich('Das andere Tierchen ist inzwischen beleidigt im Wald und mag nicht spielen.'));

        const namen = await holeAnzeigenamen(interaction.guild, [vonId, anId], 'Tierchen-Ping-Pong');
        if (!await tierchenPingPongService.beanspruche(interaction.message.id)) {
            return interaction.followUp(nurFuerDich('Das ist schon entschieden.'));
        }
        const match = spieleMatch();
        // Erst zeigen, dann buchen: scheitert das Zeigen, bleiben die Buttons, und nichts wurde doppelt gezählt.
        await beantworte(interaction, matchBericht([a, b], [namen.get(vonId)!, namen.get(anId)!], match, waehleZufaellig(PINGPONG_ENDE_ZEILEN)));
        await tierchenService.spielePingPong({herausfordererId: vonId, gegnerId: anId, siegerId: match.sieger === 0 ? vonId : anId})
            .catch(warneUndWeiter('Tierchen-Ping-Pong nicht gezählt'));
        await tierchenPingPongService.gibRevancheFrei(vonId, anId).catch(warneUndWeiter('Revanche nicht freigegeben'));
    }

    // Ablehnen kann die herausgeforderte Person, zurückziehen die herausfordernde.
    private async ablehnen(interaction: ButtonInteraction, vonId: string, anId: string) {
        const userId = interaction.user.id;
        if (userId !== anId && userId !== vonId) return interaction.reply(nurFuerDich('Das machen die beiden unter sich aus.'));
        await interaction.deferUpdate();
        const namen = await holeAnzeigenamen(interaction.guild, [userId], 'Tierchen-Ping-Pong');
        if (!await tierchenPingPongService.beanspruche(interaction.message.id)) {
            return interaction.followUp(nurFuerDich('Das ist schon entschieden.'));
        }
        const content = userId === anId
            ? `Das Tierchen von **${namen.get(userId)!}** bleibt der Platte fern. ${waehleZufaellig(PINGPONG_ABLEHNUNGEN)}`
            : `**${namen.get(userId)!}** hat die Herausforderung zurückgezogen.`;
        return beantworte(interaction, content);
    }
}

export default new TierchenPingPongHandler();
