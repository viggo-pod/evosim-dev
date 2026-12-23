import { ChevronRight, Folder, Info, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useEvosim } from "@/lib/evosim/store";

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function TopBar() {
  const togglePalette = useEvosim((state) => state.togglePalette);
  const [info, setInfo] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const api = useEvosim.getState();
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && (key === "k" || key === "p")) {
        event.preventDefault();
        api.togglePalette();
        return;
      }
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      api.togglePalette();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-3 border-b border-border bg-white px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <Logo />
        <span className="text-[15px] font-semibold tracking-tight text-fg">EvoSim</span>
        <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
        <nav aria-label="空间" className="hidden min-w-0 items-center gap-1 text-sm text-muted md:flex">
          <Folder className="size-4" aria-hidden />
          <span>星港零售</span>
          <ChevronRight className="size-3.5" aria-hidden />
          <span className="text-fg">订单履约</span>
        </nav>
        <span className="truncate text-sm text-fg sm:hidden">订单履约</span>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={() => togglePalette(true)}
          className="hidden h-9 w-72 items-center gap-2 rounded-xl border border-border bg-[#f7f8fb] px-3 text-sm text-muted lg:flex"
        >
          <Search className="size-4" aria-hidden />
          <span className="flex-1 text-left">搜索节点或命令</span>
          <kbd className="rounded-md border border-border bg-white px-1.5 py-0.5 text-[11px] text-muted">Ctrl P</kbd>
        </button>
        <button
          type="button"
          aria-label="搜索"
          onClick={() => togglePalette(true)}
          className="inline-flex size-9 items-center justify-center rounded-xl text-muted lg:hidden"
        >
          <Search className="size-4" />
        </button>
        <button
          type="button"
          aria-label="关于"
          aria-expanded={info}
          onClick={() => setInfo((value) => !value)}
          className="inline-flex size-9 items-center justify-center rounded-full text-muted"
        >
          <Info className="size-4" />
        </button>
      </div>
      {info ? (
        <p className="absolute top-14 right-4 z-20 w-72 rounded-xl border border-border bg-white p-3 text-sm text-muted shadow-lg">
          订单履约画布。层级树和思维导图只读，节点按设计、代码、文档分组。
        </p>
      ) : null}
    </header>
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
