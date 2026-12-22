import redisService from './redis.service.js';

const KEYS = {
    totalEur: 'BLAHAJ:TOTAL_EUR',
    // Kanäle, in denen der Auto-Listener still mitrechnet, aber nicht antwortet (über /config).
    stilleKanaele: 'BLAHAJ:STILLE_KANAELE',
};

class BlahajService {
    // Addiert einen erwähnten Euro-Betrag zur laufenden Server-Gesamtsumme und gibt die neue Summe zurück.
    async addEuroAmount(amount: number): Promise<number> {
        return redisService.incrementFloat(KEYS.totalEur, amount);
    }

    async getTotalEur(): Promise<number> {
        const value = await redisService.get(KEYS.totalEur);
        return value ? parseFloat(value) : 0;
    }

    async getStilleKanaele(): Promise<string[]> {
        return redisService.getSetMembers(KEYS.stilleKanaele);
    }

    async addStillerKanal(kanalId: string): Promise<void> {
        await redisService.addToSet(KEYS.stilleKanaele, kanalId);
    }

    async removeStillerKanal(kanalId: string): Promise<void> {
        await redisService.removeFromSet(KEYS.stilleKanaele, kanalId);
    }
}

export default new BlahajService();
