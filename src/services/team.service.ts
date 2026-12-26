import {Guild} from 'discord.js';
import redisService from './redis.service.js';
import client from '../client.js';
import config from '../../config.json' with {type: 'json'};

// Die vier Teams (Feuer, Wasser, Luft, Erde), zunächst nur für Ping-Pong. Wer Ping-Pong-Punkte bekommt,
// bekommt sie auch für sein Team, am Monatsende kommt das beste Team in die Ruhmeshalle. Siehe
// docs/features/teams.md.
//
// Ein Team ist eine Discord-Rolle, die Rolle ist die Wahrheit: wer sie trägt, gehört dazu. Welche Rolle
// zu welchem Team gehört und welches Emoji es trägt, wird auf /config gesetzt. Gemeinsamer Baustein:
// Ping-Pong (Gutschrift, Bestenliste), Season-Abrechnung, Ruhmeshalle, /teamwahl, /diagnose, /config.
// client nur in Funktionskörpern (Zirkular-Import-Falle, siehe CLAUDE.md).

export type TeamId = 'feuer' | 'wasser' | 'luft' | 'erde';

export interface Team {
    id: TeamId;
    name: string;
    // Gilt, solange auf /config keins gesetzt ist oder das gesetzte Server-Emoji gelöscht wurde.
    vorgabeEmoji: string;
}

// Fest, es kommen keine dazu. Die Reihenfolge ist zugleich die Anzeige-Reihenfolge bei Gleichstand.
export const TEAMS: readonly Team[] = [
    {id: 'feuer', name: 'Feuer', vorgabeEmoji: '🔥'},
    {id: 'wasser', name: 'Wasser', vorgabeEmoji: '💧'},
    {id: 'luft', name: 'Luft', vorgabeEmoji: '💨'},
    {id: 'erde', name: 'Erde', vorgabeEmoji: '🌍'},
];

// Ab diesem Monat wird gezählt. Davor kann man sich schon ein Team aussuchen, Punkte gibt es aber keine,
// und abgerechnet wird erst der Januar: sonst kürte die erste Abrechnung ein Dezember-Siegerteam aus den
// paar Tagen zwischen Deploy und Monatswechsel.
export const TEAM_START = '2027-01';

export function teamwertungLaeuft(monat: string): boolean {
    // YYYY-MM sortiert als String genauso wie chronologisch.
    return monat >= TEAM_START;
}

export function istTeamId(wert: string): wert is TeamId {
    return TEAMS.some(team => team.id === wert);
}

export function teamVon(id: TeamId): Team {
    return TEAMS.find(team => team.id === id)!;
}

const KEYS = {
    // Rollen-ID je Team (über /config gesetzt).
    rolle: (team: TeamId) => `TEAM:ROLLE:${team}`,
    // Emoji je Team (über /config gesetzt): Unicode-Zeichen oder die ID eines Server-Emojis, wie beim
    // Morgengruß (deuteEmojiEingabe). Fehlt es, gilt die Vorgabe.
    emoji: (team: TeamId) => `TEAM:EMOJI:${team}`,
    // Sorted Set der laufenden Season: Wert = TeamId, Score = gesammelte Punkte. Wird mit den
    // persönlichen Punkten am Monatswechsel gelöscht.
    punkte: 'TEAM:PUNKTE',
    // Set der User-IDs, die schon einmal über /teamwahl einem Team beigetreten sind. Unterscheidet den
    // freien ersten Beitritt vom Wiedereintritt nach einem Austritt (der zählt als Wechsel).
    beigetreten: 'TEAM:BEIGETRETEN',
    // Hash: Feld = User-ID, Wert = Monat (YYYY-MM) des letzten Wechsels. Einer pro Kalendermonat.
    wechsel: 'TEAM:WECHSEL',
    // Hash: Feld = YYYY-MM, Wert = JSON {team, punkte}. Eigener Hash neben der Champion-Ruhmeshalle,
    // weil es ein Siegerteam ohne Champion geben kann: Team-Punkte gehen bei Niederlagen nicht verloren.
    ruhmeshalle: 'TEAM:RUHMESHALLE',
};

export interface TeamRuhmeshalleEintrag {
    monat: string;
    team: TeamId;
    punkte: number;
}

// Ein Team, wie es in Discord-Nachrichten erscheint: Emoji fertig als Markup.
export interface TeamAnzeige extends Team {
    rolleId: string | null;
    emoji: string;
}

// Taugt ein (über deuteEmojiEingabe gedeuteter) Wert als Button-Emoji? Server-Emojis kommen als ID und
// sind schon geprüft. Bei Unicode ist deuteEmojiEingabe für den Morgengruß gebaut und großzügig (jede Folge
// von Emoji-Bestandteilen bis 16 Zeichen, also auch "🔥🔥" oder "#🔥"). Auf einem Button verwirft Discord
// das, und mit ihm die ganze /teamwahl-Nachricht. Hier deshalb: genau ein Zeichen (Graphem), und das ist
// ein Bild-Emoji, eine Flagge (zwei Regionalbuchstaben) oder eine Tastenkappe wie 1️⃣.
export function istButtonEmoji(wert: string): boolean {
    if (/^\d{17,20}$/.test(wert)) return true;
    const zeichen = [...new Intl.Segmenter('de', {granularity: 'grapheme'}).segment(wert)];
    if (zeichen.length !== 1) return false;
    return /\p{Extended_Pictographic}/u.test(wert)
        || /^\p{Regional_Indicator}{2}$/u.test(wert)
        || /^[0-9#*]\uFE0F?\u20E3$/u.test(wert);
}

// Gespeichertes Emoji für eine Discord-Nachricht: Unicode direkt, Server-Emoji als <:name:id>. Ein
// gelöschtes Server-Emoji fällt auf die Vorgabe zurück, damit nie eine Lücke dasteht.
export function emojiMarkup(gespeichert: string | null, vorgabe: string, guild: Guild | undefined): string {
    if (!gespeichert) return vorgabe;
    if (!/^\d+$/.test(gespeichert)) return gespeichert;
    return guild?.emojis.cache.get(gespeichert)?.toString() ?? vorgabe;
}

class TeamService {
    async getRolle(team: TeamId): Promise<string | null> {
        return redisService.get(KEYS.rolle(team));
    }

    async setRolle(team: TeamId, rolleId: string): Promise<void> {
        await redisService.set(KEYS.rolle(team), rolleId);
    }

    async removeRolle(team: TeamId): Promise<void> {
        await redisService.delete(KEYS.rolle(team));
    }

    async getEmoji(team: TeamId): Promise<string | null> {
        return redisService.get(KEYS.emoji(team));
    }

    async setEmoji(team: TeamId, emoji: string): Promise<void> {
        await redisService.set(KEYS.emoji(team), emoji);
    }

    async removeEmoji(team: TeamId): Promise<void> {
        await redisService.delete(KEYS.emoji(team));
    }

    // Alle vier Teams mit Rolle und fertigem Emoji, in fester Reihenfolge.
    async holeTeams(): Promise<TeamAnzeige[]> {
        const guild = client.guilds.cache.get(config.GUILD_ID);
        return Promise.all(TEAMS.map(async (team) => {
            const [rolleId, emoji] = await Promise.all([this.getRolle(team.id), this.getEmoji(team.id)]);
            return {...team, rolleId, emoji: emojiMarkup(emoji, team.vorgabeEmoji, guild)};
        }));
    }

    // Das Team einer Person aus ihren Rollen. NUR aus dem Cache, nie members.fetch: das hier läuft in der
    // PUNKTE_SCHLANGE, und dort warteten sonst alle Spiele auf Discord. Der Cache ist vollständig, weil der
    // Bot mit dem GuildMembers-Intent alle Mitglieder lädt. null, wenn die Person kein Team hat, nicht
    // (mehr) im Cache ist oder mehr als eine Team-Rolle trägt (von Hand vergeben, /diagnose meldet das).
    async holeTeam(userId: string): Promise<TeamId | null> {
        const member = client.guilds.cache.get(config.GUILD_ID)?.members.cache.get(userId);
        if (!member) return null;

        const rollen = await Promise.all(TEAMS.map(async team => ({team: team.id, rolleId: await this.getRolle(team.id)})));
        const treffer = rollen.filter(({rolleId}) => rolleId && member.roles.cache.has(rolleId));
        return treffer.length === 1 ? treffer[0].team : null;
    }

    // Schreibt dem Team einer Person Punkte gut, wenn die Teamwertung in diesem Monat schon läuft und die
    // Person in genau einem Team ist. ZINCRBY reicht: anders als beim persönlichen Score gibt es keine
    // Untergrenze und keine Adventsregel, die den alten Stand bräuchte.
    async schreibeGut(userId: string, punkte: number, monat: string): Promise<void> {
        if (punkte <= 0 || !teamwertungLaeuft(monat)) return;
        const team = await this.holeTeam(userId);
        if (!team) return;
        await redisService.incrementSortedSet(KEYS.punkte, team, punkte);
    }

    // Stand der laufenden Season, alle vier Teams (auch mit 0), absteigend; bei Gleichstand in fester
    // Reihenfolge.
    async holeStand(): Promise<{team: TeamId; punkte: number}[]> {
        const eintraege = await redisService.getSortedSetAll(KEYS.punkte);
        const punkte = new Map(eintraege.map(eintrag => [eintrag.value, eintrag.score]));
        return TEAMS
            .map(team => ({team: team.id, punkte: punkte.get(team.id) ?? 0}))
            .sort((a, b) => b.punkte - a.punkte);
    }

    async setzePunkteZurueck(): Promise<void> {
        await redisService.delete(KEYS.punkte);
    }

    // Wie bei der Champion-Ruhmeshalle: nur schreiben, wenn der Monat noch leer ist (HSETNX). Bricht die
    // Abrechnung nach dem Eintrag ab, läuft sie eine Minute später erneut und darf den Sieger nicht durch
    // einen Rest ersetzen.
    async addRuhmeshalleEintrag(monat: string, team: TeamId, punkte: number): Promise<boolean> {
        return redisService.setHashFieldIfAbsent(KEYS.ruhmeshalle, monat, JSON.stringify({team, punkte}));
    }

    // Unlesbare Einträge werden übersprungen (Muster getRuhmeshalle im Ping-Pong-Service).
    async getRuhmeshalle(): Promise<TeamRuhmeshalleEintrag[]> {
        const alle = await redisService.getHashAll(KEYS.ruhmeshalle);
        const eintraege: TeamRuhmeshalleEintrag[] = [];
        for (const [monat, wert] of Object.entries(alle)) {
            try {
                const {team, punkte} = JSON.parse(wert) as {team?: string; punkte?: number};
                if (typeof team === 'string' && istTeamId(team) && typeof punkte === 'number') {
                    eintraege.push({monat, team, punkte});
                    continue;
                }
            } catch {
                // fällt unten in die Warnung
            }
            console.warn('Unlesbarer Team-Ruhmeshallen-Eintrag übersprungen:', monat, wert);
        }
        return eintraege;
    }

    async istSchonBeigetreten(userId: string): Promise<boolean> {
        return (await redisService.getSetMembers(KEYS.beigetreten)).includes(userId);
    }

    async merkeBeitritt(userId: string): Promise<void> {
        await redisService.addToSet(KEYS.beigetreten, userId);
    }

    async getLetzterWechsel(userId: string): Promise<string | null> {
        return redisService.getHashField(KEYS.wechsel, userId);
    }

    async merkeWechsel(userId: string, monat: string): Promise<void> {
        await redisService.setHashField(KEYS.wechsel, userId, monat);
    }
}

export default new TeamService();
