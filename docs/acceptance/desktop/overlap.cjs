const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");
const { visible } = require("./feedback.cjs");
const { readScope } = require("./frequency.cjs");

// Two full timeline pages. Only the last minute repeats.
const lines = Array.from({ length: 32 }, (_, i) => {
  const level = i === 0 ? "WARN " : "ERROR";
  const name = i === 0 ? "Early" : i === 31 ? "Late" : "Middle";
  const minute = String(i).padStart(2, "0");
  return `1970-01-01 00:${minute}:00,000 [main] ${level} orders.${name} - dispatch failed\n`;
});
const overlapFixture = Buffer.from(lines.join("") + lines[31]);
assert(overlapFixture.length < 128 * 1024);

// Installed before opening the eighth fixture. Observe its actual session ID
// and hold only the first successful read of the second timeline page.
function holdTimeline(win, install) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const report = { id: null, calls: [] };
  let waiting,
    claimed = false,
    stopped = false;
  const restore = install(win, (...input) => {
    const [cmd, args] = input;
    const result = original.apply(core, input);
    if (stopped || cmd === "begin_open" || cmd === "open_progress")
      return result;
    if (cmd === "open_log" && !report.id)
      return result.then((summary) => {
        if (!stopped) report.id = summary?.id;
        return summary;
      });
    if (report.calls.length < 7) report.calls.push({ cmd, args });
    if (
      claimed ||
      cmd !== "timeline_page" ||
      !report.id ||
      args?.id !== report.id ||
      args.page !== 1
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
    report,
    held: () => !!waiting,
    release,
    finish() {
      stopped = true;
      release();
      return restore();
    },
  };
}

function verifyTimelineCalls({ id, calls }, stage) {
  assert(typeof id === "string" && /^[1-9][0-9]*$/.test(id));
  const pairs = { open: 1, held: 2, done: 3 }[stage];
  assert.equal(calls.length, 2 * pairs);
  for (let i = 0; i < pairs; i++) {
    const pair = calls.slice(i * 2, i * 2 + 2);
    if (pair[0].cmd === "pattern_page") pair.reverse();
    assert.deepEqual(pair, [
      { cmd: "timeline_page", args: { id, page: [0, 1, 0][i] } },
      {
        cmd: "pattern_page",
        args: { id, page: 0, bucket: [null, 1860, 0][i] },
      },
    ]);
  }
}

// Observe both clicks separately. Keep the same element and point for the
// entire press, including the intervening delivery for the WARN button.
function watchPeak(selector, shown) {
  const button = document.querySelector(selector);
  const box = () => {
    const { left, top, right, bottom } = button.getBoundingClientRect();
    return [left, top, right, bottom];
  };
  const before = box();
  const x = Math.floor((before[0] + before[2]) / 2);
  const y = Math.floor((before[1] + before[3]) / 2);
  const events = [];
  const types = ["pointerdown", "pointerup", "click"];
  const record = (event) => {
    if (events.length < 4)
      events.push([
        event.type,
        event.isTrusted,
        button.contains(event.target),
        event.clientX,
        event.clientY,
      ]);
  };
  const hit = () =>
    shown(window, button) && button.contains(document.elementFromPoint(x, y));
  if (!hit()) throw Error("Peak is not a visible mouse target");
  for (const type of types) window.addEventListener(type, record, true);
  return {
    point: { x, y },
    events,
    inspect() {
      return {
        point: [x, y],
        before,
        box: box(),
        hit: hit(),
        same: button === document.querySelector(selector),
        focused: button === document.activeElement,
        events,
      };
    },
    stop() {
      for (const type of types) window.removeEventListener(type, record, true);
    },
  };
}

function verifyPress(state, stage) {
  const { point, before, box, events } = state;
  const [x, y] = point;
  const [left, top, right, bottom] = before;
  assert(x >= left && x < right && y >= top && y < bottom);
  assert(state.same && state.focused, "original peak focus");
  const released = stage === "released";
  if (!released) {
    assert(state.hit, "original WARN peak no longer under pointer");
    assert.equal(box.length, 4);
    for (let i = 0; i < 4; i++)
      assert(
        Math.abs(box[i] - before[i]) <= 0.5,
        "WARN peak moved during press",
      );
  }
  const types = released
    ? ["pointerdown", "pointerup", "click"]
    : ["pointerdown"];
  assert.deepEqual(
    events,
    types.map((type) => [type, true, true, x, y]),
  );
}

async function exerciseOverlap({
  evaluate,
  wait,
  send,
  checks,
  pickOverlap,
  session,
}) {
  const paint = async () => {
    await evaluate(
      "overlap.painted=false; requestAnimationFrame(()=>requestAnimationFrame(()=>{overlap.painted=true}))",
    );
    await wait("peak layout", "overlap.painted");
  };
  const calls = async (stage) => {
    const report = await evaluate("overlap.report");
    assert.notEqual(report.id, session);
    verifyTimelineCalls(report, stage);
  };
  const scope = async (late) => {
    const s = await evaluate(`(${readScope})()`);
    assert(s.compact);
    assert.deepEqual(s.minute, [
      late ? "1970-01-01 00:31" : "1970-01-01 00:00",
    ]);
    assert.deepEqual(s.rows, [
      [
        late ? "orders.Late" : "orders.Early",
        "dispatch failed",
        late ? "2 / 2" : "1 / 1",
      ],
    ]);
    assert.deepEqual(s.selected, []);
    await calls(late ? "held" : "done");
  };
  const check = async (stage) =>
    verifyPress(await evaluate("overlap.mouse.inspect()"), stage);
  let pressed;
  const release = () => {
    send("Input.dispatchMouseEvent", {
      ...pressed,
      type: "mouseReleased",
      button: "left",
      clickCount: 1,
    });
    pressed = undefined;
  };
  const press = async (selector) => {
    await evaluate(
      `overlap.mouse?.stop(); document.querySelector('${selector}').scrollIntoView({block:"center"})`,
    );
    await paint();
    const point = await evaluate(
      `(overlap.mouse = (${watchPeak})('${selector}', ${visible})).point`,
    );
    send("Input.dispatchMouseEvent", { ...point, type: "mouseMoved" });
    send("Input.dispatchMouseEvent", {
      ...point,
      type: "mousePressed",
      button: "left",
      clickCount: 1,
    });
    pressed = point;
    await wait(
      "peak press",
      "overlap.mouse.events.length > 0 && !!document.querySelector('" +
        selector +
        ":focus')",
    );
  };
  await evaluate(
    `window.overlap = (${holdTimeline})(window, ${installInvoke}); true`,
  );
  try {
    await pickOverlap();
    await wait(
      "two-page timeline",
      `overlap.report.id &&
      document.querySelectorAll('.bucket').length===16 &&
      document.querySelectorAll('.pattern').length===3`,
    );
    await calls("open");
    await press(".peak-error");
    release();
    await wait(
      "held ERROR timeline",
      `overlap.held() && !document.querySelector('.bucket') &&
      document.querySelector('.pattern strong')?.textContent==='orders.Late'`,
    );
    await check("released");
    await calls("held");

    await press(".peak-warn");
    await check("pressed");
    assert(await evaluate("overlap.release()"));
    await wait(
      "ERROR timeline delivery",
      "!!document.querySelector('.bucket[aria-pressed=true]')",
    );
    await paint();
    await check("delivered");
    await scope(true);
    checks.push({ name: "WARN press through ERROR delivery" });

    release();
    await wait(
      "WARN timeline delivery",
      `overlap.mouse.events.length >= 3 &&
      document.querySelector('.bucket[aria-pressed=true] time')?.textContent==='1970-01-01 00:00' &&
      document.querySelector('.pattern strong')?.textContent==='orders.Early'`,
    );
    await paint();
    await check("released");
    await scope(false);
  } finally {
    try {
      if (pressed) release();
    } finally {
      assert(
        await evaluate(
          "overlap.mouse?.stop(); overlap.finish() && delete window.overlap",
        ),
        "restore overlap probe",
      );
    }
  }
  checks.push({ name: "WARN release at original point" });
}

module.exports = {
  overlapFixture,
  holdTimeline,
  verifyTimelineCalls,
  verifyPress,
  exerciseOverlap,
};
