import type { InputHTMLAttributes, ReactNode } from "react";
import { Icon } from "./icons";
import s from "./Checkbox.module.css";

export function Checkbox({ children, className, ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "children"> & { children?: ReactNode }) {
  return (
    <label className={[s.label, className].filter(Boolean).join(" ")}>
      <span className={s.control}>
        <input type="checkbox" {...input} />
        <span className={s.face} aria-hidden="true"><Icon name="check" size={12} strokeWidth={2.8} /></span>
      </span>
      {children}
    </label>
  );
}
