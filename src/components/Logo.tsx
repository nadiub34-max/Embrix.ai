import { useId } from 'react';

export function PakMindLogo({ size = 28 }: { size?: number }) {
  const gradId = useId();
  const ringId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1B6E5C" />
          <stop offset="55%" stopColor="#10493D" />
          <stop offset="100%" stopColor="#092922" />
        </linearGradient>
        <linearGradient id={ringId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#66C7AE" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#1A5C4D" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="10" fill={`url(#${gradId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="9.25"
        stroke={`url(#${ringId})`}
        strokeWidth="1.25"
      />
      <path
        d="M12 22.5V9.5H17.1C19.5 9.5 21 10.9 21 13.1C21 15.3 19.5 16.7 17.1 16.7H12"
        stroke="#ECF9F5"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20.6" cy="21" r="1.7" fill="#6ED3B9" />
    </svg>
  );
}

// Keep alias for any legacy references
export const EmbrixLogo = PakMindLogo;

export function GeminiMark({ size = 14 }: { size?: number }) {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#72D0B7" />
          <stop offset="100%" stopColor="#1D7D69" />
        </linearGradient>
      </defs>
      <path
        d="M12 2C12.35 7.45 16.55 11.65 22 12C16.55 12.35 12.35 16.55 12 22C11.65 16.55 7.45 12.35 2 12C7.45 11.65 11.65 7.45 12 2Z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
}
