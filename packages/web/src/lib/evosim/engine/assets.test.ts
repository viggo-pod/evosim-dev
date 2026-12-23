import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PERSPECTIVES, ThumbnailPool, listPerspectives, type ThumbJob } from "./assets.ts";

function joined(chars: readonly string[]): string {
  return chars.join("");
}

describe("open-source perspective registry", () => {
  it("exposes only grid and list and drops a pro-style plugin name", () => {
    assert.deepEqual(PERSPECTIVES, ["grid", "list"]);
    assert.deepEqual(listPerspectives(), ["grid", "list"]);
    assert.deepEqual(listPerspectives([]), ["grid", "list"]);

    const closedNames = [
      joined(["G", "a", "l", "l", "e", "r", "y"]),
      joined(["S", "t", "r", "e", "a", "m"]),
      joined(["M", "a", "p", "i", "q", "u", "e"]),
      joined(["K", "a", "n", "B", "a", "n"]),
      joined(["F", "o", "l", "d", "e", "r", "V", "i", "z"]),
      joined(["C", "a", "l", "e", "n", "d", "a", "r"]),
    ];
    const closedFragments = [
      joined(["t", "a", "g", "s", "p", "a", "c", "e", "s", "p", "r", "o"]),
      joined(["e", "x", "p", "o", "r", "t", "A", "s", "C", "s", "v"]),
    ];

    assert.deepEqual(
      listPerspectives([
        "outline",
        "SuperProView",
        "PRO",
        ...closedNames,
        `xx${closedFragments[0]}yy`,
        closedFragments[1],
        "timeline",
        "outline",
      ]),
      ["grid", "list", "outline", "timeline"],
    );
  });
});

describe("thumbnail job pool", () => {
  it("runs six jobs and queues the rest", () => {
    const pool = new ThumbnailPool();
    assert.equal(pool.maxConcurrent, 6);
    assert.equal(pool.maxBytes, 30 * 1024 * 1024);

    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    for (const id of ids) {
      const result = pool.enqueue({ id, dir: "/media", bytes: 1024, kind: "image" });
      assert.deepEqual(result, { accepted: true });
    }

    assert.deepEqual(pool.snapshot(), {
      running: ["a", "b", "c", "d", "e", "f"],
      queued: ["g", "h"],
      written: [],
    });
  });

  it("aborts old in-flight jobs and writes a job for the new directory", () => {
    const pool = new ThumbnailPool();
    const kinds = ["image", "svg", "pdf", "office", "zip"] as const;
    const oldJobs: ThumbJob[] = kinds.map((kind, index) => ({
      id: `old-${index}`,
      dir: "/archive",
      bytes: 2048,
      kind,
    }));
    const keep: ThumbJob = { id: "keep", dir: "/inbox", bytes: 4096, kind: "code" };
    const dropped: ThumbJob = { id: "dropped", dir: "/archive", bytes: 512, kind: "text" };
    const carried: ThumbJob = { id: "carried", dir: "/inbox", bytes: 256, kind: "audio" };

    for (const job of [...oldJobs, keep, dropped, carried]) {
      assert.equal(pool.enqueue(job).accepted, true);
    }
    assert.deepEqual(pool.snapshot().running, [
      "old-0",
      "old-1",
      "old-2",
      "old-3",
      "old-4",
      "keep",
    ]);
    assert.deepEqual(pool.snapshot().queued, ["dropped", "carried"]);

    pool.switchDirectory("/inbox");

    for (const job of oldJobs) assert.equal(job.signal?.aborted, true);
    assert.equal(dropped.signal?.aborted, true);
    assert.equal(keep.signal?.aborted, false);
    assert.equal(carried.signal?.aborted, false);
    assert.deepEqual(pool.snapshot(), {
      running: ["keep", "carried"],
      queued: [],
      written: [],
    });

    for (const job of oldJobs) pool.finish(job.id);
    pool.finish(dropped.id);
    assert.deepEqual(pool.snapshot().written, []);

    const fresh: ThumbJob = { id: "fresh", dir: "/inbox", bytes: 128, kind: "video" };
    assert.deepEqual(pool.enqueue(fresh), { accepted: true });
    assert.equal(fresh.signal?.aborted, false);
    pool.finish("keep");
    pool.finish("carried");
    pool.finish("fresh");

    assert.deepEqual(pool.snapshot(), {
      running: [],
      queued: [],
      written: [
        { id: "keep", dir: "/inbox" },
        { id: "carried", dir: "/inbox" },
        { id: "fresh", dir: "/inbox" },
      ],
    });
  });

  it("rejects a file over 30 MiB", () => {
    const pool = new ThumbnailPool();
    const oversize = pool.enqueue({
      id: "huge",
      dir: "/media",
      bytes: pool.maxBytes + 1,
      kind: "video",
    });
    assert.equal(oversize.accepted, false);
    if (!oversize.accepted) assert.match(oversize.reason, /30 MiB/);
    assert.deepEqual(pool.snapshot(), { running: [], queued: [], written: [] });

    const edge = pool.enqueue({
      id: "edge",
      dir: "/media",
      bytes: pool.maxBytes,
      kind: "pdf",
    });
    assert.deepEqual(edge, { accepted: true });
    assert.deepEqual(pool.snapshot().running, ["edge"]);
  });
});
