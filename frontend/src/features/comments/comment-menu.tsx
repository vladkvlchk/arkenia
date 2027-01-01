"use client";

import { useState } from "react";
import Link from "next/link";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { useCopy } from "@/shared/ui/copy-button";
import { More } from "@/shared/ui/icons";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import type { CommentDto } from "@/lib/api/client";
import { removerOf, type CommentedCampaign, type Remover } from "./people";
import { RemoveDialog } from "./remove-dialog";

interface CommentMenuProps {
  comment: CommentDto;
  campaign: CommentedCampaign;
  /** Somebody has answered it, so its place stays. */
  isAnswered: boolean;
  /** The server has taken it away. Ends when the page knows. */
  onRemoved: () => Promise<unknown>;
}

const ITEM =
  "flex h-8 w-full items-center rounded-md px-2.5 text-left text-sm text-ink-subtle transition-colors duration-150 hover:bg-surface-2 hover:text-ink";

/** Everything about a comment that is not needed every day. */
export function CommentMenu({ comment, campaign, isAnswered, onRemoved }: CommentMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [removeAs, setRemoveAs] = useState<Remover>();

  return (
    <>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger
          aria-label="More about this comment"
          className="-m-2 ml-auto shrink-0 rounded-sm p-2 text-ink-subtle transition-colors duration-150 hover:text-ink"
        >
          <More />
        </PopoverTrigger>
        <PopoverContent aria-label="More" sideOffset={0} className="w-44 rounded-lg border border-line p-1">
          <Items
            comment={comment}
            campaign={campaign}
            onRemove={(remover) => {
              setIsOpen(false);
              setRemoveAs(remover);
            }}
          />
        </PopoverContent>
      </Popover>
      <RemoveDialog
        comment={comment}
        remover={removeAs}
        isAnswered={isAnswered}
        onRemoved={onRemoved}
        onClose={() => setRemoveAs(undefined)}
      />
    </>
  );
}

function Items({ comment, campaign, onRemove }: Pick<CommentMenuProps, "comment" | "campaign"> & { onRemove: (as: Remover) => void }) {
  const { address } = useWallet();
  const { copied, copy } = useCopy(comment.author);
  const remover = removerOf(comment, campaign, address);
  return (
    <>
      <Link href={`/profile/${comment.author}`} className={ITEM}>
        View account
      </Link>
      <button type="button" onClick={copy} className={ITEM}>
        {copied ? "Copied" : "Copy address"}
      </button>
      {remover && (
        <button type="button" onClick={() => onRemove(remover)} className={cn(ITEM, "text-danger hover:text-danger")}>
          {remover === "author" ? "Delete" : "Remove"}
        </button>
      )}
    </>
  );
}
