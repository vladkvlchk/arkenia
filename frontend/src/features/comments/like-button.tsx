"use client";

import { useRef, useState } from "react";
import { useToast } from "@/shared/ui";
import { Heart } from "@/shared/ui/icons";
import { cn } from "@/shared/lib/cn";
import { fmtCount, fmtNum } from "@/shared/lib/format";
import { useWallet } from "@/shared/lib/mock-wallet";
import { api, type CommentDto } from "@/lib/api/client";
import { useOutdateComments } from "@/lib/hooks/comments";
import { failureToast } from "@/lib/tx/failure";
import { useSignedIn } from "./use-signed-in";

export function LikeButton({ comment }: { comment: Pick<CommentDto, "id" | "likes" | "liked"> }) {
  const { address, connect } = useWallet();
  const { toast } = useToast();
  const signedIn = useSignedIn();
  const outdate = useOutdateComments();
  const isBusy = useRef(false);
  /** What the viewer has just made of it. It counts for as long as the server says the same as before. */
  const [mine, setMine] = useState<{ before: string; liked: boolean; likes: number }>();
  const before = `${comment.likes} ${comment.liked}`;
  const { liked, likes } = mine?.before === before ? mine : comment;

  async function toggle() {
    if (!address) return connect();
    if (isBusy.current) return;
    isBusy.current = true;
    setMine({ before, liked: !liked, likes: likes + (liked ? -1 : 1) });
    try {
      const saved = await signedIn((token) => api.likeComment(token, comment.id, !liked));
      setMine(saved && { before, ...saved });
      if (saved) outdate();
    } catch (error) {
      setMine(undefined);
      toast(failureToast(liked ? "Unlike" : "Like", error, true));
    } finally {
      isBusy.current = false;
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={liked}
      aria-label={`Like (${fmtCount(likes, "like")})`}
      className={cn("-my-2 flex items-center gap-1.5 py-2 transition-colors duration-150 hover:text-ink", liked && "text-ink")}
    >
      <Heart fill={liked ? "currentColor" : "none"} />
      {fmtNum(likes)}
    </button>
  );
}
