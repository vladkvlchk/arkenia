/** Where else a campaign can be found: the kinds of address that its creator may give. */

export const LINK_KINDS = ["website", "x", "discord"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export type Links = Partial<Record<LinkKind, string>>;

export const LINK_LABEL: Record<LinkKind, string> = { website: "Website", x: "X", discord: "Discord" };

const LINK_LENGTH = 200;

const X_ACCOUNT = /^(?:@|(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?)?([a-z0-9_]{1,15})\/?(?:[?#].*)?$/i;
const DISCORD_INVITATION =
  /^(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([a-z0-9-]{2,64})\/?(?:[?#].*)?$/i;

/**
 * The address that somebody means by what they typed: `aurora.xyz`, `@aurora`. Undefined if it is none of this kind.
 * Each address has one spelling, and backend-v3 `isLink()` takes no other.
 */
export function toLink(kind: LinkKind, typed: string): string | undefined {
  const text = typed.trim();
  if (kind === "website") return toWebsite(text);
  const name = (kind === "x" ? X_ACCOUNT : DISCORD_INVITATION).exec(text)?.[1];
  return name && (kind === "x" ? `https://x.com/${name}` : `https://discord.gg/${name}`);
}

/** An address as people write it: `aurora.xyz`. `toLink` makes the same address of it again. */
export function shortLink(link: string): string {
  return link.replace("https://", "").replace(/^([^/]+)\/$/, "$1");
}

/** A page on a named host. Not one with a user name in it: `bank.com@evil.com` is on evil.com. */
function toWebsite(text: string): string | undefined {
  try {
    const { href, username, password, hostname } = new URL(`https://${text.replace(/^https?:\/\//i, "")}`);
    const isNamed = /\.[a-z][a-z0-9-]*$/.test(hostname);
    return isNamed && !username && !password && href.length <= LINK_LENGTH ? href : undefined;
  } catch {
    return undefined;
  }
}
