import { useEffect, useState } from "react";
import { identityFromText } from "@/lib/evosim/engine";
import { canSee, objectAccess } from "@/lib/evosim/engine/wave3";
import { useEvosim } from "@/lib/evosim/store";
import { ACCESS_LABEL, STATUS_LABEL, STATUSES } from "@/lib/evosim/types";
import type { ObjectStatus } from "@/lib/evosim/types";

const paneClass =
  "flex min-h-0 w-full min-w-0 max-lg:max-h-44 flex-col gap-3 overflow-x-hidden overflow-y-auto border-t border-border bg-surface p-3 font-sans lg:h-full lg:w-96 lg:shrink-0 lg:border-t-0";

const fieldClass =
  "h-11 w-full min-w-0 rounded-lg border border-border bg-bg px-3 text-fg placeholder:text-muted";

const buttonClass =
  "min-h-11 whitespace-normal rounded-lg border border-border bg-bg px-3 text-left text-fg";

function shortHash(value: string) {
  return value.slice(0, 10);
}

export function Inspector() {
  const objects = useEvosim((state) => state.objects);
  const selectedId = useEvosim((state) => state.selectedId);
  const tags = useEvosim((state) => state.tags);
  const diagnostics = useEvosim((state) => state.diagnostics);
  const notice = useEvosim((state) => state.notice);
  const acceptance = useEvosim((state) => state.acceptance);
  const owlText = useEvosim((state) => state.owlText);
  const trySetTitle = useEvosim((state) => state.trySetTitle);
  const trySetStatus = useEvosim((state) => state.trySetStatus);
  const tryAddRelation = useEvosim((state) => state.tryAddRelation);
  const setObjectTags = useEvosim((state) => state.setObjectTags);
  const renameLinkedFile = useEvosim((state) => state.renameLinkedFile);
  const touchLinkedFile = useEvosim((state) => state.touchLinkedFile);
  const runChecks = useEvosim((state) => state.runChecks);
  const checkOwl = useEvosim((state) => state.checkOwl);
  const checkCycle = useEvosim((state) => state.checkCycle);
  const filePath = useEvosim((state) => state.filePath);
  const fileText = useEvosim((state) => state.fileText);
  const writeFile = useEvosim((state) => state.writeFile);
  const acceptFileRevision = useEvosim((state) => state.acceptFileRevision);
  const role = useEvosim((state) => state.role);

  const raw = objects.find((item) => item.objectId === selectedId) ?? null;
  const object = raw && canSee(role, objectAccess(raw)) ? raw : null;
  const currentTags = object ? (tags[object.objectId] ?? []) : [];
  const [titleDraft, setTitleDraft] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [fileDraft, setFileDraft] = useState(fileText);

  useEffect(() => {
    setTitleDraft(object?.title ?? "");
  }, [object?.objectId, object?.title]);

  useEffect(() => {
    setTagDraft("");
  }, [object?.objectId]);

  useEffect(() => {
    setFileDraft(fileText);
  }, [fileText]);

  const objectDiagnostics = object
    ? diagnostics.filter((item) => item.objectId === object.objectId)
    : [];

  return (
    <aside className={paneClass} aria-label="检查器">
      <h2 className="text-fg">检查器</h2>
      {object ? (
        <>
          <p className="font-mono text-muted">
            {object.objectType} · {ACCESS_LABEL[objectAccess(object)]}
          </p>
          <label className="flex flex-col gap-1 text-muted">
            标题
            <input
              aria-label="标题"
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={() => trySetTitle(object.objectId, titleDraft)}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-muted">
            状态
            <select
              aria-label="状态"
              value={object.properties.status}
              onChange={(event) => {
                const next = event.target.value as ObjectStatus;
                if (STATUSES.includes(next)) trySetStatus(object.objectId, next);
              }}
              className={fieldClass}
            >
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABEL[status]}
                </option>
              ))}
            </select>
          </label>
          <p className="text-fg">{object.properties.summary}</p>
          {typeof object.properties.completion === "number" ? (
            <p className="text-fg">完成度 {object.properties.completion}%</p>
          ) : null}
          <section className="flex flex-col gap-2">
            <h3 className="text-muted">关系</h3>
            <ul className="flex flex-col gap-1">
              {object.relations.map((relation) => {
                const target = objects.find((item) => item.objectId === relation.targetId);
                return (
                  <li key={relation.id} className="min-w-0 break-all text-fg">
                    {relation.kind} → {target?.title ?? relation.targetId}
                  </li>
                );
              })}
            </ul>
          </section>
          <button
            type="button"
            onClick={() => tryAddRelation("dec-lockstep", "tracesTo", "req-hit")}
            className={`${buttonClass} max-w-full text-left`}
          >
            验收：第二条 tracesTo（应被拒绝）
          </button>
          <section className="flex flex-col gap-2">
            <h3 className="text-muted">来源</h3>
            <ul className="flex flex-col gap-2">
              {object.sources.map((source) => (
                <li key={`${source.path}-${source.integrityHash}`} className="min-w-0 break-all text-fg">
                  <div>{source.path}</div>
                  <div className="font-mono text-muted">{source.kind}</div>
                  <div className="font-mono text-muted">sampledHash {shortHash(source.sampledHash)}</div>
                  <div className="font-mono text-muted">integrityHash {shortHash(source.integrityHash)}</div>
                  {source.stale ? <div className="text-danger">引用过期</div> : null}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={renameLinkedFile} className={buttonClass}>
                重绑改名
              </button>
              <button type="button" onClick={touchLinkedFile} className={buttonClass}>
                改文件标过期
              </button>
              <button type="button" onClick={acceptFileRevision} className={buttonClass}>
                接受修订
              </button>
            </div>
            <FileDraft path={filePath} draft={fileDraft} onChange={setFileDraft} onSave={() => writeFile(fileDraft)} />
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-muted">标签</h3>
            <ul className="flex flex-wrap gap-2">
              {currentTags.map((tag) => (
                <li key={tag} className="rounded-lg border border-border bg-bg px-2 py-1 text-fg">
                  {tag}
                </li>
              ))}
            </ul>
            <div className="flex min-w-0 flex-wrap gap-2">
              <input
                aria-label="新标签"
                value={tagDraft}
                onChange={(event) => setTagDraft(event.target.value)}
                placeholder="新标签"
                className={`${fieldClass} min-w-0 flex-1`}
              />
              <button
                type="button"
                onClick={() => setObjectTags(object.objectId, [...currentTags, tagDraft])}
                className={buttonClass}
              >
                打标
              </button>
              <button
                type="button"
                onClick={() => setObjectTags(object.objectId, [...currentTags, "量子战斗"])}
                className="h-11 rounded-lg border border-border px-3 text-danger"
              >
                幻觉标签
              </button>
            </div>
          </section>
          {objectDiagnostics.length > 0 ? (
            <section className="flex flex-col gap-1">
              <h3 className="text-muted">诊断</h3>
              {objectDiagnostics.map((item) => (
                <p key={`${item.field}-${item.message}`} className="text-danger">
                  {item.field}：{item.message}
                </p>
              ))}
            </section>
          ) : null}
        </>
      ) : selectedId ? (
        <p className="text-muted">当前角色看不到这个对象。</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-muted">选一个节点</p>
          <button
            type="button"
            onClick={() => tryAddRelation("dec-lockstep", "tracesTo", "req-hit")}
            className={`${buttonClass} max-w-full text-left`}
          >
            验收：第二条 tracesTo（应被拒绝）
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={renameLinkedFile} className={buttonClass}>
              重绑改名
            </button>
            <button type="button" onClick={touchLinkedFile} className={buttonClass}>
              改文件标过期
            </button>
          </div>
        </div>
      )}
      {notice ? <p className="text-fg">{notice}</p> : null}
      <section className="flex flex-col gap-2">
        <h3 className="text-muted">验收</h3>
        <button type="button" onClick={runChecks} className="h-11 rounded-lg bg-primary px-3 text-primary-fg">
          跑验收
        </button>
        {acceptance.length > 0 ? (
          <p className={acceptance.every((row) => row.pass) ? "text-primary" : "text-danger"}>
            {acceptance.filter((row) => row.pass).length}/{acceptance.length} 通过
          </p>
        ) : null}
        <ul className="flex flex-col gap-1">
          {acceptance.map((row) => (
            <li key={row.id} className={row.pass ? "text-primary" : "text-danger"}>
              <span className="font-mono">{row.id}</span> {row.detail}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={checkOwl} className={buttonClass}>
            OWL 往返
          </button>
          <button type="button" onClick={checkCycle} className={buttonClass}>
            拒绝类型环
          </button>
        </div>
        {owlText ? (
          <pre className="font-mono text-muted overflow-auto max-h-32">{owlText.slice(0, 400)}</pre>
        ) : null}
      </section>
    </aside>
  );
}

function FileDraft({
  path,
  draft,
  onChange,
  onSave,
}: {
  path: string;
  draft: string;
  onChange: (value: string) => void;
  onSave: () => void;
}) {
  const live = identityFromText(path, draft);
  return (
    <div className="flex flex-col gap-2">
      <p className="font-mono text-muted">{path}</p>
      <textarea
        aria-label="绑定文件"
        value={draft}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onSave}
        rows={4}
        className="w-full min-w-0 resize-y rounded-lg border border-border bg-bg px-3 py-2 font-mono text-fg"
      />
      {live.ok ? (
        <p className="font-mono text-muted">
          当前 integrity {live.identity.integrityHash.slice(0, 10)}
        </p>
      ) : (
        <p className="text-danger">空文件</p>
      )}
    </div>
  );
}
