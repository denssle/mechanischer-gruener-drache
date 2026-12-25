import {randomUUID} from 'crypto';
import redisService from './redis.service.js';
import {nacheinander} from './warteschlange.service.js';
import {SportEntry, SportActivity, SportMilestone} from '../types/sport.js';

const KEYS = {
    entry: (id: string) => `SPORT:ENTRY:${id}`,
    userEntries: (userId: string) => `SPORT:USER:${userId}`,
    allEntries: 'SPORT:ENTRIES',
    highscore: 'SPORT:HIGHSCORE',
    minutes: 'SPORT:MINUTEN',
    milestones: 'SPORT:MILESTONES',
    announcementChannel: 'SPORT:ANNOUNCEMENT_CHANNEL',
    lastDailyPost: 'SPORT:LAST_DAILY_POST',
};

const DUMMY_USER_ID = 'LEGACY_KILOMETERS';

// Löschen und Bearbeiten lesen den Eintrag und verrechnen ihn mit den Summen. Doppelt abgeschickt,
// zöge das Löschen die Kilometer sonst zweimal ab.
const eintragsSchlange = (userId: string) => `sport-eintraege:${userId}`;

class SportService {
    async addEntry(userId: string, activity: SportActivity, kilometers: number, minutes?: number): Promise<SportEntry> {
        const entry: SportEntry = {
            id: randomUUID(),
            userId,
            activity,
            kilometers,
            minutes,
            createdAt: new Date().toISOString(),
        };

        await redisService.set(KEYS.entry(entry.id), JSON.stringify(entry));
        await redisService.addToList(KEYS.userEntries(userId), entry.id);
        await redisService.setSortedSet(KEYS.allEntries, entry.id, Date.parse(entry.createdAt));
        await redisService.incrementSortedSet(KEYS.highscore, userId, kilometers);

        if (minutes !== undefined) {
            await redisService.incrementSortedSet(KEYS.minutes, userId, minutes);
        }

        return entry;
    }

    async deleteEntry(userId: string, entryId: string): Promise<boolean> {
        return nacheinander(eintragsSchlange(userId), () => this.loescheEintrag(userId, entryId));
    }

    private async loescheEintrag(userId: string, entryId: string): Promise<boolean> {
        const entryString = await redisService.get(KEYS.entry(entryId));
        if (!entryString) return false;

        const entry: SportEntry = JSON.parse(entryString);
        if (entry.userId !== userId) return false;

        await redisService.delete(KEYS.entry(entryId));
        await redisService.removeFromList(KEYS.userEntries(userId), entryId);
        await redisService.removeFromSortedSet(KEYS.allEntries, entryId);
        await redisService.incrementSortedSet(KEYS.highscore, userId, -entry.kilometers);

        if (entry.minutes !== undefined) {
            await redisService.incrementSortedSet(KEYS.minutes, userId, -entry.minutes);
        }

        return true;
    }

    // Vorher hieß es sinngemäß: Setze Kilometer auf den neuen Wert,
    // jetzt heißt es: Wenn neue Kilometer vorhanden sind, setze sie - ansonsten behalte die alten;
    // damit funktionieren jetzt beide Werte nach demselben Prinzip.
    async editEntry(userId: string, entryId: string, newKilometers?: number, newMinutes?: number): Promise<SportEntry | null> {
        return nacheinander(eintragsSchlange(userId), () => this.aendereEintrag(userId, entryId, newKilometers, newMinutes));
    }

    private async aendereEintrag(userId: string, entryId: string, newKilometers?: number, newMinutes?: number): Promise<SportEntry | null> {
        const entryString = await redisService.get(KEYS.entry(entryId));
        if (!entryString) return null;

        const entry: SportEntry = JSON.parse(entryString);
        if (entry.userId !== userId) return null;

        const kilometerDiff =
            newKilometers !== undefined
                ? newKilometers - entry.kilometers
                : 0;

        const minutesDiff =
            newMinutes !== undefined
                ? newMinutes - (entry.minutes ?? 0)
                : 0;

        entry.kilometers = newKilometers ?? entry.kilometers;
        entry.minutes = newMinutes ?? entry.minutes;

        await redisService.set(KEYS.entry(entryId), JSON.stringify(entry));

        if (kilometerDiff !== 0) {
            await redisService.incrementSortedSet(
                KEYS.highscore,
                userId,
                kilometerDiff
            );
        }

        if (minutesDiff !== 0) {
            await redisService.incrementSortedSet(
                KEYS.minutes,
                userId,
                minutesDiff
            );
        }

        return entry;
    }

    // Korrigiert den zuletzt eingetragenen Eintrag des Users. Die Eintrags-Liste ist per rPush
    // gefüllt, der letzte Listeneintrag ist also der neueste. null = der User hat noch nichts eingetragen.
    async editLastEntry(userId: string, newKilometers?: number, newMinutes?: number): Promise<SportEntry | null> {
        const entryIds = await redisService.getList(KEYS.userEntries(userId));
        const lastId = entryIds?.at(-1);
        if (!lastId) return null;

        return this.editEntry(userId, lastId, newKilometers, newMinutes);
    }

    // Löscht den zuletzt eingetragenen Eintrag des Users (siehe editLastEntry). Gibt den
    // gelöschten Eintrag zurück, damit der Handler Aktivität/Distanz nennen kann - so sieht
    // man in der Bestätigung, was tatsächlich weg ist. null = nichts zu löschen.
    async deleteLastEntry(userId: string): Promise<SportEntry | null> {
        const entryIds = await redisService.getList(KEYS.userEntries(userId));
        const lastId = entryIds?.at(-1);
        if (!lastId) return null;

        const entryString = await redisService.get(KEYS.entry(lastId));
        if (!entryString) return null;

        const entry: SportEntry = JSON.parse(entryString);
        const deleted = await this.deleteEntry(userId, lastId);

        return deleted ? entry : null;
    }

    private async ladeEintraege(entryIds: string[]): Promise<SportEntry[]> {
        const entries = await Promise.all(
            entryIds.map(async (id) => {
                const entryString = await redisService.get(KEYS.entry(id));
                return entryString
                    ? JSON.parse(entryString) as SportEntry
                    : null;
            })
        );

        return entries.filter((entry): entry is SportEntry => entry !== null);
    }

    async getUserEntries(userId: string): Promise<SportEntry[]> {
        const entryIds = await redisService.getList(KEYS.userEntries(userId));
        if (!entryIds?.length) return [];

        return this.ladeEintraege(entryIds);
    }

    // Der globale Index wird bewusst nicht rückwirkend mit alten Einträgen befüllt.
    // Er enthält nur Einträge ab seiner Einführung und bildet damit die Grundlage
    // für zeitlich begrenzte Auswertungen wie die Ressourcenberechnung in Staffel 2.
    async getIndexedEntries(): Promise<SportEntry[]> {
        const entryIds = await redisService.getSortedSetByScore(
            KEYS.allEntries,
            -Infinity,
            Infinity
        );

        if (!entryIds.length) return [];

        return this.ladeEintraege(entryIds);
    }

    async getEntriesSince(startDate: Date): Promise<SportEntry[]> {
        const entryIds = await redisService.getSortedSetByScore(
            KEYS.allEntries,
            startDate.getTime(),
            Infinity
        );

        if (!entryIds.length) return [];

        return this.ladeEintraege(entryIds);
    }

    // Gibt es im globalen Index mindestens einen Eintrag mit von <= createdAt < bis? Basis dafür, dass der
    // tägliche Aktivitätsstand nur nach Tagen mit Eingabe kommt. Die Scores sind ganze Millisekunden,
    // bis - 1 macht die obere Grenze also exklusiv.
    async hatEintraegeZwischen(von: Date, bis: Date): Promise<boolean> {
        const anzahl = await redisService.countSortedSetByScore(
            KEYS.allEntries,
            von.getTime(),
            bis.getTime() - 1
        );
        return anzahl > 0;
    }

    async setKilometer(userId: string, kilometers: number): Promise<void> {
        await redisService.setSortedSet(KEYS.highscore, userId, kilometers);
    }

    async getGesamtKilometer(): Promise<number> {
        const alle = await redisService.getSortedSetAll(KEYS.highscore);
        return alle.reduce((sum, item) => sum + item.score, 0);
    }

    async getGesamtMinuten(): Promise<number> {
        const alle = await redisService.getSortedSetAll(KEYS.minutes);
        return alle.reduce((sum, item) => sum + item.score, 0);
    }

    // Alle Kilometerstände als Map userId -> km (inklusive des Legacy-Dummy-Users). Basis dafür,
    // dass /config im Mitglied-Dropdown den aktuellen Wert anzeigen kann - setKilometer überschreibt
    // und legt keinen SportEntry an, ohne Anzeige würde man also blind einen Beitrag vernichten.
    async getAlleKilometer(): Promise<Record<string, number>> {
        const alle = await redisService.getSortedSetAll(KEYS.highscore);
        return Object.fromEntries(alle.map(item => [item.value, item.score]));
    }

    async addLegacyKilometer(kilometers: number): Promise<void> {
        await redisService.incrementSortedSet(KEYS.highscore, DUMMY_USER_ID, kilometers);
    }

    async getLegacyKilometer(): Promise<number> {
        const alle = await redisService.getSortedSetAll(KEYS.highscore);
        return alle.find(item => item.value === DUMMY_USER_ID)?.score ?? 0;
    }

    // Setzt die Bestandskilometer direkt (statt zu addieren). 0 (oder weniger) entfernt
    // den Legacy-Eintrag ganz aus der Bestenliste, statt einen 0-Eintrag zu hinterlassen.
    async setLegacyKilometer(kilometers: number): Promise<void> {
        if (kilometers <= 0) {
            await redisService.removeFromSortedSet(KEYS.highscore, DUMMY_USER_ID);
        } else {
            await redisService.setSortedSet(KEYS.highscore, DUMMY_USER_ID, kilometers);
        }
    }

    // Legt einen Meilenstein an bzw. überschreibt einen bestehenden bei gleicher Kilometerzahl.
    // announced startet immer bei false, damit ein neu gesetzter Meilenstein feiern kann.
    async setMilestone(kilometers: number, text: string): Promise<void> {
        const milestone: SportMilestone = {kilometers, text, announced: false};
        await redisService.setHashField(KEYS.milestones, String(kilometers), JSON.stringify(milestone));
    }

    async getMilestones(): Promise<SportMilestone[]> {
        const all = await redisService.getHashAll(KEYS.milestones);
        return Object.values(all)
            .map(value => JSON.parse(value) as SportMilestone)
            .sort((a, b) => a.kilometers - b.kilometers);
    }

    async removeMilestone(kilometers: number): Promise<boolean> {
        const all = await redisService.getHashAll(KEYS.milestones);
        if (!(String(kilometers) in all)) return false;
        await redisService.deleteHashField(KEYS.milestones, String(kilometers));
        return true;
    }

    // Findet alle noch nicht angekündigten Meilensteine, deren Schwelle die Gesamtsumme
    // (getGesamtKilometer - alles zählt) erreicht hat, markiert sie als announced und gibt
    // sie zurück. Das eigentliche Posten übernimmt der Handler (braucht den Discord-Client).
    // Nacheinander, sonst sähen zwei gleichzeitige Einträge denselben Meilenstein als neu und er würde
    // zweimal gefeiert.
    async checkAndMarkReachedMilestones(): Promise<SportMilestone[]> {
        return nacheinander('sport-meilensteine', () => this.markiereErreichteMeilensteine());
    }

    private async markiereErreichteMeilensteine(): Promise<SportMilestone[]> {
        const gesamt = await this.getGesamtKilometer();
        const milestones = await this.getMilestones();

        const newlyReached: SportMilestone[] = [];
        for (const milestone of milestones) {
            if (!milestone.announced && milestone.kilometers <= gesamt) {
                milestone.announced = true;
                await redisService.setHashField(KEYS.milestones, String(milestone.kilometers), JSON.stringify(milestone));
                newlyReached.push(milestone);
            }
        }
        return newlyReached;
    }

    async setAnnouncementChannel(channelId: string): Promise<void> {
        await redisService.set(KEYS.announcementChannel, channelId);
    }

    async getAnnouncementChannel(): Promise<string | null> {
        return redisService.get(KEYS.announcementChannel);
    }

    // Tag (YYYY-MM-DD) des zuletzt geposteten täglichen Kilometerstands. Dient als
    // Doppelpost-Schutz für die Mitternachts-Meldung: gepostet wird nur, wenn heute noch nicht.
    async getLastDailyPostDay(): Promise<string | null> {
        return redisService.get(KEYS.lastDailyPost);
    }

    async setLastDailyPostDay(day: string): Promise<void> {
        await redisService.set(KEYS.lastDailyPost, day);
    }
}

export default new SportService();
