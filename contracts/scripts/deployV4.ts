import { ethers, network } from "hardhat";
import { writeFileSync, readFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";

/**
 * Deploys the CampaignV4 testnet stack:
 *   TestUSDC (faucet) → CampaignV4 implementation → CampaignV4Factory → allow the token.
 *
 * If deployments/<network>.json already lists a TestUSDC, that token is used again, so the
 * site keeps the same token address and people keep their test balances. Set NEW_TOKEN=1 to
 * deploy a fresh TestUSDC instead. The address book keeps every older entry and adds the new
 * ones, for the site and the server to read (no manual env editing).
 *
 * Usage:
 *   npx hardhat run scripts/deployV4.ts --network baseSepolia
 */
async function main() {
  const [deployer] = await ethers.getSigners();
  const bal = await ethers.provider.getBalance(deployer.address);
  console.log(`Network: ${network.name}`);
  console.log(`Deployer: ${deployer.address} (${ethers.formatEther(bal)} ETH)`);

  const dir = join(__dirname, "..", "deployments");
  const file = join(dir, `${network.name}.json`);
  const previous = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { contracts: {} };

  // 1. Test token with a public faucet (testnet only): reuse the one already deployed, if any.
  let usdcAddr: string | undefined = process.env.NEW_TOKEN ? undefined : previous.contracts?.TestUSDC;
  if (usdcAddr && (await ethers.provider.getCode(usdcAddr)) === "0x") {
    throw new Error(`deployments/${network.name}.json lists TestUSDC ${usdcAddr}, but it has no code here`);
  }
  if (usdcAddr) {
    console.log("TestUSDC (reused):", usdcAddr);
  } else {
    const usdc = await (await ethers.getContractFactory("TestUSDC")).deploy();
    await usdc.waitForDeployment();
    usdcAddr = await usdc.getAddress();
    console.log("TestUSDC (new):", usdcAddr);
  }

  // 2. CampaignV4 implementation (locked; never initialized directly)
  const impl = await (await ethers.getContractFactory("CampaignV4")).deploy();
  await impl.waitForDeployment();
  const implAddr = await impl.getAddress();
  console.log("CampaignV4 impl:", implAddr);

  // 3. Factory
  const factory = await (await ethers.getContractFactory("CampaignV4Factory")).deploy(implAddr);
  await factory.waitForDeployment();
  const factoryBlock = (await factory.deploymentTransaction()?.wait())?.blockNumber;
  const factoryAddr = await factory.getAddress();
  console.log("CampaignV4Factory:", factoryAddr);

  // 4. Allow the test token.
  // A fixed gas limit: right after a deploy, a load-balanced RPC (like the public Base one) can
  // estimate on a node that does not see the factory yet. The estimate is then too low, and the
  // call runs out of gas. This happened on the first V4 mainnet run.
  await (await factory.setToken(usdcAddr, true, { gasLimit: 100_000 })).wait();
  console.log("Allowed TestUSDC on the factory");

  // 5. Address book: older entries stay, the V4 ones are added
  const book = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    /** START_BLOCK for the server: the history begins with the factory. */
    startBlock: factoryBlock,
    contracts: {
      ...previous.contracts,
      CampaignV4Factory: factoryAddr,
      CampaignV4Implementation: implAddr,
      TestUSDC: usdcAddr,
    },
  };
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(book, null, 2));
  console.log(`\nAddress book → deployments/${network.name}.json`);
  console.log(JSON.stringify(book.contracts, null, 2));
  console.log(`\nFactory deploy block: ${factoryBlock} (START_BLOCK for the server)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
