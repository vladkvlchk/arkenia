import type { ContractTransactionResponse } from "ethers";
import { ethers, network } from "hardhat";
import { existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

/**
 * Seeds the Base Sepolia deployment with a handful of realistic campaigns + activity so the
 * public testnet app has real on-chain data to render. The deployer signer acts as the creator
 * (and, for simplicity, the sole believer) of each campaign.
 *
 *   npx hardhat run scripts/seedTestnet.ts --network baseSepolia
 *
 * The names of campaigns live on the server, and it takes them only for campaigns of its own factory. So the server
 * has to know the factory before this runs. If it did not, this gives the names once more and does nothing else:
 *
 *   ONLY_NAMES=1 npx hardhat run scripts/seedTestnet.ts --network baseSepolia
 */
const API_URL = process.env.API_URL || "https://api-testnet.arkenia.xyz/api";

const u = (n: number) => ethers.parseUnits(n.toString(), 6);

/**
 * Behind a public RPC there are many machines, and some are a few blocks late. One that has not seen a new campaign
 * estimates too little gas for a call to it, and one that has not seen the last transaction gives its nonce again. So
 * the limit is fixed, and the next step waits for two seconds of blocks. A local chain makes no blocks by itself.
 */
const GAS = { gasLimit: 500_000 };
const CONFIRMATIONS = network.name === "localhost" ? 1 : 10;
const mined = async (tx: Promise<ContractTransactionResponse>) => (await tx).wait(CONFIRMATIONS);

// Distinct personas with varied lifecycle stage, so the list doesn't look uniform.
const PERSONAS = [
  { name: "Aurora Compute", blurb: "Distributed GPU cycles for open model training.", deposit: 800, withdraw: 500, ret: 90 },
  { name: "Meridian Yield", blurb: "Delta-neutral basis trades across major pairs.", deposit: 1200, withdraw: 900, ret: 210 },
  { name: "Tessellate Labs", blurb: "On-chain simulation primitives for autonomous worlds.", deposit: 400, withdraw: 150, ret: 0 },
  { name: "Vesper Seed", blurb: "Pre-launch community round — capital not yet deployed.", deposit: 300, withdraw: 0, ret: 0 },
];

interface Seed {
  address: string;
  name: string;
  blurb: string;
}

/** Signs the name and the description of a campaign as its creator, and hands them to the server. */
async function nameCampaign({ address, name, blurb }: Seed) {
  const [creator] = await ethers.getSigners();
  const { chainId } = await ethers.provider.getNetwork();
  const issuedAt = new Date().toISOString();
  // Word for word what the server expects: see backend-v3/README.md.
  const text = [
    "Arkenia campaign details",
    `chainId: ${chainId}`,
    `campaign: ${address.toLowerCase()}`,
    `name: ${name}`,
    `description: ${blurb}`,
    "cover: keep",
    `issuedAt: ${issuedAt}`,
  ].join("\n");
  const response = await fetch(`${API_URL}/v3/campaigns/${address}/metadata`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, description: blurb, cover: "keep", issuedAt, signature: await creator.signMessage(text) }),
  });
  if (!response.ok) throw new Error(`${name}: the server answered ${response.status} ${await response.text()}`);
  console.log(`✓ named ${name}`);
}

async function main() {
  const out = join(__dirname, "..", "deployments", `seed-${network.name}.json`);
  if (process.env.ONLY_NAMES) {
    const { campaigns } = JSON.parse(readFileSync(out, "utf8")) as { campaigns: Seed[] };
    for (const seed of campaigns) await nameCampaign(seed);
    return;
  }

  const file = join(__dirname, "..", "deployments", `${network.name}.json`);
  if (!existsSync(file)) throw new Error(`No deployment book at ${file} — run deployV4 first`);
  const book = JSON.parse(readFileSync(file, "utf8"));
  const factoryAddr: string = book.contracts.CampaignV4Factory;
  const tokenAddr: string = book.contracts.TestUSDC;

  const [creator] = await ethers.getSigners();
  console.log(`Network ${network.name} — creator ${creator.address}`);

  const factory = await ethers.getContractAt("CampaignV4Factory", factoryAddr);
  const token = await ethers.getContractAt("TestUSDC", tokenAddr);

  // Top up the creator's tUSDC once (faucet drips 10k).
  const need = u(PERSONAS.reduce((s, p) => s + p.deposit + p.ret, 0));
  while ((await token.balanceOf(creator.address)) < need) {
    await mined(token.faucet(GAS));
    console.log(`faucet → ${ethers.formatUnits(await token.balanceOf(creator.address), 6)} tUSDC`);
  }

  const seeded: Seed[] = [];

  for (const p of PERSONAS) {
    const rc = await mined(factory.createCampaign(tokenAddr, GAS));
    // pull the clone address from the CampaignCreated event
    const ev = rc!.logs
      .map((l) => { try { return factory.interface.parseLog(l as any); } catch { return null; } })
      .find((x) => x?.name === "CampaignCreated");
    const addr = ev!.args.campaign as string;
    const campaign = await ethers.getContractAt("CampaignV4", addr);

    await mined(token.approve(addr, u(p.deposit + p.ret), GAS));
    await mined(campaign.deposit(u(p.deposit), GAS));
    if (p.withdraw > 0) await mined(campaign.withdraw(u(p.withdraw), GAS)); // mints cohort 1
    if (p.ret > 0) await mined(campaign.returnFunds(u(p.ret), 1, GAS));

    console.log(`✓ ${p.name.padEnd(16)} ${addr}  deposit=${p.deposit} withdraw=${p.withdraw} return=${p.ret}`);
    seeded.push({ address: addr, name: p.name, blurb: p.blurb });
  }

  writeFileSync(out, JSON.stringify({ seededAt: new Date().toISOString(), campaigns: seeded }, null, 2));
  console.log(`\nSeed metadata → deployments/seed-${network.name}.json (${seeded.length} campaigns)`);
  for (const seed of seeded) await nameCampaign(seed);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
