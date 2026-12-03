import { createContext, useContext, useState, type MouseEvent, type ReactNode } from "react";
import { MenuPopup, type MenuAnchor, type MenuItem } from "@encelium/ui";
import { bridge } from "./bridge";
import type { Strings } from "./i18n";

type OpenMenu = (event: MouseEvent<HTMLElement>, label: string, items: MenuItem[]) => void;
const ContextMenu = createContext<OpenMenu>(() => {});

export function useContextMenu() { return useContext(ContextMenu); }

export async function copyText(text: string) {
  if (bridge.copyText) await bridge.copyText(text);
  else await navigator.clipboard.writeText(text);
}

export function ContextMenus({ t, children }: { t: Strings; children: ReactNode }) {
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; label: string; items: MenuItem[]; trigger: HTMLElement | null; open: boolean } | null>(null);
  const dismiss = () => setMenu((current) => current?.open ? { ...current, open: false } : current);
  const open: OpenMenu = (event, label, items) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    if (event.target.closest("textarea, input, select, [contenteditable]")) { dismiss(); return; }
    const selection = window.getSelection();
    const text = selection?.toString();
    if (text && selection?.containsNode(event.target, true)) {
      items = [{ label: t.context.copySelection, icon: "copy", onSelect: () => { void copyText(text).catch(() => {}); } }, ...items];
    }
    if (!items.length) return;
    event.preventDefault();
    event.stopPropagation();
    const trigger = event.target.closest<HTMLElement>("button, a[href], [tabindex]") ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const keyboard = event.clientX === 0 && event.clientY === 0;
    const rect = (keyboard && trigger ? trigger : event.currentTarget).getBoundingClientRect();
    const x = keyboard ? (document.dir === "rtl" ? rect.right : rect.left) : event.clientX;
    const y = keyboard ? rect.bottom : event.clientY;
    setMenu({ anchor: { x, y, above: keyboard ? rect.top : y }, label, items, trigger, open: true });
  };

  return (
    <ContextMenu.Provider value={open}>
      {children}
      {menu && <MenuPopup {...menu} onClose={dismiss}
        onExited={() => setMenu((current) => current?.anchor === menu.anchor && !current.open ? null : current)} />}
    </ContextMenu.Provider>
  );
}
