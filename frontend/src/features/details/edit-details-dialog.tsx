"use client";

import { useId, useState } from "react";
import { Button, Dialog, DialogClose, DialogContent, Field, Input, Notice, Textarea } from "@/shared/ui";
import { fmtDate } from "@/shared/lib/format";
import { LINK_KINDS, type Campaign } from "@/entities/campaign";
import { changeDetails, discardDetails, type CoverChange } from "@/lib/details";
import { useLostDetails, usePendingDetails } from "@/lib/details/hooks";
import { isDerivedName } from "@/lib/metadata";
import { CoverField } from "./cover-field";
import { DESCRIPTION_LENGTH, NAME_LENGTH, NAME_MINIMUM } from "./limits";
import { LinkFields, readLinks, typeLinks } from "./link-fields";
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
      {/* Only exists while the window is open, so it starts from the current details every time. */}
      {props.open && <EditWindow {...props} />}
    </Dialog>
  );
}

function EditWindow({ campaign, stored, onOpenChange }: EditDetailsDialogProps) {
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
        // Unknown while the server does not say, and then they are not asked for.
        links: campaign.links,
        cover: pending?.cover ?? ({ kind: "keep" } as CoverChange),
      },
      // What was typed into the create form, when this campaign is still without a name.
      draft: unnamed ? lost : undefined,
    };
  });
  const [name, setName] = useState(draft?.name ?? before.name);
  const [description, setDescription] = useState(draft?.description ?? before.description);
  const [typed, setTyped] = useState(() => typeLinks(before.links));
  const [cover, setCover] = useState<CoverChange>(draft?.cover ?? before.cover);

  const links = readLinks(typed);
  const changed =
    name.trim() !== before.name ||
    description.trim() !== before.description ||
    LINK_KINDS.some((kind) => links?.[kind] !== before.links?.[kind]) ||
    cover !== before.cover;

  function save() {
    const record = changeDetails(
      campaign.address,
      {
        creator: campaign.creator.address.toLowerCase() as `0x${string}`,
        name: name.trim(),
        description: description.trim(),
        ...(before.links && { links }),
        cover,
      },
      stored
    );
    if (draft) discardDetails(draft.id);
    onOpenChange(false);
    void sign(record);
  }

  return (
    <DialogContent
      title="Edit campaign"
      description="Everyone can see these details. Saving takes one signature, no gas."
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline" size="lg">
              Cancel
            </Button>
          </DialogClose>
          <Button size="lg" onClick={save} disabled={name.trim().length < NAME_MINIMUM || !links || !changed}>
            Save changes
          </Button>
        </>
      }
    >
      {draft && (
        <Notice title={`Filled in with what you typed on ${fmtDate(new Date(draft.createdAt).toISOString())}`} />
      )}
      <Field label="Campaign name" labelEnd={`${name.length} / ${NAME_LENGTH}`} htmlFor={`${id}-name`}>
        <Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_LENGTH} />
      </Field>
      <Field
        label="Description"
        labelEnd={`${description.length} / ${DESCRIPTION_LENGTH}`}
        htmlFor={`${id}-description`}
      >
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={DESCRIPTION_LENGTH}
        />
      </Field>
      {before.links && <LinkFields typed={typed} onChange={setTyped} />}
      <Field label="Cover" hint="PNG, JPEG or WebP, up to 5 MB. 3:1 works best.">
        <CoverField value={cover} onChange={setCover} current={stored?.coverUrl} />
      </Field>
    </DialogContent>
  );
}
