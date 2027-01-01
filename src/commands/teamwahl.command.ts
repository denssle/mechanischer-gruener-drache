import {ChatInputCommandInteraction, SlashCommandBuilder} from 'discord.js';
import teamWahlHandler from '../handlers/teamWahl.handler.js';

export default {
    data: new SlashCommandBuilder()
        .setName('teamwahl')
        .setDescription('Postet die Teamwahl mit den Buttons für Feuer, Wasser, Luft und Erde (nur Admins)'),

    async execute(interaction: ChatInputCommandInteraction) {
        await teamWahlHandler.handlePosten(interaction);
    }
};
