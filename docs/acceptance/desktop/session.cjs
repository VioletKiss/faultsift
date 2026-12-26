const assert = require("node:assert/strict");
const { classFixture } = require("./classes.cjs");
const { installInvoke } = require("./replacement.cjs");

// Serialized into one isolated WebView. Drop successful replies only. Any
// protocol violation must remain visible even if the UI catches the error.
function loseSessionReplies(win, installInvoke, bytes, pause = false) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const remaining = new Map([
    ["timeline_page", { page: 0 }],
    ["pattern_page", { page: 0, bucket: null }],
    ["pattern_activity", { index: 0 }],
    ["source_page", { index: 0, sample: "first", page: 0 }],
  ]);
  let stage = "begin_open";
  let request, id, publication, failure;
  let reading = 0;
  let sampling = false;
  let pending;
  let restored = false;

  function check(ok = true) {
    if (!ok) failure ??= new Error("Unexpected session call during " + stage);
    if (failure) throw failure;
    return true;
  }
  function hold(phase) {
    return new Promise((resolve) => {
      pending = { phase, resolve };
    });
  }
  function release() {
    pending?.resolve();
    pending = undefined;
  }
  const decimal = (value) =>
    typeof value === "string" && /^[1-9][0-9]{0,19}$/.test(value);
  const undo = installInvoke(win, async (...args) => {
    const [cmd, input] = args;
    check(!!input && typeof input === "object");
    function expectArgs(expected) {
      const keys = Object.keys(expected);
      check(
        Object.keys(input).length === keys.length &&
          keys.every((key) => input[key] === expected[key]),
      );
    }
    async function forward() {
      try {
        return await original.apply(core, args);
      } catch (error) {
        failure ??= new Error("Host rejected " + cmd);
        throw error;
      }
    }
    if (cmd === "open_progress") {
      check(
        stage === "opening" &&
          typeof input.includeName === "boolean" &&
          !sampling,
      );
      expectArgs({ request, includeName: input.includeName });
      sampling = true;
      const progress = await forward();
      sampling = false;
      return progress;
    }
    if (stage === "reading") {
      check(remaining.has(cmd));
      expectArgs({ id, ...remaining.get(cmd) });
      remaining.delete(cmd);
      reading++;
      const result = await forward();
      reading--;
      return result;
    }

    if (stage === "repeat") {
      check(cmd === "close_log");
      expectArgs({ id });
      stage = "confirming close";
      try {
        await original.apply(core, args);
      } catch (error) {
        if (
          error?.kind === "sessionExpired" &&
          typeof error.message === "string" &&
          error.message.trim()
        ) {
          if (pause && !failure && !restored) await hold("repeat");
          stage = "released";
        } else failure ??= new Error("Host did not confirm expiry");
        throw error;
      }
      check(false);
    }
    check(stage === cmd);
    if (cmd === "begin_open") {
      request = input.request;
      check(typeof request === "string" && !!request && request.length <= 64);
      expectArgs({ request });
      stage = "registering";
      const ack = await forward();
      check();
      stage = "open_log";
      return ack;
    }
    if (cmd === "open_log") {
      expectArgs({ request, profile: "logback" });
      stage = "opening";
      const summary = await forward();
      if (restored) return summary;
      id = summary?.id;
      check(
        decimal(id) &&
          summary.name === "rc-desktop.log" &&
          summary.profile === input.profile &&
          summary.bytes === String(bytes) &&
          summary.events === "3" &&
          summary.groups === 2,
      );
      publication = JSON.stringify(summary);
      stage = "recover_open";
      throw new Error("injected open reply loss");
    }
    if (cmd === "recover_open") {
      // The preceding picker published the previous ID. No other opens
      // intervene and the host advances this sequence only at publication.
      expectArgs({ request, previousId: (BigInt(id) - 1n).toString() });
      check(decimal(input.previousId));
      stage = "confirming";
      const recovered = await forward();
      check(JSON.stringify(recovered) === publication);
      if (pause && !restored) await hold("open");
      check(!restored);
      stage = "reading";
      return recovered;
    }
    check(cmd === "close_log");
    expectArgs({ id });
    stage = "closing";
    const result = await forward();
    if (pause && !failure && !restored) await hold("close");
    // Do not trigger a second close over the restored bridge on teardown.
    if (restored) return result;
    check();
    stage = "repeat";
    throw new Error("injected close reply loss");
  });

  function read() {
    return (
      check() && stage === "reading" && !sampling && !reading && !remaining.size
    );
  }
  return {
    held: (phase) => check() && !!pending && pending.phase === phase,
    resume(phase) {
      check(!!pending && pending.phase === phase);
      release();
      return true;
    },
    opened: () => check() && stage === "reading",
    read,
    close() {
      check(read());
      stage = "close_log";
      return true;
    },
    closed: () => check() && stage === "released",
    restore() {
      if (restored) return false;
      restored = true;
      release();
      return undo() && !failure && stage === "released";
    },
  };
}

function visibleStatus(win, status) {
  return [status, status.querySelector("strong")].every((node) => {
    if (!node) return false;
    const r = node.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      node.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true,
      }) &&
      r.top >= 0 &&
      r.bottom <= win.innerHeight &&
      r.left >= 0 &&
      r.right <= win.innerWidth &&
      node.contains(
        win.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      )
    );
  });
}

// The same focusable source is present in both fixtures, even when the
// entire sample fits on one page and the Next button is unavailable.
function inspectPause(source, visible) {
  const $ = (selector) => document.querySelector(selector);
  const main = $(".workbench");
  const status = $(".replacement-progress [role=status]");
  if (!status || !main || !source) return {};
  const shown = visible(window, status);
  const focused = document.activeElement === status && status.tabIndex === -1;
  source.scrollIntoView({ block: "center", behavior: "instant" });
  source.focus({ preventScroll: true });
  const r = source.getBoundingClientRect();
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return {
    label: status.querySelector("strong")?.innerText,
    retained:
      main.contains(source) &&
      source === $(".source-text") &&
      source.tabIndex === 0,
    inert: main.inert,
    hidden:
      getComputedStyle(main).visibility === "hidden" &&
      getComputedStyle(source).visibility === "hidden",
    guarded:
      !!$(".actions select:disabled") &&
      !!$(".actions .primary:disabled") &&
      !!$(".actions > button:disabled") &&
      !$(".actions button:enabled, .replacement-progress button"),
    outside: !main.contains(status),
    focused,
    visible: shown && visible(window, status),
    blocked:
      document.activeElement === status &&
      r.width > 0 &&
      r.height > 0 &&
      r.y + r.height / 2 > status.getBoundingClientRect().bottom &&
      !!hit &&
      !main.contains(hit),
  };
}

function verifyPause(state, phase) {
  assert.deepEqual(state, {
    label: phase === "open" ? "正在确认打开结果…" : "正在关闭文件…",
    retained: true,
    inert: true,
    hidden: true,
    guarded: true,
    outside: true,
    focused: true,
    visible: true,
    blocked: true,
  });
}

async function exerciseSessionReplies({
  evaluate,
  wait,
  enter,
  pickClasses,
  checks,
}) {
  async function inspect(phase) {
    const rendered =
      phase === "open"
        ? 'document.querySelector(".replacement-progress [role=status] strong")?.textContent === "正在确认打开结果…"'
        : 'document.querySelector(".actions > button:disabled")?.textContent === "正在关闭…"';
    await wait(
      "paused " + phase,
      `sessionReplies.held("${phase}") && ${rendered}`,
    );
    verifyPause(
      await evaluate(
        `(${inspectPause})(sessionReplies.source, ${visibleStatus})`,
      ),
      phase,
    );
    assert(await evaluate(`sessionReplies.resume("${phase}")`));
    checks.push({ name: "session paused " + phase });
  }
  assert(
    await evaluate(`(() => {
    const source = document.querySelector(".source-text");
    if (!source?.querySelector("mark")) return false;
    window.sessionReplies = (${loseSessionReplies})(window, ${installInvoke}, ${classFixture.length}, true);
    window.sessionReplies.source = source;
    return true;
  })()`),
  );
  let restored;
  try {
    await pickClasses();
    await inspect("open");
    await wait(
      "confirmed publication",
      `sessionReplies.opened() &&
        document.querySelector(".file-heading h1:focus")?.textContent === "rc-desktop.log" &&
        !document.querySelector(".source-text, .open-progress, [role=alert]")`,
    );
    await enter(".pattern", "orders.Dispatch");
    await wait(
      "recovered source",
      'sessionReplies.read() && !!document.querySelector(".source-text mark") && !!document.querySelector(".activity")',
    );
    const page = await evaluate(`(() => {
      const source = document.querySelector(".source-text");
      sessionReplies.source = source;
      return {
        text: source.textContent,
        sample: source.querySelector("mark").textContent,
        clean: !document.querySelector("[role=alert], [data-byte-target], .open-progress"),
      };
    })()`);
    // The class fixture contains three equal-length events, X followed by two Ys.
    assert(
      page.clean && page.text === classFixture.toString("utf8", 0, 8192),
      "wrong recovered page",
    );
    assert(
      page.sample === classFixture.toString("utf8", 0, classFixture.length / 3),
      "wrong recovered event",
    );
    checks.push({ name: "session reply recovered open" });

    assert(await evaluate("sessionReplies.close()"));
    await enter(".actions > button", "关闭文件");
    await inspect("close");
    await inspect("repeat");
    await wait(
      "confirmed close",
      'sessionReplies.closed() || !!document.querySelector(".banner.error")',
    );
    assert(await evaluate("sessionReplies.closed()"), "unconfirmed close");
    await wait(
      "released session",
      `!!document.querySelector(".landing .primary:enabled:focus") &&
       !document.querySelector(".source-text, .file-heading, .open-progress, [role=alert], .actions")`,
    );
  } finally {
    restored = await evaluate(`(() => {
      const gate = window.sessionReplies;
      delete window.sessionReplies;
      return gate.restore();
    })()`);
  }
  assert(restored, "incomplete session recovery or bridge restoration");
  checks.push({ name: "session reply confirmed close" });
}

module.exports = {
  loseSessionReplies,
  exerciseSessionReplies,
  verifyPause,
  visibleStatus,
};
