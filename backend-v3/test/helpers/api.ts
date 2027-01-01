/** The API over a test database, for tests about people rather than the chain: any wallet, no contract ones. */

import { createSiweMessage, generateSiweNonce } from "viem/siwe";
import { mnemonicToAccount } from "viem/accounts";
import { createApi, type ApiParts } from "../../src/app/api.js";
import type { Address } from "../../src/domain/types.js";
import { ViemOrderSignatureVerifier, ViemPersonalSignVerifier } from "../../src/infrastructure/chain/verifiers.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import { DrizzleProjectionStore } from "../../src/infrastructure/db/stores/projection-store.js";
import { DisabledFileStore } from "../../src/infrastructure/storage/r2-file-store.js";
import { addr, CHAIN_ID } from "./fake-chain.js";

export const SITE = "app.test";

const wallet = (addressIndex: number) => {
  const signer = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex });
  return { signer, address: signer.address.toLowerCase() as Address };
};
export const [creator, holder, stranger, moderator] = [wallet(0), wallet(1), wallet(2), wallet(3)];
export type Wallet = typeof creator;

export function peopleApi(db: DbHandle, parts: Partial<ApiParts> = {}) {
  return createApi({
    db,
    registry: { creatorOf: async () => null },
    orderSignature: new ViemOrderSignatureVerifier(CHAIN_ID, { call: async () => ({ data: undefined }) }),
    personalSign: new ViemPersonalSignVerifier({ getCode: async () => undefined, verifyMessage: async () => false }),
    files: new DisabledFileStore(),
    config: {
      chainId: CHAIN_ID,
      tokenDecimals: 6,
      maxCoverBytes: 1024,
      origins: [`https://${SITE}`],
      moderators: [moderator.address],
    },
    log: { debug() {}, info() {}, warn() {}, error() {} },
    ...parts,
  });
}

/** A message to sign in with, as the site makes it. */
export const signInMessage = (
  { signer }: Pick<Wallet, "signer">,
  fields: Partial<Parameters<typeof createSiweMessage>[0]> = {}
) =>
  createSiweMessage({
    domain: SITE,
    address: signer.address,
    statement: "Sign in to write comments.",
    uri: `https://${SITE}`,
    version: "1",
    chainId: CHAIN_ID,
    nonce: generateSiweNonce(),
    issuedAt: new Date(),
    ...fields,
  });

/** What the indexer knows of a campaign without a round. */
export const addCampaign = (db: DbHandle, address: Address, by: Address) =>
  new DrizzleProjectionStore(db).upsertCampaign({
    address,
    chainId: CHAIN_ID,
    creator: by,
    token: addr(0x70),
    createdAt: new Date(),
    createdBlock: 1n,
    poolTotal: 0n,
    totalShares: 0n,
    globalAccRay: 0n,
    rewardReserves: 0n,
    currentCohort: 0,
    lifetimeDeposited: 0n,
    lifetimeReturned: 0n,
    believers: 0,
    poolClosed: false,
  });
