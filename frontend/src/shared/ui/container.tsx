import { cn } from "@/shared/lib/cn";

/** The width of every page: 1200px of content. */
export function Container({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mx-auto w-full max-w-[1248px] px-4 sm:px-6", className)} {...props} />;
}

/** A page that is not the landing: what is on it begins well below the header. */
export function Page({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <Container className={cn("pb-16 pt-6 sm:pt-10 md:pt-20 lg:pb-[115px] lg:pt-[126px]", className)} {...props} />;
}

export function PageTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h1
      className={cn("text-[30px] leading-[34px] tracking-[-0.025em] text-ink [overflow-wrap:anywhere] min-[390px]:text-[34px] min-[390px]:leading-[38px] sm:text-title", className)}
      {...props}
    />
  );
}
