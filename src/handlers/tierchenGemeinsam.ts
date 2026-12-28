import {ButtonInteraction, InteractionEditReplyOptions, MessageEditOptions} from 'discord.js';
import {Tierchen} from '../services/tierchen.service.js';
import {beschreibeFehler, istDiscordAussetzer} from '../services/fehler.service.js';
import {tierName} from './tierchen.handler.js';

// Was sich Duell und Rundlauf der Tierchen teilen.

export const gross = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const mitArt = (tierchen: Tierchen, mensch: string) => `${tierName(tierchen, mensch)} (${tierchen.art.name})`;

// Bearbeitet die angeklickte Nachricht. Bei einem Aussetzer ist offen, ob es ankam, deshalb derselbe Inhalt
// nochmal direkt über die Nachricht (wie schreibeBearbeitung im Ping-Pong der Menschen). Ist schon das
// deferUpdate gescheitert, geht es nur über die Nachricht. Nicht für ephemere Nachrichten.
export async function schreibeInNachricht(interaction: ButtonInteraction, inhalt: InteractionEditReplyOptions & MessageEditOptions, kontext: string): Promise<void> {
    if (interaction.deferred) {
        try {
            await interaction.editReply(inhalt);
            return;
        } catch (error) {
            if (!istDiscordAussetzer(error)) throw error;
            console.warn(`${kontext}: Antwort gescheitert, bearbeite die Nachricht direkt: ${beschreibeFehler(error)}`);
        }
    }
    await interaction.message.edit(inhalt);
}
