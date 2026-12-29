/**
 * The big model file is served in parts of 40 MB. Each part is kept on this device as soon as it has arrived, so a
 * download that was cut off or stopped goes on from there instead of starting again.
 */
type PartCache = Pick<Cache, 'match' | 'put' | 'delete'>;

/** Where a part is kept. Not its address: the model's revision keeps parts of two versions apart. */
export const partKey = (url: string, i: number, revision: string) => `${url}.${String(i).padStart(3, '0')}?v=${revision}`;

/** The parts joined into one stream. `onBytes` hears only of bytes that were downloaded. */
export function joinParts(
  file: { url: string; parts: number; revision: string },
  cache: PartCache | null,
  onBytes: (n: number) => void,
  fetchImpl: (url: string) => Promise<Response> = fetch,
): ReadableStream<Uint8Array> {
  const { url, parts, revision } = file;
  let i = 0;
  let current: { reader: ReadableStreamDefaultReader<Uint8Array>; fresh: boolean; kept?: Promise<void> } | null = null;

  const open = async (n: number) => {
    const key = partKey(url, n, revision);
    const have = await cache?.match(key).catch(() => undefined);
    if (have?.body) return { reader: have.body.getReader(), fresh: false };
    const r = await fetchImpl(`${url}.${String(n).padStart(3, '0')}`);
    if (!r.ok || !r.body) throw new Error(`${url} part ${n}: ${r.status}`);
    // no room left on the device, or cut off part way: this part is just not kept
    const kept = cache?.put(key, r.clone()).catch(() => {});
    return { reader: r.body.getReader(), fresh: true, kept };
  };

  return new ReadableStream<Uint8Array>({
    async pull(c) {
      for (;;) {
        if (!current) {
          if (i >= parts) {
            // the library keeps the whole file from here on: drop the parts so it is not on the device twice
            await Promise.all(Array.from({ length: parts }, (_, n) => cache?.delete(partKey(url, n, revision)).catch(() => false)));
            return c.close();
          }
          current = await open(i++);
        }
        const { done, value } = await current.reader.read();
        if (done) {
          await current.kept;
          current = null;
          continue;
        }
        if (current.fresh) onBytes(value.byteLength);
        c.enqueue(value);
        return;
      }
    },
  });
}
