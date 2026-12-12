const assert = require("node:assert/strict");
const { until } = require("../v0.1.0/run_desktop.cjs");

const pageSize = 8192;
const primary = "java.lang.IllegalStateException";
const cause = "java.net.SocketTimeoutException";
const logger = "orders.Dispatch";
const header = (minute, level = "ERROR") =>
  `1970-01-01T00:${minute}:00.000Z ${level} [ctx] 1 --- [app] [main] ` +
  `${logger.padEnd(40)} : 调用失败 ${primary} via ${cause}\n`;
const frame = "\tat payments.Dispatcher.run(Dispatcher.java:38)\n";
const main = primary + ": retry exhausted\n";

// Byte offsets are relative to a nonzero sample start. Both the header and
// the suppressed branch mention the same class before the real cause.
const prelude = Buffer.from(header("03", " INFO"));
const prefix = header("17") + main + frame.repeat(650);
const decoy = `\tSuppressed: ${cause}: ignored\n\t\tat other.run\nCaused by: `;
const causeStart = 4 * pageSize - 9;
const padding = causeStart - Buffer.byteLength(prefix + "\tat \n" + decoy);
const first = Buffer.from(
  prefix +
    "\tat " +
    "x".repeat(padding) +
    "\n" +
    decoy +
    cause +
    ": timeout\n" +
    frame.repeat(100),
);
const short = Buffer.from(
  header("03") + main + frame + `Caused by: ${cause}\n` + frame,
);
const fixture = Buffer.concat([prelude, first, short, short]);
assert(fixture.length < 128 * 1024);
assert(
  first
    .subarray(causeStart, causeStart + cause.length)
    .equals(Buffer.from(cause)),
);

function render(bytes, hex) {
  return hex ? bytes.toString("hex").match(/../g).join(" ") : bytes.toString();
}

// This function runs in the packaged document via Runtime.evaluate.
function readEvidence() {
  const $ = (selector) => document.querySelector(selector);
  const source = $(".source-text");
  const mark = $(".source-text mark");
  const active = $(".source-nav button:focus");
  const rect = active?.getBoundingClientRect();
  const tokens = [...mark.querySelectorAll("[data-class]")].map((node) => {
    const range = document.createRange();
    range.selectNodeContents(mark);
    range.setEndBefore(node);
    const offset = range.toString().length;
    range.setStart(node.firstChild, 0);
    range.setEnd(node.firstChild, 1);
    const r = range.getBoundingClientRect();
    const box = source.getBoundingClientRect();
    return {
      kind: node.dataset.class,
      text: node.textContent,
      offset,
      visible:
        r.height > 0 &&
        r.top >= Math.max(0, box.top) - 1 &&
        r.bottom <= Math.min(innerHeight, box.bottom) + 1 &&
        r.left >= box.left - 1 &&
        r.right <= box.right + 1,
    };
  });
  return {
    tokens,
    focused: document.activeElement === source,
    control: active && {
      label: active.textContent,
      disabled: active.getAttribute("aria-disabled"),
      visible:
        rect.height > 0 &&
        rect.width > 0 &&
        rect.top >= 0 &&
        rect.bottom <= innerHeight &&
        rect.left >= 0 &&
        rect.right <= innerWidth,
    },
    page: source.textContent,
    selected: mark.textContent,
    sampleRange: $(".source-toolbar .sample-range").textContent,
    position: $(".source-toolbar .page-range").textContent,
    byteCounts: $(".source-toolbar .byte-counts").textContent,
    hex: $(".source-toolbar button").getAttribute("aria-pressed"),
    sample: $(".segmented [aria-pressed=true]").textContent,
    cue: $(".sample-minute").textContent,
    minute: $(".bucket[aria-pressed=true] time")?.textContent ?? null,
    totals: [...document.querySelectorAll(".bucket")].map((row) => [
      row.querySelector(".patterns").textContent,
      row.querySelector(".distinct-groups").textContent,
    ]),
    count: $(".pattern[aria-pressed=true] b").textContent,
    fits:
      innerWidth === 660 &&
      innerHeight === 520 &&
      document.documentElement.scrollWidth <= innerWidth,
  };
}

async function verifyNavigation({ socket, evaluate }, pick, checks) {
  // Keep input command IDs separate from connect()'s Runtime.evaluate IDs.
  let id = 100000;
  const send = (method, params) =>
    socket.send(JSON.stringify({ id: ++id, method, params }));
  const wait = (name, expression) => until(name, () => evaluate(expression));
  function pressEnter() {
    const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
    send("Input.dispatchKeyEvent", { ...key, type: "keyDown", text: "\r" });
    send("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
  }
  async function enter(selector, label) {
    const button = `[...document.querySelectorAll('${selector}:enabled')]
      .find(b => b.textContent.includes('${label}') && b.getAttribute('aria-disabled') !== 'true')`;
    await wait(label, `!!(${button})`);
    await evaluate(`(${button}).focus()`);
    assert(await evaluate(`document.activeElement === (${button})`), label);
    pressEnter();
  }

  async function check(
    name,
    minute,
    {
      page = 0,
      last = false,
      hex = false,
      jump = false,
      control,
      disabled = false,
    } = {},
  ) {
    const local = page * pageSize;
    const start = last ? fixture.length - short.length : prelude.length + local;
    const bytes = fixture.subarray(start, start + pageSize);
    const selected = (last ? short : first).subarray(local, local + pageSize);
    const stamp = minute ? "1970-01-01 00:" + minute : null;
    const count = minute === "03" ? "2 / 3" : minute === "17" ? "1 / 3" : "3";
    await wait(
      name,
      `
      !!document.querySelector('.pattern[aria-pressed=true]') &&
      !!document.querySelector('.source-text mark') &&
      (document.querySelector('.bucket[aria-pressed=true] time')?.textContent ?? null) === ${JSON.stringify(stamp)} &&
      document.querySelector('.source-toolbar .page-range')?.textContent.includes('[${start}, ') &&
      document.querySelector('.source-toolbar button')?.getAttribute('aria-pressed') === '${hex}'
    `,
    );
    const state = await evaluate(`(${readEvidence})()`);
    assert(state.fits, name);
    if (control) {
      assert(state.control?.label.includes(control), name + " button focus");
      assert(state.control.visible, name + " button visibility");
      assert.equal(state.control.disabled, String(disabled), name);
    }
    assert.equal(state.minute, stamp);
    assert.deepEqual(
      state.totals,
      [
        ["2", "1"],
        ["1", "1"],
      ],
      name,
    );
    assert.equal(state.count, count);
    assert.equal(state.sample, last ? "末个样本" : "首个样本");
    const sampleMinute = last ? "03" : "17";
    assert(state.cue.includes("1970-01-01 00:" + sampleMinute), name);
    if (minute)
      assert(
        state.cue.includes(
          minute === sampleMinute ? "属于当前分钟" : "不在当前分钟",
        ),
        name,
      );
    assert.equal(state.hex, String(hex));
    const sampleStart = start - local;
    const sampleEnd = sampleStart + (last ? short : first).length;
    assert(
      state.sampleRange.endsWith(`字节 [${sampleStart}, ${sampleEnd})`),
      name,
    );
    assert.equal(
      state.position,
      `本段字节 [${start}, ${start + bytes.length})`,
      name,
    );
    assert.equal(
      state.byteCounts,
      `样本 ${selected.length} 字节 · 上下文 ${bytes.length - selected.length} 字节`,
      name,
    );
    assert(state.page === render(bytes, hex), name + " page bytes");
    assert(state.selected === render(selected, hex), name + " sample bytes");

    // The primary class is on page one. The cause spans pages four and five.
    const hasToken = !last && [0, 3, 4].includes(page);
    assert.equal(state.tokens.length, hasToken ? 1 : 0);
    if (hasToken) {
      const token = state.tokens[0];
      const origin = page ? causeStart : Buffer.byteLength(header("17"));
      const from = Math.max(origin - local, 0);
      const to = origin - local + (page ? cause : primary).length;
      assert.equal(token.kind, page ? "cause" : "primary");
      assert.equal(
        token.offset,
        hex ? from * 3 : selected.subarray(0, from).toString().length,
      );
      assert(
        token.text === render(selected.subarray(from, to), hex),
        name + " token bytes",
      );
      if (jump) assert(state.focused && token.visible, name + " token focus");
    }
    checks.push({ name, start, selectedBytes: selected.length, count });
  }

  send("Emulation.setDeviceMetricsOverride", {
    width: 660,
    height: 520,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await wait(
    "compact landing",
    "innerWidth===660 && innerHeight===520 && !!document.querySelector('.landing .primary:enabled')",
  );
  await pick();
  await enter(".pattern", logger);
  await check("global", null);
  await enter(".activity button", "最早");
  await check("earliest", "03");
  await enter(".neighbors button", "下一活跃分钟");
  await check("next active", "17");

  // Focus just once. Subsequent key presses must work on the retained button.
  const next = "下一段";
  await enter(".source-nav button", next);
  for (let page = 1; page <= 4; page++) {
    if (page > 1) pressEnter();
    await check(`forward ${page}`, "17", {
      page,
      control: next,
      disabled: page === 4,
    });
  }
  pressEnter();
  await check("end boundary", "17", { page: 4, control: next, disabled: true });
  await enter(".source-nav button", "上一段");
  await check("back one", "17", { page: 3, control: "上一段" });
  await enter(".source-nav button", "回到样本");
  await check("sample start", "17", { control: "回到样本", disabled: true });

  await enter(".segmented button", "末个样本");
  await check("last sample", "17", { last: true });
  await enter(".exception-detail button", "主链最深原因");
  await check("cause start", "17", { page: 3, jump: true });
  await enter(".source-nav button", "下一段");
  await check("cause end", "17", { page: 4 });
  await enter(".source-toolbar button", "十六进制");
  await check("hex end", "17", { page: 4, hex: true });
  await enter(".exception-detail button", "主链最深原因");
  await check("hex start", "17", { page: 3, hex: true, jump: true });
}

module.exports = { fixture, verifyNavigation };
