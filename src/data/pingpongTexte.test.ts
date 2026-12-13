import {describe, expect, it} from 'vitest';
import {
    ABFUHR_BOT,
    ABFUHR_COOLDOWN,
    ABFUHR_SELBST,
    ABLEHNUNGEN,
    ABSAGEN,
    ANSAGE_ERFUELLT,
    ANSAGE_GEPLATZT,
    ANSAGE_HERAUSFORDERUNGEN,
    DUELL_FLAVORS_ALLGEMEIN,
    DUELL_FLAVORS_KLAR,
    DUELL_FLAVORS_KNAPP,
    DUELL_FLAVORS_ZU_NULL,
    HERAUSFORDERUNGEN,
    PARTNER_SPRINGT_AB,
    PECH_BEENDET,
    PECH_LAEUFT,
    PECH_REKORD,
    RUNDLAUF_SIEGE,
    SERIE_ENDET,
    SERIE_LAEUFT,
    SERIE_REKORD,
    TAKTIK_FLAVORS,
    TAKTIK_HERAUSFORDERUNGEN,
} from './pingpongTexte.js';

// Die Texte wechseln zufällig, die Handler-Tests prüfen deshalb nur Person und Zahl. Damit das
// trägt, muss JEDE Fassung beides enthalten - genau einmal, sonst stünde jemand doppelt da.
const kommtEinmalVor = (text: string, teil: string) => expect(text.split(teil)).toHaveLength(2);

describe('pingpongTexte', () => {
    it('Zwei-Personen-Fassungen nennen beide genau einmal', () => {
        const listen = [HERAUSFORDERUNGEN, ANSAGE_HERAUSFORDERUNGEN, TAKTIK_HERAUSFORDERUNGEN,
            ABLEHNUNGEN, PARTNER_SPRINGT_AB];
        for (const liste of listen) {
            for (const fassung of liste) {
                const text = fassung('<@111>', '<@222>');
                kommtEinmalVor(text, '<@111>');
                kommtEinmalVor(text, '<@222>');
            }
        }
    });

    it('Ansage-Herausforderungen sagen den eigenen Sieg an', () => {
        for (const fassung of ANSAGE_HERAUSFORDERUNGEN) {
            expect(fassung('<@111>', '<@222>')).toMatch(/\*\*eigenen? Sieg\*\*/);
        }
    });

    it('Person-und-Zahl-Fassungen nennen beides genau einmal', () => {
        for (const liste of [SERIE_LAEUFT, SERIE_ENDET, PECH_LAEUFT, PECH_BEENDET, ANSAGE_ERFUELLT, ANSAGE_GEPLATZT]) {
            for (const fassung of liste) {
                const text = fassung('<@111>', 47);
                kommtEinmalVor(text, '<@111>');
                kommtEinmalVor(text, '47');
            }
        }
    });

    it('Absagen nennen Person und Spiel', () => {
        for (const fassung of ABSAGEN) {
            const text = fassung('<@111>', 'den Rundlauf');
            kommtEinmalVor(text, '<@111>');
            kommtEinmalVor(text, 'den Rundlauf');
        }
    });

    it('Rundlauf-Siege nennen die Person und den Rundlauf', () => {
        for (const fassung of RUNDLAUF_SIEGE) {
            const text = fassung('<@111>');
            kommtEinmalVor(text, '<@111>');
            expect(text).toContain('Rundlauf');
        }
    });

    it('der Cooldown nennt die Restzeit', () => {
        for (const fassung of ABFUHR_COOLDOWN) {
            expect(fassung(17)).toContain('**17s**');
        }
    });

    // Projektkonvention: Bot-Antworten sind emojifrei (CLAUDE.md, Emoji-Sparsamkeit).
    it('bleibt emojifrei', () => {
        const feste = [...DUELL_FLAVORS_ALLGEMEIN, ...DUELL_FLAVORS_ZU_NULL, ...DUELL_FLAVORS_KLAR,
            ...DUELL_FLAVORS_KNAPP, ...Object.values(TAKTIK_FLAVORS).flat(), ...SERIE_REKORD, ...PECH_REKORD,
            ...ABFUHR_SELBST, ...ABFUHR_BOT];
        const gebaut = [
            ...[HERAUSFORDERUNGEN, ANSAGE_HERAUSFORDERUNGEN, TAKTIK_HERAUSFORDERUNGEN, ABLEHNUNGEN,
                PARTNER_SPRINGT_AB].flatMap(l => l.map(f => f('a', 'b'))),
            ...[SERIE_LAEUFT, SERIE_ENDET, PECH_LAEUFT, PECH_BEENDET].flatMap(l => l.map(f => f('a', 2))),
            ...RUNDLAUF_SIEGE.map(f => f('a')), ...ABFUHR_COOLDOWN.map(f => f(5)),
        ];
        for (const text of [...feste, ...gebaut]) {
            expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
        }
    });
});
