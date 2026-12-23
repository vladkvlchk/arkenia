"use client";

import { Section, Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui";
import type { Campaign, Cohort } from "@/entities/campaign";
import { CloseDeposits } from "./close-deposits";
import { ReturnTicket } from "./return-ticket";
import { SendTicket } from "./send-ticket";

interface ManagePanelProps {
  campaign: Campaign;
  rounds: Cohort[];
  /** Beside the title, for what is not about money. */
  edit?: React.ReactNode;
}

/** What only the creator of a campaign can do. The contract refuses it to everybody else. */
export function ManagePanel({ campaign, rounds, edit }: ManagePanelProps) {
  return (
    <Section title="Manage campaign" end={edit}>
      <Tabs defaultValue="send">
        <TabsList variant="segmented" className="flex">
          <TabsTrigger value="send" className="flex-1">
            Send to work
          </TabsTrigger>
          <TabsTrigger value="return" className="flex-1">
            Return funds
          </TabsTrigger>
        </TabsList>
        <TabsContent value="send" className="mt-4">
          <SendTicket campaign={campaign} />
        </TabsContent>
        <TabsContent value="return" className="mt-4">
          <ReturnTicket campaign={campaign} rounds={rounds} />
        </TabsContent>
      </Tabs>
      <CloseDeposits address={campaign.address} campaignName={campaign.name} closed={campaign.poolClosed} />
    </Section>
  );
}
