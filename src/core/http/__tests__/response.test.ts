import {
  cursorPaginated,
  errorResponse,
  ok,
  paginated,
  PER_USER_HEADERS,
  viewerDependentHeaders,
} from "../response";

const meta = { page: 1, pageSize: 10, total: 2 };

describe("PER_USER_HEADERS", () => {
  it("tells every cache not to keep the answer, and to tell apart one cookie from another", () => {
    expect(PER_USER_HEADERS).toEqual({
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    });
  });
});

describe("viewerDependentHeaders", () => {
  it("marks a manager's answer no-store, so no copy of it is ever kept", () => {
    expect(viewerDependentHeaders(true)).toEqual(PER_USER_HEADERS);
  });

  it("lets the plain answer be saved by the browser's worker, but not by a shared cache", () => {
    expect(viewerDependentHeaders(false)).toEqual({
      "Cache-Control": "private, max-age=0, must-revalidate",
      Vary: "Cookie",
    });
  });
});

describe("paginated", () => {
  it("answers 200 with { data, meta } and no extra headers by default", async () => {
    const res = paginated(["a", "b"], meta);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: ["a", "b"], meta });
    expect(res.headers.get("Cache-Control")).toBeNull();
  });

  it("adds the headers it is given, without changing the body or the status", async () => {
    const res = paginated(["a", "b"], meta, { headers: PER_USER_HEADERS });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: ["a", "b"], meta });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Vary")).toBe("Cookie");
  });
});

describe("cursorPaginated", () => {
  const cursorMeta = {
    pageSize: 10,
    hasNext: true,
    hasPrevious: false,
    nextCursor: "txn_1",
    previousCursor: "txn_0",
  };

  it("answers 200 with { data, meta } whose meta has no page number and no total", async () => {
    const res = cursorPaginated(["a", "b"], cursorMeta);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: ["a", "b"], meta: cursorMeta });
  });

  it("adds the headers it is given, without changing the body or the status", async () => {
    const res = cursorPaginated(["a"], cursorMeta, {
      headers: PER_USER_HEADERS,
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: ["a"], meta: cursorMeta });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Vary")).toBe("Cookie");
  });
});

describe("ok", () => {
  it("adds the headers it is given, without changing the body or the status", async () => {
    const res = ok({ hello: "world" }, { headers: PER_USER_HEADERS });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { hello: "world" } });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Vary")).toBe("Cookie");
  });
});

describe("errorResponse", () => {
  const error = { code: "RATE_LIMITED", message: "Slow down" };

  it("answers with the status and the { error } envelope, and no extra headers by default", async () => {
    const res = errorResponse(429, error);

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error });
    expect(res.headers.get("Retry-After")).toBeNull();
  });

  it("adds the headers it is given, without changing the body or the status", async () => {
    const res = errorResponse(429, error, { "Retry-After": "30" });

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error });
    expect(res.headers.get("Retry-After")).toBe("30");
  });
});
