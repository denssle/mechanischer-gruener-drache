import {createClient} from "redis";
import path from 'node:path';
import os from 'node:os';

export const REDIS_KEYS = {
    PING_PONG: "PING_PONG",
} as const;

class RedisService {
    #client = createClient({
        socket: {
            path: path.join(os.homedir(), '.redis', 'sock'),
            tls: false
        }
    });

    constructor() {
        // Ohne Error-Listener crasht ein unhandled 'error'-Event (z.B. bei einem
        // fehlgeschlagenen automatischen Reconnect) den kompletten Bot-Prozess.
        this.#client.on('error', (error) => {
            console.error('❌ Redis-Verbindungsfehler:', error);
        });
    }

    async connect(): Promise<void> {
        if (!this.#client.isOpen) {
            await this.#client.connect();
            console.log("Redis connected");
        }
    }

    // Für die Gesundheitsprüfung (gesundheit.service.ts): true, solange die Verbindung steht.
    get verbunden(): boolean {
        return this.#client.isReady;
    }

    // Ein Wert aus der Redis-Konfiguration, z.B. "save". Die Konfiguration liegt nur auf dem Host
    // (~/.redis/conf), deshalb wird sie live gefragt statt aus dem Repo gelesen.
    async getConfigWert(name: string): Promise<string | null> {
        const ergebnis = await this.#client.configGet(name);
        return ergebnis[name] ?? null;
    }

    // Rohtext eines INFO-Abschnitts (z.B. "persistence"), Zeilen der Form "schluessel:wert".
    async getInfo(abschnitt: string): Promise<string> {
        return this.#client.info(abschnitt);
    }

    async set(key: string, value: string): Promise<string> {
        await this.#client.set(key, value);
        return value;
    }

    async get(key: string): Promise<string | null> {
        return this.#client.get(key);
    }

    async setSortedSet(key: string, value: string, score: number): Promise<void> {
        await this.#client.zAdd(key, {value, score});
    }

    getSortedSet(key: string) {
        return this.#client.zRangeWithScores(key, 0, 9, {
            REV: true
        });
    }

    // Ungekürzt, für Summen über alle Mitglieder statt nur die Top 10 (z.B. Gesamtkilometer).
    getSortedSetAll(key: string) {
        return this.#client.zRangeWithScores(key, 0, -1);
    }

    getSortedSetByScore(key: string, min: number, max: number) {
        return this.#client.zRangeByScore(key, min, max);
    }

    // Nur die Anzahl im Score-Bereich (beide Grenzen inklusiv), ohne die Mitglieder zu laden.
    countSortedSetByScore(key: string, min: number, max: number) {
        return this.#client.zCount(key, min, max);
    }

    async delete(key: string): Promise<void> {
        await this.#client.del(key);
    }

    async addToList(key: string, value: string): Promise<void> {
        await this.#client.rPush(key, value);
    }

    async removeFromList(key: string, value: string): Promise<void> {
        await this.#client.lRem(key, 0, value);
    }

    async getList(key: string): Promise<string[]> {
        return this.#client.lRange(key, 0, -1);
    }

    // Liefert den neuen Wert (ZINCRBY gibt ihn ohnehin zurück).
    async incrementSortedSet(key: string, value: string, increment: number): Promise<number> {
        return Number(await this.#client.zIncrBy(key, increment, value));
    }

    async removeFromSortedSet(key: string, value: string): Promise<void> {
        await this.#client.zRem(key, value);
    }

    // Setzt einen Key mit Ablaufzeit (Sekunden) - u.a. für Cooldowns genutzt.
    async setWithExpiry(key: string, value: string, seconds: number): Promise<void> {
        await this.#client.set(key, value, {EX: seconds});
    }

    // Setzt einen Key mit Ablaufzeit nur, wenn es ihn noch nicht gibt (SET NX EX) - true heißt
    // "du warst zuerst". Prüfen und Setzen in einem Schritt, damit sich kein zweiter Klick dazwischenschiebt.
    async setIfAbsent(key: string, value: string, seconds: number): Promise<boolean> {
        return (await this.#client.set(key, value, {NX: true, EX: seconds})) === 'OK';
    }

    // Verbleibende Lebensdauer eines Keys in Sekunden. Redis liefert -2 (Key existiert nicht)
    // bzw. -1 (kein Ablauf gesetzt); für Cooldown-Zwecke sind beide "kein Cooldown aktiv".
    async getTimeToLive(key: string): Promise<number> {
        return this.#client.ttl(key);
    }

    async setHashField(key: string, field: string, value: string): Promise<void> {
        await this.#client.hSet(key, field, value);
    }

    // Setzt ein Hash-Feld nur, wenn es noch nicht existiert (HSETNX) - true heißt "du warst zuerst".
    // node-redis liefert 0/1 statt eines Boolean, daher der Cast.
    async setHashFieldIfAbsent(key: string, field: string, value: string): Promise<boolean> {
        return Boolean(await this.#client.hSetNX(key, field, value));
    }

    async getHashField(key: string, field: string): Promise<string | null> {
        return (await this.#client.hGet(key, field)) ?? null;
    }

    // Zählt ein Hash-Feld um eins hoch und gibt den neuen Stand zurück.
    async incrementHashField(key: string, field: string): Promise<number> {
        return this.#client.hIncrBy(key, field, 1);
    }

    async getHashAll(key: string): Promise<Record<string, string>> {
        return this.#client.hGetAll(key);
    }

    async deleteHashField(key: string, field: string): Promise<void> {
        await this.#client.hDel(key, field);
    }

    // Existiert das Feld im Hash? Für "bin ich eingetragen?"-Abfragen, ohne den ganzen Hash zu
    // holen. node-redis liefert 0/1 statt eines Boolean, daher der Cast.
    async hashFieldExists(key: string, field: string): Promise<boolean> {
        return Boolean(await this.#client.hExists(key, field));
    }

    // Gibt zurück, ob der Wert neu im Set ist (SADD zählt die hinzugefügten Elemente) - Prüfen und
    // Eintragen in einem Schritt, für "nur beim ersten Mal"-Logik ohne Wettlauf.
    async addToSet(key: string, value: string): Promise<boolean> {
        return (await this.#client.sAdd(key, value)) > 0;
    }

    async getSetMembers(key: string): Promise<string[]> {
        return this.#client.sMembers(key);
    }

    async removeFromSet(key: string, value: string): Promise<void> {
        await this.#client.sRem(key, value);
    }

    // Erhöht einen Zähler um einen (auch gebrochenen) Betrag und gibt den neuen Wert zurück.
    // node-redis liefert das Ergebnis als String, daher parseFloat.
    async incrementFloat(key: string, amount: number): Promise<number> {
        const result = await this.#client.incrByFloat(key, amount);
        return parseFloat(result);
    }

    // Zählt einen Ganzzahl-Zähler um eins hoch und gibt den neuen Stand zurück (INCR legt den
    // Key bei Bedarf mit 0 an). Hochzählen und Lesen in einem Schritt - dadurch kann sich kein
    // zweiter Event-Listener dazwischenschieben.
    async increment(key: string): Promise<number> {
        return this.#client.incr(key);
    }
}

export default new RedisService();