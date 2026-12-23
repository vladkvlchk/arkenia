"use client";

import { forwardRef, useRef, useState } from "react";
import { Button, Field, Input, Textarea } from "@/shared/ui";
import { DESCRIPTION_LENGTH, NAME_LENGTH, NAME_MINIMUM } from "@/features/details/limits";
import { StepCard } from "./step-card";

interface BasicsStepProps {
  name: string;
  onNameChange: (name: string) => void;
  description: string;
  onDescriptionChange: (description: string) => void;
  onNext: () => void;
}

export const isNamed = (name: string) => name.trim().length >= NAME_MINIMUM;

export const BasicsStep = forwardRef<HTMLHeadingElement, BasicsStepProps>(
  ({ name, onNameChange, description, onDescriptionChange, onNext }, ref) => {
    const field = useRef<HTMLInputElement>(null);
    /** Nobody is told off for a name that they are still typing. */
    const [tried, setTried] = useState(false);
    const error = tried && !isNamed(name) ? `Use at least ${NAME_MINIMUM} characters.` : undefined;

    function submit(e: React.FormEvent) {
      e.preventDefault();
      if (isNamed(name)) return onNext();
      setTried(true);
      field.current?.focus();
    }

    return (
      <form noValidate onSubmit={submit} className="min-w-0">
        <StepCard
          ref={ref}
          number={1}
          title="Name your campaign"
          text="Investors see the name and description on the campaign list and on its page."
          next={
            <Button type="submit" variant="secondary">
              Next: Cover
            </Button>
          }
        >
          <div className="space-y-8 [&_label]:text-ink">
            <Field
              label="Campaign name"
              htmlFor="campaign-name"
              error={error}
              hint="You can change it later from the campaign page."
            >
              <Input
                ref={field}
                id="campaign-name"
                aria-invalid={!!error}
                aria-describedby={error && "campaign-name-error"}
                value={name}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder="e.g. Aurora Compute"
                className="sm:text-sm"
                maxLength={NAME_LENGTH}
                autoComplete="off"
              />
            </Field>
            <Field
              label="Short description"
              labelEnd={`${description.length} / ${DESCRIPTION_LENGTH}`}
              htmlFor="campaign-description"
              hint="Shown on the campaign card. One or two sentences work best."
            >
              <Textarea
                id="campaign-description"
                value={description}
                onChange={(e) => onDescriptionChange(e.target.value)}
                placeholder="What will the pool fund, and how will returns come back?"
                className="sm:text-sm sm:leading-[25px]"
                maxLength={DESCRIPTION_LENGTH}
              />
            </Field>
          </div>
        </StepCard>
      </form>
    );
  }
);
BasicsStep.displayName = "BasicsStep";
