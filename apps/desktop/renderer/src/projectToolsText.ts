import type { Language } from "./bridge";

const en = {
  review: "Review changes", reviewMode: "Review before applying", reviewHelp: "Propose text edits only. Commands and file moves are off.",
  reviewAttachments: "Send attachments separately to use Review changes.", pending: "{count} proposed file changes",
  reviewHint: "Select the files to apply. Unselected files stay in this review.",
  apply: "Apply selected", discard: "Discard proposal", applied: "{count} files updated.", skipped: "Skipped {count} files. They may have changed since the review.",
  before: "Before", after: "After", newFile: "New file", deletion: "Deleted file", modified: "Edited file",
  quote: "Quote in follow-up", removeQuote: "Remove quote", quoteLabel: "Quoted reply",
  outline: "Chat outline", emptyOutline: "Send a message to start the outline.", attachmentTurn: "Message with attachments",
  brief: "Project brief", briefText: "Instructions for this folder", briefEnabled: "Include in new requests",
  briefHint: "When enabled, these instructions are sent to the active model for new requests in this project folder.",
  briefSaved: "Project brief saved.", briefIncluded: "Project brief on",
  handoff: "Project handoff", handoffHint: "Choose the files to share. Everything starts unchecked.",
  guide: "Include a getting-started guide", notes: "Verification notes (optional)", notesHint: "For example: Checked the booking form on desktop.",
  export: "Save package", empty: "Select at least one file.", failed: "Something went wrong. Try again.", cancel: "Cancel", save: "Save",
};

const ar: typeof en = {
  review: "مراجعة التغييرات", reviewMode: "المراجعة قبل التطبيق", reviewHelp: "اقتراح تعديلات نصية فقط. الأوامر ونقل الملفات غير متاحين.",
  reviewAttachments: "أرسل المرفقات بشكل منفصل لاستخدام مراجعة التغييرات.", pending: "{count} تغييرات مقترحة في الملفات",
  reviewHint: "اختر الملفات التي تريد تطبيقها. ستبقى الملفات الأخرى في المراجعة.",
  apply: "تطبيق المحدد", discard: "تجاهل الاقتراح", applied: "تم تحديث {count} ملفات.", skipped: "تم تخطي {count} ملفات. ربما تغيرت بعد المراجعة.",
  before: "قبل", after: "بعد", newFile: "ملف جديد", deletion: "حذف ملف", modified: "تعديل ملف",
  quote: "اقتباس في المتابعة", removeQuote: "إزالة الاقتباس", quoteLabel: "اقتباس من الرد",
  outline: "مخطط المحادثة", emptyOutline: "أرسل رسالة لبدء المخطط.", attachmentTurn: "رسالة تحتوي على مرفقات",
  brief: "موجز المشروع", briefText: "تعليمات لهذا المجلد", briefEnabled: "تضمينه في الطلبات الجديدة",
  briefHint: "عند التفعيل، تُرسل هذه التعليمات إلى النموذج الحالي مع الطلبات الجديدة في مجلد المشروع.",
  briefSaved: "تم حفظ موجز المشروع.", briefIncluded: "موجز المشروع مفعّل",
  handoff: "تسليم المشروع", handoffHint: "اختر الملفات التي تريد مشاركتها. تبدأ القائمة من دون تحديد.",
  guide: "تضمين دليل البدء", notes: "ملاحظات التحقق (اختياري)", notesHint: "مثلًا: تم التحقق من نموذج الحجز على الكمبيوتر.",
  export: "حفظ الحزمة", empty: "اختر ملفًا واحدًا على الأقل.", failed: "حدث خطأ. حاول مجددًا.", cancel: "إلغاء", save: "حفظ",
};

export const projectToolsText = (language: Language) => language === "ar" ? ar : en;
