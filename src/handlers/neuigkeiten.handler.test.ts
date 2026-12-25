import {beforeEach, describe, expect, it, vi} from 'vitest';

const kanal = vi.hoisted(() => ({send: vi.fn(), isSendable: vi.fn(), type: 0}));
const channelsFetch = vi.hoisted(() => vi.fn());
vi.mock('../client.js', () => ({default: {channels: {fetch: channelsFetch}}}));
vi.mock('../services/neuigkeiten.service.js', () => ({
    default: {getChannel: vi.fn(), getLetzteVersion: vi.fn(), setLetzteVersion: vi.fn()},
}));

import pjson from '../../package.json' with {type: 'json'};
import {NEUIGKEITEN} from '../data/neuigkeiten.js';
import service from '../services/neuigkeiten.service.js';
import handler, {vergleicheVersionen} from './neuigkeiten.handler.js';

const LISTE = [
    {version: '1.102.0', punkte: ['Zukunft']},
    {version: '1.101.0', punkte: ['Neu A', 'Neu B']},
    {version: '1.100.0', punkte: []},
    {version: '1.99.0', punkte: ['Mittel']},
    {version: '1.98.0', punkte: ['Alt']},
];
const gepostet = () => kanal.send.mock.calls.map(([nachricht]) => nachricht.content).join('\n');

describe('posteNeuigkeiten', () => {
    beforeEach(() => {
        kanal.send.mockReset().mockResolvedValue({});
        kanal.isSendable.mockReturnValue(true);
        channelsFetch.mockResolvedValue(kanal);
        vi.mocked(service.getChannel).mockResolvedValue('k1');
        vi.mocked(service.getLetzteVersion).mockResolvedValue('1.98.0');
        vi.mocked(service.setLetzteVersion).mockResolvedValue(undefined);
    });

    it('erzählt alles seit der letzten Version, ohne stille und künftige Einträge und ohne Pings', async () => {
        await handler.posteNeuigkeiten('1.101.0', LISTE);
        expect(kanal.send).toHaveBeenCalledExactlyOnceWith({
            content: '**Neu in Version 1.101.0**\n- Neu A\n- Neu B\n\n**Neu in Version 1.99.0**\n- Mittel',
            allowedMentions: {parse: []},
            nonce: 'neu-1.101.0-0',
            enforceNonce: true,
        });
        expect(service.setLetzteVersion).toHaveBeenCalledExactlyOnceWith('1.101.0');
    });

    it('erzählt beim allerersten Mal nur das Neueste', async () => {
        vi.mocked(service.getLetzteVersion).mockResolvedValue(null);
        await handler.posteNeuigkeiten('1.101.0', LISTE);
        expect(gepostet()).toContain('1.101.0');
        expect(gepostet()).not.toContain('1.99.0');
    });

    it.each(['1.101.0', '1.102.0'])('schweigt, wenn %s schon erzählt ist', async (zuletzt) => {
        vi.mocked(service.getLetzteVersion).mockResolvedValue(zuletzt);
        await handler.posteNeuigkeiten('1.101.0', LISTE);
        expect(kanal.send).not.toHaveBeenCalled();
        expect(service.setLetzteVersion).not.toHaveBeenCalled();
    });

    it('schweigt bei einer Version ohne Eintrag, merkt sie sich aber', async () => {
        vi.mocked(service.getLetzteVersion).mockResolvedValue('1.101.0');
        await handler.posteNeuigkeiten('1.101.1', LISTE);
        expect(kanal.send).not.toHaveBeenCalled();
        expect(service.setLetzteVersion).toHaveBeenCalledWith('1.101.1');
    });

    it('zieht den Marker ohne Kanal mit, legt aber keinen an', async () => {
        vi.mocked(service.getChannel).mockResolvedValue(null);
        await handler.posteNeuigkeiten('1.101.0', LISTE);
        expect(service.setLetzteVersion).toHaveBeenCalledExactlyOnceWith('1.101.0');

        vi.mocked(service.setLetzteVersion).mockClear();
        vi.mocked(service.getLetzteVersion).mockResolvedValue(null);
        await handler.posteNeuigkeiten('1.101.0', LISTE);
        expect(service.setLetzteVersion).not.toHaveBeenCalled();
        expect(kanal.send).not.toHaveBeenCalled();
    });

    it('stellt zurück, wenn der Kanal nicht abrufbar oder nicht beschreibbar ist', async () => {
        const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
        channelsFetch.mockRejectedValueOnce(new Error('weg'));
        await handler.posteNeuigkeiten('1.101.0', LISTE);
        kanal.isSendable.mockReturnValue(false);
        await handler.posteNeuigkeiten('1.101.0', LISTE);
        expect(warnung).toHaveBeenCalledTimes(2);
        expect(service.setLetzteVersion).not.toHaveBeenCalled();
        warnung.mockRestore();
    });

    it('setzt den Marker zurück, wenn gar nichts ankam', async () => {
        kanal.send.mockRejectedValue(new Error('Discord weg'));
        await expect(handler.posteNeuigkeiten('1.101.0', LISTE)).rejects.toThrow('Discord weg');
        expect(service.setLetzteVersion).toHaveBeenLastCalledWith('1.98.0');
    });

    it('holt mit derselben Kennung nach, damit Discord Doppelte erkennt', async () => {
        kanal.send.mockRejectedValueOnce(new Error('Timeout'));
        await expect(handler.posteNeuigkeiten('1.101.0', LISTE)).rejects.toThrow('Timeout');
        await handler.posteNeuigkeiten('1.101.0', LISTE);
        const [erste, zweite] = kanal.send.mock.calls.map(([nachricht]) => nachricht.nonce);
        expect(zweite).toBe(erste);
    });

    it('wiederholt nichts, wenn erst die zweite Nachricht scheitert', async () => {
        kanal.send.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Discord weg'));
        const lang = [{version: '1.101.0', punkte: ['a'.repeat(1500), 'b'.repeat(1500)]}];
        await expect(handler.posteNeuigkeiten('1.101.0', lang)).rejects.toThrow('Discord weg');
        expect(service.setLetzteVersion).toHaveBeenCalledExactlyOnceWith('1.101.0');
    });
});

describe('NEUIGKEITEN', () => {
    it('hat einen Eintrag für die aktuelle Funktionsversion (nichts zu erzählen: punkte: [])', () => {
        const funktionsversion = pjson.version.replace(/\.\d+$/, '.0');
        expect(NEUIGKEITEN.map(eintrag => eintrag.version)).toContain(funktionsversion);
    });

    it('ist absteigend sortiert, ohne Doppelte und ohne Versionen, die es noch nicht gibt', () => {
        const versionen = [pjson.version, ...NEUIGKEITEN.map(eintrag => eintrag.version)];
        for (const version of versionen) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
        expect(vergleicheVersionen(versionen[0], versionen[1])).toBeGreaterThanOrEqual(0);
        for (let i = 2; i < versionen.length; i++) {
            expect(vergleicheVersionen(versionen[i - 1], versionen[i])).toBeGreaterThan(0);
        }
    });

    it('hält jeden Punkt einzeilig und kurz genug für eine Nachricht', () => {
        for (const punkt of NEUIGKEITEN.flatMap(eintrag => eintrag.punkte)) {
            expect(punkt).not.toContain('\n');
            expect(punkt.length).toBeLessThan(500);
        }
    });
});
