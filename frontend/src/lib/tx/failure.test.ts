import {
  ChainMismatchError,
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  encodeErrorResult,
  getContractError,
  HttpRequestError,
  InsufficientFundsError,
  InternalRpcError,
  ResourceUnavailableRpcError,
  UserRejectedRequestError,
  type BaseError,
} from "viem";
import { baseSepolia } from "viem/chains";
import { describe, expect, it } from "vitest";
import { campaignV4Abi } from "../abi/campaignV4";
import { testUsdcAbi } from "../abi/testUsdc";
import { ApiError } from "../api/client";
import { TransactionStopped, TransactionUnconfirmed } from "./confirm";
import { explainHarmless, failureToast } from "./failure";

const TX = "0xaaa";

/** As wagmi reports anything that goes wrong with a call to a contract. */
const calling = (cause: BaseError, functionName: "faucet" | "approve" = "faucet") =>
  getContractError(cause, {
    abi: testUsdcAbi,
    address: "0xe1124725E81B3af7A06Ca823af5eF3958DaBE79C",
    args: [],
    functionName,
    docsPath: "/docs/contract/writeContract",
    sender: "0xFF7c902Da93080458B03a12B0f4865c51E4fB640",
  });

const refusedWith = (
  errorName: "Overfill" | "InsufficientPool" | "AlreadyInitialized" | "DepositsClosed" | "NotCreator"
) =>
  new ContractFunctionExecutionError(
    new ContractFunctionRevertedError({
      abi: campaignV4Abi,
      data: encodeErrorResult({ abi: campaignV4Abi, errorName }),
      functionName: "claim",
    }),
    { abi: campaignV4Abi, functionName: "claim", args: [[1n]] }
  );

describe("failureToast", () => {
  it("is calm about the person's own decision", () => {
    expect(failureToast("Faucet request", calling(new UserRejectedRequestError(new Error("denied"))))).toEqual({
      title: "Faucet request cancelled",
      description: "You declined it in your wallet.",
      intent: "default",
    });
  });

  /** Some wallets report a refusal with the code of a failed call, which viem takes for a revert. */
  it("knows a refusal that looks like a revert", () => {
    const toast = failureToast("Deposit", calling(new InternalRpcError(new Error("User denied transaction signature."))));
    expect(toast).toMatchObject({ title: "Deposit cancelled", intent: "default" });
  });

  it("is calm about a transaction that was cancelled in the wallet after it was sent", () => {
    expect(failureToast("Deposit", new TransactionStopped("replaced", TX))).toEqual({
      title: "Deposit cancelled",
      description: "You replaced the transaction in your wallet.",
      intent: "default",
      txHash: TX,
    });
  });

  it("shows the transaction that the contract refused", () => {
    expect(failureToast("Deposit", new TransactionStopped("reverted", TX))).toMatchObject({
      title: "Deposit failed",
      intent: "danger",
      txHash: TX,
    });
  });

  it("says why, and that no more than the fee is lost", () => {
    expect(failureToast("Purchase", new TransactionStopped("reverted", TX, "Overfill"))).toMatchObject({
      description: "Somebody was faster. This order has fewer shares left. Only the network fee was spent.",
      txHash: TX,
    });
    // One that has no words here, and one that nobody could tell.
    for (const refusal of ["AlreadyInitialized", undefined]) {
      expect(failureToast("Purchase", new TransactionStopped("reverted", TX, refusal)).description).toBe(
        "The contract refused it. Only the network fee was spent."
      );
    }
  });

  it("does not call it a failure when nobody knows", () => {
    expect(failureToast("Deposit", new TransactionUnconfirmed(TX))).toMatchObject({
      title: "Deposit not confirmed yet",
      intent: "info",
      txHash: TX,
    });
  });
});

describe("failureToast on what a wallet cannot do", () => {
  it.each([
    ["no ETH", calling(new InsufficientFundsError()), /needs a little ETH/],
    ["no ETH, in the words of a node", new Error("insufficient funds for gas * price + value: balance 0"), /needs a little ETH/],
    ["another network", new ChainMismatchError({ chain: baseSepolia, currentChainId: 1 }), /on another network/],
    ["an open request", calling(new ResourceUnavailableRpcError(new Error("already pending"))), /already has a request open/],
    ["a lost connection", Object.assign(new Error("…"), { name: "ConnectorNotConnectedError" }), /not connected any more/],
    ["an earlier transaction", new Error("nonce too low"), /earlier transaction/],
    ["a silent network", calling(new HttpRequestError({ url: "https://rpc" })), /network did not answer/],
    ["no network at all", new TypeError("Failed to fetch"), /network did not answer/],
  ])("explains %s", (_, error, text) => {
    const toast = failureToast("Deposit", error);
    expect(toast).toMatchObject({ title: "Deposit failed", intent: "danger", description: expect.stringMatching(text) });
    expect(toast.details).toBeUndefined();
  });

  it("does not take a missing token balance for missing ETH", () => {
    const toast = failureToast("Deposit", new Error("ERC20: transfer amount exceeds balance"));
    expect(toast.description).not.toMatch(/ETH/);
  });
});

describe("failureToast on what the contract refuses", () => {
  it("gives the reason", () => {
    expect(failureToast("Purchase", refusedWith("Overfill")).description).toBe(
      "Somebody was faster. This order has fewer shares left."
    );
    expect(failureToast("Sending to work", refusedWith("InsufficientPool")).description).toMatch(/pool holds less/);
  });

  // A closed pool refuses every deposit for good, so the person must learn that waiting will not help.
  it("says that a closed pool takes no new deposits, and what still works", () => {
    expect(failureToast("Deposit", refusedWith("DepositsClosed")).description).toBe(
      "This pool is closed, so it takes no new deposits. Refunds and claims still work."
    );
  });

  it("names the creator as the one account that may act", () => {
    expect(failureToast("Pool closing", refusedWith("NotCreator")).description).toBe(
      "Only the campaign's creator can do this."
    );
  });

  it("does not show the name of a reason that has no words", () => {
    const toast = failureToast("Purchase", refusedWith("AlreadyInitialized"));
    expect(toast.description).toBe("The contract refused it.");
    expect(toast.details).toContain("AlreadyInitialized");
  });
});

describe("failureToast on what the server says", () => {
  it.each([
    ["nothing", new ApiError("network_error", "The server could not be reached", 0)],
    ["that it is broken", new ApiError("http_502", "Bad Gateway", 502)],
    ["something that is not from our server", new ApiError("bad_response", "…", 200)],
  ])("does not guess when it says %s", (_, error) => {
    expect(failureToast("Order", error)).toMatchObject({ intent: "info", title: "Order not confirmed yet" });
  });

  it("gives its reason in plain words", () => {
    expect(failureToast("Order", new ApiError("duplicate_order", "an identical order is already stored", 409))).toEqual({
      title: "Order failed",
      description: "You have already placed this order.",
      intent: "danger",
    });
  });

  it("keeps a reason without words for the developers", () => {
    const toast = failureToast("Order", new ApiError("nonce_invalidated", "nonce below maker's minValidNonce (7)", 409));
    expect(toast.description).toBe("Our server did not accept it.");
    expect(toast.details).toContain("minValidNonce (7)");
  });
});

describe("what can be done twice without harm", () => {
  it.each([
    ["nothing", new ApiError("network_error", "The server could not be reached", 0)],
    ["that it is broken", new ApiError("http_502", "Bad Gateway", 502)],
  ])("has simply failed when the server says %s", (_, error) => {
    expect(failureToast("Like", error, true)).toEqual({
      title: "Like failed",
      description: "Our server did not answer. Try again in a minute.",
      intent: "danger",
    });
  });

  it("is told like anything else otherwise", () => {
    expect(failureToast("Sign-in", new UserRejectedRequestError(new Error("no")), true).title).toBe("Sign-in cancelled");
    expect(explainHarmless(new ApiError("unknown_comment", "", 404)).text).toBe("This comment is not there any more.");
  });

  it.each([
    ["too_many_comments", "at most 5 comments a minute and 50 a day", "At most 5 comments a minute and 50 a day."],
    ["too_many_updates", "a campaign can have at most 10 updates a day", "A campaign can have at most 10 updates a day."],
    ["too_many_requests", "slow down", "That was too many at once. Wait a minute and try again."],
  ])("says which of its limits the server means with %s", (code, message, text) => {
    expect(explainHarmless(new ApiError(code, message, 429)).text).toBe(text);
  });

  it("says that the wallet has signed as somebody else", () => {
    expect(explainHarmless(new ApiError("not_creator", "", 403)).text).toMatch(/not from the wallet that created this campaign/);
  });
});

describe("failureToast on the unknown", () => {
  it.each([
    ["an error", new Error("Request Arguments:\n  chain: undefined (id: 84532)\n  data: 0xde5f72fd")],
    ["a library's report", calling(new InternalRpcError(new Error("0xdeadbeef")))],
    ["a string", "0xdeadbeef"],
    ["nothing", undefined],
  ])("never shows %s as it is", (_, error) => {
    const { title, description, details } = failureToast("Faucet request", error);
    expect(`${title} ${description}`).not.toMatch(/0x|Arguments|undefined|viem/);
    expect(details).toBeTruthy();
  });
});
