"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import {
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  useToast,
} from "@/shared/ui";
import { useCampaignActions } from "@/lib/hooks/campaign";
import { confirmTransaction } from "@/lib/tx/confirm";
import { failureToast } from "@/lib/tx/failure";

interface ClosePoolProps {
  address: `0x${string}`;
  /** The pool is closed already. */
  closed: boolean;
  isCreator: boolean;
}

/** What still works once the pool is closed. Said before the creator decides, and after. */
const STILL_WORKS = "Refunds, withdrawals, returns, claims and the premarket keep working.";

/**
 * Closing the pool is the one action in the console that can never be undone or repeated, so it
 * asks first, and says what stops and what does not.
 */
export function ClosePool({ address, closed, isCreator }: ClosePoolProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const publicClient = usePublicClient();
  const { closePool } = useCampaignActions(address);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  async function confirmClose() {
    setClosing(true);
    try {
      const txHash = await confirmTransaction(publicClient, await closePool());
      setOpen(false);
      toast({
        title: "Pool closed",
        description: `It takes no new deposits. ${STILL_WORKS}`,
        intent: "success",
        txHash,
      });
      // The chain knows at once; the next poll would take up to ten seconds to show it.
      void queryClient.invalidateQueries();
    } catch (e) {
      toast(failureToast("Closing the pool", e));
    } finally {
      setClosing(false);
    }
  }

  if (closed) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Pool closed</CardTitle>
          <CardDescription>
            This pool takes no new deposits, and it cannot open again. {STILL_WORKS}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Close the pool</CardTitle>
        <CardDescription>Stops new deposits for good. {STILL_WORKS}</CardDescription>
      </CardHeader>
      <CardBody>
        <Dialog open={open} onOpenChange={setOpen}>
          <Button variant="secondary" disabled={!isCreator} onClick={() => setOpen(true)}>
            Close pool
          </Button>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Close the pool for good?</DialogTitle>
              <DialogDescription>
                Nobody will be able to deposit into this campaign again, you included. This cannot be
                undone.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-2 text-sm text-ink-muted">
              <p>What keeps working:</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Believers can take back what is still in the pool.</li>
                <li>You can deploy what is in the pool and return funds.</li>
                <li>Believers can claim returns and trade shares on the premarket.</li>
              </ul>
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button variant="danger" onClick={confirmClose} loading={closing}>
                Close pool
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardBody>
    </Card>
  );
}
