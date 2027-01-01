import { cn } from "@/shared/lib/cn";

/**
 * The icons of the design, drawn after its UI kit: 16 by 16, lines of 1.5 with square ends. They are for
 * decoration: whatever an icon stands for is also said in words, or in the label of its button.
 */
export type Icon = (props: React.SVGProps<SVGSVGElement>) => React.ReactElement;

function icon(shape: React.ReactNode): Icon {
  return function Icon({ className, ...props }) {
    return (
      <svg
        viewBox="0 0 16 16"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        aria-hidden
        className={cn("shrink-0", className)}
        {...props}
      >
        {shape}
      </svg>
    );
  };
}

/** A dot of a drawing whose other parts are lines. */
const dot = (cx: number, cy: number, r = 1) => <circle key={cx} cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;

export const ChevronDown = icon(<path d="M2.53 5.03 8 10.5l5.47-5.47" />);
export const ChevronUp = icon(<path d="M13.47 10.97 8 5.5l-5.47 5.47" />);
export const ChevronRight = icon(<path d="M5.03 2.53 10.5 8l-5.47 5.47" />);
export const ChevronUpDown = icon(<path d="M4.53 6.22 8 2.75l3.47 3.47M4.53 9.78 8 13.25l3.47-3.47" />);
export const ArrowLeft = icon(<path d="M7.47 2.28 1.75 8l5.72 5.72M2 8h13" />);
export const ArrowUpRight = icon(<path d="M5 2.75h8.25V11M13 3 2.28 13.72" />);
export const Check = icon(<path d="m.97 9.47 3.32 3.32a1 1 0 0 0 1.42 0l9.32-9.26" />);
export const Plus = icon(<path d="M8 1v13M1.5 7.5h13" />);
export const Cross = icon(<path d="m2.53 2.53 10.94 10.94m0-10.94L2.53 13.47" />);
export const Rows = icon(<path d="M1 2.75h14M1 8h14M1 13.25h14" />);
export const Grid = icon(
  <path d="M2.15 1.75h3.7a.4.4 0 0 1 .4.4v3.7a.4.4 0 0 1-.4.4h-3.7a.4.4 0 0 1-.4-.4v-3.7a.4.4 0 0 1 .4-.4zm8 0h3.7a.4.4 0 0 1 .4.4v3.7a.4.4 0 0 1-.4.4h-3.7a.4.4 0 0 1-.4-.4v-3.7a.4.4 0 0 1 .4-.4zm-8 8h3.7a.4.4 0 0 1 .4.4v3.7a.4.4 0 0 1-.4.4h-3.7a.4.4 0 0 1-.4-.4v-3.7a.4.4 0 0 1 .4-.4zm8 0h3.7a.4.4 0 0 1 .4.4v3.7a.4.4 0 0 1-.4.4h-3.7a.4.4 0 0 1-.4-.4v-3.7a.4.4 0 0 1 .4-.4z" />
);
export const Search = icon(
  <>
    <circle cx="6.5" cy="6.5" r="5.75" />
    <path d="m10.6 10.6 4.37 4.37" />
  </>
);
export const Copy = icon(
  <>
    <path d="M9.25 3v-.75a1 1 0 0 0-1-1h-5.5a1 1 0 0 0-1 1v7.5a1 1 0 0 0 1 1H4.5" />
    <rect x="6.75" y="5.25" width="7.5" height="9.5" rx="1" />
  </>
);
export const External = icon(
  <path d="M6.5 1.75H2.75a1 1 0 0 0-1 1v10.5a1 1 0 0 0 1 1h10.5a1 1 0 0 0 1-1V9.5M9 1.75h5.25V7M14 2 7.53 8.47" />
);
export const Info = icon(
  <>
    <circle cx="8" cy="8" r="7.25" />
    <path d="M6.25 7.75H8v4.5" />
    {dot(8, 5)}
  </>
);
export const Warning = icon(
  <>
    <path d="M7.4 1.25h1.2a.75.75 0 0 1 .67.42l5.55 11.3a.9.9 0 0 1-.8 1.28H1.98a.9.9 0 0 1-.8-1.28l5.55-11.3a.75.75 0 0 1 .67-.42zM8 4.75v4" />
    {dot(8, 11)}
  </>
);
export const CheckCircle = icon(
  <>
    <circle cx="8" cy="8" r="7.25" />
    <path d="m4.53 8.47 2 2 4.94-4.94" />
  </>
);
export const CrossCircle = icon(
  <>
    <circle cx="8" cy="8" r="7.25" />
    <path d="m5.03 5.03 5.94 5.94m0-5.94-5.94 5.94" />
  </>
);
export const Lock = icon(
  <>
    <path d="M5.25 6V4.5a2.75 2.75 0 0 1 5.5 0V6" />
    <path strokeLinejoin="miter" d="M2.75 6.75h10.5v5.5a2 2 0 0 1-2 2h-6.5a2 2 0 0 1-2-2z" />
  </>
);
export const Key = icon(
  <>
    <path strokeLinejoin="miter" d="M6 6.6.75 11.2v4.05h5V13H8V9.9h1.1A4.7 4.7 0 1 0 6 6.6z" />
    {dot(10.5, 5.5)}
  </>
);
export const Shield = icon(
  <path
    strokeLinejoin="miter"
    d="M8 .3C7.7 2 6.4 2.8 2.75 3.5v6.4c0 2.4 2 3.7 5.25 5.2 3.25-1.5 5.25-2.8 5.25-5.2V3.5C9.6 2.8 8.3 2 8 .3z"
  />
);
/** Full with `fill="currentColor"`. */
export const Heart = icon(
  <path
    strokeLinejoin="miter"
    d="m8 3.06-.52-.53a3.94 3.94 0 0 0-5.57 5.57L8 14.2l6.09-6.1a3.94 3.94 0 0 0-5.57-5.57z"
  />
);
export const Smile = icon(
  <>
    <circle cx="8" cy="8" r="7.25" />
    {dot(5.75, 6.75)}
    {dot(10.25, 6.75)}
    <path d="M4.9 10.1C5.5 11.3 6.7 12 8 12s2.5-.7 3.1-1.9" />
  </>
);
export const More = icon([2.5, 8, 13.5].map((x) => dot(x, 8, 1.5)));
export const Picture = icon(
  <>
    <path strokeLinejoin="miter" d="M.75 1.75h14.5v11a1.5 1.5 0 0 1-1.5 1.5H2.25a1.5 1.5 0 0 1-1.5-1.5z" />
    <path d="m1 10.75 2.5-2.5h3.45L11 4.5l4 4M6.95 8.25l2.6 2.6" />
  </>
);
export const Display = icon(
  <>
    <rect x=".75" y="1.75" width="14.5" height="9" rx=".4" />
    <path d="M8 11v4.25m-2.5 0h5" />
  </>
);
export const Moon = icon(
  <>
    <path strokeLinejoin="bevel" d="M6.3 1.4a6.8 6.8 0 1 0 7.6 9.1A6.6 6.6 0 0 1 6.3 1.4z" />
    <path d="M12.5 1v5M10 3.5h5" />
  </>
);
export const Sun = icon(
  <>
    <circle cx="8" cy="8" r="3.25" />
    <path d="M8 0v2.75m0 10.5V16M0 8h2.75m10.5 0H16M2.87 2.87l1.5 1.5m7.26 7.26 1.5 1.5m0-10.26-1.5 1.5m-7.26 7.26-1.5 1.5" />
  </>
);
export const Power = icon(<path d="M8 0v8.75M4.3 3a6.25 6.25 0 1 0 7.4 0" />);

const ticks = icon(
  Array.from({ length: 10 }, (_, i) => (
    <path key={i} d="M8 0v4" opacity={(i + 1) / 10} transform={`rotate(${(i + 1) * 36} 8 8)`} />
  ))
);

/** Turns in ten steps, one for each of its ticks. */
export const Spinner: Icon = ({ className, ...props }) =>
  ticks({ className: cn("animate-[spin_1s_steps(10)_infinite]", className), ...props });
