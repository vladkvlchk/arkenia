import { afterEach, describe, expect, it, vi } from "vitest";
import { API_V3_URL } from "@/shared/config";
import { ApiError, api, buildDetailsMessage, buildUpdateMessage } from "./client";

/**
 * The transport is mocked at `fetch` rather than at the module boundary: these
 * tests are about the request this client actually puts on the wire — its URL,
 * its headers and how it turns a failure response into an error — none of which
 * a stubbed `api` object would exercise.
 */
type FetchMock = ReturnType<typeof vi.fn>;

function mockFetch(response: Partial<Response> & { json?: () => Promise<unknown> }) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => ({}),
    ...response,
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock as FetchMock;
}

function lastRequest(fetchMock: FetchMock) {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit | undefined];
  return { url, init };
}

const ADDRESS = "0x1234567890abcdef1234567890abcdef12345678" as const;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("request transport", () => {
  it("prefixes every path with the versioned API base", async () => {
    const fetchMock = mockFetch({ json: async () => ({ campaigns: [] }) });

    await api.listCampaigns();

    expect(lastRequest(fetchMock).url).toBe(`${API_V3_URL}/campaigns`);
  });

  it("sends JSON bodies with a JSON content type", async () => {
    const fetchMock = mockFetch({ json: async () => ({ order: {} }) });

    await api.submitOrder(
      ADDRESS,
      {
        maker: ADDRESS,
        isSell: false,
        cohortId: "1",
        shareAmount: "1000000",
        usdcAmount: "1000000",
        nonce: "1",
        deadline: "2",
        accRay: "3",
      },
      "0xsignature" as `0x${string}`
    );

    const { init } = lastRequest(fetchMock);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ "content-type": "application/json" });
  });

  /**
   * A content type makes a browser ask the server for permission before the request itself (a CORS
   * preflight). Every read of every page paid for that with a second round trip.
   */
  it("sends no content type when there is no body", async () => {
    const fetchMock = mockFetch({ json: async () => ({ campaigns: [] }) });

    await api.listCampaigns();

    expect(lastRequest(fetchMock).init?.headers).not.toHaveProperty("content-type");
  });

  it("saves details as JSON, signature included", async () => {
    const fetchMock = mockFetch({ json: async () => ({ metadata: { name: "Aurora" } }) });
    const details = {
      name: "Aurora",
      description: "",
      cover: "keep",
      issuedAt: "2026-12-02T00:00:00.000Z",
      signature: "0xsig" as const,
    };

    expect(await api.saveDetails(ADDRESS, details)).toEqual({ name: "Aurora" });

    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_V3_URL}/campaigns/${ADDRESS}/metadata`);
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(init?.body as string)).toEqual(details);
  });

  // The server compares the hash of the body with the one that was signed: nothing may wrap it.
  it("uploads a cover as it is", async () => {
    const fetchMock = mockFetch({ json: async () => ({ metadata: {} }) });
    const bytes = new Uint8Array([1, 2, 3]).buffer;

    await api.uploadCover(ADDRESS, bytes, "image/png");

    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_V3_URL}/campaigns/${ADDRESS}/cover`);
    expect(init?.method).toBe("PUT");
    expect(init?.body).toBe(bytes);
    expect(init?.headers).toEqual({ "content-type": "image/png" });
  });
});

describe("comments", () => {
  const TOKEN = "secret";
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const read = async (what: () => Promise<unknown>) => {
    const fetchMock = mockFetch({});
    await what();
    const { url, init } = lastRequest(fetchMock);
    const { pathname, searchParams } = new URL(url, "http://here");
    return { path: pathname.slice(new URL(API_V3_URL, "http://here").pathname.length), asks: Object.fromEntries(searchParams), init };
  };

  it("asks for a page of them, for the one who reads", async () => {
    const { path, asks } = await read(() =>
      api.comments(ADDRESS, { sort: "top", holdersOnly: true, account: ADDRESS, cursor: "7_12" })
    );
    expect(path).toBe(`/campaigns/${ADDRESS}/comments`);
    expect(asks).toEqual({ limit: "10", sort: "top", holders: "only", account: ADDRESS, cursor: "7_12" });
  });

  it("does not say what there is nothing to say about", async () => {
    const { asks } = await read(() => api.comments(ADDRESS, { sort: "newest", holdersOnly: false }));
    expect(asks).toEqual({ limit: "10", sort: "newest" });
  });

  it("asks for the replies that come after one", async () => {
    const { path, asks } = await read(() => api.replies("5", { holdersOnly: false, account: ADDRESS, after: "9" }));
    expect(path).toBe("/comments/5/replies");
    expect(asks).toEqual({ limit: "50", account: ADDRESS, after: "9" });
  });

  it.each<[string, () => Promise<unknown>, { method: string; path: string; body?: unknown }]>([
    ["posts a comment", () => api.postComment(TOKEN, ADDRESS, "Hi"), { method: "POST", path: `/campaigns/${ADDRESS}/comments`, body: { body: "Hi" } }],
    ["posts a reply", () => api.postComment(TOKEN, ADDRESS, "Hi", "5"), { method: "POST", path: `/campaigns/${ADDRESS}/comments`, body: { body: "Hi", replyTo: "5" } }],
    ["removes one", () => api.removeComment(TOKEN, "5"), { method: "DELETE", path: "/comments/5" }],
    ["likes one", () => api.likeComment(TOKEN, "5", true), { method: "PUT", path: "/comments/5/like" }],
    ["takes a like back", () => api.likeComment(TOKEN, "5", false), { method: "DELETE", path: "/comments/5/like" }],
    ["signs out", () => api.signOut(TOKEN), { method: "DELETE", path: "/session" }],
  ])("%s with the token of the session", async (_, what, { method, path, body }) => {
    const { path: asked, init } = await read(what);
    expect(asked).toBe(path);
    expect(init?.method).toBe(method);
    expect(init?.headers).toMatchObject(bearer);
    expect(init?.body && JSON.parse(init.body as string)).toEqual(body);
  });

  it("signs in without one", async () => {
    const { path, init } = await read(() => api.signIn("the message", "0xsig"));
    expect(path).toBe("/session");
    expect(init?.method).toBe("POST");
    expect(init?.headers).not.toHaveProperty("authorization");
    expect(JSON.parse(init?.body as string)).toEqual({ message: "the message", signature: "0xsig" });
  });
});

describe("updates", () => {
  it("come page by page", async () => {
    const fetchMock = mockFetch({ json: async () => ({ updates: [] }) });
    await api.updates(ADDRESS);
    expect(lastRequest(fetchMock).url).toBe(`${API_V3_URL}/campaigns/${ADDRESS}/updates`);
    await api.updates(ADDRESS, "7");
    expect(lastRequest(fetchMock).url).toBe(`${API_V3_URL}/campaigns/${ADDRESS}/updates?before=7`);
  });

  it("are posted with the signature of their own", async () => {
    const update = { id: "1", createdAt: "t", body: "Hello" };
    const fetchMock = mockFetch({ json: async () => ({ update }) });
    const signed = { body: "Hello", issuedAt: "2026-12-24T09:00:00.000Z", signature: "0xsig" } as const;
    expect(await api.postUpdate(ADDRESS, signed)).toEqual(update);
    const { url, init } = lastRequest(fetchMock);
    expect([init?.method, url]).toEqual(["POST", `${API_V3_URL}/campaigns/${ADDRESS}/updates`]);
    expect(JSON.parse(init?.body as string)).toEqual(signed);
  });

  // The same literal is pinned in backend-v3's updates.test.ts. Any drift, and every update is refused.
  it("are signed as the message that the backend re-derives", () => {
    expect(
      buildUpdateMessage({
        chainId: 84532,
        campaign: "0xABCDEF1234567890ABCDEF1234567890ABCDEF12",
        issuedAt: "2026-12-24T09:00:00.000Z",
        body: "Round 1 is at work.\n\nThe racks are in.",
      })
    ).toBe(
      [
        "Arkenia campaign update",
        "chainId: 84532",
        "campaign: 0xabcdef1234567890abcdef1234567890abcdef12",
        "issuedAt: 2026-12-24T09:00:00.000Z",
        "",
        "Round 1 is at work.",
        "",
        "The racks are in.",
      ].join("\n")
    );
  });
});

describe("time limits", () => {
  /** A server that takes the connection and then says nothing. */
  function silentFetch() {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, { signal }: RequestInit) =>
        new Promise((_, reject) => signal!.addEventListener("abort", () => reject(new Error("aborted"))))
      )
    );
  }

  const bytes = new ArrayBuffer(1);
  const details = { name: "", description: "", cover: "keep", issuedAt: "", signature: "0x" as const };

  it.each([
    ["a read", 10_000, () => api.listCampaigns()],
    ["a write", 15_000, () => api.saveDetails(ADDRESS, details)],
    ["an upload, which may be 5 MB over a slow phone connection", 180_000, () => api.uploadCover(ADDRESS, bytes, "image/png")],
    ["the question before the wallet opens", 4_000, () => api.detailsForSigning(ADDRESS, 4_000)],
  ])("ends %s after %i ms", async (_, limit, call) => {
    silentFetch();
    const ended = vi.fn();
    const request = call().catch((e: ApiError) => ended(e.code, e.status));

    await vi.advanceTimersByTimeAsync(limit - 1);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await request;
    expect(ended).toHaveBeenCalledWith("timeout", 0);
  });

  it("leaves no timer behind after an answer", async () => {
    vi.useFakeTimers();
    mockFetch({ json: async () => ({ campaigns: [] }) });
    await api.listCampaigns();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("request error handling", () => {
  it("surfaces the backend error code and message", async () => {
    mockFetch({
      ok: false,
      status: 409,
      statusText: "Conflict",
      json: async () => ({ error: { code: "order_exists", message: "Order already resting" } }),
    });

    await expect(api.listCampaigns()).rejects.toThrowError(ApiError);
    await expect(api.listCampaigns()).rejects.toMatchObject({
      code: "order_exists",
      message: "Order already resting",
      status: 409,
    });
  });

  // A gateway or proxy failure returns HTML, not the backend's error envelope,
  // and the client still has to produce a usable error rather than crash on the
  // unparseable body.
  it("falls back to the status when the body is not the error envelope", async () => {
    mockFetch({
      ok: false,
      status: 502,
      statusText: "Bad Gateway",
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });

    await expect(api.listCampaigns()).rejects.toMatchObject({
      code: "http_502",
      message: "Bad Gateway",
      status: 502,
    });
  });
});

describe("a server that cannot be reached", () => {
  // Offline, DNS, a refused connection, CORS: fetch reports all of them as a bare TypeError.
  it("is an ApiError too, so that callers need to know only one kind", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(api.listCampaigns()).rejects.toMatchObject({ name: "ApiError", code: "network_error", status: 0, isRead: true });
    // What was sent may have arrived, and only its answer is lost.
    await expect(api.postComment("token", ADDRESS, "Hello")).rejects.toMatchObject({ code: "network_error", isRead: false });
  });

  it("is recognised when the connection breaks in the middle of the answer", async () => {
    mockFetch({ json: () => Promise.reject(new TypeError("network error")) });
    await expect(api.listCampaigns()).rejects.toMatchObject({ code: "network_error" });
  });

  // The login page of a hotel network answers 200 to everything. Reading it as an empty success
  // would mark details as saved that never left the building.
  it("is not mistaken for a success when something else answers in its place", async () => {
    mockFetch({
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });
    await expect(api.listCampaigns()).rejects.toMatchObject({ name: "ApiError", code: "bad_response" });
  });
});

describe("query parameters", () => {
  it("omits the account filter when no account is connected", async () => {
    const fetchMock = mockFetch({ json: async () => ({ campaign: {}, cohorts: [] }) });

    await api.getCampaign(ADDRESS);
    expect(lastRequest(fetchMock).url).toBe(`${API_V3_URL}/campaigns/${ADDRESS}`);

    await api.getCampaign(ADDRESS, ADDRESS);
    expect(lastRequest(fetchMock).url).toBe(
      `${API_V3_URL}/campaigns/${ADDRESS}?account=${ADDRESS}`
    );
  });

  it("applies the default activity limit and an explicit one", async () => {
    const fetchMock = mockFetch({ json: async () => ({ activity: [] }) });

    await api.campaignActivity(ADDRESS);
    expect(lastRequest(fetchMock).url).toContain("limit=50");

    await api.campaignActivity(ADDRESS, 10);
    expect(lastRequest(fetchMock).url).toContain("limit=10");
  });

  // Cohort indices are 1-based (the premarket page floors them at 1), so the
  // falsy check below never drops a real cohort. Pinned so that a future move
  // to 0-based indices fails here rather than silently querying the whole book.
  it("scopes the order book to a cohort when one is selected", async () => {
    const fetchMock = mockFetch({ json: async () => ({ book: {}, orders: [], trades: [] }) });

    await api.orderBook(ADDRESS);
    expect(lastRequest(fetchMock).url).toBe(`${API_V3_URL}/campaigns/${ADDRESS}/orders`);

    await api.orderBook(ADDRESS, 3);
    expect(lastRequest(fetchMock).url).toBe(`${API_V3_URL}/campaigns/${ADDRESS}/orders?cohort=3`);
  });
});

describe("an account", () => {
  // It stands beside the positions, and not every server sends it.
  it("comes with the profit that it has taken out before", async () => {
    mockFetch({ json: async () => ({ positions: [], claimed: 12.5 }) });
    await expect(api.accountPositions(ADDRESS)).resolves.toEqual({ positions: [], claimed: 12.5 });

    mockFetch({ json: async () => ({ positions: [] }) });
    await expect(api.accountPositions(ADDRESS)).resolves.toEqual({ positions: [] });
  });

  it("has its orders of all campaigns in one list", async () => {
    const fetchMock = mockFetch({ json: async () => ({ orders: [{ id: "0xorder" }] }) });

    await expect(api.accountOrders(ADDRESS)).resolves.toEqual([{ id: "0xorder" }]);
    expect(lastRequest(fetchMock).url).toBe(`${API_V3_URL}/accounts/${ADDRESS}/orders`);
  });
});

describe("buildDetailsMessage", () => {
  /**
   * The creator personal-signs this exact string and backend-v3 rebuilds it to check the signature.
   * Any drift — field order, casing, a stray space — and every save is refused. So the whole message
   * is pinned literally here, and the same literal is pinned in backend-v3's metadata.test.ts.
   */
  it("produces the message the backend re-derives", () => {
    const message = buildDetailsMessage({
      chainId: 84532,
      campaign: "0xABCDEF1234567890ABCDEF1234567890ABCDEF12",
      name: "Aurora Compute",
      description: "Distributed GPU cycles.",
      links: { website: "https://aurora.xyz/", discord: "https://discord.gg/aurora" },
      cover: "sha256:" + "ab".repeat(32),
      issuedAt: "2026-12-02T12:00:00.000Z",
    });

    expect(message).toBe(
      [
        "Arkenia campaign details",
        "chainId: 84532",
        "campaign: 0xabcdef1234567890abcdef1234567890abcdef12",
        "name: Aurora Compute",
        "website: https://aurora.xyz/",
        "x: none",
        "discord: https://discord.gg/aurora",
        "description: Distributed GPU cycles.",
        "cover: sha256:abababababababababababababababababababababababababababababababab",
        "issuedAt: 2026-12-02T12:00:00.000Z",
      ].join("\n")
    );
  });

  // Three lines of "none" would remove what is stored: nobody was asked about links here.
  it("says nothing of links that nobody was asked for", () => {
    const message = buildDetailsMessage({ chainId: 1, campaign: "0xab", name: "n", description: "d", cover: "keep", issuedAt: "t" });
    expect(message).toBe("Arkenia campaign details\nchainId: 1\ncampaign: 0xab\nname: n\ndescription: d\ncover: keep\nissuedAt: t");
  });

  // The address reaches this function in whatever casing the caller had — checksummed from viem,
  // lowercase from the API — and both must sign the same bytes.
  it("normalises the campaign address to lowercase", () => {
    const sign = (campaign: `0x${string}`) =>
      buildDetailsMessage({ chainId: 1, campaign, name: "n", description: "d", cover: "keep", issuedAt: "t" });
    expect(sign("0xABCD")).toBe(sign("0xabcd"));
  });
});
