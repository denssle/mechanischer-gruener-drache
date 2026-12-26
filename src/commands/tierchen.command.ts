import {ChatInputCommandInteraction, SlashCommandBuilder} from 'discord.js';
import tierchenHandler from '../handlers/tierchen.handler.js';

// Finden, Füttern, Streicheln und Taufen laufen über die Buttons unter `anzeigen`.
export default {
    data: new SlashCommandBuilder()
        .setName('tierchen')
        .setDescription('Dein eigenes Tierchen zum Füttern und Streicheln')
        .addSubcommand(sub => sub
            .setName('anzeigen')
            .setDescription('Zeigt ein Tierchen, mit Buttons zum Füttern, Streicheln, Spielen, Ping-Pong und Taufen')
            .addUserOption(option => option
                .setName('person')
                .setDescription('Wessen Tierchen? Ohne Angabe dein eigenes')
                .setRequired(false))
            .addBooleanOption(option => option
                .setName('privat')
                .setDescription('Nur für dich anzeigen? Ohne Angabe sehen alle die Karte')
                .setRequired(false)))
        .addSubcommand(sub => sub
            .setName('alle')
            .setDescription('Zeigt, wer welches Tierchen hat')
            .addBooleanOption(option => option
                .setName('zeigen')
                .setDescription('Für alle im Kanal posten? Ohne Angabe siehst nur du die Liste')
                .setRequired(false)))
        .addSubcommand(sub => sub
            .setName('hilfe')
            .setDescription('Erklärt das Tierchen')),

    async execute(interaction: ChatInputCommandInteraction) {
        switch (interaction.options.getSubcommand()) {
            case 'anzeigen':
                return tierchenHandler.handleAnzeigen(interaction);
            case 'alle':
                return tierchenHandler.handleAlle(interaction);
            case 'hilfe':
                return tierchenHandler.handleHilfe(interaction);
        }
    }
};
