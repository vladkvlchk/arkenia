/**
 * pm2 — PRODUCTION. Both networks run on one box, each from its own checkout of the repo, so
 * testnet can run code that main does not have yet (as the two Vercel projects do):
 *
 *   mainnet  ~/arkenia          branch main     .env.mainnet  CHAIN_ID=8453,  PORT=3003, DB arkenia
 *   testnet  ~/arkenia-testnet  branch testnet  .env.testnet  CHAIN_ID=84532, PORT=3005, DB arkenia_testnet
 *
 * Each checkout starts only its own two apps, after `npm run build` in its backend-v3/:
 *
 *   pm2 start ecosystem.production.config.cjs --only arkenia-v3-api-mainnet,arkenia-v3-indexer-mainnet
 *   pm2 start ecosystem.production.config.cjs --only arkenia-v3-api-testnet,arkenia-v3-indexer-testnet
 *   pm2 save
 *
 * Each app selects its env file via DOTENV_CONFIG_PATH, which the app's `import "dotenv/config"`
 * honours (resolved relative to cwd = this dir). Make the files from the .example templates.
 *
 * The indexer is resumable (block cursor in DB) — safe to restart. There must be NO stray `.env` in
 * this dir (dotenv would load it instead of the DOTENV_CONFIG_PATH target).
 */
const base = { cwd: __dirname, max_restarts: 10 };
const mainnet = { NODE_ENV: "production", DOTENV_CONFIG_PATH: ".env.mainnet" };
const testnet = { NODE_ENV: "production", DOTENV_CONFIG_PATH: ".env.testnet" };

module.exports = {
  apps: [
    { ...base, name: "arkenia-v3-api-mainnet", script: "dist/entry/api.js", env: mainnet, restart_delay: 2000 },
    { ...base, name: "arkenia-v3-indexer-mainnet", script: "dist/entry/indexer.js", env: mainnet, restart_delay: 5000 },
    { ...base, name: "arkenia-v3-api-testnet", script: "dist/entry/api.js", env: testnet, restart_delay: 2000 },
    { ...base, name: "arkenia-v3-indexer-testnet", script: "dist/entry/indexer.js", env: testnet, restart_delay: 5000 },
  ],
};
