"use client";

import { useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Smile } from "@/shared/ui/icons";

const EMOJI: [string, string][] = [
  ["👍", "Thumbs up"],
  ["👎", "Thumbs down"],
  ["👏", "Clapping"],
  ["🙏", "Thank you"],
  ["🤝", "Handshake"],
  ["💪", "Strong"],
  ["👀", "Looking"],
  ["🔥", "Fire"],
  ["🚀", "Rocket"],
  ["🎉", "Party"],
  ["❤️", "Heart"],
  ["💯", "Hundred"],
  ["🙂", "Smile"],
  ["😂", "Laughing"],
  ["😍", "In love"],
  ["🤔", "Thinking"],
  ["😮", "Surprised"],
  ["😢", "Sad"],
  ["📈", "Going up"],
  ["📉", "Going down"],
  ["💰", "Money"],
  ["✅", "Done"],
  ["❓", "Question"],
  ["💡", "Idea"],
];

interface EmojiPickerProps {
  onPick: (emoji: string) => void;
  /** After one was picked, when the keyboard belongs to the text again. */
  onPicked: () => void;
}

/** For computers. A phone has these on its keyboard. */
export function EmojiPicker({ onPick, onPicked }: EmojiPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const hasPicked = useRef(false);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        aria-label="Add an emoji"
        className="-m-1 shrink-0 rounded-sm p-1 text-ink-subtle transition-colors duration-150 hover:text-ink"
      >
        <Smile />
      </PopoverTrigger>
      <PopoverContent
        aria-label="Emoji"
        className="grid w-auto grid-cols-6 gap-0.5 rounded-lg border border-line p-1.5"
        onCloseAutoFocus={(e) => {
          if (!hasPicked.current) return;
          hasPicked.current = false;
          e.preventDefault();
          onPicked();
        }}
      >
        {EMOJI.map(([emoji, name]) => (
          <button
            key={emoji}
            type="button"
            aria-label={name}
            title={name}
            onClick={() => {
              hasPicked.current = true;
              onPick(emoji);
              setIsOpen(false);
            }}
            className="grid h-9 w-9 place-items-center rounded-md text-lg transition-colors duration-150 hover:bg-surface-2"
          >
            {emoji}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
