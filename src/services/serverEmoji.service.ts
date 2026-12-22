import client from '../client.js';
import config from '../../config.json' with {type: 'json'};

// Ein Custom-Emoji des Servers als Nachrichten-Markup (<:name:id>), gesucht per Name im Cache (den der
// GuildExpressions-Intent aktuell hält). null, wenn es das Emoji (nicht mehr) gibt: der Aufrufer lässt
// es dann einfach weg. client nur im Funktionskörper (Zirkular-Import-Falle, siehe CLAUDE.md).
// Eigene Datei, damit Tests nur diesen Baustein mocken und nicht client mitziehen.
// Abnehmer: Ping-Pong-Erfolge (67 und 69).
export function serverEmoji(name: string): string | null {
    return client.guilds.cache.get(config.GUILD_ID)?.emojis.cache.find(emoji => emoji.name === name)?.toString() ?? null;
}
