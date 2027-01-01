/**
 * Moves pending details on, one step at a time, for as long as a tab is open: waits for the
 * creation transaction, saves the text, uploads the cover. It never opens the wallet.
 *
 * Two tabs may do the same step at once. That is fine: the server answers a repeat of either
 * request the same way as the first one.
 */

import type { api } from "../api/client";
import {
  afterCover,
  afterCoverError,
  afterMining,
  afterMiningError,
  afterSaving,
  afterSavingError,
  type Next,
} from "./machine";
import type { DetailsStore } from "./store";
import type { Address, Hex, PendingDetails } from "./types";

export type DetailsEvent =
  | { type: "created" | "saved" | "done"; record: PendingDetails }
  | { type: "forgotten"; because: "superseded" | "not-created"; record: PendingDetails };

interface Deps {
  store: DetailsStore;
  server: Pick<typeof api, "saveDetails" | "uploadCover">;
  findCampaign: (txHash: Hex, creator: Address) => Promise<Address>;
}

/** Looks again at least this often, in case a timer was lost while the computer slept. */
const MAX_SLEEP_MS = 60_000;

/** Starts the sync and returns what stops it. */
export function startSync({ store, server, findCampaign }: Deps, onEvent: (event: DetailsEvent) => void) {
  const running = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queued = false;
  let stopped = false;

  /** Looks at every record and starts what is due. */
  function look() {
    queued = false;
    if (stopped) return;
    clearTimeout(timer);
    store.removeExpired();

    let sleep = MAX_SLEEP_MS;
    for (const record of store.all()) {
      if (!isAutomatic(record) || running.has(record.id) || store.isHeld(record.id)) continue;
      const due = record.retryAt - Date.now();
      if (due <= 0) void run(record);
      else sleep = Math.min(sleep, due);
    }
    timer = setTimeout(look, sleep);
  }

  // Changes come in bursts, and some are made by `look` itself.
  function lookSoon() {
    if (queued) return;
    queued = true;
    queueMicrotask(look);
  }

  async function run(record: PendingDetails) {
    running.add(record.id);
    const next = await step(record);
    running.delete(record.id);
    // While the request was on its way, the record may have been edited, replaced or removed.
    const unchanged = store.get(record.id)?.rev === record.rev;
    if (!stopped && unchanged) apply(record, next);
    lookSoon();
  }

  async function step(record: PendingDetails): Promise<Next> {
    switch (record.stage) {
      case "mining":
        return findCampaign(record.txHash!, record.creator).then(
          (campaign) => afterMining(record, campaign),
          (e) => afterMiningError(record, e)
        );
      case "saving":
        return server
          .saveDetails(record.campaign!, {
            name: record.name,
            description: record.description,
            links: record.links,
            cover: coverLine(record),
            issuedAt: record.issuedAt!,
            signature: record.signature!,
          })
          .then(
            () => afterSaving(record, Date.now()),
            (e) => afterSavingError(record, e)
          );
      case "cover": {
        const { bytes, type } = record.cover as Extract<PendingDetails["cover"], { kind: "set" }>;
        return server.uploadCover(record.campaign!, bytes, type).then(
          () => afterCover(Date.now()),
          (e) => afterCoverError(record, e, Date.now())
        );
      }
      default:
        throw new Error(`${record.stage} is not a step of the sync`);
    }
  }

  function apply(record: PendingDetails, next: Next) {
    if (next.do === "wait") {
      store.note(record.id, {
        problem: next.problem,
        attempt: record.attempt + 1,
        retryAt: Date.now() + next.delay,
      });
      return;
    }
    if (next.do === "forget") {
      store.remove(record.id);
      onEvent({ type: "forgotten", because: next.because, record });
      return;
    }
    store.update(record.id, next.change);
    const now = store.get(record.id)!;
    if (record.stage === "mining" && now.stage === "signing") onEvent({ type: "created", record: now });
    if (record.stage === "saving" && now.stage === "cover") onEvent({ type: "saved", record: now });
    if (now.stage === "done") onEvent({ type: "done", record: now });
  }

  /** The connection is back, or somebody is looking: do not sit out the rest of a pause. */
  function hurry() {
    if (document.visibilityState === "hidden") return;
    for (const record of store.all()) {
      if (isAutomatic(record) && Number.isFinite(record.retryAt) && record.attempt > 0) {
        store.note(record.id, { retryAt: 0 });
      }
    }
    lookSoon();
  }

  const unsubscribe = store.subscribe(lookSoon);
  window.addEventListener("online", hurry);
  document.addEventListener("visibilitychange", hurry);
  void store.load().then(lookSoon);

  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
    window.removeEventListener("online", hurry);
    document.removeEventListener("visibilitychange", hurry);
  };
}

/** The line that names the cover in the signed text. */
export function coverLine({ cover }: Pick<PendingDetails, "cover">): string {
  return cover.kind === "set" ? `sha256:${cover.digest}` : cover.kind;
}

const isAutomatic = ({ stage }: PendingDetails) => stage === "mining" || stage === "saving" || stage === "cover";
