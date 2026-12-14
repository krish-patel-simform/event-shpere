import type { KeyValueStorage } from "../personal-store";

/** A Map standing in for IndexedDB (jsdom has none). `data` is exposed so a test can look inside. */
export function memoryStorage(): KeyValueStorage & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => {
      data.set(key, value);
    },
    del: async (key) => {
      data.delete(key);
    },
    keys: async () => [...data.keys()],
  };
}
