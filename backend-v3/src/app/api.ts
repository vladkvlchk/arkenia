/**
 * The API put together: every use case with its stores. Production gives it the database and the chain of its
 * environment (container.ts), and the tests give it their own, so both run on the same wiring.
 */

import { Comments } from "../application/comments.js";
import { CoverUploads, GetDetailsHistory, GetMetadata, PutCover, PutMetadata } from "../application/metadata.js";
import { GetAccountOrders, GetOrderBook, SubmitOrder } from "../application/orders.js";
import type { CampaignRegistry, FileStore, Logger, PersonalSignVerifier } from "../application/ports.js";
import { Queries } from "../application/queries.js";
import { Sessions } from "../application/sessions.js";
import { Updates } from "../application/updates.js";
import { SiweReader } from "../infrastructure/chain/sign-in-reader.js";
import { ViemOrderSignatureVerifier } from "../infrastructure/chain/verifiers.js";
import type { AppConfig } from "../infrastructure/config.js";
import type { DbHandle } from "../infrastructure/db/client.js";
import { DrizzleCommentStore } from "../infrastructure/db/stores/comment-store.js";
import { DrizzleMetadataStore } from "../infrastructure/db/stores/metadata-store.js";
import { DrizzleOrderStore } from "../infrastructure/db/stores/order-store.js";
import { DrizzleProjectionStore } from "../infrastructure/db/stores/projection-store.js";
import { DrizzleCampaignQueryStore } from "../infrastructure/db/stores/query-store.js";
import { DrizzleSessionStore } from "../infrastructure/db/stores/session-store.js";
import { DrizzleUpdateStore } from "../infrastructure/db/stores/update-store.js";
import { buildServer } from "../presentation/http/server.js";

export interface ApiParts {
  db: DbHandle;
  registry: CampaignRegistry;
  personalSign: PersonalSignVerifier;
  files: FileStore;
  config: Pick<AppConfig, "chainId" | "tokenDecimals" | "maxCoverBytes" | "corsOrigin" | "moderators">;
  log: Logger;
}

export function createApi({ db, registry, personalSign, files, config, log }: ApiParts) {
  const { chainId } = config;
  const campaigns = new DrizzleCampaignQueryStore(db);
  const orders = new DrizzleOrderStore(db);
  const metadata = new DrizzleMetadataStore(db);
  const projections = new DrizzleProjectionStore(db);
  const uploads = new CoverUploads(files, config.maxCoverBytes);
  const origins = config.corsOrigin === "*" ? null : config.corsOrigin.split(",").map((origin) => origin.trim());
  // A message to sign in with counts only if it was signed for a site that may use this API.
  const sites = origins && origins.map((origin) => new URL(origin).host);

  return buildServer({
    queries: new Queries(campaigns, metadata, orders, chainId),
    submitOrder: new SubmitOrder(campaigns, orders, new ViemOrderSignatureVerifier(chainId)),
    getOrderBook: new GetOrderBook(campaigns, orders),
    getAccountOrders: new GetAccountOrders(orders),
    putMetadata: new PutMetadata(campaigns, registry, metadata, personalSign, uploads, chainId, log),
    putCover: new PutCover(metadata, uploads, log),
    getMetadata: new GetMetadata(campaigns, metadata),
    getDetailsHistory: new GetDetailsHistory(campaigns, metadata),
    sessions: new Sessions(new DrizzleSessionStore(db), new SiweReader(), personalSign, chainId, sites, log),
    comments: new Comments(campaigns, new DrizzleCommentStore(db), config.moderators, log),
    updates: new Updates(campaigns, new DrizzleUpdateStore(db), personalSign, chainId, log),
    coverStorage: files.enabled,
    indexerStatus: async () => ({ lastIndexedBlock: await projections.getCursor(chainId) }),
    chainId,
    tokenDecimals: config.tokenDecimals,
    maxCoverBytes: config.maxCoverBytes,
    origins,
    log,
  });
}
