import { campaignV4Abi } from "./abi/campaignV4";
import { campaignV4FactoryAbi } from "./abi/campaignV4Factory";
import { testUsdcAbi } from "./abi/testUsdc";
import { FACTORY_ADDRESS, TOKEN_ADDRESS } from "./config";

/** Factory contract config (address + abi) for wagmi. */
export const factoryContract = {
  address: FACTORY_ADDRESS,
  abi: campaignV4FactoryAbi,
} as const;

/** Fundraising token (USDC on mainnet, TestUSDC on testnet). */
export const tokenContract = {
  address: TOKEN_ADDRESS,
  abi: testUsdcAbi,
} as const;

/** Build a CampaignV4 contract config for a given campaign clone address. */
export const campaignContract = (address: `0x${string}`) =>
  ({ address, abi: campaignV4Abi }) as const;
