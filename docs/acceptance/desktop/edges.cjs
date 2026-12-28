const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");
const { inspectText } = require("./selection.cjs");
const {
  directionFixture,
  readJump,
  verifyControlJump,
  verifyDirectionJump,
} = require("./preview.cjs");

// Runs inside the isolated WebView. Change only the first response of
// each expected pair. The fifth slot exposes an unexpected extra read.
function faultEdges(win, install, id) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const report = { calls: [], faults: [] };
  let stopped = false;
  const restore = install(win, (...input) => {
    const [cmd, args] = input;
    const slot = report.calls.length;
    if (slot < 5) report.calls.push({ cmd, args });
    const result = original.apply(core, input);
    if (
      stopped ||
      args?.id !== id ||
      args.index !== 0 ||
      args.sample !== "first"
    )
      return result;
    if (slot === 0 && cmd === "source_at_byte" && args.offset === "8176")
      return result.then((reply) => {
        const page = reply?.evidence;
        const span = page?.loggerSpan;
        const bytes = page?.bytes;
        if (
          stopped ||
          reply?.page !== 0 ||
          page?.start !== "0" ||
          span?.start !== 8171 ||
          span.end !== 8180 ||
          !Array.isArray(bytes) ||
          bytes.length !== 8191 ||
          bytes[8176] !== 0xe2 ||
          bytes[8177] !== 0x80 ||
          bytes[8178] !== 0xae ||
          bytes[8179] !== 0x58
        )
          return reply;
        report.faults.push("logger");
        return {
          ...reply,
          evidence: {
            ...page,
            loggerSpan: { ...span, end: 8177 },
          },
        };
      });
    if (slot === 2 && cmd === "source_page" && args.page === 1)
      return result.then((page) => {
        if (
          stopped ||
          page?.start !== "8191" ||
          page.continuesPreviousLine !== true ||
          page.startsWithSplitCrlf !== false ||
          !Array.isArray(page.bytes) ||
          page.bytes.length !== 124 ||
          page.bytes[0] !== 0xd8 ||
          page.bytes[1] !== 0x9c
        )
          return page;
        report.faults.push("crlf");
        return { ...page, startsWithSplitCrlf: true };
      });
    return result;
  });
  return {
    report,
    finish() {
      stopped = true;
      return restore();
    },
  };
}

function verifyEdgeCalls(id, { calls, faults }, count) {
  assert(typeof id === "string" && /^[1-9][0-9]*$/.test(id));
  assert(Number.isInteger(count) && count > 0 && count <= 4);
  const common = { id, index: 0, sample: "first" };
  const byte = { cmd: "source_at_byte", args: { ...common, offset: "8176" } };
  const page = { cmd: "source_page", args: { ...common, page: 1 } };
  assert.deepEqual(calls, [byte, byte, page, page].slice(0, count));
  assert.deepEqual(faults, count <= 2 ? ["logger"] : ["logger", "crlf"]);
}

async function exerciseEdges({
  evaluate,
  wait,
  enter,
  send,
  submitByte,
  checks,
  session,
}) {
  const verify = async (count) =>
    verifyEdgeCalls(session, await evaluate("edgeProbe.report"), count);
  const jump = () => evaluate("(" + readJump + ")()");
  async function retry(name, count) {
    const button = ".evidence .read-failure button";
    const focus = count === 1 ? button : ".source-nav > button:last-child";
    const error =
      count === 1
        ? "未能确认目标字节所在的原文段，请重试。"
        : "未能确认原文段内容，请重试。";
    const unexpectedPage =
      count === 1 ? "本段字节 [0, 8191)" : "本段字节 [8191, 8315)";
    await wait(
      name + " rejected",
      `!!document.querySelector('${button}') ||
       document.querySelector('.page-range')?.textContent === '${unexpectedPage}'`,
    );
    await verify(count);
    assert(
      await evaluate(`
      !document.querySelector('.source-text, .source-ranges, .sample-minute, .byte-jump, .source-nav input') &&
      document.querySelector('.source-nav')?.ariaBusy === 'false' &&
      document.querySelector('.evidence [role=alert] p')?.textContent === '${error}' &&
      document.activeElement === document.querySelector('${focus}') &&
      document.querySelector('.bucket[aria-pressed=true] time')?.textContent === '1970-01-01 00:17' &&
      document.querySelector('.pattern[aria-pressed=true] b')?.textContent === '1 / 2' &&
      document.querySelector('.segmented[aria-label=全文件样本] [aria-pressed=true]')?.textContent === '首个样本'`),
      name + " error, scope or focus",
    );
    await enter(button, "重试");
    await wait(
      name + " recovered",
      "!!document.querySelector('.source-text:focus mark')",
    );
    assert(
      await evaluate("!document.querySelector('.evidence .read-failure')"),
    );
    await verify(count + 1);
  }
  assert(typeof session === "string" && /^[1-9][0-9]*$/.test(session));
  await evaluate(
    `window.edgeProbe = (${faultEdges})(window, ${installInvoke}, ${JSON.stringify(session)}); true`,
  );
  try {
    await submitByte(8176);
    await retry("split Logger", 1);
    verifyDirectionJump(await jump(), "logger");

    await enter(".source-toolbar button", "十六进制");
    await wait(
      "restored Logger text",
      "!!document.querySelector('.source-toolbar button[aria-pressed=false]')",
    );
    const original = directionFixture.toString("utf8", 0, 8191);
    assert(
      (await evaluate("document.querySelector('.source-text').textContent")) ===
        original,
      "changed decoded text",
    );
    const from = directionFixture.toString("utf8", 0, 8179).length;
    const selected = await evaluate(`(${inspectText})(${from}, 1, false)`);
    assert(selected.focused && selected.anchored && selected.text === "X");
    for (const type of ["rawKeyDown", "keyUp"])
      send("Input.dispatchKeyEvent", {
        type,
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        modifiers: 2,
      });
    await wait(
      "restored X",
      "!!document.querySelector('.source-text:focus [data-byte-target]')",
    );
    const state = await jump();
    verifyControlJump(state, "logger", 8179, "8179");
    assert.equal(state.feedback.range, "原文选区 [8179, 8180) · 1 字节");
    assert.equal(state.feedback.membership, "选区全在样本内");
    assert(state.feedback.visible);
    await verify(2);
    checks.push({ name: "Logger boundary recovery", address: 8179 });

    await enter(".source-nav > button", "下一段");
    await retry("false CRLF", 3);
    assert(
      await evaluate(`
      document.querySelector('.line-continuation')?.textContent === '首行接续上一段' &&
      document.querySelector('.source-text').getAttribute('aria-description') === '首行接续上一段' &&
      document.querySelector('.source-nav > button:first-child').ariaDisabled === 'false' &&
      document.querySelector('.source-nav > button:last-child').ariaDisabled === 'true' &&
      !document.querySelector('[data-byte-target], .byte-address, .selection-range')`),
      "incorrect recovered page boundary",
    );
    await enter(".message-detail button", "定位方向控制符 U+061C");
    await wait(
      "local message byte",
      "!!document.querySelector('.source-text:focus [data-byte-target]')",
    );
    verifyDirectionJump(await jump(), "message");
    await verify(4);
  } finally {
    assert(
      await evaluate("edgeProbe.finish() && delete window.edgeProbe"),
      "restore edge probe",
    );
  }
  checks.push({ name: "CRLF boundary recovery", address: 8191 });
}

module.exports = { faultEdges, verifyEdgeCalls, exerciseEdges };
