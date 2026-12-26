export const SOURCE_HREF = "https://github.com/viggo-pod/evosim-dev/tree/codex/wave-spec2agent-e2e";

const ATTRIBUTION =
  "Spacedrive Copyright 2026 Spacedrive Technology Inc., Apache-2.0; knovum Copyright (c) 2026 Zan, MIT; mind-map Copyright (c) 2021-2023 The MindMap Team, MIT; TagSpaces Authors MIT packages only.";

export function SourceNotice() {
  return (
    <footer className="shrink-0 border-t border-border bg-surface px-4 py-1.5 text-xs text-muted">
      <a href={SOURCE_HREF} className="font-medium text-primary" title="AGPL-3.0 §13">
        「对应源码」 Corresponding Source
      </a>
      <span className="mx-2" aria-hidden>
        ·
      </span>
      <span>{ATTRIBUTION}</span>
    </footer>
  );
}
