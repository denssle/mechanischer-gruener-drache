import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../services/event.service.js', () => ({
    default: {
        getEvents: vi.fn(),
    }
}));

import eventService from '../services/event.service.js';
import eventHandler, { parseGermanDateTime, formatRemaining, randomNoEventReply, NO_EVENT_REPLIES, baueCountdown, MAX_WEITERE_EVENTS } from './event.handler.js';

describe('parseGermanDateTime', () => {
    it('parst ein gültiges Datum ohne Uhrzeit', () => {
        expect(parseGermanDateTime('24.12.2026', null)).toBe(new Date(2026, 11, 24, 0, 0, 0, 0).getTime());
    });

    it('parst Datum + Uhrzeit', () => {
        expect(parseGermanDateTime('24.12.2026', '18:30')).toBe(new Date(2026, 11, 24, 18, 30, 0, 0).getTime());
    });

    it('lehnt ein falsches Datumsformat ab', () => {
        expect(parseGermanDateTime('2026-12-24', null)).toBeNull();
    });

    it('lehnt einen ungültigen Kalendertag ab', () => {
        expect(parseGermanDateTime('32.01.2026', null)).toBeNull();
        expect(parseGermanDateTime('29.02.2027', null)).toBeNull(); // kein Schaltjahr
    });

    it('lehnt eine ungültige Uhrzeit ab', () => {
        expect(parseGermanDateTime('24.12.2026', '25:00')).toBeNull();
        expect(parseGermanDateTime('24.12.2026', '18-30')).toBeNull();
    });
});

describe('formatRemaining', () => {
    const min = 60000, hour = 3600000, day = 86400000;

    it('formatiert Tage und Stunden', () => {
        expect(formatRemaining(2 * day + 3 * hour)).toBe('2 Tage und 3 Stunden');
    });

    it('nutzt Singular bei genau einem Tag', () => {
        expect(formatRemaining(day)).toBe('1 Tag');
    });

    it('zeigt Stunden und Minuten wenn es keine ganzen Tage mehr sind', () => {
        expect(formatRemaining(3 * hour + 12 * min)).toBe('3 Stunden und 12 Minuten');
    });

    it('fällt auf "weniger als eine Minute" zurück', () => {
        expect(formatRemaining(30000)).toBe('weniger als eine Minute');
    });
});

describe('randomNoEventReply', () => {
    it('liefert immer eine Variante aus NO_EVENT_REPLIES', () => {
        for (let i = 0; i < 50; i++) {
            expect(NO_EVENT_REPLIES).toContain(randomNoEventReply());
        }
    });
});

describe('baueCountdown', () => {
    const jetzt = new Date(2026, 11, 21, 12, 0).getTime();
    const tag = 86400000;
    const unix = (ts: number) => Math.floor(ts / 1000);

    it('liefert null ohne Events', () => {
        expect(baueCountdown([], jetzt)).toBeNull();
    });

    it('zeigt bei einem Event nur den Countdown, ohne "Danach"', () => {
        const text = baueCountdown([{ id: 'a', timestamp: jetzt + 3 * tag, title: 'LAN-Party' }], jetzt)!;
        expect(text).toContain('Noch **3 Tage** bis zum nächsten Event – **LAN-Party**!');
        expect(text).not.toContain('Danach');
    });

    it('listet weitere Events unter "Danach", das nächste steht im Countdown', () => {
        const text = baueCountdown([
            { id: 'a', timestamp: jetzt + tag, title: 'Grillen' },
            { id: 'b', timestamp: jetzt + 10 * tag, title: 'LAN-Party' },
            { id: 'c', timestamp: jetzt + 20 * tag },
        ], jetzt)!;
        expect(text).toContain('bis zum nächsten Event – **Grillen**!');
        expect(text).toContain(`Danach:\n- **LAN-Party** – <t:${unix(jetzt + 10 * tag)}:F>`);
        // Ohne Titel nur der Termin, kein leerer Gedankenstrich
        expect(text).toContain(`\n- <t:${unix(jetzt + 20 * tag)}:F>`);
    });

    it('kürzt lange Listen und nennt den Rest nur als Zahl', () => {
        const events = Array.from({ length: MAX_WEITERE_EVENTS + 3 }, (_, i) =>
            ({ id: String(i), timestamp: jetzt + (i + 1) * tag, title: `Event ${i}` }));
        const text = baueCountdown(events, jetzt)!;
        expect(text).toContain(`Event ${MAX_WEITERE_EVENTS}`);
        expect(text).not.toContain(`Event ${MAX_WEITERE_EVENTS + 1}**`);
        expect(text).toContain('…und 2 weitere');
    });

    it('meldet ein heute schon begonnenes Event und zählt trotzdem zum nächsten herunter', () => {
        const text = baueCountdown([
            { id: 'a', timestamp: jetzt - 3600000, title: 'Frühstück' },
            { id: 'b', timestamp: jetzt + 2 * tag, title: 'Grillen' },
        ], jetzt)!;
        expect(text).toMatch(/^\*\*Frühstück\*\* ist da – es ist so weit!/);
        expect(text).toContain('bis zum nächsten Event – **Grillen**!');
        expect(text).not.toContain('Danach');
    });
});

describe('EventHandler', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    const futureDatum = `01.01.${new Date().getFullYear() + 2}`;

    const mockInteraction = (opts: { isAdmin?: boolean; datum?: string; uhrzeit?: string | null; titel?: string | null } = {}) => ({
        memberPermissions: { has: vi.fn().mockReturnValue(opts.isAdmin ?? true) },
        options: {
            getString: vi.fn((name: string) => {
                if (name === 'datum') return opts.datum ?? futureDatum;
                if (name === 'uhrzeit') return opts.uhrzeit ?? null;
                if (name === 'titel') return opts.titel ?? null;
                return null;
            }),
        },
        reply: vi.fn(),
    } as any);

    describe('handleCountdown', () => {
        it('antwortet mit einem spielerischen Fallback wenn kein Event gesetzt ist', async () => {
            vi.mocked(eventService.getEvents).mockResolvedValue([]);
            const interaction = mockInteraction();

            await eventHandler.handleCountdown(interaction);

            expect(interaction.reply).toHaveBeenCalledTimes(1);
            expect(NO_EVENT_REPLIES).toContain(interaction.reply.mock.calls[0][0]);
        });

        it('zeigt den Countdown für ein zukünftiges Event mit Titel', async () => {
            vi.mocked(eventService.getEvents).mockResolvedValue([{ id: 'e', timestamp: Date.now() + 3 * 86400000, title: 'LAN-Party' }]);
            const interaction = mockInteraction();

            await eventHandler.handleCountdown(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({content: expect.stringContaining('bis zum nächsten Event'), allowedMentions: {parse: []}}));
            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({content: expect.stringContaining('LAN-Party')}));
        });

        it('zeigt den Countdown ohne Titel neutral (ohne Gedankenstrich-Teil)', async () => {
            vi.mocked(eventService.getEvents).mockResolvedValue([{ id: 'e', timestamp: Date.now() + 3 * 86400000 }]);
            const interaction = mockInteraction();

            await eventHandler.handleCountdown(interaction);

            const reply = interaction.reply.mock.calls[0][0].content;
            expect(reply).toContain('bis zum nächsten Event!');
            expect(reply).not.toContain('–');
        });

        it('meldet wenn das Event schon da/vorbei ist', async () => {
            vi.mocked(eventService.getEvents).mockResolvedValue([{ id: 'e', timestamp: Date.now() - 1000, title: 'LAN-Party' }]);
            const interaction = mockInteraction();

            await eventHandler.handleCountdown(interaction);

            expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({content: expect.stringContaining('so weit'), allowedMentions: {parse: []}}));
        });
    });

    describe('handleHilfe', () => {
        it('listet die Event-Befehle auf', async () => {
            const interaction = mockInteraction();

            await eventHandler.handleHilfe(interaction);

            const reply = interaction.reply.mock.calls[0][0].content;
            expect(reply).toContain('/event countdown');
            // Admin-Aktionen (setzen/entfernen) werden in der Hilfe bewusst nicht mehr gelistet.
            expect(reply).not.toContain('/event setzen');
            expect(reply).not.toContain('/event entfernen');
        });
    });
});
