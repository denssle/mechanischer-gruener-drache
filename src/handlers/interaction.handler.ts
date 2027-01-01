import {ChatInputCommandInteraction, Collection, Events, Interaction, MessageFlags, RepliableInteraction} from "discord.js";
import client from "../client.js";
import { Command } from "../types/discord.js";
import bashHandler from "./bash.handler.js";
import buttonRoleHandler from "./buttonRole.handler.js";
import pingPongHandler from "./pingPong.handler.js";
import tierchenHandler from "./tierchen.handler.js";
import teamWahlHandler from "./teamWahl.handler.js";
import tierchenPingPongHandler from "./tierchenPingPong.handler.js";
import tierchenRundlaufHandler from "./tierchenRundlauf.handler.js";
import tippService, {kommtTippInFrage} from "../services/tipp.service.js";
import {beschreibeFehler, fehlerFuersLog, istAntwortVerbraucht} from "../services/fehler.service.js";
import {beschreibeVerspaetung, interaktionsKennung} from "../services/verspaetung.service.js";

declare module 'discord.js' {
    interface Client {
        commands: Collection<string, Command>;
    }
}

// Exportiert (statt inline im client.on-Callback), damit die Dispatch-Logik testbar ist -
// der zentrale Verteiler für alle Interactions soll nicht die einzige ungetestete Stelle sein.
export async function handleInteractionCreate(interaction: Interaction): Promise<void> {
    // Als Erstes, bevor irgendetwas wartet: misst, wie spät die Interaction ankommt (siehe
    // verspaetung.service). warn statt error, das gehört ins Log, nicht in den Admin-Kanal.
    const verspaetung = beschreibeVerspaetung(interaction);
    if (verspaetung) console.warn(verspaetung);

    // Alle Button-Handler prüfen anhand des customId-Prefix selbst, ob sie zuständig sind.
    if (interaction.isButton()) {
        await buttonRoleHandler.handleButton(interaction);
        await pingPongHandler.handleDuellButton(interaction);
        await pingPongHandler.handleTaktikButton(interaction);
        await pingPongHandler.handleRundlaufButton(interaction);
        await pingPongHandler.handleDoppelButton(interaction);
        // Die Tierchen-Handler fangen ihre Fehler nicht selbst: ohne Netz bliebe es bei "Interaktion fehlgeschlagen".
        try {
            await tierchenHandler.handleButton(interaction);
            await tierchenPingPongHandler.handleButton(interaction);
            await tierchenRundlaufHandler.handleButton(interaction);
        } catch (error) {
            console.error(`Fehler im Button (${interaktionsKennung(interaction)}):`, fehlerFuersLog(error));
            await meldeFehler(interaction, error);
        }
        // Die Teamwahl ebenso, eigenes Netz, damit ein Fehler dort das Tierchen nicht mitreißt und umgekehrt.
        try {
            await teamWahlHandler.handleButton(interaction);
        } catch (error) {
            console.error(`Fehler im Button (${interaktionsKennung(interaction)}):`, fehlerFuersLog(error));
            await meldeFehler(interaction, error);
        }
        return;
    }

    // Modal-Handler prüfen wie die Button-Handler selbst per customId-Prefix, ob sie zuständig sind.
    if (interaction.isModalSubmit()) {
        try {
            await bashHandler.handleModal(interaction);
            await tierchenHandler.handleModal(interaction);
        } catch (error) {
            console.error(`Fehler im Modal (${interaktionsKennung(interaction)}):`, fehlerFuersLog(error));
            await meldeFehler(interaction, error);
        }
        return;
    }

    // Kontextmenü-Befehle ("Apps" im Rechtsklick-Menü) liegen in einer eigenen Collection, weil sie
    // eine andere Interaction bekommen als die Slash-Commands. Kein Tipp danach: der hängt sich an
    // Slash-Antworten, und ein Kontextmenü-Aufruf endet oft in einem Modal (dort geht kein followUp).
    if (interaction.isMessageContextMenuCommand()) {
        const kontextBefehl = client.kontextBefehle.get(interaction.commandName);
        if (!kontextBefehl) return;
        try {
            await kontextBefehl.execute(interaction);
        } catch (error) {
            console.error(`Fehler im Kontextmenü (${interaktionsKennung(interaction)}):`, fehlerFuersLog(error));
            await meldeFehler(interaction, error);
        }
        return;
    }

    if (!interaction.isChatInputCommand()) return;

    const command = client.commands.get(interaction.commandName);

    if (!command) return;

    try {
        await command.execute(interaction);
        await zeigeGelegentlichEinenTipp(interaction);
    } catch (error) {
        console.error(`Fehler im Befehl (${interaktionsKennung(interaction)}):`, fehlerFuersLog(error));
        await meldeFehler(interaction, error);
    }
}

// Letztes Netz für alles, was ein Handler nicht selbst abfängt (z.B. Redis weg): sonst bliebe es bei
// "Anwendung reagiert nicht" oder einem ewigen "denkt nach". Bewusst fehlertolerant, die Interaction
// kann längst abgelaufen sein. Ist die Antwort schon verbraucht (istAntwortVerbraucht), wird es
// gar nicht erst versucht: der Versuch scheiterte mit demselben Fehler.
export async function meldeFehler(interaction: RepliableInteraction, ausloeser?: unknown): Promise<void> {
    if (istAntwortVerbraucht(ausloeser)) return;
    const content = 'Da ist etwas schiefgelaufen. Versuch es gleich nochmal.';
    try {
        // Nach deferUpdate (Klick auf eine bestehende Nachricht) bearbeitet editReply DIESE Nachricht: der
        // Fehlertext überschriebe für alle die Karte oder Herausforderung. discord.js setzt `ephemeral` nur
        // bei deferReply, nach deferUpdate bleibt es null.
        const nachDeferUpdate = interaction.deferred && interaction.ephemeral === null;
        if (interaction.deferred && !interaction.replied && !nachDeferUpdate) {
            await interaction.editReply(content);
        } else if (interaction.replied || nachDeferUpdate) {
            await interaction.followUp({content, flags: MessageFlags.Ephemeral});
        } else {
            await interaction.reply({content, flags: MessageFlags.Ephemeral});
        }
    } catch (error) {
        console.warn(`Fehlermeldung konnte nicht zugestellt werden: ${beschreibeFehler(error)}`);
    }
}

// Async void-Callback: braucht .catch, sonst killt eine unhandled rejection den Prozess (siehe
// CLAUDE.md) - z.B. wenn ein Button-Handler wirft, der Command-Pfad fängt selbst.
client.on(Events.InteractionCreate, (interaction: Interaction) => {
    handleInteractionCreate(interaction).catch((error) => {
        console.error(`Fehler im Interaction-Handler (${interaktionsKennung(interaction)}):`, fehlerFuersLog(error));
    });
});

// Hängt selten (siehe tipp.service) eine Tipp- oder Nettigkeits-Zeile an eine ohnehin
// ausgelöste Antwort - als ephemeres followUp, damit im Channel keine zusätzliche
// Nachricht für alle anderen entsteht. Bewusst fehlertolerant: ein Tipp darf einen
// erfolgreich ausgeführten Befehl niemals nachträglich scheitern lassen.
export async function zeigeGelegentlichEinenTipp(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
        // Vor allen Abbruchbedingungen, damit jede Ausführung zählt (auch ephemere und
        // /hilfe): Der Set der benutzten Befehle entscheidet, welche Tipps noch in Frage
        // kommen - eine Lücke hier hieße, dass jemand Tipps zu Befehlen bekommt, die er
        // längst kennt.
        await tippService.merkeBenutztenBefehl(interaction.user.id, interaction.commandName);

        if (!interaction.replied && !interaction.deferred) return;
        if (!kommtTippInFrage(interaction.commandName, interaction.ephemeral === true)) return;

        const zeile = await tippService.holeZeileFuerUser(interaction.user.id);
        if (!zeile) return;

        await interaction.followUp({content: zeile, flags: MessageFlags.Ephemeral});
    } catch (error) {
        console.error("Fehler beim Anhängen eines Tipps:", error);
    }
}
