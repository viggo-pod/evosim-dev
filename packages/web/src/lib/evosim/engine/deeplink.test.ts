import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatDeepLink, parseDeepLink } from "./deeplink.ts";

describe("workbench deep link hash", () => {
  it("treats empty hashes as an empty link", () => {
    assert.deepEqual(parseDeepLink(""), {});
    assert.deepEqual(parseDeepLink("#"), {});
    assert.equal(formatDeepLink({}), "");
    assert.equal(formatDeepLink({ layout: "", node: "", query: "" }), "");
    assert.deepEqual(parseDeepLink(formatDeepLink({})), {});
  });

  it("roundtrips a full link including a Chinese query", () => {
    const link = { layout: "hierarchy", node: "order-service", query: "支付" };
    const hash = formatDeepLink(link);
    assert.equal(hash, "#layout=hierarchy&node=order-service&q=%E6%94%AF%E4%BB%98");
    assert.deepEqual(parseDeepLink(hash), link);
    assert.deepEqual(parseDeepLink("#layout=hierarchy&node=order-service&q=支付"), link);
    assert.deepEqual(parseDeepLink(formatDeepLink(link)), link);
  });

  it("drops unknown keys and empty values", () => {
    assert.deepEqual(
      parseDeepLink("#foo=bar&layout=hierarchy&node=&q=&extra=1&node=order-service"),
      { layout: "hierarchy", node: "order-service" },
    );
    assert.deepEqual(parseDeepLink("#unknown=value"), {});
    assert.equal(formatDeepLink({ layout: "hierarchy" }), "#layout=hierarchy");
    assert.equal(formatDeepLink({ query: "支付" }), "#q=%E6%94%AF%E4%BB%98");
  });

  it("does not throw on bad percent-encoding and keeps the raw value", () => {
    assert.doesNotThrow(() => parseDeepLink("#q=%"));
    assert.deepEqual(parseDeepLink("#q=%"), { query: "%" });
    assert.deepEqual(parseDeepLink("#layout=%ZZ&node=%E0%A4%A"), {
      layout: "%ZZ",
      node: "%E0%A4%A",
    });
    assert.deepEqual(parseDeepLink("#q=hello%20world%"), { query: "hello%20world%" });
  });
});
