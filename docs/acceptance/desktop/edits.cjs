const assert = require("node:assert/strict");
const { controlReplacement, installInvoke } = require("./replacement.cjs");

// This runs in the isolated WebView2 document. Keep the actual nodes so an
// accidental reload cannot pass just by returning identical sample bytes.
function watchEdits(control, install) {
  const $ = (selector) => document.querySelector(selector);
  const byte = $(".byte-jump input");
  const segment = $(".source-nav input");
  const source = $(".source-text");
  const row = $(".pattern[aria-pressed=true]");
  if (segment.maxLength !== 2 || segment.value !== "1") return false;
  let reads = 0;
  const bridge = control(window, (win, invoke) =>
    install(win, (cmd, ...args) => {
      if (cmd === "source_page" || cmd === "source_at_byte") reads++;
      return invoke(cmd, ...args);
    }),
  );
  let submitted = false;
  const release = (event) => {
    if (event.isTrusted && event.key === "Enter") submitted = true;
  };
  segment.addEventListener("keyup", release);
  window.navigationEdit = {
    byte,
    segment,
    bridge,
    released: () => submitted,
    state(field) {
      const id = field.getAttribute("aria-describedby");
      const error = id && document.getElementById(id);
      return {
        value: field.value,
        focused: document.activeElement === field,
        range: [
          field.selectionStart,
          field.selectionEnd,
          field.selectionDirection,
        ],
        invalid: field.getAttribute("aria-invalid"),
        error:
          error?.matches('[role="alert"]') && error.checkVisibility()
            ? error.textContent
            : null,
        reads,
        retained:
          source === $(".source-text") &&
          row === $(".pattern[aria-pressed=true]") &&
          byte === $(".byte-jump input") &&
          segment === $(".source-nav input") &&
          !$(".open-progress"),
      };
    },
    finish() {
      segment.removeEventListener("keyup", release);
      delete window.navigationEdit;
      return bridge.restore();
    },
  };
  return true;
}

function verifyEdit(state, step) {
  const values = {
    selected: "307",
    restored: "307",
    corrected: "357",
    discarded: "",
    rejected: "",
    reset: "1",
  };
  assert(state.focused && state.retained, step + " lost focus or evidence");
  assert.equal(state.reads, 0, step + " reloaded evidence");
  assert.equal(state.value, values[step], step + " draft");
  if (step === "selected" || step === "restored")
    assert.deepEqual(state.range, [1, 2, "backward"], step + " range");
  assert.equal(state.invalid, String(step === "rejected"));
  assert.equal(
    state.error,
    step === "rejected" ? "请输入 1 到 5 之间的整数段号" : null,
  );
}

async function exerciseEdits({ send, wait, evaluate, pressEnter, check }) {
  function key(key, code, windowsVirtualKeyCode, modifiers = 0) {
    for (const type of ["rawKeyDown", "keyUp"])
      send("Input.dispatchKeyEvent", {
        type,
        key,
        code,
        windowsVirtualKeyCode,
        modifiers,
      });
  }
  const insert = (text) => send("Input.insertText", { text });
  const verify = async (field, step) =>
    verifyEdit(
      await evaluate(`navigationEdit.state(navigationEdit.${field})`),
      step,
    );
  assert(
    await evaluate(`(${watchEdits})(${controlReplacement}, ${installInvoke})`),
  );
  let restored;
  try {
    await evaluate("navigationEdit.byte.focus()");
    insert("307");
    await wait("byte draft", "navigationEdit.byte.value === '307'");
    key("End", "End", 35);
    key("ArrowLeft", "ArrowLeft", 37);
    key("ArrowLeft", "ArrowLeft", 37, 8);
    await verify("byte", "selected");
    key("o", "KeyO", 79, 2);
    await wait(
      "edit replacement",
      "navigationEdit.bridge.pending('open_log') && !!document.querySelector('.open-progress button:focus')",
    );
    pressEnter();
    await wait(
      "edit cancellation",
      "navigationEdit.bridge.pending('cancel_open')",
    );
    await evaluate(
      "navigationEdit.bridge.reply('cancel_open', null); navigationEdit.bridge.reply('open_log', null)",
    );
    await wait(
      "return to edit",
      "document.activeElement === navigationEdit.byte && !document.querySelector('.open-progress')",
    );
    await verify("byte", "restored");
    insert("5");
    await wait("correct draft", "navigationEdit.byte.value !== '307'");
    await verify("byte", "corrected");
    key("Escape", "Escape", 27);
    await verify("byte", "discarded");
    await check("edit byte after cancellation", "17");

    await evaluate("navigationEdit.segment.focus()");
    insert("2🚀");
    await wait("segment edit", "navigationEdit.segment.value !== '1'");
    await verify("segment", "rejected");
    pressEnter();
    await wait("segment Enter", "navigationEdit.released()");
    await verify("segment", "rejected");
    key("Escape", "Escape", 27);
    await verify("segment", "reset");
    await check("edit segment overflow", "17");
  } finally {
    restored = await evaluate("navigationEdit.finish()");
  }
  assert(restored, "restore edit bridge and validate calls");
}

module.exports = { exerciseEdits, verifyEdit };
