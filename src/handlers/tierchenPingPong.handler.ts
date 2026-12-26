import {ActionRowBuilder, ButtonBuilder, ButtonInteraction, ButtonStyle} from 'discord.js';
import tierchenService, {Tierchen} from '../services/tierchen.service.js';
import tierchenPingPongService, {spieleMatch} from '../services/tierchenPingPong.service.js';
import {holeAnzeigenamen} from '../services/anzeigename.service.js';
import {warneUndWeiter} from '../services/fehler.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {PINGPONG_ABLEHNUNGEN, PINGPONG_ENDE_ZEILEN} from '../data/tierchenPingPong.js';
import {findenAngebot, nurFuerDich, OHNE_PING, PINGPONG_PREFIX, pingPongId, tierName} from './tierchen.handler.js';

// Zwei Tierchen an der Platte (seit 1.132.0, siehe docs/features/tierchen.md). Hat mit dem Ping-Pong der
// Menschen bewusst nichts zu tun: keine Punkte, keine Serien, keine Erfolge, keine Teams.

const gross = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const mitArt = (tierchen: Tierchen, mensch: string) => `${tierName(tierchen, mensch)} (${tierchen.art.name})`;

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
            return interaction.reply(nurFuerDich(
                'Gegen sich selbst spielt es sich schlecht. Such dir mit `/tierchen anzeigen` und `person` ein anderes Tierchen aus und klick dort auf **Ping-Pong**.'));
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
        if (!await tierchenPingPongService.darfHerausfordern(vonId, gegnerId)) {
            return interaction.followUp(nurFuerDich('Du hast dieses Tierchen gerade erst herausgefordert. Warte ein paar Minuten, dann geht es wieder.'));
        }

        const namen = await holeAnzeigenamen(interaction.guild, [vonId, gegnerId], 'Tierchen-Ping-Pong');
        // Der einzige gewollte Ping bei den Tierchen: ohne ihn bekäme niemand mit, dass jemand wartet.
        return interaction.followUp({
            content: `<@${gegnerId}>, ${mitArt(meins, namen.get(vonId)!)} fordert ${mitArt(gegner, namen.get(gegnerId)!)} zum Ping-Pong heraus!`,
            components: [baueAntwortButtons(vonId, gegnerId)],
            allowedMentions: {users: [gegnerId]},
        });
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
        await interaction.editReply({
            content: matchBericht([a, b], [namen.get(vonId)!, namen.get(anId)!], match, waehleZufaellig(PINGPONG_ENDE_ZEILEN)),
            components: [],
            allowedMentions: OHNE_PING,
        });
        const [siegerId, verliererId] = match.sieger === 0 ? [vonId, anId] : [anId, vonId];
        await tierchenService.spielePingPong(siegerId, verliererId).catch(warneUndWeiter('Tierchen-Ping-Pong nicht gezählt'));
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
        return interaction.editReply({content, components: [], allowedMentions: OHNE_PING});
    }
}

export default new TierchenPingPongHandler();
