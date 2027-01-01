import type { Metadata } from "next";
import { Viaduct } from "@/widgets/home";

export const metadata: Metadata = { title: "Link picture" };

/**
 * The original of app/opengraph-image.jpg, the picture that goes with a link to the site. After a change of the bridge or
 * of its colours, take it again: open this page in light colours in a window of 600 x 315 with two pixels for each
 * point, and save what you see.
 */
export default function LinkPicturePage() {
  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-bg">
      <Viaduct />
      <p className="mt-0.5 text-center font-serif text-[23px] leading-8 tracking-[-0.01em] text-ink">
        Pooled angel investing, refundable until deployed
      </p>
    </div>
  );
}
