"use client";

import { useState } from "react";
import {
  AddressChip,
  Button,
  Card,
  Checkbox,
  ConnectWallet,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  EmptyState,
  Field,
  Figure,
  Input,
  LoadError,
  Notice,
  NumberInput,
  Page,
  PageTitle,
  SearchField,
  Section,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  sortRows,
  SortTh,
  Stat,
  Summary,
  SummaryRow,
  Table,
  TableContainer,
  Tabs,
  TabsList,
  TabsTrigger,
  TBody,
  Td,
  Textarea,
  Th,
  THead,
  Tr,
  useToast,
  type Sorting,
  type ToastOptions,
} from "@/shared/ui";
import * as icons from "@/shared/ui/icons";
import type { Icon } from "@/shared/ui/icons";
import type { WalletView } from "@/shared/lib/mock-wallet";
import { cn } from "@/shared/lib/cn";
import { fmtMoney } from "@/shared/lib/format";
import { CHAIN_NAME, TEST_ETH_URL, TOKEN_SYMBOL } from "@/shared/config";
import { CampaignBanner, CampaignStatusLine, CampaignTeaser, type Campaign } from "@/entities/campaign";

/** Living reference for the design system: every part of it, once. */

const COLOURS = [
  { name: "bg", cls: "border border-line bg-bg" },
  { name: "surface", cls: "bg-surface" },
  { name: "surface-2", cls: "border border-line bg-surface-2" },
  { name: "line", cls: "bg-line" },
  { name: "line-strong", cls: "bg-line-strong" },
  { name: "ink", cls: "bg-ink" },
  { name: "ink-muted", cls: "bg-ink-muted" },
  { name: "ink-subtle", cls: "bg-ink-subtle" },
  { name: "ink-faint", cls: "bg-ink-faint" },
  { name: "accent", cls: "bg-accent" },
  { name: "quiet", cls: "bg-quiet" },
  { name: "pool", cls: "bg-pool" },
  { name: "work", cls: "bg-work" },
  { name: "returned", cls: "bg-returned" },
  { name: "success", cls: "bg-success" },
  { name: "warning", cls: "bg-warning" },
  { name: "danger", cls: "bg-danger" },
];

/** For pictures and covers. */
const PAINTS = [
  { name: "pen", cls: "bg-pen" },
  { name: "paint-sky", cls: "bg-paint-sky" },
  { name: "paint-sky-low", cls: "bg-paint-sky-low" },
  { name: "paint-wash", cls: "bg-paint-wash" },
  { name: "paint-stone", cls: "bg-paint-stone" },
  { name: "paint-vault", cls: "bg-paint-vault" },
  { name: "paint-land", cls: "bg-paint-land" },
  { name: "paint-name", cls: "bg-paint-name" },
  { name: "paint-name-low", cls: "bg-paint-name-low" },
  { name: "tint-dark", cls: "bg-tint-dark" },
  { name: "tint-light", cls: "bg-tint-light" },
  { name: "field", cls: "bg-field" },
  { name: "field-2", cls: "bg-field-2" },
  { name: "field-3", cls: "bg-field-3" },
];

/** One of them for each field. */
const UNCOVERED = ["Vesper Field Notes", "Aurora Compute", "Lumen Orchard"];

const ICONS = Object.entries(icons) as [string, Icon][];

const ACCOUNT = "0x3E8dAb1f5F9E2Cc74C0e5B71a9B4D0662a10F21b";

const noop = () => {};
const wallet = { address: ACCOUNT, tokenBalance: 8750, connect: noop, disconnect: noop, switchNetwork: noop } as const;
const WALLETS: WalletView[] = [
  { ...wallet, status: "disconnected" },
  { ...wallet, status: "connecting" },
  { ...wallet, status: "wrong-network" },
  { ...wallet, status: "connected" },
];

const CAMPAIGN = {
  address: "0x1111111111111111111111111111111111111111",
  name: "Vesper Field Notes",
  description: "A yearly almanac of small observatories, printed in one run and paid back from its sales.",
  creator: { address: "0x71b3e5d9a2c6f0b4d8e1a5c9f3b7d0e4a8c2f6b1" },
  status: "open",
  poolClosed: false,
  poolBalance: 45_000,
  totalDeposited: 120_000,
  totalWithdrawn: 75_000,
  totalReturned: 4_800,
  cohortCount: 2,
  believers: 48,
  createdAt: "2026-07-01T09:00:00Z",
} satisfies Campaign;

const TX = "0x7d3f2a8c5e1b9d4f6a0c3e7b2d8f5a1c9e4b6d0a3f7c2e8b5d1a9f4c6e0b3d7a";

/** One of each kind. A person's own decision is no error, and an unknown result is no failure. */
const NOTICES: (ToastOptions & { label: string })[] = [
  {
    label: "Pending",
    id: "deposit",
    title: "Deposit pending",
    description: `500 ${TOKEN_SYMBOL} to Vesper Field Notes`,
    intent: "pending",
  },
  {
    label: "Confirmed",
    id: "deposit",
    title: "Deposit confirmed",
    description: `500 ${TOKEN_SYMBOL} to Vesper Field Notes`,
    intent: "success",
    txHash: TX,
  },
  { label: "Cancelled", title: "Deposit cancelled", description: "You declined it in your wallet." },
  {
    label: "Failed",
    title: "Deposit failed",
    description: `Your wallet needs a little ETH on ${CHAIN_NAME} to pay the network fee.`,
    intent: "danger",
    link: { label: "Get test ETH", href: TEST_ETH_URL },
    action: { label: "Retry", onClick: noop },
  },
  {
    label: "Not confirmed yet",
    title: "Deposit not confirmed yet",
    description: "It was sent, but the network has not confirmed it. Check it before you try again.",
    intent: "info",
    txHash: TX,
  },
  {
    label: "Unknown error",
    title: "Deposit failed",
    description: "Something went wrong. Check the activity in your wallet before you try again.",
    intent: "danger",
    details: "Error: the report that the wallet gave",
  },
];

const ROUNDS = [
  { index: 1, sent: 24_000, returned: 3_600 },
  { index: 2, sent: 36_000, returned: 1_200 },
  { index: 3, sent: 15_000, returned: 0 },
];

export default function DesignPage() {
  return (
    <Page className="space-y-14">
      <div>
        <PageTitle>Design system</PageTitle>
        <p className="mt-3 max-w-[64ch] text-[15px] leading-6 text-ink-subtle">
          Colours, type and components of Arkenia. Switch the theme at the bottom of the page: everything here follows it.
        </p>
      </div>

      <Section title="Colours">
        <Swatches colours={COLOURS} />
      </Section>

      <Section title="Paints">
        <p className="mb-6 max-w-[72ch] text-base text-ink-muted">
          For pictures and covers only. A large field of paint has grains in it, and a campaign without a cover gets one of
          three fields by its name.
        </p>
        <Swatches colours={PAINTS} className="grain relative" />
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {UNCOVERED.map((name) => (
            <CampaignBanner key={name} name={name} className="h-36 rounded-xl" />
          ))}
        </div>
      </Section>

      <Section title="Type">
        <div className="space-y-4 text-ink">
          <p className="font-serif text-title tracking-[-0.025em]">Source Serif for titles</p>
          <p className="font-serif text-heading">A section or a window begins with a smaller one</p>
          <p className="text-lead">Inter for amounts: 402 910.05</p>
          <p className="max-w-[72ch] text-base text-ink-muted">
            Inter for calm, precise sentences. The body of a page is a little lighter than its titles, so that the eye
            finds the figures first.
          </p>
          <p className="text-xs text-ink-subtle">A label names a figure, and is quieter than it</p>
        </div>
      </Section>

      <Section title="Icons">
        <Card className="flex flex-wrap gap-x-6 gap-y-5 p-5 text-ink sm:p-6">
          {ICONS.map(([name, Icon]) => (
            <span key={name} title={name}>
              <Icon />
            </span>
          ))}
        </Card>
      </Section>

      <Section title="Buttons">
        <Card className="flex flex-wrap items-center gap-3 p-5 sm:p-6">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="plain">Plain</Button>
          <Button variant="text">Text</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button size="xl">In a window</Button>
        </Card>
      </Section>

      <Section title="Fields">
        <Fields />
      </Section>

      <Section title="Tabs and lists">
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="rounds">Rounds</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Tabs defaultValue="buy">
            <TabsList variant="segmented">
              <TabsTrigger value="buy">Buy</TabsTrigger>
              <TabsTrigger value="sell">Sell</TabsTrigger>
            </TabsList>
          </Tabs>
          <Select defaultValue="all">
            <SelectTrigger aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="closed">Closed</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Section>

      <Section title="Campaign">
        <div className="grid grid-cols-1 items-start gap-9 lg:grid-cols-[376px_minmax(0,1fr)]">
          <CampaignTeaser campaign={CAMPAIGN} />
          <div className="space-y-6">
            <div className="flex flex-wrap gap-x-9 gap-y-4">
              <Stat label="Total deposited" value={fmtMoney(CAMPAIGN.totalDeposited)} />
              <Stat label="Refundable" value={fmtMoney(CAMPAIGN.poolBalance)} />
              <Stat label="Profit returned" value={fmtMoney(CAMPAIGN.totalReturned)} />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <CampaignStatusLine campaign={CAMPAIGN} />
              <AddressChip address={ACCOUNT} />
            </div>
          </div>
        </div>
      </Section>

      <Section title="Table">
        <Rounds />
      </Section>

      <Section title="Notices">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="space-y-4 p-5 sm:p-6">
            <Notice title="Refundable until sent to work">
              You can take it back 1:1 until the creator sends it to work.
            </Notice>
            <Notice title="This can’t be undone" tone="warning" icon={icons.Warning}>
              No one will be able to deposit any more.
            </Notice>
          </Card>
          <Card className="p-5 sm:p-6">
            <Toasts />
          </Card>
        </div>
      </Section>

      <Section title="Window">
        <Dialog>
          <DialogTrigger asChild>
            <Button>Open a window</Button>
          </DialogTrigger>
          <DialogContent title="Deposit">
            <Summary>
              <SummaryRow label="Campaign">Vesper Field Notes</SummaryRow>
              <SummaryRow label="Amount" large>
                500 {TOKEN_SYMBOL}
              </SummaryRow>
            </Summary>
            <DialogClose asChild>
              <Button size="xl">Confirm deposit</Button>
            </DialogClose>
          </DialogContent>
        </Dialog>
      </Section>

      <Section title="Wallet">
        <div className="flex flex-wrap items-center gap-4">
          {WALLETS.map((view) => (
            <ConnectWallet key={view.status} wallet={view} />
          ))}
        </div>
      </Section>

      <Section title="Nothing to show">
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          <Card className="space-y-3 border border-line p-6" role="status" aria-label="Loading">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </Card>
          <EmptyState
            title="No positions yet"
            description="Deposit into a campaign, and it will be here."
            action={<Button>Browse campaigns</Button>}
          />
          <LoadError onRetry={() => new Promise((done) => setTimeout(done, 1500))} />
        </div>
      </Section>
    </Page>
  );
}

function Swatches({ colours, className }: { colours: { name: string; cls: string }[]; className?: string }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
      {colours.map(({ name, cls }) => (
        <div key={name}>
          <div className={cn("h-16 rounded-lg", cls, className)} />
          <p className="mt-2 text-xs text-ink-subtle">{name}</p>
        </div>
      ))}
    </div>
  );
}

function Fields() {
  const [amount, setAmount] = useState("");
  const [query, setQuery] = useState("");
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <Card className="space-y-6 p-5 sm:p-6">
        <Field label="Name" labelEnd="0 of 64" htmlFor="design-name">
          <Input id="design-name" placeholder="What is it called?" />
        </Field>
        <Field label="Description" htmlFor="design-about" hint="One or two sentences.">
          <Textarea id="design-about" placeholder="What is the money for?" />
        </Field>
        <Checkbox defaultChecked>I understand that the campaign is permanent</Checkbox>
      </Card>
      <Card className="space-y-6 p-5 sm:p-6">
        <NumberInput
          label={`Deposit ${TOKEN_SYMBOL}`}
          value={amount}
          onChange={setAmount}
          max={8750}
          note={`Balance: ${fmtMoney(8750)} ${TOKEN_SYMBOL}`}
        />
        <NumberInput
          label="With a mistake"
          value="9999999"
          onChange={noop}
          suffix={TOKEN_SYMBOL}
          error={`Your balance is ${fmtMoney(8750)} ${TOKEN_SYMBOL}`}
        />
      </Card>
      <SearchField value={query} onChange={setQuery} placeholder="Search campaigns…" className="lg:max-w-[256px]" />
    </div>
  );
}

function Rounds() {
  const [sorting, setSorting] = useState<Sorting<"index" | "sent" | "returned">>({ by: "index", descending: false });
  const sort = { sorting, onSortingChange: setSorting };
  return (
    <TableContainer>
      <Table>
        <THead>
          <Tr>
            <SortTh column="index" {...sort}>
              Round
            </SortTh>
            <SortTh column="sent" {...sort}>
              Sent to work
            </SortTh>
            <SortTh column="returned" {...sort}>
              Profit returned
            </SortTh>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </Tr>
        </THead>
        <TBody>
          {sortRows(ROUNDS, sorting).map(({ index, sent, returned }) => (
            <Tr key={index}>
              <Td>Round {index}</Td>
              <Td>{fmtMoney(sent)}</Td>
              <Td>
                <Figure zero={returned === 0}>{fmtMoney(returned)}</Figure>
              </Td>
              <Td className="w-0 text-right">
                <Button variant="secondary">Details</Button>
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}

function Toasts() {
  const { toast } = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      {NOTICES.map(({ label, ...notice }) => (
        <Button key={label} variant="outline" onClick={() => toast(notice)}>
          {label}
        </Button>
      ))}
    </div>
  );
}
