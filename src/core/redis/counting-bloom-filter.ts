import "server-only";
import { createHash } from "node:crypto";
import { getRedis } from "./redis";

// A counting Bloom filter on plain Redis (Render's Key Value has no RedisBloom / CF.* commands).
// One Redis string holds `counters` 4-bit counters. An item bumps `hashes` of them.
//   - "not in the filter" is CERTAIN: at least one of its counters is 0.
//   - "in the filter" is only "maybe": other items may have bumped the same counters.
// Because they are counters (not single bits), an item can be removed again.

const COUNTER_BITS = 4;
const COUNTER_MAX = 2 ** COUNTER_BITS - 1; // 15: a counter that reaches this sticks there.
const COUNTER_TYPE = `u${COUNTER_BITS}`;

// BITFIELD offsets written as `#n` mean "the n-th counter", so we never multiply by 4 ourselves.
const position = (index: number) => `#${index}`;

// CONTAINS: one step, one round trip. -1 = the filter was never filled (see isReady below).
const CONTAINS_SCRIPT = `
if redis.call('EXISTS', KEYS[2]) == 0 then return -1 end
for i = 1, #ARGV do
  if redis.call('BITFIELD', KEYS[1], 'GET', '${COUNTER_TYPE}', '#' .. ARGV[i])[1] == 0 then
    return 0
  end
end
return 1
`;

// REMOVE: check first, then decrement, as ONE script so nothing can change in between.
// If any counter is 0 the item is certainly not in the filter, so nothing is touched (a
// decrement would steal a count that belongs to another item). A counter stuck at the maximum
// is left alone, because its true count is unknown.
const REMOVE_SCRIPT = `
for i = 1, #ARGV do
  if redis.call('BITFIELD', KEYS[1], 'GET', '${COUNTER_TYPE}', '#' .. ARGV[i])[1] == 0 then
    return 0
  end
end
for i = 1, #ARGV do
  local pos = '#' .. ARGV[i]
  if redis.call('BITFIELD', KEYS[1], 'GET', '${COUNTER_TYPE}', pos)[1] < ${COUNTER_MAX} then
    redis.call('BITFIELD', KEYS[1], 'INCRBY', '${COUNTER_TYPE}', pos, -1)
  end
end
return 1
`;

/** The classic Bloom sizing formulas: how many counters and hashes for a target error rate. */
export function sizeFilter(capacity: number, falsePositiveRate: number) {
  const counters = Math.ceil(
    (-capacity * Math.log(falsePositiveRate)) / Math.LN2 ** 2,
  );
  const hashes = Math.max(1, Math.round((counters / capacity) * Math.LN2));
  return { counters, hashes };
}

/**
 * The counter positions of one item. One SHA-256 gives two numbers; position i is
 * (h1 + i * h2) mod counters ("double hashing"), which acts like `hashes` independent hashes.
 * Duplicates are removed so add and remove always touch the same set, each counter once.
 */
export function counterIndexes(
  item: string,
  counters: number,
  hashes: number,
): number[] {
  const digest = createHash("sha256").update(item).digest();
  const h1 = digest.readUInt32BE(0);
  // Odd: never 0, so the positions spread out. `>>> 0` turns the result of `|` (a SIGNED 32-bit
  // number in JavaScript) back into an unsigned one; a negative h2 gave negative positions.
  const h2 = (digest.readUInt32BE(4) | 1) >>> 0;
  const indexes = new Set<number>();
  for (let i = 0; i < hashes; i++) indexes.add((h1 + i * h2) % counters);
  return [...indexes];
}

type FilterOptions = {
  /** Redis key of the filter; `${key}:ready` and `${key}:building` are used next to it. */
  key: string;
  /** How many items it should hold while staying at the target error rate. */
  capacity: number;
  /** e.g. 0.01 = about 1 in 100 unknown items answers "maybe" instead of "no". */
  falsePositiveRate: number;
};

/**
 * Every method THROWS when Redis fails; the caller decides what a failure means (for reads
 * the safe answer is "maybe", see email-filter.ts).
 */
export function createCountingBloomFilter(options: FilterOptions) {
  const { counters, hashes } = sizeFilter(
    options.capacity,
    options.falsePositiveRate,
  );
  const readyKey = `${options.key}:ready`;
  const buildingKey = `${options.key}:building`;

  const indexesOf = (item: string) => counterIndexes(item, counters, hashes);

  // Saturating add: a counter stops at the maximum instead of wrapping around to 0, because a
  // wrap would turn a present item into a certain "no".
  const addTo = (key: string, items: string[]) => {
    const args = items.flatMap((item) =>
      indexesOf(item).flatMap((index) => [
        "INCRBY",
        COUNTER_TYPE,
        position(index),
        1,
      ]),
    );
    return getRedis().call("BITFIELD", key, "OVERFLOW", "SAT", ...args);
  };

  return {
    /**
     * false = the item is CERTAINLY not in the filter. true = maybe. It also answers true while
     * the filter has never been filled or Redis lost it (no ready marker): an empty filter
     * would say "no" to everybody, including real users.
     */
    async mightContain(item: string): Promise<boolean> {
      const answer = Number(
        await getRedis().call(
          "EVAL",
          CONTAINS_SCRIPT,
          2,
          options.key,
          readyKey,
          ...indexesOf(item),
        ),
      );
      if (!Number.isInteger(answer)) {
        throw new Error("The Bloom filter did not return a number");
      }
      return answer !== 0;
    },

    /**
     * Counts one more copy of the item. Call it ONCE per item that exists (an item added twice
     * needs two removes). It never skips an item that already looks present: a collision is not
     * proof, and skipping would make the item vanish when the other one is removed.
     */
    async add(item: string): Promise<void> {
      await addTo(options.key, [item]);
    },

    /**
     * Removes one copy, only when the item is possibly in the filter. Returns false (and
     * changes nothing) when it is certainly not there.
     */
    async remove(item: string): Promise<boolean> {
      const removed = Number(
        await getRedis().call(
          "EVAL",
          REMOVE_SCRIPT,
          1,
          options.key,
          ...indexesOf(item),
        ),
      );
      return removed === 1;
    },

    /**
     * Replaces the whole filter from the source of truth (the database), in batches. It fills a
     * separate key, then swaps it in and sets the ready marker, so readers never see a half
     * filled filter. Users created while it runs are not in the new filter: run it when quiet.
     */
    async rebuild(batches: AsyncIterable<string[]>): Promise<number> {
      const redis = getRedis();
      await redis.del(buildingKey);
      let total = 0;
      for await (const batch of batches) {
        if (batch.length === 0) continue;
        await addTo(buildingKey, batch);
        total += batch.length;
      }
      if (total === 0) {
        // RENAME needs the key to exist; an empty source is an empty filter.
        await redis.set(buildingKey, "");
      }
      await redis.rename(buildingKey, options.key);
      await redis.set(readyKey, "1");
      return total;
    },
  };
}
