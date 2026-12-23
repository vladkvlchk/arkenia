import { WaitForTransactionReceiptTimeoutError, type WaitForTransactionReceiptParameters } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmTransaction, TransactionStopped, TransactionUnconfirmed } from "./confirm";

const HASH = "0xaaa";
const OTHER = "0xbbb";

/** A network that reports this receipt and, if asked to, that another transaction took the place. */
function network(status: "success" | "reverted", replaced?: "repriced" | "cancelled" | "replaced") {
  const waitForTransactionReceipt = vi.fn(async ({ onReplaced }: WaitForTransactionReceiptParameters) => {
    if (replaced) onReplaced?.({ reason: replaced } as never);
    return { status, transactionHash: replaced ? OTHER : HASH };
  });
  return { waitForTransactionReceipt } as never;
}

describe("confirmTransaction", () => {
  afterEach(() => void vi.useRealTimers());

  it("returns the hash once the network has done it", async () => {
    await expect(confirmTransaction(network("success"), HASH)).resolves.toBe(HASH);
  });

  it("returns the new hash of a transaction that was sped up", async () => {
    await expect(confirmTransaction(network("success", "repriced"), HASH)).resolves.toBe(OTHER);
  });

  it("does not take a refusal for success", async () => {
    const error = await confirmTransaction(network("reverted"), HASH).catch((e) => e);
    expect(error).toBeInstanceOf(TransactionStopped);
    expect(error).toMatchObject({ reason: "reverted", txHash: HASH });
  });

  it.each(["cancelled", "replaced"] as const)("does not take a %s transaction for success", async (reason) => {
    await expect(confirmTransaction(network("success", reason), HASH)).rejects.toMatchObject({
      name: "TransactionStopped",
      reason: "replaced",
      txHash: OTHER,
    });
  });

  it("does not call it a failure when nobody could say what became of it", async () => {
    vi.useFakeTimers();
    const cause = new Error("timed out");
    const client = { waitForTransactionReceipt: vi.fn().mockRejectedValue(cause) };
    const answer = confirmTransaction(client as never, HASH).catch((e) => e);
    await vi.advanceTimersByTimeAsync(61_000);
    const error = await answer;
    expect(error).toBeInstanceOf(TransactionUnconfirmed);
    expect(error).toMatchObject({ txHash: HASH, cause });
  });

  // A phone that comes back from the wallet app has lost the request it had open.
  it("asks again when a request is lost on the way", async () => {
    vi.useFakeTimers();
    const waitForTransactionReceipt = vi
      .fn()
      .mockRejectedValueOnce(new Error("Load failed"))
      .mockResolvedValue({ status: "success", transactionHash: HASH });
    const answer = confirmTransaction({ waitForTransactionReceipt }, HASH);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(answer).resolves.toBe(HASH);
  });

  // The minute is for a silence, and not for the transaction, which may take longer than that.
  it("asks again when a request is lost after minutes of waiting, too", async () => {
    vi.useFakeTimers();
    const waitForTransactionReceipt = vi
      .fn()
      .mockImplementationOnce(() => new Promise((_, lose) => setTimeout(() => lose(new Error("Load failed")), 120_000)))
      .mockResolvedValue({ status: "success", transactionHash: HASH });
    const answer = confirmTransaction({ waitForTransactionReceipt }, HASH);
    await vi.advanceTimersByTimeAsync(123_000);
    await expect(answer).resolves.toBe(HASH);
  });

  it("does not wait once more when the network has been asked for minutes", async () => {
    const waitForTransactionReceipt = vi.fn().mockRejectedValue(new WaitForTransactionReceiptTimeoutError({ hash: HASH }));
    await expect(confirmTransaction({ waitForTransactionReceipt }, HASH)).rejects.toBeInstanceOf(TransactionUnconfirmed);
    expect(waitForTransactionReceipt).toHaveBeenCalledTimes(1);
  });

  it("does not claim success without a network to ask", async () => {
    await expect(confirmTransaction(undefined, HASH)).rejects.toBeInstanceOf(TransactionUnconfirmed);
  });
});
