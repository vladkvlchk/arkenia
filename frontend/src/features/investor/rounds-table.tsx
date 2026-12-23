"use client";

import { useState } from "react";
import {
  Button,
  EmptyState,
  Figure,
  sortRows,
  SortTh,
  Table,
  TableContainer,
  TBody,
  Td,
  TdLink,
  Th,
  THead,
  Tr,
  useMore,
  type Sorting,
} from "@/shared/ui";
import { useTransaction } from "@/entities/transaction";
import type { ActivityItem, Cohort } from "@/entities/campaign";
import { useWallet } from "@/shared/lib/mock-wallet";
import { fmtDate, fmtMoney } from "@/shared/lib/format";
import { explorerTxUrl } from "@/shared/config";
import { ClaimDialog } from "./claim-dialog";

interface RoundsTableProps {
  address: `0x${string}`;
  campaignName: string;
  rounds: Cohort[];
  /** Profit that belongs to no round any more: see ClaimDialog. */
  accrued: number;
  /** To link a round to the transaction that made it. */
  activity: ActivityItem[];
  /** How many rows to begin with, and to add with "Show more". */
  step: number;
}

const COLUMNS = [
  { key: "index", label: "Round" },
  { key: "formedAt", label: "Date" },
  { key: "totalShares", label: "Sent to work" },
  { key: "returned", label: "Profit returned" },
  { key: "yourShares", label: "Your shares" },
  { key: "yourClaimable", label: "Claimable" },
] as const;

/** Every time money was sent to work: how much, what it has brought, and what of it belongs to the viewer. */
export function RoundsTable({ address, campaignName, rounds, accrued, activity, step }: RoundsTableProps) {
  const connected = useWallet().status !== "disconnected";
  const [sorting, setSorting] = useState<Sorting<(typeof COLUMNS)[number]["key"]>>({ by: "index", descending: true });
  const rows = sortRows(rounds, sorting);
  const { shown, more } = useMore(rows, step);

  if (rounds.length === 0) {
    return (
      <EmptyState
        title="No rounds yet"
        description="A round starts when the creator sends money from the pool to work. Investors then get shares of it."
      />
    );
  }

  const sentIn = new Map(activity.filter((a) => a.type === "withdraw").map((a) => [a.cohortIndex, a.txHash]));

  return (
    <TableContainer footer={more}>
      <Table>
        <THead>
          <Tr>
            {COLUMNS.map(({ key, label }) => (
              <SortTh key={key} column={key} sorting={sorting} onSortingChange={setSorting}>
                {label}
              </SortTh>
            ))}
            <Th aria-label="Transaction" />
          </Tr>
        </THead>
        <TBody>
          {/* Once its profit is claimed, a row may move down. It must not leave: the window that says so is its own. */}
          {rows.map((r, i) => {
            const txHash = sentIn.get(r.index);
            return (
              <Tr key={r.index} hidden={i >= shown.length}>
                <Td>Round {r.index}</Td>
                <Td className="text-ink-muted">{fmtDate(r.formedAt)}</Td>
                <Td>{fmtMoney(r.totalShares)}</Td>
                <Td>
                  <Figure zero={r.returned === 0}>{fmtMoney(r.returned)}</Figure>
                </Td>
                <Td>
                  <Figure zero={r.yourShares === 0}>{connected ? fmtMoney(r.yourShares) : "—"}</Figure>
                </Td>
                <Td>
                  <Figure zero={r.yourClaimable === 0}>{connected ? fmtMoney(r.yourClaimable) : "—"}</Figure>
                  <Claim address={address} campaignName={campaignName} round={r} accrued={accrued} />
                </Td>
                <TdLink
                  href={txHash && explorerTxUrl(txHash)}
                  label={`View the transaction of round ${r.index}`}
                />
              </Tr>
            );
          })}
        </TBody>
      </Table>
    </TableContainer>
  );
}

type ClaimProps = Pick<RoundsTableProps, "address" | "campaignName" | "accrued"> & { round: Cohort };

/**
 * With a window of its own for each round, so that several can be under way. The window stays when there is nothing
 * left to claim: it is the one that says so.
 */
function Claim({ round, ...props }: ClaimProps) {
  const tx = useTransaction();
  return (
    <>
      {round.yourClaimable > 0 && (
        <Button
          variant="secondary"
          size="xs"
          className="ml-2"
          aria-label={`Claim from round ${round.index}`}
          onClick={tx.open}
        >
          Claim
        </Button>
      )}
      <ClaimDialog tx={tx} rounds={[round]} {...props} />
    </>
  );
}
