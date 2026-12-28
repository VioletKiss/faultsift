const assert = require("node:assert/strict");
const { until } = require("../v0.1.0/run_desktop.cjs");
const { exerciseReplacement } = require("./replacement.cjs");
const { exerciseEdits } = require("./edits.cjs");
const { exerciseFeedback } = require("./feedback.cjs");
const { exercisePaging } = require("./paging.cjs");
const { exerciseOpenRetry } = require("./retry.cjs");
const { exerciseSessionReplies } = require("./session.cjs");
const { exerciseReaderReturn, exerciseSelection } = require("./selection.cjs");
const { exerciseReaderKeys } = require("./reader.cjs");
const { exercisePatterns } = require("./patterns.cjs");
const { exerciseClasses } = require("./classes.cjs");
const { exerciseBreaks } = require("./breaks.cjs");
const { exerciseFrequency } = require("./frequency.cjs");
const { exerciseReplies } = require("./replies.cjs");
const { exercisePeaks } = require("./peaks.cjs");
const { exerciseOverlap } = require("./overlap.cjs");
const { exerciseSource } = require("./source.cjs");
const { exerciseDeparture } = require("./departure.cjs");
const { exerciseEdges } = require("./edges.cjs");
const { exercisePreviews } = require("./preview.cjs");
const {
  checkActivity,
  checkMinute,
  readSampleMinute,
  verifySampleMinute,
} = require("./minutes.cjs");

const compact = { width: 660, height: 520 };
const pageSize = 8192;
const primary = "java.lang.IllegalStateException";
const cause = "java.net.SocketTimeoutException";
const logger = "orders.Dispatch";
const header = (minute, level = "ERROR") =>
  `1970-01-01T00:${minute}:00.000Z ${level} [ctx] 1 --- [app] [main] ` +
  `${logger.padEnd(40)} : 调用失败 ${primary} via ${cause}\n`;
const frame = "\tat payments.Dispatcher.run(Dispatcher.java:38)\n";
const main = primary + ": retry exhausted\n";

// Byte offsets are relative to a nonzero sample start. Both the header and
// the suppressed branch mention the same class before the real cause.
const prelude = Buffer.concat([
  Buffer.from(header("03", " INFO") + " ".repeat(11)),
  Buffer.from([0xff]),
  Buffer.from("\u202e"),
  Buffer.from([0xe2, 0x82]), // One truncated sequence, not two errors.
  Buffer.from("\u061c"),
  Buffer.from([0xff]),
  Buffer.from("\u2069\ufffd\n"), // A literal replacement character is valid.
]);
assert.equal(prelude.length, 207);
const primaryStart = Buffer.byteLength(header("17"));
const prefix = header("17") + main + frame.repeat(650);
const decoy = `\tSuppressed: ${cause}: ignored\n\t\tat other.run\nCaused by: `;
const causeStart = 4 * pageSize - 9;
const padding = causeStart - Buffer.byteLength(prefix + "\tat \n" + decoy);
const first = Buffer.from(
  prefix +
    "\tat " +
    "x".repeat(padding) +
    "\n" +
    decoy +
    cause +
    ": timeout\n" +
    frame.repeat(100),
);
const short = Buffer.from(
  header("03") + main + frame + `Caused by: ${cause}\n` + frame,
);
// Replace the final three ASCII bytes of one "payments" frame prefix in
// place. The nominal fourth page now starts inside this three-byte scalar.
const split = 3 * pageSize - 2;
assert.equal(first.subarray(split, split + 3).toString(), "nts");
assert.equal(first.write("界", split), 3);
const fixture = Buffer.concat([prelude, first, short, short]);
assert(fixture.length < 128 * 1024);
assert(
  first
    .subarray(causeStart, causeStart + cause.length)
    .equals(Buffer.from(cause)),
);

// Explicit fixture edges, including the prelude before the first sample.
const edges = [
  0,
  prelude.length,
  prelude.length + pageSize,
  prelude.length + 2 * pageSize,
  prelude.length + split,
  prelude.length + 4 * pageSize,
  fixture.length,
];
function expectedPage(page, last = false) {
  if (last) {
    assert.equal(page, 0);
    const start = fixture.length - short.length;
    return {
      start,
      end: fixture.length,
      sampleStart: start,
      sampleEnd: fixture.length,
    };
  }
  assert(Number.isInteger(page) && page >= -1 && page <= 4);
  return {
    start: edges[page + 1],
    end: edges[page + 2],
    sampleStart: prelude.length,
    sampleEnd: prelude.length + first.length,
  };
}

// Known sequences reached by the Spring Boot jumps. Keep malformed chunks
// explicit because decoding them would yield the same text as the literal U+FFFD.
function expectedUnit(address) {
  for (const [start, sequence] of [
    [191, [0xff]],
    [192, "\u202e"],
    [195, [0xe2, 0x82]],
    [197, "\u061c"],
    [199, [0xff]],
    [200, "\u2069"],
    [203, "\ufffd"],
    [306, "调"],
    [prelude.length + split, "界"],
  ]) {
    const bytes = Buffer.from(sequence);
    const end = start + bytes.length;
    if (address < start || address >= end) continue;
    assert(fixture.subarray(start, end).equals(bytes), "fixture unit bytes");
    const label =
      typeof sequence === "string"
        ? "U+" +
          sequence.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")
        : "无效 UTF-8";
    return `${label} · 第 ${address - start + 1}/${bytes.length} 字节`;
  }
  assert.fail(`Unknown high byte at ${address}`);
}

function verifyByte(state, address, start, end, inside, reveal = true) {
  if (address === null) {
    assert.equal(state.targets.length, 0);
    assert.equal(state.addressLabel, null);
    assert.equal(state.byteValue, null);
    assert.deepEqual(state.byteUnits, [], "stale UTF-8 detail");
    return;
  }
  assert(Number.isInteger(address) && start <= address && address < end);
  assert.equal(state.targets.length, 1);
  const [target] = state.targets;
  assert.equal(target.offset, (address - start) * 3, "hex marker position");
  assert.equal(
    target.text,
    fixture.subarray(address, address + 1).toString("hex"),
  );
  assert.equal(
    state.addressLabel,
    `字节 ${address} · ${inside ? "样本内" : "样本外"}`,
  );
  const prefix = `0x${target.text} · 十进制 ${fixture[address]} · `;
  if (fixture[address] >= 128) {
    assert.equal(state.byteValue, prefix + "非 ASCII 字节");
    assert.equal(state.byteUnits.length, 1, `UTF-8 detail at ${address}`);
    const [unit] = state.byteUnits;
    assert.equal(unit.text, expectedUnit(address));
    assert(unit.rendered, "hidden UTF-8 detail");
    if (reveal) assert(unit.visible, "clipped or obscured UTF-8 detail");
  } else {
    assert.deepEqual(state.byteUnits, [], "UTF-8 detail on ASCII");
    assert(
      state.byteValue?.startsWith(prefix) &&
        state.byteValue.length > prefix.length,
      "located byte value",
    );
  }
  if (reveal)
    assert(state.focused && target.visible, "byte focus and visibility");
}

function verifyContinuations(state, { start, end }, hex) {
  const parts = [];
  if (start > 0 && fixture[start - 1] !== 10) parts.push("首行接续上一段");
  if (end < fixture.length && fixture[end - 1] !== 10)
    parts.push("末行延续到下一段");
  const hint = parts.join(" · ");
  assert.deepEqual(
    state.lines,
    hint ? [{ text: hint, rendered: true }] : [],
    "physical line continuation",
  );
  const selection =
    "选中原文后，点击十六进制或按 Ctrl+Enter 定位选区首字节并查看字节范围";
  assert.equal(
    state.description,
    hex ? hint || null : hint ? hint + "。" + selection : selection,
    "reader description",
  );
}

function verifyNotices(state, page, hex, address) {
  if (page !== -1) {
    assert.deepEqual(state.notices, []);
    assert.deepEqual(state.invalid, []);
    return;
  }

  // Absolute byte coordinates in the prelude, independent of the page bitmap.
  function expected(label, kind, starts, codes = []) {
    const from = address ?? starts[0];
    const index = starts.indexOf(address);
    const code = (i) => (codes[i] ? " · " + codes[i] : "");
    const origin =
      address === null
        ? "从首处起"
        : index < 0
          ? `从字节 ${address} 起`
          : `已定位第 ${index + 1} 处${code(index)}`;
    function button(name, i) {
      return {
        label: name + kind,
        title: i < 0 ? null : `定位到字节 ${starts[i]}${code(i)}`,
        disabled: i < 0,
      };
    }
    return {
      label,
      summary: "本段共 3 处 · " + origin,
      buttons: [
        button(
          "上一处",
          starts.findLastIndex((at) => at < from),
        ),
        button(
          "下一处",
          starts.findIndex((at) => at > from),
        ),
      ],
    };
  }
  assert.deepEqual(state.notices, [
    expected(
      "本段首处无效 UTF-8 · 字节 191 · 样本外",
      "无效 UTF-8",
      [191, 195, 199],
    ),
    expected(
      "本段首个方向控制符 U+202E · 字节 192 · 样本外",
      "方向控制符",
      [192, 197, 200],
      ["U+202E", "U+061C", "U+2069"],
    ),
  ]);
  assert.equal(state.invalid.length, hex ? 1 : 0);
  if (hex) {
    const [first] = state.invalid;
    assert.equal(first.offset, 191 * 3);
    assert.equal(first.text, "ff");
    if (address === null)
      assert(state.focused && first.visible, "first invalid byte reveal");
  }
}

function render(bytes, hex) {
  if (!bytes.length) return "";
  return hex ? bytes.toString("hex").match(/../g).join(" ") : bytes.toString();
}

function verifyClass(state, { page, last = false, hex = false, jump = null }) {
  // The primary class is on page one. The cause spans pages four and five.
  const hasToken = !last && [0, 3, 4].includes(page);
  assert.equal(state.tokens.length, hasToken ? 1 : 0);
  if (!hasToken) {
    assert.equal(jump, null);
    return;
  }
  const [token] = state.tokens;
  const { start, end, sampleStart } = expectedPage(page);
  const origin = sampleStart + (page ? causeStart : primaryStart);
  const from = Math.max(origin, start);
  const to = Math.min(origin + (page ? cause : primary).length, end);
  assert.equal(token.kind, page ? "cause" : "primary");
  assert.equal(
    token.offset,
    hex ? (from - start) * 3 : fixture.toString("utf8", start, from).length,
  );
  assert(token.text === render(fixture.subarray(from, to), hex), "class bytes");
  if (jump) {
    const tail = jump === "end";
    assert.equal(page, tail ? 4 : 3);
    const at = sampleStart + causeStart + (tail ? cause.length - 1 : 0);
    assert.equal(token.edge, render(fixture.subarray(at, at + 1), hex));
    assert(
      state.focused && token.visible,
      "class edge visible with source focus",
    );
  }
}

// This function runs in the packaged document via Runtime.evaluate.
function readEvidence(jump, hex, viewport, readSampleMinute) {
  const $ = (selector) => document.querySelector(selector);
  const source = $(".source-text");
  const mark = $(".source-text mark");
  const active = $(".source-nav button:focus");
  const rect = active?.getBoundingClientRect();
  const rendered = (node, r) =>
    r.width > 0 &&
    r.height > 0 &&
    node.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const visible = (node, r) =>
    r.top >= -1 &&
    r.bottom <= innerHeight + 1 &&
    r.left >= -1 &&
    r.right <= innerWidth + 1 &&
    node.contains(
      document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
    );
  const box = source.getBoundingClientRect();
  const inSource = (node, r) =>
    rendered(node, r) &&
    visible(node, r) &&
    r.top >= box.top - 1 &&
    r.bottom <= box.top + source.clientHeight + 1 &&
    r.left >= box.left - 1 &&
    r.right <= box.left + source.clientWidth + 1;
  const byteUnits = [...document.querySelectorAll(".byte-unit")].map((node) => {
    const r = node.getBoundingClientRect();
    return {
      text: node.textContent,
      rendered: !!node.closest(".byte-jump [role=status]") && rendered(node, r),
      visible: visible(node, r),
    };
  });
  const markers = (selector) =>
    [...source.querySelectorAll(selector)].map((node) => {
      const range = document.createRange();
      range.selectNodeContents(source);
      range.setEndBefore(node);
      const r = node.getBoundingClientRect();
      return {
        text: node.textContent,
        offset: range.toString().length,
        kind: node.closest("[data-class]")?.dataset.class ?? null,
        visible: inSource(node, r),
      };
    });
  const notices = [
    ...document.querySelectorAll(".encoding-notice, .direction-notice"),
  ].map((notice) => ({
    label: notice.querySelector(":scope > span")?.textContent,
    summary: notice.querySelector("[aria-live]")?.textContent,
    buttons: [...notice.querySelectorAll("[role=group] button")].map((b) => ({
      label: b.getAttribute("aria-label"),
      title: b.getAttribute("title"),
      disabled: b.disabled,
    })),
  }));
  const tokens = [...mark.querySelectorAll("[data-class]")].map((node) => {
    const range = document.createRange();
    range.selectNodeContents(mark);
    range.setEndBefore(node);
    const token = {
      kind: node.dataset.class,
      text: node.textContent,
      offset: range.toString().length,
    };
    if (!jump) return token;
    // A wrapped class can have just one edge in view. Measure the glyph
    // or both hex digits, including separate line boxes if they wrap.
    const tail = jump === "end";
    const text = tail ? node.lastChild : node.firstChild;
    const width = hex ? 2 : 1;
    const at = tail ? text.length - width : 0;
    range.setStart(text, at);
    range.setEnd(text, at + width);
    const rects = [...range.getClientRects()];
    token.edge = range.toString();
    token.visible = rects.length > 0 && rects.every((r) => inSource(node, r));
    return token;
  });
  return {
    tokens,
    byteUnits,
    description: source.getAttribute("aria-description"),
    lines: [...document.querySelectorAll(".line-continuation")].map((node) => ({
      text: node.textContent,
      rendered:
        !!node.closest(".source-toolbar .source-ranges") &&
        rendered(node, node.getBoundingClientRect()),
    })),
    targets: markers("[data-byte-target]"),
    invalid: markers("[data-invalid-byte]"),
    notices,
    addressLabel:
      $(".byte-jump [role=status] .byte-address")?.textContent ?? null,
    byteValue: $(".byte-jump [role=status] .byte-value")?.textContent ?? null,
    focused: document.activeElement === source,
    scrollTop: source.scrollTop,
    scrollLimit: source.scrollHeight - source.clientHeight,
    control: active && {
      label: active.textContent,
      disabled: active.getAttribute("aria-disabled"),
      visible:
        rect.height > 0 &&
        rect.width > 0 &&
        rect.top >= 0 &&
        rect.bottom <= innerHeight &&
        rect.left >= 0 &&
        rect.right <= innerWidth,
    },
    page: source.textContent,
    selected: mark.textContent,
    sampleRange: $(".source-toolbar .sample-range").textContent,
    position: $(".source-toolbar .page-range").textContent,
    byteCounts: $(".source-toolbar .byte-counts").textContent,
    hex: $(".source-toolbar button").getAttribute("aria-pressed"),
    sample: $(".segmented [aria-pressed=true]").textContent,
    cue: $(".sample-minute").textContent,
    sampleMinute: readSampleMinute(),
    minute: $(".bucket[aria-pressed=true] time")?.textContent ?? null,
    totals: [...document.querySelectorAll(".bucket")].map((row) => [
      row.querySelector(".patterns").textContent,
      row.querySelector(".distinct-groups").textContent,
    ]),
    count: $(".pattern[aria-pressed=true] b").textContent,
    fits:
      innerWidth === viewport.width &&
      innerHeight === viewport.height &&
      document.documentElement.scrollWidth <= innerWidth,
  };
}

// Run in WebView2. Wait for a real resize and a frame at the new dimensions.
// Do not move focus or scroll to restore the target under test.
function watchResize({ width, height }, kind) {
  const source = document.querySelector(".source-text");
  const marker = source?.querySelector("[data-byte-target]");
  function selected(selector) {
    const matches = document.querySelectorAll(selector + "[aria-pressed=true]");
    if (matches.length !== 1) throw Error("Expected one selected " + selector);
    return matches[0];
  }
  const row = kind === "byte" ? null : selected("." + kind);
  const other = row && selected(kind === "pattern" ? ".bucket" : ".pattern");
  const owner = kind === "byte" ? source : row;
  if (!marker || !owner || owner !== document.activeElement)
    throw Error("Expected a marked page and focus on " + kind);
  const initial = row ? row.clientWidth : source.scrollHeight;
  const list = row?.parentElement;
  function inspectRow() {
    const box = row.getBoundingClientRect();
    const pane = list.getBoundingClientRect();
    const left = Math.max(0, pane.left + list.clientLeft);
    const top = Math.max(0, pane.top + list.clientTop);
    const right = Math.min(
      innerWidth,
      pane.left + list.clientLeft + list.clientWidth,
    );
    const bottom = Math.min(
      innerHeight,
      pane.top + list.clientTop + list.clientHeight,
    );
    const style = getComputedStyle(row);
    const thickness = parseFloat(style.outlineWidth);
    const margin = Math.max(0, thickness + parseFloat(style.outlineOffset));
    return {
      selected:
        selected("." + kind) === row &&
        row.parentElement === list &&
        selected(kind === "pattern" ? ".bucket" : ".pattern") === other,
      tabStop: [row, other].every(
        (button) =>
          button.tabIndex === 0 &&
          [...button.parentElement.children].filter(
            (child) => child.tabIndex === 0,
          ).length === 1,
      ),
      indicator: row.matches(":focus-visible") && thickness > 0,
      visible:
        row.checkVisibility({
          visibilityProperty: true,
          opacityProperty: true,
        }) &&
        box.width > 0 &&
        box.height > 0 &&
        box.top - margin >= top - 0.5 &&
        box.bottom + margin <= bottom + 0.5 &&
        box.left - margin >= left - 0.5 &&
        box.right + margin <= right + 0.5 &&
        row.contains(
          document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          ),
        ),
    };
  }
  if (row && !Object.values(inspectRow()).every(Boolean))
    throw Error("Expected visible selected " + kind + " before resize");
  const arrived = () => innerWidth === width && innerHeight === height;
  let painted = false;
  function resized(event) {
    if (!event.isTrusted || !arrived()) return;
    requestAnimationFrame(() => requestAnimationFrame(() => (painted = true)));
  }
  window.addEventListener("resize", resized);
  window.evidenceResize = {
    ready: () => painted && arrived(),
    result() {
      const state = {
        resized: painted && arrived(),
        retained:
          document.activeElement === owner &&
          source === document.querySelector(".source-text") &&
          marker === source.querySelector("[data-byte-target]"),
      };
      if (row)
        return {
          ...state,
          reflowed: row.clientWidth !== initial,
          ...inspectRow(),
        };
      const box = marker.getBoundingClientRect();
      const pane = source.getBoundingClientRect();
      const outline = parseFloat(getComputedStyle(marker).outlineWidth);
      return {
        ...state,
        reflowed: source.scrollHeight !== initial,
        outlined:
          outline > 0 &&
          box.top - outline >= Math.max(0, pane.top) - 1 &&
          box.bottom + outline <= Math.min(innerHeight, pane.bottom) + 1 &&
          box.left - outline >= Math.max(0, pane.left) - 1 &&
          box.right + outline <=
            Math.min(innerWidth, pane.left + source.clientWidth) + 1,
      };
    },
    stop() {
      window.removeEventListener("resize", resized);
      delete window.evidenceResize;
    },
  };
}

function verifyResize(state) {
  assert(state.resized && state.reflowed, "expected a resize with hex reflow");
  assert(state.retained, "lost focused source or marker during resize");
  assert(state.outlined, "clipped byte outline after resize");
}

function verifyRowResize(state, kind) {
  assert(state.resized && state.reflowed, kind + " did not resize");
  assert(state.retained, "lost focused " + kind + " or marked evidence");
  assert(state.selected && state.tabStop, kind + " selection and Tab stop");
  assert(
    state.indicator && state.visible,
    "clipped or missing " + kind + " focus indicator after resize",
  );
}

// These functions run in WebView2. Capture targets before React moves focus.
function recordInput(events, origin, destination, event) {
  if (events.length >= 6) return;
  const at =
    event.target === origin
      ? "origin"
      : event.target === destination
        ? "destination"
        : "other";
  // A scripted click on an already selected row may leave no visible change.
  // Record it, but never accept a scripted event as real keyboard input.
  if (!event.isTrusted) events.push([event.type, at, "untrusted"]);
  else events.push([event.type, at, event.key ?? "", !!event.repeat]);
}

function watchTransfer(forward, held, record, fromSample) {
  const $ = (selector) => document.querySelector(selector);
  const minute = $(".bucket[aria-pressed=true]");
  const pattern = $(".pattern");
  const source = $(".source-text");
  const scroll = source?.scrollTop;
  let destination = forward ? pattern : minute;
  let origin = held
    ? $(forward ? ".timeline .scope-link" : ".panel.patterns .scope-link")
    : forward
      ? minute
      : pattern;
  if (fromSample) {
    origin = $(".sample-minute button");
    destination = [...document.querySelectorAll(".bucket")].find(
      (b) => b.querySelector("time").textContent === "1970-01-01 00:17",
    );
    if (origin?.textContent !== "定位样本分钟" || destination === minute)
      throw Error("Expected a distinct sample minute");
  }
  if (!origin || !destination) throw Error("Missing scope controls");
  if (held) origin.focus();
  if (document.activeElement !== origin) throw Error("Wrong scope origin");
  const events = [];
  const types = ["keydown", "click", "keyup"];
  function capture(event) {
    record(events, origin, destination, event);
  }
  for (const type of types) document.addEventListener(type, capture, true);
  window.scopeTransfer = {
    arrived: () => document.activeElement === destination,
    released: () => events.some(([type]) => type === "keyup"),
    finish() {
      for (const type of types)
        document.removeEventListener(type, capture, true);
      delete window.scopeTransfer;
      const box = destination.getBoundingClientRect();
      const list = destination.parentElement?.getBoundingClientRect();
      return {
        events,
        focused: document.activeElement === destination,
        visible:
          !!list &&
          box.width > 0 &&
          box.height > 0 &&
          box.top >= Math.max(0, list.top) - 1 &&
          box.bottom <= Math.min(innerHeight, list.bottom) + 1 &&
          box.left >= Math.max(0, list.left) - 1 &&
          box.right <= Math.min(innerWidth, list.right) + 1,
        minute: $(".bucket[aria-pressed=true] time")?.textContent,
        count: $(".pattern b")?.textContent,
        selected: $(".pattern")?.getAttribute("aria-pressed"),
        evidence: !!$(".source-text"),
        retained: source === $(".source-text") && scroll === source?.scrollTop,
      };
    },
  };
}

function verifyTransfer(state, forward, held, selected) {
  const key = forward ? "ArrowRight" : "ArrowLeft";
  assert.deepEqual(
    state.events,
    held
      ? [
          ["keydown", "origin", "Enter", false],
          ["click", "origin", "", false],
          ["keydown", "destination", "Enter", true],
          ["keyup", "destination", "Enter", false],
        ]
      : [
          ["keydown", "origin", key, false],
          ["keyup", "destination", key, false],
        ],
    "scope input sequence",
  );
  assert(state.focused && state.visible, "scope destination");
  assert.equal(state.minute, "1970-01-01 00:" + (selected ? "17" : "03"));
  assert.equal(state.count, selected ? "1 / 3" : "2 / 3");
  assert.equal(state.selected, String(selected));
  assert.equal(state.evidence, selected);
  assert(state.retained, "source changed during scope navigation");
}

// Run in WebView2. Keep the first replacement button's identity across repeat.
function watchRead(retry, record) {
  const $ = (selector) => document.querySelector(selector);
  const root = $(retry ? ".evidence" : ".minute-locator");
  const retryButton = () => $(".evidence .read-failure button:enabled");
  const origin = retry ? retryButton() : root.querySelector("input");
  if (!origin || document.activeElement !== origin)
    throw Error("Wrong read control");
  let destination = retry ? null : root.querySelector("button[type=submit]");
  const source = $(".source-text");
  const scroll = source?.scrollTop;
  const events = [];
  let loads = 0;
  let repeated;
  let released = false;
  const loading = retry ? "正在读取原文…" : "正在定位分钟…";
  const observer = new MutationObserver((changes) => {
    for (const change of changes)
      for (const node of change.addedNodes)
        if (node.matches?.("[role=status]") && node.textContent === loading)
          loads++;
  });
  observer.observe(root, { childList: true, subtree: true });
  const types = ["keydown", "keyup", "click", "submit"];
  function capture(event) {
    // Read defaultPrevented after React has handled the event.
    if (event.type === "keydown" && event.repeat) repeated = event;
    if (event.type === "keyup") released = true;
    record(events, origin, event.type === "submit" ? root : destination, event);
  }
  for (const type of types) document.addEventListener(type, capture, true);
  window.readProbe = {
    ready() {
      if (!loads) return false;
      if (!retry)
        return document.activeElement === origin && !!$(".minute-options");
      const next = retryButton();
      if (!next || next === origin || next !== document.activeElement)
        return false;
      destination = next;
      return true;
    },
    released: () => released,
    finish() {
      observer.disconnect();
      for (const type of types)
        document.removeEventListener(type, capture, true);
      delete window.readProbe;
      const control = retry ? destination : origin;
      const rect = control.getBoundingClientRect();
      return {
        events,
        loads,
        prevented: repeated?.defaultPrevented,
        focused: document.activeElement === control,
        visible:
          rect.width > 0 &&
          rect.height > 0 &&
          rect.top >= -1 &&
          rect.bottom <= innerHeight + 1 &&
          rect.left >= -1 &&
          rect.right <= innerWidth + 1,
        evidence: retry
          ? !source &&
            !$(".source-text, .byte-jump") &&
            retryButton() === destination
          : !!source &&
            source === $(".source-text") &&
            scroll === source.scrollTop,
        options: [...document.querySelectorAll(".minute-options time")].map(
          (t) => t.textContent,
        ),
      };
    },
  };
}

function verifyRead(state, retry) {
  const active = retry ? "destination" : "origin";
  assert.deepEqual(
    state.events,
    [
      ["keydown", "origin", "Enter", false],
      ["click", retry ? "origin" : "destination", "", false],
      ...(retry ? [] : [["submit", "destination", "", false]]),
      ["keydown", active, "Enter", true],
      ["keyup", active, "Enter", false],
    ],
    "one native activation before release",
  );
  assert.equal(state.loads, 1, "one loading transition");
  assert.equal(state.prevented, true, "repeated Enter must be cancelled");
  assert(state.focused && state.visible, "read control focus and visibility");
  assert(state.evidence, "failed read clears evidence and lookup retains it");
  assert.deepEqual(
    state.options,
    retry ? [] : ["1970-01-01 00:03", "1970-01-01 00:17"],
  );
}

async function verifyNavigation(
  { socket, evaluate },
  pick,
  checks,
  lock,
  pickPatterns,
  pickPreviews,
  pickDirections,
  pickClasses,
  pickBreaks,
  pickFrequency,
  pickOverlap,
) {
  // Keep input command IDs separate from connect()'s Runtime.evaluate IDs.
  let id = 100000;
  const send = (method, params) =>
    socket.send(JSON.stringify({ id: ++id, method, params }));
  const wait = (name, expression) => until(name, () => evaluate(expression));
  function pressEnter() {
    const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
    send("Input.dispatchKeyEvent", { ...key, type: "keyDown", text: "\r" });
    send("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
  }
  async function enter(selector, label) {
    const button = `[...document.querySelectorAll('${selector}:enabled')]
      .find(b => b.textContent.includes('${label}') && b.getAttribute('aria-disabled') !== 'true')`;
    await wait(label, `!!(${button})`);
    await evaluate(`(${button}).focus()`);
    assert(await evaluate(`document.activeElement === (${button})`), label);
    pressEnter();
  }

  async function transfer({ forward, held, selected, fromSample = false }) {
    const direction = forward ? "ArrowRight" : "ArrowLeft";
    const name = fromSample
      ? "sample minute held Enter"
      : [
          selected ? "marker" : "unselected",
          direction,
          held ? "held Enter" : "arrow",
        ].join(" ");
    const key = held ? "Enter" : direction;
    const input = {
      key,
      code: key,
      windowsVirtualKeyCode: held ? 13 : forward ? 39 : 37,
    };
    await evaluate(
      `(${watchTransfer})(${forward}, ${held}, ${recordInput}, ${fromSample})`,
    );
    send("Input.dispatchKeyEvent", {
      ...input,
      type: held ? "keyDown" : "rawKeyDown",
      text: held ? "\r" : "",
    });
    try {
      await wait(name + " arrival", "window.scopeTransfer.arrived()");
      if (held)
        send("Input.dispatchKeyEvent", {
          ...input,
          type: "keyDown",
          text: "\r",
          autoRepeat: true,
        });
    } finally {
      send("Input.dispatchKeyEvent", { ...input, type: "keyUp" });
    }
    await wait(name + " release", "window.scopeTransfer.released()");
    if (fromSample) await check("sample minute", "17");
    const state = await evaluate("window.scopeTransfer.finish()");
    verifyTransfer(state, forward, held, selected);
    checks.push({ name, count: state.count, events: state.events.length });
  }

  async function roundTrip(selected, retained) {
    // Start on the selected minute before opening evidence. On the return
    // from the reader, start on the selected pattern instead.
    for (const held of [false, true]) {
      await transfer({ forward: !selected, held, selected });
      if (selected && !held) await resizeRow("bucket", retained);
      await transfer({ forward: selected, held, selected });
      if (selected && !held) await resizeRow("pattern", retained);
    }
  }

  async function check(
    name,
    minute,
    {
      page = 0,
      last = false,
      hex = false,
      jump = null,
      control,
      disabled = false,
      address = null,
      reveal = true,
      viewport = compact,
    } = {},
  ) {
    const { start, end, sampleStart, sampleEnd } = expectedPage(page, last);
    const bytes = fixture.subarray(start, end);
    const selected = fixture.subarray(
      Math.max(start, sampleStart),
      Math.min(end, sampleEnd),
    );
    const stamp = minute ? "1970-01-01 00:" + minute : null;
    const count = minute === "03" ? "2 / 3" : minute === "17" ? "1 / 3" : "3";
    await wait(
      name,
      `
      !!document.querySelector('.pattern[aria-pressed=true]') &&
      !!document.querySelector('.source-text mark') &&
      (document.querySelector('.bucket[aria-pressed=true] time')?.textContent ?? null) === ${JSON.stringify(stamp)} &&
      document.querySelector('.source-toolbar .page-range')?.textContent.includes('[${start}, ') &&
      document.querySelector('.source-toolbar button')?.getAttribute('aria-pressed') === '${hex}'
    `,
    );
    const state = await evaluate(
      `(${readEvidence})(${JSON.stringify(jump)}, ${hex}, ${JSON.stringify(viewport)}, ${readSampleMinute})`,
    );
    assert(state.fits, name);
    if (control) {
      assert(state.control?.label.includes(control), name + " button focus");
      assert(state.control.visible, name + " button visibility");
      assert.equal(state.control.disabled, String(disabled), name);
      if (control === "上一段") {
        assert(state.scrollLimit > 0, name + " needs a scrollable page");
        assert(
          Math.abs(state.scrollTop - state.scrollLimit) <= 1,
          name + " did not show the end of the previous page",
        );
      } else {
        assert.equal(state.scrollTop, 0, name + " page start");
      }
    }
    assert.equal(state.minute, stamp);
    assert.deepEqual(
      state.totals,
      [
        ["2", "1"],
        ["1", "1"],
      ],
      name,
    );
    assert.equal(state.count, count);
    assert.equal(state.sample, last ? "末个样本" : "首个样本");
    verifySampleMinute(state.sampleMinute, minute, last);
    const sampleMinute = last ? "03" : "17";
    assert(
      state.cue.includes(
        "样本时间 1970-01-01 00:" + sampleMinute + ":00.000 UTC+00:00",
      ),
      name,
    );
    assert(
      state.cue.includes("样本分钟 1970-01-01 00:" + sampleMinute + " · UTC"),
      name,
    );
    if (minute)
      assert(
        state.cue.includes(
          minute === sampleMinute ? "属于当前分钟" : "不在当前分钟",
        ),
        name,
      );
    assert.equal(state.hex, String(hex));
    assert(
      state.sampleRange.endsWith(`字节 [${sampleStart}, ${sampleEnd})`),
      name,
    );
    assert.equal(
      state.position,
      `本段字节 [${start}, ${start + bytes.length})`,
      name,
    );
    assert.equal(
      state.byteCounts,
      `样本 ${selected.length} 字节 · 上下文 ${bytes.length - selected.length} 字节`,
      name,
    );
    assert(state.page === render(bytes, hex), name + " page bytes");
    assert(state.selected === render(selected, hex), name + " sample bytes");
    verifyByte(
      state,
      address,
      start,
      end,
      address >= sampleStart && address < sampleEnd,
      reveal,
    );
    verifyContinuations(state, { start, end }, hex);
    verifyNotices(state, page, hex, address);
    if (address !== null) {
      const relative = address - sampleStart;
      const within = (origin, token) =>
        !last && relative >= origin && relative < origin + token.length;
      assert.equal(
        state.targets[0].kind,
        within(primaryStart, primary)
          ? "primary"
          : within(causeStart, cause)
            ? "cause"
            : null,
      );
    }

    verifyClass(state, { page, last, hex, jump });
    checks.push({
      name,
      start,
      selectedBytes: selected.length,
      count,
      address,
    });
  }

  const resize = (viewport) =>
    send("Emulation.setDeviceMetricsOverride", {
      ...viewport,
      deviceScaleFactor: 1,
      mobile: false,
    });
  const viewports = [{ width: 1050, height: 680 }, compact];
  async function resizeEvidence(label, viewport, kind) {
    await evaluate(`(${watchResize})(${JSON.stringify(viewport)}, '${kind}')`);
    try {
      resize(viewport);
      await wait(label, "window.evidenceResize.ready()");
      const state = await evaluate("window.evidenceResize.result()");
      if (kind === "byte") verifyResize(state);
      else verifyRowResize(state, kind);
    } finally {
      await evaluate("window.evidenceResize.stop()");
    }
  }
  async function resizeRow(kind, retained) {
    for (const viewport of viewports) {
      const label = `resize focused ${kind} ${viewport.width}x${viewport.height}`;
      await resizeEvidence(label, viewport, kind);
      await check(label, "17", { ...retained, viewport });
    }
  }
  resize(compact);
  await wait(
    "compact landing",
    "innerWidth===660 && innerHeight===520 && !!document.querySelector('.landing .primary:enabled')",
  );
  await pick();
  await enter(".bucket", "00:03");
  await wait(
    "two scoped matches",
    "document.querySelector('.pattern b')?.textContent === '2 / 3'",
  );
  await roundTrip(false);
  await enter(".timeline header button", "全部时间");
  await wait(
    "global patterns",
    "document.querySelector('.pattern b')?.textContent === '3'",
  );
  await enter(".pattern", logger);
  await check("global", null);
  const minuteChecks = { evaluate, wait, checks };
  await checkActivity(minuteChecks);
  await enter(".activity button", "最早");
  await check("earliest", "03");
  await checkMinute(minuteChecks, "earliest preview", "03", "row");
  await enter(".neighbors button", "下一活跃分钟");
  await check("next active", "17");
  await checkMinute(minuteChecks, "next preview", "17", "下一活跃分钟");
  await enter(".neighbors button", "上一活跃分钟");
  await check("previous active", "03");
  await checkMinute(minuteChecks, "previous preview", "03", "上一活跃分钟");
  await transfer({
    forward: false,
    held: true,
    selected: true,
    fromSample: true,
  });
  await checkMinute(minuteChecks, "sample preview", "17", "row");

  // Focus just once. Subsequent key presses must work on the retained button.
  const next = "下一段";
  await enter(".source-nav button", next);
  for (let page = 1; page <= 4; page++) {
    if (page > 1) pressEnter();
    await check(`forward ${page}`, "17", {
      page,
      control: next,
      disabled: page === 4,
    });
  }
  pressEnter();
  await check("end boundary", "17", { page: 4, control: next, disabled: true });
  await enter(".source-nav button", "上一段");
  await check("back one", "17", { page: 3, control: "上一段" });
  await enter(".source-nav button", "回到样本");
  await check("sample start", "17", { control: "回到样本", disabled: true });
  await exercisePaging(
    { evaluate, wait, pressEnter, enter, submitByte, check },
    expectedPage(1).start,
  );

  const readerKeys = (mode, address) =>
    exerciseReaderKeys(
      { evaluate, wait, send, pressEnter, check },
      recordInput,
      mode,
      address,
    );
  const readerTrip = async (name, address, position) => {
    if (name === "repeated") {
      for (const viewport of viewports) {
        const label = `resize marked range ${viewport.width}x${viewport.height}`;
        await resizeEvidence(label, viewport, "byte");
        await position(address);
        await check(label, "17", { address, hex: true, viewport });
      }
    }
    await exerciseReaderReturn(
      { evaluate, wait, send, check },
      recordInput,
      name,
      address,
      position,
    );
    if (name === "repeated") {
      await readerKeys("range", address);
      await position(address);
    }
  };
  await readerTrip("sample start");
  await readerKeys("text");
  await exerciseEdits({ evaluate, wait, send, pressEnter, check });
  await exerciseFeedback(
    { evaluate, wait, send, pressEnter, check },
    fixture.length,
  );
  async function selectText(name, page) {
    await exerciseSelection(
      { evaluate, wait, send, enter, check, checkAddress, readerTrip },
      fixture,
      expectedPage(page).start,
      page,
      name,
    );
  }
  await selectText("annotations", 0);
  await selectText("repeated", 0);
  await locate("marked sample start", prelude.length, 0);
  await readerKeys("first");
  await enter(".source-toolbar button", "十六进制");
  await check("sample start text", "17");

  await enter(".segmented button", "末个样本");
  await check("last sample", "17", { last: true });
  const causeEnd =
    '.exception-detail button[aria-label="定位首个样本主链最深原因类名末尾"]';
  await enter(causeEnd, "主链最深原因类名末尾");
  await check("cause end from last", "17", { page: 4, jump: "end" });
  await enter(".segmented button", "末个样本");
  await check("last sample again", "17", { last: true });
  await enter(".exception-detail button", "首个样本 · 主链最深原因");
  await check("cause start", "17", { page: 3, jump: "start" });
  await enter(".source-nav button", "下一段");
  await check("cause end", "17", { page: 4 });
  await selectText("mixed", 4);
  await enter(".source-toolbar button", "十六进制");
  await check("hex end", "17", { page: 4, hex: true });
  await enter(".exception-detail button", "首个样本 · 主链最深原因");
  await check("hex start", "17", { page: 3, hex: true, jump: "start" });
  await enter(causeEnd, "主链最深原因类名末尾");
  await check("hex cause end", "17", { page: 4, hex: true, jump: "end" });
  await enter(".exception-detail button", "首个样本 · 主链最深原因");
  await check("hex cause start again", "17", {
    page: 3,
    hex: true,
    jump: "start",
  });

  async function submitByte(address) {
    const field = "document.querySelector('.byte-jump input')";
    await evaluate(`${field}.focus(); ${field}.select()`);
    send("Input.insertText", { text: String(address) });
    await wait(
      "byte entry",
      `${field}.value === '${address}' && document.activeElement === ${field}`,
    );
    pressEnter();
  }
  async function checkAddress(name, address, page, beforeCheck) {
    await wait(
      name,
      `document.querySelector('.byte-jump [role=status]')?.textContent.startsWith('字节 ${address} ·')`,
    );
    if (beforeCheck) await beforeCheck();
    await check(name, "17", { page, hex: true, address });
  }
  async function locate(name, address, page) {
    await submitByte(address);
    await checkAddress(name, address, page);
  }
  const nested = prelude.length + causeStart + 2;
  await locate("inside cause", nested, 3);
  await enter(".evidence header button", "返回所选模式");
  await wait(
    "selected row",
    "!!document.querySelector('.pattern[aria-pressed=true]:focus')",
  );
  const retained = { page: 3, hex: true, address: nested, reveal: false };
  await roundTrip(true, retained);
  await enter(".patterns footer button", "查看所选原文");
  await wait(
    "reader heading",
    "!!document.querySelector('.evidence h2:focus')",
  );
  await check("return to marker", "17", retained);
  await submitByte(fixture.length);
  await wait("past EOF", "!!document.querySelector('.byte-jump [role=alert]')");
  await check("reject past EOF", "17", retained);
  await locate("file start", 0, -1);
  async function noticeJump(selector, label, address) {
    await enter(selector, label);
    await checkAddress(`${selector} ${label} ${address}`, address, -1);
  }
  const invalid = ".invalid-steps button";
  const direction = ".direction-steps button";
  await noticeJump(invalid, "下一处", 191);
  await locate("inside malformed sequence", 196, -1);
  await noticeJump(invalid, "上一处", 195);
  await noticeJump(direction, "下一处", 197);
  await noticeJump(direction, "上一处", 192);
  await noticeJump(invalid, "上一处", 191);
  await noticeJump(invalid, "下一处", 195);
  await noticeJump(invalid, "下一处", 199);
  await noticeJump(direction, "下一处", 200);
  await enter(".encoding-notice > button", "定位原始字节");
  await check("first invalid byte", "17", { page: -1, hex: true });
  await enter(".source-toolbar button", "十六进制");
  await check("notice text", "17", { page: -1 });
  await selectText("damaged", -1);
  await selectText("literal", -1);
  await noticeJump(direction, "下一处", 197);
  await noticeJump(".direction-notice > button", "定位方向控制符", 192);
  await enter(".source-nav button", "回到样本");
  await check("clear marker on return", "17", {
    hex: true,
    control: "回到样本",
    disabled: true,
  });
  const lead = prelude.length + split;
  await locate("before shifted scalar", lead - 1, 2);
  await locate("shifted lead", lead, 3);
  await locate("shifted continuation", lead + 1, 3);
  await enter(".source-toolbar button", "十六进制");
  await check("clear marker in text", "17", { page: 3 });
  await locate("file end", fixture.length - 1, 4);

  async function heldRead(name, retry) {
    await evaluate(`(${watchRead})(${retry}, ${recordInput})`);
    const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
    const down = { ...key, type: "keyDown", text: "\r" };
    send("Input.dispatchKeyEvent", down);
    try {
      await wait(name + " result", "window.readProbe.ready()");
      send("Input.dispatchKeyEvent", { ...down, autoRepeat: true });
    } finally {
      send("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
    }
    await wait(name + " release", "window.readProbe.released()");
    const state = await evaluate("window.readProbe.finish()");
    verifyRead(state, retry);
    checks.push({ name, events: state.events.length, loads: state.loads });
  }

  await lock(nested, async () => {
    await submitByte(nested);
    await wait(
      "locked byte",
      "!!document.querySelector('.evidence .read-failure button:focus')",
    );
    await heldRead("held source retry", true);
  });
  // Unlocking alone must not load the page. Activate the focused retry.
  assert(
    await evaluate(
      "!!document.querySelector('.evidence .read-failure button:focus')",
    ),
  );
  pressEnter();
  await check("retry after unlock", "17", {
    page: 3,
    hex: true,
    address: nested,
  });

  const field = "document.querySelector('.minute-locator input')";
  await evaluate(`${field}.focus(); ${field}.select()`);
  send("Input.insertText", { text: "1970-01-01 00:04" });
  await wait("missing minute entry", `${field}.value === '1970-01-01 00:04'`);
  await heldRead("held missing minute", false);
  await check("marker after missing minute", "17", retained);

  await exerciseReplacement(
    { send, wait, evaluate, pressEnter, checks },
    recordInput,
  );
  await check("marker after cancelled replacement", "17", retained);
  await pickPatterns();
  await exercisePatterns({
    evaluate,
    wait,
    send,
    enter,
    pressEnter,
    checks,
    resize,
  });
  resize(compact);
  await wait("compact preview window", "innerWidth===660 && innerHeight===520");
  await pickPreviews();
  const previewSession = await exercisePreviews({
    evaluate,
    wait,
    enter,
    send,
    pressEnter,
    checks,
    pickDirections,
  });
  await exerciseEdges({
    evaluate,
    wait,
    enter,
    send,
    submitByte,
    checks,
    session: previewSession,
  });
  resize(viewports[0]);
  await wait("wide class window", "innerWidth===1050 && innerHeight===680");
  await pickClasses();
  await exerciseClasses({ evaluate, wait, enter, resize, checks });
  await pickBreaks();
  await exerciseBreaks({
    evaluate,
    wait,
    enter,
    pressEnter,
    send,
    submitByte,
    resizeEvidence,
    checks,
  });
  await exerciseOpenRetry({ evaluate, wait, send, enter, pickBreaks, checks });
  await exerciseSessionReplies({ evaluate, wait, enter, pickClasses, checks });
  resize(compact);
  await wait(
    "compact frequency window",
    "innerWidth===660 && innerHeight===520",
  );
  await pickFrequency();
  await exerciseFrequency({
    evaluate,
    wait,
    enter,
    send,
    pressEnter,
    submitByte,
    checks,
  });
  const session = await exerciseReplies({
    evaluate,
    wait,
    enter,
    send,
    pressEnter,
    pickFrequency,
    checks,
  });
  await exercisePeaks({
    evaluate,
    wait,
    enter,
    send,
    pressEnter,
    checks,
    session,
    recordInput,
  });
  await exerciseSource({ evaluate, wait, enter, submitByte, checks, session });
  await exerciseDeparture({
    evaluate,
    wait,
    enter,
    pressEnter,
    submitByte,
    checks,
    session,
  });
  await exerciseOverlap({
    evaluate,
    wait,
    send,
    pressEnter,
    checks,
    pickOverlap,
    session,
  });
}

module.exports = {
  fixture,
  expectedPage,
  recordInput,
  verifyByte,
  verifyClass,
  verifyContinuations,
  verifyNotices,
  verifyRead,
  verifyResize,
  verifyRowResize,
  verifyTransfer,
  verifyNavigation,
};
