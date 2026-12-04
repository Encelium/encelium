import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./icons";
import s from "./Menu.module.css";

export interface MenuItem {
  label: string;
  icon?: IconName;
  /** Shown in red, e.g. Delete. */
  danger?: boolean;
  onSelect: () => void;
}

export interface MenuProps {
  /** Names the trigger button for screen readers, e.g. "More for: Bakery site". */
  label: string;
  items: MenuItem[];
  className?: string;
  /** Called when the menu opens or closes (e.g. to keep the row highlighted). */
  onOpenChange?: (open: boolean) => void;
  ref?: Ref<{ openAt: (x: number, y: number) => void }>;
}

export interface MenuAnchor {
  x: number;
  y: number;
  above: number;
  alignRight?: boolean;
}

/** Fixed to the window so it can't be clipped by a scroll area or sliding panel. */
export function MenuPopup({ anchor, items, label, id, trigger, triggerToggles, open, onClose, onExited }: {
  anchor: MenuAnchor;
  items: MenuItem[];
  label: string;
  id?: string;
  trigger?: HTMLElement | null;
  triggerToggles?: boolean;
  open: boolean;
  onClose: () => void;
  onExited: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const exited = useRef(onExited);
  const motion = useRef<Animation | null>(null);
  close.current = onClose;
  exited.current = onExited;

  useLayoutEffect(() => () => motion.current?.cancel(), []);

  useLayoutEffect(() => {
    const el = list.current!;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!open) {
      // If dismissal interrupts the opening animation, keep its current shape and opacity.
      const style = getComputedStyle(el);
      const { opacity, transform, borderRadius } = style;
      motion.current?.cancel();
      if (reducedMotion) { exited.current(); return; }
      const fade = el.animate([
        { opacity, transform, borderRadius },
        { opacity: 0, transform, borderRadius },
      ], { duration: 170, easing: "ease-out", fill: "forwards" });
      motion.current = fade;
      void fade.finished.then(() => { if (motion.current === fade) exited.current(); }, () => {});
      return;
    }
    const inset = 8;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const rtl = getComputedStyle(el).direction === "rtl";
    const x = (anchor.alignRight ?? rtl) ? anchor.x - w : anchor.x;
    const upward = anchor.y + h > window.innerHeight - inset && anchor.above > window.innerHeight - anchor.y;
    const y = upward ? anchor.above - h : anchor.y;
    const left = Math.max(inset, Math.min(x, window.innerWidth - w - inset));
    const top = Math.max(inset, Math.min(y, window.innerHeight - h - inset));
    const originX = Math.max(0, Math.min(w, anchor.x - left));
    const originY = Math.max(0, Math.min(h, (upward ? anchor.above : anchor.y) - top));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.transformOrigin = `${originX}px ${originY}px`;
    motion.current?.cancel();
    if (!reducedMotion) {
      motion.current = el.animate([
        { opacity: 0, transform: "scale(.48)", borderRadius: "32px" },
        { opacity: .98, transform: "scale(.975)", offset: .82 },
        { opacity: 1, transform: "scale(1)" },
      ], { duration: 340, easing: "cubic-bezier(.26, .62, .26, 1)" });
    }
    el.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [anchor, open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = () => close.current();
    const outside = (e: Event) => {
      const path = e.composedPath();
      if (!path.includes(list.current!) && !(triggerToggles && trigger && path.includes(trigger))) dismiss();
    };
    const scrolled = (e: Event) => {
      if (!(e.target instanceof Node) || !list.current?.contains(e.target)) dismiss();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("click", outside, true);
    document.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("click", outside, true);
      document.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, [open, trigger, triggerToggles]);

  const finish = () => {
    onClose();
    trigger?.focus({ preventScroll: true });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const buttons = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    switch (e.key) {
      case "Escape": finish(); break;
      case "ArrowDown": buttons[(at + 1) % buttons.length]?.focus(); break;
      case "ArrowUp": buttons[(at - 1 + buttons.length) % buttons.length]?.focus(); break;
      case "Home": buttons[0]?.focus(); break;
      case "End": buttons.at(-1)?.focus(); break;
      case "Tab": finish(); return;
      default: return;
    }
    e.stopPropagation();
    e.preventDefault();
  };

  return createPortal(
    <div ref={list} id={id} role={open ? "menu" : undefined} aria-label={label} inert={!open}
      data-exiting={open ? undefined : ""} className={s.menu} onKeyDown={onKeyDown}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={[s.item, item.danger ? s.danger : ""].filter(Boolean).join(" ")}
          onClick={() => { finish(); item.onSelect(); }}
        >
          {item.icon && <Icon name={item.icon} size={16} />}
          <span>{item.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}

/** A "⋯" button that opens a short list of actions. Arrow keys move, Escape closes. */
export function Menu({ label, items, className, onOpenChange, ref }: MenuProps) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => { setOpen(false); onOpenChange?.(false); };
  const openMenu = (point?: { x: number; y: number }) => {
    const trigger = triggerRef.current!;
    const bounds = trigger.getBoundingClientRect();
    const rtl = getComputedStyle(trigger).direction === "rtl";
    setAnchor(point && (point.x || point.y) ? { ...point, above: point.y }
      : { x: rtl ? bounds.left : bounds.right, y: bounds.bottom + 4, above: bounds.top - 4, alignRight: !rtl });
    setOpen(true);
    onOpenChange?.(true);
  };
  useImperativeHandle(ref, () => ({ openAt: (x, y) => openMenu({ x, y }) }));

  return (
    <div className={[s.root, open ? s.open : "", className].filter(Boolean).join(" ")}>
      <button
        ref={triggerRef}
        type="button"
        className={s.trigger}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => open ? close() : openMenu()}
      >
        <Icon name="more" size={16} />
      </button>
      {anchor && <MenuPopup anchor={anchor} items={items} label={label} id={id} trigger={triggerRef.current} triggerToggles
        open={open} onClose={close} onExited={() => setAnchor((current) => current === anchor ? null : current)} />}
    </div>
  );
}
