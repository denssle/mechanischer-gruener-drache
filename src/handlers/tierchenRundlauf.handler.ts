import {ActionRowBuilder, ButtonBuilder, ButtonInteraction, ButtonStyle, Guild} from 'discord.js';
import tierchenService, {Tierchen} from '../services/tierchen.service.js';
import tierchenPingPongService from '../services/tierchenPingPong.service.js';
import tierchenRundlaufService, {
    MAX_RUNDLAUF_TIERE, MIN_RUNDLAUF_TIERE, RundlaufLobby, rundlaufSchlange, spieleRundlauf,
} from '../services/tierchenRundlauf.service.js';
import {holeAnzeigenamen} from '../services/anzeigename.service.js';
import {warneUndWeiter} from '../services/fehler.service.js';
import {nacheinander} from '../services/warteschlange.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {PINGPONG_ENDE_ZEILEN, RUNDLAUF_ABSAGEN, RUNDLAUF_RAUS_ZEILEN} from '../data/tierchenPingPong.js';
import {findenAngebot, nurFuerDich, OHNE_PING, RUNDLAUF_PREFIX, rundlaufId, tierName} from './tierchen.handler.js';
import {gross, mitArt, schreibeInNachricht} from './tierchenPingPong.handler.js';

// Der Rundlauf der Tierchen (seit 1.133.0, siehe docs/features/tierchen.md). Wie das Duell getrennt vom
// Ping-Pong der Menschen: keine Punkte, keine Serien, keine Erfolge, keine Teams. Und ohne jeden Ping.

const VORBEI = 'Diese Runde ist schon gespielt, abgesagt oder eingeschlafen.';

export interface Mitspieler {
    tierchen: Tierchen;
    mensch: string;
}

const knapp = ({tierchen, mensch}: Mitspieler) => tierName(tierchen, mensch);
const ganz = ({tierchen, mensch}: Mitspieler) => mitArt(tierchen, mensch);

export function lobbyText(eroeffner: string, mitspieler: Mitspieler[]): string {
    return [
        `**Tierchen-Rundlauf**, eröffnet von **${eroeffner}**`,
        'Alle rennen um die Platte. Wer den Ball verpasst, ist raus, die letzten beiden spielen das Finale.',
        `Ab **${MIN_RUNDLAUF_TIERE}** Tierchen kann **${eroeffner}** losspielen, mehr als **${MAX_RUNDLAUF_TIERE}** passen nicht an die Platte.`,
        '',
        `An der Platte (${mitspieler.length}):`,
        ...mitspieler.map(m => `- ${gross(ganz(m))}`),
    ].join('\n');
}

export function rundlaufBericht(mitspieler: Map<string, Mitspieler>, {raus, finale, match, siegerId}: ReturnType<typeof spieleRundlauf>,
                                gruende: readonly string[], ende: string): string {
    const wer = (id: string) => mitspieler.get(id)!;
    const letzter = match.verlauf[match.verlauf.length - 1];
    return [
        `**Tierchen-Rundlauf** mit ${mitspieler.size} Tierchen`,
        '',
        ...raus.map((id, i) => `${gross(ganz(wer(id)))} ist raus. ${gruende[i]}`),
        '',
        `**Finale:** ${ganz(wer(finale[0]))} gegen ${ganz(wer(finale[1]))}`,
        `Der letzte Punkt: *${letzter.schlag.name}*. ${letzter.schlag.text}`,
        `${gross(knapp(wer(siegerId)))} gewinnt ${Math.max(...letzter.stand)}:${Math.min(...letzter.stand)}. ${ende}`,
    ].join('\n');
}

// Verschiedene Zeilen für eine Runde, keine doppelt.
function waehleGruende(anzahl: number): string[] {
    const uebrig = [...RUNDLAUF_RAUS_ZEILEN];
    return Array.from({length: anzahl}, () => uebrig.splice(Math.floor(Math.random() * uebrig.length), 1)[0]);
}

function baueButtons(lobbyId: string): ActionRowBuilder<ButtonBuilder> {
    const button = (aktion: Parameters<typeof rundlaufId>[0], text: string, stil: ButtonStyle) =>
        new ButtonBuilder().setCustomId(rundlaufId(aktion, lobbyId)).setLabel(text).setStyle(stil);
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        button('beitreten', 'An die Platte', ButtonStyle.Success),
        button('verlassen', 'Doch nicht', ButtonStyle.Secondary),
        button('starten', 'Losspielen', ButtonStyle.Primary),
        button('absagen', 'Absagen', ButtonStyle.Danger),
    );
}

async function holeMitspieler(guild: Guild | null, {eroeffnerId, teilnehmer}: RundlaufLobby) {
    const [tiere, namen] = await Promise.all([
        Promise.all(teilnehmer.map(id => tierchenService.getTierchen(id))),
        holeAnzeigenamen(guild, [eroeffnerId, ...teilnehmer], 'Tierchen-Rundlauf'),
    ]);
    const mitspieler = new Map<string, Mitspieler>();
    teilnehmer.forEach((id, i) => {
        const tierchen = tiere[i];
        if (tierchen) mitspieler.set(id, {tierchen, mensch: namen.get(id)!});
    });
    return {eroeffner: namen.get(eroeffnerId)!, mitspieler};
}

async function baueLobby(guild: Guild | null, lobbyId: string, lobby: RundlaufLobby) {
    const {eroeffner, mitspieler} = await holeMitspieler(guild, lobby);
    return {content: lobbyText(eroeffner, [...mitspieler.values()]), components: [baueButtons(lobbyId)], allowedMentions: OHNE_PING};
}

class TierchenRundlaufHandler {
    async handleButton(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(RUNDLAUF_PREFIX)) return;
        const [aktion, lobbyId] = interaction.customId.slice(RUNDLAUF_PREFIX.length).split(':');
        // Immer zuerst bestätigen: in der Schlange läuft Discords 3-Sekunden-Frist weiter.
        await interaction.deferUpdate();
        if (aktion === 'eroeffnen') return this.eroeffnen(interaction);

        return nacheinander(rundlaufSchlange(lobbyId), async () => {
            const lobby = await tierchenRundlaufService.hole(lobbyId);
            if (!lobby) return interaction.followUp(nurFuerDich(VORBEI));
            switch (aktion) {
                case 'beitreten':
                    return this.beitreten(interaction, lobbyId, lobby);
                case 'verlassen':
                    return this.verlassen(interaction, lobbyId, lobby);
                case 'starten':
                    return this.starten(interaction, lobbyId, lobby);
                case 'absagen':
                    return this.absagen(interaction, lobbyId, lobby);
            }
        });
    }

    // Der Button hängt an einer ephemeren Nachricht (Ping-Pong auf der eigenen Karte), die Runde geht an alle.
    private async eroeffnen(interaction: ButtonInteraction) {
        const userId = interaction.user.id;
        if (!await this.kannMitspielen(interaction)) return;
        // Dieselbe Pause wie beim Herausfordern, sonst stünde der Kanal schnell voller Runden.
        if (!await tierchenPingPongService.beginnePause(userId)) {
            return interaction.followUp(nurFuerDich('Immer langsam. In einer halben Minute kannst du die nächste Runde eröffnen.'));
        }
        const lobbyId = interaction.id;
        try {
            const lobby: RundlaufLobby = {eroeffnerId: userId, teilnehmer: [userId]};
            // Vor dem Posten: sonst gäbe es kurz Buttons ohne Runde dahinter.
            await tierchenRundlaufService.speichere(lobbyId, lobby);
            await interaction.followUp(await baueLobby(interaction.guild, lobbyId, lobby));
        } catch (error) {
            await tierchenPingPongService.beendePause(userId).catch(warneUndWeiter('Tierchen-Rundlauf: Pause nicht aufgehoben'));
            throw error;
        }
        await interaction.editReply({content: 'Die Runde steht im Kanal. Jetzt brauchst du nur noch Mitspieler.', components: []})
            .catch(warneUndWeiter('Tierchen-Rundlauf: Hinweis nicht aktualisiert'));
    }

    private async beitreten(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby) {
        const userId = interaction.user.id;
        if (lobby.teilnehmer.includes(userId)) {
            // Trotzdem neu zeichnen: vielleicht kam beim letzten Mal nur die Anzeige nicht an.
            await schreibeInNachricht(interaction, await baueLobby(interaction.guild, lobbyId, lobby));
            return interaction.followUp(nurFuerDich('Dein Tierchen steht schon an der Platte.'));
        }
        if (lobby.teilnehmer.length >= MAX_RUNDLAUF_TIERE) {
            return interaction.followUp(nurFuerDich(`An der Platte ist kein Platz mehr. Mehr als ${MAX_RUNDLAUF_TIERE} Tierchen werden zum Gedränge.`));
        }
        if (!await this.kannMitspielen(interaction)) return;
        await this.aendere(interaction, lobbyId, {...lobby, teilnehmer: [...lobby.teilnehmer, userId]});
    }

    private async verlassen(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby) {
        const userId = interaction.user.id;
        if (userId === lobby.eroeffnerId) {
            return interaction.followUp(nurFuerDich('Du hast die Runde eröffnet. Wenn du nicht mehr magst, sag sie über **Absagen** ab.'));
        }
        if (!lobby.teilnehmer.includes(userId)) return interaction.followUp(nurFuerDich('Dein Tierchen steht gar nicht an der Platte.'));
        await this.aendere(interaction, lobbyId, {...lobby, teilnehmer: lobby.teilnehmer.filter(id => id !== userId)});
    }

    private async starten(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby) {
        if (interaction.user.id !== lobby.eroeffnerId) return interaction.followUp(nurFuerDich('Losspielen kann nur, wer die Runde eröffnet hat.'));
        const {mitspieler} = await holeMitspieler(interaction.guild, lobby);
        // Die Runde kann Tage offen sein. Wer inzwischen im Wald ist, steht nicht mehr an der Platte. Das
        // sollen alle sehen, bevor es losgeht, deshalb startet erst der nächste Klick.
        const da = lobby.teilnehmer.filter(id => mitspieler.has(id) && mitspieler.get(id)!.tierchen.zustand !== 'wald');
        if (da.length < lobby.teilnehmer.length) {
            await this.aendere(interaction, lobbyId, {...lobby, teilnehmer: da});
            return interaction.followUp(nurFuerDich('Nicht mehr alle sind da: Wer beleidigt im Wald ist, steht nicht mehr an der Platte. Klick nochmal auf **Losspielen**, wenn es trotzdem losgehen soll.'));
        }
        if (da.length < MIN_RUNDLAUF_TIERE) {
            return interaction.followUp(nurFuerDich(`Für einen Rundlauf braucht es mindestens ${MIN_RUNDLAUF_TIERE} Tierchen.`));
        }

        const ergebnis = spieleRundlauf(da);
        await this.beende(interaction, lobbyId, lobby,
            rundlaufBericht(mitspieler, ergebnis, waehleGruende(ergebnis.raus.length), waehleZufaellig(PINGPONG_ENDE_ZEILEN)));
        await tierchenService.spieleRundlauf(da, ergebnis.siegerId).catch(warneUndWeiter('Tierchen-Rundlauf nicht vollständig gezählt'));
    }

    private async absagen(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby) {
        if (interaction.user.id !== lobby.eroeffnerId) return interaction.followUp(nurFuerDich('Absagen kann nur, wer die Runde eröffnet hat.'));
        const namen = await holeAnzeigenamen(interaction.guild, [lobby.eroeffnerId], 'Tierchen-Rundlauf');
        await this.beende(interaction, lobbyId, lobby, `**${namen.get(lobby.eroeffnerId)!}** hat den Rundlauf abgesagt. ${waehleZufaellig(RUNDLAUF_ABSAGEN)}`);
    }

    // Erst speichern, dann anzeigen: scheitert nur die Anzeige, stimmt sie nach dem nächsten Klick wieder.
    private async aendere(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby): Promise<void> {
        await tierchenRundlaufService.speichere(lobbyId, lobby);
        await schreibeInNachricht(interaction, await baueLobby(interaction.guild, lobbyId, lobby));
    }

    // Erst die Runde weg, dann der Text: so spielt sie niemand zweimal. Kommt der Text nicht an, ist sie
    // wieder offen, und gezählt wurde noch nichts.
    private async beende(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby, content: string): Promise<void> {
        await tierchenRundlaufService.beende(lobbyId);
        try {
            await schreibeInNachricht(interaction, {content, components: [], allowedMentions: OHNE_PING});
        } catch (error) {
            await tierchenRundlaufService.speichere(lobbyId, lobby).catch(warneUndWeiter('Tierchen-Rundlauf: Runde nicht wieder geöffnet'));
            throw error;
        }
    }

    // Beantwortet den Klick gleich mit, wenn es nicht geht.
    private async kannMitspielen(interaction: ButtonInteraction): Promise<boolean> {
        const tierchen = await tierchenService.getTierchen(interaction.user.id);
        if (tierchen && tierchen.zustand !== 'wald') return true;
        await interaction.followUp(tierchen
            ? nurFuerDich('Dein Tierchen ist gerade beleidigt im Wald. Füttere es einmal, dann rennt es wieder mit.')
            : findenAngebot(interaction.user.id, 'Zum Mitrennen brauchst du selbst ein Tierchen. Magst du schauen, wer dir zuläuft?'));
        return false;
    }
}

export default new TierchenRundlaufHandler();
