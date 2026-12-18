import type { PendingDetails } from "@/lib/details";
import { truncateAddress } from "@/shared/lib/format";

export interface StatusText {
  tone: "info" | "warning";
  /** Ends with its own punctuation. */
  title: string;
  text: string;
  /** What the person can do about it. */
  action?: "sign" | "edit";
}

/** What to tell the creator about details that are not published yet. Nothing once they are. */
export function describe({ stage, problem, prompting, creator }: PendingDetails): StatusText | undefined {
  switch (stage) {
    case "signing":
      if (prompting) {
        return {
          tone: "info",
          title: "Confirm in your wallet.",
          text: "Sign the message to publish these details. It is free.",
          action: "sign",
        };
      }
      switch (problem) {
        case "wrong-wallet":
          return {
            tone: "warning",
            title: "This needs the campaign's own wallet.",
            text: `Connect ${truncateAddress(creator)}, the wallet that created this campaign. Then sign again.`,
            action: "sign",
          };
        case "expired":
          return {
            tone: "warning",
            title: "Please sign once more.",
            text: "The server could not be reached in time, and the first signature is too old now. Signing is free.",
            action: "sign",
          };
        case "text-rejected":
          return {
            tone: "warning",
            title: "The name or description was not accepted.",
            text: "Change it and publish again.",
            action: "edit",
          };
        default:
          return {
            tone: "warning",
            title: "Only you can see these details.",
            text: "Sign a message in your wallet to publish them. It is free.",
            action: "sign",
          };
      }

    case "saving":
      switch (problem) {
        case "unreachable":
          return {
            tone: "warning",
            title: "Our server does not answer.",
            text: "The details are safe in this browser. They will be published when the server is back.",
          };
        case "too-many":
          return {
            tone: "warning",
            title: "Too many changes today.",
            text: "The details are safe in this browser. They will be published within a day.",
          };
        default:
          return {
            tone: "info",
            title: "Publishing the name and description…",
            text: "This takes a few seconds. You can leave this page.",
          };
      }

    case "cover":
      switch (problem) {
        case "cover-rejected":
          return {
            tone: "warning",
            title: "The image was not accepted.",
            text: "The name and description are public. Choose another image.",
            action: "edit",
          };
        case "storage-off":
          return {
            tone: "warning",
            title: "The cover is waiting.",
            text: "The name and description are public. Our image storage is off right now, so the image stays in this browser and will be sent when storage is back.",
          };
        case "unreachable":
          return {
            tone: "warning",
            title: "The cover is waiting.",
            text: "The name and description are public. Our server does not answer, so the image stays in this browser and will be sent when the server is back.",
          };
        default:
          return {
            tone: "info",
            title: "Publishing the cover…",
            text: "The name and description are already public. You can leave this page.",
          };
      }

    default:
      return undefined;
  }
}
