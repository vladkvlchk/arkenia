/**
 * Signature verification over viem. Signatures of ordinary wallets are pure crypto with no network
 * calls. The chain is asked only when the signer may be a contract wallet.
 * The EIP-712 domain matches CampaignV4.initialize exactly:
 * name "CampaignV4", version "1", chainId, verifyingContract = the clone.
 */

import {
  BaseError,
  encodeFunctionData,
  ExecutionRevertedError,
  getAddress,
  hashTypedData,
  isErc6492Signature,
  parseAbi,
  recoverAddress,
  recoverMessageAddress,
  type PublicClient,
} from "viem";
import type { OrderSignatureVerifier, PersonalSignVerifier } from "../../application/ports.js";
import { isKeySignature } from "../../domain/order-rules.js";
import type { Address, Hex, OrderIntent } from "../../domain/types.js";

/** Must match the contract's ORDER_TYPEHASH field order exactly. */
export const ORDER_TYPES = {
  Order: [
    { name: "maker", type: "address" },
    { name: "isSell", type: "bool" },
    { name: "cohortId", type: "uint256" },
    { name: "shareAmount", type: "uint256" },
    { name: "usdcAmount", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "accRay", type: "uint256" },
  ],
} as const;

export function orderDomain(chainId: number, campaign: Address) {
  return {
    name: "CampaignV4",
    version: "1",
    chainId,
    verifyingContract: getAddress(campaign),
  } as const;
}

const erc1271Abi = parseAbi(["function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)"]);
/** The whole first word of the answer, as the contract compares it. */
const YES = `0x1626ba7e${"0".repeat(56)}`;

/** Questions about orders that may go to the chain within a minute, whoever asks. */
const QUESTIONS_PER_MINUTE = 60;

export class ViemOrderSignatureVerifier implements OrderSignatureVerifier {
  private minute = { since: 0, questions: 0 };

  constructor(
    private readonly chainId: number,
    private readonly client: Pick<PublicClient, "call">
  ) {}

  hashOrder(campaign: Address, order: OrderIntent): Hex {
    return hashTypedData({
      domain: orderDomain(this.chainId, campaign),
      types: ORDER_TYPES,
      primaryType: "Order",
      message: { ...order, maker: getAddress(order.maker) },
    }).toLowerCase() as Hex;
  }

  async verifyOrder(campaign: Address, order: OrderIntent, signature: Hex): Promise<boolean> {
    const hash = this.hashOrder(campaign, order);
    if (isKeySignature(signature)) {
      // Not every 65 bytes are a point on the curve.
      const signer = await recoverAddress({ hash, signature }).catch(() => undefined);
      if (signer?.toLowerCase() === order.maker.toLowerCase()) return true;
    }
    return this.isAcceptedByWallet(campaign, order.maker, hash, signature);
  }

  /**
   * The question that `fillOrder` asks, word for word: an order that passes here passes there. An address without code
   * answers with nothing. Viem's own check also accepts wallets that are not deployed yet, and the contract does not.
   */
  private async isAcceptedByWallet(campaign: Address, wallet: Address, hash: Hex, signature: Hex): Promise<boolean> {
    this.countQuestion();
    try {
      const { data } = await this.client.call({
        account: campaign,
        to: wallet,
        data: encodeFunctionData({ abi: erc1271Abi, functionName: "isValidSignature", args: [hash, signature] }),
      });
      return data?.slice(0, YES.length).toLowerCase() === YES;
    } catch (error) {
      if (error instanceof BaseError && error.walk((e) => e instanceof ExecutionRevertedError)) return false;
      throw error;
    }
  }

  /**
   * Anyone can name any address as the maker of an order. A flood of that must not use up the RPC quota, which the
   * indexer needs too. Ordinary wallets never get here.
   */
  private countQuestion(): void {
    const now = Date.now();
    if (now - this.minute.since >= 60_000) this.minute = { since: now, questions: 0 };
    if (++this.minute.questions > QUESTIONS_PER_MINUTE) throw new Error("too many signatures to ask wallets about");
  }
}

export class ViemPersonalSignVerifier implements PersonalSignVerifier {
  constructor(private readonly client: Pick<PublicClient, "getCode" | "verifyMessage">) {}

  async verify(account: Address, message: string, signature: Hex): Promise<boolean> {
    try {
      const signer = await recoverMessageAddress({ message, signature });
      if (signer.toLowerCase() === account.toLowerCase()) return true;
    } catch {
      // Not an ordinary 65-byte signature. A contract wallet may still accept it.
    }
    // Only an account with code can accept a signature in its own way, or one that brings along the
    // code it is going to have (ERC-6492): such a wallet exists before its first transaction. Asking
    // for the code first also matters for the result: verifyMessage answers "invalid" when the RPC
    // fails, while getCode throws, and an outage must not read as a wrong signature.
    const code = await this.client.getCode({ address: account });
    if ((!code || code === "0x") && !isErc6492Signature(signature)) return false;
    return this.client.verifyMessage({ address: account, message, signature });
  }
}
