const assert = require("node:assert/strict");

// Runs in WebView2. Measure a single character inside each wrapped field.
function watchDrag(backward) {
  const pane = document.querySelector(".source-text");
  const logger = pane.querySelector("[data-logger]");
  const message = pane.querySelector("[data-message]");
  const mode = document.querySelector(".source-toolbar button");
  const button = backward
    ? mode
    : document.querySelector(".direction-notice > button");
  const field = (node) =>
    logger.contains(node)
      ? "logger"
      : message.contains(node)
        ? "message"
        : null;
  const center = { block: "center", behavior: "instant" };
  function point(element, rect) {
    // Avoid the middle of a glyph where the caret can snap to either side.
    const x = rect.left + rect.width * (element === button ? 0.5 : 0.25);
    const y = rect.top + rect.height / 2;
    if (!element.contains(document.elementFromPoint(x, y)))
      throw Error("Mouse target obscured");
    return { x, y };
  }
  pane.scrollTop = 0;
  pane.scrollIntoView(center);
  const points = [logger, message].map((element) => {
    const node = element.firstChild;
    const middle = Math.floor(node.length / 2);
    const range = document.createRange();
    range.setStart(node, middle);
    range.setEnd(node, middle + 1);
    return point(element, range.getBoundingClientRect());
  });

  const state = { trusted: true, moved: false };
  function observe(event) {
    const { type, target } = event;
    state.trusted &&= event.isTrusted;
    if (type === "click" && button.contains(target) && event.detail === 1) {
      // Capture before React can retire the selection or replace the text.
      const selection = getSelection();
      state.button = button === mode ? "mode" : "direction";
      state.ranges = selection.rangeCount;
      state.length = selection.toString().length;
      state.anchor = field(selection.anchorNode);
      state.focus = field(selection.focusNode);
    }
    if (state.end || !pane.contains(target)) return;
    if (type === "mousedown") state.start = field(target);
    if (type === "mousemove" && state.start && event.buttons === 1)
      state.moved = true;
    if (type === "mouseup") state.end = field(target);
  }
  const types = ["mousedown", "mousemove", "mouseup", "click"];
  for (const type of types) document.addEventListener(type, observe, true);
  window.readerDrag = {
    state,
    crossed() {
      const selection = getSelection();
      return (
        !selection.isCollapsed &&
        field(selection.anchorNode) === state.start &&
        field(selection.focusNode) === (backward ? "logger" : "message")
      );
    },
    buttonPoint() {
      button.scrollIntoView(center);
      return point(button, button.getBoundingClientRect());
    },
    finish() {
      for (const type of types)
        document.removeEventListener(type, observe, true);
      delete window.readerDrag;
    },
  };
  return backward ? points.reverse() : points;
}

function verifyDrag(state, backward) {
  const first = backward ? "message" : "logger";
  const last = backward ? "logger" : "message";
  assert.equal(state.trusted, true);
  assert.equal(state.start, first);
  assert.equal(state.moved, true);
  assert.equal(state.end, last);
  assert.equal(state.button, backward ? "mode" : "direction");
  assert.equal(state.ranges, 1);
  assert(Number.isInteger(state.length) && state.length > 0, "empty selection");
  assert.equal(state.anchor, first);
  assert.equal(state.focus, last);
}

async function dragAndClick({ evaluate, wait, send }, backward) {
  const mouse = (type, point, buttons) =>
    send("Input.dispatchMouseEvent", {
      type,
      ...point,
      button: "left",
      buttons,
      clickCount: type === "mouseMoved" ? 0 : 1,
    });
  try {
    const [a, b] = await evaluate(`(${watchDrag})(${backward})`);
    mouse("mouseMoved", a, 0);
    mouse("mousePressed", a, 1);
    await wait("start drag", "!!window.readerDrag.state.start");
    mouse("mouseMoved", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 1);
    await wait("held mouse move", "window.readerDrag.state.moved");
    mouse("mouseMoved", b, 1);
    await wait("selection across fields", "window.readerDrag.crossed()");
    mouse("mouseReleased", b, 0);
    await wait("annotated drag", "!!window.readerDrag.state.end");
    const button = await evaluate("window.readerDrag.buttonPoint()");
    mouse("mouseMoved", button, 0);
    mouse("mousePressed", button, 1);
    mouse("mouseReleased", button, 0);
    await wait("reader click", "!!window.readerDrag.state.button");
    const state = await evaluate("window.readerDrag.state");
    verifyDrag(state, backward);
    return state;
  } finally {
    await evaluate("window.readerDrag?.finish()");
  }
}

module.exports = { dragAndClick, verifyDrag };
