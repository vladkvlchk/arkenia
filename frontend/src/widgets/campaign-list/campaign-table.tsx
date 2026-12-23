import Link from "next/link";
import {
  Button,
  Figure,
  SortTh,
  Table,
  TableContainer,
  TBody,
  Td,
  Th,
  THead,
  Tr,
  type Sorting,
} from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { fmtDate, fmtMoney, fmtNum } from "@/shared/lib/format";
import { CampaignCell, isOpen, type Campaign } from "@/entities/campaign";
import type { CampaignSort } from "./list-state";

interface CampaignTableProps {
  campaigns: Campaign[];
  sorting: Sorting<CampaignSort>;
  onSortingChange: (sorting: Sorting<CampaignSort>) => void;
  /** What the button of a row says. */
  action: string;
  /**
   * For the few campaigns of one account: no date, and an order by status. The page of all campaigns has a filter
   * for that instead.
   */
  short?: boolean;
  footer?: React.ReactNode;
}

export function CampaignTable({ campaigns, sorting, onSortingChange, action, short, footer }: CampaignTableProps) {
  const sort = { sorting, onSortingChange };
  return (
    <TableContainer footer={footer}>
      <Table>
        <THead>
          <Tr>
            <Th className={short ? "lg:w-[367px]" : "lg:w-[261px]"}>Campaign</Th>
            {short ? (
              <SortTh column="open" {...sort} className="max-md:hidden lg:w-[126px]">
                Status
              </SortTh>
            ) : (
              <Th className="max-md:hidden lg:w-[126px]">Status</Th>
            )}
            <SortTh column="top" {...sort} className="lg:w-[146px]">
              Deposited
            </SortTh>
            <SortTh column="sent" {...sort} className="max-lg:hidden lg:w-[146px]">
              Sent to work
            </SortTh>
            <SortTh column="returned" {...sort} className="max-sm:hidden lg:w-[156px]">
              Profit returned
            </SortTh>
            <SortTh column="investors" {...sort} className={cn("max-sm:hidden", !short && "lg:w-[116px]")}>
              Investors
            </SortTh>
            {!short && (
              <SortTh column="recent" {...sort} className="max-lg:hidden">
                Created
              </SortTh>
            )}
            <Th aria-label={action} />
          </Tr>
        </THead>
        <TBody>
          {campaigns.map((c) => (
            <Tr key={c.address}>
              <CampaignCell campaign={c} />
              <Td className="max-md:hidden">{isOpen(c) ? "Open" : "Closed"}</Td>
              <Td>
                <Figure zero={c.totalDeposited === 0}>{fmtMoney(c.totalDeposited)}</Figure>
              </Td>
              <Td className="max-lg:hidden">
                <Figure zero={c.totalWithdrawn === 0}>{fmtMoney(c.totalWithdrawn)}</Figure>
              </Td>
              <Td className="max-sm:hidden">
                <Figure zero={!c.totalReturned}>
                  {c.totalReturned === undefined ? "—" : fmtMoney(c.totalReturned)}
                </Figure>
              </Td>
              <Td className="max-sm:hidden">
                <Figure zero={!c.believers}>{c.believers === undefined ? "—" : fmtNum(c.believers)}</Figure>
              </Td>
              {!short && <Td className="text-ink-subtle max-lg:hidden">{fmtDate(c.createdAt)}</Td>}
              <Td className="w-0 text-right">
                <Button variant="secondary" asChild>
                  <Link href={`/campaign/${c.address}`} aria-label={`${action}: ${c.name}`}>
                    {action}
                  </Link>
                </Button>
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}
