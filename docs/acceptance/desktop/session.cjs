const assert = require("node:assert/strict");
const { classFixture } = require("./classes.cjs");
const { installInvoke } = require("./replacement.cjs");

// Serialized into one isolated WebView. Drop successful replies only. Any
// protocol violation must remain visible even if the UI catches the error.
function loseSessionReplies(win, installInvoke, bytes) {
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

  function check(ok = true) {
    if (!ok) failure ??= new Error("Unexpected session call during " + stage);
    if (failure) throw failure;
    return true;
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
        )
          stage = "released";
        else failure ??= new Error("Host did not confirm expiry");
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
      stage = "reading";
      return recovered;
    }
    check(cmd === "close_log");
    expectArgs({ id });
    stage = "closing";
    await forward();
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
    opened: () => check() && stage === "reading",
    read,
    close() {
      check(read());
      stage = "close_log";
      return true;
    },
    closed: () => check() && stage === "released",
    restore: () => undo() && !failure && stage === "released",
  };
}

async function exerciseSessionReplies({
  evaluate,
  wait,
  enter,
  pickClasses,
  checks,
}) {
  assert(
    await evaluate(`(() => {
    if (!document.querySelector(".source-text mark")) return false;
    window.sessionReplies = (${loseSessionReplies})(window, ${installInvoke}, ${classFixture.length});
    return true;
  })()`),
  );
  let restored;
  try {
    await pickClasses();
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

module.exports = { loseSessionReplies, exerciseSessionReplies };
