"use client";

import { useId } from "react";

import { useDialog } from "./use-dialog";

/**
 * A modal dialog over a dimmed backdrop. Mount it only while open. It moves
 * focus in, traps Tab, closes on Escape or a backdrop click, and gives focus
 * back to the opener. Pass `labelledBy` (an id inside the children) or `label`.
 */
export function Modal({
  onClose,
  label,
  labelledBy,
  overlayClassName = "",
  className = "",
  children,
}: {
  onClose: () => void;
  label?: string;
  labelledBy?: string;
  overlayClassName?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div className={`fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 ${overlayClassName}`} onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={className}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

/** A stable heading id for `Modal`'s `labelledBy`. */
export function useTitleId() {
  return `modal-title-${useId()}`;
}
