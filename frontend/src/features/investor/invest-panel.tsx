"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui";
import { DepositTicket } from "./deposit-ticket";
import { RefundTicket } from "./refund-ticket";

interface InvestPanelProps {
  address: `0x${string}`;
  campaignName: string;
  refundable?: number;
  closed: boolean;
  /** The ticket for shares, from the premarket. */
  sell: React.ReactNode;
}

/** Everything an investor can do with money here: put it in, take it back, sell what it has become. */
export function InvestPanel({ sell, ...ticket }: InvestPanelProps) {
  return (
    <Tabs defaultValue="deposit">
      <TabsList variant="segmented" className="flex">
        <TabsTrigger value="deposit" className="flex-1">
          Deposit
        </TabsTrigger>
        <TabsTrigger value="refund" className="flex-1">
          Refund
        </TabsTrigger>
        <TabsTrigger value="sell" className="flex-1">
          Sell
        </TabsTrigger>
      </TabsList>
      <TabsContent value="deposit" className="mt-4">
        <DepositTicket {...ticket} />
      </TabsContent>
      <TabsContent value="refund" className="mt-4">
        <RefundTicket {...ticket} />
      </TabsContent>
      <TabsContent value="sell" className="mt-4">
        {sell}
      </TabsContent>
    </Tabs>
  );
}
