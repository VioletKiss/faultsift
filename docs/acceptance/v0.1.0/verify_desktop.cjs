"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function integer(text) {
  const digits = String(text).trim().replaceAll(",", "");
  assert.match(digits, /^\d+$/);
  const value = Number(digits);
  assert.ok(Number.isSafeInteger(value));
  return value;
}

function clock(seconds) {
  return new Date(seconds * 1000).toISOString().slice(0, 19).replace("T", " ");
}

// This fixture uses ASCII bytes. The nominal 8 KiB boundaries are exact throughout it.
function decodeHex(text) {
  const hex = text.trim();
  if (!hex) return Buffer.alloc(0);
  const bytes = Buffer.from(hex.replaceAll(" ", ""), "hex");
  assert.equal(
    Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" "),
    hex,
  );
  return bytes;
}

async function verifyDesktop({ evaluate, until, oracle, logPath }) {
  const read = (fn, ...args) =>
    evaluate("(" + fn.toString() + ")(..." + JSON.stringify(args) + ")");
  const click = async (selector, label) => {
    const clicked = await read(
      (selector, label) => {
        const item = Array.from(document.querySelectorAll(selector)).find(
          (node) => label === null || node.textContent.trim() === label,
        );
        if (!item || item.disabled) return false;
        item.click();
        return true;
      },
      selector,
      label ?? null,
    );
    assert.ok(
      clicked,
      "Enabled UI control expected: " + selector + " " + (label || ""),
    );
  };
  const waitFor = (label, fn, ...args) => until(label, () => read(fn, ...args));
  const opening = await waitFor("ready summary and timeline", () => {
    const panel = document.querySelector(".timeline");
    const meta = document.querySelectorAll(".file-meta > span");
    if (!panel?.querySelector(".pager") || meta.length !== 3) return false;
    return {
      name: document.querySelector(".file-heading h1").textContent,
      meta: Array.from(meta, (n) => n.textContent),
      axis: panel.querySelector("header p").textContent,
      diagnostics: panel.querySelector("footer").textContent,
      rows: Array.from(panel.querySelectorAll("button.bucket"), (row) => ({
        minute: row.querySelector("time").textContent,
        warn: row.querySelector(".metric.warn").textContent,
        error: row.querySelector(".metric.error").textContent,
        patterns: row.querySelector(".metric.patterns").textContent,
      })),
      next: !panel.querySelector("button[aria-label='时间线下一页']").disabled,
    };
  });
  const diag = /^缺失时间\s+([\d,]+)\s+·\s+无效时间\s+([\d,]+)$/.exec(
    opening.diagnostics,
  );
  assert.ok(diag, opening.diagnostics);
  const summary = {
    name: opening.name,
    events: integer(opening.meta[0].replace("逻辑事件", "")),
    groups: integer(opening.meta[1].replace("个模式", "")),
    bytes: integer(opening.meta[2].replace("字节", "")),
    utc: opening.axis === "每分钟 · UTC",
    missing: integer(diag[1]),
    invalid: integer(diag[2]),
  };
  assert.deepEqual(summary, {
    name: path.basename(logPath),
    events: oracle.events,
    groups: oracle.groups.length,
    bytes: oracle.bytes,
    utc: true,
    missing: 0,
    invalid: 0,
  });
  assert.equal(opening.next, false);
  const buckets = opening.rows.map(({ minute, warn, error, patterns }) => {
    assert.match(minute, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    return {
      start: Date.parse(minute.replace(" ", "T") + ":00Z") / 1000,
      warn: integer(warn),
      error: integer(error),
      patterns: integer(patterns),
    };
  });
  assert.deepEqual(
    buckets,
    oracle.buckets.map(({ start, warn, error, patterns }) => ({
      start,
      warn,
      error,
      patterns,
    })),
  );

  const patternRows = async (caption, scoped) => {
    const result = await waitFor(
      "visible pattern list: " + caption,
      (caption) => {
        const panel = document.querySelector(".panel.patterns");
        if (
          panel?.querySelector("header p")?.textContent !== caption ||
          !panel.querySelector(".pager")
        )
          return false;
        return {
          next: !panel.querySelector("button[aria-label='模式下一页']")
            .disabled,
          rows: Array.from(panel.querySelectorAll("button.pattern"), (row) => ({
            logger: row.querySelector("strong").textContent,
            counts: row.querySelector("b").textContent,
          })),
        };
      },
      caption,
    );
    assert.equal(result.next, false);
    return result.rows.map(({ logger, counts }) => {
      const values = counts
        .trim()
        .split(/\s*\/\s*/)
        .map(integer);
      assert.equal(values.length, scoped ? 2 : 1);
      return {
        logger,
        count: values[0],
        global: scoped ? values[1] : values[0],
      };
    });
  };
  const global = await patternRows("整个文件", false);
  assert.deepEqual(
    global.map(({ logger, count }) => ({ logger, count })),
    oracle.groups.map(({ logger, count }) => ({ logger, count })),
  );
  const globalCounts = Object.fromEntries(
    global.map((g) => [g.logger, g.count]),
  );

  for (const [i, bucket] of buckets.entries()) {
    const minute = clock(bucket.start).slice(0, -3);
    assert.ok(
      await read((minute) => {
        const row = Array.from(document.querySelectorAll(".bucket")).find(
          (el) => el.querySelector("time").textContent === minute,
        );
        if (!row) return false;
        row.click();
        return true;
      }, minute),
    );
    const rows = await patternRows(clock(bucket.start) + " 起的一分钟", true);
    bucket.counts = Object.fromEntries(rows.map((r) => [r.logger, r.count]));
    bucket.globalCounts = Object.fromEntries(
      rows.map((r) => [r.logger, r.global]),
    );
    assert.equal(Object.keys(bucket.counts).length, rows.length);
    assert.deepEqual(bucket.counts, oracle.buckets[i].counts);
    for (const r of rows) assert.equal(r.global, globalCounts[r.logger]);
  }

  const fd = fs.openSync(logPath, "r");
  const groups = [];
  const sampleFilterStart = buckets.at(-1).start;
  try {
    for (const g of global) {
      const selected = await read((logger) => {
        const row = Array.from(
          document.querySelectorAll("button.pattern"),
        ).find((el) => el.querySelector("strong").textContent === logger);
        if (!row) return false;
        row.click();
        return true;
      }, g.logger);
      assert.ok(selected, "Expected group in final minute: " + g.logger);
      const group = { logger: g.logger, count: g.count };
      const expected = oracle.groups.find((entry) => entry.logger === g.logger);
      for (const which of ["first", "last"]) {
        const button = which === "first" ? "首个样本" : "末个样本";
        if (which === "last") await click(".segmented button", button);
        await waitFor(
          g.logger + " " + which + " ready",
          (logger, button) => {
            const panel = document.querySelector(".panel.evidence");
            return (
              panel?.querySelector("header p")?.textContent ===
                logger + " · 全文件样本" &&
              panel.querySelector(".segmented [aria-pressed=true]")
                ?.textContent === button &&
              !!panel.querySelector(".source-toolbar button")
            );
          },
          g.logger,
          button,
        );
        if (
          await read(
            () =>
              document
                .querySelector(".source-toolbar button")
                .getAttribute("aria-pressed") !== "true",
          )
        ) {
          await click(".source-toolbar button");
        }
        const target = expected[which];
        const digest = createHash("sha256");
        const pages = [],
          contextPages = [];
        let firstLine, lastLine, observedStart, observedEnd;
        async function pageAt(expectedStart) {
          const page = await waitFor(
            "hex evidence at " + expectedStart,
            (expectedStart) => {
              const panel = document.querySelector(".panel.evidence");
              const toolbar = panel?.querySelector(".source-toolbar");
              // v0.1.0 put the current page interval in the sample title.
              const sample =
                toolbar?.querySelector(".sample-range")?.textContent;
              const range = toolbar?.querySelector(".page-range")?.textContent;
              const counts =
                toolbar?.querySelector(".byte-counts")?.textContent;
              const split = sample != null || range != null || counts != null;
              const title = split
                ? sample
                : toolbar?.querySelector("span")?.textContent;
              const match = title?.match(
                /^样本行 (\d+)–(\d+) · 字节 \[(\d+),\s*(\d+)\)$/,
              );
              const bounds = split
                ? range?.match(/^本段字节 \[(\d+),\s*(\d+)\)$/)?.slice(1)
                : match?.slice(3);
              const mark = panel?.querySelector("pre mark");
              if (
                !mark ||
                toolbar.querySelector("button").getAttribute("aria-pressed") !==
                  "true" ||
                !match ||
                bounds?.[0] !== String(expectedStart)
              )
                return false;
              const pre = mark.parentElement;
              const nodes = Array.from(pre.childNodes);
              const before = nodes
                .slice(0, nodes.indexOf(mark))
                .map((n) => n.textContent)
                .join("");
              return {
                lines: [match[1], match[2]],
                start: bounds[0],
                end: bounds[1],
                split,
                sample,
                counts,
                full: pre.textContent,
                prefix: before,
                selected: mark.textContent,
              };
            },
            expectedStart,
          );
          const start = integer(page.start),
            end = integer(page.end);
          assert.deepEqual(page.lines.map(integer), [
            target.firstLine,
            target.lastLine,
          ]);
          firstLine = integer(page.lines[0]);
          lastLine = integer(page.lines[1]);
          const size = end - start;
          assert.ok(size > 0 && size <= 8195);
          assert.equal(
            end,
            start < target.start
              ? target.start
              : Math.min(start + 8192, summary.bytes),
          );
          const disk = Buffer.alloc(size);
          for (let n = 0; n < size; ) {
            const count = fs.readSync(fd, disk, n, size - n, start + n);
            assert.ok(count > 0, "Unexpected EOF at " + (start + n));
            n += count;
          }
          const displayed = decodeHex(page.full);
          assert.ok(
            displayed.equals(disk),
            "Page differs from fixture at " + start,
          );
          const selected = decodeHex(page.selected);
          const prefix = decodeHex(page.prefix).length;
          const a = Math.min(size, Math.max(0, target.start - start));
          const b = Math.min(size, Math.max(0, target.end - start));
          if (page.split) {
            assert.equal(
              page.sample,
              `样本行 ${target.firstLine}–${target.lastLine} · 字节 [${target.start}, ${target.end})`,
            );
            assert.equal(
              page.counts,
              `样本 ${b - a} 字节 · 上下文 ${size - (b - a)} 字节`,
            );
          }
          assert.equal(prefix, a);
          assert.ok(
            selected.equals(disk.subarray(a, b)),
            "Highlight differs at " + (start + a),
          );
          return { start, end, selected, selectedStart: start + prefix };
        }

        let page = await pageAt(target.start);
        if (page.start > 0) {
          await click(".source-nav button", "← 上一段");
          const previous = await pageAt(Math.max(0, target.start - 8192));
          assert.equal(previous.end, target.start);
          assert.equal(previous.selected.length, 0);
          contextPages.push([previous.start, previous.end]);
          await click(".source-nav button", "回到样本");
          page = await pageAt(target.start);
        }
        for (;;) {
          assert.ok(page.selected.length > 0);
          if (observedStart === undefined) observedStart = page.selectedStart;
          else assert.equal(page.selectedStart, observedEnd);
          observedEnd = page.selectedStart + page.selected.length;
          digest.update(page.selected);
          pages.push([page.start, page.end]);
          if (observedEnd === target.end) break;
          await click(".source-nav button", "下一段 →");
          page = await pageAt(page.end);
        }
        if (!contextPages.length && page.end < summary.bytes) {
          await click(".source-nav button", "下一段 →");
          const next = await pageAt(page.end);
          assert.equal(next.selected.length, 0);
          contextPages.push([next.start, next.end]);
        }
        const sha256 = digest.digest("hex");
        assert.deepEqual(
          [observedStart, observedEnd, sha256],
          [target.start, target.end, target.sha256],
        );
        group[which] = {
          firstLine,
          lastLine,
          start: observedStart,
          end: observedEnd,
          sha256,
          pages,
          contextPages,
        };
      }
      groups.push(group);
    }
  } finally {
    fs.closeSync(fd);
  }
  return { summary, buckets, groups, sampleFilterStart };
}

module.exports = { verifyDesktop };
