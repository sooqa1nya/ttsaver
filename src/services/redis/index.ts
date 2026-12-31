import { createClient } from "redis";

class Redis {
    private client;

    constructor() {
        this.client = createClient({
            url: "redis://redis:6379",
            password: process.env.REDIS_PASSWORD,
        })
            .on("error", (err) => console.log("Redis Client Error", err))
            .connect();
    }

    /** EX = 0 - хранить без срока. */
    public async set(key: string, value: string, EX: number = 604800) {
        return (await this.client).set(key, value, EX ? { EX } : undefined);
    }

    public async get(key: string) {
        return (await this.client).get(key);
    }
}

export const redis = new Redis();