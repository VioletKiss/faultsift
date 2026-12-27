const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");
const {
  frequencyFixture,
  readScope,
  later,
  verifyEvidence,
} = require("./frequency.cjs");

// Only alter the first successful response of each expected request pair.
// Leave the real retry and all host errors untouched.
function faultSource(win, install, id) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const report = { calls: [], faults: [] };
  let stopped = false;
  const restore = install(win, (...input) => {
    const [cmd, args] = input;
    const slot = report.calls.length;
    if (slot < 7) report.calls.push({ cmd, args });
    const result = original.apply(core, input);
    if (stopped || slot % 2 || args?.id !== id || args.index !== 0)
      return result;
    if (
      slot === 0 &&
      cmd === "source_at_byte" &&
      args.sample === "first" &&
      args.offset === "8192"
    )
      return result.then((value) => {
        const page = value?.evidence;
        if (
          stopped ||
          value?.page !== 1 ||
          page?.start !== "8192" ||
          page.selectedStart !== 0 ||
          page.selectedEnd !== 1 ||
          !Array.isArray(page.bytes) ||
          page.bytes[0] !== 10
        )
          return value;
        report.faults.push("highlight");
        return { ...value, evidence: { ...page, selectedEnd: 0 } };
      });
    if (cmd !== "source_page" || args.page !== 0) return result;
    return result.then((page) => {
      if (stopped) return page;
      if (
        slot === 2 &&
        args.sample === "last" &&
        page?.start === "11224" &&
        page.sampleMinute?.start === 180 &&
        page.sampleMinuteCount === "2"
      ) {
        report.faults.push("minute");
        return { ...page, sampleMinuteCount: "0" };
      }
      if (
        slot === 4 &&
        args.sample === "first" &&
        page?.start === "0" &&
        page.sampleEnd === "8193" &&
        page.sampleEndPage === 1
      ) {
        report.faults.push("segments");
        return { ...page, sampleEndPage: 0 };
      }
      return page;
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

function verifySourceCalls(id, { calls, faults }, count) {
  assert(typeof id === "string" && /^[1-9][0-9]*$/.test(id));
  assert(Number.isInteger(count) && count > 0 && count <= 6);
  const byte = {
    cmd: "source_at_byte",
    args: { id, index: 0, sample: "first", offset: "8192" },
  };
  const page = (sample) => ({
    cmd: "source_page",
    args: { id, index: 0, sample, page: 0 },
  });
  const expected = [
    byte,
    byte,
    page("last"),
    page("last"),
    page("first"),
    page("first"),
  ];
  assert.deepEqual(calls, expected.slice(0, count));
  assert.deepEqual(
    faults,
    ["highlight", "minute", "segments"].slice(0, Math.ceil(count / 2)),
  );
}

async function exerciseSource({
  evaluate,
  wait,
  enter,
  submitByte,
  checks,
  session,
}) {
  const verify = async (count) =>
    verifySourceCalls(session, await evaluate("sourceProbe.report"), count);
  const read = async (last) => {
    const s = await evaluate("(" + readScope + ")()");
    assert(s.compact);
    assert.deepEqual(s.minute, [later]);
    assert.equal(s.page, "1–20 / 40");
    assert.deepEqual(s.rows[0], ["orders.Minute", "orderId=11", "1 / 3"]);
    assert.deepEqual(s.selected, [0]);
    assert.equal(s.sample, last ? "末个样本" : "首个样本");
    return s;
  };
  const retry = async (name, count) => {
    const last = count === 3;
    const absolute = count === 1;
    const button = ".evidence .read-failure button";
    await wait(name + " retry", `!!document.querySelector('${button}')`);
    await verify(count);
    await read(last);
    assert(
      await evaluate(`!document.querySelector('.source-text, .source-ranges, .sample-minute, .byte-jump, .source-nav input') &&
      document.querySelector('.source-nav')?.ariaBusy === 'false' &&
      document.querySelector('.evidence [role=alert] p')?.textContent === '${absolute ? "未能确认目标字节所在的原文段，请重试。" : "未能确认原文段内容，请重试。"}' &&
      document.activeElement === document.querySelector('${absolute ? button : ".segmented button[aria-pressed=true]"}')`),
      name + " error or focus",
    );
    await enter(button, "重试");
    await wait(
      name + " recovery",
      "!!document.querySelector('.source-text:focus mark')",
    );
    await verify(count + 1);
    const s = await read(last);
    assert(s.byteFocus);
    assert.equal(
      s.sampleRange,
      last
        ? "样本行 50–50 · 字节 [11224, 11288)"
        : "样本行 1–2 · 字节 [0, 8193)",
    );
    assert.equal(
      await evaluate(
        "document.querySelector('.source-toolbar b')?.textContent ?? null",
      ),
      last ? null : absolute ? "样本第 2 / 2 段" : "样本第 1 / 2 段",
    );
    assert.equal(s.address, absolute ? "字节 8192 · 样本内" : null);
    assert.equal(s.byte, absolute ? "0a" : null);
    const start = last ? 11224 : absolute ? 8192 : 0;
    const end = last || absolute ? frequencyFixture.length : 8192;
    verifyEvidence(
      s,
      start,
      end,
      frequencyFixture.subarray(start, last ? 11288 : absolute ? 8193 : 8192),
      true,
    );
    assert(
      await evaluate("!document.querySelector('.evidence .read-failure')"),
    );
  };

  const selector = ".segmented button";
  await evaluate(
    `window.sourceProbe = (${faultSource})(window, ${installInvoke}, ${JSON.stringify(session)}); true`,
  );
  try {
    await submitByte(8192);
    await retry("source highlight", 1);
    checks.push({ name: "source highlight recovery" });

    await enter(selector, "末个样本");
    await retry("sample minute", 3);
    assert(
      await evaluate(`document.querySelector('.sample-minute time')?.textContent === '1970-01-01 00:03' &&
      document.querySelector('.sample-minute b')?.textContent === '此模式 2 次' &&
      !!document.querySelector('.sample-minute .outside')`),
    );
    checks.push({ name: "sample minute recovery" });

    await submitByte(11225);
    await wait(
      "local sample marker",
      "!!document.querySelector('.source-text:focus mark [data-byte-target]')",
    );
    const before = await read(true);
    assert(before.byteFocus);
    assert.equal(before.address, "字节 11225 · 样本内");
    assert.equal(before.byte, "39");
    await evaluate(`sourceProbe.pane = document.querySelector('.source-text');
      sourceProbe.last = document.querySelector('.segmented button[aria-pressed=true]');
      sourceProbe.click = e => {sourceProbe.activated = e.isTrusted;};
      sourceProbe.last.addEventListener('click',sourceProbe.click, {once:true}); true`);
    await enter(selector, "末个样本");
    await wait("trusted sample activation", "sourceProbe.activated");
    assert(
      await evaluate(`sourceProbe.pane === document.querySelector('.source-text') &&
      sourceProbe.last === document.activeElement &&
      document.querySelector('.byte-address')?.textContent === '字节 11225 · 样本内'`),
      "sample reselection lost the marker or focus",
    );
    const after = await read(true);
    assert(!after.byteFocus);
    assert.equal(after.byte, before.byte);
    verifyEvidence(
      after,
      11224,
      frequencyFixture.length,
      frequencyFixture.subarray(11224, 11288),
      true,
    );
    await verify(4);
    checks.push({ name: "sample reselection" });

    await enter(selector, "首个样本");
    await retry("sample segment count", 5);
  } finally {
    assert(
      await evaluate(`sourceProbe.last?.removeEventListener('click',sourceProbe.click);
      sourceProbe.finish() && delete window.sourceProbe`),
      "restore source probe",
    );
  }
  checks.push({ name: "sample segment recovery" });
}

module.exports = { faultSource, verifySourceCalls, exerciseSource };
