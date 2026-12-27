const assert = require("node:assert/strict");
const { dragAndClick } = require("./drag.cjs");
const { readJump } = require("./preview.cjs");

// Two notices put pressure on the readout. The first line after the header
// wraps many times and the following empty line has its own CRLF.
const lead = Buffer.concat([
  Buffer.from(
    "1970-01-01 00:03:00,000 [main] ERROR orders.Reader - 定位失败\r\n",
  ),
  Buffer.from([0xe2, 0x82]),
  Buffer.from("\u200e\u200f🌐"),
]);
const breakFixture = Buffer.concat([
  lead,
  Buffer.alloc(5400 - lead.length, 0x61),
  Buffer.from("\r\n\r\n"),
  Buffer.alloc(1024, 0x62),
  Buffer.alloc(512, 0x20),
  Buffer.from("\n"),
  Buffer.alloc(263, 0x09),
]);
assert(breakFixture.length < 8192);
const blank = breakFixture.indexOf("\r\n\r\n") + 2;
const direction = breakFixture.indexOf("\u200e");
const beforeIndex = breakFixture.toString("utf8", 0, blank - 2).length - 1;
const hex = breakFixture.toString("hex").match(/../g).join(" ");
const values = new Map([
  [0, "0x31 · 十进制 49 · ASCII “1”"],
  [direction, "0xe2 · 十进制 226 · 非 ASCII 字节"],
  [direction + 1, "0x80 · 十进制 128 · 非 ASCII 字节"],
  [blank, "0x0d · 十进制 13 · CR（回车）"],
  [blank + 1, "0x0a · 十进制 10 · LF（换行）"],
]);

function verifyBreakByte(state, address) {
  assert(values.has(address));
  assert.equal(state.address, String(address));
  assert.equal(state.draft, String(address));
  assert.equal(state.page, "本段字节 [0, 7204)");
  assert.equal(state.sampleRange, "字节 [0, 7204)");
  assert.equal(state.sample, "first");
  assert(
    state.hex === hex && state.marked === hex,
    "wrong break page or sample",
  );
  assert.deepEqual(state.targets, [
    {
      offset: address * 3,
      byte: breakFixture.toString("hex", address, address + 1),
    },
  ]);
  assert(state.focused && state.visible, "lost focused byte");
  assert.equal(state.feedback.value, values.get(address));
  assert(state.feedback.visible, "clipped byte readout");
  if (address === blank || address === blank + 1) {
    const text = `CRLF 行尾 · 第 ${address - blank + 1}/2 字节`;
    assert.deepEqual(state.lineContexts, [{ text, visible: true }]);
  } else assert.deepEqual(state.lineContexts, []);
  if (address === direction || address === direction + 1) {
    assert.equal(state.unit, `U+200E · 第 ${address - direction + 1}/3 字节`);
    assert.equal(state.feedback.range, null);
    assert.equal(state.feedback.membership, null);
  } else assert.equal(state.unit, undefined);
}

// Run in WebView2 without moving focus, the selection or either scrollbar.
function readBlank(beforeIndex) {
  const $ = (selector) => document.querySelector(selector);
  const source = $(".source-text");
  const marks = source.querySelectorAll("mark");
  const toggle = $(".source-toolbar button");
  const pane = source.getBoundingClientRect();
  const top = pane.top + source.clientTop;
  const left = pane.left + source.clientLeft;
  const right = left + source.clientWidth;
  const rendered = (element) =>
    element.checkVisibility({
      visibilityProperty: true,
      opacityProperty: true,
    });

  function character(index) {
    const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (index < node.length) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        if (!rendered(node.parentElement)) throw Error("Hidden character");
        return range.getBoundingClientRect();
      }
      index -= node.length;
    }
    throw Error("Missing source character");
  }

  function visible(element, rect) {
    const { left, top, right, bottom, width, height } = rect;
    return (
      rendered(element) &&
      height > 0 &&
      (element === source || width > 0) &&
      top >= 0 &&
      bottom <= document.documentElement.clientHeight &&
      left >= 0 &&
      right <= document.documentElement.clientWidth &&
      element.contains(
        document.elementFromPoint(left + width / 2, top + height / 2),
      )
    );
  }

  // The CR can be painted on the previous line. The LF has zero width.
  const before = character(beforeIndex);
  const lf = character(beforeIndex + 4);
  // Hanging whitespace can extend beyond the pane without increasing
  // scrollWidth. Measure both line ends in decoded UTF-16 coordinates.
  const text = source.textContent;
  function lineEnd(index) {
    const { left, right, height } = character(index);
    return { left, right, height };
  }
  return {
    text,
    lastSpace: lineEnd(text.lastIndexOf("\n") - 1),
    lastTab: lineEnd(text.length - 1),
    left: Math.max(0, left),
    right: Math.min(document.documentElement.clientWidth, right),
    mark: marks.length === 1 ? marks[0].textContent : null,
    beforeIndex,
    beforeTop: before.top,
    beforeMeasured: before.height > 0 && before.width > 0,
    lineHeight: parseFloat(getComputedStyle(source).lineHeight),
    lfTop: lf.top,
    lfBottom: lf.bottom,
    lfLeft: lf.left,
    inPane:
      lf.top >= top &&
      lf.bottom <= top + source.clientHeight &&
      lf.left >= left &&
      lf.right <= right,
    visible: visible(source, lf),
    scrollTop: source.scrollTop,
    scrollY,
    focused: document.activeElement === toggle,
    button: visible(toggle, toggle.getBoundingClientRect()),
    textMode: toggle.getAttribute("aria-pressed") === "false",
    cleared:
      !$(
        "[data-byte-target], .byte-address, .byte-line, .byte-steps, .byte-jump [role=status], .byte-jump [role=alert], .selection-range",
      ) &&
      $(".byte-jump input").value === "" &&
      getSelection().isCollapsed,
  };
}

function verifyBlank(state, text, previous) {
  assert(
    state.text === text && state.mark === text,
    "changed sample text or highlight",
  );
  assert(
    state.focused && state.button && state.textMode,
    "text mode button lost focus or visibility",
  );
  assert(state.cleared, "stale byte state");
  const { beforeIndex, beforeTop, lfTop, lineHeight } = state;
  assert(
    beforeIndex >= 0 && text.indexOf("\r\n\r\n") === beforeIndex + 1,
    "wrong blank line offset",
  );
  assert(
    state.beforeMeasured &&
      lineHeight > 0 &&
      Math.abs(lfTop - beforeTop - lineHeight) <= 1,
    "LF is not one line below the preceding character",
  );
  assert(state.inPane && state.visible, "blank line LF clipped or obscured");
  for (const key of ["lastSpace", "lastTab"]) {
    const { left, right, height } = state[key];
    assert(height > 0 && right > left, key + " has no rendered box");
    assert(
      left >= state.left && right <= state.right,
      key + " clipped horizontally",
    );
  }
  if (previous)
    for (const key of ["scrollY", "scrollTop", "lfTop", "lfBottom", "lfLeft"])
      assert(
        Math.abs(state[key] - previous[key]) <= 1,
        "CR and LF differ in " + key,
      );
}

function readPlainMode() {
  const $ = (s) => document.querySelector(s);
  const source = $(".source-text");
  const toggle = $(".source-toolbar button");
  return {
    text: source.textContent,
    marked: source.querySelector("mark")?.textContent,
    pressed: toggle.getAttribute("aria-pressed"),
    focused: document.activeElement === toggle,
    collapsed: getSelection().isCollapsed,
    draft: $(".byte-jump input").value,
    feedback: !!$(
      "[data-byte-target], .byte-address, .byte-line, .byte-jump [role=status], .byte-jump [role=alert], .selection-range, .byte-steps",
    ),
  };
}

function verifyPlainMode(state, isHex) {
  const expected = isHex ? hex : breakFixture.toString("utf8");
  assert.equal(state.pressed, String(isHex));
  assert(state.collapsed, "hex selection survived text return");
  assert(state.focused, "mode button lost focus");
  assert(
    state.text === expected && state.marked === expected,
    "wrong plain page or sample",
  );
  assert.equal(state.draft, "");
  assert.equal(state.feedback, false);
}

async function exerciseBreaks({
  evaluate,
  wait,
  enter,
  pressEnter,
  send,
  submitByte,
  resizeEvidence,
  checks,
}) {
  await enter(".pattern", "orders.Reader");
  await wait(
    "blank line sample",
    `!!document.querySelector('.source-text mark') &&
      !!document.querySelector('.activity') &&
      !!document.querySelector('.encoding-notice') &&
      !!document.querySelector('.direction-notice') &&
      innerWidth===660 && innerHeight===520`,
  );
  const inspect = async (address) =>
    verifyBreakByte(await evaluate("(" + readJump + ")()"), address);
  async function locate(address) {
    await submitByte(address);
    await wait(
      "blank line byte " + address,
      `!!document.querySelector('.source-text:focus [data-byte-target]') &&
        document.querySelector('.byte-address')?.textContent==='字节 ${address} · 样本内'`,
    );
    await inspect(address);
  }
  await locate(0);
  checks.push({ name: "byte return compact", address: 0 });
  for (const width of [1280, 660]) {
    await resizeEvidence(
      "byte readout at " + width,
      { width, height: 520 },
      "byte",
    );
    await inspect(0);
  }
  checks.push({ name: "byte return resize", address: 0 });
  let previous;
  for (const [key, address] of [
    ["LF", blank + 1],
    ["CR", blank],
  ]) {
    await locate(address);
    // Give both activations the same starting viewport. Nothing moves
    // the window or reader from the driver after the mode switch.
    assert(
      await evaluate(`(() => {
      const button = document.querySelector('.source-toolbar button');
      button.scrollIntoView({block:'end',behavior:'instant'});
      return Math.abs(button.getBoundingClientRect().bottom - innerHeight) <= 1;
    })()`),
      "mode control not at window edge",
    );
    await enter(".source-toolbar button", "十六进制");
    await wait(
      key + " return",
      "!!document.querySelector('.source-toolbar button[aria-pressed=false]')",
    );
    const state = await evaluate("(" + readBlank + ")(" + beforeIndex + ")");
    verifyBlank(state, breakFixture.toString("utf8"), previous);
    previous = state;
    checks.push({ name: "byte return " + key, address });
  }

  // The preceding CR return left focus on the toggle. Do not refocus
  // before the next Enter or the first byte step after a drag.
  async function plain(isHex) {
    await wait(
      "plain mode " + isHex,
      `!!document.querySelector('.source-toolbar button[aria-pressed=${isHex}]')`,
    );
    verifyPlainMode(await evaluate("(" + readPlainMode + ")()"), isHex);
  }
  pressEnter();
  await plain(true);
  await dragAndClick({ evaluate, wait, send }, true);
  await plain(false);
  checks.push({ name: "mode selection text return" });
  pressEnter();
  await plain(true);
  checks.push({ name: "mode selection plain hex" });

  pressEnter();
  await plain(false);
  await dragAndClick({ evaluate, wait, send }, false);
  for (const address of [direction, direction + 1]) {
    if (address !== direction) {
      for (const type of ["rawKeyDown", "keyUp"])
        send("Input.dispatchKeyEvent", {
          type,
          key: "ArrowRight",
          code: "ArrowRight",
          windowsVirtualKeyCode: 39,
        });
    }
    await wait(
      "direction byte " + address,
      `document.querySelector('.byte-address')?.textContent==='字节 ${address} · 样本内'`,
    );
    assert(
      await evaluate("getSelection().isCollapsed"),
      "text selection survived byte jump",
    );
    await inspect(address);
    checks.push({ name: "mode selection byte " + address, address });
  }
}

module.exports = {
  breakFixture,
  verifyBreakByte,
  verifyBlank,
  verifyPlainMode,
  exerciseBreaks,
};
