import { useState } from "react";
import { Composer, Dialog, Icon } from "@encelium/ui";
import type { Strings } from "./i18n";
import { bridge, type Attachment } from "./bridge";
import { useAttachments } from "./useAttachments";
import { useContextMenu } from "./ContextMenu";
import { MoonHero } from "./hero/MoonHero";
import { CheckToggle, ReviewToggle, useCheckResult, useReviewMode } from "./CheckToggle";
import { SmartActions } from "./SmartActions";
import { Today } from "./Today";
import { FirstProject, ResultsGallery, variantRequest } from "./ResultStudio";
import { RecipeCard, RecipesDialog, type RecipeStart } from "./Recipes";
import { RECIPES, type Recipe } from "./recipeList";
import { ContinueTask, RequestMode, taskContextText } from "./TaskContext";
import type { RequestScope } from "./agent/types";
import type { RunSnapshot } from "./agent/electron";
import type { Language } from "./bridge";
import s from "./Home.module.css";

function greeting(t: Strings) {
  const h = new Date().getHours();
  return h < 12 ? t.greeting.morning : h < 18 ? t.greeting.afternoon : t.greeting.evening;
}

interface HomeProps {
  t: Strings;
  /** `folder` is set when the person chose one; otherwise a new folder is made. */
  onSubmit: (text: string, folder?: string, attachments?: Attachment[], meta?: RecipeStart, scope?: RequestScope) => void;
  onNotice: (message: string) => void;
  theme: "light" | "dark";
  language: Language;
  onOpenTask?: (id: string) => void;
  compact?: boolean;
  modelLabel?: string;
  onOpenModel?: () => void;
  recent?: { id: string; title: string; folder?: string; snapshot?: RunSnapshot };
}

export function Home({ t, onSubmit, onNotice, theme, language, onOpenTask, compact, modelLabel, onOpenModel, recent }: HomeProps) {
  const openMenu = useContextMenu();
  const tc = taskContextText(language);
  const [scope, setScope] = useState<RequestScope>("work");
  const [help, setHelp] = useState(false);
  const [recipesOpen, setRecipesOpen] = useState(false);
  const [check, setCheck] = useCheckResult();
  const [review, setReview] = useReviewMode();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [draft, setDraft] = useState("");
  const files = useAttachments(t, onNotice);
  const [focusRequest, setFocusRequest] = useState(0);
  const [folder, setFolder] = useState<{ path: string; name: string } | null>(null);
  const [pins, setPins] = useState<{ path: string; name: string; recipeId?: string }[]>(() => {
    try { return JSON.parse(localStorage.getItem("encelium-pinned-projects") ?? "[]"); }
    catch { return []; }
  });
  const savePins = (next: typeof pins) => {
    localStorage.setItem("encelium-pinned-projects", JSON.stringify(next));
    setPins(next);
  };

  const chooseFolder = async () => {
    if (!bridge.tasks) return;
    const result = await bridge.tasks.chooseFolder();
    if (result.ok) setFolder({ path: result.path, name: result.name });
    else if (result.reason === "too-broad") onNotice(t.folderTooBroad);
  };
  const practice = (request: string) => { setScope("work"); setDraft(request); setFocusRequest((n) => n + 1); };

  return (
    <main className={s.main}>
      <div className={s.column}>
        <div className={s.hero}>
          <div className={s.titles}>
            <p className={s.greeting}>{greeting(t)}</p>
            <h1 className={s.heading}>{t.heading}</h1>
          </div>
          {/* Vapor rises while the person types. */}
          {!compact && <MoonHero className={s.moon} theme={theme} active={draft.trim().length > 0} />}
        </div>

        {recent && onOpenTask && <ContinueTask task={recent} language={language} onOpen={() => onOpenTask(recent.id)} />}
        {scope === "work" && !draft.trim() && <SmartActions t={t} language={language} files={files.files} onPick={practice} />}
        <Composer
          className={s.composer}
          onContextMenu={(event) => openMenu(event, t.heading, [
            ...(scope === "work" && files.available ? [{ label: t.attach, icon: "paperclip" as const, onSelect: files.choose }] : []),
            ...(scope === "work" && bridge.tasks ? [{ label: t.chooseFolder, icon: "folder" as const, onSelect: chooseFolder }] : []),
          ])}
          onAttachmentContextMenu={(event, attachment) => openMenu(event, t.attachedFiles, [
            { label: t.removeAttachment, icon: "close", onSelect: () => files.remove(attachment.id) },
          ])}
          placeholder={scope === "ask" ? tc.ask : t.composerPlaceholder}
          inputLabel={t.heading}
          sendLabel={t.send}
          attachLabel={t.attach}
          value={draft}
          onValueChange={setDraft}
          focusRequest={focusRequest}
          onSubmit={(text) => { onSubmit(text, scope === "work" ? folder?.path : undefined, scope === "work" ? files.files : undefined, undefined, scope); files.clear(); }}
          onAttach={scope === "work" && files.available ? files.choose : undefined}
          onDropFiles={scope === "work" && files.available ? files.drop : undefined}
          onPasteImages={scope === "work" && files.available ? files.paste : undefined}
          extra={scope === "work" && <CheckToggle t={t} on={check} onChange={setCheck} disabled={review && !files.files.length} />}
          options={<>
            <RequestMode language={language} scope={scope} onChange={setScope} folder={folder?.path}
              onFolder={bridge.tasks ? chooseFolder : undefined} folderLabel={tc.chooseFolder} />
            {scope === "work" && bridge.agent && <ReviewToggle language={language} on={review} onChange={setReview} withFiles={!!files.files.length} />}
          </>}
          attachments={scope === "work" ? files.chips : []}
          onRemoveAttachment={files.remove}
          removeLabel={t.removeAttachment}
        />

        {modelLabel && <button type="button" className={s.allRecipes} onClick={onOpenModel}>{language === "ar" ? "النموذج" : "Model"} <b dir="auto">{modelLabel}</b></button>}
        {!compact && !recent && <FirstProject language={language} onStart={practice} />}
        {recent && <div><button type="button" className={s.allRecipes} onClick={() => setHelp(true)}><Icon name="info" size={14} />{tc.help}</button></div>}
        <Dialog open={help} title={tc.tryDemo} onClose={() => setHelp(false)}>
          <FirstProject language={language} onStart={(request) => { setHelp(false); practice(request); }} />
        </Dialog>
        {!compact && <button type="button" className={s.allRecipes} onClick={() => {
          setScope("work");
          setDraft((text) => text.startsWith(variantRequest(language)) ? text : variantRequest(language) + text);
          setFocusRequest((n) => n + 1);
        }}>{language === "ar" ? "جرّب تصميمين" : "Try two designs"}</button>}
        {(folder || pins.length > 0) && (
          <section className={s.recipes} aria-label={language === "ar" ? "المشاريع المثبتة" : "Pinned projects"}>
            {folder && !pins.some((pin) => pin.path === folder.path) && (
              <button type="button" className={s.allRecipes} onClick={() => savePins([...pins, { ...folder, recipeId: recipe?.id }])}>
                {language === "ar" ? "ثبّت هذا المجلد" : "Pin this folder"}
              </button>
            )}
            {pins.map((pin) => (
              <div key={pin.path}>
                <button type="button" className={s.allRecipes} title={pin.path} onClick={() => {
                  setFolder(pin);
                  const preferred = RECIPES.find((entry) => entry.id === pin.recipeId);
                  if (preferred) { setRecipe(preferred); setRecipesOpen(true); }
                }}><Icon name="folder" size={14} /> <bdi>{pin.name}</bdi></button>
                <button type="button" className={s.allRecipes} onClick={() => savePins(pins.filter((entry) => entry.path !== pin.path))}>{language === "ar" ? "إلغاء التثبيت" : "Unpin"}</button>
              </div>
            ))}
          </section>
        )}

        <section className={s.recipes} aria-labelledby="recipes-heading">
          <div className={s.recipesHead}>
            <h2 id="recipes-heading" className={s.recipesTitle}>{t.recipes.homeTitle}</h2>
            <button type="button" className={s.allRecipes} onClick={() => { setRecipe(null); setRecipesOpen(true); }}>
              {t.recipes.all}<Icon name="arrowRight" size={14} />
            </button>
          </div>
          <div className={s.recipeGrid}>
            {RECIPES.filter((r) => r.featured).slice(0, compact ? 2 : undefined).map((r) => (
              <RecipeCard key={r.id} recipe={r} language={language} onClick={() => { setRecipe(r); setRecipesOpen(true); }} />
            ))}
          </div>
        </section>
        <RecipesDialog
          t={t}
          language={language}
          open={recipesOpen}
          initial={recipe}
          initialFolder={folder}
          onClose={() => setRecipesOpen(false)}
          onStart={(prompt, recipeFolder, meta) => {
            const selected = recipeFolder ?? folder?.path;
            if (recipe && pins.some((pin) => pin.path === selected)) {
              savePins(pins.map((pin) => pin.path === selected ? { ...pin, recipeId: recipe.id } : pin));
            }
            onSubmit(prompt, selected, undefined, meta);
          }}
          onNotice={onNotice}
        />

        {onOpenTask && bridge.tasks && !compact && <ResultsGallery language={language} onOpen={onOpenTask} />}
        {onOpenTask && bridge.tasks && <Today t={t} onOpenTask={onOpenTask} />}
        <p className={s.privacy}>
          <Icon name="lock" size={14} />
          {t.privacy}
        </p>
      </div>
    </main>
  );
}
