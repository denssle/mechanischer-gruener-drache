import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DiscordAPIError, MessageFlags, RESTJSONErrorCodes } from 'discord.js';

vi.mock('../client.js', () => ({
    default: {
        on: vi.fn(),
        commands: new Map(),
        kontextBefehle: new Map(),
    }
}));

vi.mock('./bash.handler.js', () => ({
    default: {
        handleModal: vi.fn(),
    }
}));

vi.mock('./buttonRole.handler.js', () => ({
    default: {
        handleButton: vi.fn(),
    }
}));

vi.mock('./pingPong.handler.js', () => ({
    default: {
        handleDuellButton: vi.fn(),
        handleTaktikButton: vi.fn(),
        handleRundlaufButton: vi.fn(),
        handleDoppelButton: vi.fn(),
    }
}));

vi.mock('./tierchen.handler.js', () => ({
    default: {
        handleButton: vi.fn(),
        handleModal: vi.fn(),
    }
}));

vi.mock('./teamWahl.handler.js', () => ({
    default: {
        handleButton: vi.fn(),
    }
}));
vi.mock('./tierchenPingPong.handler.js', () => ({default: {handleButton: vi.fn()}}));
vi.mock('./tierchenRundlauf.handler.js', () => ({default: {handleButton: vi.fn()}}));

vi.mock('../services/verspaetung.service.js', () => ({
    beschreibeVerspaetung: vi.fn(() => null),
    interaktionsKennung: vi.fn(() => 'kennung'),
}));

vi.mock('../services/tipp.service.js', () => ({
    default: {
        merkeBenutztenBefehl: vi.fn(),
        holeZeileFuerUser: vi.fn(),
    },
    kommtTippInFrage: vi.fn(),
}));

import client from '../client.js';
import bashHandler from './bash.handler.js';
import buttonRoleHandler from './buttonRole.handler.js';
import pingPongHandler from './pingPong.handler.js';
import tierchenHandler from './tierchen.handler.js';
import teamWahlHandler from './teamWahl.handler.js';
import tierchenPingPongHandler from './tierchenPingPong.handler.js';
import tierchenRundlaufHandler from './tierchenRundlauf.handler.js';
import tippService, { kommtTippInFrage } from '../services/tipp.service.js';
import { beschreibeVerspaetung } from '../services/verspaetung.service.js';
import { handleInteractionCreate, meldeFehler, zeigeGelegentlichEinenTipp } from './interaction.handler.js';

const buttonInteraction = () => ({
    isButton: () => true,
    isModalSubmit: () => false,
    isMessageContextMenuCommand: () => false,
    isChatInputCommand: () => false,
}) as any;

const commandInteraction = (overrides = {}) => ({
    isButton: () => false,
    isModalSubmit: () => false,
    isMessageContextMenuCommand: () => false,
    isChatInputCommand: () => true,
    commandName: 'sport',
    user: { id: 'user-123' },
    replied: true,
    deferred: false,
    ephemeral: false,
    followUp: vi.fn(),
    ...overrides,
}) as any;

const kontextInteraction = () => ({
    isButton: () => false,
    isModalSubmit: () => false,
    isMessageContextMenuCommand: () => true,
    isChatInputCommand: () => false,
    commandName: 'Als Bash-Zitat speichern',
    user: {id: 'user-123'},
}) as any;

describe('interaction.handler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (client.commands as Map<string, any>).clear();
        (client.kontextBefehle as Map<string, any>).clear();
        vi.mocked(kommtTippInFrage).mockReturnValue(true);
    });

    describe('handleInteractionCreate', () => {
        it('reicht Buttons an alle Button-Handler weiter (jeder prüft sein Prefix selbst)', async () => {
            const interaction = buttonInteraction();

            await handleInteractionCreate(interaction);

            expect(buttonRoleHandler.handleButton).toHaveBeenCalledWith(interaction);
            expect(pingPongHandler.handleDuellButton).toHaveBeenCalledWith(interaction);
            expect(pingPongHandler.handleTaktikButton).toHaveBeenCalledWith(interaction);
            expect(pingPongHandler.handleRundlaufButton).toHaveBeenCalledWith(interaction);
            expect(pingPongHandler.handleDoppelButton).toHaveBeenCalledWith(interaction);
            expect(tierchenHandler.handleButton).toHaveBeenCalledWith(interaction);
            expect(tierchenPingPongHandler.handleButton).toHaveBeenCalledWith(interaction);
            expect(tierchenRundlaufHandler.handleButton).toHaveBeenCalledWith(interaction);
            expect(teamWahlHandler.handleButton).toHaveBeenCalledWith(interaction);
        });

        it('meldet einen Fehler in der Teamwahl der klickenden Person', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            vi.mocked(teamWahlHandler.handleButton).mockRejectedValueOnce(new Error('Redis weg'));
            const interaction = {...buttonInteraction(), deferred: false, replied: false, reply: vi.fn()};

            await handleInteractionCreate(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            error.mockRestore();
        });

        it('meldet einen Fehler im Tierchen-Button der klickenden Person', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            vi.mocked(tierchenHandler.handleButton).mockRejectedValueOnce(new Error('Redis weg'));
            const interaction = {...buttonInteraction(), deferred: false, replied: false, reply: vi.fn()};

            await handleInteractionCreate(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
            error.mockRestore();
        });

        it('meldet eine verspätete Interaction als Warnung und verteilt sie trotzdem', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            vi.mocked(beschreibeVerspaetung).mockReturnValueOnce('Interaction kam 3200 ms nach dem Klick an');
            const interaction = buttonInteraction();

            await handleInteractionCreate(interaction);

            expect(beschreibeVerspaetung).toHaveBeenCalledWith(interaction);
            expect(warn).toHaveBeenCalledWith('Interaction kam 3200 ms nach dem Klick an');
            expect(pingPongHandler.handleDoppelButton).toHaveBeenCalledWith(interaction);
            warn.mockRestore();
        });

        it('meldet nichts, wenn die Interaction rechtzeitig kam', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

            await handleInteractionCreate(buttonInteraction());

            expect(warn).not.toHaveBeenCalled();
            warn.mockRestore();
        });

        it('führt den passenden Command aus und merkt die Benutzung für die Tipp-Auswahl', async () => {
            const execute = vi.fn();
            (client.commands as Map<string, any>).set('sport', { execute });
            const interaction = commandInteraction();

            await handleInteractionCreate(interaction);

            expect(execute).toHaveBeenCalledWith(interaction);
            expect(tippService.merkeBenutztenBefehl).toHaveBeenCalledWith('user-123', 'sport');
        });

        it('ignoriert unbekannte Commands, ohne zu werfen', async () => {
            const interaction = commandInteraction({ commandName: 'unbekannt' });

            await expect(handleInteractionCreate(interaction)).resolves.toBeUndefined();
            expect(tippService.merkeBenutztenBefehl).not.toHaveBeenCalled();
        });

        it('ignoriert Interactions, die weder Button noch Chat-Command sind', async () => {
            const interaction = {
                isButton: () => false,
                isModalSubmit: () => false,
                isMessageContextMenuCommand: () => false,
                isChatInputCommand: () => false,
            } as any;

            await handleInteractionCreate(interaction);

            expect(buttonRoleHandler.handleButton).not.toHaveBeenCalled();
        });

        // Modal-Rückläufe gehen wie die Buttons an den Handler, der sein customId-Prefix selbst prüft.
        it('reicht Modal-Rückläufe an Bash- und Tierchen-Handler weiter', async () => {
            const interaction = {
                isButton: () => false,
                isModalSubmit: () => true,
                isMessageContextMenuCommand: () => false,
                isChatInputCommand: () => false,
            } as any;

            await handleInteractionCreate(interaction);

            expect(bashHandler.handleModal).toHaveBeenCalledWith(interaction);
            expect(tierchenHandler.handleModal).toHaveBeenCalledWith(interaction);
        });

        it('führt Kontextmenü-Befehle aus der eigenen Collection aus', async () => {
            const execute = vi.fn();
            (client.kontextBefehle as Map<string, any>).set('Als Bash-Zitat speichern', {execute});
            const interaction = kontextInteraction();

            await handleInteractionCreate(interaction);

            expect(execute).toHaveBeenCalledWith(interaction);
            // Kein Tipp danach: der hängt sich an Slash-Antworten, und hier folgt oft ein Modal.
            expect(tippService.merkeBenutztenBefehl).not.toHaveBeenCalled();
        });

        it('ignoriert unbekannte Kontextmenü-Befehle, ohne zu werfen', async () => {
            await expect(handleInteractionCreate(kontextInteraction())).resolves.toBeUndefined();
        });

        it('fängt einen werfenden Kontextmenü-Befehl ab, statt die Rejection durchzureichen', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            (client.kontextBefehle as Map<string, any>).set('Als Bash-Zitat speichern', {
                execute: vi.fn().mockRejectedValue(new Error('kaputt')),
            });

            await expect(handleInteractionCreate(kontextInteraction())).resolves.toBeUndefined();

            expect(consoleError).toHaveBeenCalled();
            consoleError.mockRestore();
        });

        it('fängt einen werfenden Command ab, statt die Rejection durchzureichen', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            (client.commands as Map<string, any>).set('sport', {
                execute: vi.fn().mockRejectedValue(new Error('kaputt')),
            });

            await expect(handleInteractionCreate(commandInteraction())).resolves.toBeUndefined();

            expect(consoleError).toHaveBeenCalled();
            consoleError.mockRestore();
        });
    });

    describe('meldeFehler', () => {
        const antworten = (status: {deferred: boolean, replied: boolean, ephemeral?: boolean | null}) => ({
            ephemeral: status.deferred ? false : null, ...status, reply: vi.fn(), editReply: vi.fn(), followUp: vi.fn(),
        }) as any;

        it('antwortet ephemer, wenn noch nichts geantwortet wurde', async () => {
            const interaction = antworten({deferred: false, replied: false});

            await meldeFehler(interaction);

            expect(interaction.reply.mock.calls[0][0].content).toContain('schiefgelaufen');
        });

        // Sonst bliebe es beim ewigen "denkt nach ...".
        it('ersetzt eine aufgeschobene Antwort', async () => {
            const interaction = antworten({deferred: true, replied: false});

            await meldeFehler(interaction);

            expect(interaction.editReply).toHaveBeenCalledWith(expect.stringContaining('schiefgelaufen'));
            expect(interaction.reply).not.toHaveBeenCalled();
        });

        // editReply träfe hier die Nachricht mit den Buttons, und der Fehlertext stünde für alle da.
        it('überschreibt nach deferUpdate nicht die angeklickte Nachricht', async () => {
            const interaction = antworten({deferred: true, replied: false, ephemeral: null});

            await meldeFehler(interaction);

            expect(interaction.editReply).not.toHaveBeenCalled();
            expect(interaction.followUp).toHaveBeenCalledWith(expect.objectContaining({flags: MessageFlags.Ephemeral}));
        });

        it('hängt sich an eine schon gesendete Antwort', async () => {
            const interaction = antworten({deferred: false, replied: true});

            await meldeFehler(interaction);

            expect(interaction.followUp).toHaveBeenCalled();
        });

        it('wirft nie, auch wenn die Interaction abgelaufen ist', async () => {
            const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const interaction = antworten({deferred: false, replied: false});
            interaction.reply.mockRejectedValue(new Error('Unknown interaction'));

            await expect(meldeFehler(interaction)).resolves.toBeUndefined();

            expect(consoleWarn.mock.calls[0][0]).toContain('Unknown interaction');
            consoleWarn.mockRestore();
        });

        // Der Versuch scheiterte mit demselben Code und brächte nur einen weiteren Logeintrag.
        it.each([
            RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged,
            RESTJSONErrorCodes.UnknownInteraction,
        ])('versucht es nach Discord-Code %s gar nicht erst', async (code) => {
            const interaction = antworten({deferred: false, replied: false});

            await meldeFehler(interaction, new DiscordAPIError({code, message: 'egal'}, code, 400, 'POST', 'x', {}));

            expect(interaction.reply).not.toHaveBeenCalled();
            expect(interaction.followUp).not.toHaveBeenCalled();
        });
    });

    describe('zeigeGelegentlichEinenTipp', () => {
        it('hängt die Zeile als ephemeres followUp an, wenn alles passt', async () => {
            vi.mocked(tippService.holeZeileFuerUser).mockResolvedValue('Probier mal /online.');
            const interaction = commandInteraction();

            await zeigeGelegentlichEinenTipp(interaction);

            expect(interaction.followUp).toHaveBeenCalledWith({
                content: 'Probier mal /online.',
                flags: MessageFlags.Ephemeral,
            });
        });

        it('merkt die Benutzung auch dann, wenn gar keine Antwort rausging', async () => {
            const interaction = commandInteraction({ replied: false, deferred: false });

            await zeigeGelegentlichEinenTipp(interaction);

            expect(tippService.merkeBenutztenBefehl).toHaveBeenCalledWith('user-123', 'sport');
            expect(interaction.followUp).not.toHaveBeenCalled();
        });

        it('hängt nichts an, wenn der Kontext keinen Tipp zulässt (z.B. ephemere Antwort)', async () => {
            vi.mocked(kommtTippInFrage).mockReturnValue(false);
            const interaction = commandInteraction({ ephemeral: true });

            await zeigeGelegentlichEinenTipp(interaction);

            expect(kommtTippInFrage).toHaveBeenCalledWith('sport', true);
            expect(interaction.followUp).not.toHaveBeenCalled();
        });

        it('hängt nichts an, wenn der Service diesmal keine Zeile liefert (Würfel/Cooldown)', async () => {
            vi.mocked(tippService.holeZeileFuerUser).mockResolvedValue(null);
            const interaction = commandInteraction();

            await zeigeGelegentlichEinenTipp(interaction);

            expect(interaction.followUp).not.toHaveBeenCalled();
        });

        it('lässt einen Fehler im Tipp-Pfad den Befehl nicht nachträglich scheitern', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            vi.mocked(tippService.merkeBenutztenBefehl).mockRejectedValue(new Error('Redis weg'));

            await expect(zeigeGelegentlichEinenTipp(commandInteraction())).resolves.toBeUndefined();

            expect(consoleError).toHaveBeenCalled();
            consoleError.mockRestore();
        });
    });
});
