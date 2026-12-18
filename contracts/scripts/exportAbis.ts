import { artifacts } from "hardhat";
import { writeFileSync } from "fs";
import { join } from "path";

/**
 * Writes the ABIs that the site and the server import, from the compiled contracts.
 * Run it after any change to a contract's interface:
 *
 *   npm run --workspace contracts abis
 */
const ROOT = join(__dirname, "..", "..");
const SITE = "frontend/src/lib/abi";
const SERVER = "backend-v3/src/infrastructure/abi";

const TARGETS = [
  { contract: "CampaignV4", constName: "campaignV4Abi", file: "campaignV4.ts", dirs: [SITE, SERVER] },
  { contract: "CampaignV4Factory", constName: "campaignV4FactoryAbi", file: "campaignV4Factory.ts", dirs: [SITE, SERVER] },
  { contract: "TestUSDC", constName: "testUsdcAbi", file: "testUsdc.ts", dirs: [SITE] },
];

async function main() {
  for (const t of TARGETS) {
    const { abi } = await artifacts.readArtifact(t.contract);
    const body =
      "// AUTO-GENERATED from contracts artifacts — do not edit by hand.\n" +
      `export const ${t.constName} = ${JSON.stringify(abi)} as const;\n`;
    for (const dir of t.dirs) {
      writeFileSync(join(ROOT, dir, t.file), body);
      console.log(`${t.contract} → ${dir}/${t.file}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
