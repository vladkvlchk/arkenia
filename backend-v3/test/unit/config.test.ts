import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/infrastructure/config.js";

const ENV = {
  CHAIN_ID: "84532",
  RPC_URL: "https://rpc.test",
  FACTORY_ADDRESS: `0x${"aB".repeat(20)}`,
  DATABASE_URL: "postgresql://localhost/test",
};

describe("the sites that may use the API", () => {
  const origins = (CORS_ORIGIN?: string) => loadConfig({ ...ENV, CORS_ORIGIN }).origins;

  it("are any when nothing is set", () => {
    expect(origins()).toBeNull();
    expect(origins("*")).toBeNull();
  });

  it("are those that are named, with or without a comma or a slash too many", () => {
    expect(origins("https://arkenia.xyz")).toEqual(["https://arkenia.xyz"]);
    expect(origins("https://arkenia.xyz/, http://localhost:3000,")).toEqual(["https://arkenia.xyz", "http://localhost:3000"]);
  });

  // Browsers never send such a value, so the site would be refused and nobody would know why.
  it.each(["arkenia.xyz", "localhost:3000", "https://", ","])("cannot be %s", (value) => {
    expect(() => origins(value)).toThrow(/CORS_ORIGIN/);
  });
});
