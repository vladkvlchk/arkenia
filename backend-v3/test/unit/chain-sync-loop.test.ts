import { getEventListeners } from "node:events";
import { describe, expect, it } from "vitest";
import { ChainSync } from "../../src/application/chain-sync.js";
import type { ChainSource, ProjectionStore, ProjectionUnitOfWork } from "../../src/application/ports.js";
import { addr, CHAIN_ID } from "../helpers/fake-chain.js";

const silent = { debug() {}, info() {}, warn() {}, error() {} };

/** An indexer with nothing to index: every poll finds the cursor already at the head, then sleeps. */
function idleIndexer(onPoll: (poll: number) => void) {
  let polls = 0;
  const chain: ChainSource = {
    getHead: async () => {
      onPoll(++polls);
      return 100n;
    },
    getEvents: async () => [],
    findFactoryDeployBlock: async () => 1n,
  };
  const store = { getCursor: async () => 100n } as Partial<ProjectionStore> as ProjectionStore;
  const uow: ProjectionUnitOfWork = { withTransaction: (fn) => fn(store) };
  return new ChainSync(
    chain,
    uow,
    { chainId: CHAIN_ID, factoryAddress: addr(0xfa), confirmations: 0, blockRange: 10 },
    silent
  );
}

describe("ChainSync.runLoop", () => {
  /**
   * The abort signal lives as long as the process. One listener left behind per poll grew the
   * worker's memory for as long as it ran, and made Node print MaxListenersExceededWarning.
   */
  it("leaves no abort listeners behind, however many times it polls", async () => {
    const abort = new AbortController();
    let listeners = Number.NaN;

    await idleIndexer((poll) => {
      if (poll < 40) return;
      listeners = getEventListeners(abort.signal, "abort").length;
      abort.abort();
    }).runLoop(1, abort.signal);

    expect(listeners).toBe(0);
  });

  it("stops at once when aborted in the middle of a long wait", async () => {
    const abort = new AbortController();
    const started = Date.now();
    const loop = idleIndexer(() => setTimeout(() => abort.abort(), 10)).runLoop(60_000, abort.signal);

    await loop;

    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
