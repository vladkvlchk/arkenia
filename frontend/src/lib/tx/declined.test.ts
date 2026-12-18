import { ContractFunctionExecutionError, UserRejectedRequestError } from "viem";
import { describe, expect, it } from "vitest";
import { testUsdcAbi } from "../abi/testUsdc";
import { isDeclined } from "./declined";

describe("isDeclined", () => {
  it("finds the refusal however deep the libraries have wrapped it", () => {
    const declined = new UserRejectedRequestError(new Error("MetaMask Tx Signature: User denied transaction signature."));
    expect(isDeclined(declined)).toBe(true);
    expect(isDeclined(new ContractFunctionExecutionError(declined, { abi: testUsdcAbi, functionName: "faucet" }))).toBe(true);
    expect(isDeclined(new Error("failed", { cause: new Error("failed", { cause: { code: 4001 } }) }))).toBe(true);
  });

  it.each([
    "MetaMask Tx Signature: User denied transaction signature.",
    "User rejected the request.",
    "User canceled",
    "The request was rejected by the user",
    "User disapproved requested methods",
  ])("understands a wallet that has only words for it: %s", (message) => {
    expect(isDeclined(Object.assign(new Error(message), { code: -32603 }))).toBe(true);
  });

  it.each([
    "insufficient funds for gas * price + value",
    "execution reverted",
    "The transaction was rejected by the network",
    "Failed to fetch",
  ])("is not fooled by other errors: %s", (message) => {
    expect(isDeclined(new Error(message))).toBe(false);
  });

  it("is not fooled by what is no error at all", () => {
    expect(isDeclined(undefined)).toBe(false);
    expect(isDeclined("User rejected the request.")).toBe(false);
  });

  it("does not run forever in a circle of causes", () => {
    const a: { cause?: unknown } = {};
    a.cause = { cause: a };
    expect(isDeclined(a)).toBe(false);
  });
});
