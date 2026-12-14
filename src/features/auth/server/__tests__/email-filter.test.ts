import { emailFilter } from "../email-filter";

const mockFilter = {
  mightContain: jest.fn(),
  add: jest.fn(),
  remove: jest.fn(),
  rebuild: jest.fn(),
};
// email-filter.ts creates its filter when it is imported, before `mockFilter` exists, so each
// method looks the mock up only when it is CALLED.
jest.mock("../../../../core/redis/counting-bloom-filter", () => ({
  createCountingBloomFilter: () => ({
    mightContain: (item: string) => mockFilter.mightContain(item),
    add: (item: string) => mockFilter.add(item),
    remove: (item: string) => mockFilter.remove(item),
    rebuild: (batches: AsyncIterable<string[]>) => mockFilter.rebuild(batches),
  }),
}));

beforeEach(() => {
  jest.resetAllMocks();
  // Failures are logged on purpose; keep the test output quiet.
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("emailFilter", () => {
  it("lowercases and trims before asking, so it hashes the text the database stores", async () => {
    mockFilter.mightContain.mockResolvedValue(false);

    await expect(emailFilter.mightExist("  Ada@Example.COM ")).resolves.toBe(
      false,
    );

    expect(mockFilter.mightContain).toHaveBeenCalledWith("ada@example.com");
  });

  it("FAILS OPEN: when Redis errors, mightExist answers maybe so the database decides", async () => {
    mockFilter.mightContain.mockRejectedValue(new Error("Redis is down"));

    await expect(emailFilter.mightExist("ada@example.com")).resolves.toBe(true);
  });

  it("add never throws when Redis is down, and logs it without the email", async () => {
    mockFilter.add.mockRejectedValue(new Error("Redis is down"));

    await expect(emailFilter.add("ada@example.com")).resolves.toBeUndefined();

    const logged = JSON.stringify(jest.mocked(console.error).mock.calls);
    expect(logged).toContain("Redis is down");
    expect(logged).not.toContain("ada@example.com");
  });

  it("remove never throws when Redis is down", async () => {
    mockFilter.remove.mockRejectedValue(new Error("Redis is down"));

    await expect(
      emailFilter.remove("ada@example.com"),
    ).resolves.toBeUndefined();
  });

  it("add and remove use the normalised email", async () => {
    mockFilter.add.mockResolvedValue(undefined);
    mockFilter.remove.mockResolvedValue(true);

    await emailFilter.add("Ada@Example.com");
    await emailFilter.remove("Ada@Example.com");

    expect(mockFilter.add).toHaveBeenCalledWith("ada@example.com");
    expect(mockFilter.remove).toHaveBeenCalledWith("ada@example.com");
  });

  it("rebuild lowercases every batch", async () => {
    mockFilter.rebuild.mockImplementation(
      async (batches: AsyncIterable<string[]>) => {
        const seen: string[] = [];
        for await (const batch of batches) seen.push(...batch);
        return seen;
      },
    );
    async function* source() {
      yield ["A@Example.com", "B@Example.com"];
    }

    await expect(emailFilter.rebuild(source())).resolves.toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });
});
