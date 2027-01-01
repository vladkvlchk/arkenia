import { ethers, network } from "hardhat";
import { writeFileSync, readFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";

/**
 * Deploys the CampaignV4 MAINNET stack on Base:
 *   CampaignV4 implementation → CampaignV4Factory → allow canonical USDC.
 * NO test token, NO faucet, NO seed — this handles REAL funds. Adds the V4 entries to
 * deployments/base.json and keeps the older ones.
 *
 * Usage (contracts/.env needs a FUNDED mainnet DEPLOYER_KEY + BASE_RPC_URL + BASESCAN_API_KEY):
 *   npx hardhat run scripts/deployV4.mainnet.ts --network base
 *   npx hardhat verify --network base <impl>
 *   npx hardhat verify --network base <factory> <impl>
 */

// Canonical Circle USDC on Base mainnet (6 decimals).
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

async function main() {
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  if (chainId !== 8453) {
    throw new Error(
      `Refusing to run: expected Base mainnet (8453), got chainId ${chainId} (network "${network.name}"). Pass --network base.`
    );
  }

  const [deployer] = await ethers.getSigners();
  const bal = await ethers.provider.getBalance(deployer.address);
  console.log("━━━ CampaignV4: Base MAINNET deploy (REAL FUNDS) ━━━");
  console.log(`Deployer: ${deployer.address} (${ethers.formatEther(bal)} ETH)`);
  if (bal === 0n) throw new Error("Deployer has 0 ETH on Base — fund it before deploying.");

  // Sanity: the token to allow must be a real contract on this chain.
  if ((await ethers.provider.getCode(USDC_BASE)) === "0x") {
    throw new Error(`No contract at USDC ${USDC_BASE} on chainId ${chainId} — wrong network?`);
  }
  console.log(`USDC (to allow): ${USDC_BASE}`);

  // 1. Implementation (locked; never initialized directly).
  const impl = await (await ethers.getContractFactory("CampaignV4")).deploy();
  await impl.waitForDeployment();
  const implAddr = await impl.getAddress();
  console.log("CampaignV4 impl:", implAddr);

  // 2. Factory.
  const factory = await (await ethers.getContractFactory("CampaignV4Factory")).deploy(implAddr);
  await factory.waitForDeployment();
  const factoryBlock = (await factory.deploymentTransaction()?.wait())?.blockNumber;
  const factoryAddr = await factory.getAddress();
  console.log("CampaignV4Factory:", factoryAddr);

  // 3. Allow canonical USDC.
  // A fixed gas limit: right after a deploy, a load-balanced RPC (like the public Base one) can
  // estimate on a node that does not see the factory yet. The estimate is then too low, and the
  // call runs out of gas. This happened on the first V4 mainnet run.
  await (await factory.setToken(USDC_BASE, true, { gasLimit: 100_000 })).wait();
  console.log("Allowed USDC on the factory");

  // 4. Address book: older entries stay, the V4 ones are added.
  const dir = join(__dirname, "..", "deployments");
  const file = join(dir, "base.json");
  const previous = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { contracts: {} };
  const book = {
    network: network.name,
    chainId,
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    /** START_BLOCK for the server: the history begins with the factory. */
    startBlock: factoryBlock,
    contracts: {
      ...previous.contracts,
      CampaignV4Factory: factoryAddr,
      CampaignV4Implementation: implAddr,
      USDC: USDC_BASE,
    },
  };
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(book, null, 2));
  console.log("\nAddress book → deployments/base.json");
  console.log(JSON.stringify(book.contracts, null, 2));
  console.log(`\nFactory deploy block: ${factoryBlock} (START_BLOCK for the server)`);

  console.log("\nNext — verify on Basescan:");
  console.log(`  npx hardhat verify --network base ${implAddr}`);
  console.log(`  npx hardhat verify --network base ${factoryAddr} ${implAddr}`);
  console.log("\nThen sync these addresses into the frontend (Vercel) + backend (.env.mainnet).");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
