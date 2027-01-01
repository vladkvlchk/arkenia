"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Page } from "@/shared/ui";
import { CampaignPreview } from "@/entities/campaign";
import { TransactionDialog, useTransaction } from "@/entities/transaction";
import { BasicsStep, isNamed } from "@/features/create/basics-step";
import { CoverStep } from "@/features/create/cover-step";
import { Created } from "@/features/create/created";
import { CreationPaused } from "@/features/create/creation-paused";
import { ReviewStep } from "@/features/create/review-step";
import { useCreation, type NewCampaign } from "@/features/create/use-creation";
import { coverUrl, type CoverImage } from "@/lib/details";
import { useIsCreationPaused } from "@/lib/hooks/campaign";

type StepName = "basics" | "cover" | "review" | "done";

export default function CreatePage() {
  // The address is not known while the page is being built. Without one it begins at the beginning, as it mostly does.
  return (
    <Suspense fallback={<CreateCampaign asked={null} />}>
      <FromAddress />
    </Suspense>
  );
}

/** The step stands in the address, so that "back" in the browser leads to the step before, and not out of the form. */
function FromAddress() {
  return <CreateCampaign asked={useSearchParams().get("step")} />;
}

function CreateCampaign({ asked }: { asked: string | null }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [cover, setCover] = useState<CoverImage>();
  const [created, setCreated] = useState<NewCampaign>();

  // What was typed is gone after a reload, and the address is not. The form then begins at the beginning.
  const step: StepName =
    asked === "done" && created ? "done" : (asked === "cover" || asked === "review") && isNamed(name) ? asked : "basics";

  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current !== step) title.current?.focus();
    shown.current = step;
  }, [step]);

  // The network may take a while, and nobody who has left for another page wants to be pulled away.
  const stillHere = useRef(false);
  useEffect(() => {
    stillHere.current = true;
    return () => void (stillHere.current = false);
  }, []);

  const go = (to: StepName) => window.history.pushState(null, "", to === "basics" ? "/create" : `/create?step=${to}`);

  const isPaused = useIsCreationPaused();
  const tx = useTransaction();
  const creation = useCreation((campaign) => {
    if (!stillHere.current) return;
    setCreated(campaign);
    // The next campaign is another one.
    setName("");
    setDescription("");
    setCover(undefined);
    window.history.replaceState(null, "", "/create?step=done");
  });

  return (
    <Page>
      {step === "done" && created ? (
        <Created ref={title} campaign={created} />
      ) : isPaused ? (
        <CreationPaused />
      ) : (
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_378px] xl:gap-[81px]">
          {step === "review" ? (
            <ReviewStep
              ref={title}
              name={name.trim()}
              description={description.trim()}
              cover={cover}
              onEditBasics={() => go("basics")}
              onEditCover={() => go("cover")}
              onCreate={() => tx.start(creation(name.trim(), description.trim(), cover))}
            />
          ) : step === "cover" ? (
            <CoverStep
              ref={title}
              cover={cover}
              onCoverChange={setCover}
              onBack={() => go("basics")}
              onNext={() => go("review")}
            />
          ) : (
            <BasicsStep
              ref={title}
              name={name}
              onNameChange={setName}
              description={description}
              onDescriptionChange={setDescription}
              onNext={() => go("cover")}
            />
          )}
          <section className="w-full max-w-[378px]">
            <h2 className="font-sans text-base font-normal leading-6 text-ink-subtle">Preview</h2>
            <div className="mt-[13px]">
              <CampaignPreview name={name.trim()} description={description.trim()} coverUrl={cover && coverUrl(cover)} />
            </div>
          </section>
        </div>
      )}
      <TransactionDialog tx={tx} title="Create campaign" steps={[]} />
    </Page>
  );
}
