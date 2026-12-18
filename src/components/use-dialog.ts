"use client";

import { useEffect, useRef } from "react";

import { wrapIndex } from "@/lib/focus";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behavior for a dialog or sheet that is mounted only while open.
 * Attach the returned ref to the dialog element (give it `tabIndex={-1}`). On
 * mount focus moves inside; Tab stays inside; Escape calls `onClose`; on unmount
 * focus returns to whatever had it before.
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const el = ref.current;
    // Nothing to do for a copy that CSS hides at this screen size.
    if (!el || el.getClientRects().length === 0) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const items = () => Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));
    (items()[0] ?? el).focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Stop here so an enclosing modal or the page's own Escape handler doesn't also fire.
        e.stopPropagation();
        close.current();
      } else if (e.key === "Tab") {
        const list = items();
        if (!list.length) return e.preventDefault();
        const at = list.indexOf(document.activeElement as HTMLElement);
        const next = wrapIndex(at, e.shiftKey ? -1 : 1, list.length);
        // Only take over at the ends, so the browser handles Tab between elements normally.
        if ((e.shiftKey && at <= 0) || (!e.shiftKey && at === list.length - 1)) {
          e.preventDefault();
          list[next].focus();
        }
      }
    };
    el.addEventListener("keydown", onKey);
    return () => {
      el.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return ref;
}
