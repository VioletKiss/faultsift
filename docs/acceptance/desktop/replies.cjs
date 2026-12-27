const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");
const {
  readScope,
  globalTie,
  later,
  verifyGlobal,
  verifyLocated,
} = require("./frequency.cjs");

// Injected in the test WebView. Only edit recognizable, fulfilled host replies.
function faultReplies(win, install) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const report = { id: null, calls: [], faults: [] };
  let stopped = false;
  const restore = install(win, (...input) => {
    const [cmd, args] = input;
    const result = original.apply(core, input);
    if (stopped || cmd === "begin_open" || cmd === "open_progress")
      return result;
    if (cmd === "open_log")
      return result.then((summary) => {
        if (!stopped) report.id = summary?.id;
        return summary;
      });

    // Ten reads expected. Keep one extra to detect excess calls.
    if (report.calls.length < 11) report.calls.push({ cmd, args });
    if (!report.id || args?.id !== report.id) return result;
    return result.then((data) => {
      if (stopped || report.faults.includes(cmd)) return data;
      if (
        cmd === "timeline_page" &&
        args.page === 0 &&
        data?.total === 2 &&
        Array.isArray(data.rows) &&
        data.rows.length === 2 &&
        data.rows[0]?.start === 180 &&
        data.rows[1]?.start === 1020
      ) {
        report.faults.push(cmd);
        return null;
      }
      if (
        cmd === "pattern_page" &&
        args.bucket === null &&
        args.page === 1 &&
        data?.total === 43 &&
        Array.isArray(data.rows) &&
        data.rows.length === 20
      ) {
        const leader = data.rows[19];
        if (
          leader?.index === 39 &&
          leader.count === "5" &&
          leader.global === "5"
        ) {
          report.faults.push(cmd);
          const rows = data.rows.slice();
          rows[19] = { ...leader, count: "4", global: "4" };
          return { ...data, rows };
        }
      }
      if (
        cmd === "locate_minute" &&
        args.start === 1020 &&
        data?.exact?.start === 1020 &&
        data.exact.page === 0 &&
        data.previous === null &&
        data.next === null
      ) {
        report.faults.push(cmd);
        return { ...data, exact: { ...data.exact, start: 180 } };
      }
      return data;
    });
  });
  return {
    report,
    finish() {
      stopped = true;
      return restore();
    },
  };
}

function verifyCalls({ id, calls, faults }, phase) {
  assert(typeof id === "string" && /^[1-9][0-9]*$/.test(id));
  const read = (cmd, args) => ({ cmd, args: { id, ...args } });
  const timeline = read("timeline_page", { page: 0 });
  const first = read("pattern_page", { page: 0, bucket: null });
  const leader = read("pattern_page", { page: 1, bucket: null });
  const activity = read("pattern_activity", { index: 39 });
  const source = read("source_page", { index: 39, page: 0, sample: "first" });
  const lookup = read("locate_minute", { start: 1020 });
  // Initial pages and the selected group's two reads can each start in either order.
  const expected = [
    ...(calls[0]?.cmd === first.cmd ? [first, timeline] : [timeline, first]),
    leader,
    leader,
    ...(calls[4]?.cmd === source.cmd ? [source, activity] : [activity, source]),
    timeline,
    lookup,
    lookup,
    read("pattern_page", { page: 0, bucket: 1020 }),
  ];
  const count = {
    "pattern error": 3,
    pattern: 6,
    timeline: 7,
    "minute error": 8,
    minute: 10,
  }[phase];
  assert(count);
  assert.deepEqual(calls, expected.slice(0, count));
  assert.deepEqual(
    faults,
    ["timeline_page", "pattern_page", "locate_minute"].slice(
      0,
      count < 8 ? 2 : 3,
    ),
  );
}

async function exerciseReplies({
  evaluate,
  wait,
  enter,
  send,
  pressEnter,
  pickFrequency,
  checks,
}) {
  const read = () => evaluate("(" + readScope + ")()");
  const verify = async (phase) =>
    verifyCalls(await evaluate("window.replyProbe.report"), phase);
  let session;
  await evaluate(
    `window.replyProbe = (${faultReplies})(window, ${installInvoke}); true`,
  );
  try {
    await pickFrequency();
    await wait(
      "fresh whole-file list",
      `window.replyProbe.report.faults.includes('timeline_page') &&
      document.querySelector('.patterns .pager > span')?.textContent === '1–20 / 43'`,
    );
    await enter(".frequent-pattern", globalTie);
    await wait(
      "pattern reply retry focus",
      "!!document.querySelector('.patterns .read-failure button:focus')",
    );
    assert(
      await evaluate(`document.querySelector('.patterns [role=alert] p')?.textContent === '未能确认故障模式页内容，请重试。' &&
      !document.querySelector('.pattern, .source-text')`),
    );
    await verify("pattern error");
    pressEnter();
    await wait(
      "retried global evidence",
      "!!document.querySelector('.source-text mark')",
    );
    const winner = await read();
    verifyGlobal(winner, "first");
    await verify("pattern");
    checks.push({ name: "reply recovery pattern" });

    const retained = async () => {
      assert(
        await evaluate(`window.replyProbe.row === document.querySelector('.pattern[aria-pressed=true]') &&
        window.replyProbe.source === document.querySelector('.source-text')`),
      );
      assert.deepEqual(await read(), { ...winner, focused: false });
    };
    await evaluate(`window.replyProbe.row = document.querySelector('.pattern[aria-pressed=true]');
      window.replyProbe.source = document.querySelector('.source-text'); true`);
    assert(
      await evaluate(`document.querySelector('.timeline [role=alert] p')?.textContent === '未能确认时间线页内容，请重试。' &&
      !document.querySelector('.bucket')`),
      "missing timeline reply must offer retry",
    );
    await enter(".timeline .read-failure button", "重试");
    await wait(
      "timeline retry entry",
      "!!document.querySelector('.bucket:focus')",
    );
    assert.deepEqual(
      await evaluate(`[...document.querySelectorAll('.bucket')].map(b =>
      [b.querySelector('time')?.textContent, b === document.activeElement])`),
      [
        ["1970-01-01 00:03", true],
        [later, false],
      ],
    );
    await retained();
    await verify("timeline");
    checks.push({ name: "reply recovery timeline" });

    const field = "document.querySelector('.minute-locator input')";
    await evaluate(`${field}.focus(); ${field}.select()`);
    send("Input.insertText", { text: later });
    await wait("minute draft", `${field}.value === '${later}'`);
    pressEnter();
    await wait(
      "minute reply retry",
      "!!document.querySelector('.minute-locator [role=alert] button')",
    );
    assert(
      await evaluate(`${field} === document.activeElement && ${field}.value === '${later}' &&
      document.querySelector('.minute-locator [role=alert]').firstChild.textContent === '未能确认分钟定位结果，请重试。' &&
      !document.querySelector('.minute-options')`),
    );
    await retained();
    await verify("minute error");
    await enter(".minute-locator [role=alert] button", "重试定位分钟");
    await wait(
      "retried minute page",
      "document.querySelector('.patterns .pager > span')?.textContent==='1–20 / 40'",
    );
    verifyLocated(await read(), true);
    await verify("minute");
    session = await evaluate("window.replyProbe.report.id");
  } finally {
    assert(
      await evaluate("window.replyProbe.finish() && delete window.replyProbe"),
      "restore reply hook",
    );
  }
  checks.push({ name: "reply recovery minute" });
  return session;
}

module.exports = { faultReplies, verifyCalls, exerciseReplies };
