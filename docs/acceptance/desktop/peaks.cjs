const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");
const { visible } = require("./feedback.cjs");
const {
  frequencyFixture,
  readScope,
  later,
  verifyLocated,
  verifyEvidence,
} = require("./frequency.cjs");

// Hold one fulfilled 00:17 read so even a fast machine exercises the return
// control. Never hold an error or change the value delivered by the host.
function holdPeak(win, install, id) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const calls = [];
  let waiting,
    stopped = false,
    claimed = false;
  const restore = install(win, (...input) => {
    const [cmd, args] = input;
    if (calls.length < 6) calls.push({ cmd, args });
    const result = original.apply(core, input);
    if (
      claimed ||
      cmd !== "pattern_page" ||
      args?.id !== id ||
      args.bucket !== 1020 ||
      args.page !== 0
    )
      return result;
    claimed = true;
    return result.then((page) => {
      if (stopped || !Array.isArray(page?.rows) || !page.rows.length)
        return page;
      return new Promise((resolve) => {
        waiting = () => resolve(page);
      });
    });
  });
  function release() {
    if (!waiting) return false;
    waiting();
    waiting = undefined;
    return true;
  }
  return {
    calls,
    held: () => !!waiting,
    release,
    finish() {
      stopped = true;
      release();
      return restore();
    },
  };
}

function verifyPeakCalls(id, calls, selected) {
  assert(typeof id === "string" && /^[1-9][0-9]*$/.test(id));
  assert.deepEqual(
    calls.slice(0, 2),
    [180, 1020].map((bucket) => ({
      cmd: "pattern_page",
      args: { id, page: 0, bucket },
    })),
  );
  // The three initial reads for the selected group are independent.
  const reads = calls.slice(2).sort((a, b) => a.cmd.localeCompare(b.cmd));
  assert.deepEqual(
    reads,
    selected
      ? [
          { cmd: "pattern_activity", args: { id, index: 0 } },
          { cmd: "pattern_neighbors", args: { id, index: 0, bucket: 1020 } },
          {
            cmd: "source_page",
            args: { id, index: 0, sample: "first", page: 0 },
          },
        ]
      : [],
  );
}

// Run in the isolated WebView. Track the actual key targets across the
// response without focusing or scrolling either destination in the driver.
function watchRight(record, shown) {
  const $ = (s) => document.querySelector(s);
  const row = $(".bucket[aria-pressed=true]");
  const link = $(".panel.patterns .scope-link");
  const events = [];
  const capture = (e) => record(events, row, link, e);
  const types = ["keydown", "keyup", "click"];
  for (const type of types) document.addEventListener(type, capture, true);
  return {
    events,
    minute: row?.querySelector("time")?.textContent,
    focused: document.activeElement === row && shown(window, row),
    pending() {
      const status = $(".panel.patterns .notice[role=status]");
      return (
        document.activeElement === link &&
        shown(window, link) &&
        shown(window, status) &&
        status.textContent === "正在读取故障模式…" &&
        !$(".pattern, .source-text")
      );
    },
    ready() {
      return (
        document.activeElement === link &&
        shown(window, link) &&
        !$(".panel.patterns .notice[role=status]") &&
        !!$(".pattern")
      );
    },
    finish() {
      for (const type of types)
        document.removeEventListener(type, capture, true);
      return true;
    },
  };
}

async function exercisePeaks({
  evaluate,
  wait,
  enter,
  send,
  pressEnter,
  checks,
  session,
  recordInput,
}) {
  const read = () => evaluate("(" + readScope + ")()");
  const verify = async (selected) =>
    verifyPeakCalls(session, await evaluate("peakProbe.calls"), selected);
  const right = (type, autoRepeat = false) =>
    send("Input.dispatchKeyEvent", {
      type,
      autoRepeat,
      key: "ArrowRight",
      code: "ArrowRight",
      windowsVirtualKeyCode: 39,
    });
  const entry = "!!document.querySelector('.pattern:focus')";
  assert(
    await evaluate(
      `!!(window.peakProbe = (${holdPeak})(window, ${installInvoke}, ${JSON.stringify(session)}))`,
    ),
  );
  try {
    await enter(".bucket", "00:03");
    await wait(
      "short scope",
      "document.querySelector('.panel.patterns .pager > span')?.textContent === '1–3 / 3'",
    );
    await enter(".peak-error", "ERROR 峰值");
    await wait("real peak page", "peakProbe.held()");
    await verify(false);
    await evaluate(
      `peakProbe.right = (${watchRight})(${recordInput}, ${visible}); true`,
    );
    assert(
      await evaluate(
        `peakProbe.right.minute === '${later}' && peakProbe.right.focused`,
      ),
      "ERROR peak minute focus or visibility",
    );
    checks.push({ name: "keyboard peak minute" });

    right("rawKeyDown");
    try {
      await wait("pending scope control", "peakProbe.right.events.length > 0");
      assert(
        await evaluate("peakProbe.right.pending()"),
        "pending focus or loading feedback",
      );
      assert(await evaluate("peakProbe.release()"));
      await wait(
        "peak patterns",
        "document.querySelectorAll('.pattern').length === 20",
      );
      assert(
        await evaluate("peakProbe.right.ready()"),
        "scope focus after arrival",
      );
      right("rawKeyDown", true);
    } finally {
      right("keyUp");
    }
    await wait(
      "held Right release",
      "peakProbe.right.events.some(e=>e[0]==='keyup')",
    );
    assert.deepEqual(await evaluate("peakProbe.right.events"), [
      ["keydown", "origin", "ArrowRight", false],
      ["keydown", "destination", "ArrowRight", true],
      ["keyup", "destination", "ArrowRight", false],
    ]);
    assert(
      await evaluate("peakProbe.right.ready()"),
      "scope focus after repeat",
    );
    right("rawKeyDown");
    right("keyUp");
    await wait(
      "fresh Right after arrival",
      "peakProbe.right.events.length >= 5",
    );
    assert.deepEqual(await evaluate("peakProbe.right.events.slice(3)"), [
      ["keydown", "destination", "ArrowRight", false],
      ["keyup", "other", "ArrowRight", false],
    ]);
    verifyLocated(await read(), false);
    await verify(false);
    checks.push({ name: "keyboard peak continuation" });

    pressEnter();
    await wait(
      "selected peak source",
      "!!document.querySelector('.source-text mark') && !!document.querySelector('.neighbors [aria-disabled=false]') && !!document.querySelector('.activity')",
    );
    const retained = async (atMinute) => {
      const s = await read();
      assert(s.compact);
      assert.deepEqual(s.minute, [later]);
      assert.equal(s.page, "1–20 / 40");
      assert.deepEqual(s.rows[0], ["orders.Minute", "orderId=11", "1 / 3"]);
      assert.deepEqual(s.selected, [0]);
      assert.equal(s.focused, !atMinute);
      assert.equal(s.minuteFocus, atMinute);
      assert.equal(s.sample, "首个样本");
      assert.equal(s.sampleRange, "样本行 1–2 · 字节 [0, 8193)");
      verifyEvidence(s, 0, 8192, frequencyFixture.subarray(0, 8192), false);
      assert(
        await evaluate(`peakProbe.row === document.querySelector('.pattern[aria-pressed=true]') &&
        peakProbe.source === document.querySelector('.source-text') &&
        peakProbe.source.scrollTop === peakProbe.top`),
      );
      await verify(true);
    };
    // Seed a nonzero reader position before the second peak jump.
    await evaluate(`peakProbe.row = document.querySelector('.pattern:focus');
      peakProbe.source = document.querySelector('.source-text');
      peakProbe.source.scrollTop = 67;
      peakProbe.top = peakProbe.source.scrollTop; true`);
    assert((await evaluate("peakProbe.top")) > 0, "scrollable first sample");
    await retained(false);
    await enter(".peak-pattern", "模式次数峰值");
    await wait("same peak minute", "!!document.querySelector('.bucket:focus')");
    await retained(true);
    right("rawKeyDown");
    right("keyUp");
    await wait("return to peak pattern", entry);
    await retained(false);
  } finally {
    assert(
      await evaluate(
        `peakProbe.right?.finish(); peakProbe.finish() && delete window.peakProbe`,
      ),
      "restore peak probe",
    );
  }
  checks.push({ name: "keyboard peak evidence" });
}

module.exports = { holdPeak, verifyPeakCalls, exercisePeaks };
