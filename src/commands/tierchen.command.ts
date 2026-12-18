import {ChatInputCommandInteraction, SlashCommandBuilder} from 'discord.js';
import tierchenHandler, {MAX_SPITZNAME} from '../handlers/tierchen.handler.js';

export default {
    data: new SlashCommandBuilder()
        .setName('tierchen')
        .setDescription('Dein eigenes Tierchen zum Füttern und Streicheln')
        .addSubcommand(sub => sub
            .setName('finden')
            .setDescription('Lass dir ein zufälliges Tier oder Monster zulaufen'))
        .addSubcommand(sub => sub
            .setName('taufen')
            .setDescription('Gib deinem Tierchen einen Spitznamen')
            .addStringOption(option => option
                .setName('spitzname')
                .setDescription('Wie soll es heißen?')
                .setMaxLength(MAX_SPITZNAME)
                .setRequired(true)))
        .addSubcommand(sub => sub
            .setName('fuettern')
            .setDescription('Füttere dein Tierchen'))
        .addSubcommand(sub => sub
            .setName('streicheln')
            .setDescription('Streichle dein Tierchen oder das von jemand anderem')
            .addUserOption(option => option
                .setName('person')
                .setDescription('Wessen Tierchen? Ohne Angabe dein eigenes')
                .setRequired(false)))
        .addSubcommand(sub => sub
            .setName('anzeigen')
            .setDescription('Zeigt, wie es einem Tierchen geht')
            .addUserOption(option => option
                .setName('person')
                .setDescription('Wessen Tierchen? Ohne Angabe dein eigenes')
                .setRequired(false)))
        .addSubcommand(sub => sub
            .setName('hilfe')
            .setDescription('Zeigt alle Tierchen-Befehle')),

    async execute(interaction: ChatInputCommandInteraction) {
        switch (interaction.options.getSubcommand()) {
            case 'finden':
                return tierchenHandler.handleFinden(interaction);
            case 'taufen':
                return tierchenHandler.handleTaufen(interaction);
            case 'fuettern':
                return tierchenHandler.handleFuettern(interaction);
            case 'streicheln':
                return tierchenHandler.handleStreicheln(interaction);
            case 'anzeigen':
                return tierchenHandler.handleAnzeigen(interaction);
            case 'hilfe':
                return tierchenHandler.handleHilfe(interaction);
        }
    }
};
