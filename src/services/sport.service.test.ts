import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../services/redis.service.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
        addToList: vi.fn(),
        removeFromList: vi.fn(),
        getList: vi.fn(),
        incrementSortedSet: vi.fn(),
        removeFromSortedSet: vi.fn(),
        getSortedSet: vi.fn(),
        getSortedSetAll: vi.fn(),
        getSortedSetByScore: vi.fn(),
        countSortedSetByScore: vi.fn(),
        setSortedSet: vi.fn(),
        setHashField: vi.fn(),
        getHashAll: vi.fn(),
        deleteHashField: vi.fn(),
    }
}));

import redisService from '../services/redis.service.js';
import sportService from './sport.service.js';
import { SportEntry } from '../types/sport.js';

const mockEntry = (overrides: Partial<SportEntry> = {}): SportEntry => ({
    id: 'test-id-123',
    userId: 'user-123',
    activity: 'laufen',
    kilometers: 10,
    createdAt: new Date().toISOString(),
    ...overrides,
});

describe('SportService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('editEntry', () => {
        it('berechnet die Differenz beim Bearbeiten korrekt', async () => {
            const entry = mockEntry({ kilometers: 10 });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            await sportService.editEntry('user-123', 'test-id-123', 15);

            expect(redisService.incrementSortedSet).toHaveBeenCalledWith(
                'SPORT:HIGHSCORE',
                'user-123',
                5  // diff: 15 - 10 = 5
            );
        });

        it('aktualisiert die Minutensumme um die Differenz', async () => {
            const entry = mockEntry({ kilometers: 10, minutes: 30 });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.editEntry(
                'user-123',
                'test-id-123',
                10,
                45
            );

            expect(result?.minutes).toBe(45);
            expect(redisService.incrementSortedSet).toHaveBeenCalledWith(
                'SPORT:MINUTEN',
                'user-123',
                15
            );
        });

        it('behält die Kilometer bei, wenn nur Aktivitätsminuten geändert werden', async () => {
            const entry = mockEntry({ kilometers: 10, minutes: 30 });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.editEntry(
                'user-123',
                'test-id-123',
                undefined,
                45
            );

            expect(result?.kilometers).toBe(10);
            expect(result?.minutes).toBe(45);

            expect(redisService.incrementSortedSet).not.toHaveBeenCalledWith(
                'SPORT:HIGHSCORE',
                'user-123',
                expect.any(Number)
            );

            expect(redisService.incrementSortedSet).toHaveBeenCalledWith(
                'SPORT:MINUTEN',
                'user-123',
                15
            );
        });

        it('behält vorhandene Aktivitätsminuten, wenn keine neuen Minuten angegeben werden', async () => {
            const entry = mockEntry({ kilometers: 10, minutes: 30 });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.editEntry(
                'user-123',
                'test-id-123',
                12
            );

            expect(result?.kilometers).toBe(12);
            expect(result?.minutes).toBe(30);

            expect(redisService.incrementSortedSet).toHaveBeenCalledWith(
                'SPORT:HIGHSCORE',
                'user-123',
                2
            );

            expect(redisService.incrementSortedSet).not.toHaveBeenCalledWith(
                'SPORT:MINUTEN',
                'user-123',
                expect.any(Number)
            );
        });

        it('gibt null zurück wenn der Eintrag nicht existiert', async () => {
            vi.mocked(redisService.get).mockResolvedValue(null);

            const result = await sportService.editEntry('user-123', 'nicht-vorhanden', 15);

            expect(result).toBeNull();
            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });

        it('gibt null zurück wenn der Eintrag einem anderen User gehört', async () => {
            const entry = mockEntry({ userId: 'anderer-user' });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.editEntry('user-123', 'test-id-123', 15);

            expect(result).toBeNull();
            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });
    });

    describe('getGesamtMinuten', () => {
        it('summiert die Aktivitätsminuten aller User', async () => {
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([
                { value: 'user-1', score: 30 },
                { value: 'user-2', score: 45 },
            ] as any);

            const gesamt = await sportService.getGesamtMinuten();

            expect(redisService.getSortedSetAll).toHaveBeenCalledWith('SPORT:MINUTEN');
            expect(gesamt).toBe(75);
        });
    });

    describe('editLastEntry', () => {
        it('bearbeitet den zuletzt eingetragenen Eintrag (letztes Listenelement, rPush)', async () => {
            const entry = mockEntry({ id: 'neuester', kilometers: 10 });
            vi.mocked(redisService.getList).mockResolvedValue(['aeltester', 'mittlerer', 'neuester']);
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.editLastEntry('user-123', 15);

            expect(redisService.get).toHaveBeenCalledWith('SPORT:ENTRY:neuester');
            expect(result?.kilometers).toBe(15);
            expect(redisService.incrementSortedSet).toHaveBeenCalledWith('SPORT:HIGHSCORE', 'user-123', 5);
        });

        it('gibt null zurück wenn der User noch keinen Eintrag hat', async () => {
            vi.mocked(redisService.getList).mockResolvedValue([]);

            const result = await sportService.editLastEntry('user-123', 15);

            expect(result).toBeNull();
            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });
    });

    describe('deleteLastEntry', () => {
        it('löscht den zuletzt eingetragenen Eintrag und gibt ihn zurück', async () => {
            const entry = mockEntry({ id: 'neuester', kilometers: 12 });
            vi.mocked(redisService.getList).mockResolvedValue(['aeltester', 'neuester']);
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.deleteLastEntry('user-123');

            expect(result?.kilometers).toBe(12);
            expect(redisService.delete).toHaveBeenCalledWith('SPORT:ENTRY:neuester');
            // Die gelöschten Kilometer müssen aus der Bestenliste wieder abgezogen werden.
            expect(redisService.incrementSortedSet).toHaveBeenCalledWith('SPORT:HIGHSCORE', 'user-123', -12);
        });

        it('zieht die Kilometer nur einmal ab, wenn der Befehl doppelt ankommt', async () => {
            let gespeichert: string | null = JSON.stringify(mockEntry({ id: 'neuester', kilometers: 12 }));
            vi.mocked(redisService.getList).mockResolvedValue(['neuester']);
            vi.mocked(redisService.get).mockImplementation(async () => gespeichert);
            vi.mocked(redisService.delete).mockImplementation(async () => { gespeichert = null; });

            const ergebnisse = await Promise.all([1, 2].map(() => sportService.deleteLastEntry('user-123')));

            expect(ergebnisse.filter(e => e !== null)).toHaveLength(1);
            expect(redisService.incrementSortedSet).toHaveBeenCalledTimes(1);
        });

        it('gibt null zurück wenn der User keinen Eintrag hat', async () => {
            vi.mocked(redisService.getList).mockResolvedValue([]);

            const result = await sportService.deleteLastEntry('user-123');

            expect(result).toBeNull();
            expect(redisService.delete).not.toHaveBeenCalled();
        });
    });

    describe('getUserEntries', () => {
        it('filtert null-Einträge heraus wenn ein Entry in Redis fehlt', async () => {
            const entry = mockEntry();
            vi.mocked(redisService.getList).mockResolvedValue(['test-id-123', 'fehlt-in-redis']);
            vi.mocked(redisService.get)
                .mockResolvedValueOnce(JSON.stringify(entry))
                .mockResolvedValueOnce(null);

            const result = await sportService.getUserEntries('user-123');

            expect(result).toHaveLength(1);
            expect(result[0].id).toBe('test-id-123');
        });

        it('gibt leeres Array zurück wenn der User keine Einträge hat', async () => {
            vi.mocked(redisService.getList).mockResolvedValue([]);

            const result = await sportService.getUserEntries('user-123');

            expect(result).toEqual([]);
        });
    });

    describe('getIndexedEntries', () => {
        it('gibt alle Einträge aus dem globalen Index zurück', async () => {
            const entry1 = mockEntry({
                id: 'entry-1',
                kilometers: 5,
            });
            const entry2 = mockEntry({
                id: 'entry-2',
                kilometers: 10,
            });

            vi.mocked(redisService.getSortedSetByScore).mockResolvedValue([
                'entry-1',
                'entry-2',
            ]);

            vi.mocked(redisService.get)
                .mockResolvedValueOnce(JSON.stringify(entry1))
                .mockResolvedValueOnce(JSON.stringify(entry2));

            const result = await sportService.getIndexedEntries();

            expect(redisService.getSortedSetByScore).toHaveBeenCalledWith(
                'SPORT:ENTRIES',
                -Infinity,
                Infinity
            );
            expect(result).toEqual([entry1, entry2]);
        });

        it('filtert fehlende Einträge aus dem globalen Index heraus', async () => {
            const entry = mockEntry({ id: 'entry-1' });

            vi.mocked(redisService.getSortedSetByScore).mockResolvedValue([
                'entry-1',
                'fehlt-in-redis',
            ]);

            vi.mocked(redisService.get)
                .mockResolvedValueOnce(JSON.stringify(entry))
                .mockResolvedValueOnce(null);

            const result = await sportService.getIndexedEntries();

            expect(result).toEqual([entry]);
        });
    });

    describe('getEntriesSince', () => {
        it('lädt nur Einträge ab dem angegebenen Startzeitpunkt', async () => {
            const genauZumStart = mockEntry({
                id: 'start',
                createdAt: '2026-10-01T00:00:00.000Z',
            });
            const danach = mockEntry({
                id: 'danach',
                createdAt: '2026-10-02T12:00:00.000Z',
            });

            const startDate = new Date('2026-10-01T00:00:00.000Z');

            vi.mocked(redisService.getSortedSetByScore).mockResolvedValue([
                'start',
                'danach',
            ]);

            vi.mocked(redisService.get)
                .mockResolvedValueOnce(JSON.stringify(genauZumStart))
                .mockResolvedValueOnce(JSON.stringify(danach));

            const result = await sportService.getEntriesSince(startDate);

            expect(redisService.getSortedSetByScore).toHaveBeenCalledWith(
                'SPORT:ENTRIES',
                startDate.getTime(),
                Infinity
            );

            expect(result).toEqual([
                genauZumStart,
                danach,
            ]);
        });
    });

    describe('hatEintraegeZwischen', () => {
        // Obere Grenze exklusiv: ein Eintrag genau um Mitternacht gehört zum neuen Tag.
        it('fragt den Index von "von" bis eine Millisekunde vor "bis" ab', async () => {
            const von = new Date('2026-11-21T00:00:00.000Z');
            const bis = new Date('2026-11-22T00:00:00.000Z');
            vi.mocked(redisService.countSortedSetByScore).mockResolvedValue(1);

            expect(await sportService.hatEintraegeZwischen(von, bis)).toBe(true);
            expect(redisService.countSortedSetByScore).toHaveBeenCalledWith(
                'SPORT:ENTRIES',
                von.getTime(),
                bis.getTime() - 1
            );
        });

        it('meldet false ohne Einträge im Zeitraum', async () => {
            vi.mocked(redisService.countSortedSetByScore).mockResolvedValue(0);

            expect(await sportService.hatEintraegeZwischen(new Date(0), new Date(1000))).toBe(false);
        });
    });

    describe('addEntry', () => {
        it('speichert den Eintrag, verknüpft ihn mit dem User und erhöht die Bestenliste', async () => {
            const entry = await sportService.addEntry('user-123', 'laufen', 10);

            expect(entry.userId).toBe('user-123');
            expect(entry.activity).toBe('laufen');
            expect(entry.kilometers).toBe(10);
            expect(redisService.set).toHaveBeenCalledWith(`SPORT:ENTRY:${entry.id}`, JSON.stringify(entry));
            expect(redisService.addToList).toHaveBeenCalledWith('SPORT:USER:user-123', entry.id);
            expect(redisService.incrementSortedSet).toHaveBeenCalledWith('SPORT:HIGHSCORE', 'user-123', 10);
        });

        it('speichert Aktivitätsminuten und erhöht die Minutensumme', async () => {
            const entry = await sportService.addEntry('user-123', 'krafttraining', 0, 45);

            expect(entry.minutes).toBe(45);
            expect(redisService.incrementSortedSet).toHaveBeenCalledWith(
                'SPORT:MINUTEN',
                'user-123',
                45
            );
        });

        it('fügt den Eintrag dem globalen Index mit Erfassungszeitpunkt hinzu', async () => {
            const entry = await sportService.addEntry('user-123', 'laufen', 10);

            expect(redisService.setSortedSet).toHaveBeenCalledWith(
                'SPORT:ENTRIES',
                entry.id,
                Date.parse(entry.createdAt)
            );
        });
    });

    describe('deleteEntry', () => {
        it('gibt false zurück wenn der Eintrag nicht existiert', async () => {
            vi.mocked(redisService.get).mockResolvedValue(null);

            const result = await sportService.deleteEntry('user-123', 'nicht-vorhanden');

            expect(result).toBe(false);
            expect(redisService.incrementSortedSet).not.toHaveBeenCalled();
        });

        it('zieht beim Löschen auch die Aktivitätsminuten ab', async () => {
            const entry = mockEntry({ kilometers: 0, minutes: 45 });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.deleteEntry('user-123', 'test-id-123');

            expect(result).toBe(true);
            expect(redisService.incrementSortedSet).toHaveBeenCalledWith(
                'SPORT:MINUTEN',
                'user-123',
                -45
            );
        });

        it('entfernt den Eintrag aus dem globalen Index', async () => {
            const entry = mockEntry({ id: 'test-id-123' });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.deleteEntry('user-123', 'test-id-123');

            expect(result).toBe(true);
            expect(redisService.removeFromSortedSet).toHaveBeenCalledWith(
                'SPORT:ENTRIES',
                'test-id-123'
            );
        });

        it('löscht bestehende Einträge ohne Aktivitätsminuten weiterhin korrekt', async () => {
            const entry = mockEntry({ kilometers: 10 });
            delete (entry as Partial<SportEntry>).minutes;

            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.deleteEntry('user-123', 'test-id-123');

            expect(result).toBe(true);
            expect(redisService.incrementSortedSet).toHaveBeenCalledWith(
                'SPORT:HIGHSCORE',
                'user-123',
                -10
            );
            expect(redisService.incrementSortedSet).not.toHaveBeenCalledWith(
                'SPORT:MINUTEN',
                'user-123',
                expect.any(Number)
            );
        });

        it('gibt false zurück wenn der Eintrag einem anderen User gehört', async () => {
            const entry = mockEntry({ userId: 'anderer-user' });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.deleteEntry('user-123', 'test-id-123');

            expect(result).toBe(false);
            expect(redisService.delete).not.toHaveBeenCalled();
        });

        it('löscht den Eintrag und zieht die Kilometer von der Bestenliste ab', async () => {
            const entry = mockEntry({ kilometers: 10 });
            vi.mocked(redisService.get).mockResolvedValue(JSON.stringify(entry));

            const result = await sportService.deleteEntry('user-123', 'test-id-123');

            expect(result).toBe(true);
            expect(redisService.delete).toHaveBeenCalledWith('SPORT:ENTRY:test-id-123');
            expect(redisService.removeFromList).toHaveBeenCalledWith('SPORT:USER:user-123', 'test-id-123');
            expect(redisService.incrementSortedSet).toHaveBeenCalledWith('SPORT:HIGHSCORE', 'user-123', -10);
        });
    });

    describe('setKilometer', () => {
        it('setzt den Kilometerstand eines Users direkt', async () => {
            await sportService.setKilometer('user-123', 42);

            expect(redisService.setSortedSet).toHaveBeenCalledWith('SPORT:HIGHSCORE', 'user-123', 42);
        });
    });

    describe('addLegacyKilometer', () => {
        it('erhöht die Bestenliste für den Legacy-Dummy-User', async () => {
            await sportService.addLegacyKilometer(100);

            expect(redisService.incrementSortedSet).toHaveBeenCalledWith('SPORT:HIGHSCORE', 'LEGACY_KILOMETERS', 100);
        });
    });

    describe('getLegacyKilometer', () => {
        it('liest den aktuellen Bestandskilometer-Wert aus der Bestenliste', async () => {
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([
                { value: 'user-1', score: 30 },
                { value: 'LEGACY_KILOMETERS', score: 250 },
            ] as any);

            const wert = await sportService.getLegacyKilometer();

            expect(wert).toBe(250);
        });

        it('gibt 0 zurück wenn kein Legacy-Eintrag existiert', async () => {
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([{ value: 'user-1', score: 30 }] as any);

            expect(await sportService.getLegacyKilometer()).toBe(0);
        });
    });

    describe('setLegacyKilometer', () => {
        it('setzt den Bestandskilometer-Wert direkt', async () => {
            await sportService.setLegacyKilometer(500);

            expect(redisService.setSortedSet).toHaveBeenCalledWith('SPORT:HIGHSCORE', 'LEGACY_KILOMETERS', 500);
            expect(redisService.removeFromSortedSet).not.toHaveBeenCalled();
        });

        it('entfernt den Legacy-Eintrag ganz wenn auf 0 gesetzt wird', async () => {
            await sportService.setLegacyKilometer(0);

            expect(redisService.removeFromSortedSet).toHaveBeenCalledWith('SPORT:HIGHSCORE', 'LEGACY_KILOMETERS');
            expect(redisService.setSortedSet).not.toHaveBeenCalled();
        });
    });

    describe('getGesamtKilometer', () => {
        it('summiert alle Einträge, nicht nur die Top 10', async () => {
            // 11 Einträge - mehr als das Top-10-Limit von getSortedSet, um sicherzustellen,
            // dass getGesamtKilometer wirklich getSortedSetAll (ungekürzt) nutzt.
            const elfEintraege = Array.from({ length: 11 }, (_, i) => ({ value: `user-${i}`, score: 10 }));
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue(elfEintraege as any);

            const gesamt = await sportService.getGesamtKilometer();

            expect(redisService.getSortedSetAll).toHaveBeenCalledWith('SPORT:HIGHSCORE');
            expect(redisService.getSortedSet).not.toHaveBeenCalled();
            expect(gesamt).toBe(110);
        });

        it('gibt 0 zurück wenn noch niemand etwas eingetragen hat', async () => {
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([]);

            const gesamt = await sportService.getGesamtKilometer();

            expect(gesamt).toBe(0);
        });
    });

    describe('getAlleKilometer', () => {
        it('liefert alle Stände als Map userId -> km (inkl. Legacy-Dummy)', async () => {
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([
                { value: 'user-1', score: 128.5 },
                { value: 'LEGACY_KILOMETERS', score: 1250 },
            ] as any);

            expect(await sportService.getAlleKilometer()).toEqual({
                'user-1': 128.5,
                LEGACY_KILOMETERS: 1250,
            });
            expect(redisService.getSortedSetAll).toHaveBeenCalledWith('SPORT:HIGHSCORE');
        });

        it('gibt ein leeres Objekt zurück wenn noch nichts eingetragen ist', async () => {
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([]);

            expect(await sportService.getAlleKilometer()).toEqual({});
        });
    });

    describe('setMilestone', () => {
        it('speichert den Meilenstein als Hash-Feld mit announced=false', async () => {
            await sportService.setMilestone(2000, 'Yay, 2000 km!');

            expect(redisService.setHashField).toHaveBeenCalledWith(
                'SPORT:MILESTONES',
                '2000',
                JSON.stringify({kilometers: 2000, text: 'Yay, 2000 km!', announced: false})
            );
        });
    });

    describe('getMilestones', () => {
        it('parst und sortiert die Meilensteine aufsteigend nach Kilometern', async () => {
            vi.mocked(redisService.getHashAll).mockResolvedValue({
                '2000': JSON.stringify({kilometers: 2000, text: 'B', announced: false}),
                '500': JSON.stringify({kilometers: 500, text: 'A', announced: true}),
            });

            const milestones = await sportService.getMilestones();

            expect(milestones.map(m => m.kilometers)).toEqual([500, 2000]);
        });
    });

    describe('removeMilestone', () => {
        it('entfernt einen vorhandenen Meilenstein und gibt true zurück', async () => {
            vi.mocked(redisService.getHashAll).mockResolvedValue({
                '2000': JSON.stringify({kilometers: 2000, text: 'B', announced: false}),
            });

            const result = await sportService.removeMilestone(2000);

            expect(result).toBe(true);
            expect(redisService.deleteHashField).toHaveBeenCalledWith('SPORT:MILESTONES', '2000');
        });

        it('gibt false zurück wenn kein Meilenstein bei der Kilometerzahl existiert', async () => {
            vi.mocked(redisService.getHashAll).mockResolvedValue({});

            const result = await sportService.removeMilestone(2000);

            expect(result).toBe(false);
            expect(redisService.deleteHashField).not.toHaveBeenCalled();
        });
    });

    describe('checkAndMarkReachedMilestones', () => {
        it('meldet einen Meilenstein bei zwei gleichzeitigen Einträgen nur einmal', async () => {
            let gespeichert = JSON.stringify({kilometers: 100, text: 'x', announced: false});
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([{value: 'u1', score: 120}] as any);
            vi.mocked(redisService.getHashAll).mockImplementation(async () => ({'100': gespeichert}));
            vi.mocked(redisService.setHashField).mockImplementation(async (_k, _f, wert) => { gespeichert = wert; });

            const erreicht = await Promise.all([1, 2].map(() => sportService.checkAndMarkReachedMilestones()));

            expect(erreicht.flat()).toHaveLength(1);
        });

        it('markiert nur noch nicht angekündigte, erreichte Meilensteine und gibt sie zurück', async () => {
            // Gesamtsumme = 2500
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([{value: 'u1', score: 2500}] as any);
            vi.mocked(redisService.getHashAll).mockResolvedValue({
                '1000': JSON.stringify({kilometers: 1000, text: '1k', announced: true}),   // schon gefeiert
                '2000': JSON.stringify({kilometers: 2000, text: '2k', announced: false}),  // jetzt erreicht
                '3000': JSON.stringify({kilometers: 3000, text: '3k', announced: false}),  // noch nicht erreicht
            });

            const reached = await sportService.checkAndMarkReachedMilestones();

            expect(reached.map(m => m.kilometers)).toEqual([2000]);
            // 2000 wird als announced=true zurückgeschrieben
            expect(redisService.setHashField).toHaveBeenCalledWith(
                'SPORT:MILESTONES',
                '2000',
                JSON.stringify({kilometers: 2000, text: '2k', announced: true})
            );
            // 3000 bleibt unangetastet
            expect(redisService.setHashField).not.toHaveBeenCalledWith(
                'SPORT:MILESTONES',
                '3000',
                expect.anything()
            );
        });

        it('gibt ein leeres Array zurück wenn keine neue Schwelle erreicht wurde', async () => {
            vi.mocked(redisService.getSortedSetAll).mockResolvedValue([{value: 'u1', score: 100}] as any);
            vi.mocked(redisService.getHashAll).mockResolvedValue({
                '2000': JSON.stringify({kilometers: 2000, text: '2k', announced: false}),
            });

            const reached = await sportService.checkAndMarkReachedMilestones();

            expect(reached).toEqual([]);
            expect(redisService.setHashField).not.toHaveBeenCalled();
        });
    });

    describe('Ankündigungskanal', () => {
        it('setzt und liest den Ankündigungskanal', async () => {
            await sportService.setAnnouncementChannel('channel-123');
            expect(redisService.set).toHaveBeenCalledWith('SPORT:ANNOUNCEMENT_CHANNEL', 'channel-123');

            vi.mocked(redisService.get).mockResolvedValue('channel-123');
            expect(await sportService.getAnnouncementChannel()).toBe('channel-123');
        });
    });
});
