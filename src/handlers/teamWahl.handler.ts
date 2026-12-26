import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonInteraction,
    ButtonStyle,
    ChatInputCommandInteraction,
    Guild,
    GuildMember,
    MessageFlags,
    PermissionFlagsBits,
} from 'discord.js';
import teamService, {istTeamId, TEAM_START, TeamAnzeige, TeamId, teamwertungLaeuft} from '../services/team.service.js';
import {formatMonat, monatsSchluessel} from './pingPongSeason.handler.js';
import {nacheinander} from '../services/warteschlange.service.js';

// /teamwahl (Admin) postet die Nachricht mit den vier Team-Buttons, ein Klick tritt dem Team bei, wechselt
// oder tritt aus. Bewusst nicht /rollenbutton: der ist zustandslos und kennt weder "nur ein Team" noch die
// Wechselsperre. Siehe docs/features/teams.md.

export const TEAM_WAHL_PREFIX = 'team-wahl:';
// Austreten hat einen eigenen Button. Bis zum Review vom 2026-12-26 trat aus, wer nochmal aufs eigene
// Team klickte - genau der Klick, den man nach "Interaktion fehlgeschlagen" wiederholt. Wer dann schon
// gewechselt hatte, flog raus und kam bis Monatsende nicht wieder rein. So ist jeder Team-Klick
// wiederholbar, ohne etwas kaputtzumachen.
export const AUSTRETEN = 'austreten';

// '2027-01' -> '2027-02', '2027-12' -> '2028-01'.
export function naechsterMonat(monat: string): string {
    const [jahr, nummer] = monat.split('-').map(Number);
    return nummer === 12 ? `${jahr + 1}-01` : `${jahr}-${String(nummer + 1).padStart(2, '0')}`;
}

// Warum der Bot die Team-Rollen gerade nicht vergeben kann, oder null, wenn alles passt. Geprüft wird vor
// dem Posten UND vor jedem Klick, damit niemand erst am "Missing Permissions" von Discord scheitert.
function pruefeRollenrechte(guild: Guild, teams: TeamAnzeige[]): string | null {
    const fehlend = teams.filter(team => !team.rolleId || !guild.roles.cache.has(team.rolleId));
    if (fehlend.length > 0) {
        return `Für ${fehlend.map(team => team.name).join(', ')} ist auf /config noch keine (gültige) Rolle gesetzt.`;
    }
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return 'Mir fehlt die Berechtigung **Rollen verwalten**.';
    }
    const zuHoch = teams.filter(team => me.roles.highest.comparePositionTo(team.rolleId!) <= 0);
    if (zuHoch.length > 0) {
        return `Die Rollen von ${zuHoch.map(team => team.name).join(', ')} stehen in der Hierarchie nicht unter meiner. `
            + 'Zieh meine Bot-Rolle in den Server-Einstellungen über die Team-Rollen.';
    }
    return null;
}

export function baueTeamWahlText(monat: string): string {
    const zeilen = [
        '**Teamwahl: Feuer, Wasser, Luft oder Erde?**',
        'Wer Ping-Pong-Punkte bekommt, bekommt sie auch für sein Team. Am Monatsende kommt das beste Team in '
            + 'die Ruhmeshalle, den Stand zeigt `/pingpong bestenliste`.',
        'Einmal im Monat darfst du wechseln. Austreten geht jederzeit.',
    ];
    // Formuliert, dass es auch nach dem Start noch stimmt: die Nachricht bleibt ja stehen.
    if (!teamwertungLaeuft(monat)) {
        zeilen.push(`Gezählt wird ab ${formatMonat(TEAM_START)}.`);
    }
    return zeilen.join('\n');
}

class TeamWahlHandler {
    async handlePosten(interaction: ChatInputCommandInteraction) {
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
            return interaction.reply({content: 'Du benötigst Administrator-Rechte für diesen Befehl.', flags: MessageFlags.Ephemeral});
        }
        const guild = interaction.guild;
        if (!guild || !interaction.channel?.isTextBased() || !('send' in interaction.channel)) {
            return interaction.reply({content: 'In diesem Channel kann ich keine Nachricht posten.', flags: MessageFlags.Ephemeral});
        }

        const teams = await teamService.holeTeams();
        const problem = pruefeRollenrechte(guild, teams);
        if (problem) {
            return interaction.reply({content: problem, flags: MessageFlags.Ephemeral});
        }

        const buttons = teams.map(team => new ButtonBuilder()
            .setCustomId(`${TEAM_WAHL_PREFIX}${team.id}`)
            .setLabel(team.name)
            .setEmoji(team.emoji)
            .setStyle(ButtonStyle.Secondary));
        buttons.push(new ButtonBuilder()
            .setCustomId(`${TEAM_WAHL_PREFIX}${AUSTRETEN}`)
            .setLabel('Austreten')
            .setStyle(ButtonStyle.Secondary));

        await interaction.channel.send({
            content: baueTeamWahlText(monatsSchluessel(new Date())),
            components: [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)],
            allowedMentions: {parse: []},
        });
        return interaction.reply({content: 'Teamwahl gepostet.', flags: MessageFlags.Ephemeral});
    }

    // Fehler fängt der Verteiler (interaction.handler.ts, meldeFehler). Je Person nacheinander: zwei schnelle
    // Klicks auf verschiedene Teams lasen sonst beide "noch nicht gewechselt" und wechselten zweimal.
    async handleButton(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(TEAM_WAHL_PREFIX)) return;
        const teamId = interaction.customId.slice(TEAM_WAHL_PREFIX.length);
        const guild = interaction.guild;
        if (!(istTeamId(teamId) || teamId === AUSTRETEN) || !guild) return;

        // Sofort zurückmelden, noch vor der Schlange: Rollen setzen kann dauern (Discord bremst, wenn viele
        // gleichzeitig klicken), und ein zweiter Klick wartet hier auf den ersten. Nach 3 Sekunden wäre das
        // Token verfallen, die Person sähe "Interaktion fehlgeschlagen", obwohl der Wechsel geklappt hat.
        await interaction.deferReply({flags: MessageFlags.Ephemeral});
        await nacheinander(`team-wahl:${interaction.user.id}`, () => this.waehle(interaction, guild, teamId));
    }

    private async waehle(interaction: ButtonInteraction, guild: Guild, zielId: TeamId | typeof AUSTRETEN) {
        const antworte = (content: string) => interaction.editReply({content});
        const teams = await teamService.holeTeams();
        const problem = pruefeRollenrechte(guild, teams);
        if (problem) {
            return antworte(`Das geht gerade nicht. ${problem} Bitte melde dich bei einem Admin.`);
        }

        const member = interaction.member instanceof GuildMember
            ? interaction.member
            : await guild.members.fetch(interaction.user.id);
        const bisher = teams.filter(team => member.roles.cache.has(team.rolleId!));

        // Austreten geht jederzeit, auch nach einem Wechsel im selben Monat.
        if (zielId === AUSTRETEN) {
            if (bisher.length === 0) {
                return antworte('Du bist in keinem Team.');
            }
            for (const team of bisher) {
                await member.roles.remove(team.rolleId!);
            }
            const von = bisher.map(team => `Team ${team.name}`).join(' und ');
            return antworte(`Du bist aus ${von} ausgetreten. Ein neuer Beitritt zählt als Wechsel.`);
        }

        const ziel = teams.find(team => team.id === zielId)!;
        // Schon drin: nichts tun. Auch das Aufräumen einer zweiten, von Hand vergebenen Rolle bleibt dann
        // aus, sonst wäre das ein Wechsel ohne Sperre.
        if (bisher.some(team => team.id === zielId)) {
            return antworte(`Du bist schon in Team ${ziel.name}.`);
        }

        const monat = monatsSchluessel(new Date());
        const ersterBeitritt = !await teamService.istSchonBeigetreten(member.id);
        if (!ersterBeitritt && await teamService.getLetzterWechsel(member.id) === monat) {
            return antworte(`Diesen Monat hast du schon gewechselt. Ab ${formatMonat(naechsterMonat(monat))} geht es wieder.`);
        }

        // Erst die neue Rolle, dann die alten weg: scheitert etwas dazwischen, hat die Person zwei Team-Rollen
        // (zählt für keins, /diagnose meldet es) statt gar keine. Gemerkt wird erst, wenn die Rollen sitzen.
        await member.roles.add(ziel.rolleId!);
        for (const alt of bisher) {
            await member.roles.remove(alt.rolleId!);
        }
        if (ersterBeitritt) {
            await teamService.merkeBeitritt(member.id);
        } else {
            await teamService.merkeWechsel(member.id, monat);
        }

        const naechster = formatMonat(naechsterMonat(monat));
        const start = teamwertungLaeuft(monat) ? '' : ` Gezählt wird ab ${formatMonat(TEAM_START)}.`;
        if (bisher.length > 0) {
            const von = bisher.map(team => `Team ${team.name}`).join(' und ');
            const wechsel = ersterBeitritt ? '' : ` Der nächste Wechsel geht ab ${naechster}.`;
            return antworte(`Du bist von ${von} zu Team ${ziel.name} gewechselt.${wechsel}${start}`);
        }
        if (ersterBeitritt) {
            return antworte(`Willkommen in Team ${ziel.name}!${start}`);
        }
        return antworte(`Willkommen zurück in Team ${ziel.name}! Das war dein Wechsel für diesen Monat, `
            + `der nächste geht ab ${naechster}.${start}`);
    }
}

export default new TeamWahlHandler();
