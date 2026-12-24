"use client";

import { useState } from "react";
import { Button, Dialog, DialogContent } from "@/shared/ui";
import { api, type CommentDto } from "@/lib/api/client";
import { explainHarmless } from "@/lib/tx/failure";
import type { Remover } from "./people";
import { useSignedIn } from "./use-signed-in";

interface RemoveDialogProps {
  comment: Pick<CommentDto, "id" | "body">;
  /** As whom. The window is open for as long as there is one. */
  remover?: Remover;
  isAnswered: boolean;
  onRemoved: () => Promise<unknown>;
  onClose: () => void;
}

/** Words that are taken away cannot be put back, so it asks, and says what others will see. */
export function RemoveDialog({ comment, remover, isAnswered, onRemoved, onClose }: RemoveDialogProps) {
  const signedIn = useSignedIn();
  const [isRemoving, setIsRemoving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const verb = remover === "author" ? "Delete" : "Remove";

  function close() {
    setProblem(undefined);
    onClose();
  }

  async function remove() {
    setProblem(undefined);
    setIsRemoving(true);
    try {
      if (await signedIn((token) => api.removeComment(token, comment.id))) {
        await onRemoved();
        close();
      }
    } catch (error) {
      setProblem(explainHarmless(error).text);
    } finally {
      setIsRemoving(false);
    }
  }

  return (
    <Dialog open={remover !== undefined} onOpenChange={(open) => !open && close()}>
      <DialogContent
        title={`${verb} this comment?`}
        footer={
          <>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button onClick={remove} loading={isRemoving}>
              {verb}
            </Button>
          </>
        }
      >
        <blockquote dir="auto" className="line-clamp-4 rounded-lg bg-surface-2 px-4 py-3 text-sm text-ink-muted [overflow-wrap:anywhere]">
          {comment.body}
        </blockquote>
        <p className="text-sm text-ink-subtle">
          Nobody will be able to read it again, and this can&apos;t be undone.
          {remover === "creator" && " People will see that you removed a comment here."}
          {remover !== "creator" && isAnswered && " The replies to it stay."}
        </p>
        {problem && (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
