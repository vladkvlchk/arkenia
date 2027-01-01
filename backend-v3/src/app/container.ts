/**
 * Composition root — what this environment is made of: its database, its chain and its storage.
 * Direction of knowledge: presentation/application → ports ← infrastructure.
 */

import { ChainSync } from "../application/chain-sync.js";
import type { Logger } from "../application/ports.js";
import { loadConfig, type AppConfig } from "../infrastructure/config.js";
import { createDb } from "../infrastructure/db/client.js";
import { DrizzleUnitOfWork } from "../infrastructure/db/stores/projection-store.js";
import { ViemCampaignRegistry } from "../infrastructure/chain/campaign-registry.js";
import { ViemOrderSignatureVerifier, ViemPersonalSignVerifier } from "../infrastructure/chain/verifiers.js";
import { createViemClient, ViemChainSource } from "../infrastructure/chain/viem-chain-source.js";
import { createLogger } from "../infrastructure/logger.js";
import { DisabledFileStore, R2FileStore } from "../infrastructure/storage/r2-file-store.js";
import { createApi } from "./api.js";

export function createContainer(name: string, config: AppConfig = loadConfig()) {
  const log: Logger = createLogger(config.logLevel, name);
  const { db, pool } = createDb(config.databaseUrl);

  const buildApi = () => {
    // A person waits for the API's answer, so its chain reads fail fast. The indexer, which nobody
    // waits for, builds its own client with the patient defaults.
    const client = createViemClient(config.rpcUrl, { timeout: 5_000, retryCount: 1 });
    return createApi({
      db,
      registry: new ViemCampaignRegistry(client, config.factoryAddress),
      orderSignature: new ViemOrderSignatureVerifier(config.chainId, client),
      personalSign: new ViemPersonalSignVerifier(client),
      files: config.r2 ? new R2FileStore(config.r2) : new DisabledFileStore(),
      config,
      log,
    });
  };

  const buildIndexer = () => {
    const client = createViemClient(config.rpcUrl);
    const chainSource = new ViemChainSource(client, config.factoryAddress, config.chainId);
    return new ChainSync(
      chainSource,
      new DrizzleUnitOfWork(db),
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
