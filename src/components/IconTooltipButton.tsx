"use client";

import React, { useEffect, useRef, useState } from "react";

interface IconTooltipButtonProps {
  tooltip: string;
  ariaLabel?: string;
  onClick: () => void;
  className?: string;
  badge?: number;
  pulseDot?: boolean;
  align?: "left" | "center" | "right";
  children: React.ReactNode;
}

/**
 * Icon-only navigation button with a crisp tooltip that appears on:
 * - Hover / keyboard focus (desktop)
 * - Press-and-hold (~300ms) on touch or mouse (mobile & desktop)
 *
 * Holding to inspect the tooltip suppresses accidental click navigation on release.
 */
export function IconTooltipButton({
  tooltip,
  ariaLabel,
  onClick,
  className = "",
  badge,
  pulseDot = false,
  align = "center",
  children,
}: IconTooltipButtonProps) {
  const [holdVisible, setHoldVisible] = useState(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didHoldRef = useRef(false);

  const clearTimers = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const handlePointerDown = () => {
    clearTimers();
    didHoldRef.current = false;
    holdTimerRef.current = setTimeout(() => {
      didHoldRef.current = true;
      setHoldVisible(true);
    }, 280);
  };

  const handlePointerRelease = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (didHoldRef.current) {
      hideTimerRef.current = setTimeout(() => {
        setHoldVisible(false);
      }, 1400);
    }
  };

  const handleClick = () => {
    if (didHoldRef.current) {
      didHoldRef.current = false;
      return;
    }
    setHoldVisible(false);
    onClick();
  };

  const alignClass =
    align === "left"
      ? "left-0"
      : align === "right"
        ? "right-0"
        : "left-1/2 -translate-x-1/2";

  return (
    <div className="group relative inline-flex">
      <button
        type="button"
        title={tooltip}
        aria-label={ariaLabel || tooltip}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
        onPointerLeave={() => {
          if (holdTimerRef.current) {
            clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
          }
          if (!didHoldRef.current) setHoldVisible(false);
        }}
        onContextMenu={(e) => {
          // Prevent native long-press menu on mobile when holding to inspect tooltip
          e.preventDefault();
        }}
        onClick={handleClick}
        className={className}
      >
        {children}
        {badge !== undefined && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-bold text-slate-950">
            {badge}
          </span>
        )}
        {pulseDot && (
          <span className="absolute top-1.5 right-1.5 h-2 w-2 animate-pulse rounded-full bg-cyan-300" />
        )}
      </button>

      <span
        role="tooltip"
        className={`pointer-events-none absolute top-full z-50 mt-2 whitespace-nowrap rounded-lg border border-white/15 bg-[#151b2b] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xl transition-opacity duration-150 ${alignClass} ${
          holdVisible
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
        }`}
      >
        {tooltip}
      </span>
    </div>
  );
}
