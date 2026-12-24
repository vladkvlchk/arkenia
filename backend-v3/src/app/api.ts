/**
 * The API put together: every use case with its stores. Production gives it the database and the chain of its
 * environment (container.ts), and the tests give it their own, so both run on the same wiring.
 */

import { CoverUploads, GetDetailsHistory, GetMetadata, PutCover, PutMetadata } from "../application/metadata.js";
import { GetAccountOrders, GetOrderBook, SubmitOrder } from "../application/orders.js";
import type { CampaignRegistry, FileStore, Logger, PersonalSignVerifier } from "../application/ports.js";
import { Queries } from "../application/queries.js";
import { ViemOrderSignatureVerifier } from "../infrastructure/chain/verifiers.js";
import type { AppConfig } from "../infrastructure/config.js";
import type { DbHandle } from "../infrastructure/db/client.js";
import { DrizzleMetadataStore } from "../infrastructure/db/stores/metadata-store.js";
import { DrizzleOrderStore } from "../infrastructure/db/stores/order-store.js";
import { DrizzleProjectionStore } from "../infrastructure/db/stores/projection-store.js";
import { DrizzleCampaignQueryStore } from "../infrastructure/db/stores/query-store.js";
import { buildServer } from "../presentation/http/server.js";

export interface ApiParts {
  db: DbHandle;
  registry: CampaignRegistry;
  personalSign: PersonalSignVerifier;
  files: FileStore;
  config: Pick<AppConfig, "chainId" | "tokenDecimals" | "maxCoverBytes" | "corsOrigin">;
  log: Logger;
}

export function createApi({ db, registry, personalSign, files, config, log }: ApiParts) {
  const { chainId } = config;
  const campaigns = new DrizzleCampaignQueryStore(db);
  const orders = new DrizzleOrderStore(db);
  const metadata = new DrizzleMetadataStore(db);
  const projections = new DrizzleProjectionStore(db);
  const uploads = new CoverUploads(files, config.maxCoverBytes);

  return buildServer({
    queries: new Queries(campaigns, metadata, orders, chainId),
    submitOrder: new SubmitOrder(campaigns, orders, new ViemOrderSignatureVerifier(chainId)),
    getOrderBook: new GetOrderBook(campaigns, orders),
    getAccountOrders: new GetAccountOrders(orders),
    putMetadata: new PutMetadata(campaigns, registry, metadata, personalSign, uploads, chainId, log),
    putCover: new PutCover(metadata, uploads, log),
    getMetadata: new GetMetadata(campaigns, metadata),
    getDetailsHistory: new GetDetailsHistory(campaigns, metadata),
    coverStorage: files.enabled,
    indexerStatus: async () => ({ lastIndexedBlock: await projections.getCursor(chainId) }),
    chainId,
    tokenDecimals: config.tokenDecimals,
    maxCoverBytes: config.maxCoverBytes,
    corsOrigin: config.corsOrigin,
    log,
  });
}
