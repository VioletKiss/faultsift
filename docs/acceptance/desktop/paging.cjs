const assert = require("node:assert/strict");
const { installInvoke } = require("./replacement.cjs");
const { visible } = require("./feedback.cjs");

// Runs in the isolated document. Hold only a fulfilled host response, never
// fabricate success or prevent the original command from reaching the host.
function holdPages(win, install) {
  const core = win.__TAURI__.core;
  const invoke = core.invoke;
  const calls = [];
  let releaseHeld,
    stopped = false;
  const restore = install(win, (cmd, args, ...rest) => {
    // Eight expected commands plus the first unexpected one.
    if (calls.length < 9) calls.push({ cmd, args });
    const response = invoke.call(core, cmd, args, ...rest);
    if (cmd !== "source_page" && cmd !== "source_at_byte") return response;
    return response.then((data) => {
      if (stopped || releaseHeld || !data) return data;
      return new Promise((resolve) => {
        releaseHeld = (fault) => resolve(fault ? null : data);
      });
    });
  });
  function release(fault = false) {
    if (!releaseHeld) throw Error("No source response held");
    releaseHeld(fault);
    releaseHeld = undefined;
  }
  return {
    calls,
    held: () => !!releaseHeld,
    release,
    finish() {
      stopped = true;
      if (releaseHeld) release();
      return restore();
    },
  };
}

function verifyCalls(calls, destinations) {
  const id = calls[0]?.args?.id;
  assert.match(id, /^[1-9][0-9]*$/);
  const sample = { id, index: 0, sample: "first" };
  assert.deepEqual(
    calls,
    destinations.map((target) =>
      typeof target === "number"
        ? { cmd: "source_page", args: { ...sample, page: target } }
        : { cmd: "source_at_byte", args: { ...sample, offset: target } },
    ),
  );
}

function verifyPending(state) {
  assert(
    Array.isArray(state.before) &&
      state.before.length === 5 &&
      state.before.every(Number.isFinite),
    "missing pager bounds",
  );
  assert.deepEqual(state.before, state.after, "pager moved during read");
  assert(state.focused && state.disabled, "retain unavailable pager control");
  assert(state.visible, "paging feedback outside window");
  assert(state.busy && state.separate && state.empty, "source loading state");
  assert.deepEqual(state.messages, ["正在读取原文…"]);
}

// The actions below are injected into the isolated WebView. Set up the
// lower edge only before the keypress. Do not reposition during a read.
function watchPaging(hold, install, visible) {
  const $ = (selector) => document.querySelector(selector);
  const nav = $(".source-nav");
  const row = $(".pattern[aria-pressed=true]");
  const minute = $(".bucket[aria-pressed=true]");
  const shown = (el) => visible(window, el);
  const empty = () => !$(".source-text, .byte-jump, .source-ranges");
  let control, before, presses;
  function record(event) {
    if (event.isTrusted && event.key === "Enter" && event.target === control)
      presses++;
  }
  function bounds() {
    const r = control.getBoundingClientRect();
    return [r.left, r.top, r.right, r.bottom, scrollY];
  }
  const bridge = hold(window, install);
  nav.addEventListener("keydown", record, true);
  window.pagingProbe = {
    ...bridge,
    presses: () => presses,
    prepare(label) {
      presses = 0;
      control = [...nav.querySelectorAll("button")].find((b) =>
        b.textContent.includes(label),
      );
      control.focus();
      scrollBy(0, control.getBoundingClientRect().bottom - innerHeight + 22);
      before = bounds();
      return (
        shown(control) &&
        before[1] >= innerHeight - 100 &&
        document.activeElement === control &&
        control.ariaDisabled === "false"
      );
    },
    pending() {
      const notices = [...document.querySelectorAll(".evidence [role=status]")];
      const notice = notices[0];
      return {
        before,
        after: bounds(),
        focused: document.activeElement === control && shown(control),
        disabled: control.ariaDisabled === "true",
        busy: nav.ariaBusy === "true",
        visible:
          shown(notice) &&
          notice.getBoundingClientRect().bottom <=
            nav.getBoundingClientRect().top + 1,
        separate: !!notice && !nav.contains(notice),
        empty: empty() && !$(".evidence .read-failure"),
        messages: notices.map((el) => el.textContent),
      };
    },
    failed(byte) {
      const retry = $(".evidence .read-failure button");
      return (
        empty() &&
        shown(retry) &&
        document.activeElement === (byte ? retry : control) &&
        retry.getAttribute("aria-label") === "重试读取原文" &&
        retry.parentElement.querySelector("p")?.textContent ===
          (byte
            ? "未能确认目标字节所在的原文段，请重试。"
            : "未能确认原文段内容，请重试。")
      );
    },
    settled() {
      return (
        nav === $(".source-nav") &&
        nav.ariaBusy === "false" &&
        row === $(".pattern[aria-pressed=true]") &&
        minute === $(".bucket[aria-pressed=true]") &&
        !$(".evidence .notice[role=status]")
      );
    },
    finish() {
      nav.removeEventListener("keydown", record, true);
      delete window.pagingProbe;
      return bridge.finish();
    },
  };
}

async function exercisePaging(
  { evaluate, wait, pressEnter, enter, submitByte, check },
  address,
) {
  const requests = [];
  const calls = async () =>
    verifyCalls(await evaluate("pagingProbe.calls"), requests);
  async function held(request) {
    requests.push(request);
    await wait("real source reply", "pagingProbe.held()");
    await calls();
  }
  async function turn(control, page) {
    assert(
      await evaluate(`pagingProbe.prepare('${control}')`),
      control + " at lower edge",
    );
    pressEnter();
    await held(page);
    verifyPending(await evaluate("pagingProbe.pending()"));
    pressEnter();
    await wait("second Enter while pending", "pagingProbe.presses() === 2");
    verifyPending(await evaluate("pagingProbe.pending()"));
    await calls();
  }
  async function ready(label, options) {
    await evaluate("pagingProbe.release()");
    await wait(label, "!!document.querySelector('.source-text')");
    assert(await evaluate("pagingProbe.settled()"), label);
    await calls();
    await check("paging " + label, "17", options);
  }
  async function retry(request) {
    const byte = typeof request === "string";
    await evaluate("pagingProbe.release(true)");
    await wait(
      byte ? "byte retry" : "page retry",
      "!!document.querySelector('.evidence .read-failure button')",
    );
    assert(
      await evaluate(`pagingProbe.settled() && pagingProbe.failed(${byte})`),
      "source failure and retry focus",
    );
    await calls();
    if (byte) pressEnter();
    else await enter(".evidence .read-failure button", "重试");
    await held(request);
  }
  assert(
    await evaluate(
      `(${watchPaging})(${holdPages},${installInvoke},${visible});true`,
    ),
  );
  let restored;
  try {
    await turn("下一段", 1);
    await ready("next", { page: 1, control: "下一段" });
    await turn("回到样本", 0);
    await ready("home", { control: "回到样本", disabled: true });
    await submitByte(address);
    await held(String(address));
    await retry(String(address));
    await ready("byte retry", { page: 1, hex: true, address });
    await turn("下一段", 2);
    await retry(2);
    await ready("page retry", { page: 2, hex: true });
    assert(
      await evaluate(
        "document.querySelector('.source-text:focus')?.scrollTop === 0",
      ),
    );
    await turn("上一段", 1);
    await ready("previous", { page: 1, hex: true, control: "上一段" });
    await enter(".source-toolbar button", "十六进制");
    await wait(
      "text page",
      "document.querySelector('.source-toolbar button')?.ariaPressed === 'false'",
    );
    await turn("回到样本", 0);
    await ready("reset", { control: "回到样本", disabled: true });
    await calls();
  } finally {
    restored = await evaluate("pagingProbe.finish()");
  }
  assert(restored, "restore paging bridge");
}

module.exports = { exercisePaging, holdPages, verifyCalls, verifyPending };
