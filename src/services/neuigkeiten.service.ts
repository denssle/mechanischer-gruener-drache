import redisService from './redis.service.js';

const KEYS = {
    channel: 'NEUIGKEITEN:CHANNEL',
    // Die Version, bis zu der alles erzählt ist.
    letzteVersion: 'NEUIGKEITEN:LETZTE_VERSION',
};

class NeuigkeitenService {
    async getChannel(): Promise<string | null> {
        return redisService.get(KEYS.channel);
    }

    async setChannel(channelId: string): Promise<void> {
        await redisService.set(KEYS.channel, channelId);
    }

    async removeChannel(): Promise<void> {
        await redisService.delete(KEYS.channel);
    }

    async getLetzteVersion(): Promise<string | null> {
        return redisService.get(KEYS.letzteVersion);
    }

    // null löscht den Marker (Zurücksetzen nach einem gescheiterten allerersten Post).
    async setLetzteVersion(version: string | null): Promise<void> {
        if (version === null) {
            await redisService.delete(KEYS.letzteVersion);
        } else {
            await redisService.set(KEYS.letzteVersion, version);
        }
    }
}

export default new NeuigkeitenService();
