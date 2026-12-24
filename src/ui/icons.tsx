// One hand for every mark: a 24-unit grid, a 1.8 stroke, round ends. All are decorative, so words always sit beside them.

import type { ReactNode } from "react";

const icon = (paths: ReactNode, filled = false) =>
  function Icon({ size = 20, className }: { size?: number; className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        className={className}
        fill={filled ? "currentColor" : "none"}
        stroke={filled ? "none" : "currentColor"}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {paths}
      </svg>
    );
  };

export const Mic = icon(
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
  </>,
);
export const Square = icon(<rect x="6" y="6" width="12" height="12" rx="2" />, true);
export const Pen = icon(<path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19 4 20ZM14.5 6l3.5 3.5" />);
export const Sound = icon(<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3" />);
export const Camera = icon(
  <>
    <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2L9 4.8h6L16.5 7h2A1.5 1.5 0 0 1 20 8.500v9A1.5 1.5 0 0 1 18.500 19h-13A1.500 1.500 0 0 1 4 17.500v-9Z" />
    <circle cx="12" cy="13" r="3.300" />
  </>,
);
export const Printer = icon(
  <path d="M7 9V4h10v5M7 17H5.500A1.500 1.500 0 0 1 4 15.500v-5A1.500 1.500 0 0 1 5.500 9h13a1.500 1.500 0 0 1 1.500 1.500v5a1.500 1.500 0 0 1-1.500 1.500H17M7 14h10v6H7z" />,
);
export const Play = icon(<path d="M8 5.500v13a.6.6 0 0 0 .9.500l10.300-6.500a.6.6 0 0 0 0-1L8.900 5a.6.6 0 0 0-.9.500Z" />, true);
export const Tick = icon(<path d="M5 12.500l4.500 4.500L19 7" />);
export const Cross = icon(<path d="M6 6l12 12M18 6L6 18" />);
export const Plus = icon(<path d="M12 5v14M5 12h14" />);
export const Back = icon(<path d="M15 5l-7 7 7 7" />);
export const Undo = icon(<path d="M8 5L4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11h-3" />);
export const Bin = icon(<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 11v5M13.500 11v5" />);
export const Split = icon(<path d="M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4" />);

/** A stop is an eight-sided sign, an amber is a round question, so neither leans on colour. */
export const StopSign = icon(
  <>
    <path d="M8.200 3h7.600L21 8.200v7.600L15.800 21H8.200L3 15.800V8.200L8.200 3Z" />
    <path d="M12 7.500v5.500M12 16.300v.2" />
  </>,
);
export const Ask = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.500 9.600a2.600 2.600 0 1 1 3.700 2.400c-.8.400-1.200.9-1.200 1.800M12 16.700v.1" />
  </>,
);

// The four times of day on the patient's half.
export const Morning = icon(
  <path d="M3 18.500h18M6.500 18.500a5.500 5.500 0 0 1 11 0M12 5v4M10 7l2-2 2 2M4.500 11.500L6 13M19.500 11.500L18 13" />,
);
export const Noon = icon(
  <>
    <circle cx="12" cy="12" r="4.200" />
    <path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M18.400 5.600l-1.800 1.800M7.400 16.600l-1.800 1.800" />
  </>,
);
export const Evening = icon(
  <path d="M3 18.500h18M6.500 18.500a5.500 5.500 0 0 1 11 0M12 5v4M10 7l2 2 2-2M4.500 11.500L6 13M19.500 11.500L18 13" />,
);
export const Night = icon(<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10Z" />);

/** The sign printed at the head of every prescription. */
export function RxSign({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 36" className={className} aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="3.200" strokeLinecap="square" strokeLinejoin="round">
        <path d="M7 27V4h7.500a6.200 6.200 0 0 1 0 12.400H7M13.500 16.400L29 34" />
        <path d="M29 20L15.500 34" />
      </g>
    </svg>
  );
}
