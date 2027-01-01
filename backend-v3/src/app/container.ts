/**
 * Composition root — the only file that knows every concrete class.
 * Direction of knowledge: presentation/application → ports ← infrastructure.
 */

import { ChainSync } from "../application/chain-sync.js";
import { CoverUploads, GetDetailsHistory, GetMetadata, PutCover, PutMetadata } from "../application/metadata.js";
import { GetAccountOrders, GetOrderBook, SubmitOrder } from "../application/orders.js";
import { Queries } from "../application/queries.js";
import type { Logger } from "../application/ports.js";
import { loadConfig, type AppConfig } from "../infrastructure/config.js";
import { createDb } from "../infrastructure/db/client.js";
import { DrizzleMetadataStore } from "../infrastructure/db/stores/metadata-store.js";
import { DrizzleOrderStore } from "../infrastructure/db/stores/order-store.js";
import { DrizzleProjectionStore, DrizzleUnitOfWork } from "../infrastructure/db/stores/projection-store.js";
import { DrizzleCampaignQueryStore } from "../infrastructure/db/stores/query-store.js";
import { ViemCampaignRegistry } from "../infrastructure/chain/campaign-registry.js";
import { ViemOrderSignatureVerifier, ViemPersonalSignVerifier } from "../infrastructure/chain/verifiers.js";
import { createViemClient, ViemChainSource } from "../infrastructure/chain/viem-chain-source.js";
import { createLogger } from "../infrastructure/logger.js";
import { DisabledFileStore, R2FileStore } from "../infrastructure/storage/r2-file-store.js";
import { buildServer } from "../presentation/http/server.js";

export function createContainer(name: string, config: AppConfig = loadConfig()) {
  const log: Logger = createLogger(config.logLevel, name);
  const { db, pool } = createDb(config.databaseUrl);

  const queryStore = new DrizzleCampaignQueryStore(db);
  const orderStore = new DrizzleOrderStore(db);
  const metadataStore = new DrizzleMetadataStore(db);
  const projectionStore = new DrizzleProjectionStore(db);
  const uow = new DrizzleUnitOfWork(db);

  // A person waits for the API's answer, so its chain reads fail fast. The indexer, which nobody
  // waits for, builds its own client with the patient defaults.
  const apiClient = createViemClient(config.rpcUrl, { timeout: 5_000, retryCount: 1 });

  const orderVerifier = new ViemOrderSignatureVerifier(config.chainId, apiClient);
  const personalVerifier = new ViemPersonalSignVerifier(apiClient);
  const registry = new ViemCampaignRegistry(apiClient, config.factoryAddress);
  const fileStore = config.r2 ? new R2FileStore(config.r2) : new DisabledFileStore();
  const coverUploads = new CoverUploads(fileStore, config.maxCoverBytes);

  const queries = new Queries(queryStore, metadataStore, orderStore, config.chainId);
  const submitOrder = new SubmitOrder(queryStore, orderStore, orderVerifier);
  const getOrderBook = new GetOrderBook(queryStore, orderStore);
  const getAccountOrders = new GetAccountOrders(orderStore);
  const putMetadata = new PutMetadata(
    queryStore,
    registry,
    metadataStore,
    personalVerifier,
    coverUploads,
    config.chainId,
    log
  );
  const putCover = new PutCover(metadataStore, coverUploads, log);
  const getMetadata = new GetMetadata(queryStore, metadataStore);
  const getDetailsHistory = new GetDetailsHistory(queryStore, metadataStore);

  const buildApi = () =>
    buildServer({
      queries,
      submitOrder,
      getOrderBook,
      getAccountOrders,
      putMetadata,
      putCover,
      getMetadata,
      getDetailsHistory,
      coverStorage: fileStore.enabled,
      indexerStatus: async () => ({ lastIndexedBlock: await projectionStore.getCursor(config.chainId) }),
      chainId: config.chainId,
      tokenDecimals: config.tokenDecimals,
      maxCoverBytes: config.maxCoverBytes,
      corsOrigin: config.corsOrigin,
      log,
    });

  const buildIndexer = () => {
    const client = createViemClient(config.rpcUrl);
    const chainSource = new ViemChainSource(client, config.factoryAddress, config.chainId);
    return new ChainSync(
      chainSource,
      uow,
      {
        chainId: config.chainId,
        factoryAddress: config.factoryAddress,
        confirmations: config.confirmations,
        blockRange: config.logBlockRange,
        ...(config.startBlock !== undefined ? { startBlock: config.startBlock } : {}),
      },
      log
    );
  };

  return { config, log, db, pool, buildApi, buildIndexer };
}
