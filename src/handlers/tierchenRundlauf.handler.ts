import {ActionRowBuilder, ButtonBuilder, ButtonInteraction, ButtonStyle, Guild} from 'discord.js';
import tierchenService, {Tierchen} from '../services/tierchen.service.js';
import tierchenPingPongService from '../services/tierchenPingPong.service.js';
import tierchenRundlaufService, {
    MAX_RUNDLAUF_TIERE, MIN_RUNDLAUF_TIERE, RundlaufLobby, rundlaufSchlange, spieleRundlauf,
} from '../services/tierchenRundlauf.service.js';
import {holeAnzeigenamen} from '../services/anzeigename.service.js';
import {beschreibeFehler, istDiscordAussetzer, warneUndWeiter} from '../services/fehler.service.js';
import {nacheinander} from '../services/warteschlange.service.js';
import {waehleZufaellig} from '../services/zufall.service.js';
import {PINGPONG_ENDE_ZEILEN, RUNDLAUF_ABSAGEN, RUNDLAUF_RAUS_ZEILEN} from '../data/tierchenPingPong.js';
import {findenAngebot, nurFuerDich, OHNE_PING, RUNDLAUF_PREFIX, rundlaufId, tierName} from './tierchen.handler.js';
import {gross, mitArt, schreibeInNachricht} from './tierchenGemeinsam.js';

// Der Rundlauf der Tierchen (seit 1.133.0, siehe docs/features/tierchen.md). Wie das Duell getrennt vom
// Ping-Pong der Menschen: keine Punkte, keine Serien, keine Erfolge, keine Teams. Und ohne jeden Ping.

const KONTEXT = 'Tierchen-Rundlauf';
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
        holeAnzeigenamen(guild, [eroeffnerId, ...teilnehmer], KONTEXT),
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

// Ein Hinweis nur für die klickende Person. Er geht erst raus, wenn die Schlange wieder frei ist.
type Hinweis = ReturnType<typeof nurFuerDich> | ReturnType<typeof findenAngebot> | null;

// Scheitert die Bestätigung (Klick zu spät angekommen, Discord hakt), zählt der Klick trotzdem: dann läuft
// alles über die Nachricht selbst, siehe schreibeInNachricht. Nur Hinweise gehen verloren.
async function bestaetige(interaction: ButtonInteraction): Promise<void> {
    try {
        await interaction.deferUpdate();
    } catch (error) {
        console.warn(`${KONTEXT}: Klick nicht bestätigt, bearbeite die Nachricht direkt: ${beschreibeFehler(error)}`);
    }
}

class TierchenRundlaufHandler {
    async handleButton(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(RUNDLAUF_PREFIX)) return;
        const [aktion, lobbyId] = interaction.customId.slice(RUNDLAUF_PREFIX.length).split(':');
        if (aktion === 'eroeffnen') {
            await interaction.deferUpdate();
            return this.eroeffnen(interaction);
        }

        // Sofort bestätigen (in der Schlange läuft Discords 3-Sekunden-Frist weiter) UND sofort anstellen,
        // sonst entscheidet Discords Antwortzeit über die Reihenfolge der Klicks.
        const bestaetigung = bestaetige(interaction);
        const hinweis = await nacheinander(rundlaufSchlange(lobbyId), async () => {
            await bestaetigung;
            return this.bearbeite(interaction, aktion, lobbyId);
        });
        if (hinweis && interaction.deferred) await interaction.followUp(hinweis);
    }

    private async bearbeite(interaction: ButtonInteraction, aktion: string, lobbyId: string): Promise<Hinweis> {
        const lobby = await tierchenRundlaufService.hole(lobbyId);
        if (!lobby) {
            await this.raeumeAuf(interaction).catch(warneUndWeiter(`${KONTEXT}: eingeschlafene Runde nicht aufgeräumt`));
            return nurFuerDich(VORBEI);
        }
        switch (aktion) {
            case 'beitreten':
                return this.beitreten(interaction, lobbyId, lobby);
            case 'verlassen':
                return this.verlassen(interaction, lobbyId, lobby);
            case 'starten':
                return this.starten(interaction, lobbyId, lobby);
            case 'absagen':
                return this.absagen(interaction, lobbyId, lobby);
            default:
                return null;
        }
    }

    // Der Button hängt an einer ephemeren Nachricht (Ping-Pong auf der eigenen Karte), die Runde geht an alle.
    private async eroeffnen(interaction: ButtonInteraction) {
        const userId = interaction.user.id;
        const hindernis = await this.hindernis(userId);
        if (hindernis) return interaction.followUp(hindernis);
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
            await tierchenPingPongService.beendePause(userId).catch(warneUndWeiter(`${KONTEXT}: Pause nicht aufgehoben`));
            // Nach einem Aussetzer kann die Runde doch im Kanal stehen, dann soll sie auch spielbar sein.
            if (!istDiscordAussetzer(error)) {
                await tierchenRundlaufService.beende(lobbyId).catch(warneUndWeiter(`${KONTEXT}: Runde nicht gelöscht`));
            }
            throw error;
        }
        await interaction.editReply({content: 'Die Runde steht im Kanal. Jetzt brauchst du nur noch Mitspieler.', components: []})
            .catch(warneUndWeiter(`${KONTEXT}: Hinweis nicht aktualisiert`));
    }

    private async beitreten(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby): Promise<Hinweis> {
        const userId = interaction.user.id;
        if (lobby.teilnehmer.includes(userId)) {
            await this.zeichne(interaction, lobbyId, lobby);
            return nurFuerDich('Dein Tierchen steht schon an der Platte.');
        }
        if (lobby.teilnehmer.length >= MAX_RUNDLAUF_TIERE) {
            await this.zeichne(interaction, lobbyId, lobby);
            return nurFuerDich(`An der Platte ist kein Platz mehr. Mehr als ${MAX_RUNDLAUF_TIERE} Tierchen werden zum Gedränge.`);
        }
        const hindernis = await this.hindernis(userId);
        if (hindernis) return hindernis;
        await this.aendere(interaction, lobbyId, {...lobby, teilnehmer: [...lobby.teilnehmer, userId]});
        return null;
    }

    private async verlassen(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby): Promise<Hinweis> {
        const userId = interaction.user.id;
        if (userId === lobby.eroeffnerId) {
            return nurFuerDich('Du hast die Runde eröffnet. Wenn du nicht mehr magst, sag sie über **Absagen** ab.');
        }
        if (!lobby.teilnehmer.includes(userId)) {
            await this.zeichne(interaction, lobbyId, lobby);
            return nurFuerDich('Dein Tierchen steht nicht an der Platte.');
        }
        await this.aendere(interaction, lobbyId, {...lobby, teilnehmer: lobby.teilnehmer.filter(id => id !== userId)});
        return null;
    }

    private async starten(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby): Promise<Hinweis> {
        if (interaction.user.id !== lobby.eroeffnerId) return nurFuerDich('Losspielen kann nur, wer die Runde eröffnet hat.');
        const {mitspieler} = await holeMitspieler(interaction.guild, lobby);
        // Die Runde kann Tage offen sein. Wer inzwischen im Wald ist, steht nicht mehr an der Platte. Das
        // sollen alle sehen, bevor es losgeht, deshalb startet erst der nächste Klick.
        const da = lobby.teilnehmer.filter(id => mitspieler.has(id) && mitspieler.get(id)!.tierchen.zustand !== 'wald');
        const zuWenige = da.length < MIN_RUNDLAUF_TIERE;
        if (da.length < lobby.teilnehmer.length) {
            await this.aendere(interaction, lobbyId, {...lobby, teilnehmer: da});
            return nurFuerDich('Nicht mehr alle sind da: Wer beleidigt im Wald ist, steht nicht mehr an der Platte. ' + (zuWenige
                ? `Jetzt sind es zu wenige, es braucht mindestens ${MIN_RUNDLAUF_TIERE} Tierchen.`
                : 'Klick nochmal auf **Losspielen**, wenn es trotzdem losgehen soll.'));
        }
        if (zuWenige) {
            await this.zeichne(interaction, lobbyId, lobby);
            return nurFuerDich(`Für einen Rundlauf braucht es mindestens ${MIN_RUNDLAUF_TIERE} Tierchen.`);
        }

        const ergebnis = spieleRundlauf(da);
        await this.beende(interaction, lobbyId, lobby,
            rundlaufBericht(mitspieler, ergebnis, waehleGruende(ergebnis.raus.length), waehleZufaellig(PINGPONG_ENDE_ZEILEN)));
        await tierchenService.spieleRundlauf(da, ergebnis.siegerId).catch(warneUndWeiter(`${KONTEXT} nicht vollständig gezählt`));
        return null;
    }

    private async absagen(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby): Promise<Hinweis> {
        if (interaction.user.id !== lobby.eroeffnerId) return nurFuerDich('Absagen kann nur, wer die Runde eröffnet hat.');
        const namen = await holeAnzeigenamen(interaction.guild, [lobby.eroeffnerId], KONTEXT);
        await this.beende(interaction, lobbyId, lobby, `**${namen.get(lobby.eroeffnerId)!}** hat den Rundlauf abgesagt. ${waehleZufaellig(RUNDLAUF_ABSAGEN)}`);
        return null;
    }

    // Erst speichern, dann anzeigen. Scheitert nur die Anzeige, zeigt die Nachricht eine alte Liste. Deshalb
    // zeichnen auch die Klicks neu, die nichts ändern, deren Antwort aber von der Liste abhängt.
    private async aendere(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby): Promise<void> {
        await tierchenRundlaufService.speichere(lobbyId, lobby);
        await this.zeichne(interaction, lobbyId, lobby);
    }

    private async zeichne(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby): Promise<void> {
        await schreibeInNachricht(interaction, await baueLobby(interaction.guild, lobbyId, lobby), KONTEXT);
    }

    // Erst die Runde weg, dann der Text: so spielt sie niemand zweimal. Kommt der Text nicht an, ist sie
    // wieder offen, und gezählt wurde noch nichts.
    private async beende(interaction: ButtonInteraction, lobbyId: string, lobby: RundlaufLobby, content: string): Promise<void> {
        await tierchenRundlaufService.beende(lobbyId);
        try {
            await schreibeInNachricht(interaction, {content, components: [], allowedMentions: OHNE_PING}, KONTEXT);
        } catch (error) {
            await tierchenRundlaufService.speichere(lobbyId, lobby).catch(warneUndWeiter(`${KONTEXT}: Runde nicht wieder geöffnet`));
            throw error;
        }
    }

    // Die Runde ist abgelaufen, die Buttons stehen noch da. Frisch geholt, denn ein später Klick kann auch
    // eine gerade gespielte Runde treffen, und deren Bericht darf nicht überschrieben werden.
    private async raeumeAuf(interaction: ButtonInteraction): Promise<void> {
        const nachricht = await interaction.message.fetch();
        if (nachricht.components.length === 0) return;
        await nachricht.edit({content: 'Dieser Rundlauf ist eingeschlafen, bevor es losging.', components: [], allowedMentions: OHNE_PING});
    }

    // Warum diese Person gerade nicht mitspielen kann, oder null.
    private async hindernis(userId: string): Promise<Hinweis> {
        const tierchen = await tierchenService.getTierchen(userId);
        if (!tierchen) return findenAngebot(userId, 'Zum Mitrennen brauchst du selbst ein Tierchen. Magst du schauen, wer dir zuläuft?');
        if (tierchen.zustand === 'wald') return nurFuerDich('Dein Tierchen ist gerade beleidigt im Wald. Füttere es einmal, dann rennt es wieder mit.');
        return null;
    }
}

export default new TierchenRundlaufHandler();
