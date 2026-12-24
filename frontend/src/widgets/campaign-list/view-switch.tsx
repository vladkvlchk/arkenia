"use client";

import { Tabs, TabsList, TabsTrigger } from "@/shared/ui";
import { Grid, Rows } from "@/shared/ui/icons";
import type { CampaignView } from "./list-state";

const VIEWS = [
  { value: "cards", label: "Cards", Icon: Grid },
  { value: "table", label: "Table", Icon: Rows },
] as const;

interface ViewSwitchProps {
  value: CampaignView;
  onChange: (view: CampaignView) => void;
}

/** Cards are for browsing, the table is for comparing. */
export function ViewSwitch({ value, onChange }: ViewSwitchProps) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as CampaignView)}>
      <TabsList variant="segmented" aria-label="List view">
        {VIEWS.map(({ value, label, Icon }) => (
          <TabsTrigger key={value} value={value} aria-label={label} title={label} className="grid w-7 place-items-center px-0 text-ink">
            <Icon />
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
