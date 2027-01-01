"use client";

import { useId, useState } from "react";
import { Field, Input } from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { LINK_KINDS, LINK_LABEL, shortLink, toLink, type LinkKind, type Links } from "@/entities/campaign";

/** What stands in the fields: addresses, or something that is not one yet. */
export type TypedLinks = Record<LinkKind, string>;

export function typeLinks({ website = "", x = "", discord = "" }: Links = {}): TypedLinks {
  return { website: shortLink(website), x: shortLink(x), discord: shortLink(discord) };
}

/** The addresses that are meant, or nothing while one of the fields holds something else. */
export function readLinks(typed: TypedLinks): Links | undefined {
  const links: Links = {};
  for (const kind of LINK_KINDS) {
    if (!typed[kind].trim()) continue;
    const link = toLink(kind, typed[kind]);
    if (!link) return undefined;
    links[kind] = link;
  }
  return links;
}

const EXAMPLE: Record<LinkKind, string> = {
  website: "aurora.xyz",
  x: "@aurora",
  discord: "discord.gg/aurora",
};

interface LinkFieldsProps {
  typed: TypedLinks;
  onChange: (typed: TypedLinks) => void;
}

/** Where else the campaign can be found. Each field may stay empty. */
export function LinkFields({ typed, onChange }: LinkFieldsProps) {
  const id = useId();
  /** Nobody is told off for an address that they are still typing. */
  const [left, setLeft] = useState<LinkKind[]>([]);

  function leave(kind: LinkKind) {
    setLeft([...left, kind]);
    // Shown the way it was understood, so that a strange letter in it does not hide.
    const link = toLink(kind, typed[kind]);
    if (link) onChange({ ...typed, [kind]: shortLink(link) });
  }

  return (
    <div className="grid items-start gap-x-4 gap-y-5 sm:grid-cols-2">
      {LINK_KINDS.map((kind) => {
        const isWrong = left.includes(kind) && typed[kind].trim() !== "" && !toLink(kind, typed[kind]);
        return (
          <Field
            key={kind}
            label={LINK_LABEL[kind]}
            htmlFor={`${id}-${kind}`}
            error={isWrong ? `It should look like “${EXAMPLE[kind]}”.` : undefined}
            className={cn(kind === "website" && "sm:col-span-2")}
          >
            <Input
              id={`${id}-${kind}`}
              value={typed[kind]}
              onChange={(e) => onChange({ ...typed, [kind]: e.target.value })}
              onBlur={() => leave(kind)}
              placeholder={EXAMPLE[kind]}
              aria-invalid={isWrong}
              aria-describedby={isWrong ? `${id}-${kind}-error` : undefined}
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
        );
      })}
    </div>
  );
}
