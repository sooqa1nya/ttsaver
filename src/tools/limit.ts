/** Не больше `max` задач одновременно, остальные ждут в очереди. */
export const createLimiter = (max: number) => {
    let active = 0;
    const queue: (() => void)[] = [];

    return async <T>(task: () => Promise<T>): Promise<T> => {
        if (active >= max) await new Promise<void>(resolve => queue.push(resolve));
        else active++;

        try {
            return await task();
        } finally {
            const next = queue.shift();
            if (next) next(); // слот переходит следующей задаче
            else active--;
        }
    };
};

/** Задачи с одинаковым ключом выполняются по очереди. */
export const createKeyedLock = () => {
    const tails = new Map<string, Promise<unknown>>();

    return async <T>(key: string, task: () => Promise<T>): Promise<T> => {
        const run = (tails.get(key) ?? Promise.resolve()).then(task);
        const tail = run.catch(() => { });
        tails.set(key, tail);

        try {
            return await run;
        } finally {
            if (tails.get(key) === tail) tails.delete(key);
        }
    };
};

export const withTimeout = async <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
    let timer: NodeJS.Timeout | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
            })
        ]);
    } finally {
        clearTimeout(timer);
    }
};
