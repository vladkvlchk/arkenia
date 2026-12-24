"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui";
import { fmtNum } from "@/shared/lib/format";
import { useWallet } from "@/shared/lib/mock-wallet";
import { Comments } from "@/features/comments/comments";
import type { CommentedCampaign } from "@/features/comments/people";
import { HolderPositions } from "@/features/holders/holder-positions";
import { HoldersOf } from "@/features/holders/holders-of";
import { TopHolders } from "@/features/holders/top-holders";
import { ApiError } from "@/lib/api/client";
import { useApiHolders } from "@/lib/hooks/api";
import { useComments, type CommentsView } from "@/lib/hooks/comments";

/** The people around a campaign: below everything that it says about itself. */
export function CampaignCommunity({ campaign }: { campaign: CommentedCampaign }) {
  const { address: viewer } = useWallet();
  const [view, setView] = useState<CommentsView>({ sort: "newest", holdersOnly: false });
  const [tab, setTab] = useState("comments");
  const holders = useApiHolders(campaign.address);
  const comments = useComments(campaign.address, view, viewer);

  if (isUnknown(holders)) return null;
  const hasComments = !isUnknown(comments);

  return (
    <Tabs value={hasComments || tab !== "comments" ? tab : "top"} onValueChange={setTab} className="min-w-0">
      <TabsList>
        {hasComments && (
          <TabsTrigger value="comments">Comments{!!comments.total && ` (${fmtNum(comments.total)})`}</TabsTrigger>
        )}
        <TabsTrigger value="top">Top holders</TabsTrigger>
        <TabsTrigger value="positions">Positions</TabsTrigger>
      </TabsList>
      <TabsContent value="comments" className="mt-5">
        <Comments campaign={campaign} comments={comments} view={view} onViewChange={setView} />
      </TabsContent>
      <TabsContent value="top" className="mt-5">
        <HoldersOf campaign={campaign} as={TopHolders} />
      </TabsContent>
      <TabsContent value="positions" className="mt-5">
        <HoldersOf campaign={campaign} as={HolderPositions} />
      </TabsContent>
    </Tabs>
  );
}

/** The server has not seen the campaign yet, or is older than this page. Not so once it has given an answer. */
const isUnknown = ({ data, error }: { data?: unknown; error: Error | null }) =>
  data === undefined && error instanceof ApiError && error.status === 404;
