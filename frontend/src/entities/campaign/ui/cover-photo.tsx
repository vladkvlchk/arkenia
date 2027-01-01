import { cn } from "@/shared/lib/cn";

interface CoverPhotoProps {
  src: string;
  alt?: string;
  onError?: () => void;
  /** Its size and its place. */
  className?: string;
}

/**
 * A cover in two paints: what is dark in the photograph takes one, what is light the other. People upload any picture
 * they like, and all of them stay inside the palette this way.
 */
export function CoverPhoto({ src, alt = "", onError, className }: CoverPhotoProps) {
  return (
    <span className={cn("relative isolate block shrink-0 overflow-hidden", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={onError}
        className="absolute inset-0 h-full w-full object-cover grayscale"
      />
      <span aria-hidden className="absolute inset-0 bg-tint-light mix-blend-multiply" />
      <span aria-hidden className="absolute inset-0 bg-tint-dark mix-blend-screen" />
    </span>
  );
}
