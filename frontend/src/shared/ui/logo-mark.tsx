/**
 * The mark: an arch of two lines that reads as an A. It is the product in one letter: both lines start on the left,
 * with the creator who raised the money, and come down apart on the right, to the people it is returned to.
 * Drawn for this size, with every stem on whole pixels of a retina screen. A tab has its own: app/icon.svg.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 50 60" width="25" height="30" fill="currentColor" aria-hidden className={className}>
      <path d="M0 60V58L5 57V22.4C5 6.2 13.2 0 24.6 0C36.4 0 45 6.2 45 22.4V57L50 58V60H40V22.4C40 9.1 33.4 4 24.4 4C14.9 4 8 9.1 8 22.4V60Z" />
      <path d="M12 39V22.4C12 12.3 16.9 8.5 23.6 8.5C30.8 8.5 36 12.3 36 22.4V60H31V22.4C31 15.2 27.8 12.5 23.4 12.5C18.5 12.5 15 15.2 15 22.4V36H26V39Z" />
    </svg>
  );
}
