/**
 * `npm run reindex` — wipe every chain-derived projection and restart history
 * from the factory deploy block. PRESERVES user-submitted state (signed orders, metadata
 * and its log, comments); order fill/cancel projections are reset and re-derived by replay.
 * Use after a deep re-org or a projection bug fix. Stop the indexer first.
 */

import { createContainer } from "../app/container.js";
import { clearProjections } from "../infrastructure/db/clear-projections.js";

const { log, db, pool } = createContainer("arkenia-v3-reindex");

clearProjections(db)
  .then(() => {
    log.info("projections cleared — start the indexer to replay from the deploy block");
    return pool.end();
  })
  .catch((err) => {
    log.error({ err }, "reindex failed");
    process.exit(1);
  });
