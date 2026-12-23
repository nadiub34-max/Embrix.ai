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
          <stop offset="0%" stopColor="#00C878" />
          <stop offset="58%" stopColor="#009459" />
          <stop offset="100%" stopColor="#043A24" />
        </linearGradient>
        <linearGradient id={ringId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#94FFD2" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#00C878" stopOpacity="0.16" />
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
        stroke="#F2FFF9"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20.6" cy="21" r="1.8" fill="#B5FFE0" />
    </svg>
  );
}

// Keep alias for any legacy references
export const EmbrixLogo = PakMindLogo;
