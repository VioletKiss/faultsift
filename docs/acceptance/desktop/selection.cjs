const assert = require("node:assert/strict");

// The synthetic fixture fixes byte positions independently of the DOM. Derive
// UTF-16 positions from the original bytes, including the malformed prelude.
const ranges = {
  annotations: {
    address: 306,
    bytes: 100,
    backward: true,
    membership: "选区全在样本内",
  },
  repeated: {
    address: 4328,
    bytes: 8,
    click: true,
    membership: "选区全在样本内",
  },
  damaged: { address: 195, bytes: 2, membership: "选区全在样本前" },
  literal: { address: 203, bytes: 3, membership: "选区全在样本前" },
  mixed: {
    address: 37797,
    bytes: 123,
    membership: "选区跨界 · 样本内 10 字节 · 后文 113 字节",
  },
};

function selectionCase(fixture, start, name) {
  const {
    address,
    bytes,
    backward = false,
    click = false,
    membership,
  } = ranges[name];
  const text = fixture.subarray(address, address + bytes).toString();
  const from = fixture.subarray(start, address).toString().length;
  return {
    address,
    end: address + bytes,
    text,
    from,
    backward,
    click,
    membership,
  };
}

// Runs in the packaged document. Measure the returned character without
// scrolling, moving focus or changing the browser selection on the way back.
function inspectText(from, length, backward) {
  const source = document.querySelector(".source-text");
  const toggle = document.querySelector(".source-toolbar button");
  function point(index) {
    const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (index < node.length) return [node, index];
      index -= node.length;
    }
    throw new Error("Missing fixture position");
  }
  const start = point(from);
  const end = point(from + length);
  const selection = getSelection();
  if (backward !== undefined) {
    source.focus();
    const [anchor, focus] = backward ? [end, start] : [start, end];
    selection.setBaseAndExtent(...anchor, ...focus);
    return {
      text: selection.toString(),
      focused: document.activeElement === source,
      anchored:
        selection.anchorNode === anchor[0] &&
        selection.anchorOffset === anchor[1] &&
        selection.focusNode === focus[0] &&
        selection.focusOffset === focus[1],
      annotations:
        !!start[0].parentElement.closest("[data-message]") &&
        !!end[0].parentElement.closest('[data-class="primary"]'),
    };
  }
  const range = document.createRange();
  range.setStart(...start);
  range.setEnd(...end);
  const r = range.getBoundingClientRect();
  const pane = source.getBoundingClientRect();
  const left = pane.left + source.clientLeft;
  const top = pane.top + source.clientTop;
  return {
    text: range.toString(),
    focused: document.activeElement === toggle,
    hit: source.contains(
      document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2),
    ),
    visible:
      r.width > 0 &&
      r.height > 0 &&
      r.left >= Math.max(left, 0) - 1 &&
      r.right <= Math.min(left + source.clientWidth, innerWidth) + 1 &&
      r.top >= Math.max(top, 0) - 1 &&
      r.bottom <= Math.min(top + source.clientHeight, innerHeight) + 1,
  };
}

// The original byte interval on the status line is independent of the live
// hex selection. Two digits and the following separator occupy three slots.
function hexSelectionCase(fixture, start, backward) {
  const [first, end] = backward ? [306, 319] : [314, 321];
  const from = (first - start) * 3;
  const to = (end - start) * 3 - 1;
  return {
    count: 1,
    anchor: backward ? to : from,
    focus: backward ? from : to,
    text: fixture.toString("hex", first, end).match(/../g).join(" "),
  };
}

function verifyHexSelection(state, fixture, start, backward) {
  assert.deepEqual(
    state,
    hexSelectionCase(fixture, start, backward),
    "hex selection changed during byte step",
  );
}

// Executed in WebView2 after the step. Never repair or refocus the selection.
function readHexSelection() {
  const source = document.querySelector(".source-text");
  const selection = getSelection();
  function offset(node, index) {
    if (!source.contains(node)) return null;
    const prefix = document.createRange();
    prefix.selectNodeContents(source);
    prefix.setEnd(node, index);
    return prefix.toString().length;
  }
  return {
    count: selection.rangeCount,
    anchor: offset(selection.anchorNode, selection.anchorOffset),
    focus: offset(selection.focusNode, selection.focusOffset),
    text: selection.toString(),
  };
}

function verifyPosition(state, address) {
  assert.equal(state.input, address === null ? "" : String(address));
  assert.equal(state.collapsed, true, "old range survived the switch");
}

function verifyRange(state, { address, end, membership }, at, reveal = true) {
  if (at === null) {
    assert.equal(state.label, null, "expired selection");
    assert.deepEqual(state.memberships, [], "expired selection membership");
    assert.deepEqual(state.actions, []);
    return;
  }
  assert(address <= at && at < end);
  assert.equal(
    state.label,
    `原文选区 [${address}, ${end}) · ${end - address} 字节`,
  );
  assert(state.rendered, "selection label hidden");
  assert.equal(state.memberships.length, 1, "selection membership count");
  const [hint] = state.memberships;
  assert.equal(hint.text, membership, "selection membership");
  assert(hint.rendered, "selection membership hidden");
  if (reveal) assert(hint.visible, "selection membership clipped or obscured");
  assert.deepEqual(state.actions, [
    { text: at === end - 1 ? "选区首字节" : "选区末字节", available: true },
  ]);
}

function readPosition() {
  const label = document.querySelector(".byte-jump .selection-range");
  const visible = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    el.clientWidth > 0 &&
    el.clientHeight > 0;
  return {
    input: document.querySelector(".byte-jump input").value,
    collapsed: getSelection().isCollapsed,
    label: label?.textContent ?? null,
    rendered: !!label && visible(label),
    memberships: [...document.querySelectorAll(".selection-membership")].map(
      (node) => {
        const r = node.getBoundingClientRect();
        return {
          text: node.textContent,
          rendered: !!node.closest(".byte-jump [role=status]") && visible(node),
          visible:
            r.top >= -1 &&
            r.bottom <= innerHeight + 1 &&
            r.left >= -1 &&
            r.right <= innerWidth + 1 &&
            node.contains(
              document.elementFromPoint(
                r.left + r.width / 2,
                r.top + r.height / 2,
              ),
            ),
        };
      },
    ),
    actions: [...document.querySelectorAll(".byte-jump button")]
      .filter((b) => b.textContent.includes("选区"))
      .map((b) => ({
        text: b.textContent,
        available:
          visible(b) &&
          !b.disabled &&
          b.tabIndex === 0 &&
          b.getAttribute("aria-disabled") !== "true",
      })),
  };
}

function verifyReturn(state, text) {
  assert.equal(state.text, text);
  assert(state.focused, "mode button focus");
  assert(state.hit && state.visible, "returned character hidden");
}

// Run in WebView2. Neither leg may move focus or scroll from the driver.
function watchReader(fromSource, record) {
  const $ = (selector) => document.querySelector(selector);
  const source = $(".source-text");
  const row = $(".pattern[aria-pressed=true]");
  const heading = $(".reader-title h2");
  const scroll = source.scrollTop;
  const origin = fromSource ? source : $(".source-nav button:focus");
  if (!origin || document.activeElement !== origin)
    throw Error("Wrong reader origin");
  function visible(element, clip) {
    const r = element.getBoundingClientRect();
    const bounds = clip?.getBoundingClientRect();
    return (
      element.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      }) &&
      r.width > 0 &&
      r.height > 0 &&
      r.top >= Math.max(0, bounds?.top ?? 0) - 1 &&
      r.left >= Math.max(0, bounds?.left ?? 0) - 1 &&
      r.bottom <= Math.min(innerHeight, bounds?.bottom ?? innerHeight) + 1 &&
      r.right <= Math.min(innerWidth, bounds?.right ?? innerWidth) + 1 &&
      element.contains(
        document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
      )
    );
  }
  let toRow = true;
  let modifiers;
  const events = [];
  const types = ["keydown", "keyup", "click"];
  function capture(event) {
    if (event.type === "keydown")
      modifiers =
        event.ctrlKey === !toRow &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.altKey;
    record(events, toRow ? origin : row, toRow ? row : heading, event);
  }
  for (const type of types) document.addEventListener(type, capture, true);
  window.readerTrip = {
    released: () => events.some(([type]) => type === "keyup"),
    finish() {
      const target = toRow ? row : heading;
      const hint = $('.reader-title button[aria-keyshortcuts="Escape"] kbd');
      const state = {
        events: events.splice(0),
        modifiers,
        focused: document.activeElement === target,
        visible: visible(target, toRow ? row.parentElement : null),
        retained:
          row === $(".pattern[aria-pressed=true]") &&
          source === $(".source-text") &&
          scroll === source.scrollTop,
        scrolled: scroll > 0,
        hint: hint?.textContent === "Esc" && visible(hint),
      };
      if (!toRow) {
        for (const type of types)
          document.removeEventListener(type, capture, true);
        delete window.readerTrip;
      }
      toRow = false;
      return state;
    },
  };
}

function verifyReader(state, toRow, scrolled) {
  const key = toRow ? "Escape" : "Enter";
  assert.deepEqual(
    state.events,
    [
      ["keydown", "origin", key, false],
      ["keyup", "destination", key, false],
    ],
    "reader input sequence",
  );
  assert(state.modifiers, "reader key modifiers");
  assert(state.focused && state.visible, "reader destination");
  assert(state.retained, "reader evidence or scroll changed");
  if (scrolled) assert(state.scrolled, "expected a scrolled frame");
  if (!toRow) assert(state.hint, "missing reader shortcut");
}

async function exerciseReaderReturn(
  { evaluate, wait, send, check },
  record,
  name,
  address = null,
  position,
) {
  const hex = address !== null;
  await evaluate(`(${watchReader})(${hex}, ${record})`);
  for (const toRow of [true, false]) {
    const label = name + (toRow ? " Escape" : " Ctrl+Enter");
    const key = toRow ? "Escape" : "Enter";
    for (const type of ["rawKeyDown", "keyUp"])
      send("Input.dispatchKeyEvent", {
        type,
        key,
        code: key,
        windowsVirtualKeyCode: toRow ? 27 : 13,
        modifiers: toRow ? 0 : 2,
      });
    await wait(label, "window.readerTrip.released()");
    const state = await evaluate("window.readerTrip.finish()");
    verifyReader(state, toRow, name === "repeated");
    if (hex) await position(address, true, false);
    await check(label, "17", { hex, address, reveal: false });
  }
}

async function exerciseSelection(
  { evaluate, wait, send, enter, check, checkAddress, readerTrip },
  fixture,
  start,
  page,
  name,
) {
  const range = selectionCase(fixture, start, name);
  const { address, end, text, from, backward, click } = range;
  const prepared = await evaluate(
    `(${inspectText})(${from}, ${text.length}, ${backward})`,
  );
  assert.equal(prepared.text, text);
  assert(prepared.focused && prepared.anchored);
  if (backward) assert(prepared.annotations, "missing annotated endpoints");

  function key(key, code, modifiers = 0) {
    const input = { key, code: key, windowsVirtualKeyCode: code, modifiers };
    send("Input.dispatchKeyEvent", { ...input, type: "rawKeyDown" });
    send("Input.dispatchKeyEvent", { ...input, type: "keyUp" });
  }
  async function clickButton(selector) {
    const { x, y, hit } = await evaluate(`(() => {
      const button = document.querySelector(${JSON.stringify(selector)});
      button.scrollIntoView({block:"nearest"});
      const r = button.getBoundingClientRect();
      const x = (r.left + r.right)/2, y = (r.top + r.bottom)/2;
      return { x, y, hit: button.contains(document.elementFromPoint(x, y)) };
    })()`);
    assert(hit, selector + " hidden");
    for (const type of ["mousePressed", "mouseReleased"])
      send("Input.dispatchMouseEvent", {
        type,
        x,
        y,
        button: "left",
        clickCount: 1,
      });
  }
  if (click) await clickButton(".source-toolbar button");
  else key("Enter", 13, 2);

  async function position(expected, retained = true, reveal = true) {
    const state = await evaluate(`(${readPosition})()`);
    verifyPosition(state, expected);
    verifyRange(state, range, retained ? expected : null, reveal);
  }
  async function located(label, expected, retained = true) {
    await checkAddress(name + label, expected, page, () =>
      position(expected, retained),
    );
  }
  await located(" selected", address);
  if (backward) {
    key("ArrowRight", 39);
    await located(" right", address + 1);
    key("ArrowLeft", 37);
    await located(" left", address);
  }
  await enter(".byte-jump button", "选区末字节");
  await located(" final byte", end - 1);
  await enter(".byte-jump button", "选区首字节");
  await located(" initial byte", address);
  if (name === "annotations" || name === "repeated")
    await readerTrip(name, address, position);
  if (name === "annotations") {
    for (const reverse of [true, false]) {
      const expected = hexSelectionCase(fixture, start, reverse);
      const from = Math.min(expected.anchor, expected.focus);
      const selected = await evaluate(
        `(${inspectText})(${from}, ${expected.text.length}, ${reverse})`,
      );
      assert(selected.focused && selected.anchored);
      assert.equal(selected.text, expected.text);
      if (reverse)
        await clickButton('.byte-steps button[aria-label="下一字节"]');
      else await enter(".byte-steps button", "上一字节");
      const at = reverse ? address + 1 : address;
      const label = reverse ? "hex selection next" : "hex selection previous";
      await checkAddress(label, at, page, async () => {
        verifyHexSelection(
          await evaluate(`(${readHexSelection})()`),
          fixture,
          start,
          reverse,
        );
        const state = await evaluate(`(${readPosition})()`);
        assert.equal(state.input, String(at));
        verifyRange(state, range, at);
      });
    }
  }
  if (name === "damaged") {
    // Leave the range, then return to the very same address without
    // intervening focus or selection changes by the driver.
    key("ArrowLeft", 37);
    await located(" outside", address - 1, false);
    key("ArrowRight", 39);
    await located(" reentered", address, false);
  }
  await enter(".source-toolbar button", "十六进制");
  await wait(
    name + " text",
    `!!document.querySelector('.source-toolbar button[aria-pressed=false]')`,
  );
  await position(null);
  const first = String.fromCodePoint(text.codePointAt(0));
  verifyReturn(
    await evaluate(`(${inspectText})(${from}, ${first.length})`),
    first,
  );
  await check(name + " text", "17", { page });
}

module.exports = {
  exerciseReaderReturn,
  exerciseSelection,
  inspectText,
  selectionCase,
  verifyHexSelection,
  verifyPosition,
  verifyRange,
  verifyReader,
  verifyReturn,
};
