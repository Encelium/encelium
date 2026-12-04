import { useEffect, useState } from "react";
import { Icon, Logo } from "@encelium/ui";
import type { IconName } from "@encelium/ui";
import type { Copy } from "./strings.ts";
import { Moon } from "./Moon.tsx";
import { Reveal } from "./Reveal.tsx";
import { release } from "./release.ts";

// Served from the GitHub release, so the site never ships a 100 MB file itself.
const INSTALLER = release.installer;

/* ── Nav ────────────────────────────────────────────────────────── */

const SunIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4.4" /><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7" />
  </svg>
);
const MoonIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
  </svg>
);

export function Nav({ t, lang, onLang, theme, onTheme }: { t: Copy; lang: "en" | "ar"; onLang: (l: "en" | "ar") => void; theme: "light" | "dark"; onTheme: () => void }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(scrollY > 8);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  return (
    <nav className={["nav", scrolled ? "scrolled" : ""].join(" ")}>
      <div className="wrap nav-in">
        <a className="brand" href="#top"><Logo size={22} /> Encelium</a>
        <div className="nav-links">
          <a href="#features">{t.nav.features}</a>
          <a href="#how">{t.nav.how}</a>
          <a href="#makes">{t.nav.makes}</a>
          <a href="#faq">{t.nav.faq}</a>
          <a href="./contact.html">{t.nav.contact}</a>
        </div>
        <button className="theme-btn" onClick={onTheme} aria-label={theme === "dark" ? "Light mode" : "Dark mode"}>
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>
        <div className="seg" role="group" aria-label="Language">
          <button className={["seg-btn", lang === "en" ? "on" : ""].join(" ")} aria-pressed={lang === "en"} onClick={() => onLang("en")}>EN</button>
          <button className={["seg-btn", lang === "ar" ? "on" : ""].join(" ")} aria-pressed={lang === "ar"} onClick={() => onLang("ar")}>AR</button>
        </div>
        <a className="btn btn-primary" href="#download">{t.nav.download}</a>
      </div>
    </nav>
  );
}

/* ── Features ───────────────────────────────────────────────────── */

const FEATURE_ICONS: IconName[] = ["rewind", "shield", "expand", "folderSort", "repeat", "plug"];

export function Features({ t }: { t: Copy }) {
  return (
    <section className="features wrap" id="features">
      <Reveal><span className="kicker">{t.features.kicker}</span></Reveal>
      <Reveal delay={80}><h2 className="h2" style={{ marginTop: "var(--space-4)" }}>{t.features.title}</h2></Reveal>
      <div className="feat-grid">
        {t.features.items.map((f, k) => (
          <Reveal as="div" className="feat" delay={(k % 3) * 110} key={f.t}>
            <span className="tile"><Icon name={FEATURE_ICONS[k]} size={20} /></span>
            <h3>{f.t}</h3>
            <p>{f.d}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── Gallery: what it makes, each with a small drawn vignette ───── */

const GALLERY_MINIS: Record<string, string> = { page: "m-page", list: "m-list", grid: "m-grid-mini", files: "m-files", table: "m-table", cards: "m-cards" };

export function Gallery({ t }: { t: Copy }) {
  return (
    <section className="gallery wrap" id="makes">
      <Reveal><span className="kicker">{t.gallery.kicker}</span></Reveal>
      <Reveal delay={80}>
        <h2 className="h2" style={{ marginTop: "var(--space-4)" }}>{t.gallery.title}</h2>
        <p className="lead" style={{ marginTop: "var(--space-4)", maxWidth: "56ch" }}>{t.gallery.lead}</p>
      </Reveal>
      <div className="gallery-grid">
        {t.gallery.items.map((g, k) => (
          <Reveal as="div" className="g-card" delay={(k % 3) * 110} key={g.t}>
            <div className={["mini", GALLERY_MINIS[g.v]].join(" ")} aria-hidden="true">
              {g.v === "page" && <><div className="m-bar"><i /><i /><i /></div><div className="m-title" /><div className="m-line" /><div className="m-line short" /><div className="m-line" /></>}
              {g.v === "list" && <><div className="m-row" /><div className="m-row" /><div className="m-row" /><div className="m-row" /><div className="m-row" /></>}
              {g.v === "grid" && <><div className="m-cell" /><div className="m-cell" /><div className="m-cell" /><div className="m-cell" /></>}
              {g.v === "files" && <><div className="m-file"><Icon name="folder" size={12} /><i /><Icon name="arrowRight" size={11} /><Icon name="folder" size={12} /><b /></div><div className="m-file"><Icon name="folder" size={12} /><i /><Icon name="arrowRight" size={11} /><Icon name="folder" size={12} /><b /></div><div className="m-file"><Icon name="folder" size={12} /><i /><Icon name="arrowRight" size={11} /><Icon name="folder" size={12} /><b /></div></>}
              {g.v === "table" && <><div className="m-line" /><div className="m-line short" /><div className="m-line" /><div className="m-line short" /><div className="m-sum" /></>}
              {g.v === "cards" && <><div className="m-card" /><div className="m-card back" /><div className="m-card back2" /></>}
            </div>
            <h3>{g.t}</h3>
            <p>{g.d}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── Roadmap ────────────────────────────────────────────────────── */

const TAG_CLASS = ["tag-now", "tag-next", "tag-later"];

export function Roadmap({ t }: { t: Copy }) {
  return (
    <section className="roadmap wrap">
      <Reveal><span className="kicker">{t.roadmap.kicker}</span></Reveal>
      <Reveal delay={80}><h2 className="h2" style={{ marginTop: "var(--space-4)" }}>{t.roadmap.title}</h2></Reveal>
      <div className="roadmap-grid">
        {t.roadmap.items.map((r, k) => (
          <Reveal as="div" className="r-card" delay={k * 120} key={r.t}>
            <span className={["r-tag", TAG_CLASS[k]].join(" ")}>{r.tag}</span>
            <h3>{r.t}</h3>
            <p>{r.d}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── Compare: honest axes + platforms ───────────────────────────── */

function Mark({ v }: { v: string }) {
  if (v === "yes") return <span className="mk yes" aria-label="✓"><Icon name="check" size={13} /></span>;
  if (v === "no") return <span className="mk no" aria-label="—">–</span>;
  return <span className="mk txt">{v}</span>;
}

export function Compare({ t }: { t: Copy }) {
  const c = t.compare;
  return (
    <section className="compare wrap">
      <Reveal><span className="kicker">{c.kicker}</span></Reveal>
      <Reveal delay={80}>
        <h2 className="h2" style={{ marginTop: "var(--space-4)" }}>{c.title}</h2>
        <p className="lead" style={{ marginTop: "var(--space-4)", maxWidth: "62ch" }}>{c.lead}</p>
      </Reveal>
      <Reveal delay={160}>
        <div className="cmp-scroll">
          <table className="cmp">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">{c.kicker}</span></th>
                <th scope="col" className="us">{c.colUs}</th>
                <th scope="col">{c.colA}</th>
                <th scope="col">{c.colB}</th>
                <th scope="col">{c.colC}</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td className="us"><Mark v={r.us} /></td>
                  <td><Mark v={r.a} /></td>
                  <td><Mark v={r.b} /></td>
                  <td><Mark v={r.c} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className='cmp-note' dir='auto'>{c.note}</p>
      </Reveal>
    </section>
  );
}

/* ── Sign-in bonus band ────────────────────────────────────────────── */

// Where sign-in requests go: the local simulator while developing, the real
// gateway once it has a public domain. One constant to change at launch.
const AUTH_URL = 'http://127.0.0.1:8790';

/** The site's working sign-in card: Google, or an emailed code, against AUTH_URL. */
function SigninCard({ t }: { t: Copy }) {
  const s = t.bonus.signin;
  const [step, setStep] = useState<'pick' | 'code' | 'done'>('pick');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const google = async () => {
    setBusy(true); setFailed(false);
    try {
      const res = await fetch(AUTH_URL + '/auth/google');
      const body = await res.json();
      if (body.token) { setToken(body.token); setStep('done'); } else setFailed(true);
    } catch { setFailed(true); }
    setBusy(false);
  };

  const start = async () => {
    setBusy(true); setFailed(false);
    try {
      const res = await fetch(AUTH_URL + '/auth/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
      const body = await res.json();
      if (body.ok) { if (body.devCode) setDevCode(body.devCode); setStep('code'); } else setFailed(true);
    } catch { setFailed(true); }
    setBusy(false);
  };

  const verify = async () => {
    setBusy(true); setFailed(false);
    try {
      const res = await fetch(AUTH_URL + '/auth/verify?email=' + encodeURIComponent(email) + '&code=' + encodeURIComponent(code));
      const body = await res.json();
      if (body.token) { setToken(body.token); setStep('done'); } else setFailed(true);
    } catch { setFailed(true); }
    setBusy(false);
  };

  const copy = async () => { try { await navigator.clipboard.writeText(token); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* refused */ } };

  return (
    <div className='signin-card'>
      {step === 'pick' && (
        <>
          <button className='btn btn-primary' onClick={google} disabled={busy}>{busy ? s.busy : s.google}</button>
          <span className='signin-or'>{s.or}</span>
          <div className='signin-row'>
            <input type='email' dir='ltr' placeholder={s.email} value={email} onChange={(e) => setEmail(e.target.value.trim())} aria-label={s.email} />
            <button className='btn btn-ghost' onClick={start} disabled={busy || !email.includes('@')}>{s.send}</button>
          </div>
        </>
      )}
      {step === 'code' && (
        <>
          <p className='signin-note'>{devCode ? s.codeDev.replace('{code}', devCode) : s.codeSent}</p>
          <div className='signin-row'>
            <input inputMode='numeric' dir='ltr' placeholder={s.code} value={code} onChange={(e) => setCode(e.target.value.trim())} aria-label={s.code} />
            <button className='btn btn-ghost' onClick={verify} disabled={busy || code.length < 4}>{s.verify}</button>
          </div>
          <button className='signin-back' onClick={() => setStep('pick')}>{s.back}</button>
        </>
      )}
      {step === 'done' && (
        <div className='signin-done'>
          <p dir='auto'>{s.gotKey}</p>
          <div className='signin-key'>
            <code dir='ltr'>{token}</code>
            <button className='btn btn-ghost' onClick={copy}>{copied ? s.copied : s.copy}</button>
          </div>
        </div>
      )}
      {failed && <p className='signin-failed' role='alert'>{s.failed}</p>}
    </div>
  );
}

export function Bonus({ t }: { t: Copy }) {
  return (
    <section className='bonus wrap' id='account'>
      <Reveal className='bonus-card'>
        <span className='kicker'>{t.bonus.kicker}</span>
        <h2 className='h2'>{t.bonus.title}</h2>
        <p className='lead'>{t.bonus.body}</p>
        <SigninCard t={t} />
        <div className='bonus-chips'>{t.bonus.chips.map((c) => <span className='chip' key={c}>{c}</span>)}</div>
      </Reveal>
    </section>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={["faq-item", open ? "open" : ""].join(" ")}>
      <button className="faq-q" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{q}</span>
        <i className="faq-x" aria-hidden="true" />
      </button>
      <div className="faq-body">
        <div className="faq-body-clip">
          <p>{a}</p>
        </div>
      </div>
    </div>
  );
}

export function Faq({ t }: { t: Copy }) {
  return (
    <section className="faq wrap" id="faq">
      <Reveal><span className="kicker">{t.faq.kicker}</span></Reveal>
      <Reveal delay={80}><h2 className="h2" style={{ marginTop: "var(--space-4)" }}>{t.faq.title}</h2></Reveal>
      <div className="faq-list">
        {t.faq.items.map((f, k) => (
          <Reveal as="div" delay={k * 60} key={f.q}>
            <FaqItem q={f.q} a={f.a} />
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── Download ───────────────────────────────────────────────────── */

export function Download({ t, theme }: { t: Copy; theme: "light" | "dark" }) {
  return (
    <section className="download wrap" id="download">
      <Reveal className="dl-card">
        <div>
          <span className="kicker">{t.download.kicker}</span>
          <h2 className="h2">{t.download.title}</h2>
          <p className="lead" style={{ marginTop: "var(--space-4)" }}>{t.download.sub}</p>
          <p className="dl-note">{t.download.note}</p>
        </div>
        <div className="dl-side">
          <a className="btn btn-primary btn-lg" href={INSTALLER} download>
            <Icon name="download" size={18} /> {t.download.cta}
          </a>
          <span className="dl-meta">{t.download.version.replace("{version}", release.version)}</span>
          <Moon theme={theme} w={220} h={190} r={64} plates={80} jets={6} speed={70} rate={1.8} seed={3} />
        </div>
      </Reveal>
      <ol className="dl-steps">
        {t.download.steps.map((s, k) => (
          <Reveal as="li" className="dl-step" delay={k * 110} key={s.t}>
            <span className="n">{k + 1}</span>
            <div>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
            </div>
          </Reveal>
        ))}
      </ol>
      <Reveal delay={200}>
        <div className="cmp-platforms">
          <span className="cmp-pt">{t.download.platformsTitle}</span>
          {t.download.platforms.map((p) =>
            p.state === "now" ? (
              <a className="chip chip-dl" href={INSTALLER} download key={p.name}>
                <Icon name="download" size={13} /> {p.name} · {t.download.get}
              </a>
            ) : (
              <span className="chip chip-soon" key={p.name}>{p.name} · {t.download.soon}</span>
            ),
          )}
        </div>
      </Reveal>
    </section>
  );
}

/* ── Footer ─────────────────────────────────────────────────────── */

export function Footer({ t }: { t: Copy }) {
  const hrefs = ["#features", "#how", "#makes", "#faq"];
  return (
    <footer className="footer">
      <div className="wrap footer-in">
        <a className="brand" href="#top"><Logo size={18} /> Encelium</a>
        <span className="tag">{t.footer.tagline}</span>
        <nav className="footer-links">
          {t.footer.links.map((l, k) => <a key={l} href={hrefs[k] ?? "#top"}>{l}</a>)}
          <a href="./contact.html">{t.nav.contact}</a>
        </nav>
        <span>{t.footer.opensource}</span>
        <span>{t.footer.rights}</span>
      </div>
    </footer>
  );
}
