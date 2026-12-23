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
import { campaignContract } from "../contracts";
import { useCampaignSummary, useClaim } from "./campaign";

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

beforeEach(() => vi.clearAllMocks());

describe("useCampaignSummary", () => {
  /** What wagmi gives back when a call to `creator()` went wrong. */
  const isMissing = (error: unknown) => {
    useReadContracts.mockReturnValue({ data: Array(7).fill({ status: "failure", error }) });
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
