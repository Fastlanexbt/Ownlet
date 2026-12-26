// Stellar's public testnet RPC sometimes answers "preflight queue full; retry later"
// when it is overloaded. That is not a real failure: wait a little and ask again.
export const isBusy = (e: unknown) =>
  /queue full|retry later|too many requests|\b(429|503)\b/i.test(String((e as Error)?.message ?? e ?? ""));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Run f, retrying up to `tries` times while the RPC says it is busy. Simulation
 *  results that carry a busy error in `.error` are retried too. */
export async function whenFree<T>(f: () => Promise<T>, tries = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const r = await f();
      const err = (r as { error?: unknown } | undefined)?.error;
      if (i < tries && err && isBusy(err)) throw new Error(String(err));
      return r;
    } catch (e) {
      if (i >= tries || !isBusy(e)) throw e;
      await sleep(1200 * (i + 1));
    }
  }
}
