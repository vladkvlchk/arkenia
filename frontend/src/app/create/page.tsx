"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, X } from "lucide-react";
import {
  AddressChip,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  Container,
  Field,
  Input,
  inputClasses,
  useToast,
} from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { useSignDetails } from "@/features/details/use-sign-details";
import { useCreateCampaign } from "@/lib/hooks/campaign";
import {
  COVER_TYPES,
  coverUrl,
  CoverRefused,
  createCampaignWithDetails,
  isDeclined,
  readCover,
  StillMining,
  type CoverImage,
} from "@/lib/details";
import { TOKEN_ADDRESS, TOKEN_SYMBOL } from "@/shared/config";

// V3 creation is deliberately minimal: a campaign is (angel, token) + display metadata.
const WHAT_HAPPENS = [
  { title: "A campaign contract is deployed", body: "You become its angel — the only account able to deploy pooled capital and post returns." },
  { title: "Believers deposit into a shared pool", body: "Deposits stay refundable 1:1 until you deploy them. You never custody un-deployed funds." },
  { title: "Each deployment mints a cohort", body: "Depositors receive pro-rata shares; every return you post is distributed by the contract." },
];

export default function CreatePage() {
  const wallet = useWallet();
  const { toast } = useToast();
  const router = useRouter();
  const { createCampaign } = useCreateCampaign();
  const sign = useSignDetails();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [cover, setCover] = useState<CoverImage | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // The network may take a while, and nobody who has left for another page wants to be pulled away.
  const stillHere = useRef(false);
  useEffect(() => {
    stillHere.current = true;
    return () => void (stillHere.current = false);
  }, []);

  const connected = wallet.status === "connected";
  const valid = connected && name.trim().length >= 3;

  async function onCoverChange(file?: File) {
    if (fileRef.current) fileRef.current.value = ""; // so that the same file can be chosen again
    if (!file) return;
    try {
      setCover(await readCover(file));
    } catch (e) {
      toast({
        title: e instanceof CoverRefused ? e.title : "The image could not be read",
        description: e instanceof CoverRefused ? e.message : "Please pick another one.",
        intent: "danger",
      });
    }
  }

  /**
   * The transaction creates the campaign; its name and cover follow in the background. They are in
   * this browser's storage before the wallet opens, so from here on nothing can lose them: not a
   * closed tab, not a server that is down. See lib/details.
   */
  async function submit() {
    setSubmitting(true);
    try {
      const { campaign, txHash, recordId } = await createCampaignWithDetails(
        {
          angel: wallet.address!.toLowerCase() as `0x${string}`,
          name: name.trim(),
          description: description.trim(),
          cover: cover ?? { kind: "none" },
        },
        () => createCampaign(TOKEN_ADDRESS as `0x${string}`)
      );
      toast({
        title: "Campaign created",
        description: recordId ? "One free signature publishes its details." : "Your campaign is live on-chain.",
        intent: "success",
        txHash,
      });
      if (stillHere.current) router.push(`/campaign/${campaign}`);
      if (recordId) void sign(recordId);
    } catch (e) {
      if (e instanceof StillMining) {
        toast({
          title: "Still waiting for the network",
          description: "The details are safe in this browser. We will go on as soon as the transaction is confirmed.",
          intent: "info",
          txHash: e.txHash,
        });
      } else {
        toast({ title: "Creation failed", description: failureText(e), intent: "danger" });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Container className="py-10">
      <div className="mx-auto grid max-w-4xl items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader>
            <CardTitle>Create a campaign</CardTitle>
            <CardDescription>
              Three fields. Everything else — cohorts, shares, returns — is handled by the contract.
            </CardDescription>
          </CardHeader>
          <CardBody className="space-y-5">
            <Field label="Campaign name" htmlFor="campaign-name" hint="Public. Shown on cards, your profile and the explorer metadata.">
              <Input
                id="campaign-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Atlas Deep Compute"
                maxLength={64}
              />
            </Field>

            <Field
              label="Description"
              htmlFor="campaign-desc"
              hint="Public. One sentence on what believers are backing."
            >
              <textarea
                id="campaign-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                maxLength={280}
                placeholder="e.g. Distributed GPU cycles for open model training."
                className={cn(inputClasses, "h-auto resize-none py-2 leading-5")}
              />
            </Field>

            <Field
              label="Fundraising token"
              hint="Fixed for this deployment — believers deposit and returns settle in this token."
            >
              <div className="flex h-11 items-center justify-between rounded-md border border-line bg-surface-2/60 px-3">
                <span className="font-mono text-sm text-ink">{TOKEN_SYMBOL}</span>
                <AddressChip address={TOKEN_ADDRESS} variant="plain" />
              </div>
            </Field>

            <Field label="Cover image" hint="Optional. 3:1 works best; campaigns without one get a monogram tile.">
              {cover ? (
                <div className="relative overflow-hidden rounded-md border border-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={coverUrl(cover)} alt="Cover preview" className="aspect-[3/1] w-full object-cover" />
                  <button
                    type="button"
                    aria-label="Remove cover image"
                    onClick={() => setCover(null)}
                    className="absolute right-2 top-2 rounded-md border border-line bg-surface/95 p-1.5 text-ink-muted transition-colors duration-150 hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex aspect-[3/1] w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line-strong text-ink-subtle transition-colors duration-150 hover:border-ink-faint hover:text-ink-muted"
                >
                  <ImagePlus className="h-5 w-5" aria-hidden />
                  <span className="text-[13px]">Upload cover</span>
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept={COVER_TYPES}
                className="sr-only"
                onChange={(e) => onCoverChange(e.target.files?.[0])}
              />
            </Field>

            {connected ? (
              <Button className="w-full" size="lg" disabled={!valid} loading={submitting} onClick={submit}>
                Create campaign
              </Button>
            ) : (
              <Button
                className="w-full"
                size="lg"
                onClick={wallet.connect}
                loading={wallet.status === "connecting"}
              >
                Connect wallet to create
              </Button>
            )}
            <p className="text-xs leading-5 text-ink-subtle">
              Creating a campaign costs only gas. Arkenia takes no fee and holds no admin keys over
              your campaign.
            </p>
          </CardBody>
        </Card>

        <aside className="space-y-4 lg:sticky lg:top-20">
          <div>
            <div className="t-overline">What happens when you create</div>
            <ol className="mt-4 space-y-4">
              {WHAT_HAPPENS.map((item, i) => (
                <li key={item.title} className="flex gap-3">
                  <span className="font-mono text-xs text-ink-faint">0{i + 1}</span>
                  <div>
                    <div className="text-[13px] font-medium leading-5 text-ink">{item.title}</div>
                    <p className="mt-0.5 text-xs leading-5 text-ink-muted">{item.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
    </Container>
  );
}

/** viem's full messages carry the request and its arguments; only the first sentence is for people. */
function failureText(error: unknown): string {
  if (isDeclined(error)) return "You declined the transaction in your wallet. Nothing was created.";
  const short = (error as { shortMessage?: string } | null)?.shortMessage;
  return short ?? (error instanceof Error ? error.message : "The transaction was rejected.");
}
