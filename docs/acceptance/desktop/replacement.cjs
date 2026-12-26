const assert = require("node:assert/strict");

// Injected into the isolated WebView. Either or both namespaces may be frozen.
function installInvoke(win, invoke) {
  const host = win.__TAURI__;
  const core = host.core;
  const original = core.invoke;
  let undo;
  if (Reflect.set(core, "invoke", invoke))
    undo = () => Reflect.set(core, "invoke", original);
  else if (Reflect.set(host, "core", { ...core, invoke }))
    undo = () => Reflect.set(host, "core", core);
  else if (
    Reflect.set(win, "__TAURI__", { ...host, core: { ...core, invoke } })
  )
    undo = () => Reflect.set(win, "__TAURI__", host);
  else throw new Error("Cannot replace invoke");
  if (win.__TAURI__.core.invoke !== invoke) {
    undo();
    throw new Error("Invocation hook was not installed");
  }
  return () => undo() && win.__TAURI__.core.invoke === original;
}

function controlReplacement(win, installInvoke) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const commands = ["begin_open", "open_log", "open_progress", "cancel_open"];
  const waiting = new Map();
  let request, failure;
  let started = false;
  let stopping = false;
  let expectName = true;

  function invalid(command) {
    // The app deliberately catches sampling errors. Keep the first failure
    // observable to the driver even if the app continues.
    failure ??= new Error("Unexpected replacement command: " + command);
    return Promise.reject(failure);
  }

  function invoke(...args) {
    const [command, input] = args;
    if (!commands.includes(command)) return original.apply(core, args);
    if (command === "begin_open") {
      if (request || typeof input?.request !== "string" || !input.request)
        return invalid(command);
      request = input.request;
      return Promise.resolve();
    }
    if (!request || input?.request !== request || waiting.has(command))
      return invalid(command);
    if (command === "open_log") {
      if (started) return invalid(command);
      started = true;
    } else if (!waiting.has("open_log") || stopping) {
      return invalid(command);
    } else if (command === "open_progress") {
      if (input.includeName !== expectName) return invalid(command);
    } else {
      stopping = true;
    }
    return new Promise((resolve, reject) => {
      waiting.set(command, { resolve, reject, includeName: input.includeName });
    });
  }

  const undo = installInvoke(win, invoke);
  return {
    pending(command) {
      if (failure) throw failure;
      return waiting.has(command);
    },
    reply(command, value, includeName, options) {
      if (failure) throw failure;
      const call = waiting.get(command);
      if (!call) throw new Error("No pending " + command);
      if (command === "open_progress") {
        if (includeName !== call.includeName)
          throw new Error("Unexpected includeName");
        if (value?.name && !stopping && !options?.discard) expectName = false;
      }
      waiting.delete(command);
      if (command === "cancel_open") {
        // The real host returns unit. Keep rejection distinct from a
        // malformed success even when the payload resembles a failure.
        stopping = !options?.reject && value == null;
      }
      if (command === "cancel_open" && options?.reject) {
        call.reject({ kind: "retryable", message: "测试命令失败。" });
      } else call.resolve(value);
      // A poll may already have started before the retry was pressed.
      if (command === "open_log" && waiting.has("open_progress")) {
        waiting.get("open_progress").resolve(null);
        waiting.delete("open_progress");
      }
      return true;
    },
    restore() {
      return undo() && !failure;
    },
  };
}

// This probe runs only in the isolated WebView2 document after a real open.
function watchReplacement(control, record, installInvoke) {
  const $ = (selector) => document.querySelector(selector);
  const origin = $(".reader-title button");
  const marker = $(".source-text [data-byte-target]");
  const source = $(".source-text");
  const pattern = $(".pattern[aria-pressed=true]");
  const cancel = () => $(".open-progress button");
  const visible = (el) => {
    if (!el) return false;
    const { left, top, width, height } = el.getBoundingClientRect();
    return (
      width > 0 &&
      height > 0 &&
      top >= 0 &&
      left >= 0 &&
      left + width <= innerWidth &&
      top + height <= innerHeight &&
      el.contains(document.elementFromPoint(left + width / 2, top + height / 2))
    );
  };
  const events = [];
  const keys = ["keydown", "click", "keyup"];
  const capture = (event) => record(events, cancel(), origin, event);
  let stroke;
  function inspectKey(event) {
    const move = stroke;
    if (!move) return;
    const down = event.type === "keydown";
    move.trusted &&=
      event.isTrusted &&
      !event.repeat &&
      event.key === move.key &&
      event.shiftKey === move.shift &&
      event.target === (down ? move.from : move.to) &&
      move.count === (down ? 0 : 1);
    move.count++;
    if (!down)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          move.painted = true;
        }),
      );
  }
  function inspection(name) {
    if (!stroke || !name) return;
    const style = getComputedStyle(name);
    const suffix = "[U+2069].log";
    const text = name.firstChild;
    const range = document.createRange();
    range.setStart(text, text.length - suffix.length);
    range.setEnd(text, text.length);
    const end = range.getBoundingClientRect();
    const box = name.getBoundingClientRect();
    return {
      trusted: stroke.trusted && stroke.count === 2 && name === stroke.name,
      focused: document.activeElement === name,
      outlined:
        name.matches(":focus-visible") &&
        style.outlineStyle !== "none" &&
        parseFloat(style.outlineWidth) > 0,
      tabIndex: name.tabIndex,
      offset: name.scrollLeft,
      width: name.clientWidth,
      total: name.scrollWidth,
      suffix:
        text.data.endsWith(suffix) &&
        end.width > 0 &&
        end.height > 0 &&
        end.left >= box.left - 1 &&
        end.right <= box.right + 1 &&
        end.top >= box.top - 1 &&
        end.bottom <= box.bottom + 1 &&
        name.contains(
          document.elementFromPoint(end.right - 1, end.top + end.height / 2),
        ),
    };
  }
  origin.focus();
  if (document.activeElement !== origin || !marker || !pattern)
    throw Error("Missing retained evidence");
  const bridge = control(window, installInvoke);
  window.replacement = {
    ...bridge,
    reveal: () => marker.scrollIntoView({ block: "center", inline: "nearest" }),
    inspect(key, shift) {
      const name = $(".pending-name");
      if (name?.tabIndex !== 0) throw Error("Pending filename unreachable");
      if (!stroke) {
        document.addEventListener("keydown", inspectKey, true);
        document.addEventListener("keyup", inspectKey, true);
      }
      stroke = {
        name,
        key,
        shift,
        count: 0,
        trusted: true,
        painted: false,
        from: shift ? cancel() : name,
        to: key === "Tab" && !shift ? cancel() : name,
      };
    },
    painted: () => stroke.painted,
    watch() {
      stroke = undefined;
      for (const key of keys) document.addEventListener(key, capture, true);
    },
    released: () => events.some(([type]) => type === "keyup"),
    state() {
      const name = $(".pending-name");
      const phase = $(".scan-label strong");
      const label = $(".scan-label > span");
      const meter = $(".open-progress progress");
      const alert = $(".banner.error");
      const button = cancel();
      const retained =
        $(".file-heading h1")?.textContent === "rc-desktop.log" &&
        $(".pattern[aria-pressed=true]") === pattern &&
        $(".source-text") === source &&
        $(".source-text [data-byte-target]") === marker;
      return {
        retained,
        visible:
          [phase, button, name, label, meter, marker, alert]
            .filter(Boolean)
            .every(visible) &&
          document.documentElement.scrollWidth <= innerWidth,
        name: name?.textContent,
        title: name?.title,
        inspection: inspection(name),
        phase: phase?.textContent,
        label: label?.textContent,
        percent: meter?.value,
        disabled: button?.disabled,
        focused: document.activeElement === button,
        error: alert?.textContent,
        // The outer scroll offset can compensate for the cancellation alert.
        // Measure what the investigator sees and the reader's own scroll.
        position: [
          source.scrollLeft,
          source.scrollTop,
          marker.getBoundingClientRect().left,
          marker.getBoundingClientRect().top,
        ],
        restored:
          document.activeElement === origin &&
          visible(origin) &&
          !$(
            ".replacement-progress, .open-progress, .pending-name, .banner.error",
          ),
        events,
      };
    },
    finish() {
      document.removeEventListener("keydown", inspectKey, true);
      document.removeEventListener("keyup", inspectKey, true);
      for (const key of keys) document.removeEventListener(key, capture, true);
      delete window.replacement;
      return bridge.restore();
    },
  };
  return true;
}

const longPart = "a".repeat(160);
const pendingName = "备份  \u200b[U+202E]\u202e" + longPart + "\u2069.log";
const safeName =
  "文件名含方向控制符 · 特殊字符 备份〔空格×2〕〔U+200B〕[[U+202E][U+202E]" +
  longPart +
  "[U+2069].log";
const total = "18446744073709551615";
const nearEnd = "18446744073709551614";
const preparing = "正在准备打开日志…";
const scan = "正在扫描日志";
const finalizing = "正在整理分析结果…";
const stopping = "正在取消，等待分析停止…";
const failed = "取消失败，可重试。测试命令失败。";
const unconfirmed = "未能确认取消请求，可重试。";

function verifyProgress(state, phase, scanned, error, inspecting = false) {
  assert(state.retained, "previous evidence replaced");
  assert(state.visible, "progress or retained byte not visible");
  assert.equal(state.phase, "新文件 · " + phase);
  assert.equal(state.disabled, phase === stopping);
  if (!state.disabled) assert.equal(state.focused, !inspecting, "Cancel focus");
  assert.equal(state.error, error);
  assert.equal(state.name, scanned ? safeName : undefined);
  assert.equal(state.title, state.name);
  const format = (n) => BigInt(n).toLocaleString("zh-CN");
  const percent = scanned === total ? 100 : scanned === nearEnd ? 99.9 : 0;
  assert.equal(state.percent, scanned ? percent : undefined);
  assert.equal(
    state.label,
    scanned
      ? `已扫描 ${format(scanned)} / ${format(total)} 字节${percent.toFixed(1)}%`
      : undefined,
  );
}

function verifyInspection(view, step, position) {
  const reading = step !== "return";
  verifyProgress(view, scan, nearEnd, undefined, reading);
  assert.deepEqual(
    view.position,
    position,
    "byte moved during filename inspection",
  );
  const label = view.inspection;
  assert(
    label?.trusted,
    "expected a trusted key on the pending filename or Cancel",
  );
  assert.equal(label.tabIndex, 0);
  assert.equal(label.focused, reading);
  if (reading) assert(label.outlined, "missing filename focus outline");
  const { width, total, offset } = label;
  assert(width > 0 && total > width, "expected a clipped filename");
  if (step === "end" || step === "end again") {
    assert(
      Math.abs(total - width - offset) <= 1 && label.suffix,
      "hidden filename suffix",
    );
  } else if (step === "pan") {
    assert(
      offset > 0 && offset < Math.min(width, total - width),
      "expected overlapping filename text",
    );
  } else {
    assert.equal(offset, 0, "expected the beginning of the filename");
  }
}

function verifyRestored(state) {
  assert(state.retained && state.restored, "return to previous reader");
  assert.deepEqual(
    state.events,
    [
      ["keydown", "origin", "Enter", false],
      ["click", "origin", "", false],
      ["keydown", "destination", "Enter", true],
      ["keyup", "destination", "Enter", false],
    ],
    "one retry without activating the restored button",
  );
}

async function exerciseReplacement(
  { send, wait, evaluate, pressEnter, checks },
  record,
) {
  const state = () => evaluate("replacement.state()");
  const pending = (cmd) => wait(cmd, `replacement.pending('${cmd}')`);
  async function reply(command, value, includeName = false, options) {
    await pending(command);
    const args = JSON.stringify([command, value, includeName, options]);
    assert(await evaluate(`replacement.reply(...${args})`));
  }
  let position;
  async function check(step, phase, scanned, error) {
    const view = await state();
    verifyProgress(view, phase, scanned, error);
    position ??= view.position;
    assert.deepEqual(view.position, position, "byte moved during replacement");
    checks.push({ name: step, scanned, percent: view.percent });
  }
  async function rejected(step, sample, phase, scanned, error) {
    await reply("open_progress", sample, phase === preparing, {
      discard: true,
    });
    // An unchanged frame immediately after delivery could predate the reply.
    // Wait for its successor and hold it until the check is complete.
    await pending("open_progress");
    await check("reject progress " + step, phase, scanned, error);
  }
  const key = (data) => send("Input.dispatchKeyEvent", data);
  const open = {
    key: "o",
    code: "KeyO",
    windowsVirtualKeyCode: 79,
    modifiers: 2,
  };
  const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
  const down = { ...enter, type: "keyDown", text: "\r" };
  let restored;
  assert(
    await evaluate(
      `(${watchReplacement})(${controlReplacement}, ${record}, ${installInvoke})`,
    ),
  );
  try {
    key({ ...open, type: "rawKeyDown" });
    key({ ...open, type: "keyUp" });
    await pending("open_log");
    await wait("replacement focus", "replacement.state().focused");
    await evaluate("replacement.reveal()");
    await check("prepare replacement", preparing);
    await rejected("overshoot", { scanned: "11", total: "10" }, preparing);
    await rejected(
      "malformed bytes",
      { scanned: "not-bytes", total, name: "discarded.log" },
      preparing,
    );

    await reply(
      "open_progress",
      { scanned: "1", total, name: pendingName },
      true,
    );
    await wait("first sample", "replacement.state().percent === 0");
    await check("named replacement", scan, "1");
    await rejected(
      "changed total",
      { scanned: "2", total: nearEnd },
      scan,
      "1",
    );
    await reply("open_progress", { scanned: nearEnd, total });
    await wait("counters only", "replacement.state().percent === 99.9");
    await check("retain replacement name", scan, nearEnd);

    for (const [step, code, vk] of [
      ["focus", "Tab", 9],
      ["pan", "ArrowRight", 39],
      ["end", "End", 35],
      ["home", "Home", 36],
      ["end again", "End", 35],
      ["return", "Tab", 9],
    ]) {
      const shift = step === "focus";
      await evaluate(`replacement.inspect('${code}', ${shift})`);
      const input = {
        key: code,
        code,
        windowsVirtualKeyCode: vk,
        modifiers: shift ? 8 : 0,
      };
      key({ ...input, type: "rawKeyDown" });
      key({ ...input, type: "keyUp" });
      await wait("filename " + step, "replacement.painted()");
      verifyInspection(await state(), step, position);
      checks.push({ name: "pending filename " + step });
    }

    await pending("open_progress");
    pressEnter();
    await pending("cancel_open");
    await wait("stopping", "replacement.state().disabled");
    await reply("open_progress", { scanned: total, total });
    await check("ignore late progress", stopping, nearEnd);
    await reply("cancel_open", null, false, { reject: true });
    await wait(
      "cancel failure",
      "replacement.state().error && replacement.state().focused",
    );
    await check("retry available", scan, nearEnd, failed);
    await reply("open_progress", { scanned: total, total });
    await wait("finalizing", "replacement.state().percent === 100");
    await check("finalizing replacement", finalizing, total, failed);
    await rejected(
      "after EOF",
      { scanned: nearEnd, total },
      finalizing,
      total,
      failed,
    );

    pressEnter();
    await pending("cancel_open");
    await wait("retry sent", "replacement.state().disabled");
    await reply("cancel_open", { kind: "other", message: "discarded" });
    await wait(
      "unconfirmed cancellation",
      "replacement.state().error && replacement.state().focused",
    );
    await check("unconfirmed cancellation", finalizing, total, unconfirmed);

    await evaluate("replacement.watch()");
    key(down);
    try {
      await reply("cancel_open", null);
      await wait("retry pending", "replacement.state().disabled");
      await check("wait for cancelled worker", stopping, total);
      await reply("open_log", null);
      await wait("reader focus", "replacement.state().restored");
      key({ ...down, autoRepeat: true });
    } finally {
      key({ ...enter, type: "keyUp" });
    }
    await wait("release after retry", "replacement.released()");
    verifyRestored(await state());
    checks.push({ name: "held retry to restored reader" });
  } finally {
    restored = await evaluate("replacement.finish()");
  }
  assert(restored, "original bridge and valid command sequence");
}

module.exports = {
  installInvoke,
  controlReplacement,
  exerciseReplacement,
  verifyInspection,
  verifyProgress,
  verifyRestored,
};
