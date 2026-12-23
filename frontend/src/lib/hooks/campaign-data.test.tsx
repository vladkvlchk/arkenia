import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coverUrl, detailsStore, type PendingDetails } from "../details";
import { COVER, DETAILS } from "../details/test-helpers";
import { useAllCampaigns, useCampaignView, useCohortsView } from "./campaign-data";

/**
 * This module is the seam between the contract's integer accounting and the
 * numbers a person reads. Two things can go wrong here and neither is visible
 * in the UI: the flat multicall results can be sliced at the wrong offset, so a
 * campaign shows another campaign's figures, and the RAY arithmetic can drift
 * from the contract's, so returns are simply wrong.
 */
const {
  useReadContracts,
  useCampaigns,
  useCampaignSummary,
  useApiCampaign,
  useApiCampaigns,
  useApiCampaignMetadata,
  useApiMetadataOf,
} = vi.hoisted(() => ({
  useReadContracts: vi.fn(),
  useCampaigns: vi.fn(),
  useCampaignSummary: vi.fn(),
  useApiCampaign: vi.fn(),
  useApiCampaigns: vi.fn(),
  useApiCampaignMetadata: vi.fn(),
  useApiMetadataOf: vi.fn(),
}));

let apiEnabled = false;

vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  useReadContracts,
}));

vi.mock("./campaign", () => ({ useCampaigns, useCampaignSummary }));
vi.mock("./api", () => ({ useApiCampaign, useApiCampaigns, useApiCampaignMetadata, useApiMetadataOf }));

// API_ENABLED is a module constant, so it is exposed through a getter the tests
// can flip between the indexer-backed and on-chain-fallback paths.
vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  get API_ENABLED() {
    return apiEnabled;
  },
}));

const AURORA = "0xce9ce282137528c916a15ad5542403bff51845ca" as const;
const UNKNOWN = "0x1234567890abcdef1234567890abcdef12345678" as const;
const CREATOR = "0x9999999999999999999999999999999999999999" as const;
const RAY = 10n ** 27n;

/** wagmi returns one entry per call in a flat array — `{ result }` per contract read. */
const results = (...values: unknown[]) => ({ data: values.map((result) => ({ result })) });

beforeEach(() => {
  vi.clearAllMocks();
  apiEnabled = false;
  useCampaigns.mockReturnValue({ campaigns: [], isLoading: false });
  useCampaignSummary.mockReturnValue({ summary: undefined, isLoading: false });
  useApiCampaign.mockReturnValue({ data: undefined });
  useApiCampaigns.mockReturnValue({ data: undefined, isError: false });
  useApiCampaignMetadata.mockReturnValue({ data: undefined });
  useApiMetadataOf.mockImplementation((addresses: string[]) => addresses.map(() => ({ data: undefined, isLoading: false })));
  useReadContracts.mockReturnValue({ data: undefined, isLoading: false });
  detailsStore.all().forEach((r) => detailsStore.remove(r.id));
});

/** Details that this browser has not published yet. */
function pending(campaign: `0x${string}`, change: Partial<PendingDetails> = {}) {
  const { id } = detailsStore.add({ ...DETAILS, creator: CREATOR }, { stage: "signing", campaign, basedOn: 0 });
  detailsStore.update(id, change);
  return id;
}

describe("useAllCampaigns on-chain fallback", () => {
  /**
   * Six reads per campaign land in one flat array. If the stride or the base
   * offset is wrong, every campaign after the first renders another campaign's
   * pool — a plausible-looking screen that is entirely false.
   */
  it("slices each campaign's reads out of the flat multicall result", () => {
    useCampaigns.mockReturnValue({ campaigns: [AURORA, UNKNOWN], isLoading: false });
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(
        CREATOR, 1_000_000_000n, 0n, 0n, 0n, false,          // Aurora: 1 000 in pool, no cohorts
        CREATOR, 500_000_000n, 2n, 250_000_000n, 40_000_000n, true // Unknown: 500 pool, 2 cohorts, closed
      ),
    });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns).toHaveLength(2);
    const [unknown, aurora] = result.current.campaigns;
    expect(aurora).toMatchObject({
      address: AURORA,
      poolBalance: 1000,
      totalWithdrawn: 0,
      cohortCount: 0,
      status: "open",
      poolClosed: false,
    });
    expect(unknown).toMatchObject({
      address: UNKNOWN,
      poolBalance: 500,
      totalWithdrawn: 250,
      totalReturned: 40,
      cohortCount: 2,
      status: "returning",
      poolClosed: true,
    });
  });

  // The factory lists the oldest first, and says nothing about dates or people. Today and nobody were shown
  // for all of them once.
  it("puts the newest first, and leaves open what the chain does not say", () => {
    useCampaigns.mockReturnValue({ campaigns: [AURORA, UNKNOWN], isLoading: false });
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(CREATOR, 0n, 0n, 0n, 0n, false, CREATOR, 0n, 0n, 0n, 0n, false),
    });

    const { campaigns } = renderHook(() => useAllCampaigns()).result.current;

    expect(campaigns.map((c) => c.address)).toEqual([UNKNOWN, AURORA]);
    expect(campaigns[0].createdAt).toBe("");
    expect(campaigns[0].believers).toBeUndefined();
  });

  // Lifetime deposits are not stored on chain; they are the refundable pool plus
  // everything the creator has already deployed.
  it("derives lifetime deposits from pool plus deployed capital", () => {
    useCampaigns.mockReturnValue({ campaigns: [AURORA], isLoading: false });
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(CREATOR, 600_000_000n, 1n, 400_000_000n, 0n),
    });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns[0].totalDeposited).toBe(1000);
  });

  /**
   * A single failed read in a multicall arrives as an entry with no result. The
   * campaign is dropped rather than rendered with a zero creator and zeroed
   * figures, which would read as a real but empty campaign.
   */
  it("drops a campaign whose reads did not resolve", () => {
    useCampaigns.mockReturnValue({ campaigns: [AURORA, UNKNOWN], isLoading: false });
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(
        undefined, undefined, undefined, undefined, undefined, undefined,
        CREATOR, 500_000_000n, 0n, 0n, 0n, false
      ),
    });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns).toHaveLength(1);
    expect(result.current.campaigns[0].address).toBe(UNKNOWN);
  });
});

describe("useAllCampaigns source selection", () => {
  it("prefers the indexer when it has answered", () => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({
      data: [{ address: UNKNOWN, name: "From indexer", believers: 12 }],
      isError: false,
    });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns[0]).toMatchObject({ name: "From indexer", believers: 12 });
    expect(result.current.isLoading).toBe(false);
  });

  // The on-chain path has no believer count and no creation time, so an empty
  // or failing indexer must not leave the page blank.
  it("falls back to chain reads when the indexer errors", () => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({ data: undefined, isError: true });
    useCampaigns.mockReturnValue({ campaigns: [AURORA], isLoading: false });
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(CREATOR, 1_000_000_000n, 0n, 0n, 0n),
    });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns[0].poolBalance).toBe(1000);
  });

  it("falls back when the indexer answers with an empty list", () => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({ data: [], isError: false });
    useCampaigns.mockReturnValue({ campaigns: [AURORA], isLoading: false });
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(CREATOR, 1_000_000_000n, 0n, 0n, 0n),
    });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns).toHaveLength(1);
  });

  // One failed poll used to turn every name on the page into "Campaign 0x…" until the next one.
  it("keeps the indexer's last answer when a later poll fails", () => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({ data: [{ address: UNKNOWN, name: "From indexer" }], isError: true });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns[0].name).toBe("From indexer");
  });

  // For a campaign that nobody has named, the indexer makes a name out of the address.
  it("calls a campaign that nobody has named by the name made from its address", () => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({
      data: [{ address: AURORA, name: "Campaign 0xce9c…45ca", description: "" }],
      isError: false,
    });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns[0].name).toBe("Campaign 0xce9c…45ca");
  });

  it("calls it by the stored name from then on", () => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({
      data: [{ address: AURORA, name: "Renamed", description: "d", coverUrl: "https://covers.test/a" }],
      isError: false,
    });

    const { result } = renderHook(() => useAllCampaigns());

    expect(result.current.campaigns[0]).toMatchObject({ name: "Renamed", coverUrl: "https://covers.test/a" });
  });
});

/**
 * The indexer trails the chain by a minute or more. A campaign created meanwhile was missing from
 * the list, for its creator and for everyone else.
 */
describe("useAllCampaigns with campaigns the index does not have yet", () => {
  beforeEach(() => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({ data: [{ address: AURORA, name: "Renamed" }], isError: false });
    useCampaigns.mockReturnValue({ campaigns: [AURORA, UNKNOWN], isLoading: false });
    useReadContracts.mockReturnValue({ isLoading: false, ...results(CREATOR, 0n, 0n, 0n, 0n) });
  });

  const list = () => renderHook(() => useAllCampaigns()).result.current.campaigns;

  it("adds them from the chain, on top", () => {
    expect(list().map((c) => [c.address, c.name])).toEqual([
      [UNKNOWN, "Campaign 0x1234…5678"],
      [AURORA, "Renamed"],
    ]);
  });

  it("reads only those from the chain", () => {
    list();
    const { contracts } = useReadContracts.mock.calls.at(-1)![0];
    expect(contracts.map((c: { address: string }) => c.address)).toEqual(Array(6).fill(UNKNOWN));
  });

  it("shows everyone the name that is already stored for them", () => {
    useApiMetadataOf.mockReturnValue([
      { data: { campaignAddress: UNKNOWN, name: "Fresh", description: "d", updatedAt: "2026-12-02T12:00:00.000Z" } },
    ]);
    expect(list()[0]).toMatchObject({ address: UNKNOWN, name: "Fresh" });
    expect(useApiMetadataOf).toHaveBeenCalledWith([UNKNOWN]);
  });

  it("holds one back until the server has said what it is called", () => {
    useApiMetadataOf.mockReturnValue([{ data: undefined, isLoading: true }]);
    expect(list().map((c) => c.address)).toEqual([AURORA]);
  });

  it("does not hold back one that this browser can name itself", () => {
    useApiMetadataOf.mockReturnValue([{ data: undefined, isLoading: true }]);
    pending(UNKNOWN);
    expect(list()[0]).toMatchObject({ address: UNKNOWN, name: DETAILS.name });
  });

  // Right after the index was reset it is empty, but the names are all still there.
  it("asks for names when the index is empty, too", () => {
    useApiCampaigns.mockReturnValue({ data: [], isError: false });
    list();
    expect(useApiMetadataOf).toHaveBeenLastCalledWith([AURORA, UNKNOWN]);
  });

  it("does not list a campaign twice when the two write its address differently", () => {
    useCampaigns.mockReturnValue({
      campaigns: ["0xcE9ce282137528c916A15Ad5542403bfF51845ca", UNKNOWN],
      isLoading: false,
    });
    expect(list()).toHaveLength(2);
  });

  // An index that is being rebuilt lacks almost everything.
  it("does not ask the server for hundreds of names at once", () => {
    const many = Array.from({ length: 300 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, "0")}` as const);
    useCampaigns.mockReturnValue({ campaigns: many, isLoading: false });
    useReadContracts.mockReturnValue({ isLoading: false, data: undefined });
    list();
    expect(useApiMetadataOf).toHaveBeenLastCalledWith(many.slice(-20));
  });

  it("asks for no names while the server itself is down", () => {
    useApiCampaigns.mockReturnValue({ data: undefined, isError: true });
    list();
    expect(useApiMetadataOf).toHaveBeenLastCalledWith([]);
  });
});

/**
 * The chain usually answers first, and it knows no names: every visit used to begin with a name made
 * from the address, replaced by the real one a moment later.
 */
describe("waiting for the server to say what a campaign is called", () => {
  const summary = {
    creator: CREATOR,
    token: CREATOR,
    poolTotal: 0n,
    currentCohort: 0n,
    totalShares: 0n,
    rewardReserves: 0n,
    poolClosed: false,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    apiEnabled = true;
    useCampaignSummary.mockReturnValue({ summary, isLoading: false });
    useCampaigns.mockReturnValue({ campaigns: [UNKNOWN], isLoading: false });
    useReadContracts.mockReturnValue({ isLoading: false, ...results(CREATOR, 0n, 0n, 0n, 0n) });
  });
  afterEach(() => void vi.useRealTimers());

  it("does not show a campaign under a made-up name meanwhile", () => {
    useApiCampaignMetadata.mockReturnValue({ data: undefined, isLoading: true });
    const { result, rerender } = renderHook(() => useCampaignView(UNKNOWN));
    expect(result.current).toMatchObject({ campaign: undefined, isLoading: true });

    useApiCampaignMetadata.mockReturnValue({
      data: { name: "Real", description: "", updatedAt: "2026-09-08T00:00:00.000Z" },
      isLoading: false,
    });
    rerender();
    expect(result.current).toMatchObject({ campaign: { name: "Real" }, isLoading: false });
  });

  it("shows it as soon as the server turns out to be unreachable", () => {
    useApiCampaignMetadata.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    expect(renderHook(() => useCampaignView(UNKNOWN)).result.current.campaign?.name).toBe("Campaign 0x1234…5678");
  });

  // This is the page people move money on, so a silent server must not keep them from it.
  it("gives up after two seconds of silence", () => {
    useApiCampaignMetadata.mockReturnValue({ data: undefined, isLoading: true });
    const { result } = renderHook(() => useCampaignView(UNKNOWN));
    act(() => void vi.advanceTimersByTime(1_999));
    expect(result.current.campaign).toBeUndefined();
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toMatchObject({ campaign: { name: "Campaign 0x1234…5678" }, isLoading: false });
  });

  it.each([
    ["this browser", () => void pending(UNKNOWN), DETAILS.name],
    [
      "the index",
      () =>
        void useApiCampaign.mockReturnValue({
          data: { campaign: { address: UNKNOWN, name: "Indexed", description: "" }, cohorts: [] },
        }),
      "Indexed",
    ],
  ])("does not wait when %s knows the name", (_, arrange, name) => {
    useApiCampaignMetadata.mockReturnValue({ data: undefined, isLoading: true });
    arrange();
    expect(renderHook(() => useCampaignView(UNKNOWN)).result.current.campaign?.name).toBe(name);
  });

  it("does not wait without a server", () => {
    apiEnabled = false;
    useApiCampaignMetadata.mockReturnValue({ data: undefined, isLoading: true });
    expect(renderHook(() => useCampaignView(UNKNOWN)).result.current.campaign).toBeDefined();
  });

  it("holds the whole list back the same way, and no longer", () => {
    useApiCampaigns.mockReturnValue({ data: undefined, isLoading: true });
    const { result } = renderHook(() => useAllCampaigns());
    expect(result.current).toMatchObject({ campaigns: [], isLoading: true });
    act(() => void vi.advanceTimersByTime(2_000));
    expect(result.current).toMatchObject({ campaigns: [{ address: UNKNOWN }], isLoading: false });
  });
});

describe("useAllCampaigns with details that this browser has not published yet", () => {
  beforeEach(() => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({ data: [{ address: AURORA, name: "Renamed" }], isError: false });
  });

  const list = () => renderHook(() => useAllCampaigns()).result.current.campaigns;

  it("shows them in place of the published ones", () => {
    pending(AURORA);
    expect(list()).toMatchObject([{ address: AURORA, name: DETAILS.name, coverUrl: coverUrl(COVER) }]);
  });

  // The receipt is here before the node behind the list has the block.
  it("lists a campaign that neither the index nor the chain shows yet", () => {
    pending(UNKNOWN);
    expect(list().map((c) => [c.address, c.name])).toEqual([
      [UNKNOWN, DETAILS.name],
      [AURORA, "Renamed"],
    ]);
  });

  it("lists it once when both know it", () => {
    pending(AURORA);
    expect(list()).toHaveLength(1);
  });

  it("lists nothing of its own before the rest has loaded", () => {
    useApiCampaigns.mockReturnValue({ data: undefined, isError: false });
    useCampaigns.mockReturnValue({ campaigns: [], isLoading: true });
    pending(UNKNOWN);
    expect(list()).toEqual([]);
  });

  it("follows every change at once", () => {
    const { result } = renderHook(() => useAllCampaigns());
    expect(result.current.campaigns[0].name).toBe("Renamed");
    act(() => void pending(AURORA));
    expect(result.current.campaigns[0].name).toBe(DETAILS.name);
  });
});

describe("useCampaignView metadata precedence", () => {
  const summary = {
    creator: CREATOR,
    token: CREATOR,
    poolTotal: 1_000_000_000n,
    currentCohort: 0n,
    totalShares: 0n,
    rewardReserves: 0n,
    poolClosed: false,
  };

  it("uses the stored record", () => {
    useCampaignSummary.mockReturnValue({ summary, isLoading: false });
    useApiCampaignMetadata.mockReturnValue({
      data: { name: "Stored name", description: "d", updatedAt: "2026-09-08T00:00:00.000Z" },
    });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.name).toBe("Stored name");
  });

  /**
   * The backend returns the epoch as updatedAt when it has no stored record and
   * is echoing a derived name back. Taking that as authoritative would replace
   * the locally derived name with an identical one — harmless — but also pin a
   * placeholder cover, so the sentinel is checked rather than the payload.
   */
  it("ignores a record the backend only derived", () => {
    useCampaignSummary.mockReturnValue({ summary, isLoading: false });
    useApiCampaignMetadata.mockReturnValue({
      data: { name: "Derived", description: "", updatedAt: "1970-01-01T00:00:00.000Z" },
    });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.name).toBe("Campaign 0x1234…5678");
  });

  // Taking the stored record as a whole: a cover that was removed must not come back from an index
  // that has not heard of it yet.
  it("shows no cover when the stored record has none", () => {
    useCampaignSummary.mockReturnValue({ summary, isLoading: false });
    useApiCampaign.mockReturnValue({
      data: { campaign: { address: UNKNOWN, name: "Stored name", coverUrl: "https://covers.test/old" }, cohorts: [] },
    });
    useApiCampaignMetadata.mockReturnValue({
      data: { name: "Stored name", description: "d", updatedAt: "2026-09-08T00:00:00.000Z" },
    });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.coverUrl).toBeUndefined();
  });

  it.each([
    ["nobody has named it", { isSuccess: true, data: { updatedAt: "1970-01-01T00:00:00.000Z" } }, true],
    ["it has a name", { isSuccess: true, data: { name: "n", updatedAt: "2026-09-08T00:00:00.000Z" } }, false],
    ["the server does not say", { isSuccess: false, data: undefined }, false],
  ])("knows whether a campaign is without a name: %s", (_, answer, unnamed) => {
    useCampaignSummary.mockReturnValue({ summary, isLoading: false });
    useApiCampaignMetadata.mockReturnValue(answer);
    expect(renderHook(() => useCampaignView(UNKNOWN)).result.current.isUnnamed).toBe(unnamed);
  });

  it("returns nothing until the summary resolves", () => {
    useCampaignSummary.mockReturnValue({ summary: undefined, isLoading: true });

    const { result } = renderHook(() => useCampaignView(AURORA));

    expect(result.current.campaign).toBeUndefined();
    expect(result.current.isLoading).toBe(true);
  });
});

describe("useCampaignView with details that this browser has not published yet", () => {
  const summary = {
    creator: CREATOR,
    token: CREATOR,
    poolTotal: 0n,
    currentCohort: 0n,
    totalShares: 0n,
    rewardReserves: 0n,
    poolClosed: false,
  };
  const onServer = (change: object = {}) =>
    useApiCampaignMetadata.mockReturnValue({
      isSuccess: true,
      data: {
        name: "Stored",
        description: "d",
        coverUrl: "https://covers.test/a",
        updatedAt: "2026-12-02T12:00:00.000Z",
        issuedAt: "2026-12-02T12:00:00.000Z",
        ...change,
      },
    });
  const view = () => renderHook(() => useCampaignView(UNKNOWN)).result.current;

  beforeEach(() => void useCampaignSummary.mockReturnValue({ summary, isLoading: false }));

  /** What the creator saw in the recording: "Campaign 0x…" first, the name seconds later. */
  it("shows them from the first moment", () => {
    pending(UNKNOWN);
    expect(view().campaign).toMatchObject({
      name: DETAILS.name,
      description: DETAILS.description,
      coverUrl: coverUrl(COVER),
    });
  });

  // "Campaign not found", about a campaign whose receipt is in this browser.
  it("shows the campaign even before any node has its block", () => {
    useCampaignSummary.mockReturnValue({ summary: undefined, isLoading: false });
    pending(UNKNOWN);
    expect(view()).toMatchObject({
      isLoading: false,
      campaign: { address: UNKNOWN, name: DETAILS.name, creator: { address: CREATOR }, status: "open", poolBalance: 0 },
    });
  });

  it.each([
    ["keeps", "keep", "https://covers.test/a"],
    ["removes", "none", undefined],
  ] as const)("%s the published cover as chosen", (_, kind, expected) => {
    onServer({ issuedAt: undefined });
    pending(UNKNOWN, { cover: { kind } });
    expect(view().campaign?.coverUrl).toBe(expected);
  });

  it("does not pretend that a refused image is there", () => {
    onServer({ issuedAt: undefined });
    pending(UNKNOWN, { stage: "cover", problem: "cover-rejected", retryAt: Infinity });
    expect(view().campaign).toMatchObject({ name: DETAILS.name, coverUrl: "https://covers.test/a" });
  });

  // Changed on a phone meanwhile: this browser would go on showing a name nobody else sees.
  it("forgets them when the server has newer ones", () => {
    const id = pending(UNKNOWN);
    onServer();
    expect(view().campaign?.name).toBe("Stored");
    expect(detailsStore.get(id)).toBeUndefined();
  });

  it("does not mistake its own saved text for newer details", () => {
    const id = pending(UNKNOWN, { stage: "cover", issuedAt: "2026-12-02T12:00:00.000Z" });
    onServer({ coverUrl: undefined });
    expect(view().campaign?.coverUrl).toBe(coverUrl(COVER));
    expect(detailsStore.get(id)).toBeDefined();
  });
});

/**
 * `rewardReserves` is returned *minus claimed*, so it is only equal to lifetime
 * returned until the first claim. Reading it as "returned" made a campaign that
 * had returned 210 render 0.000001 next to a cohort row still showing 210 — two
 * numbers for one quantity on one page. Lifetime figures come from the indexer;
 * the chain keeps the ones a pending transaction is about to change.
 */
describe("useCampaignView figure sourcing", () => {
  // Deployed 900 of 1200 deposited; 210 returned and since claimed, so reserves
  // are down to dust and the pool holds the un-deployed 300.
  const claimed = {
    creator: CREATOR,
    token: CREATOR,
    poolTotal: 300_000_000n,
    currentCohort: 1n,
    totalShares: 900_000_000n,
    rewardReserves: 1n,
    poolClosed: false,
  };

  const indexed = {
    address: UNKNOWN,
    name: "Indexed",
    description: "",
    creator: { address: CREATOR },
    status: "returning" as const,
    poolBalance: 300,
    totalDeposited: 1200,
    totalWithdrawn: 900,
    totalReturned: 210,
    cohortCount: 1,
    believers: 4,
    createdAt: "2026-07-10T18:11:06.000Z",
    poolClosed: false,
  };

  it("takes lifetime returned from the indexer, not the depleted reserve", () => {
    useCampaignSummary.mockReturnValue({ summary: claimed, isLoading: false });
    useApiCampaign.mockReturnValue({ data: { campaign: indexed, cohorts: [] } });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.totalReturned).toBe(210);
  });

  // believers and createdAt have no on-chain source at all.
  it("takes believers and creation time from the indexer", () => {
    useCampaignSummary.mockReturnValue({ summary: claimed, isLoading: false });
    useApiCampaign.mockReturnValue({ data: { campaign: indexed, cohorts: [] } });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.believers).toBe(4);
    expect(result.current.campaign?.createdAt).toBe("2026-07-10T18:11:06.000Z");
  });

  /**
   * The indexer trails the chain by a poll, and this is the page people transact
   * on — a deposit that has confirmed must not read stale while it catches up.
   */
  it("keeps the chain's figures for what the next transaction changes", () => {
    useCampaignSummary.mockReturnValue({
      summary: { ...claimed, poolTotal: 800_000_000n },
      isLoading: false,
    });
    useApiCampaign.mockReturnValue({ data: { campaign: indexed, cohorts: [] } });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.poolBalance).toBe(800);
  });

  // "Total deposited 0" beside "Refundable 250": what a first deposit looked like until the next poll.
  it("never says that less was deposited than is in the pool and at work", () => {
    useCampaignSummary.mockReturnValue({ summary: { ...claimed, poolTotal: 800_000_000n }, isLoading: false });
    useApiCampaign.mockReturnValue({ data: { campaign: indexed, cohorts: [] } });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.totalDeposited).toBe(1700);
  });

  // Closing is one transaction away on this page, and the indexer may not have seen it yet. A deposit
  // panel that still took money would lead people into a transaction that must fail.
  it("takes a closed pool from the chain before the indexer has seen it", () => {
    useCampaignSummary.mockReturnValue({ summary: { ...claimed, poolClosed: true }, isLoading: false });
    useApiCampaign.mockReturnValue({ data: { campaign: indexed, cohorts: [] } });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.poolClosed).toBe(true);
  });

  it("falls back to the on-chain campaign when the indexer is unavailable", () => {
    useCampaignSummary.mockReturnValue({ summary: claimed, isLoading: false });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.poolBalance).toBe(300);
    expect(result.current.campaign?.totalReturned).toBe(0.000001);
  });

  // An RPC hiccup should not blank a page the indexer can already describe.
  it("still renders from the indexed record when the chain reads fail", () => {
    useCampaignSummary.mockReturnValue({ summary: undefined, isLoading: false });
    useApiCampaign.mockReturnValue({ data: { campaign: indexed, cohorts: [] } });

    const { result } = renderHook(() => useCampaignView(UNKNOWN));

    expect(result.current.campaign?.totalReturned).toBe(210);
  });
});

/**
 * "Campaign not found" is a statement about the network. With the node and the server both silent nobody has
 * made it, and somebody with money in the campaign would read that it is gone.
 */
describe("useCampaignView without an answer", () => {
  const view = (address: `0x${string}` = UNKNOWN) => renderHook(() => useCampaignView(address)).result.current;

  it("knows that there is no campaign once the network says so", () => {
    useCampaignSummary.mockReturnValue({ isMissing: true, isLoading: false });

    expect(view()).toMatchObject({ campaign: undefined, isLoading: false, isError: false });
  });

  it("does not call it missing when nobody has answered", () => {
    apiEnabled = true;
    useCampaignSummary.mockReturnValue({ isMissing: false, isLoading: false });
    useApiCampaign.mockReturnValue({ data: undefined, isLoading: false });

    expect(view()).toMatchObject({ campaign: undefined, isLoading: false, isError: true });
  });

  it("waits for the server when the network is silent", () => {
    apiEnabled = true;
    useCampaignSummary.mockReturnValue({ isMissing: false, isLoading: false });
    useApiCampaign.mockReturnValue({ data: undefined, isLoading: true });

    expect(view()).toMatchObject({ isLoading: true, isError: false });
  });

  it("asks both again", () => {
    apiEnabled = true;
    const refetch = vi.fn();
    const refetchServer = vi.fn();
    useCampaignSummary.mockReturnValue({ isMissing: false, isLoading: false, refetch });
    useApiCampaign.mockReturnValue({ data: undefined, isLoading: false, refetch: refetchServer });

    view().retry();

    expect(refetch).toHaveBeenCalledTimes(1);
    expect(refetchServer).toHaveBeenCalledTimes(1);
  });

  // Nobody can be asked about /campaign/nonsense, and trying again would not help.
  it("does not offer to try again with something that is no address", () => {
    useCampaignSummary.mockReturnValue({ isMissing: false, isLoading: false });

    expect(view("nonsense" as `0x${string}`).isError).toBe(false);
  });
});

describe("useAllCampaigns without an answer", () => {
  const list = () => renderHook(() => useAllCampaigns()).result.current;

  it("does not say that there are no campaigns when nobody has answered", () => {
    apiEnabled = true;
    useApiCampaigns.mockReturnValue({ data: undefined, isError: true });
    useCampaigns.mockReturnValue({ campaigns: [], isLoading: false, isError: true });

    expect(list()).toMatchObject({ campaigns: [], isLoading: false, isError: true });
  });

  it("says that there are none when the network does", () => {
    expect(list()).toMatchObject({ campaigns: [], isLoading: false, isError: false });
  });

  it("does not say so about campaigns that exist and could not be read", () => {
    useCampaigns.mockReturnValue({ campaigns: [AURORA], isLoading: false });
    useReadContracts.mockReturnValue({ isLoading: false, data: [{ error: new Error("timeout") }] });

    expect(list()).toMatchObject({ campaigns: [], isError: true });
  });

  it("asks everybody again", () => {
    apiEnabled = true;
    const [server, factory, reads] = [vi.fn(), vi.fn(), vi.fn()];
    useApiCampaigns.mockReturnValue({ data: undefined, isError: true, refetch: server });
    useCampaigns.mockReturnValue({ campaigns: [AURORA], isLoading: false, refetch: factory });
    useReadContracts.mockReturnValue({ data: undefined, isLoading: false, refetch: reads });

    list().retry();

    for (const refetch of [server, factory, reads]) expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("useCohortsView", () => {
  /**
   * returned = totalShares × (cohortAcc + globalAcc) / RAY, mirroring the
   * contract's accumulator accounting. The global accumulator covers returns
   * paid to every cohort at once; the per-cohort one covers targeted returns.
   * Dropping either term understates what a cohort has been paid.
   */
  it("computes returns from both accumulators", () => {
    // 1 000 shares, 0.1 USDC per share globally and 0.05 targeted → 150 returned.
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(
        RAY / 10n,               // globalAccRay = 0.1
        0n,                      // accrued
        1_000_000_000n,          // totalCohortShares = 1 000
        RAY / 20n,               // cohortAccRay = 0.05
        250_000_000n,            // your shares = 250
        30_000_000n              // your claimable = 30
      ),
    });

    const { result } = renderHook(() => useCohortsView(AURORA, CREATOR, 1n));

    expect(result.current.cohorts).toHaveLength(1);
    expect(result.current.cohorts[0]).toMatchObject({
      index: 1,
      totalShares: 1000,
      returned: 150,
      yourShares: 250,
      yourClaimable: 30,
    });
  });

  /**
   * A cohort's formation time is in the Withdrawn event, not in contract state,
   * so the chain cannot supply it and the column rendered "—" on every row. It
   * is matched by index, not by array position: the indexer may return cohorts
   * in any order, or a subset.
   */
  it("fills formation times from the indexer, by index", () => {
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(
        0n, 0n,
        1_000_000_000n, 0n, 0n, 0n,   // cohort 1
        2_000_000_000n, 0n, 0n, 0n    // cohort 2
      ),
    });
    useApiCampaign.mockReturnValue({
      data: {
        campaign: undefined,
        cohorts: [
          { index: 2, formedAt: "2026-07-12T09:00:00.000Z" },
          { index: 1, formedAt: "2026-07-10T18:11:10.000Z" },
        ],
      },
    });

    const { result } = renderHook(() => useCohortsView(AURORA, CREATOR, 2n));

    expect(result.current.cohorts.map((c) => c.formedAt)).toEqual([
      "2026-07-10T18:11:10.000Z",
      "2026-07-12T09:00:00.000Z",
    ]);
  });

  // Without the indexer the field stays empty, which fmtDate renders as "—".
  // An undefined here would reach the formatter and print "Invalid Date".
  it("leaves formation empty rather than undefined when the indexer is absent", () => {
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(0n, 0n, 1_000_000_000n, 0n, 0n, 0n),
    });

    const { result } = renderHook(() => useCohortsView(AURORA, CREATOR, 1n));

    expect(result.current.cohorts[0].formedAt).toBe("");
  });

  // Four reads per cohort follow two that are about all of them; an off-by-one in
  // that base offset would attribute cohort 2's supply to cohort 1.
  it("keeps each cohort's reads with its own index", () => {
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(
        0n, 0n,
        1_000_000_000n, 0n, 0n, 0n,   // cohort 1
        2_000_000_000n, 0n, 0n, 0n    // cohort 2
      ),
    });

    const { result } = renderHook(() => useCohortsView(AURORA, CREATOR, 2n));

    expect(result.current.cohorts.map((c) => [c.index, c.totalShares])).toEqual([
      [1, 1000],
      [2, 2000],
    ]);
  });

  /**
   * pendingRewardOf adds what the viewer earned with shares that have since changed hands to whatever
   * cohorts it is asked about. Asked about one at a time, it says it once for each: a viewer with three
   * cohorts and 5 USDC of that would be shown 15 USDC that nobody pays out.
   */
  it("takes what belongs to no cohort off each of them, and says it once", () => {
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(
        0n,
        5_000_000n,                                        // accrued = 5
        1_000_000_000n, 0n, 100_000_000n, 25_000_000n,     // cohort 1: 20 of its own
        2_000_000_000n, 0n, 0n, 5_000_000n                 // cohort 2: none
      ),
    });

    const { cohorts, accrued } = renderHook(() => useCohortsView(AURORA, CREATOR, 2n)).result.current;

    expect(accrued).toBe(5);
    expect(cohorts.map((c) => c.yourClaimable)).toEqual([20, 0]);
  });

  // 2 200 over 15 000 shares is no whole number per share. The contract cuts it off, and cut off once
  // more here the round would read "2 199.99 returned" to a creator who has sent 2 200.
  it("gives back the amount that was returned, although the contract keeps it per share", () => {
    const perShare = (2_200_000_000n * RAY) / 15_000_000_000n;
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(0n, 0n, 15_000_000_000n, perShare, 0n, 0n),
    });

    const { cohorts } = renderHook(() => useCohortsView(AURORA, CREATOR, 1n)).result.current;

    expect(cohorts[0].returned).toBe(2200);
  });

  it("returns no cohorts before the creator has deployed anything", () => {
    const { result } = renderHook(() => useCohortsView(AURORA, CREATOR, 0n));

    expect(result.current.cohorts).toEqual([]);
  });

  it("reports zeroes for a viewer holding no shares", () => {
    useReadContracts.mockReturnValue({
      isLoading: false,
      ...results(0n, 0n, 1_000_000_000n, 0n, 0n, 0n),
    });

    const { result } = renderHook(() => useCohortsView(AURORA, undefined, 1n));

    expect(result.current.cohorts[0]).toMatchObject({ yourShares: 0, yourClaimable: 0 });
  });
});
