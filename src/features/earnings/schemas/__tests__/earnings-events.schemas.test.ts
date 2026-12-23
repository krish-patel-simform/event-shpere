import {
  earningsEventsMetaSchema,
  earningsEventsQuerySchema,
  earningsEventsResponseSchema,
} from "../earnings-events.schemas";

describe("earningsEventsQuerySchema", () => {
  it("defaults to the last 30 days, the first page, ten rows and no search", () => {
    expect(earningsEventsQuerySchema.parse({})).toEqual({
      period: "30_days",
      page: 1,
      pageSize: 10,
    });
  });

  it("reads the query-string numbers as numbers and trims the search", () => {
    expect(
      earningsEventsQuerySchema.parse({
        period: "all_time",
        search: "  summit ",
        page: "3",
        pageSize: "25",
      }),
    ).toEqual({ period: "all_time", search: "summit", page: 3, pageSize: 25 });
  });

  it.each([
    ["a period it cannot answer", { period: "custom" }],
    ["page 0", { page: "0" }],
    ["a page that is not a whole number", { page: "1.5" }],
    ["a page size that is not offered", { pageSize: "7" }],
    ["a page size above the largest", { pageSize: "100" }],
    ["a search longer than 100 characters", { search: "x".repeat(101) }],
  ])("refuses %s", (_name, query) => {
    expect(earningsEventsQuerySchema.safeParse(query).success).toBe(false);
  });
});

const row = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  title: "DevFest",
  tickets: 2,
  seats: 1,
  salesCents: 10_000,
  refundedCents: 500,
  netCents: 9_500,
};

describe("earningsEventsResponseSchema", () => {
  it("accepts rows and an empty page", () => {
    expect(earningsEventsResponseSchema.safeParse([row]).success).toBe(true);
    expect(earningsEventsResponseSchema.safeParse([]).success).toBe(true);
  });

  it("refuses an id that is not a uuid and money that is not whole cents", () => {
    expect(
      earningsEventsResponseSchema.safeParse([{ ...row, id: "evt-1" }]).success,
    ).toBe(false);
    expect(
      earningsEventsResponseSchema.safeParse([{ ...row, netCents: 1.5 }])
        .success,
    ).toBe(false);
  });
});

describe("earningsEventsMetaSchema", () => {
  const meta = {
    page: 1,
    pageSize: 10,
    total: 1,
    totals: {
      tickets: 2,
      seats: 1,
      salesCents: 10_000,
      refundedCents: 500,
      netCents: 9_500,
    },
  };

  it("accepts the paging fields with the totals of every matching event", () => {
    expect(earningsEventsMetaSchema.safeParse(meta).success).toBe(true);
  });

  it("needs the totals", () => {
    const { page, pageSize, total } = meta;
    expect(
      earningsEventsMetaSchema.safeParse({ page, pageSize, total }).success,
    ).toBe(false);
  });
});
