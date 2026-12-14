import {
  counterIndexes,
  createCountingBloomFilter,
  sizeFilter,
} from "../counting-bloom-filter";

const mockRedis = {
  call: jest.fn(),
  del: jest.fn(),
  set: jest.fn(),
  rename: jest.fn(),
};
jest.mock("../redis", () => ({ getRedis: () => mockRedis }));

beforeEach(() => {
  jest.resetAllMocks();
});

describe("sizeFilter", () => {
  it("sizes 2M items at 1% to about 19M counters and 7 hashes", () => {
    const { counters, hashes } = sizeFilter(2_000_000, 0.01);
    expect(counters).toBeGreaterThan(19_000_000);
    expect(counters).toBeLessThan(19_500_000);
    expect(hashes).toBe(7);
  });

  it("always uses at least one hash", () => {
    expect(sizeFilter(10, 0.99).hashes).toBeGreaterThanOrEqual(1);
  });
});

describe("counterIndexes", () => {
  it("is deterministic and stays inside the filter", () => {
    const first = counterIndexes("a@example.com", 1_000, 7);
    expect(counterIndexes("a@example.com", 1_000, 7)).toEqual(first);
    for (const index of first) {
      expect(Number.isInteger(index)).toBe(true);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(1_000);
    }
  });

  it("never gives a negative or out-of-range position, for any email", () => {
    // Regression: `x | 1` is a signed 32-bit number in JS, so about half of all emails got
    // negative positions, which Redis refuses ("bit offset is not an integer or out of range").
    const counters = 19_170_000;
    for (let i = 0; i < 2_000; i++) {
      for (const index of counterIndexes(`user${i}@example.com`, counters, 7)) {
        expect(Number.isInteger(index)).toBe(true);
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(counters);
      }
    }
  });

  it("never repeats a position, so add and remove touch each counter once", () => {
    // A tiny filter forces collisions between the positions of one item.
    const indexes = counterIndexes("a@example.com", 3, 7);
    expect(new Set(indexes).size).toBe(indexes.length);
  });

  it("gives different emails different positions", () => {
    expect(counterIndexes("a@example.com", 1_000_000, 7)).not.toEqual(
      counterIndexes("b@example.com", 1_000_000, 7),
    );
  });
});

describe("createCountingBloomFilter", () => {
  const filter = createCountingBloomFilter({
    key: "test:filter",
    capacity: 1_000,
    falsePositiveRate: 0.01,
  });

  it("mightContain: 0 from the script means certainly not present", async () => {
    mockRedis.call.mockResolvedValue(0);
    await expect(filter.mightContain("a@example.com")).resolves.toBe(false);
  });

  it("mightContain: 1 means maybe", async () => {
    mockRedis.call.mockResolvedValue(1);
    await expect(filter.mightContain("a@example.com")).resolves.toBe(true);
  });

  it("mightContain: -1 (never filled / Redis lost it) means maybe, not 'no'", async () => {
    mockRedis.call.mockResolvedValue(-1);
    await expect(filter.mightContain("a@example.com")).resolves.toBe(true);
  });

  it("mightContain: an unexpected answer throws, so the caller cannot treat it as 'no'", async () => {
    mockRedis.call.mockResolvedValue("oops");
    await expect(filter.mightContain("a@example.com")).rejects.toThrow();
  });

  it("mightContain sends both keys and the item's positions", async () => {
    mockRedis.call.mockResolvedValue(1);
    await filter.mightContain("a@example.com");
    const [command, , numKeys, filterKey, readyKey, ...positions] =
      mockRedis.call.mock.calls[0];
    expect(command).toBe("EVAL");
    expect(numKeys).toBe(2);
    expect(filterKey).toBe("test:filter");
    expect(readyKey).toBe("test:filter:ready");
    expect(positions.length).toBeGreaterThan(0);
  });

  it("add uses a saturating increment on the filter key", async () => {
    mockRedis.call.mockResolvedValue([]);
    await filter.add("a@example.com");
    const [command, key, overflow, mode, ...rest] =
      mockRedis.call.mock.calls[0];
    expect(command).toBe("BITFIELD");
    expect(key).toBe("test:filter");
    expect([overflow, mode]).toEqual(["OVERFLOW", "SAT"]);
    expect(rest.slice(0, 4)).toEqual([
      "INCRBY",
      "u4",
      expect.stringMatching(/^#\d+$/),
      1,
    ]);
  });

  it("remove returns true when the script removed it", async () => {
    mockRedis.call.mockResolvedValue(1);
    await expect(filter.remove("a@example.com")).resolves.toBe(true);
  });

  it("remove returns false when the item is certainly not there", async () => {
    mockRedis.call.mockResolvedValue(0);
    await expect(filter.remove("a@example.com")).resolves.toBe(false);
  });

  it("rebuild fills a separate key, then swaps it in and sets the ready marker", async () => {
    mockRedis.call.mockResolvedValue([]);
    async function* batches() {
      yield ["a@example.com", "b@example.com"];
      yield ["c@example.com"];
    }
    await expect(filter.rebuild(batches())).resolves.toBe(3);

    expect(mockRedis.call.mock.calls.map((c) => [c[0], c[1]])).toEqual([
      ["BITFIELD", "test:filter:building"],
      ["BITFIELD", "test:filter:building"],
    ]);
    expect(mockRedis.rename).toHaveBeenCalledWith(
      "test:filter:building",
      "test:filter",
    );
    expect(mockRedis.set).toHaveBeenCalledWith("test:filter:ready", "1");
  });

  it("rebuild with no items still produces a valid empty, ready filter", async () => {
    async function* none() {
      // no batches
    }
    await expect(filter.rebuild(none())).resolves.toBe(0);
    expect(mockRedis.rename).toHaveBeenCalledWith(
      "test:filter:building",
      "test:filter",
    );
    expect(mockRedis.set).toHaveBeenCalledWith("test:filter:ready", "1");
  });
});
