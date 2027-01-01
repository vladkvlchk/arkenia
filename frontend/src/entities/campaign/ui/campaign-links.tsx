import { Button } from "@/shared/ui";
import { ArrowUpRight } from "@/shared/ui/icons";
import { LINK_KINDS, LINK_LABEL, toLink, type Links } from "../links";

/** Where else a campaign can be found. The creator says so, and nobody has checked it. */
export function CampaignLinks({ links }: { links: Links }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {LINK_KINDS.map((kind) => {
        const link = links[kind];
        // An address may be code that runs when it is opened. The server lets none through, and neither does this.
        if (!link || toLink(kind, link) !== link) return null;
        return (
          <li key={kind}>
            <Button asChild variant="plain" className="h-9">
              <a href={link} title={link} target="_blank" rel="noopener noreferrer nofollow">
                {LINK_LABEL[kind]}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
