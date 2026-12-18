"use client";

import { CircleAlert, Info } from "lucide-react";
import { Button } from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { API_ENABLED } from "@/shared/config";
import type { Campaign } from "@/entities/campaign";
import { discardDetails } from "@/lib/details";
import { useLostDetails, usePendingDetails } from "@/lib/details/hooks";
import { describe } from "./status";
import { useSignDetails } from "./use-sign-details";

interface DetailsStatusProps {
  campaign: Campaign;
  stored?: { issuedAt?: string };
  isCreator: boolean;
  isUnnamed: boolean;
  onEdit: () => void;
}

/** One line for the creator about details that are not published yet. Everyone else sees nothing. */
export function DetailsStatus({ campaign, stored, isCreator, isUnnamed, onEdit }: DetailsStatusProps) {
  const pending = usePendingDetails(campaign.address, stored);
  const lost = useLostDetails(isCreator ? campaign.creator.address : undefined);
  const sign = useSignDetails();
  if (!API_ENABLED) return null;

  if (!pending) {
    if (!isCreator || !isUnnamed) return null;
    return (
      <Strip
        tone="warning"
        title="This campaign has no name yet."
        text={lost ? `You typed “${lost.name}” in this browser. You can use it here.` : "Add a name, a description and a cover."}
      >
        <Button size="sm" variant="secondary" onClick={onEdit}>
          Add details
        </Button>
      </Strip>
    );
  }

  const status = describe(pending);
  if (!status) return null;
  return (
    <Strip tone={status.tone} title={status.title} text={status.text}>
      {status.action === "sign" && (
        <Button size="sm" variant={pending.prompting ? "secondary" : "primary"} onClick={() => sign(pending.id)}>
          {pending.prompting ? "Ask again" : "Sign and publish"}
        </Button>
      )}
      {status.action === "edit" && (
        <Button size="sm" variant="secondary" onClick={onEdit}>
          Edit details
        </Button>
      )}
      {status.action && (
        <Button size="sm" variant="ghost" onClick={() => discardDetails(pending.id)}>
          Discard
        </Button>
      )}
    </Strip>
  );
}

interface StripProps {
  tone: "info" | "warning";
  title: string;
  text: string;
  children?: React.ReactNode;
}

function Strip({ tone, title, text, children }: StripProps) {
  const Icon = tone === "info" ? Info : CircleAlert;
  return (
    <div
      role="status"
      className={cn(
        "mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md border px-4 py-3 text-[13px] leading-5",
        tone === "info" ? "border-info/25 bg-info-soft text-info" : "border-warning/25 bg-warning-soft text-warning"
      )}
    >
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>
          <span className="font-medium">{title}</span> {text}
        </p>
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}
