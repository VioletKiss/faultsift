const assert = require("node:assert/strict");
const { holdActivity } = require("./activity.cjs");
const { installInvoke } = require("./replacement.cjs");

// Only the last letter differs. The second group repeats in another minute.
const prefix = "app." + "T".repeat(2995);
function event(minute, suffix) {
  const frame = "\tat app.Run.go(Run.java:4)\n";
  return Buffer.from(
    `1970-01-01 00:${minute}:00,000 [main] ERROR orders.Dispatch - 调用失败\n` +
      prefix +
      suffix +
      ": " +
      "b".repeat(2500) +
      "\n" +
      frame +
      "Caused by: java.net.SocketTimeoutException: timeout\n" +
      frame,
  );
}
const peer = event("03", "X");
const first = event("03", "Y");
const last = event("17", "Y");
const classFixture = Buffer.concat([peer, first, last]);
assert(classFixture.length < 128 * 1024);
const start = peer.length;
const limit = start + first.length;
const origin = start + first.indexOf(prefix);
const address = origin + prefix.length;
const sample = (a, b) => `字节 [${a}, ${b})`;

function readOrigins() {
  return [...document.querySelectorAll(".pattern")].map((row) => {
    const origin = row.querySelector(".class-origin");
    const box = origin?.getBoundingClientRect();
    const list = row.parentElement.getBoundingClientRect();
    return {
      label: origin?.innerText,
      hint: row.querySelector(".exception-hint")?.innerText,
      count: row.querySelector("b").textContent,
      fits:
        !!box &&
        box.width > 0 &&
        box.height > 0 &&
        origin.checkVisibility({
          visibilityProperty: true,
          opacityProperty: true,
        }) &&
        origin.scrollWidth <= origin.clientWidth + 1 &&
        origin.scrollHeight <= origin.clientHeight + 1 &&
        box.top >= Math.max(0, list.top) - 1 &&
        box.bottom <= Math.min(innerHeight, list.bottom) + 1 &&
        box.left >= Math.max(0, list.left) - 1 &&
        box.right <= Math.min(innerWidth, list.right) + 1 &&
        origin.contains(
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          ),
        ),
    };
  });
}
function verifyOrigins(rows, scoped) {
  const offsets = scoped ? [origin] : [peer.indexOf(prefix), origin];
  assert.equal(rows.length, offsets.length);
  for (const [index, row] of rows.entries()) {
    assert.equal(
      row.label,
      "首个样本类名预览已截断 · 主异常起始字节 " + offsets[index],
    );
    assert.equal(row.hint, "SocketTimeoutException");
    assert.equal(row.count, scoped ? "1 / 2" : String(index + 1));
    assert(row.fits, "class origin does not fit");
  }
}

// In WebView2, keep the real reply pending across the jump and resize.
function watchClass(hold, install) {
  const $ = (s) => document.querySelector(s);
  const gate = hold(window, install);
  let source,
    token,
    painted = false;
  function resized(event) {
    if (event.isTrusted && innerWidth === 660 && innerHeight === 520)
      requestAnimationFrame(() => {
        painted = true;
      });
  }
  window.classCheck = {
    ready: gate.ready,
    release: gate.release,
    painted: () => painted,
    read() {
      const pane = $(".source-text");
      const mark = pane.querySelector("mark");
      const primary = mark.querySelector("[data-class=primary]");
      if (!source) {
        source = pane;
        token = primary;
        window.addEventListener("resize", resized);
      }
      const range = document.createRange();
      const node = primary.lastChild;
      range.setStart(node, node.length - 1);
      range.setEnd(node, node.length);
      const rect = range.getBoundingClientRect();
      const box = pane.getBoundingClientRect();
      const visible =
        rect.height > 0 &&
        rect.width > 0 &&
        primary.checkVisibility({
          visibilityProperty: true,
          opacityProperty: true,
        }) &&
        rect.top >= Math.max(box.top, 0) &&
        rect.bottom <= Math.min(innerHeight, box.top + pane.clientHeight) &&
        rect.left >= Math.max(box.left, 0) &&
        rect.right <= Math.min(innerWidth, box.left + pane.clientWidth) &&
        primary.contains(
          document.elementFromPoint(
            rect.x + rect.width / 2,
            rect.y + rect.height / 2,
          ),
        );
      return {
        size: [innerWidth, innerHeight],
        visible,
        retained: pane === source && primary === token,
        focused: document.activeElement === pane,
        selected: $(".pattern[aria-pressed=true] b")?.textContent,
        minute: $(".bucket[aria-pressed=true] time")?.textContent,
        sample: $(".segmented[aria-label=全文件样本] [aria-pressed=true]")
          ?.textContent,
        range: $(".sample-range").textContent,
        text: pane.textContent,
        mark: mark.textContent,
        primary: primary.textContent,
        letter: range.toString(),
        top: rect.top,
        scroll: pane.scrollTop,
        height: pane.scrollHeight,
        activity: $("aside[aria-label^=模式活动]").getBoundingClientRect()
          .height,
        ready: !!$(".activity"),
        calls: gate.calls,
      };
    },
    finish() {
      window.removeEventListener("resize", resized);
      delete window.classCheck;
      return gate.restore();
    },
  };
  return true;
}

function verifyClassEdge(state, wide, compact) {
  assert.deepEqual(state.size, wide ? [660, 520] : [1050, 680]);
  assert(state.focused && state.retained, "lost focused class or reader");
  assert.equal(state.selected, "1 / 2");
  assert.equal(state.minute, "1970-01-01 00:17");
  assert.equal(state.sample, "首个样本");
  assert(state.range.endsWith(sample(start, limit)));
  assert(
    state.text === classFixture.toString("utf8", start, start + 8192),
    "wrong page bytes",
  );
  assert(state.mark === first.toString(), "wrong sample bytes");
  assert(state.primary === prefix + "Y", "wrong primary class");
  assert.equal(state.letter, "Y");
  assert(state.visible, "class end not fully visible");
  assert(Number.isFinite(state.top));
  assert.equal(state.ready, !!compact);
  const id = state.calls[0]?.id;
  assert(id);
  assert.deepEqual(state.calls, [
    { cmd: "pattern_activity", id, index: 1 },
    ...["first", "last", "first"].map((sample) => ({
      cmd: "source_page",
      id,
      index: 1,
      page: 0,
      sample,
    })),
  ]);
  if (wide) {
    assert(state.height > wide.height, "class page did not reflow");
    assert.equal(id, wide.calls[0].id);
  }
  if (compact) {
    assert(state.activity > compact.activity, "activity did not grow");
    assert.equal(state.scroll, compact.scroll, "source scrolled");
    assert(
      Math.abs(state.top - compact.top) <= 1,
      "activity moved the class end",
    );
  }
}

async function exerciseClasses({ evaluate, wait, enter, resize, checks }) {
  const rows = () => evaluate(`(${readOrigins})()`);
  await wait(
    "long class patterns",
    "document.querySelectorAll('.pattern').length===2 && !!document.querySelector('.exception-hint')",
  );
  verifyOrigins(await rows(), false);
  await enter(".bucket", "00:17");
  await wait(
    "repeated class",
    "document.querySelectorAll('.pattern').length===1 && document.querySelector('.pattern b')?.textContent==='1 / 2'",
  );
  verifyOrigins(await rows(), true);
  checks.push({ name: "class origin rows", address: origin });
  assert(await evaluate(`(${watchClass})(${holdActivity}, ${installInvoke})`));
  try {
    const read = () => evaluate("classCheck.read()");
    await enter(".pattern", "orders.Dispatch");
    await wait(
      "held activity",
      "classCheck.ready() && !!document.querySelector('.source-text mark [data-class=primary]')",
    );
    await enter(".segmented[aria-label=全文件样本] button", "末个样本");
    await wait(
      "last occurrence",
      `document.querySelector('.sample-range')?.textContent.endsWith('${sample(limit, classFixture.length)}') &&
        document.querySelector('.segmented[aria-label=全文件样本] [aria-pressed=true]')?.textContent==='末个样本'`,
    );
    await enter(".exception-detail button", "主异常类名末尾");
    await wait(
      "first primary",
      "!!document.querySelector('.source-text:focus mark [data-class=primary]')",
    );
    const wide = await read();
    verifyClassEdge(wide);
    checks.push({ name: "class origin jump", address });

    resize({ width: 660, height: 520 });
    await wait("class resize", "classCheck.painted()");
    const compact = await read();
    verifyClassEdge(compact, wide);
    checks.push({ name: "class origin resize", address });

    assert(await evaluate("classCheck.release()"));
    await wait("class activity", "!!document.querySelector('.activity')");
    verifyClassEdge(await read(), wide, compact);
    checks.push({ name: "class origin activity", address });
  } finally {
    assert(await evaluate("classCheck.finish()"), "restore activity bridge");
  }
}

module.exports = {
  classFixture,
  verifyOrigins,
  verifyClassEdge,
  exerciseClasses,
};
