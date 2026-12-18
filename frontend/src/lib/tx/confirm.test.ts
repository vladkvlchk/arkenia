import type { WaitForTransactionReceiptParameters } from "viem";
import { describe, expect, it, vi } from "vitest";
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
  it("returns the hash once the network has done it", async () => {
    await expect(confirmTransaction(network("success"), HASH)).resolves.toBe(HASH);
  });

  it("returns the new hash of a transaction that was sped up", async () => {
    await expect(confirmTransaction(network("success", "repriced"), HASH)).resolves.toBe(OTHER);
  });

  it("does not take a refusal for success", async () => {
    const error = await confirmTransaction(network("reverted"), HASH, "Approval").catch((e) => e);
    expect(error).toBeInstanceOf(TransactionStopped);
    expect(error).toMatchObject({ reason: "reverted", txHash: HASH, step: "Approval" });
  });

  it.each(["cancelled", "replaced"] as const)("does not take a %s transaction for success", async (reason) => {
    await expect(confirmTransaction(network("success", reason), HASH)).rejects.toMatchObject({
      name: "TransactionStopped",
      reason: "replaced",
      txHash: OTHER,
    });
  });

  it("does not call it a failure when nobody could say what became of it", async () => {
    const cause = new Error("timed out");
    const client = { waitForTransactionReceipt: vi.fn().mockRejectedValue(cause) };
    const error = await confirmTransaction(client as never, HASH, "Settlement").catch((e) => e);
    expect(error).toBeInstanceOf(TransactionUnconfirmed);
    expect(error).toMatchObject({ txHash: HASH, step: "Settlement", cause });
  });

  it("does not claim success without a network to ask", async () => {
    await expect(confirmTransaction(undefined, HASH)).rejects.toBeInstanceOf(TransactionUnconfirmed);
  });
});
