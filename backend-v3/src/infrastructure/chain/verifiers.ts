/**
 * Signature verification over viem. Orders are pure crypto with no network calls; personal
 * signatures ask the chain only when the signer may be a contract wallet.
 * The EIP-712 domain matches CampaignV4.initialize exactly:
 * name "CampaignV4", version "1", chainId, verifyingContract = the clone.
 */

import {
  getAddress,
  hashTypedData,
  isErc6492Signature,
  recoverMessageAddress,
  recoverTypedDataAddress,
  type PublicClient,
} from "viem";
import type { OrderSignatureVerifier, PersonalSignVerifier } from "../../application/ports.js";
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

export class ViemOrderSignatureVerifier implements OrderSignatureVerifier {
  constructor(private readonly chainId: number) {}

  hashOrder(campaign: Address, order: OrderIntent): Hex {
    return hashTypedData({
      domain: orderDomain(this.chainId, campaign),
      types: ORDER_TYPES,
      primaryType: "Order",
      message: { ...order, maker: getAddress(order.maker) },
    }).toLowerCase() as Hex;
  }

  async verifyOrder(campaign: Address, order: OrderIntent, signature: Hex): Promise<boolean> {
    try {
      const recovered = await recoverTypedDataAddress({
        domain: orderDomain(this.chainId, campaign),
        types: ORDER_TYPES,
        primaryType: "Order",
        message: { ...order, maker: getAddress(order.maker) },
        signature,
      });
      return recovered.toLowerCase() === order.maker.toLowerCase();
    } catch {
      return false;
    }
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
