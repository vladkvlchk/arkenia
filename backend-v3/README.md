# Arkenia backend

Indexer + API for **CampaignV4** (pool → cohorts → premarket). The `v3` in the folder name, the
pm2 names and the `/api/v3` paths is the version of this API, not of the contract. Five concerns, one service:

1. **Indexer** (separate worker process) — replays factory + campaign events into Postgres
   projections: campaign aggregates, cohorts, per-account positions, activity log, premarket
   fills. Resumable, idempotent, re-org-buffered.
2. **Order store** — the premarket is signature-based; signed EIP-712 orders are stored
   off-chain here (intents only, never funds) and served as an order book. Fills/cancels
   flow back from chain events.
3. **Campaign details** — name, description and cover live off-chain. Only the campaign's
   creator can write them, with a signature, and every change is logged. Covers go to
   Cloudflare R2.
4. **Comments** — what people say about a campaign. Anybody can write after signing in with a
   wallet, and holders are marked.
5. **Updates** — what the creator tells those who have put money in. Each one is signed, and stays
   as it was.

Fully env-driven: the same build serves Base Sepolia and Base mainnet, and nothing in the code
branches on environment.

## Run

```bash
cd backend-v3
npm install
cp .env.example .env          # fill DATABASE_URL, RPC_URL, factory, R2 (optional)
npm run migrate               # apply SQL migrations (drizzle/)
npm run dev:api               # API on :3002 (tsx watch)
npm run dev:indexer           # indexer worker
```

Production runs both networks on one machine, each from its own checkout of the repo: mainnet from
`main` in `~/arkenia`, testnet from `testnet` in `~/arkenia-testnet`. So testnet can run code that
main does not have yet, as the two Vercel projects do. Each checkout keeps its env file in
`backend-v3/` (`.env.mainnet` or `.env.testnet`, made from the examples), has a database of its own,
and starts only its own two pm2 apps:

```bash
# in ~/arkenia/backend-v3 (main)
npm ci && npm run build
DOTENV_CONFIG_PATH=.env.mainnet npm run migrate
pm2 start ecosystem.production.config.cjs --only arkenia-v3-api-mainnet,arkenia-v3-indexer-mainnet

# in ~/arkenia-testnet/backend-v3 (testnet)
npm ci && npm run build
DOTENV_CONFIG_PATH=.env.testnet npm run migrate
pm2 start ecosystem.production.config.cjs --only arkenia-v3-api-testnet,arkenia-v3-indexer-testnet

pm2 save
```

To update one network (testnet shown; for mainnet use `~/arkenia`, `.env.mainnet` and the mainnet
app names):

```bash
cd ~/arkenia-testnet/backend-v3
git pull && npm ci && npm run build
pm2 stop arkenia-v3-api-testnet arkenia-v3-indexer-testnet
DOTENV_CONFIG_PATH=.env.testnet npm run migrate
pm2 restart arkenia-v3-api-testnet arkenia-v3-indexer-testnet
```

Stop before migrating: a change that the old code saves after that would be missing from the log.
It takes seconds, and browsers try again by themselves. nginx sits in front (`deploy/nginx/`), and
`deploy/logrotate/` keeps the logs of pm2 small.

Other commands: `npm test` (unit + integration, hermetic — PGlite, no external DB),
`npm run typecheck`, `npm run generate` (new migration from schema changes),
`npm run reindex` (wipe chain projections and replay from the deploy block — stop the
indexer first; signed orders, metadata, updates and comments are preserved).

## Architecture (clean, dependency-inverted)

```
src/
  domain/          pure types + math, no imports from other layers
    projection.ts    exact replay of the contract's lazy settlement (RAY flooring,
                     settle checkpoints, reward debt, claim clamps)
    order-rules.ts   fillOrder's pure predicates applied at submission time
    details-log.ts   what each version of a campaign's details changed
    text.ts          what is kept of a text that somebody has typed
    comments.ts      who may take a comment away
  application/     use cases + ports (interfaces the outer layers implement)
    chain-sync.ts    the indexer: pull logs → project → persist, one tx per batch
    orders.ts        submit-order validation pipeline, order-book assembly
    metadata.ts      campaign details: signed text, then the cover that the signature names
    sessions.ts      signing in with a wallet
    comments.ts      comments, replies and likes, and how many of them anybody may write
    updates.ts       what the creator tells the investors: signed, and never changed
    queries.ts       read-side composition (settle-aware views)
  infrastructure/  Drizzle/Postgres stores, viem chain source + verifiers, R2, config
  presentation/    Fastify server + DTO mappers (bigint → display numbers happens here)
  app/             composition root: container.ts takes the parts from the environment, api.ts puts
                   the API together from them; entry/{api,indexer,reindex}.ts entrypoints
```

**Indexer correctness.** CampaignV4 settles believers lazily — a withdrawal stores one
fraction and shares materialise per-user on their next touch (`Settled` events). The
projector replays that math bit-exact in bigint (Solidity-identical flooring), so DB
positions mirror on-chain state. Idempotency: every event is journaled by
`(chainId, txHash, logIndex)`; an already-seen event is never re-applied, so restarts and
overlapping ranges are safe. One batch = one DB transaction = events + aggregates +
cursor. Re-orgs: only blocks ≥ `CONFIRMATIONS` behind head are indexed; deeper re-orgs →
`npm run reindex`.

**Numbers match the UI.** DTO derivations follow `frontend/src/lib/hooks/campaign-data.ts`:
`totalDeposited = poolBalance + totalWithdrawn`, `totalWithdrawn = totalShares`, status =
`open` until the first cohort, then `returning`. The indexer upgrades what the UI marked
as TODO: real `totalReturned` (lifetime Σ returns), real `believers` (accounts holding
pool balance or shares), real `createdAt` / cohort `formedAt` (block timestamps).

## REST (versioned under `/api/v3`)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v3/health` | `{ ok, chainId, lastIndexedBlock, coverStorage }` |
| GET | `/api/v3/campaigns` | `{ campaigns: Campaign[] }` — frontend `Campaign` shape, with `depositedWithin` the last `7`, `30` and `90` days |
| GET | `/api/v3/campaigns/:address?account=0x…` | `{ campaign, cohorts }`; `account` fills `yourShares`/`yourClaimable` |
| GET | `/api/v3/campaigns/:address/activity?limit=` | `{ activity: ActivityItem[] }` |
| GET | `/api/v3/campaigns/:address/holders?limit=` | who has money in the campaign (below) |
| GET | `/api/v3/accounts/:address/positions` | `{ positions, claimed }`: refundable / per-cohort shares / claimable per campaign, and all that was ever claimed |
| GET | `/api/v3/accounts/:address/orders` | open orders of the account in all campaigns |
| GET | `/api/v3/accounts/:address/activity?limit=&include=orders` | account-wide activity, with the shares it bought and sold (`buy`, `sell`) and, when asked for, the orders it listed (`order`, without a `txHash`) |
| GET | `/api/v3/campaigns/:address/orders?cohort=` | `{ book: {bids,asks,lastPrice}, orders, trades }` |
| POST | `/api/v3/campaigns/:address/orders` | submit a signed order (below) |
| GET | `/api/v3/campaigns/:address/metadata` | stored details, or a name made from the address (`updatedAt` is then 1970) |
| GET | `/api/v3/campaigns/:address/metadata/history?limit=` | what each version of the details changed (below) |
| PUT | `/api/v3/campaigns/:address/metadata` | creator-signed name, description and links (below) |
| PUT | `/api/v3/campaigns/:address/cover` | the image the creator signed (below) |
| POST, DELETE | `/api/v3/session` | sign in with a wallet, sign out (below) |
| GET | `/api/v3/campaigns/:address/comments?sort=&holders=only&account=&cursor=&limit=` | comments with their first replies (below) |
| GET | `/api/v3/comments/:id/replies?after=&holders=only&account=&limit=` | the other replies to a comment |
| POST | `/api/v3/campaigns/:address/comments` | write a comment or a reply |
| DELETE | `/api/v3/comments/:id` | take a comment away |
| PUT, DELETE | `/api/v3/comments/:id/like` | like a comment, take the like back |
| GET | `/api/v3/campaigns/:address/updates?limit=&before=` | what the creator has told the investors, newest first (below) |
| POST | `/api/v3/campaigns/:address/updates` | a creator-signed update |

Errors: `{ error: { code, message } }` — e.g. `unknown_campaign` 404, `invalid_signature`
401, `duplicate_nonce` 409, `not_creator` 403, `stale_auth` 401.

A campaign carries `creator: { address }` and `poolClosed`. `poolClosed` turns true when the creator
closes the pool: from then on it takes no deposits, and everything else keeps working. It is not a
`status`. The activity log shows the close as type `close`, with amount 0.

### Holders

`{ total, inPool, holders: [{ account, refundable, shares, claimable, claimed, part }] }`, the largest
first, at most 500 of them:

- A holder has money in the pool or shares of any round, so `total` is the same as `believers`.
- `inPool` counts those with money in the pool. The next round takes a part of it from each of them.
- `part` is what the holder has of all the money in the campaign, from 0 to 1.

### POST an order

```jsonc
{
  "order": {
    "maker": "0x…", "isSell": true,
    "cohortId": "1", "shareAmount": "1000000", "usdcAmount": "1200000",
    "nonce": "0", "deadline": "1760000000",         // uint256s as decimal strings
    "accRay": "0"                                    // cohortAccRay(cohortId) + globalAccRay()
  },
  "signature": "0x…"                                 // EIP-712, at most 4096 bytes
}
```

Domain `{ name: "CampaignV4", version: "1", chainId, verifyingContract: campaign }` —
exactly what `frontend/src/lib/hooks/premarket.ts` signs. Rejected: bad/high-s signature,
expired deadline, unknown cohort, nonce below the maker's on-chain `minValidNonce`,
duplicate order hash, duplicate open nonce. Each served order carries `fill.order` +
`fill.signature` ready for `fillOrder`.

The maker may be a contract wallet. Then the server asks it about the signature, in the words the
contract would use (ERC-1271), at most 60 times a minute for all orders together. If the chain does
not answer, the order is rejected as `chain_unavailable` (503): send it again later.

`accRay` ties an order to what its cohort had been paid when it was signed. The next payout to the
cohort ends the order: the contract refuses it, and the book leaves it out. An order that is late is
rejected as `stale_order`. One that counts a payout which the indexer has not seen yet is rejected
as `unknown_payout`: try again in a few seconds.

### Campaign details: text first, cover after

```
creator's wallet       PUT /metadata                        PUT /cover
signs text + the  ──►  text is public, the server    ──►    the image is public
cover's SHA-256        remembers which hash to expect       (any time later, no signature)
```

The creator personal-signs (EIP-191) exactly this:

```
Arkenia campaign details
chainId: <CHAIN_ID>
campaign: <lowercase address>
name: <name>
website: <https://aurora.xyz/ | none>
x: <https://x.com/aurora | none>
discord: <https://discord.gg/aurora | none>
description: <description>
cover: <sha256:hex | keep | none>
issuedAt: <ISO-8601, same string as the field>
```

1. `PUT …/metadata` with JSON `{ name, description, links, cover, issuedAt, signature }`. The words
   and the links are stored and public at once. `links` is `{ website, x, discord }`, each of them
   optional: one that is left out is `none` in the signed text, and is removed. `cover` is the hash
   of the image to come, `keep`, or `none`.
2. `PUT …/cover` with the raw image as the body (PNG, JPEG or WebP, at most `MAX_COVER_BYTES`).
   The server takes only bytes whose SHA-256 the creator has signed, so this request needs no
   signature and can be repeated until it works. The old cover stays up until the new one is in.

What the server guarantees:

- **The text never waits for the cover.** A storage outage delays a cover and nothing else.
- **It does not wait for the indexer.** A campaign that is not indexed yet is checked on-chain:
  our factory's list must contain it, and the signer must be its `creator()`.
- **A repeat is not an error.** The same signed request, or the same image, is answered as if it
  were the first.
- **Newer wins.** An update must have a later `issuedAt` than the stored version, otherwise it is
  refused as `superseded`. Two updates at the same moment cannot end with the older one.
- **A signature is valid for 24 hours**, and may be stamped at most 10 minutes ahead of the
  server's clock. `GET …/metadata` carries `serverTime`, so a client with a wrong clock can use ours.
- **Details are shown only while their signer is the campaign's creator.** They are accepted before
  the campaign's block is final; if a re-org gives the address to another campaign, they disappear.
- **Contract wallets can sign too** (ERC-1271).

| Error | Status | Meaning for the client |
|---|---|---|
| `unknown_campaign` | 404 | not on-chain yet, as far as the server can see: try again |
| `chain_unavailable`, `storage_unavailable`, `storage_unconfigured` | 503 | try again later |
| `stale_auth` | 401 | sign again |
| `not_creator` | 403 | sign with the wallet that created the campaign |
| `superseded` | 409 | a newer version is already stored |
| `too_many_changes` | 429 | 50 versions within 24 hours: try again later |
| `cover_mismatch` | 409 | this is not the image the creator signed |
| `cover_too_large`, `unsupported_cover_type` | 413, 415 | choose another image |
| `invalid_metadata` | 400 | the text breaks a rule |

Each link has one spelling, the one that a browser makes of it: `https`, a named host, no user name
in it. X takes nothing but `https://x.com/<account>`, and Discord `https://discord.gg/<invitation>`.

Older clients are still accepted. Those that predate links send no `links` and sign the text without
those three lines: the stored links then stay. Those that predate the `cover` line sign
`Arkenia campaign metadata` without it, and may send the image in the same multipart request.

### The log of changes

Believers decide on the strength of these words, so every change of a name, a description, a link or
a cover is kept for good. `campaign_metadata_log` gets one line for each, in the transaction that makes the
change: there is no change without a line, and no line without a change. Lines are only ever added.

`GET …/metadata/history` returns the versions, newest first:

```jsonc
{
  "history": [{
    "id": "2",
    "savedAt": "2026-12-03T08:41:07.120Z",
    "issuedAt": "2026-12-03T08:41:02.000Z",
    "signer": "0x…",
    "changed": ["name", "cover"],                    // empty: signed, but nothing visible changed
    "before": { "name": "Aurora", "description": "…", "links": {} },     // null for the first version
    "after": { "name": "Borealis", "description": "…", "links": {}, "coverUrl": "https://…" },
    "proof": { "message": "Arkenia campaign details\n…", "signature": "0x…" }
  }],
  "complete": true                                   // false: there are older versions than these
}
```

- `proof` is the signed text, word for word. Anyone can check it without trusting this server.
- A cover arrives after its text. Both are one version.
- The log starts with the details stored before it existed. Those have no `proof`.
- A campaign may have 50 versions within 24 hours. Every version stays and signing is free, so without
  a limit one script could fill the disk.

### Signing in

Not every word needs a signature. A wallet signs one message in the form of
[EIP-4361](https://eips.ethereum.org/EIPS/eip-4361), and its browser gets a token for 30 days:

```
POST /api/v3/session   { message, signature }   →   { token, account, expiresAt, moderator }
```

Requests that write then carry `Authorization: Bearer <token>`. A token is good for comments and
nothing else: orders, campaign details and updates have a signature of their own, each.

- The message has the EIP's required fields and a statement, and nothing more. Its domain has to be
  the host of one of the `CORS_ORIGIN` sites, and its chain ours.
- It counts once. The client makes the nonce, and the server remembers it.
- `Issued At` may be a day off in either direction, because clocks are.
- The database has only a hash of the token. `DELETE /api/v3/session` ends the session.
- Contract wallets can sign in too, also before their first transaction (ERC-6492).

### Comments

```jsonc
// GET /api/v3/campaigns/0x…/comments?sort=newest&limit=20&account=0x…
{
  "total": 128,                                      // comments and replies, whatever is asked for
  "comments": [{
    "id": "17",
    "author": "0x…", "byHolder": true, "byCreator": false,
    "body": "When is the next round?",
    "createdAt": "2026-12-24T09:41:07.120Z",
    "likes": 3, "liked": false,                      // liked: by `account`
    "replyCount": 1,
    "replies": [{ "id": "18", "replyTo": { "id": "17", "author": "0x…" }, … }]
  }],
  "next": "3.17"                                     // the `cursor` of the next page, if there is one
}
```

- `sort` is `newest`, `oldest` or `top` (the most liked). `holders=only` leaves the holders and the
  creator, who answers them.
- `byHolder` says whether the author has money in the campaign now, as in `believers`.
- A comment comes with its first 3 replies. The others are behind `/comments/:id/replies?after=<id>`.
  A thread has one level: a reply to a reply stands in the same thread, and `replyTo` says whom it
  answers, unless that comment was taken away.
- `POST` takes `{ body, replyTo? }`. A text has 1 to 500 characters after everything that cannot be
  seen is taken out of it. It is safe to send again when no answer has come: the same words in the
  same place are one comment for 10 minutes.

Who may take a comment away, and what is left of it:

| By | What others see |
|---|---|
| its author | nothing, or `removedBy: "author"` if somebody has answered it |
| the campaign's creator | `removedBy: "creator"`: believers can see that something was said |
| an account in `MODERATORS` | nothing, or `removedBy: "moderator"` if somebody has answered it |

Neither the words nor the author of such a comment are given out, and a reply to it comes without
`replyTo`. All of it stays in the database.

Limits: an account may write 5 comments a minute and 50 a day. A campaign takes 300 an hour, and after
that only from its holders and its creator, because another wallet costs nothing. One address on the
internet has 10 sign-ins a minute, and 60 requests a minute to each route that writes. Those last two
are counted in the memory of the API, which is one process.

| Error | Status | Meaning for the client |
|---|---|---|
| `signed_out` | 401 | sign in, then send it again |
| `stale_auth`, `invalid_signature` | 401 | the sign-in failed: sign a new message |
| `invalid_sign_in` | 400 | the message is not ours, or for another site or chain |
| `invalid_comment` | 400 | nothing to read, or more than 500 characters |
| `unknown_comment` | 404 | it is not there, or not any more |
| `not_allowed` | 403 | somebody else's comment |
| `too_many_comments`, `too_many_requests` | 429 | wait |

### Updates

People leave their money in a campaign because of what its creator says. So every update carries the
creator's signature, and nobody can change it or take it away, the creator included. A correction is
another update. The creator personal-signs (EIP-191) exactly this:

```
Arkenia campaign update
chainId: <CHAIN_ID>
campaign: <lowercase address>
issuedAt: <ISO-8601, same string as the field>

<the words, which may have lines of their own>
```

`POST` takes `{ body, issuedAt, signature }` and answers with the update, as `GET` shows it:

```jsonc
{
  "updates": [{
    "id": "4",
    "createdAt": "2026-12-24T09:41:07.120Z",          // when the server took it
    "body": "Round 2 is at work.",
    "proof": { "message": "Arkenia campaign update\n…", "signature": "0x…" }
  }],
  "next": "4"                                        // the `before` of the next page, if there is one
}
```

- `proof` is the signed text, word for word. `body` is the same without what cannot be seen.
- An update has 1 to 2000 characters, and a campaign at most 10 updates a day.
- A repeat is not an error: the same words of the same creator within a day are one update.
- An update is shown only while its signer is the campaign's creator.
- A signature is valid for 24 hours, as with campaign details, and contract wallets can sign too.

| Error | Status | Meaning for the client |
|---|---|---|
| `unknown_campaign` | 404 | not indexed yet |
| `not_creator` | 403 | sign with the wallet that created the campaign |
| `stale_auth`, `superseded` | 401, 409 | sign again |
| `invalid_update` | 400 | nothing to read, or more than 2000 characters |
| `too_many_updates`, `too_many_requests` | 429 | wait |
| `chain_unavailable` | 503 | try again later |

What happens on-chain is in `chain_events` (every event) and `activity` (the readable part).

For whoever runs the server, the API writes one line for each change it accepted and for each write
it refused, with the reason (`pm2 logs arkenia-v3-api-mainnet`).

## Env

See `.env.example`. Required: `CHAIN_ID`, `RPC_URL`, `FACTORY_ADDRESS`, `DATABASE_URL`.
Optional: `START_BLOCK` (auto-discovered via binary search on `eth_getCode` when unset),
`PORT` (3002), `CONFIRMATIONS`, `LOG_BLOCK_RANGE`, `POLL_INTERVAL_MS`, `CORS_ORIGIN`,
`TOKEN_DECIMALS`, `R2_*` (cover upload disabled when unset), `MAX_COVER_BYTES`, `MODERATORS`,
`LOG_LEVEL`.

## Backups

Most of a database can be rebuilt from the chain (`npm run reindex`). Campaign details, updates, signed
orders and comments exist nowhere else. `deploy/backup/` dumps both databases every night, checks the
dumps, and keeps them for 14 days in `/var/lib/arkenia-backup`. To install, from the root of the repo:

```bash
sudo install -m 755 deploy/backup/arkenia-backup /usr/local/sbin/
sudo install -m 644 deploy/backup/arkenia-backup@.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now arkenia-backup@arkenia.timer arkenia-backup@arkenia_testnet.timer
```

The script expects every table that it names, so install a newer one only after both databases have
been migrated. `systemctl --failed` lists a backup that went wrong, and `journalctl -u 'arkenia-backup@*'` says why.

These dumps are lost together with the machine. To have them copied elsewhere too, put
`BACKUP_ENDPOINT`, `BACKUP_BUCKET`, `BACKUP_ACCESS_KEY_ID` and `BACKUP_SECRET_ACCESS_KEY` into
`/etc/arkenia-backup.env` (owned by root, mode 600). Any private S3 bucket will do, such as a second
one on R2 (`BACKUP_ENDPOINT=https://<account id>.r2.cloudflarestorage.com`). Do not use the bucket
with the covers, because everything in it is public.

To restore a database, here mainnet's (on a new machine, create the role and the empty database first):

```bash
pm2 stop arkenia-v3-api-mainnet arkenia-v3-indexer-mainnet
sudo -u postgres pg_restore --clean --if-exists --single-transaction --dbname=arkenia \
  /var/lib/arkenia-backup/arkenia/arkenia-<date>.dump
DOTENV_CONFIG_PATH=.env.mainnet npm run migrate
pm2 start arkenia-v3-api-mainnet arkenia-v3-indexer-mainnet
```

The indexer then goes on from the block at which the dump was made.

## Tests

- **Unit** — the projection math against hand-computed contract scenarios (settle
  flooring, share transfers realize/resync, claim clamps, uniform-return birth offsets)
  and order rules with real viem-signed typed data.
- **Integration** — PGlite (in-process Postgres): full indexer batches through a fake
  chain source with idempotent replay assertions, and the whole HTTP surface via
  `fastify.inject`, including a real signed order round-trip and a creator-signed
  metadata update.

`npm test` needs no network and no local Postgres.
