import {
  WaitForTransactionReceiptTimeoutError,
  type Address,
  type Hash,
  type PublicClient,
  type WaitForTransactionReceiptParameters,
} from "viem";
import { failedRequest, refusalOf, type Witness } from "./refused";

/** The transaction is final, and it did not do what it was sent for. */
export class TransactionStopped extends Error {
  name = "TransactionStopped";

  constructor(
    public readonly reason: "reverted" | "replaced",
    public readonly txHash: Hash,
    /** The contract's own error, by name, where somebody could tell it. */
    public readonly refusal?: string
  ) {
    super(reason === "reverted" ? "The contract refused the transaction." : "Another transaction took its place.");
  }
}

/** The transaction is out, and nobody could say what became of it. */
export class TransactionUnconfirmed extends Error {
  name = "TransactionUnconfirmed";
  /** For the person who waits. */
  advice = "Check it before you try again.";

  constructor(
    public readonly txHash: Hash,
    cause?: unknown
  ) {
    super("The network has not confirmed the transaction yet.", { cause });
  }
}

type Waiter = Pick<PublicClient, "waitForTransactionReceipt">;

/** From the first question that got no answer, it is asked again for this long. */
const PATIENCE_MS = 60_000;
const PAUSE_MS = 2_000;

/**
 * Waits for the receipt of a transaction that is out.
 *
 * viem gives up at the first request that fails. That happens on a phone that comes back from the wallet app, and
 * when one machine of the network is a few blocks behind another. It says nothing about the transaction.
 */
export async function waitForReceipt(
  client: Waiter,
  parameters: WaitForTransactionReceiptParameters
) {
  let until: number | undefined;
  for (;;) {
    try {
      return await client.waitForTransactionReceipt(parameters);
    } catch (error) {
      // Here the network did answer, for minutes: the transaction is not in a block.
      if (error instanceof WaitForTransactionReceiptTimeoutError) throw error;
      until ??= Date.now() + PATIENCE_MS;
      if (Date.now() >= until) throw error;
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  }
}

/**
 * Waits until the network has done it, and returns the hash under which it did.
 *
 * A receipt alone is no success: the contract may have refused, or the person may have cancelled the
 * transaction in their wallet, which puts another one in its place. One that was only sped up is
 * the same transaction under another hash.
 *
 * `account`: who has asked for it. What a contract wallet asks for can fail inside a transaction that succeeds.
 */
export async function confirmTransaction(
  client: (Waiter & Witness) | undefined,
  hash: Hash,
  account: Address | undefined
): Promise<Hash> {
  if (!client) throw new TransactionUnconfirmed(hash);
  let replaced = false;
  let receipt;
  try {
    receipt = await waitForReceipt(client, {
      hash,
      onReplaced: ({ reason }) => (replaced = reason !== "repriced"),
    });
  } catch (cause) {
    throw new TransactionUnconfirmed(hash, cause);
  }
  if (replaced) throw new TransactionStopped("replaced", receipt.transactionHash);
  if (receipt.status === "reverted") {
    throw new TransactionStopped("reverted", receipt.transactionHash, await refusalOf(client, receipt));
  }
  const failed = account && failedRequest(receipt, account);
  if (failed) throw new TransactionStopped("reverted", receipt.transactionHash, failed.refusal);
  return receipt.transactionHash;
}
