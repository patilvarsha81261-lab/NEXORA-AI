interface NexoraLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}

export function NexoraLogo({ size = 'md', showWordmark = true }: NexoraLogoProps) {
  const iconSize = size === 'sm' ? 24 : size === 'lg' ? 42 : 30;
  const wordmarkClass =
    size === 'sm'
      ? 'text-lg tracking-[0.14em]'
      : size === 'lg'
        ? 'text-4xl sm:text-5xl tracking-[0.16em]'
        : 'text-[1.32rem] tracking-[0.14em]';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="nexoraGold" x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E5CDA4" />
            <stop offset="100%" stopColor="#C6A66B" />
          </linearGradient>
        </defs>
        <path
          d="M20 3L35 11.5V28.5L20 37L5 28.5V11.5L20 3Z"
          stroke="url(#nexoraGold)"
          strokeWidth="1.6"
          fill="rgba(229,205,164,0.06)"
        />
        <path
          d="M14 27V13L26 27V13"
          stroke="url(#nexoraGold)"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && (
        <span
          className={`font-[var(--font-display)] font-semibold text-[#F0EEE9] whitespace-nowrap shrink-0 leading-none ${wordmarkClass}`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          NEXORA <span className="text-[#E5CDA4]">AI</span>
        </span>
      )}
    </div>
  );
}
