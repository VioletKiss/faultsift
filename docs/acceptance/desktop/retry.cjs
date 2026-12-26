const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");
const { breakFixture, verifyBreakByte } = require("./breaks.cjs");
const { readJump } = require("./preview.cjs");

// Only the first and third registrations and the final confirmation reach Rust.
// Don't turn a real rejection into the expected transport error.
function interruptOpens(win, installInvoke) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const ids = new Set();
  let expected, request, failure;
  let completed = 0;

  function invalid(reason = "unexpected open command") {
    failure ??= new Error(reason);
    throw failure;
  }
  function interrupt(next) {
    expected = next;
    if (!next) completed++;
    throw new Error("injected open failure");
  }

  const undo = installInvoke(win, async (...args) => {
    const [cmd, input] = args;
    if (failure || !expected || cmd !== expected) invalid();
    if (cmd === "begin_open") {
      request = input?.request;
      if (typeof request !== "string" || !request || ids.has(request))
        invalid();
      ids.add(request);
      if (completed === 1) interrupt();
    } else {
      if (input?.request !== request) invalid();
      if (cmd === "open_log") interrupt("recover_open");
      // Rust checks the ID against the actual ready session.
      if (
        Object.keys(input).length !== 2 ||
        typeof input.previousId !== "string" ||
        !/^[1-9][0-9]*$/.test(input.previousId)
      )
        invalid("invalid recovery arguments");
    }
    expected = undefined;
    let value;
    try {
      value = await original.apply(core, args);
    } catch (error) {
      failure ??= new Error(
        cmd === "recover_open"
          ? "host rejected recovery"
          : "host rejected registration",
      );
      throw error;
    }
    if (failure) throw failure;
    if (cmd === "recover_open") {
      if (value !== null) invalid("expected a null recovery result");
      completed++;
    } else {
      if (completed === 0) interrupt();
      expected = "open_log";
    }
    return value;
  });

  return {
    arm() {
      if (failure || expected || ids.size !== completed || completed >= 3)
        invalid();
      expected = "begin_open";
      return true;
    },
    count() {
      if (failure) throw failure;
      return completed;
    },
    restore() {
      return undo() && !failure && completed === 3;
    },
  };
}

function verifyOpenFailure(state) {
  assert(state.retained, "lost original evidence");
  assert(state.focused && !state.busy, "recovery unavailable");
  assert.equal(state.title, "打开日志失败，未切换文件");
  assert.equal(state.message, "未能与桌面应用通信，请重试。");
  assert.deepEqual(state.actions, ["关闭提示", "返回原文"]);
}

async function exerciseOpenRetry({
  evaluate,
  wait,
  send,
  enter,
  pickBreaks,
  checks,
}) {
  let restored;
  assert(
    await evaluate(`(() => {
    const source = document.querySelector(".source-text:focus");
    const marker = source?.querySelector("[data-byte-target]");
    if (!marker) return false;
    window.openRetry = { source, marker, ...(${interruptOpens})(window, ${installInvoke}) };
    return true;
  })()`),
  );
  try {
    const losses = ["registration reply", "registration", "start"];
    for (const [index, loss] of losses.entries()) {
      assert(await evaluate("openRetry.arm()"));
      for (const type of ["rawKeyDown", "keyUp"])
        send("Input.dispatchKeyEvent", {
          type,
          modifiers: 2,
          key: "o",
          code: "KeyO",
          windowsVirtualKeyCode: 79,
        });
      await wait(
        loss,
        `openRetry.count()===${index + 1} && !!document.querySelector('.banner.error button:focus')`,
      );
      verifyOpenFailure(
        await evaluate(`(() => {
        const $ = q => document.querySelector(q);
        const alert = $(".banner.error");
        return {
          retained: $(".source-text")===openRetry.source && $("[data-byte-target]")===openRetry.marker,
          busy: !!$(".open-progress") || !$(".open-controls .primary:enabled"),
          focused: document.activeElement===alert.querySelector("button"),
          title: alert.querySelector("strong")?.textContent,
          message: alert.querySelector("p")?.textContent,
          actions: [...alert.querySelectorAll("button:enabled")].map(b=>b.textContent),
        };
      })()`),
      );
      await enter(".banner.error button", "返回原文");
      await wait(
        "return to previous reader",
        `!document.querySelector('.banner.error') && !!document.querySelector('.reader-title h2:focus')`,
      );
      await enter(".reader-title button", "跳到标记");
      await wait(
        "original byte focus",
        "document.activeElement===openRetry.source",
      );
      verifyBreakByte(await evaluate("(" + readJump + ")()"), 70);
      checks.push({ name: "open retry lost " + loss });
    }
  } finally {
    restored = await evaluate(`(() => {
      const gate = window.openRetry;
      delete window.openRetry;
      return gate.restore();
    })()`);
  }
  assert(restored, "incomplete open sequence or bridge restoration");

  // The retry uses the unmodified desktop bridge, picker and source reader.
  await pickBreaks();
  await wait(
    "fresh open",
    `document.querySelector('.file-heading h1:focus')?.textContent==='rc-sentinel.log' &&
    !document.querySelector('.open-progress, .banner.error, .source-text')`,
  );
  await enter(".pattern", "orders.Reader");
  await wait(
    "reopened page",
    "!!document.querySelector('.source-text mark') && !!document.querySelector('.activity')",
  );
  const page = await evaluate(`(() => {
    const $ = q => document.querySelector(q);
    return {
      text: $(".source-text").textContent,
      marked: $(".source-text mark").textContent,
      draft: $(".byte-jump input").value,
      stale: !!$("[data-byte-target], .byte-jump [role=status], .byte-jump [role=alert], .banner.error"),
    };
  })()`);
  const text = breakFixture.toString("utf8");
  assert(page.text === text && page.marked === text, "wrong reopened sample");
  assert(!page.stale && page.draft === "", "retained byte after new open");
  checks.push({ name: "open retry native picker" });
}

module.exports = { interruptOpens, verifyOpenFailure, exerciseOpenRetry };
