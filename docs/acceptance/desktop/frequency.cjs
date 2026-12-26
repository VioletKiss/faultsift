const assert = require("node:assert/strict");

// Group numbers below are one-based. Only groups 1, 2 and 40 occur at 00:03.
// Group 1 wins that minute. Groups 40 and 43 tie globally on separate pages.
const line = (name, id, minute = "17") =>
  "1970-" +
  (minute ? "01-01" : "02-30") +
  " 00:" +
  (minute ?? "00") +
  ":00,000 [main] ERROR orders." +
  name +
  " - orderId=" +
  id +
  "\n";
const head = line("Minute", 11);
// A line of identifier characters could be parsed as an exception class.
const first = head + "#".repeat(8191 - head.length) + "\r\n";
const prefix =
  first +
  line("Current", 22, "03") +
  Array.from({ length: 37 }, (_, i) => line("Other" + (i + 3), 30)).join("");
const winner = line("Global", 71, null);
const beforeLast =
  prefix +
  winner +
  line("Other41", 41) +
  line("Other42", 42) +
  line("Peer", 80, null).repeat(5) +
  line("Minute", 12, "03") +
  line("Minute", 13, "03") +
  line("Global", 72, null).repeat(3);
const last = line("Global", 75, "03");
const frequencyFixture = Buffer.from(beforeLast + last);
assert(frequencyFixture.length < 128 * 1024);

const local = "定位最高频 · 2 次";
const globalTie = "定位全文件并列最高频 · 5 次";
const minute = "1970-01-01 00:03";

function readScope() {
  const $ = (s) => document.querySelector(s);
  const all = (s) => [...document.querySelectorAll(s)];
  const rows = all(".pattern");
  const selected = all(".pattern[aria-pressed=true]");
  const row = selected[0];
  const active = $(".frequent-pattern");
  const pane = $(".patterns .rows").getBoundingClientRect();
  function visible(el) {
    const r = el.getBoundingClientRect();
    return (
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      r.width > 0 &&
      r.height > 0 &&
      r.top >= Math.max(0, pane.top) - 0.5 &&
      r.bottom <= Math.min(innerHeight, pane.bottom) + 0.5 &&
      r.left >= Math.max(0, pane.left) - 0.5 &&
      r.right <= Math.min(innerWidth, pane.right) + 0.5 &&
      el.contains(
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      )
    );
  }
  function rendered(el) {
    return (
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      el.clientWidth > 0 &&
      el.clientHeight > 0 &&
      el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollHeight <= el.clientHeight + 1
    );
  }
  const source = $(".source-text");
  return {
    compact: innerWidth === 660 && innerHeight === 520,
    minute: all(".bucket[aria-pressed=true] time").map((t) => t.textContent),
    page: $(".patterns .pager > span").textContent,
    jump:
      active && !active.disabled && rendered(active) ? active.innerText : null,
    title: active?.title ?? "",
    rows: rows.map((r) =>
      ["strong", "small", "b"].map((selector) => {
        const field = r.querySelector(selector);
        return rendered(field) ? field.textContent : null;
      }),
    ),
    notes: rows.map((r) =>
      [...r.querySelectorAll(".preview-minute")].map((n) =>
        rendered(n) && visible(n) ? n.innerText : null,
      ),
    ),
    selected: selected.map((r) => rows.indexOf(r)),
    focused: !!row && row === document.activeElement && visible(row),
    sample: $(".segmented button[aria-pressed=true]")?.textContent,
    hex: $(".source-toolbar button")?.ariaPressed,
    sampleRange: $(".sample-range")?.textContent,
    range: $(".page-range")?.textContent,
    text: source?.textContent,
    mark: source?.querySelector("mark")?.textContent,
    description: source?.getAttribute("aria-description"),
    edges: all(".source-ranges .line-continuation").map((e) =>
      rendered(e) ? e.innerText : null,
    ),
    byte: source?.querySelector("mark [data-byte-target]")?.textContent ?? null,
    byteFocus: source === document.activeElement,
    address: $(".byte-address")?.textContent ?? null,
  };
}

function verifyPreview(s) {
  assert(s.compact);
  assert.deepEqual(s.minute, [minute]);
  assert.equal(s.page, "1–3 / 3");
  assert.equal(s.jump, local);
  assert.deepEqual(s.rows, [
    ["orders.Minute", "orderId=11", "2 / 3"],
    ["orders.Current", "orderId=22", "1 / 1"],
    ["orders.Global", "orderId=71", "1 / 5"],
  ]);
  assert.deepEqual(
    s.notes,
    [
      ["预览来自其他分钟 · 1970-01-01 00:17 日志本地时间"],
      [],
      ["预览无有效时间"],
    ],
    "minute preview provenance",
  );
}

function verifyEvidence(s, start, end, sample, hex) {
  const render = (bytes) =>
    hex ? bytes.toString("hex").match(/../g).join(" ") : bytes.toString();
  assert.equal(s.hex, String(hex));
  assert.equal(s.range, "本段字节 [" + start + ", " + end + ")");
  assert(
    s.text === render(frequencyFixture.subarray(start, end)),
    "wrong evidence page",
  );
  assert(s.mark === render(sample), "wrong highlighted bytes");
}

function verifySplit(s, lf) {
  assert(s.compact);
  assert.deepEqual(s.minute, [minute]);
  assert.deepEqual(s.selected, [0]);
  assert.deepEqual(s.rows[0], ["orders.Minute", "orderId=11", "2 / 3"]);
  assert.equal(s.sample, "首个样本");
  assert.equal(s.sampleRange, "样本行 1–2 · 字节 [0, 8193)");
  const hint = lf
    ? "首行接续上一段（首字节 LF 与上段 CR 组成 CRLF）"
    : "末行延续到下一段（末字节 CR 与下段 LF 组成 CRLF）";
  assert.deepEqual(s.edges, [hint], "split CRLF edge");
  assert.equal(
    s.description,
    lf
      ? hint
      : hint +
          "。选中原文后，点击十六进制或按 Ctrl+Enter 定位选区首字节并查看字节范围",
  );
  if (lf) {
    assert(s.byteFocus);
    assert.equal(s.address, "字节 8192 · 样本内");
    assert.equal(s.byte, "0a");
    verifyEvidence(s, 8192, frequencyFixture.length, Buffer.from("\n"), true);
  } else {
    assert(s.focused);
    assert.equal(s.byte, null);
    verifyEvidence(s, 0, 8192, Buffer.from(first.slice(0, -1)), false);
  }
}

function verifyGlobal(s, phase) {
  assert(s.compact);
  assert.deepEqual(s.minute, []);
  assert.equal(s.jump, globalTie);
  assert(s.title.includes("按列表顺序定位第一个"));
  assert.equal(s.page, "21–40 / 43");
  assert.equal(s.rows.length, 20);
  assert.deepEqual(s.selected, [19]);
  assert.deepEqual(s.rows[19], ["orders.Global", "orderId=71", "5"]);
  assert(s.notes.every((notes) => notes.length === 0));
  assert.deepEqual(s.edges, []);
  if (phase !== "last") assert(s.focused, "global winner focus or visibility");
  const isFirst = phase === "first";
  assert.equal(
    s.sampleRange,
    isFirst
      ? "样本行 41–41 · 字节 [10656, 10720)"
      : "样本行 54–54 · 字节 [11480, 11544)",
  );
  assert.equal(s.sample, isFirst ? "首个样本" : "末个样本");
  verifyEvidence(
    s,
    isFirst ? prefix.length : beforeLast.length,
    frequencyFixture.length,
    Buffer.from(isFirst ? winner : last),
    !isFirst,
  );
}

async function exerciseFrequency({
  evaluate,
  wait,
  enter,
  submitByte,
  checks,
}) {
  const read = () => evaluate("(" + readScope + ")()");
  const done = (name) => checks.push({ name: "frequency " + name });
  await enter(".bucket", "00:03");
  await wait(
    "minute patterns",
    "document.querySelectorAll('.pattern').length===3",
  );
  await evaluate(
    "document.querySelector('.patterns .rows').scrollIntoView({block:'center',behavior:'instant'})",
  );
  verifyPreview(await read());
  done("preview");
  await enter(".frequent-pattern", local);
  await wait(
    "minute evidence",
    "!!document.querySelector('.source-text mark')",
  );
  verifySplit(await read(), false);
  done("split CR");
  await submitByte(8192);
  await wait(
    "LF marker",
    "!!document.querySelector('.source-text:focus [data-byte-target]')",
  );
  verifySplit(await read(), true);
  done("split LF");
  await enter(".scope-actions button", "全部时间");
  await wait(
    "whole file",
    "document.querySelector('.patterns .pager > span')?.textContent==='1–20 / 43'",
  );
  assert.equal((await read()).jump, globalTie, "whole-file tie");
  await enter(".frequent-pattern", globalTie);
  await wait(
    "global evidence",
    "!!document.querySelector('.source-text mark')",
  );
  verifyGlobal(await read(), "first");
  done("global");
  await enter(".segmented button", "末个样本");
  await wait(
    "last evidence",
    "document.querySelector('.segmented button:last-child[aria-pressed=true]') && !!document.querySelector('.source-text mark')",
  );
  await enter(".source-toolbar button", "十六进制");
  await wait(
    "last hex",
    "!!document.querySelector('.source-toolbar button[aria-pressed=true]')",
  );
  verifyGlobal(await read(), "last");
  done("last");
  await enter(".frequent-pattern", globalTie);
  await wait(
    "repeat focus",
    "!!document.querySelector('.pattern:focus[aria-pressed=true]')",
  );
  verifyGlobal(await read(), "repeat");
  done("repeat");
}

module.exports = {
  frequencyFixture,
  exerciseFrequency,
  verifyPreview,
  verifySplit,
  verifyGlobal,
};
