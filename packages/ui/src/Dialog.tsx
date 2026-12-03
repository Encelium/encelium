import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import s from "./Dialog.module.css";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Buttons for the footer. */
  actions?: ReactNode;
  /** "md" (default, 440px) for short questions; "lg" (600px) for forms. */
  size?: "md" | "lg";
}

const focusable = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({ open, onClose, title, children, actions, size = "md" }: DialogProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(open);
  const show = open || mounted;

  useEffect(() => {
    if (open) { setMounted(true); return; }
    if (!mounted) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setMounted(false); return; }
    const timer = setTimeout(() => setMounted(false), 170);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  // Move focus in on open, give it back on close.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>(focusable);
    (first ?? panel.current)?.focus();
    return () => previous?.focus?.();
  }, [open]);

  if (!show || typeof document === "undefined") return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !panel.current) return;
    const items = Array.from(panel.current.querySelectorAll<HTMLElement>(focusable));
    const first = items[0], last = items[items.length - 1];
    if (!first || !last) { e.preventDefault(); return; }
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return createPortal(
    <div className={s.overlay} data-closing={!open ? "" : undefined} inert={!open}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={onKeyDown}>
      <div ref={panel} className={[s.panel, size === "lg" ? s.lg : ""].filter(Boolean).join(" ")} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <h2 id={titleId} className={s.title} dir="auto">{title}</h2>
        <div className={s.body} dir="auto">{children}</div>
        {actions && <div className={s.actions}>{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}
