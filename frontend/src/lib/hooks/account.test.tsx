import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountPosition } from "../api/client";
import { useAccountPositions } from "./account";

/**
 * The server knows where an account has money, and trails the chain by up to 15 seconds. The chain knows at once
 * what there is to claim. Somebody who has just claimed must not be offered the same profit again.
 */
const { useReadContracts, useApiAccountPositions } = vi.hoisted(() => ({
  useReadContracts: vi.fn(),
  useApiAccountPositions: vi.fn(),
}));

vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  useReadContracts,
}));
vi.mock("./api", () => ({ useApiAccountPositions }));

const ME = "0x9999999999999999999999999999999999999999" as const;
const AURORA = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
const QUARRY = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const;

const position = (campaignAddress: `0x${string}`, cohorts: AccountPosition["cohorts"], accrued = 0): AccountPosition => ({
  campaignAddress,
  campaignName: "Aurora Compute",
  status: "returning",
  refundable: 0,
  cohorts,
  accrued,
  totalClaimable: cohorts.reduce((sum, c) => sum + c.claimable, accrued),
});

const server = (positions: AccountPosition[], claimed?: number) =>
  useApiAccountPositions.mockReturnValue({ data: { positions, claimed }, isLoading: false, refetch: vi.fn() });

const chain = (...answers: (bigint | undefined)[]) =>
  useReadContracts.mockReturnValue({ data: answers.map((result) => ({ result })) });

const account = () => renderHook(() => useAccountPositions(ME)).result.current;

beforeEach(() => {
  vi.clearAllMocks();
  chain();
});

describe("useAccountPositions", () => {
  it("asks the chain in every campaign for what belongs to no cohort, and for each cohort", () => {
    server([
      position(AURORA, [{ index: 1, shares: 10, claimable: 1 }, { index: 3, shares: 5, claimable: 2 }]),
      position(QUARRY, []),
    ]);
    account();

    const { contracts } = useReadContracts.mock.calls[0][0];
    expect(contracts.map((c: { address: string; args: unknown[] }) => [c.address, c.args])).toEqual([
      [AURORA, [ME, []]],
      [AURORA, [ME, [1n]]],
      [AURORA, [ME, [3n]]],
      [QUARRY, [ME, []]],
    ]);
  });

  it("believes the chain about what is left to claim", () => {
    server([position(AURORA, [{ index: 1, shares: 10, claimable: 25 }]), position(QUARRY, [{ index: 1, shares: 4, claimable: 7 }])]);
    chain(0n, 0n, 0n, 7_500_000n);

    expect(account().positions?.map((p) => p.totalClaimable)).toEqual([0, 7.5]);
  });

  // The contract adds it to every answer. Three cohorts would show it three times.
  it("counts what belongs to no cohort once", () => {
    server([position(AURORA, [{ index: 1, shares: 1, claimable: 0 }, { index: 2, shares: 1, claimable: 0 }])]);
    chain(5_000_000n, 25_000_000n, 5_000_000n);

    const [aurora] = account().positions!;
    expect(aurora.cohorts.map((c) => c.claimable)).toEqual([20, 0]);
    expect(aurora).toMatchObject({ accrued: 5, totalClaimable: 25 });
  });

  it("keeps the server's figures for a campaign that the chain has not told all about", () => {
    server([position(AURORA, [{ index: 1, shares: 1, claimable: 3 }]), position(QUARRY, [{ index: 1, shares: 1, claimable: 4 }])]);
    chain(0n, undefined, 0n, 1_000_000n);

    expect(account().positions?.map((p) => p.totalClaimable)).toEqual([3, 1]);
  });

  it("does not say that an account has nothing before the server has answered", () => {
    useApiAccountPositions.mockReturnValue({ data: undefined, isLoading: true, refetch: vi.fn() });

    expect(account()).toMatchObject({ positions: undefined, earned: undefined, isLoading: true });
  });
});

describe("useAccountPositions earned", () => {
  // A claim moves money from one part of the sum to the other. Taken from two sources, the sum would drop for a
  // while by what has just been claimed.
  it("does not change with a claim that the server has not seen", () => {
    server([position(AURORA, [{ index: 1, shares: 1, claimable: 30 }])], 100);
    chain(0n, 0n);

    expect(account().earned).toBe(130);
  });

  it("is unknown with a server that does not say what was claimed", () => {
    server([position(AURORA, [{ index: 1, shares: 1, claimable: 30 }])]);

    expect(account().earned).toBeUndefined();
  });
});
