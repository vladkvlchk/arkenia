import type { Hash, PublicClient } from "viem";

/** The transaction is final, and it did not do what it was sent for. */
export class TransactionStopped extends Error {
  name = "TransactionStopped";

  constructor(
    public readonly reason: "reverted" | "replaced",
    public readonly txHash: Hash,
    /** What it was for, when it was only a step of something larger. */
    public readonly step?: string
  ) {
    super(reason === "reverted" ? "The contract refused the transaction." : "Another transaction took its place.");
  }
}

/** The transaction is out, and nobody could say what became of it. */
export class TransactionUnconfirmed extends Error {
  name = "TransactionUnconfirmed";

  constructor(
    public readonly txHash: Hash,
    public readonly step?: string,
    cause?: unknown
  ) {
    super("The network has not confirmed the transaction yet.", { cause });
  }
}

/**
 * Waits until the network has done it, and returns the hash under which it did.
 *
 * A receipt alone is no success: the contract may have refused, or the person may have cancelled the
 * transaction in their wallet, which puts another one in its place. One that was only sped up is
 * the same transaction under another hash.
 */
export async function confirmTransaction(
  client: Pick<PublicClient, "waitForTransactionReceipt"> | undefined,
  hash: Hash,
  step?: string
): Promise<Hash> {
  let replaced = false;
  let receipt;
  try {
    receipt = await client!.waitForTransactionReceipt({
      hash,
      onReplaced: ({ reason }) => (replaced = reason !== "repriced"),
    });
  } catch (cause) {
    throw new TransactionUnconfirmed(hash, step, cause);
  }
  if (replaced) throw new TransactionStopped("replaced", receipt.transactionHash, step);
  if (receipt.status === "reverted") throw new TransactionStopped("reverted", receipt.transactionHash, step);
  return receipt.transactionHash;
}
