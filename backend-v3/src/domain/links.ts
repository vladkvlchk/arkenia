/**
 * Where else a campaign can be found. Each address has one spelling, so that what the creator signs,
 * what is stored and what people open are the same characters.
 */

export const LINK_KINDS = ["website", "x", "discord"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export type Links = Partial<Record<LinkKind, string>>;

const LINK_MAX = 200;

const IS_LINK: Record<LinkKind, (link: string) => boolean> = {
  website: isWebsite,
  x: (link) => /^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}$/.test(link),
  discord: (link) => /^https:\/\/discord\.gg\/[A-Za-z0-9-]{2,64}$/.test(link),
};

export const isLink = (kind: LinkKind, link: string): boolean => IS_LINK[kind](link);

/** A page on a named host. Not one with a user name in it: `https://bank.com@evil.com/` is on evil.com. */
function isWebsite(link: string): boolean {
  if (link.length > LINK_MAX || !URL.canParse(link)) return false;
  const { protocol, href, username, password, hostname } = new URL(link);
  return protocol === "https:" && href === link && !username && !password && /\.[a-z][a-z0-9-]*$/.test(hostname);
}
