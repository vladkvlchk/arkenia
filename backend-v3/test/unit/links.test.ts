import { describe, expect, it } from "vitest";
import { isLink } from "../../src/domain/links.js";

describe("isLink", () => {
  it.each([
    ["website", "https://aurora.xyz/"],
    ["website", "https://www.aurora-compute.co.uk/pool?ref=arkenia#returns"],
    ["website", "https://xn--80ak6aa92e.com/"],
    ["x", "https://x.com/aurora_compute"],
    ["discord", "https://discord.gg/aurora-compute"],
  ] as const)("takes a %s: %s", (kind, link) => {
    expect(isLink(kind, link)).toBe(true);
  });

  it.each([
    ["not encrypted", "http://aurora.xyz/"],
    ["code", "javascript:alert(1)"],
    ["no address", "aurora.xyz"],
    ["no name of a site", "https://localhost/"],
    ["a machine, not a site", "https://192.168.0.1/"],
    ["the same machine in one number", "https://3232235521/"],
    ["a machine in the new notation", "https://[::1]/"],
    ["another site behind a familiar name", "https://arkenia.xyz@evil.com/"],
    ["a user name and a password", "https://a:b@evil.com/"],
    ["empty", ""],
    ["too long", `https://aurora.xyz/${"a".repeat(200)}`],
  ])("refuses a website that is %s: %s", (_, link) => {
    expect(isLink("website", link)).toBe(false);
  });

  // The page opens what the browser makes of an address, so only that spelling may be signed.
  it.each([
    "https://Aurora.xyz/",
    "https://aurora.xyz",
    " https://aurora.xyz/",
    "https://aurora.xyz/a b",
    "https://aurora.xyz/\nx: https://x.com/evil",
    "https:\\\\aurora.xyz\\",
    "https://аurora.xyz/", // the first letter is Cyrillic
  ])("refuses a second spelling of an address: %j", (link) => {
    expect(isLink("website", link)).toBe(false);
  });

  it.each([
    "https://twitter.com/aurora",
    "https://x.com/",
    "https://x.com/aurora/status/1",
    "https://x.com/aurora?s=21",
    "https://x.com/a_name_too_long_",
    "https://x.com.evil.com/aurora",
    "http://x.com/aurora",
    "https://x.com/aurora\n",
  ])("refuses as an account on X: %j", (link) => {
    expect(isLink("x", link)).toBe(false);
  });

  it.each([
    "https://discord.com/invite/aurora",
    "https://discord.gg/",
    "https://discord.gg/aurora/x",
    "https://discord.gg.evil.com/aurora",
    "https://discord.gg/aurora\n",
  ])("refuses as an invitation to Discord: %j", (link) => {
    expect(isLink("discord", link)).toBe(false);
  });
});
