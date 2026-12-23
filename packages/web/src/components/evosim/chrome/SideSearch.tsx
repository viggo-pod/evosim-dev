import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { visibleObjects } from "@/lib/evosim/engine/wave3";
import { useEvosim } from "@/lib/evosim/store";

const paneClass =
  "flex min-h-0 w-full min-w-0 max-lg:max-h-40 flex-col gap-3 overflow-x-hidden overflow-y-auto border-b border-border bg-surface p-3 font-sans lg:h-full lg:w-80 lg:shrink-0 lg:border-b-0";

export function SideSearch() {
  const query = useEvosim((state) => state.query);
  const hits = useEvosim((state) => state.hits);
  const objects = useEvosim((state) => state.objects);
  const role = useEvosim((state) => state.role);
  const visible = visibleObjects(objects, role);
  const selectedId = useEvosim((state) => state.selectedId);
  const searchFocusNonce = useEvosim((state) => state.searchFocusNonce);
  const ragStatus = useEvosim((state) => state.ragStatus);
  const setQuery = useEvosim((state) => state.setQuery);
  const select = useEvosim((state) => state.select);
  const associateExternal = useEvosim((state) => state.associateExternal);
  const inputRef = useRef<HTMLInputElement>(null);
  const [ragText, setRagText] = useState("");

  useEffect(() => {
    if (searchFocusNonce === 0) return;
    inputRef.current?.focus();
  }, [searchFocusNonce]);

  const fillAndAssociate = (text: string) => {
    setRagText(text);
    associateExternal(text);
  };

  return (
    <aside className={paneClass} aria-label="检索">
      <h2 className="text-fg">检索</h2>
      <div className="relative min-w-0">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索，或 type:Module、tag:结算、战头"
          aria-label="检索"
          className="h-11 w-full min-w-0 rounded-lg border border-border bg-bg pr-3 pl-10 text-fg placeholder:text-muted"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setQuery("战头")}
          className="h-11 rounded-lg border border-border bg-bg px-3 text-fg"
        >
          战头
        </button>
        <button
          type="button"
          onClick={() => setQuery("type:Module status:done")}
          className="h-11 max-w-full rounded-lg border border-border bg-bg px-3 text-left text-fg"
        >
          type:Module status:done
        </button>
      </div>
      {query.trim() === "" ? (
        <p className="text-muted">当前角色可见 {visible.length} 个对象。输入关键字、type: 或 tag: 后再列出。</p>
      ) : hits.length === 0 ? (
        <p className="text-muted">没有命中</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {hits.map((hit) => {
            const objectType = visible.find((item) => item.objectId === hit.objectId)?.objectType;
            const selected = hit.objectId === selectedId;
            return (
              <li key={hit.objectId}>
                <button
                  type="button"
                  onClick={() => select(hit.objectId)}
                  className={`flex min-h-11 w-full min-w-0 flex-col rounded-lg border px-3 py-2 text-left ${
                    selected ? "border-primary bg-primary text-primary-fg" : "border-border bg-bg text-fg"
                  }`}
                >
                  <span className="truncate">{hit.title}</span>
                  {objectType ? <span className="font-mono">{objectType}</span> : null}
                  <span className={selected ? "text-primary-fg" : "text-muted"}>{hit.reason}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <section className="flex flex-col gap-2">
        <h3 className="text-muted">外部文档</h3>
        <input
          value={ragText}
          onChange={(event) => setRagText(event.target.value)}
          placeholder="粘贴外部文档"
          aria-label="外部文档"
          className="h-11 w-full min-w-0 rounded-lg border border-border bg-bg px-3 text-fg placeholder:text-muted"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => associateExternal(ragText)}
            className="h-11 rounded-lg bg-primary px-3 text-primary-fg"
          >
            关联外部文档
          </button>
          <button
            type="button"
            onClick={() => fillAndAssociate("番茄炒蛋食谱")}
            className="h-11 rounded-lg border border-border bg-bg px-3 text-fg"
          >
            番茄炒蛋食谱
          </button>
          <button
            type="button"
            onClick={() => fillAndAssociate("支付 延迟补偿")}
            className="h-11 rounded-lg border border-border bg-bg px-3 text-fg"
          >
            支付 延迟补偿
          </button>
        </div>
        {ragStatus ? <p className="text-fg">{ragStatus}</p> : null}
      </section>
    </aside>
  );
}
