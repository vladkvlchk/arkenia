import Link from "next/link";
import { PageTitle } from "./container";
import { Stats } from "./stat";

interface PageHeaderProps {
  /** A square of 77px, 56px on a phone. */
  picture: React.ReactNode;
  title: string;
  /** Right after the title. */
  titleEnd?: React.ReactNode;
  /** The figures that matter most, each a `Stat`. */
  stats?: React.ReactNode;
  /** The quiet line under the title. */
  children?: React.ReactNode;
}

/** The top of a page about one thing: a campaign, its market, a person. The figures go below a title that needs the room. */
export function PageHeader({ picture, title, titleEnd, stats, children }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-12 gap-y-8">
      <div className="flex min-w-0 max-w-full grow gap-4 sm:gap-7">
        {picture}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:gap-x-[18px]">
            <PageTitle className="min-w-0">{title}</PageTitle>
            {titleEnd}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-ink-subtle sm:mt-1">{children}</div>
        </div>
      </div>
      {stats && <Stats>{stats}</Stats>}
    </div>
  );
}

/** Where a page is. The last one is the page itself, and leads nowhere. */
export function Breadcrumbs({ path, current }: { path: { label: string; href: string }[]; current: string }) {
  return (
    <nav aria-label="Breadcrumbs">
      <ol className="flex flex-wrap gap-x-2 text-sm leading-5 text-ink-subtle">
        {path.map(({ label, href }) => (
          <li key={href} className="flex min-w-0 gap-2">
            <Link href={href} className="truncate transition-colors duration-150 hover:text-ink">
              {label}
            </Link>
            <span aria-hidden className="text-ink-faint">
              /
            </span>
          </li>
        ))}
        <li aria-current="page" className="text-ink">
          {current}
        </li>
      </ol>
    </nav>
  );
}
