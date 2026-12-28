const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");
const {
  readScope,
  later,
  frequencyFixture,
  verifyEvidence,
} = require("./frequency.cjs");

// Installed inside the isolated WebView. The two pages, three independent
// selection reads and two jumps leave one slot to detect an extra request.
function holdDeparture(win, install, id) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const calls = [];
  let waiting,
    stopped = false;
  const restore = install(win, (...input) => {
    const [cmd, args] = input;
    const slot = calls.length;
    if (slot < 8) calls.push({ cmd, args });
    const result = original.apply(core, input);
    if (stopped || args?.id !== id) return result;
    if (
      (slot === 0 &&
        cmd === "pattern_page" &&
        args.bucket === 1020 &&
        args.page === 1) ||
      (slot === 5 && cmd === "locate_minute" && args.start === 1020) ||
      (slot === 6 &&
        cmd === "source_at_byte" &&
        args.index === 0 &&
        args.sample === "first" &&
        args.offset === "8192")
    )
      return result.then((reply) => {
        if (stopped || waiting || !reply) return reply;
        if (
          cmd === "locate_minute" &&
          (reply.exact?.start !== 1020 ||
            reply.exact.page !== 0 ||
            reply.previous !== null ||
            reply.next !== null)
        )
          return reply;
        return new Promise((resolve) => {
          waiting = () => resolve(reply);
        });
      });
    return result;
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

function verifyDepartureCalls(id, calls, count) {
  assert(typeof id === "string" && /^[1-9][0-9]*$/.test(id));
  assert([1, 2, 5, 6, 7].includes(count));
  const page = (page) => ({
    cmd: "pattern_page",
    args: { id, bucket: 1020, page },
  });
  const group = { id, index: 0 };
  const sample = { ...group, sample: "first" };
  const expected = [
    page(1),
    page(0),
    { cmd: "pattern_activity", args: group },
    { cmd: "pattern_neighbors", args: { ...group, bucket: 1020 } },
    { cmd: "source_page", args: { ...sample, page: 0 } },
    { cmd: "locate_minute", args: { id, start: 1020 } },
    { cmd: "source_at_byte", args: { ...sample, offset: "8192" } },
  ];
  const ordered = [...calls];
  if (count >= 5)
    ordered.splice(
      2,
      3,
      ...calls.slice(2, 5).sort((a, b) => a.cmd.localeCompare(b.cmd)),
    );
  assert.deepEqual(ordered, expected.slice(0, count));
}

async function exerciseDeparture({
  evaluate,
  wait,
  enter,
  pressEnter,
  submitByte,
  checks,
  session,
}) {
  assert(typeof session === "string" && /^[1-9][0-9]*$/.test(session));
  const calls = async (count) =>
    verifyDepartureCalls(session, await evaluate("departure.calls"), count);
  const scope = async () => {
    const s = await evaluate(`(${readScope})()`);
    assert(s.compact);
    assert.deepEqual(s.minute, [later]);
    assert.equal(s.rows.length, 20);
    return s;
  };
  const held = async (count) => {
    await wait("held navigation " + count, "departure.held()");
    await calls(count);
  };
  const paint = async () => {
    await evaluate(
      "departure.painted=false; requestAnimationFrame(()=>requestAnimationFrame(()=>{departure.painted=true}))",
    );
    await wait("navigation layout", "departure.painted");
  };
  const release = async (selector) => {
    await paint();
    const top = await evaluate("scrollY");
    assert(await evaluate("departure.release()"));
    await wait("navigation delivered", selector);
    await paint();
    return top;
  };
  async function evidence(address, focused) {
    const s = await scope();
    assert.equal(s.page, "1–20 / 40");
    assert.deepEqual(s.rows[0], ["orders.Minute", "orderId=11", "1 / 3"]);
    assert.deepEqual(s.selected, [0]);
    assert.equal(s.sample, "首个样本");
    assert.equal(s.sampleRange, "样本行 1–2 · 字节 [0, 8193)");
    assert.equal(s.address, `字节 ${address} · 样本内`);
    assert.equal(s.byte, address === 8192 ? "0a" : "23");
    assert.equal(s.byteFocus, focused);
    const second = address === 8192;
    verifyEvidence(
      s,
      second ? 8192 : 0,
      second ? frequencyFixture.length : 8192,
      second ? Buffer.from("\n") : frequencyFixture.subarray(0, 8192),
      true,
    );
  }

  await evaluate(
    `window.departure=(${holdDeparture})(window,${installInvoke},${JSON.stringify(session)}); true`,
  );
  try {
    await enter(".patterns .pager button", "›");
    await held(1);
    assert(
      await evaluate(`!!document.querySelector(".patterns h2:focus") &&
      !!document.querySelector(".patterns [role=status].notice") &&
      document.querySelector(".patterns h2").getBoundingClientRect().top < innerHeight &&
      document.querySelector(".patterns h2").getBoundingClientRect().bottom > 0`),
      "pattern heading while waiting",
    );
    await evaluate("window.scrollTo(0,0)");
    await paint();
    const edge = await evaluate(
      'document.querySelector(".patterns h2:focus")?.getBoundingClientRect().top',
    );
    assert(edge >= 520, "pattern heading still visible " + edge);
    const patternY = await release(
      '!!document.querySelector(".patterns .pager")',
    );
    const second = await scope();
    assert.equal(second.page, "21–40 / 40");
    assert.deepEqual(second.rows[0], ["orders.Other22", "orderId=30", "1 / 1"]);
    assert.deepEqual(second.selected, []);
    assert.equal(second.text, undefined);
    assert(
      await evaluate(`!!document.querySelector(".patterns h2:focus") &&
      !document.querySelector(".patterns").style.minHeight && scrollY===${patternY}`),
      "late pattern turn took focus or scrolled",
    );
    await calls(1);
    checks.push({ name: "scroll during pattern page" });

    await enter(".patterns .pager button", "‹");
    await wait(
      "first page again",
      'document.querySelector(".patterns .pager > span")?.textContent==="1–20 / 40"',
    );
    await calls(2);
    await enter(".pattern", "orders.Minute");
    await wait(
      "returned evidence",
      '!!document.querySelector(".source-text mark") && !!document.querySelector(".neighbors [aria-disabled=false]") && !!document.querySelector(".activity")',
    );
    await submitByte(5403);
    await wait(
      "local marker",
      '!!document.querySelector(".source-text:focus [data-byte-target]")',
    );
    await evidence(5403, true);
    await calls(5);
    assert(
      await evaluate(`departure.pane=document.querySelector(".source-text");
      departure.marker=document.querySelector("[data-byte-target]");
      departure.field=document.querySelector(".minute-locator input");
      departure.field.focus(); departure.field.value==="${later}" && document.activeElement===departure.field`),
    );
    pressEnter();
    await held(6);
    assert(
      await evaluate(`!!document.querySelector(".minute-locator [role=status]") &&
      document.activeElement===departure.field && departure.field.getBoundingClientRect().bottom>0 &&
      departure.field.getBoundingClientRect().top<innerHeight`),
    );
    await evaluate('departure.marker.scrollIntoView({block:"center"})');
    await paint();
    const markerY = await evaluate(
      "departure.marker.getBoundingClientRect().top",
    );
    assert(
      await evaluate(`departure.field.getBoundingClientRect().bottom<=0 &&
      departure.field===document.activeElement && departure.marker.getBoundingClientRect().top>=0 &&
      departure.marker.getBoundingClientRect().bottom<=innerHeight`),
    );
    await release('!document.querySelector(".minute-locator [role=status]")');
    await evidence(5403, false);
    assert(
      await evaluate(`!document.querySelector(".minute-locator [role=alert],.minute-options") &&
      departure.field===document.querySelector(".minute-locator input") && departure.field.value==="${later}" &&
      departure.field===document.activeElement && departure.pane===document.querySelector(".source-text") &&
      departure.marker===document.querySelector("[data-byte-target]") &&
      Math.abs(departure.marker.getBoundingClientRect().top-${markerY})<=1`),
      "late minute lookup left the marker",
    );
    await calls(6);
    checks.push({ name: "scroll during minute lookup", address: 5403 });

    await submitByte(8192);
    await held(7);
    assert(
      await evaluate(`!!document.querySelector(".reader-title h2:focus") &&
      !!document.querySelector(".source-loading") && document.querySelector(".evidence").getBoundingClientRect().top<innerHeight`),
    );
    await evaluate("window.scrollTo(0,0)");
    await paint();
    assert(
      await evaluate(
        'document.querySelector(".evidence").getBoundingClientRect().top>=innerHeight',
      ),
    );
    const sourceY = await release(
      '!!document.querySelector(".source-text [data-byte-target]")',
    );
    assert(
      await evaluate(`!!document.querySelector(".reader-title h2:focus") && scrollY===${sourceY} &&
      document.querySelector(".source-nav").ariaBusy==="false" &&
      document.querySelector("[data-byte-target]").getBoundingClientRect().top>=document.querySelector(".source-text").getBoundingClientRect().top &&
      document.querySelector("[data-byte-target]").getBoundingClientRect().bottom<=document.querySelector(".source-text").getBoundingClientRect().bottom`),
      "late source jump took focus or scrolled",
    );
    await evidence(8192, false);
    await enter(".reader-title button", "跳到标记");
    await wait(
      "explicit byte return",
      '!!document.querySelector(".source-text:focus")',
    );
    await evidence(8192, true);
    assert(
      await evaluate(`document.querySelector("[data-byte-target]").getBoundingClientRect().top>=0 &&
      document.querySelector("[data-byte-target]").getBoundingClientRect().bottom<=innerHeight`),
    );
    await calls(7);
  } finally {
    assert(
      await evaluate("departure.finish() && delete window.departure"),
      "restore navigation observation",
    );
  }
  checks.push({ name: "scroll during source jump", address: 8192 });
}

module.exports = { holdDeparture, verifyDepartureCalls, exerciseDeparture };
