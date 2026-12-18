import { cn } from "@/shared/lib/cn";
import { Container } from "@/shared/ui";

/** The landing is a little wider than the app: 1200px of content. */
export function HomeContainer({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <Container className={cn("max-w-[1248px]", className)} {...props} />;
}

/** The size of every headline here. Section headings are as large as the first one. */
export const HEADING = "text-balance text-[34px] leading-[1.1] tracking-[-0.016em] text-ink sm:text-5xl sm:leading-[1.1]";
