import { useState } from "react";
import { Icon } from "@encelium/ui";
import type { Lang } from "./strings.ts";
import { Moon } from "./Moon.tsx";
import { release } from "./release.ts";
import "./product-story.css";

const example = import.meta.env.BASE_URL + "examples/receipts/";
const steps = ["request", "review", "result"] as const;
const copy = {
  en: {
    windows: "Encelium for Windows",
    headline: ["Give it a task.", "Get real files back."],
    intro: "Ask a quick question or pick a folder and give Encelium a job. Review the proposed changes, then open the finished files in the same workspace.",
    see: "Watch the walkthrough",
    beta: "Windows 10 and 11 · Free beta · Invite code required",
    caption: "Windows interface preview · sample project",
    alt: "Encelium desktop showing a receipt cleanup chat and the files in its Deliverables panel.",
    title: "From messy receipts to a clean handoff.",
    description: "Follow a sample receipt cleanup at your own pace, then download the finished files.",
    example: "Sample project · Fictional receipts",
    names: ["Request", "Review", "Result"],
    panels: [
      { title: "Give Encelium a folder and an outcome.", description: "Select the folder with the source receipts. Ask for a cleaned-up CSV and a short handoff summary.", detail: "Turn these receipts into a CSV with date, vendor, category, amount and currency. Flag anything uncertain, and keep the original files.", alt: "The sample receipt task in chat with the Project folder visible." },
      { title: "See the proposed change before it lands.", description: "With Review on, open the proposed CSV and handoff note. Choose which changes to apply.", detail: "", alt: "The Encelium review dialog with proposed files and a CSV preview." },
      { title: "Open the output or take it with you.", description: "The CSV and handoff note are listed together in Deliverables. Try the same sample files below.", detail: "", alt: "Encelium showing the finished receipt CSV and handoff note." },
    ],
    csv: "Download sample CSV",
    zip: "Download sample ZIP",
  },
  ar: {
    windows: "إنسيليوم لويندوز",
    headline: ["أعطه مهمة.", "واستلم ملفات جاهزة."],
    intro: "اطرح سؤالًا سريعًا أو اختر مجلدًا واطلب من إنسيليوم إنجاز مهمة. راجع التغييرات المقترحة، ثم افتح الملفات الجاهزة من مساحة العمل نفسها.",
    see: "شاهد خطوات العمل",
    beta: "ويندوز 10 و11 · نسخة تجريبية مجانية · يلزم رمز دعوة",
    caption: "معاينة واجهة ويندوز · مشروع تجريبي",
    alt: "واجهة إنسيليوم على ويندوز تعرض محادثة لتنظيم الإيصالات والملفات الناتجة.",
    title: "من إيصالات متفرقة إلى ملفات جاهزة للتسليم.",
    description: "تتبّع خطوات تنظيم الإيصالات بالسرعة التي تناسبك، ثم نزّل الملفات الناتجة.",
    example: "مشروع تجريبي · إيصالات افتراضية",
    names: ["الطلب", "المراجعة", "النتيجة"],
    panels: [
      { title: "اختر المجلد وحدّد المطلوب.", description: "اختر المجلد الذي يحتوي على الإيصالات الأصلية. اطلب جدول CSV مرتبًا وملخصًا قصيرًا للتسليم.", detail: "حوّل هذه الإيصالات إلى جدول CSV بالتاريخ والمورّد والفئة والمبلغ والعملة. وضّح أي معلومة غير مؤكدة واحتفظ بالملفات الأصلية.", alt: "محادثة تنظيم الإيصالات مع عرض مجلد المشروع." },
      { title: "راجع التغييرات المقترحة قبل تطبيقها.", description: "بعد تفعيل المراجعة، افتح الجدول والملخص المقترحين. اختر التغييرات التي تريد تطبيقها.", detail: "", alt: "نافذة المراجعة تعرض الملفات المقترحة ومعاينة جدول CSV." },
      { title: "افتح الملفات أو نزّلها.", description: "يظهر الجدول والملخص معًا في قسم النتائج. جرّب تنزيل ملفات المثال أدناه.", detail: "", alt: "واجهة إنسيليوم تعرض جدول الإيصالات وملخص التسليم بعد إنجازهما." },
    ],
    csv: "نزّل نموذج CSV",
    zip: "نزّل نموذج ZIP",
  },
} as const;

export function ProductHero({ lang, theme, downloadLabel }: { lang: Lang; theme: "light" | "dark"; downloadLabel: string }) {
  const t = copy[lang];
  return <section className="product-hero" id="top">
    <div className="wrap product-hero-grid">
      <div className="product-hero-copy">
        <span className="kicker">{t.windows}</span>
        <h1>{t.headline[0]} <span>{t.headline[1]}</span></h1>
        <p className="lead">{t.intro}</p>
        <div className="product-actions">
          <a className="btn btn-primary btn-lg" href={release.installer} download><Icon name="download" size={18} />{downloadLabel}</a>
          <a className="product-link" href="#how">{t.see}<Icon name="arrowRight" size={16} /></a>
        </div>
        <p className="product-meta">{t.beta}</p>
      </div>
      <figure className="product-shot product-hero-shot">
        <Moon className="product-moon" theme={theme} w={294} h={236} r={76} plates={72} jets={4} speed={70} rate={0.8} seed={3} />
        <img src={example + "result.webp"} width={1120} height={690} alt={t.alt} fetchPriority="high" />
        <figcaption>{t.caption}</figcaption>
      </figure>
    </div>
  </section>;
}

export function ReceiptWalkthrough({ lang }: { lang: Lang }) {
  const [selected, setSelected] = useState(0);
  const t = copy[lang];
  const panel = t.panels[selected]!;
  return <section className="receipt-section wrap" id="how" aria-labelledby="receipt-title">
    <div className="receipt-heading">
      <span className="kicker">{t.example}</span>
      <h2 className="h2" id="receipt-title">{t.title}</h2>
      <p className="lead">{t.description}</p>
    </div>
    <div className="receipt-card">
      <div className="receipt-steps" role="group" aria-label={t.title}>
        {t.names.map((name, index) => <button type="button" key={name} aria-pressed={selected === index}
          aria-controls="receipt-stage" onClick={() => setSelected(index)}>{name}</button>)}
      </div>
      <div className="receipt-stage" id="receipt-stage" aria-live="polite">
        <div key={selected} className="receipt-content">
          <div className="receipt-copy">
            <h3>{panel.title}</h3>
            <p>{panel.description}</p>
            {panel.detail && <blockquote>{panel.detail}</blockquote>}
            {selected === 2 && <div className="sample-downloads">
              <a className="btn btn-primary" href={example + "receipts.csv"} download>{t.csv}</a>
              <a className="btn btn-ghost" href={example + "receipts-handoff.zip"} download>{t.zip}</a>
            </div>}
          </div>
          <figure className="product-shot">
            <img src={example + steps[selected] + ".webp"} width={1120} height={690} alt={panel.alt} loading="lazy" />
          </figure>
        </div>
      </div>
    </div>
  </section>;
}
