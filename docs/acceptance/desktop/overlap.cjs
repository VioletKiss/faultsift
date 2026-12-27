const assert = require("node:assert/strict");
const { installInvoke, controlReplacement } = require("./replacement.cjs");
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
// and hold one timeline reply per explicitly tested jump.
function holdTimeline(win, install) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const report = { id: null, calls: [] };
  let waiting,
    target = 1,
    limit = 7,
    released = false,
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
    if (report.calls.length < limit) report.calls.push({ cmd, args });
    if (
      target === null ||
      cmd !== "timeline_page" ||
      !report.id ||
      args?.id !== report.id ||
      args.page !== target
    )
      return result;
    target = null;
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
    released = true;
    return true;
  }
  return {
    report,
    held: () => !!waiting,
    release,
    arm(page) {
      // Each completed step must still have one spare slot for a duplicate.
      if (
        stopped ||
        !released ||
        report.calls.length !== limit - 1 ||
        !((limit === 7 && page === 1) || (limit === 9 && page === 0))
      )
        return false;
      target = page;
      limit += 2;
      released = false;
      return true;
    },
    finish() {
      stopped = true;
      release();
      return restore();
    },
  };
}

function verifyTimelineCalls({ id, calls }, stage) {
  assert(typeof id === "string" && /^[1-9][0-9]*$/.test(id));
  const pairs = { open: 1, held: 2, done: 3, reading: 4, partial: 5 }[stage];
  assert.equal(calls.length, 2 * pairs);
  for (let i = 0; i < pairs; i++) {
    const pair = calls.slice(i * 2, i * 2 + 2);
    if (pair[0].cmd === "pattern_page") pair.reverse();
    assert.deepEqual(pair, [
      { cmd: "timeline_page", args: { id, page: i % 2 } },
      {
        cmd: "pattern_page",
        args: { id, page: 0, bucket: i === 0 ? null : (i % 2) * 1860 },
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

// Measure content positions, since scroll anchoring can change scrollY
// without moving either the heading or the pattern the user is reading.
function readDelivery(shown) {
  const $ = (s) => document.querySelector(s);
  if (
    innerWidth !== 660 ||
    innerHeight !== 520 ||
    !$(".replacement-progress [role=alert]")
  )
    throw Error("Expected compact cancellation failure");
  const banner = $(".replacement-progress").getBoundingClientRect().bottom;
  const button = document.activeElement;
  const peak = button.getBoundingClientRect();
  const selected = $(".bucket[aria-pressed=true]");
  const bounds = (el) => {
    const r = el.getBoundingClientRect();
    return [r.top, r.bottom];
  };
  const pattern = $(".pattern");
  const heading = $(".patterns h2");
  const row = selected?.getBoundingClientRect();
  return {
    banner,
    peak: peak.bottom,
    exposed: button.contains(
      document.elementFromPoint(peak.left + peak.width / 2, banner + 1),
    ),
    heading: shown(window, heading) ? bounds(heading) : null,
    pattern: shown(window, pattern) ? bounds(pattern) : null,
    row: selected && {
      top: row.top,
      bottom: row.bottom,
      list: bounds(selected.closest(".rows")),
      hit: shown(window, selected),
      tab: selected.tabIndex,
    },
  };
}

function verifyDelivery(before, after, partial) {
  assert(
    before.banner > 0 && before.banner < 520 && before.banner === after.banner,
  );
  assert.equal(before.row, null);
  const row = after.row;
  assert(
    row &&
      row.tab === 0 &&
      row.top < row.bottom &&
      row.top >= row.list[0] - 0.5 &&
      row.bottom <= row.list[1] + 0.5,
    "selected minute alignment",
  );
  if (partial) {
    assert(
      before.exposed && before.peak === before.banner + 2,
      "two visible pixels of WARN",
    );
    assert(
      row.hit && row.top >= after.banner && row.bottom <= 520,
      "WARN minute hidden after delivery",
    );
  } else {
    assert(
      !before.exposed && before.peak <= before.banner,
      "ERROR peak must be covered",
    );
    for (const key of ["heading", "pattern"]) {
      const a = before[key],
        b = after[key];
      for (const box of [a, b])
        assert(
          box && box[0] >= before.banner && box[0] < box[1] && box[1] <= 520,
          key + " not visible",
        );
      assert(
        Math.abs(a[0] - b[0]) <= 0.5 && Math.abs(a[1] - b[1]) <= 0.5,
        key + " moved during delivery",
      );
    }
  }
}

async function withFailedCancellation(
  { evaluate, wait, send, pressEnter },
  run,
) {
  const pending = (cmd) => wait(cmd, `overlap.banner.pending('${cmd}')`);
  await evaluate(
    `overlap.banner = (${controlReplacement})(window, ${installInvoke}); true`,
  );
  try {
    for (const type of ["rawKeyDown", "keyUp"])
      send("Input.dispatchKeyEvent", {
        type,
        key: "o",
        code: "KeyO",
        windowsVirtualKeyCode: 79,
        modifiers: 2,
      });
    await pending("open_progress");
    assert(
      await evaluate(
        "overlap.banner.reply('open_progress',{scanned:'128',total:'4096',name:'next.log'},true)",
      ),
    );
    await wait(
      "replacement focus",
      "!!document.querySelector('.replacement-progress button:focus')",
    );
    pressEnter();
    await pending("cancel_open");
    assert(
      await evaluate(
        "overlap.banner.reply('cancel_open',null,false,{reject:true})",
      ),
    );
    await wait(
      "failed cancellation",
      "!!document.querySelector('.replacement-progress [role=alert]')",
    );
    await run();
  } finally {
    assert(
      await evaluate(`(() => {
      const banner = overlap.banner;
      try {
        if (banner.pending('cancel_open')) banner.reply('cancel_open',null);
        if (banner.pending('open_log')) banner.reply('open_log',null);
      } finally {
        if (!banner.restore()) throw Error("Cannot restore replacement controller");
      }
      return true;
    })()`),
    );
  }
  await wait("replacement closed", "!document.querySelector('.open-progress')");
}

async function exerciseOverlap({
  evaluate,
  wait,
  send,
  pressEnter,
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
  const scope = async (late, stage = late ? "held" : "done") => {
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
    await calls(stage);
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
    checks.push({ name: "WARN release at original point" });

    await evaluate("overlap.mouse.stop()");
    await withFailedCancellation(
      { evaluate, wait, send, pressEnter },
      async () => {
        const read = () => evaluate(`(${readDelivery})(${visible})`);
        for (const partial of [false, true]) {
          const stage = partial ? "partial" : "reading";
          assert(await evaluate(`overlap.arm(${partial ? 0 : 1})`));
          await press(partial ? ".peak-warn" : ".peak-error");
          release();
          await wait(
            "pending " + stage,
            "overlap.held() && !document.querySelector('.bucket') && !!document.querySelector('.pattern')",
          );
          await paint();
          await check("released");
          await calls(stage);
          await evaluate(
            partial
              ? "scrollBy(0,document.activeElement.getBoundingClientRect().bottom-document.querySelector('.replacement-progress').getBoundingClientRect().bottom-2)"
              : "document.querySelector('.patterns h2').scrollIntoView({block:'start'})",
          );
          await paint();
          const before = await read();
          assert(await evaluate("overlap.release()"));
          await wait(
            "delivered " + stage,
            "!!document.querySelector('.bucket[aria-pressed=true]')",
          );
          await paint();
          await check("released");
          await scope(!partial, stage);
          verifyDelivery(before, await read(), partial);
          checks.push({
            name: partial
              ? "partly visible WARN reveal"
              : "pattern position through ERROR delivery",
          });
        }
      },
    );
    await calls("partial");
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
}

module.exports = {
  overlapFixture,
  holdTimeline,
  verifyTimelineCalls,
  verifyPress,
  verifyDelivery,
  exerciseOverlap,
};
