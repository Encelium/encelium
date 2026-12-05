import { Checkbox } from "@encelium/ui";
import type { Strings } from "./i18n";
import { bridge, type Language } from "./bridge";
import { projectToolsText } from "./projectToolsText";
import { useRemembered } from "./useLayout";
import s from "./CheckToggle.module.css";

/** "Check the result": whether the agent tests its own work. Remembered on this computer. */
export function useCheckResult() {
  return useRemembered("encelium.checkResult", true);
}
export function useReviewMode() { return useRemembered("encelium.reviewChanges", false); }

export function ReviewToggle({ language, on, onChange, disabled, withFiles }: {
  language: Language; on: boolean; onChange: (on: boolean) => void; disabled?: boolean; withFiles?: boolean;
}) {
  const t = projectToolsText(language);
  if (bridge.platform === "darwin") return <Checkbox className={s.toggle} checked disabled title={t.reviewHelp}>{t.reviewMode}</Checkbox>;
  return <Checkbox className={s.toggle} checked={on && !withFiles} disabled={disabled || withFiles}
    title={withFiles ? t.reviewAttachments : t.reviewHelp}
    onChange={(event) => onChange(event.currentTarget.checked)}>{t.reviewMode}</Checkbox>;
}

export function CheckToggle({ t, on, onChange, disabled }: { t: Strings; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <Checkbox
      className={s.toggle}
      checked={on}
      disabled={disabled}
      title={on ? t.check.onHint : t.check.offHint}
      onChange={(event) => onChange(event.currentTarget.checked)}
    >
      {t.check.label}
    </Checkbox>
  );
}
