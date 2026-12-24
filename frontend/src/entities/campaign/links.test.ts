import { describe, expect, it } from "vitest";
import { shortLink, toLink } from "./links";

/** Every address that comes out of here has to pass `isLink()` of backend-v3: its test has the same ones. */
describe("toLink", () => {
  it.each([
    ["aurora.xyz", "https://aurora.xyz/"],
    ["  https://aurora.xyz  ", "https://aurora.xyz/"],
    ["http://Aurora.xyz", "https://aurora.xyz/"],
    ["www.aurora-compute.co.uk/pool?ref=arkenia#returns", "https://www.aurora-compute.co.uk/pool?ref=arkenia#returns"],
    ["аurora.xyz", "https://xn--urora-3ve.xyz/"], // the first letter is Cyrillic, and now everybody sees it
  ])("reads %j as a website", (typed, link) => {
    expect(toLink("website", typed)).toBe(link);
  });

  it.each([
    "",
    "aurora",
    "@aurora",
    "javascript:alert(1)",
    "mailto:team@aurora.xyz",
    "team@aurora.xyz",
    "https://arkenia.xyz@evil.com",
    "ftp://aurora.xyz",
    "localhost:3000",
    "192.168.0.1",
    "3232235521",
    "two words.xyz",
    `aurora.xyz/${"a".repeat(200)}`,
  ])("does not take %j for a website", (typed) => {
    expect(toLink("website", typed)).toBeUndefined();
  });

  it.each([
    "aurora_compute",
    "@aurora_compute",
    "x.com/aurora_compute",
    "https://x.com/aurora_compute/",
    "https://twitter.com/aurora_compute?s=21",
    "https://mobile.twitter.com/@aurora_compute",
    " https://www.x.com/aurora_compute ",
  ])("reads %j as an account on X", (typed) => {
    expect(toLink("x", typed)).toBe("https://x.com/aurora_compute");
  });

  it.each(["", "x.com", "https://x.com/", "https://x.com/aurora/status/1", "aurora compute", "a_name_too_long_", "evil.com/aurora", "https://x.com.evil.com/aurora"])(
    "does not take %j for an account on X",
    (typed) => {
      expect(toLink("x", typed)).toBeUndefined();
    }
  );

  it.each([
    "discord.gg/aurora-compute",
    "https://discord.gg/aurora-compute",
    "https://discord.com/invite/aurora-compute?event=1",
    "http://www.discordapp.com/invite/aurora-compute/",
  ])("reads %j as an invitation to Discord", (typed) => {
    expect(toLink("discord", typed)).toBe("https://discord.gg/aurora-compute");
  });

  // A bare word may be the name of a server, which leads nowhere.
  it.each(["", "aurora", "discord.gg", "https://discord.com/channels/1/2", "https://discord.gg.evil.com/aurora"])(
    "does not take %j for an invitation to Discord",
    (typed) => {
      expect(toLink("discord", typed)).toBeUndefined();
    }
  );

});

describe("shortLink", () => {
  // A form shows it in place of the address, and publishes whatever it reads there.
  it.each([
    ["website", "https://aurora.xyz/", "aurora.xyz"],
    ["website", "https://aurora.xyz/pool/", "aurora.xyz/pool/"],
    ["website", "https://aurora.xyz/?ref=https://x.com/", "aurora.xyz/?ref=https://x.com/"],
    ["x", "https://x.com/aurora", "x.com/aurora"],
    ["discord", "https://discord.gg/aurora", "discord.gg/aurora"],
  ] as const)("writes the %s %s as %s, and it still means the same", (kind, link, short) => {
    expect(shortLink(link)).toBe(short);
    expect(toLink(kind, short)).toBe(link);
    expect(toLink(kind, link)).toBe(link);
  });
});
