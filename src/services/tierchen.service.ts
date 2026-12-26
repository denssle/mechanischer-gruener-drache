import {createHash} from 'node:crypto';
import redisService from './redis.service.js';
import {waehleZufaellig} from './zufall.service.js';
import {warneUndWeiter} from './fehler.service.js';
import {nacheinander} from './warteschlange.service.js';
import {Gassi, holeGassi} from './gassi.service.js';
import {findeFundstueck, wuerfleFundstueck} from './fundstueck.service.js';
import {TIERCHEN_ARTEN, TierchenArt} from '../data/tierchen.js';
import {Fundstueck} from '../data/tierchenFundstuecke.js';
import {Persoenlichkeit, TIERCHEN_PERSOENLICHKEITEN} from '../data/tierchenPersoenlichkeiten.js';

// Tierchen (/tierchen): jede Person bekommt genau ein zufälliges Tier, jede Art gibt es genau
// einmal. Dokumentiert in docs/features/tierchen.md und docs/datenhaltung.md.

const KEYS = {
    // Hash Art-ID → User-ID, die EINZIGE Quelle dafür, wem was gehört. Das Feld ist die Art, damit
    // HSETNX die Einmaligkeit garantiert. Ein zweiter Hash in Gegenrichtung könnte davon abweichen.
    vergeben: 'TIERCHEN:VERGEBEN',
    spitzname: 'TIERCHEN:SPITZNAME',
    gefuettert: 'TIERCHEN:GEFUETTERT',
    gestreichelt: 'TIERCHEN:GESTREICHELT',
    // Wann das Tier zugelaufen ist, daraus folgen Alter und Adoptionstag. Wird nie überschrieben.
    adoptiert: 'TIERCHEN:ADOPTIERT',
    sucheLock: (userId: string) => `TIERCHEN:SUCHE:${userId}`,
    // Zähler für spätere Erfolge (Stand ab 1.124.0, vorher nicht erfasst). User-ID → Zahl.
    // Die Fütterzahl entscheidet auch mit, ab wann man die Persönlichkeit kennt.
    fuetterZahl: 'TIERCHEN:FUETTER_ZAHL',
    streichelZahl: 'TIERCHEN:STREICHEL_ZAHL',
    // Set je Person: wessen Tiere sie schon gestreichelt hat (Besitzer-IDs, das eigene inklusive).
    gestreichelte: (userId: string) => `TIERCHEN:GESTREICHELTE:${userId}`,
    // Wie oft ein Tier mit anderen gespielt hat, und je Tier mit wem wie oft (Besitzer-ID → Zahl).
    spielZahl: 'TIERCHEN:SPIEL_ZAHL',
    spielgefaehrten: (userId: string) => `TIERCHEN:SPIELGEFAEHRTEN:${userId}`,
    // Was das Tier gerade hütet (Fundstück-ID), nur das neueste, und wie viele es insgesamt mitgebracht hat.
    fundstueck: 'TIERCHEN:FUNDSTUECK',
    fundstueckZahl: 'TIERCHEN:FUNDSTUECK_ZAHL',
    // Gewonnene Matches im Tierchen-Ping-Pong. Niederlagen werden bewusst nicht gezählt.
    pingpongSiege: 'TIERCHEN:PINGPONG_SIEGE',
    // Marker je Paar, die IDs sortiert: wer von beiden klickt, ist egal.
    gespieltMit: (a: string, b: string) => `TIERCHEN:GESPIELT_MIT:${[a, b].sort().join(':')}`,
    // Liste je Jahr: alles, was mit den Tierchen passiert ist, für einen späteren Jahresrückblick.
    protokoll: (jahr: number) => `TIERCHEN:PROTOKOLL:${jahr}`,
    // Marker: ein satter Fütterversuch steht für diese Stunde schon im Protokoll.
    sattGemerkt: (userId: string) => `TIERCHEN:SATT_GEMERKT:${userId}`,
    // Marker: diese Person hat dieses Tier in der letzten Stunde schon gestreichelt.
    gestreicheltVon: (besitzerId: string, userId: string) => `TIERCHEN:GESTREICHELT_VON:${besitzerId}:${userId}`,
};

const LOCK_SEKUNDEN = 10;
// Pro Person und Tier zählt höchstens ein Streicheln pro Stunde, sonst treibt Dauerklicken die Zahl hoch.
// Dieselbe Pause gilt für satte Fütterversuche im Protokoll und fürs Spielen je Paar.
export const STREICHEL_PAUSE_SEKUNDEN = 60 * 60;
const STUNDE = 60 * 60 * 1000;
const TAG = 24 * STUNDE;

export const SATT_BIS = 12 * STUNDE;
export const ZUFRIEDEN_BIS = 3 * TAG;
export const HUNGRIG_BIS = 14 * TAG;

// Ab so vielen Begegnungen (gefüttert, gestreichelt oder gespielt, von wem auch immer) zeigt sich die Persönlichkeit.
export const KENNENLERN_BEGEGNUNGEN = 10;

// Ab so vielen gemeinsamen Spielen kann jemand Lieblingsspielgefährte sein.
export const LIEBLING_AB_SPIELEN = 3;

export type Zustand = 'satt' | 'zufrieden' | 'hungrig' | 'wald';

export interface Tierchen {
    art: TierchenArt;
    spitzname: string | null;
    zustand: Zustand;
    gestreichelt: number;
    gespielt: number;
    pingpongSiege: number;
    // Gefüttert plus gestreichelt plus gespielt. Sinkt nie, daran hängt das Kennenlernen der Persönlichkeit.
    begegnungen: number;
    // null nur, wenn der Zeitpunkt fehlt (Absturz zwischen Vergabe und Speichern).
    adoptiertAm: number | null;
    // Was es gerade hütet. null = noch nichts mitgebracht, oder das Stück ist aus der Liste geflogen.
    fundstueck: Fundstueck | null;
    // Mit wem es am häufigsten spielt. null = noch mit niemandem oft genug.
    liebling: {besitzerId: string; spitzname: string | null} | null;
    // Aus den Sporteinträgen seit der Adoption. null = noch keine Runde.
    gassi: Gassi | null;
}

// Ein Eintrag im Tierchen-Protokoll. Nur IDs und Zeitpunkt, keine Namen und keine Spitznamen
// (nach dem Muster des Ping-Pong-Spielprotokolls, siehe docs/datenhaltung.md).
export interface TierchenEreignis {
    zeit: number;
    aktion: 'gefunden' | 'gefuettert' | 'zurueckgelockt' | 'satt' | 'gestreichelt' | 'gespielt' | 'getauft' | 'mitgebracht' | 'pingpong' | 'rundlauf';
    // Wer geklickt hat und wessen Tier es ist. Beim Spielen spielt das Tier von `von` mit, beim Streicheln können die beiden verschieden sein.
    // Beim Ping-Pong hat das Tier von `von` gegen das von `tier` gewonnen, beim Rundlauf
    // stehen beide für das Siegertier.
    von: string;
    tier: string;
    // Nur bei "gefunden": welche Art.
    art?: string;
    // Nur bei "mitgebracht": welches Fundstück.
    fundstueck?: string;
    // Nur bei "rundlauf": alle, die dabei waren, auch das Siegertier.
    mitspieler?: string[];
}

export type Suchergebnis =
    | {status: 'gefunden' | 'schon_da'; tierchen: Tierchen}
    | {status: 'keins_mehr_frei' | 'suche_laeuft'};

// Wird nur beim Nachschauen berechnet, es gibt keinen Timer. Schlimmer als "wald" wird es nie.
export function berechneZustand(gefuettertAm: number, jetzt: number): Zustand {
    const vergangen = jetzt - gefuettertAm;
    if (vergangen < SATT_BIS) return 'satt';
    if (vergangen < ZUFRIEDEN_BIS) return 'zufrieden';
    if (vergangen < HUNGRIG_BIS) return 'hungrig';
    return 'wald';
}

// Bei Gleichstand entscheidet die ID: Redis liefert die Felder in keiner festen Reihenfolge, und der
// Liebling soll nicht bei jedem Nachschauen ein anderer sein.
export function waehleLiebling(spiele: Record<string, string>): string | null {
    const [bester] = Object.entries(spiele)
        .filter(([, zahl]) => Number(zahl) >= LIEBLING_AB_SPIELEN)
        .sort(([idA, a], [idB, b]) => Number(b) - Number(a) || (idA < idB ? -1 : 1));
    return bester?.[0] ?? null;
}

// Aus Person und Art abgeleitet statt gespeichert: so haben auch die Tiere vom Release-Tag eine, und sie
// bleibt für immer dieselbe. Jede Persönlichkeit bekommt einen Hash, der höchste gewinnt. Kommt eine neue
// dazu, wechseln dadurch nur die Tiere, bei denen sie gewinnt. Mit "Hash modulo Anzahl" wechselten fast alle.
export function persoenlichkeitVon(besitzerId: string, artId: string): Persoenlichkeit {
    const los = (id: string) => createHash('sha256').update(`${besitzerId}:${artId}:${id}`).digest('hex');
    return TIERCHEN_PERSOENLICHKEITEN.reduce((beste, andere) => los(andere.id) > los(beste.id) ? andere : beste);
}

// null, solange man das Tier noch nicht gut genug kennt.
export function bekanntePersoenlichkeit(tierchen: Tierchen, besitzerId: string): Persoenlichkeit | null {
    return tierchen.begegnungen >= KENNENLERN_BEGEGNUNGEN ? persoenlichkeitVon(besitzerId, tierchen.art.id) : null;
}

class TierchenService {
    async getTierchen(userId: string): Promise<Tierchen | null> {
        const vergeben = await redisService.getHashAll(KEYS.vergeben);
        const artId = Object.keys(vergeben).find(id => vergeben[id] === userId);
        if (artId === undefined) return null;

        const [spitzname, gefuettert, gestreichelt, adoptiert, fuetterZahl, spielZahl, spielgefaehrten, fundstueck, pingpongSiege] = await Promise.all([
            redisService.getHashField(KEYS.spitzname, userId),
            redisService.getHashField(KEYS.gefuettert, userId),
            redisService.getHashField(KEYS.gestreichelt, userId),
            redisService.getHashField(KEYS.adoptiert, userId),
            redisService.getHashField(KEYS.fuetterZahl, userId),
            redisService.getHashField(KEYS.spielZahl, userId),
            redisService.getHashAll(KEYS.spielgefaehrten(userId)),
            redisService.getHashField(KEYS.fundstueck, userId),
            redisService.getHashField(KEYS.pingpongSiege, userId),
        ]);
        const lieblingId = waehleLiebling(spielgefaehrten);
        const adoptiertAm = adoptiert === null ? null : Number(adoptiert);
        return {
            // Fliegt eine vergebene Art aus der Liste, behält die Person trotzdem ihr Tier.
            art: TIERCHEN_ARTEN.find(art => art.id === artId) ?? {id: artId, name: 'ein Tierchen unbekannter Art'},
            spitzname,
            // Ohne Zeitstempel (Absturz zwischen Vergabe und erstem Füttern) gilt es als zufrieden.
            zustand: gefuettert === null ? 'zufrieden' : berechneZustand(Number(gefuettert), Date.now()),
            gestreichelt: Number(gestreichelt ?? 0),
            gespielt: Number(spielZahl ?? 0),
            pingpongSiege: Number(pingpongSiege ?? 0),
            begegnungen: Number(gestreichelt ?? 0) + Number(fuetterZahl ?? 0) + Number(spielZahl ?? 0),
            adoptiertAm,
            fundstueck: findeFundstueck(fundstueck),
            liebling: lieblingId === null ? null : {besitzerId: lieblingId, spitzname: await redisService.getHashField(KEYS.spitzname, lieblingId)},
            // Beiwerk: scheitert der Abruf, fehlt nur die Zeile auf der Karte.
            gassi: adoptiertAm === null ? null : await holeGassi(userId, adoptiertAm).catch(warneUndWeiter('Gassirunden nicht geladen')),
        };
    }

    // Alle vergebenen Tierchen für die Galerie (/tierchen alle). Zwei Abrufe, egal wie viele es sind.
    async alleTierchen(): Promise<{userId: string; art: TierchenArt; spitzname: string | null}[]> {
        const [vergeben, spitznamen] = await Promise.all([
            redisService.getHashAll(KEYS.vergeben),
            redisService.getHashAll(KEYS.spitzname),
        ]);
        return Object.entries(vergeben).map(([artId, userId]) => ({
            userId,
            art: TIERCHEN_ARTEN.find(art => art.id === artId) ?? {id: artId, name: 'ein Tierchen unbekannter Art'},
            spitzname: spitznamen[userId] ?? null,
        }));
    }

    async suche(userId: string): Promise<Suchergebnis> {
        // Ohne Lock bekäme, wer den Befehl doppelt abschickt, zwei Tiere. Er läuft von selbst ab.
        // Reihenfolge wichtig: erst der Lock, dann nachsehen.
        const lockBekommen = await redisService.setIfAbsent(KEYS.sucheLock(userId), '1', LOCK_SEKUNDEN);
        const vorhanden = await this.getTierchen(userId);
        if (vorhanden) return {status: 'schon_da', tierchen: vorhanden};
        if (!lockBekommen) return {status: 'suche_laeuft'};

        const vergeben = await redisService.getHashAll(KEYS.vergeben);
        let frei = TIERCHEN_ARTEN.filter(art => !(art.id in vergeben));
        while (frei.length > 0) {
            const art = waehleZufaellig(frei);
            if (await redisService.setHashFieldIfAbsent(KEYS.vergeben, art.id, userId)) {
                const jetzt = Date.now();
                await redisService.setHashField(KEYS.adoptiert, userId, String(jetzt));
                // Zählt nicht als Füttern, das Tier kommt nur satt an.
                await redisService.setHashField(KEYS.gefuettert, userId, String(jetzt));
                await this.protokolliere({zeit: jetzt, aktion: 'gefunden', von: userId, tier: userId, art: art.id});
                return {status: 'gefunden', tierchen: {art, spitzname: null, zustand: 'satt', gestreichelt: 0, gespielt: 0, pingpongSiege: 0, begegnungen: 0, adoptiertAm: jetzt, fundstueck: null, liebling: null, gassi: null}};
            }
            // Jemand anders war in diesem Moment schneller: mit den übrigen weiter.
            frei = frei.filter(andere => andere.id !== art.id);
        }
        return {status: 'keins_mehr_frei'};
    }

    async setSpitzname(userId: string, spitzname: string): Promise<void> {
        await redisService.setHashField(KEYS.spitzname, userId, spitzname);
        await this.protokolliere({zeit: Date.now(), aktion: 'getauft', von: userId, tier: userId});
    }

    // Der Füttern-Button: nachsehen und füttern in EINEM Schritt je Tier. Getrennt sahen zwei schnelle
    // Klicks beide "hungrig", und Fütterzahl und Protokoll zählten doppelt (Review 2026-12-25).
    async fuettereWennNoetig(userId: string): Promise<{tierchen: Tierchen; ergebnis: 'satt' | 'gefuettert' | 'zurueckgelockt'; mitgebracht: Fundstueck | null} | null> {
        return nacheinander(`tierchen:${userId}`, async () => {
            const tierchen = await this.getTierchen(userId);
            if (!tierchen) return null;
            if (tierchen.zustand === 'satt') {
                await this.merkeSatt(userId);
                return {tierchen, ergebnis: 'satt' as const, mitgebracht: null};
            }
            const ausDemWald = tierchen.zustand === 'wald';
            await this.fuettere(userId, ausDemWald);
            // Beiwerk: scheitert das Speichern, war das Füttern trotzdem erfolgreich.
            const mitgebracht = await this.bringeMit(userId, tierchen.fundstueck).catch(warneUndWeiter('Fundstück nicht gespeichert'));
            return {tierchen, ergebnis: ausDemWald ? 'zurueckgelockt' as const : 'gefuettert' as const, mitgebracht};
        });
    }

    private async bringeMit(userId: string, bisher: Fundstueck | null): Promise<Fundstueck | null> {
        const stueck = wuerfleFundstueck(bisher?.id ?? null);
        if (!stueck) return null;
        await redisService.setHashField(KEYS.fundstueck, userId, stueck.id);
        await redisService.incrementHashField(KEYS.fundstueckZahl, userId);
        await this.protokolliere({zeit: Date.now(), aktion: 'mitgebracht', von: userId, tier: userId, fundstueck: stueck.id});
        return stueck;
    }

    // `ausDemWald`: das Tier war beleidigt weg und kommt mit diesem Futter zurück.
    async fuettere(userId: string, ausDemWald = false): Promise<void> {
        const jetzt = Date.now();
        await redisService.setHashField(KEYS.gefuettert, userId, String(jetzt));
        await redisService.incrementHashField(KEYS.fuetterZahl, userId);
        await this.protokolliere({zeit: jetzt, aktion: ausDemWald ? 'zurueckgelockt' : 'gefuettert', von: userId, tier: userId});
    }

    // Füttern versucht, aber das Tier war satt. Ändert nichts, steht nur im Protokoll, und dort wie
    // beim Streicheln höchstens einmal pro Stunde: sonst bläht Dauerklicken das Protokoll auf.
    async merkeSatt(userId: string): Promise<void> {
        if (!await redisService.setIfAbsent(KEYS.sattGemerkt(userId), '1', STREICHEL_PAUSE_SEKUNDEN)) return;
        await this.protokolliere({zeit: Date.now(), aktion: 'satt', von: userId, tier: userId});
    }

    // Zählt ein Streicheln, wenn diese Person das Tier in der letzten Stunde noch nicht gestreichelt
    // hat. Gibt zurück, ob gezählt wurde. Seit 1.124.0 wird auch gespeichert, wer wen gestreichelt hat
    // (User-Entscheidung 2026-12-25: "besser haben als brauchen", für Erfolge und einen Rückblick).
    async streichle(besitzerId: string, streichlerId: string): Promise<boolean> {
        if (!await redisService.setIfAbsent(KEYS.gestreicheltVon(besitzerId, streichlerId), '1', STREICHEL_PAUSE_SEKUNDEN)) return false;
        await redisService.incrementHashField(KEYS.gestreichelt, besitzerId);
        await redisService.incrementHashField(KEYS.streichelZahl, streichlerId);
        await redisService.addToSet(KEYS.gestreichelte(streichlerId), besitzerId);
        await this.protokolliere({zeit: Date.now(), aktion: 'gestreichelt', von: streichlerId, tier: besitzerId});
        return true;
    }

    // Zwei Tiere spielen miteinander, gezählt für beide und höchstens einmal pro Stunde und Paar.
    // Gibt zurück, ob gezählt wurde.
    async spiele(besitzerId: string, gastId: string): Promise<boolean> {
        if (!await redisService.setIfAbsent(KEYS.gespieltMit(besitzerId, gastId), '1', STREICHEL_PAUSE_SEKUNDEN)) return false;
        for (const [tier, anderes] of [[besitzerId, gastId], [gastId, besitzerId]]) {
            await redisService.incrementHashField(KEYS.spielZahl, tier);
            await redisService.incrementHashField(KEYS.spielgefaehrten(tier), anderes);
        }
        await this.protokolliere({zeit: Date.now(), aktion: 'gespielt', von: gastId, tier: besitzerId});
        return true;
    }

    // Ein Match im Tierchen-Ping-Pong. Jeder Sieg zählt (beide mussten zustimmen), als gemeinsames Spielen
    // zählt es für beide gleich, mit derselben Stundenpause wie der Button "Spielen".
    async spielePingPong({herausfordererId, gegnerId, siegerId}: {herausfordererId: string; gegnerId: string; siegerId: string}): Promise<void> {
        const verliererId = siegerId === herausfordererId ? gegnerId : herausfordererId;
        await redisService.incrementHashField(KEYS.pingpongSiege, siegerId);
        await this.protokolliere({zeit: Date.now(), aktion: 'pingpong', von: siegerId, tier: verliererId});
        // Wie beim Button "Spielen": der Gast ist, wer es angestoßen hat, nicht wer gewonnen hat. Eigener
        // Fehlerfall, denn der Sieg ist hier schon gebucht.
        await this.spiele(gegnerId, herausfordererId).catch(warneUndWeiter('Tierchen-Ping-Pong: Sieg gezählt, gemeinsames Spielen nicht'));
    }

    // Ein Rundlauf mit mehreren Tieren. Der Sieg zählt wie im Duell. Als gemeinsames Spielen zählt er je Tier
    // höchstens EINMAL, nicht einmal je Mitspieler: sonst wäre ein Rundlauf zu acht sieben Begegnungen wert.
    // Spielgefährten werden trotzdem alle, mit derselben Stundenpause je Paar wie sonst.
    async spieleRundlauf(besitzerIds: readonly string[], siegerId: string): Promise<void> {
        await redisService.incrementHashField(KEYS.pingpongSiege, siegerId);
        await this.protokolliere({zeit: Date.now(), aktion: 'rundlauf', von: siegerId, tier: siegerId, mitspieler: [...besitzerIds]});
        const gezaehlt = new Set<string>();
        for (const [i, a] of besitzerIds.entries()) {
            for (const b of besitzerIds.slice(i + 1)) {
                if (!await redisService.setIfAbsent(KEYS.gespieltMit(a, b), '1', STREICHEL_PAUSE_SEKUNDEN)) continue;
                await redisService.incrementHashField(KEYS.spielgefaehrten(a), b);
                await redisService.incrementHashField(KEYS.spielgefaehrten(b), a);
                // Gleich hier statt am Ende: bricht Redis mittendrin ab, passen Marker und Zahlen zusammen.
                for (const id of [a, b]) {
                    if (gezaehlt.has(id)) continue;
                    gezaehlt.add(id);
                    await redisService.incrementHashField(KEYS.spielZahl, id);
                }
            }
        }
    }

    // Das Protokoll ist Beiwerk: scheitert es, soll der Klick trotzdem klappen.
    private async protokolliere(ereignis: TierchenEreignis): Promise<void> {
        await redisService.addToList(KEYS.protokoll(new Date(ereignis.zeit).getFullYear()), JSON.stringify(ereignis))
            .catch(warneUndWeiter('Tierchen-Protokoll nicht geschrieben'));
    }
}

export default new TierchenService();
