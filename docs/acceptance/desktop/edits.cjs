const assert = require("node:assert/strict");
const { controlReplacement, installInvoke } = require("./replacement.cjs");

// Input commands are queued on the socket. Observe delivery independently
// of the expected field value so a bad edit still fails the next assertion.
function watchEditKeys(doc) {
  let stroke;
  function observe(event) {
    if (!stroke) return;
    stroke.valid &&=
      stroke.count < 2 &&
      event.type === (stroke.count === 0 ? "keydown" : "keyup") &&
      event.isTrusted &&
      !event.repeat &&
      !event.isComposing &&
      event.target === stroke.field &&
      event.key === stroke.key &&
      event.shiftKey === stroke.shift &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey;
    stroke.count++;
  }
  doc.addEventListener("keydown", observe, true);
  doc.addEventListener("keyup", observe, true);
  return {
    arm(field, key, shift = false) {
      if (stroke || !field || doc.activeElement !== field)
        throw Error("Cannot start edit key " + key);
      stroke = { field, key, shift, count: 0, valid: true };
    },
    released() {
      if (!stroke) return false;
      if (!stroke.valid)
        throw Error("Unexpected edit key delivery for " + stroke.key);
      if (stroke.count !== 2) return false;
      stroke = undefined;
      return true;
    },
    stop() {
      doc.removeEventListener("keydown", observe, true);
      doc.removeEventListener("keyup", observe, true);
      stroke = undefined;
    },
  };
}

// This runs in the isolated WebView2 document. Keep the actual nodes so an
// accidental reload cannot pass just by returning identical sample bytes.
function watchEdits(control, install, watchKeys) {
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
  const keys = watchKeys(document);
  window.navigationEdit = {
    byte,
    segment,
    bridge,
    keys,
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
      keys.stop();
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
  async function editKey(field, name, code, shift = false) {
    await evaluate(
      `navigationEdit.keys.arm(navigationEdit.${field}, "${name}", ${shift})`,
    );
    if (name === "Enter") pressEnter();
    else key(name, name, code, shift ? 8 : 0);
    await wait(
      `${field} ${shift ? "Shift+" : ""}${name}`,
      "navigationEdit.keys.released()",
    );
  }
  const insert = (text) => send("Input.insertText", { text });
  const verify = async (field, step) =>
    verifyEdit(
      await evaluate(`navigationEdit.state(navigationEdit.${field})`),
      step,
    );
  assert(
    await evaluate(
      `(${watchEdits})(${controlReplacement}, ${installInvoke}, ${watchEditKeys})`,
    ),
  );
  let restored;
  try {
    await evaluate("navigationEdit.byte.focus()");
    insert("307");
    await wait("byte draft", "navigationEdit.byte.value === '307'");
    await editKey("byte", "End", 35);
    await editKey("byte", "ArrowLeft", 37);
    await editKey("byte", "ArrowLeft", 37, true);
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
    await editKey("byte", "Escape", 27);
    await verify("byte", "discarded");
    await check("edit byte after cancellation", "17");

    await evaluate("navigationEdit.segment.focus()");
    insert("2🚀");
    await wait("segment edit", "navigationEdit.segment.value !== '1'");
    await verify("segment", "rejected");
    await editKey("segment", "Enter");
    await verify("segment", "rejected");
    await editKey("segment", "Escape", 27);
    await verify("segment", "reset");
    await check("edit segment overflow", "17");
  } finally {
    restored = await evaluate("navigationEdit.finish()");
  }
  assert(restored, "restore edit bridge and validate calls");
}

module.exports = { exerciseEdits, verifyEdit, watchEditKeys };
