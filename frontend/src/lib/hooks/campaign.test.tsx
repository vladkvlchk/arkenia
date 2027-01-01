import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AbiDecodingZeroDataError,
  ContractFunctionExecutionError,
  getContractError,
  HttpRequestError,
  RawContractError,
  type BaseError,
} from "viem";
import { campaignContract, factoryContract, tokenContract } from "../contracts";
import type { Cohort } from "@/entities/campaign";
import { useCampaignSummary, useClaim, useIsCreationPaused, useNeedsSettling } from "./campaign";

const { useReadContracts, writeContractAsync } = vi.hoisted(() => ({
  useReadContracts: vi.fn(),
  writeContractAsync: vi.fn(),
}));

vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  useReadContracts,
  useWriteContract: () => ({ writeContractAsync }),
}));

const CAMPAIGN = "0x1234567890abcdef1234567890abcdef12345678" as const;
const CREATOR = "0x9999999999999999999999999999999999999999" as const;

beforeEach(() => vi.clearAllMocks());

describe("useCampaignSummary", () => {
  /** What wagmi gives back when a call to `creator()` went wrong. */
  const isMissing = (error: unknown) => {
    useReadContracts.mockReturnValue({ data: undefined, error });
    return renderHook(() => useCampaignSummary(CAMPAIGN)).result.current.isMissing;
  };
  const call = { ...campaignContract(CAMPAIGN), functionName: "creator", args: [] } as const;

  it("knows an address without a contract, and a contract that is no campaign", () => {
    expect(isMissing(getContractError(new AbiDecodingZeroDataError(), call))).toBe(true);
    expect(isMissing(getContractError(new RawContractError({ data: "0x" }) as BaseError, call))).toBe(true);
  });

  // The page says "Campaign not found" about a missing one. It must not say so about a node that is down.
  it("does not call it missing when the node has not answered", () => {
    const offline = new HttpRequestError({ url: "https://rpc.test" });

    expect(isMissing(new ContractFunctionExecutionError(offline, call))).toBe(false);
    expect(isMissing(offline)).toBe(false);
    expect(isMissing(undefined)).toBe(false);
  });

  // A campaign that has just been created is not on every node yet, so the question is asked again and again.
  it("calls it missing until the network says something else", () => {
    const { result, rerender } = renderHook(() => useCampaignSummary(CAMPAIGN));
    const hear = (answer: { data?: unknown[]; error?: unknown }) => {
      useReadContracts.mockReturnValue({ data: undefined, error: null, ...answer });
      rerender();
      return result.current.isMissing;
    };

    expect(hear({ error: getContractError(new AbiDecodingZeroDataError(), call) })).toBe(true);
    expect(hear({})).toBe(true); // asked again, no answer yet
    expect(hear({ error: new HttpRequestError({ url: "https://rpc.test" }) })).toBe(true);
    expect(hear({ data: [[CAMPAIGN], CREATOR, CREATOR, 0n, 0n, 0n, false] })).toBe(false);
  });

  /** What the page is made of: the list of the factory, and what the address says about itself. */
  const answers = (created: string[]) => {
    useReadContracts.mockReturnValue({ data: [created, CREATOR, CREATOR, 7n, 2n, 5n, true], error: null });
    return renderHook(() => useCampaignSummary(CAMPAIGN)).result.current;
  };

  it("reads a campaign that the factory has created, however its address is written", () => {
    const expected = { creator: CREATOR, token: CREATOR, poolTotal: 7n, currentCohort: 2n, totalShares: 5n, poolClosed: true };

    expect(answers([CREATOR, CAMPAIGN])).toMatchObject({ summary: expected, isMissing: false });
    expect(answers([CAMPAIGN.toUpperCase().replace("0X", "0x")])).toMatchObject({ summary: expected, isMissing: false });
  });

  // Anyone can deploy a contract with the same functions that keeps the money, and send people a link to its page here.
  it("does not take the word of a contract that the factory does not know", () => {
    expect(answers([CREATOR])).toMatchObject({ summary: undefined, isMissing: true });
    expect(answers([])).toMatchObject({ summary: undefined, isMissing: true });
  });
});

describe("useIsCreationPaused", () => {
  const says = (answer?: boolean) => {
    useReadContracts.mockReturnValue({ data: answer === undefined ? undefined : [answer], error: null });
    return renderHook(() => useIsCreationPaused()).result.current;
  };

  it("knows it from the factory, which is asked about the token of this site", () => {
    expect(says(false)).toBe(true);
    expect(says(true)).toBe(false);
    expect(useReadContracts).toHaveBeenLastCalledWith(
      expect.objectContaining({ contracts: [{ ...factoryContract, functionName: "allowedTokens", args: [tokenContract.address] }] })
    );
  });

  // A silent node must not close the form to everybody.
  it("does not take silence for a pause", () => {
    expect(says(undefined)).toBe(false);
  });
});

/**
 * What the contract asks of the maker of an order: `settledUpTo >= cohort`, or nothing left of a deposit. The rest of
 * a deposit is not public, but whoever has one can take money back, or owns shares that are not written up yet.
 */
describe("useNeedsSettling", () => {
  const ME = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
  const rounds = (...shares: number[]) => shares.map((yourShares, i) => ({ index: i + 1, yourShares })) as Cohort[];
  const needs = (round: number, settledUpTo: bigint, refundable: bigint, held: Cohort[]) => {
    useReadContracts.mockReturnValue({ data: [settledUpTo, refundable] });
    return renderHook(() => useNeedsSettling(CAMPAIGN, ME, round, held)).result.current;
  };

  it("asks for it when a deposit is not written up to the round", () => {
    expect(needs(2, 1n, 5n, rounds(0, 0))).toBe(true);
    // All of it went to work, so nothing can be taken back.
    expect(needs(2, 1n, 0n, rounds(0, 7))).toBe(true);
    // The round of the order is not the one that has shares.
    expect(needs(2, 1n, 0n, rounds(0, 0, 7))).toBe(true);
  });

  it("does not ask for it when it is written up", () => {
    expect(needs(2, 2n, 5n, rounds(0, 7, 7))).toBe(false);
  });

  /** They would pay a fee for nothing. For a new investor it would be the first thing that this site asks for. */
  it("does not ask for it without a deposit", () => {
    expect(needs(2, 0n, 0n, rounds(0, 0, 0))).toBe(false);
    // Bought, and not deposited: a purchase writes up the buyer.
    expect(needs(3, 1n, 0n, rounds(7, 0, 0))).toBe(false);
  });

  it("does not know before the network has answered", () => {
    useReadContracts.mockReturnValue({ data: undefined });

    expect(renderHook(() => useNeedsSettling(CAMPAIGN, ME, 1, rounds(7))).result.current).toBeUndefined();
    // The one question is answered, the one about the shares is not.
    expect(needs(2, 1n, 0n, [{ index: 2, yourShares: undefined }] as Cohort[])).toBeUndefined();
  });
});

describe("useClaim", () => {
  // Every claim also pays what belongs to no cohort, so an empty list is a claim too.
  it.each([[[1, 3]], [[]]])("asks the campaign for the cohorts it was given: %j", async (cohorts) => {
    writeContractAsync.mockResolvedValue("0xhash");
    const claim = renderHook(() => useClaim()).result.current;

    expect(await claim(CAMPAIGN, cohorts)).toBe("0xhash");
    expect(writeContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({ address: CAMPAIGN, functionName: "claim", args: [cohorts.map(BigInt)] })
    );
  });
});
