"use client";

import { forwardRef, useState } from "react";
import { AddressChip, Button, Checkbox, Notice } from "@/shared/ui";
import { Shield } from "@/shared/ui/icons";
import { useWallet } from "@/shared/lib/mock-wallet";
import { TOKEN_ADDRESS, TOKEN_SYMBOL } from "@/shared/config";
import { coverUrl, type CoverImage } from "@/lib/details";
import { StepCard } from "./step-card";

interface ReviewStepProps {
  name: string;
  description: string;
  cover: CoverImage | undefined;
  onEditBasics: () => void;
  onEditCover: () => void;
  onCreate: () => void;
}

export const ReviewStep = forwardRef<HTMLHeadingElement, ReviewStepProps>(
  ({ name, description, cover, onEditBasics, onEditCover, onCreate }, ref) => {
    const wallet = useWallet();
    const [understood, setUnderstood] = useState(false);

    return (
      <StepCard
        ref={ref}
        number={3}
        title="Review and create"
        text="Check the details. The campaign is created on-chain in one transaction."
        back={{ label: "Cover", onClick: onEditCover }}
        next={
          wallet.status === "connected" ? (
            <Button onClick={onCreate} disabled={!understood}>
              Create campaign
            </Button>
          ) : wallet.status === "wrong-network" ? (
            <Button onClick={wallet.switchNetwork}>Switch network to create</Button>
          ) : (
            <Button onClick={wallet.connect} loading={wallet.status === "connecting"}>
              Connect wallet to create
            </Button>
          )
        }
      >
        <dl>
          <Row label="Name" onEdit={onEditBasics}>
            {name}
          </Row>
          <Row label="Description" onEdit={onEditBasics}>
            {description || <None />}
          </Row>
          <Row label="Token">
            <span className="flex flex-wrap items-center gap-x-2">
              {TOKEN_SYMBOL}
              <AddressChip address={TOKEN_ADDRESS} className="text-xs" />
            </span>
          </Row>
          <Row label="Cover" onEdit={onEditCover}>
            {cover ? (
              <span className="flex h-6 items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={coverUrl(cover)} alt="" className="h-4 w-4 shrink-0 object-cover grayscale" />
                <span className="truncate text-xs text-ink-subtle">{cover.fileName}</span>
              </span>
            ) : (
              <None />
            )}
          </Row>
        </dl>
        <Notice size="lg" icon={Shield} title="This can’t be undone" className="mt-8">
          The campaign and its token stay on-chain for good. You can still edit the name, description and cover, or
          close deposits.
        </Notice>
        <Checkbox className="mt-8" checked={understood} onChange={(e) => setUnderstood(e.target.checked)}>
          I understand that the campaign is permanent
        </Checkbox>
        <p className="mb-14 mt-4 text-sm text-ink-subtle">
          Network fee <span className="ml-1 text-ink">Shown in your wallet</span>
        </p>
      </StepCard>
    );
  }
);
ReviewStep.displayName = "ReviewStep";

const None = () => <span className="text-ink-faint">None</span>;

function Row({ label, onEdit, children }: { label: string; onEdit?: () => void; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)_auto] gap-x-3 py-3 text-sm leading-6 sm:grid-cols-[164px_minmax(0,1fr)_auto]">
      <dt className="text-ink-subtle">{label}</dt>
      <dd className="min-w-0 text-ink [overflow-wrap:anywhere]">{children}</dd>
      {onEdit && (
        <dd>
          <button
            type="button"
            aria-label={`Edit ${label.toLowerCase()}`}
            onClick={onEdit}
            className="text-ink transition-colors duration-150 hover:text-ink-subtle"
          >
            Edit
          </button>
        </dd>
      )}
    </div>
  );
}
