import {ChatInputCommandInteraction, EmbedBuilder, MessageFlags} from 'discord.js';
import characterService, {CharacterEntry, findInRoster, findLinkForName, passtAufKernNamen} from '../services/character.service.js';
import onlineService, {OnlinePlayer} from '../services/online.service.js';
import drachenService from '../services/drachen.service.js';
import drachenHandler from './drachen.handler.js';

// Lore-Flavor für tote Charaktere: statt nur "tot" eine LotGD-stimmige Zeile. Wiederauferstehung
// geschieht beim Anbruch des neuen Tages oder über Gefallen beim Totengott Ramius - beides steckt hier drin.
export const TOTEN_FLAVORS = [
    'wartet im Land der Schatten auf den Anbruch des neuen Tages',
    'ruht im Land der Schatten und sammelt Gefallen bei Ramius, dem Totengott',
    'harrt im Reich des Todes der Wiederauferstehung',
    'ist gefallen und wartet auf den neuen Tag, der die Toten zurückholt',
];

export function randomTotenFlavor(): string {
    return TOTEN_FLAVORS[Math.floor(Math.random() * TOTEN_FLAVORS.length)];
}

export const CHARAKTER_HELP =
    `**Charakter-Befehle**\n\n` +
    `\`/charakter verknuepfen name:<Name>\` – deinen LotGD-Charakter hinterlegen (nur der öffentliche Name, jeder Charakter nur einmal).\n` +
    `\`/charakter anzeigen [name:<Name>]\` – Charakter-Karte anzeigen; ohne Name deinen verknüpften. ` +
    `Sagt auch, ob die Person gerade im Spiel ist und wo – die Antwort siehst nur du.\n` +
    `\`/charakter entfernen\` – deine Verknüpfung löschen.\n` +
    `\`/charakter hilfe\` – zeigt diese Übersicht.\n\n` +
    `Alle Daten stammen aus der öffentlichen Kriegerliste von lotgd.de – kein Login, keine Passwörter.`;

// Aktivitätsstand aus den beiden Listen von list.php. "online" trägt den Ort mit, weil er dort
// frischer ist als im (bis zu 10 min gecachten) Roster.
export type Aktivitaet = { stufe: 'online'; ort: string } | { stufe: 'kuerzlich' };

// Wie aktiv ist der Charakter gerade? null = keine Aussage möglich - entweder ist der Abruf
// gescheitert (online === null) oder er steht in keiner der beiden Listen. In beiden Fällen fällt
// die Karte auf "zuletzt gesehen" aus dem Roster zurück, statt etwas zu behaupten.
// Verglichen wird über den Kern-Namen, weil die Listen den Titel-Präfix genauso tragen wie das Roster.
export function bestimmeAktivitaet(
    kernName: string,
    online: {players: OnlinePlayer[]; recent: string[]} | null,
): Aktivitaet | null {
    if (!online) return null;

    const eingeloggt = online.players.find(player => passtAufKernNamen(player.name, kernName));
    if (eingeloggt) return {stufe: 'online', ort: eingeloggt.ort};

    if (online.recent.some(name => passtAufKernNamen(name, kernName))) return {stufe: 'kuerzlich'};

    return null;
}

// Die eine Zeile, um die es beim Ausbau ging: lohnt es sich, ins Spiel zu gehen? Ohne
// Aktivitätsstand die tagesgenaue Roster-Angabe ("Heute", "5 Tage") - feiner gibt die Seite es nicht her.
export function formatAktivitaet(aktivitaet: Aktivitaet | null, zuletztDa: string): string {
    if (aktivitaet?.stufe === 'online') return 'gerade im Spiel';
    if (aktivitaet?.stufe === 'kuerzlich') return 'in den letzten 30 Minuten aktiv';
    return `zuletzt gesehen: ${zuletztDa}`;
}

function buildCard(entry: CharacterEntry, aktivitaet: Aktivitaet | null = null): EmbedBuilder {
    // Beim Eingeloggten den Ort aus der Online-Tabelle nehmen; das Roster ist bis zu 10 min alt.
    const ort = aktivitaet?.stufe === 'online' ? aktivitaet.ort : entry.ort;
    const status = formatAktivitaet(aktivitaet, entry.zuletztDa);

    const lines = [
        `Stufe ${entry.level} · ${entry.rasse} · ${entry.geschlecht}`,
        `Ort: ${ort}`,
    ];
    if (entry.gilde) {
        lines.push(`Gilde: ${entry.gilde}`);
    }
    if (entry.lebt) {
        lines.push(`lebendig · ${status}`);
    } else {
        lines.push(`tot – ${randomTotenFlavor()}`);
        lines.push(status);
    }

    return new EmbedBuilder()
        .setColor(entry.lebt ? 0x2ecc71 : 0x992d22)
        .setTitle(entry.name)
        .setDescription(lines.join('\n'))
        .setFooter({text: 'Daten von lotgd.de (öffentliche Kriegerliste)'});
}

class CharacterHandler {
    async handleVerknuepfen(interaction: ChatInputCommandInteraction) {
        const name = interaction.options.getString('name', true).trim();

        await interaction.deferReply();

        const existing = await characterService.getLinkedName(interaction.user.id);
        if (existing) {
            return interaction.editReply({
                content: `Du hast bereits **${existing}** verknüpft. Nutze \`/charakter entfernen\`, um das zu ändern.`,
                allowedMentions: {parse: []},
            });
        }

        const roster = await characterService.getRoster();
        if (!roster) {
            return interaction.editReply('Konnte die Kriegerliste gerade nicht abrufen. Versuch es später nochmal.');
        }

        const entry = findInRoster(roster, name);
        if (!entry) {
            // Die Antwort ist öffentlich und wiederholt die Eingabe, also kein Ping daraus.
            return interaction.editReply({
                content: `Charakter **${name}** nicht in der Kriegerliste gefunden. Achte auf die exakte Schreibweise (ohne Titel).`,
                allowedMentions: {parse: []},
            });
        }

        // Jeder Charakter nur einmal, sonst wäre unklar, wem z.B. die Drachen-Gratulation gilt. Das ist
        // kein Eigentumsnachweis (wer zuerst kommt, hat ihn), den brächte erst das Token-Modul
        // (docs/lotgd-modul-plan.md).
        if (findLinkForName(await characterService.getAllLinks(), entry.name)) {
            return interaction.editReply({
                content: `**${entry.name}** ist schon mit jemand anderem verknüpft. Falls das dein Charakter ist, `
                    + `melde dich bei einem Admin.`,
                allowedMentions: {parse: []},
            });
        }

        // Den eingegebenen Kern-Namen speichern (der Titel-Präfix im Roster ändert sich).
        await characterService.linkCharacter(interaction.user.id, name);

        return interaction.editReply({
            content: `Charakter **${entry.name}** verknüpft!`,
            embeds: [buildCard(entry)],
            allowedMentions: {parse: []},
        });
    }

    async handleAnzeigen(interaction: ChatInputCommandInteraction) {
        const provided = interaction.options.getString('name', false)?.trim();

        // Ephemer: die Karte beantwortet "lohnt es sich gerade, ins Spiel zu gehen?" - eine private
        // Frage, die den Kanal nichts angeht (Noise-Linie des Projekts).
        await interaction.deferReply({flags: MessageFlags.Ephemeral});

        const name = provided ?? await characterService.getLinkedName(interaction.user.id);
        if (!name) {
            return interaction.editReply(
                'Du hast keinen Charakter verknüpft. Nutze `/charakter verknuepfen name:<Name>` ' +
                'oder gib direkt einen Namen an: `/charakter anzeigen name:<Name>`.'
            );
        }

        // Zwei unabhängige Abrufe (Roster + Online-Stand) parallel. getOnline() fängt selbst alles
        // ab und liefert null - der Aktivitätsstand ist ein Bonus, die Karte darf daran nicht scheitern.
        const [roster, online] = await Promise.all([characterService.getRoster(), onlineService.getOnline()]);
        if (!roster) {
            return interaction.editReply('Konnte die Kriegerliste gerade nicht abrufen. Versuch es später nochmal.');
        }

        const entry = findInRoster(roster, name);
        if (!entry) {
            return interaction.editReply(
                `Charakter **${name}** nicht in der Kriegerliste gefunden. Achte auf die exakte Schreibweise (ohne Titel).`
            );
        }

        // Opportunistische Drachentötungs-Erkennung: der Roster liegt hier ohnehin komplett vor,
        // also gleich alle verknüpften Charaktere abgleichen (nicht nur den angezeigten) - das
        // ist die vollständigste Quelle, die der Bot ohne Extra-Abruf zu sehen bekommt.
        // Bewusst nicht abgewartet, die Karte soll nicht darauf warten.
        void drachenHandler.pruefeLevel(roster);

        return interaction.editReply({
            embeds: [buildCard(entry, bestimmeAktivitaet(name, online))],
        });
    }

    async handleEntfernen(interaction: ChatInputCommandInteraction) {
        // Den Namen VOR dem Entfernen lesen - danach ist er weg, und der Level-Stand unten
        // liegt unter genau diesem Kern-Namen.
        const name = await characterService.getLinkedName(interaction.user.id);
        const removed = await characterService.unlinkCharacter(interaction.user.id);
        if (!removed || !name) {
            return interaction.reply('Du hast keinen Charakter verknüpft.');
        }

        // Den zuletzt gesehenen Level-Stand mit abräumen: ohne Verknüpfung wird er nie wieder gelesen
        // (die Drachen-Prüfung läuft nur über verknüpfte Charaktere) und bliebe als Karteileiche
        // liegen. Nebeneffekt gewollt: nach einer Neu-Verknüpfung wird sauber neu beobachtet.
        await drachenService.deleteLevel(name);

        return interaction.reply('Deine Charakter-Verknüpfung wurde entfernt.');
    }

    async handleHilfe(interaction: ChatInputCommandInteraction) {
        return interaction.reply({content: CHARAKTER_HELP, flags: MessageFlags.Ephemeral});
    }
}

export default new CharacterHandler();
