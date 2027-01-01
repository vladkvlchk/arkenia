import { createPublicClient, custom, encodeErrorResult, type Hex } from "viem";
import { entryPoint07Address } from "viem/account-abstraction";
import { afterEach, describe, expect, it, vi } from "vitest";
import { campaignV4FactoryAbi } from "../abi/campaignV4Factory";
import { failedRequest, refusalOf } from "./refused";
import { nodeError, overfill, reasonLog, requestLog } from "./test-helpers";

const TX = `0x${"ab".repeat(32)}` as const;
const ME = "0x1111111111111111111111111111111111111111";
const STRANGER = "0x9999999999999999999999999999999999999999";
const CAMPAIGN = "0x2222222222222222222222222222222222222222";
const MINED = { transactionHash: TX, blockNumber: 100n };

const refused = (data?: Hex) => nodeError(3, "execution reverted", data);
/** From a machine of the network that does not have the block yet. */
const notYet = nodeError(-32000, "header not found");

/** A network that has the transaction. What it answers to the call, one time after the other, is up to the test. */
function network(...answers: (Error | Hex | Promise<Hex>)[]) {
  const calls: unknown[] = [];
  const request = async ({ method, params }: { method: string; params?: unknown }) => {
    if (method === "eth_getTransactionByHash") return { hash: TX, from: ME, to: CAMPAIGN, input: "0xb6b55f25", value: "0x0" };
    if (method !== "eth_call") throw new Error(`nobody should ask for ${method}`);
    calls.push(params);
    const next = answers.length > 1 ? answers.shift()! : answers[0];
    if (next instanceof Error) throw next;
    return next;
  };
  return { calls, client: createPublicClient({ transport: custom({ request }) }) };
}

describe("refusalOf", () => {
  afterEach(() => void vi.useRealTimers());

  it("finds the reason by asking for the same once more, after the block that refused it", async () => {
    const { client, calls } = network(refused(overfill));
    await expect(refusalOf(client, MINED)).resolves.toBe("Overfill");
    expect(calls).toEqual([[expect.objectContaining({ from: ME, to: CAMPAIGN, data: "0xb6b55f25" }), "0x64"]]);
  });

  it("knows the reasons of the factory, too", async () => {
    const data = encodeErrorResult({ abi: campaignV4FactoryAbi, errorName: "TokenNotAllowed" });
    await expect(refusalOf(network(refused(data)).client, MINED)).resolves.toBe("TokenNotAllowed");
  });

  it.each([
    ["it would go through now", "0x" as Hex],
    ["the contract gives no reason", refused()],
    ["the reason is not one of ours", refused("0xdeadbeef")],
  ])("has nothing to say when %s", async (_, said) => {
    const { client, calls } = network(said);
    await expect(refusalOf(client, MINED)).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("asks again when a machine of the network does not have that block yet", async () => {
    vi.useFakeTimers();
    const reason = refusalOf(network(notYet, refused(overfill)).client, MINED);
    await vi.advanceTimersByTimeAsync(1_500);
    await expect(reason).resolves.toBe("Overfill");
  });

  // All that time the window says "Transaction pending", which is not true any more.
  it("does not wait long for a network that is silent", async () => {
    vi.useFakeTimers();
    const reason = refusalOf(network(new Promise<Hex>(() => {})).client, MINED);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(reason).resolves.toBeUndefined();
  });

  it("stops asking once nobody waits for the answer", async () => {
    vi.useFakeTimers();
    const { client, calls } = network(notYet);
    const reason = refusalOf(client, MINED);
    await vi.advanceTimersByTimeAsync(5_000);
    await reason;
    const asked = calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(asked);
  });
});

describe("failedRequest", () => {
  it("finds the request that failed inside a transaction that did not, with the reason", () => {
    const logs = [requestLog(STRANGER, true), reasonLog(ME, overfill), requestLog(ME, false)];
    expect(failedRequest({ logs }, ME)).toEqual({ refusal: "Overfill" });
  });

  it("finds it without a reason, too", () => {
    expect(failedRequest({ logs: [requestLog(ME, false, entryPoint07Address)] }, ME)).toEqual({});
    expect(failedRequest({ logs: [reasonLog(ME, "0xdeadbeef"), requestLog(ME, false)] }, ME)).toEqual({});
  });

  it.each([
    ["the request was done", [requestLog(ME, true)]],
    ["an ordinary wallet has sent it", []],
    ["that of somebody else failed", [reasonLog(STRANGER, overfill), requestLog(STRANGER, false), requestLog(ME, true)]],
    ["another contract only says so", [requestLog(ME, false, STRANGER), requestLog(ME, true)]],
  ])("finds nothing when %s", (_, logs) => {
    expect(failedRequest({ logs }, ME)).toBeUndefined();
  });
});
