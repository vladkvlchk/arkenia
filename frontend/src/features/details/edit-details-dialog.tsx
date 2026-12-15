"use client";

import { useId, useState } from "react";
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  inputClasses,
} from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { fmtDate } from "@/shared/lib/format";
import type { Campaign } from "@/entities/campaign";
import { changeDetails, discardDetails, type CoverChange } from "@/lib/details";
import { useLostDetails, usePendingDetails } from "@/lib/details/hooks";
import { isDerivedName } from "@/lib/metadata";
import { CoverPicker } from "./cover-picker";
import { useSignDetails } from "./use-sign-details";

interface EditDetailsDialogProps {
  campaign: Campaign;
  /** The server's version. */
  stored?: { issuedAt?: string; coverUrl?: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditDetailsDialog(props: EditDetailsDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {/* Only exists while the dialog is open, so it starts from the current details every time. */}
        <EditForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function EditForm({ campaign, stored, onOpenChange }: EditDetailsDialogProps) {
  const id = useId();
  const sign = useSignDetails();
  const pending = usePendingDetails(campaign.address, stored);
  const lost = useLostDetails(campaign.creator.address);

  // What the form opened with. Fixed, or a poll that arrives meanwhile would count as a change.
  const [{ before, draft }] = useState(() => {
    const unnamed = isDerivedName(campaign.address, campaign.name);
    return {
      before: {
        name: unnamed ? "" : campaign.name,
        description: campaign.description,
        cover: pending?.cover ?? ({ kind: "keep" } as CoverChange),
      },
      // What was typed into the create form, when this campaign is still without a name.
      draft: unnamed ? lost : undefined,
    };
  });
  const [name, setName] = useState(draft?.name ?? before.name);
  const [description, setDescription] = useState(draft?.description ?? before.description);
  const [cover, setCover] = useState<CoverChange>(draft?.cover ?? before.cover);

  const changed =
    name.trim() !== before.name || description.trim() !== before.description || cover !== before.cover;

  function publish() {
    const record = changeDetails(
      campaign.address,
      {
        creator: campaign.creator.address.toLowerCase() as `0x${string}`,
        name: name.trim(),
        description: description.trim(),
        cover,
      },
      stored
    );
    if (draft) discardDetails(draft.id);
    onOpenChange(false);
    void sign(record);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit details</DialogTitle>
        <DialogDescription>
          Everyone can see these. Publishing them takes one signature in your wallet, and it is free.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="space-y-5">
        {draft && (
          <p className="text-[13px] leading-5 text-ink-muted">
            Filled in with what you typed on {fmtDate(new Date(draft.createdAt).toISOString())}.
          </p>
        )}
        <Field label="Campaign name" htmlFor={`${id}-name`} hint="At least 3 characters.">
          <Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={64} />
        </Field>
        <Field label="Description" htmlFor={`${id}-description`} hint="One sentence on what believers are backing.">
          <textarea
            id={`${id}-description`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={280}
            className={cn(inputClasses, "h-auto resize-none py-2 leading-5")}
          />
        </Field>
        <Field label="Cover image" hint="PNG, JPEG or WebP, up to 5 MB. 3:1 works best.">
          <CoverPicker value={cover} onChange={setCover} current={stored?.coverUrl} />
        </Field>
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Cancel</Button>
        </DialogClose>
        <Button onClick={publish} disabled={name.trim().length < 3 || !changed}>
          Sign and publish
        </Button>
      </DialogFooter>
    </>
  );
}
