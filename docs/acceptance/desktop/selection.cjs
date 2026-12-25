const assert = require("node:assert/strict");

// The synthetic fixture fixes byte positions independently of the DOM. Derive
// UTF-16 positions from the original bytes, including the malformed prelude.
const ranges = {
  annotations: { address: 306, bytes: 100, backward: true },
  repeated: { address: 4328, bytes: 8, click: true },
  literal: { address: 203, bytes: 3 },
};

function selectionCase(fixture, start, name) {
  const { address, bytes, backward = false, click = false } = ranges[name];
  const text = fixture.subarray(address, address + bytes).toString();
  const from = fixture.subarray(start, address).toString().length;
  return { address, text, from, backward, click };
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

function verifyPosition(state, address) {
  assert.equal(state.input, address === null ? "" : String(address));
  assert.equal(state.collapsed, true, "old range survived the switch");
}

function verifyReturn(state, text) {
  assert.equal(state.text, text);
  assert(state.focused, "mode button focus");
  assert(state.hit && state.visible, "returned character hidden");
}

async function exerciseSelection(
  { evaluate, wait, send, enter, check, checkAddress },
  fixture,
  start,
  page,
  name,
) {
  const { address, text, from, backward, click } = selectionCase(
    fixture,
    start,
    name,
  );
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
  if (click) {
    const { x, y, hit } = await evaluate(`(() => {
      const button = document.querySelector(".source-toolbar button");
      button.scrollIntoView({block:"nearest"});
      const r = button.getBoundingClientRect();
      const x = (r.left + r.right)/2, y = (r.top + r.bottom)/2;
      return { x, y, hit: button.contains(document.elementFromPoint(x, y)) };
    })()`);
    assert(hit, "mode button hidden");
    for (const type of ["mousePressed", "mouseReleased"])
      send("Input.dispatchMouseEvent", {
        type,
        x,
        y,
        button: "left",
        clickCount: 1,
      });
  } else key("Enter", 13, 2);

  async function position(expected) {
    verifyPosition(
      await evaluate(`({
      input: document.querySelector(".byte-jump input").value,
      collapsed: getSelection().isCollapsed,
    })`),
      expected,
    );
  }
  async function located(label, expected) {
    await checkAddress(name + label, expected, page);
    await position(expected);
  }
  await located(" selected", address);
  if (backward) {
    key("ArrowRight", 39);
    await located(" right", address + 1);
    key("ArrowLeft", 37);
    await located(" left", address);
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
  exerciseSelection,
  selectionCase,
  verifyPosition,
  verifyReturn,
};
