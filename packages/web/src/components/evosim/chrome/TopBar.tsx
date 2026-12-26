import { ChevronRight, Folder, Info, Monitor, Moon, Search, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { t, type Locale, type ThemeMode } from "@/lib/evosim/i18n";
import { readProject } from "@/lib/evosim/project";
import { useEvosim } from "@/lib/evosim/store";

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function TopBar() {
  const togglePalette = useEvosim((state) => state.togglePalette);
  const locale = useEvosim((state) => state.locale);
  const themeMode = useEvosim((state) => state.themeMode);
  const setLocale = useEvosim((state) => state.setLocale);
  const setThemeMode = useEvosim((state) => state.setThemeMode);
  const [busy, setBusy] = useState(false);
  const loaded = useEvosim(state => state.objects[0]?.sources[0]?.kind === "Markdown");
  const canvas = useEvosim(state => !!state.objects[0]?.canvasSize);
  const projectName = canvas ? "Canvas" : loaded ? (locale === "zh" ? "本地项目" : "Local project") : t(locale, "project");
  async function loadProject() {
    setBusy(true);
    try {
      const before = useEvosim.getState();
      const { objects, tags, layout } = await readProject();
      if (!objects.length) throw new Error("empty");
      const api = useEvosim.getState();
      if (before.objects !== api.objects || api.draftDirty) {
        useEvosim.setState({ notice: "存在未提交的编辑，请先保存。" });
        return;
      }
      if (api.positionsChanged && !window.confirm(locale === "zh"
        ? "加载项目会替换当前节点位置。继续加载？" : "Loading will replace current node positions. Continue?")) return;
      useEvosim.setState({ objects, tags, positionsChanged: false, canvasExtensions: {}, selectedId: null, impactIds: [], diagnostics: [], ragStatus: null,
        owlText: "", wave4Open: false, wave5Open: false });
      api.setQuery("");
      api.setLayout(layout);
      useEvosim.setState({ notice: locale === "zh" ? `已加载 ${objects.length} 个节点，重新加载可更新索引视图。` : `Loaded ${objects.length} nodes. Reload to refresh.` });
    } catch {
      useEvosim.setState({ notice: locale === "zh" ? "未找到项目文档，请检查服务端项目目录与索引配置。" : "Check the project directory and index settings." });
    } finally {
      setBusy(false);
    }
  }
  const [info, setInfo] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing || isTypingTarget(event.target)) return;
      const api = useEvosim.getState();
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && (key === "k" || key === "p")) {
        event.preventDefault();
        api.togglePalette();
        return;
      }
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      api.togglePalette();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-3 sm:gap-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <Logo />
        <span className="text-[15px] font-semibold tracking-tight text-fg">EvoSim</span>
        <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
        <nav aria-label={t(locale, "space")} className="hidden min-w-0 items-center gap-1 text-sm text-muted md:flex">
          <Folder className="size-4" aria-hidden />
          <span>{t(locale, "space")}</span>
          <ChevronRight className="size-3.5" aria-hidden />
          <span className="text-fg">{projectName}</span>
        </nav>
        <span className="truncate text-sm text-fg sm:hidden">{projectName}</span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button type="button" disabled={busy} onClick={loadProject} className="rounded-lg border border-border px-2 py-1.5 text-sm text-fg disabled:opacity-50">
          {locale === "zh" ? "加载项目" : "Load project"}
        </button>
        <ThemeSwitch locale={locale} mode={themeMode} onChange={setThemeMode} />
        <LocaleSwitch locale={locale} onChange={setLocale} />
        <button
          type="button"
          onClick={() => togglePalette(true)}
          className="hidden h-9 w-56 items-center gap-2 rounded-xl border border-border bg-soft px-3 text-sm text-muted xl:flex"
        >
          <Search className="size-4" aria-hidden />
          <span className="flex-1 truncate text-left">{t(locale, "search")}</span>
          <kbd className="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] text-muted">Ctrl P</kbd>
        </button>
        <button
          type="button"
          aria-label={t(locale, "search")}
          onClick={() => togglePalette(true)}
          className="inline-flex size-9 items-center justify-center rounded-xl text-muted xl:hidden"
        >
          <Search className="size-4" />
        </button>
        <button
          type="button"
          aria-label={t(locale, "about")}
          aria-expanded={info}
          onClick={() => setInfo((value) => !value)}
          className="inline-flex size-9 items-center justify-center rounded-full text-muted"
        >
          <Info className="size-4" />
        </button>
      </div>
      {info ? (
        <p className="absolute top-14 right-4 z-20 w-72 rounded-xl border border-border bg-surface p-3 text-sm text-muted shadow-lg">
          {t(locale, "aboutBody")}
        </p>
      ) : null}
    </header>
  );
}

const THEMES: { id: ThemeMode; icon: typeof Sun; key: "themeSystem" | "themeLight" | "themeDark" }[] = [
  { id: "system", icon: Monitor, key: "themeSystem" },
  { id: "light", icon: Sun, key: "themeLight" },
  { id: "dark", icon: Moon, key: "themeDark" },
];

function ThemeSwitch({
  locale,
  mode,
  onChange,
}: {
  locale: Locale;
  mode: ThemeMode;
  onChange: (mode: ThemeMode) => void;
}) {
  return (
    <div role="radiogroup" aria-label={t(locale, "theme")} className="flex h-9 items-center rounded-xl border border-border bg-soft p-0.5">
      {THEMES.map((item) => {
        const Icon = item.icon;
        const selected = mode === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={t(locale, item.key)}
            title={t(locale, item.key)}
            onClick={() => onChange(item.id)}
            className={`inline-flex size-8 items-center justify-center rounded-lg ${selected ? "bg-surface text-primary shadow-sm" : "text-muted"}`}
          >
            <Icon className="size-4" />
          </button>
        );
      })}
    </div>
  );
}

function LocaleSwitch({ locale, onChange }: { locale: Locale; onChange: (locale: Locale) => void }) {
  return (
    <div role="radiogroup" aria-label={t(locale, "language")} className="flex h-9 items-center rounded-xl border border-border bg-soft p-0.5 text-xs font-medium">
      {(["zh", "en"] as const).map((item) => (
        <button
          key={item}
          type="button"
          role="radio"
          aria-checked={locale === item}
          onClick={() => onChange(item)}
          className={`h-8 rounded-lg px-2 ${locale === item ? "bg-surface text-fg shadow-sm" : "text-muted"}`}
        >
          {item === "zh" ? "中" : "EN"}
        </button>
      ))}
    </div>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
      <rect width="28" height="28" rx="8" fill="#2f6bff" />
      <path d="M8 18.5 14 8l6 10.5H8Z" fill="white" />
      <path d="M10.2 18.5h7.6L14 12.2l-3.8 6.3Z" fill="#8eb0ff" />
    </svg>
  );
}
