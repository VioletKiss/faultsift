const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");

function visible(win, el) {
  if (!el?.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    return false;
  const r = el.getBoundingClientRect();
  return (
    r.width > 0 &&
    r.height > 0 &&
    r.left >= 0 &&
    r.top >= 0 &&
    r.right <= win.innerWidth &&
    r.bottom <= win.innerHeight &&
    el.contains(
      win.document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
    )
  );
}

// Runs in the isolated desktop document. Hold the actual retry result so the
// driver can inspect the loading state before releasing the two choices.
function watchFeedback(install, visible) {
  const $ = (selector) => document.querySelector(selector);
  const byte = $(".byte-jump input");
  const byteForm = byte.form;
  const minute = $(".minute-locator input");
  const source = $(".source-text");
  const row = $(".pattern[aria-pressed=true]");
  const bucket = $(".bucket[aria-pressed=true]");
  const core = window.__TAURI__.core;
  const invoke = core.invoke;
  const calls = [];
  let release,
    held = false;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const restore = install(window, (cmd, args, ...rest) => {
    calls.push(cmd === "locate_minute" ? args.start : cmd);
    if (cmd === "locate_minute" && calls.length === 1)
      return Promise.reject({ kind: "retryable", message: "测试命令失败。" });
    const result = invoke.call(core, cmd, args, ...rest);
    if (cmd !== "locate_minute" || calls.length !== 2) return result;
    return result.then(async (data) => {
      held = true;
      await gate;
      return data;
    });
  });
  let submissions = 0;
  const submit = (event) => {
    if (event.isTrusted) submissions++;
  };
  byteForm.addEventListener("submit", submit);
  const shown = (el) => visible(window, el);
  window.feedbackProbe = {
    byte,
    minute,
    submissions: () => submissions,
    bottom() {
      scrollBy(0, byte.getBoundingClientRect().bottom - innerHeight + 6);
      const gap = innerHeight - byte.getBoundingClientRect().bottom;
      const alert = document.getElementById(
        byte.getAttribute("aria-describedby"),
      );
      return (
        document.activeElement === byte &&
        shown(byte) &&
        gap >= 5 &&
        gap <= 7 &&
        (submissions === 0
          ? !alert
          : alert?.getBoundingClientRect().top >= innerHeight)
      );
    },
    top() {
      const retry = $(".minute-locator [role=alert] button");
      retry.focus();
      scrollBy(0, retry.getBoundingClientRect().top - 4);
      return (
        document.activeElement === retry &&
        shown(retry) &&
        Math.abs(retry.getBoundingClientRect().top - 4) <= 1 &&
        minute.getBoundingClientRect().bottom <= 0
      );
    },
    held: () => held,
    reply: release,
    state(isByte) {
      const field = isByte ? byte : minute;
      const block = isByte
        ? document.getElementById(byte.getAttribute("aria-describedby"))
        : minute.form.querySelector(".minute-options, [role]");
      const actions = block
        ? [...block.querySelectorAll("button:enabled")]
        : [];
      return {
        focused: document.activeElement === field,
        retained:
          source === $(".source-text") &&
          row === $(".pattern[aria-pressed=true]") &&
          bucket === $(".bucket[aria-pressed=true]") &&
          byte === $(".byte-jump input") &&
          minute === $(".minute-locator input"),
        fieldVisible: shown(field),
        blockVisible:
          shown(block) &&
          (isByte
            ? block.matches("[role=alert]") &&
              byte.getAttribute("aria-invalid") === "true"
            : !block.matches(".minute-options") ||
              shown(block.querySelector("[role=status]"))),
        actionsVisible: actions.every(
          (action) =>
            shown(action) && [...action.querySelectorAll("time")].every(shown),
        ),
        value: field.value,
        message: isByte ? block?.textContent : block?.firstChild?.textContent,
        actions: actions.map((el) => el.textContent),
        calls,
        ...(isByte && { range: [field.selectionStart, field.selectionEnd] }),
      };
    },
    finish() {
      release();
      byteForm.removeEventListener("submit", submit);
      delete window.feedbackProbe;
      return restore() && calls.length === 2 && submissions === 2;
    },
  };
}

function verifyFeedback(state, phase, bytes) {
  const byte = phase === "byte";
  const messages = {
    byte: `请输入 0 到 ${bytes - 1} 之间的整数，不含前导零`,
    failure: "测试命令失败。",
    loading: "正在定位分钟…",
    gap: "该分钟没有时间线记录",
  };
  assert(state.focused && state.retained, phase + " lost focus or evidence");
  assert(state.fieldVisible, phase + " field outside window");
  assert(
    state.blockVisible && state.actionsVisible,
    phase + " feedback outside window",
  );
  assert.equal(state.value, byte ? "00" : "1970-01-01 00:04");
  if (byte) assert.deepEqual(state.range, [0, 2]);
  assert.equal(state.message, messages[phase]);
  assert.deepEqual(
    state.actions,
    {
      byte: [],
      failure: ["重试定位分钟"],
      loading: [],
      gap: ["前一个 1970-01-01 00:03", "后一个 1970-01-01 00:17"],
    }[phase],
  );
  assert.deepEqual(
    state.calls,
    byte ? [] : phase === "failure" ? [240] : [240, 240],
  );
}

async function exerciseFeedback(
  { evaluate, wait, send, pressEnter, check },
  bytes,
) {
  const verify = async (phase) =>
    verifyFeedback(
      await evaluate(`feedbackProbe.state(${phase === "byte"})`),
      phase,
      bytes,
    );
  const escape = () => {
    for (const type of ["rawKeyDown", "keyUp"])
      send("Input.dispatchKeyEvent", {
        type,
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
  };
  assert(
    await evaluate(`(${watchFeedback})(${installInvoke}, ${visible}); true`),
  );
  let restored;
  try {
    await evaluate("feedbackProbe.byte.focus()");
    send("Input.insertText", { text: "00" });
    await wait("invalid draft", "feedbackProbe.byte.value === '00'");
    for (let i = 0; i < 2; i++) {
      assert(
        await evaluate("feedbackProbe.bottom()"),
        "start byte edit at lower edge",
      );
      pressEnter();
      await wait("byte submit", `feedbackProbe.submissions() === ${i + 1}`);
      await verify("byte");
    }
    escape();
    await wait(
      "byte reset",
      "feedbackProbe.byte.value === '' && !feedbackProbe.byte.hasAttribute('aria-describedby')",
    );
    await check("feedback byte at lower edge", "17");

    await evaluate("feedbackProbe.minute.focus()");
    send("Input.insertText", { text: "1970-01-01 00:04" });
    await wait(
      "gap draft",
      "feedbackProbe.minute.value === '1970-01-01 00:04'",
    );
    pressEnter();
    await wait(
      "minute retry",
      "!!document.querySelector('.minute-locator [role=alert] button')",
    );
    await verify("failure");
    assert(
      await evaluate("feedbackProbe.top()"),
      "start retry with the input above the window",
    );
    pressEnter();
    await wait("minute response held", "feedbackProbe.held()");
    await verify("loading");
    await evaluate("feedbackProbe.reply()");
    await wait("minute choices", "!!document.querySelector('.minute-options')");
    await verify("gap");
    escape();
    await wait(
      "minute reset",
      "feedbackProbe.minute.value === '1970-01-01 00:17' && !document.querySelector('.minute-options')",
    );
    await check("feedback retry at upper edge", "17");
  } finally {
    restored = await evaluate("feedbackProbe.finish()");
  }
  assert(restored, "restore feedback bridge");
}

module.exports = { exerciseFeedback, verifyFeedback, visible };
