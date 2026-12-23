import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reasoningId, report, runReasoning, type Source } from "./reasoning.ts";

const question = "库存还够发货吗";
const domain = "order";

function source(partial: Partial<Source> & Pick<Source, "id" | "text">): Source {
  return {
    id: partial.id,
    domain: partial.domain ?? domain,
    text: partial.text,
    citation: partial.citation ?? "doc:order#1",
  };
}

describe("reasoning", () => {
  it("excludes a source from another domain", () => {
    const result = runReasoning({
      question,
      domain,
      sources: [
        source({ id: "in", text: "订单域库存充足", citation: "doc:order#stock" }),
        source({ id: "out", domain: "pay", text: "支付域余额不该出现", citation: "doc:pay#bal" }),
      ],
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(
      result.conclusions.map((item) => item.text),
      ["订单域库存充足"],
    );
    assert.equal(result.conclusions[0]?.citation, "doc:order#stock");
    assert.equal(result.conclusions[0]?.score, 80);
    assert.equal(result.quotaCharged, true);
    assert.equal(JSON.stringify(result).includes("支付域余额不该出现"), false);

    const foreignOnly = runReasoning({
      question,
      domain,
      sources: [source({ id: "out", domain: "pay", text: "只有别的域", citation: "doc:pay#1" })],
    });
    assert.deepEqual(foreignOnly, { ok: false, error: "缺少证据", quotaCharged: false });
  });

  it("drops an uncited source and does not charge quota when none remain", () => {
    const mixed = runReasoning({
      question,
      domain,
      sources: [
        source({ id: "cited", text: "有公开引用", citation: "doc:order#1" }),
        source({ id: "blank", text: "无引用猜测", citation: "" }),
        source({ id: "space", text: "空白引用", citation: "   " }),
      ],
    });
    assert.equal(mixed.ok, true);
    if (!mixed.ok) return;
    assert.deepEqual(mixed.conclusions, [
      { text: "有公开引用", citation: "doc:order#1", score: 80 },
    ]);

    const only = runReasoning({
      question,
      domain,
      sources: [source({ id: "blank", text: "不该被当成结论", citation: "" })],
    });
    assert.deepEqual(only, { ok: false, error: "缺少证据", quotaCharged: false });
    assert.equal("conclusions" in only, false);
    assert.equal(JSON.stringify(only).includes("不该被当成结论"), false);
  });

  it("does not charge quota or invent a conclusion on timeout", () => {
    for (const fail of ["timeout", "auth", "rate"] as const) {
      const result = runReasoning({
        question,
        domain,
        fail,
        sources: [source({ id: "real", text: "真实证据不该被猜出来", citation: "doc:order#1" })],
      });
      assert.deepEqual(result, { ok: false, error: "推理不可用", quotaCharged: false });
      assert.equal("conclusions" in result, false);
      assert.equal(JSON.stringify(result).includes("真实证据不该被猜出来"), false);
      assert.equal(report(reasoningId(question, domain), result).ok, false);
    }
  });

  it("uses the same id for the same question and domain", () => {
    const left = runReasoning({
      question,
      domain,
      fail: null,
      sources: [source({ id: "a", text: "甲", citation: "c1" })],
    });
    const right = runReasoning({
      question,
      domain,
      sources: [source({ id: "b", text: "乙", citation: "c2" })],
    });
    assert.equal(left.ok, true);
    assert.equal(right.ok, true);
    if (!left.ok || !right.ok) return;
    assert.equal(left.id, right.id);
    assert.equal(left.id, reasoningId(question, domain));
    assert.equal(left.id, `reason:${question.length}${domain}`);

    const reported = report(left.id, left);
    assert.deepEqual(reported, {
      ok: true,
      conclusions: [{ text: "甲", citation: "c1", score: 80 }],
    });
    assert.equal("quotaCharged" in reported, false);
    assert.deepEqual(report("reason:other", left), { ok: false, error: "没有报告" });

    const missing = runReasoning({ question, domain, sources: [] });
    assert.equal(missing.ok, false);
    assert.deepEqual(report(left.id, missing), { ok: false, error: "没有报告" });
  });
});
