import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detailsStore } from "./index";
import { useAllPendingDetails, useLostDetails, usePendingDetails } from "./hooks";
import { CREATOR, CAMPAIGN, DETAILS, TX } from "./test-helpers";

const CHECKSUMMED = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;
const OTHER_CREATOR = "0x9999999999999999999999999999999999999999" as const;
const MINUTE = 60_000;

const edit = () => detailsStore.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: 0 }).id;
const draft = (name = DETAILS.name) => detailsStore.add({ ...DETAILS, name }, { stage: "wallet", basedOn: 0 }).id;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  detailsStore.all().forEach((r) => detailsStore.remove(r.id));
});
afterEach(() => void vi.useRealTimers());

describe("useAllPendingDetails", () => {
  it("follows every change", () => {
    const { result } = renderHook(() => useAllPendingDetails());
    expect(result.current).toEqual([]);
    let id = "";
    act(() => void (id = edit()));
    expect(result.current.map((r) => r.stage)).toEqual(["signing"]);
    act(() => detailsStore.update(id, { stage: "saving" }));
    expect(result.current.map((r) => r.stage)).toEqual(["saving"]);
  });
});

describe("usePendingDetails", () => {
  const read = (campaign: `0x${string}` | undefined, stored?: { issuedAt?: string }) =>
    renderHook(() => usePendingDetails(campaign, stored)).result.current;

  it("finds the campaign's own, however its address is written", () => {
    edit();
    expect(read(CHECKSUMMED)?.name).toBe("Aurora Compute");
    expect(read("0x0000000000000000000000000000000000000001")).toBeUndefined();
    expect(read(undefined)).toBeUndefined();
  });

  it("does not take a campaign that is not known yet for an unknown one", () => {
    draft();
    expect(read(undefined)).toBeUndefined();
  });

  it("drops what is older than the server's version, on the disk too", () => {
    const id = edit();
    expect(read(CAMPAIGN, { issuedAt: "2026-12-02T12:00:00.000Z" })).toBeUndefined();
    expect(detailsStore.get(id)).toBeUndefined();
  });

  it("keeps a change that was typed over the server's version", () => {
    detailsStore.add(DETAILS, { stage: "signing", campaign: CAMPAIGN, basedOn: Date.parse("2026-12-02T12:00:00Z") });
    expect(read(CAMPAIGN, { issuedAt: "2026-12-02T12:00:00.000Z" })).toBeDefined();
  });
});

describe("useLostDetails", () => {
  const read = (creator?: `0x${string}`) => renderHook(() => useLostDetails(creator)).result.current;

  it("finds what was typed when the page was closed with the wallet open", () => {
    draft();
    expect(read(CREATOR)?.name).toBe("Aurora Compute");
    expect(read(OTHER_CREATOR)).toBeUndefined();
    expect(read(undefined)).toBeUndefined();
  });

  it("leaves alone what a form in this tab is still working on", () => {
    const id = draft();
    detailsStore.hold(id);
    expect(read(CREATOR)).toBeUndefined();
    detailsStore.release(id);
    expect(read(CREATOR)).toBeDefined();
  });

  // It will find its campaign by itself. Offered for another one, it would end up on both.
  it("leaves alone a transaction that is on its way", () => {
    detailsStore.update(draft(), { stage: "mining", txHash: TX });
    expect(read(CREATOR)).toBeUndefined();
  });

  // Sped up in the wallet with the page closed, it has another hash that nobody told us.
  it("gives up on a transaction that has not shown up for ten minutes", () => {
    detailsStore.update(draft(), { stage: "mining", txHash: TX });
    vi.setSystemTime(Date.now() + 11 * MINUTE);
    expect(read(CREATOR)?.name).toBe("Aurora Compute");
  });

  it("has nothing to do with campaigns that are known", () => {
    edit();
    expect(read(CREATOR)).toBeUndefined();
  });
});
