const assert = require("node:assert/strict");

// Run in WebView2. Keep the same references across Tab stops, key releases
// and scroll events. Only the separate footer action sets its starting focus.
function watchReaderKeys(mode, record) {
  const $ = (selector) => document.querySelector(selector);
  const source = $(".source-text");
  const row = $(".pattern[aria-pressed=true]");
  const heading = $(".reader-title h2");
  const back = $('.reader-title button[aria-keyshortcuts="Escape"]');
  const skip = $(".reader-title button:nth-of-type(2)");
  const findHome = () =>
    [...document.querySelectorAll(".source-nav button")].find(
      (b) => b.textContent === "回到样本",
    );
  const home = findHome();
  if (!row || !home) throw Error("Missing reader selection or footer");
  if (!skip || skip.textContent !== (mode === "text" ? "跳到原文" : "跳到标记"))
    throw Error("Missing reader shortcut button");
  const initial = source.scrollTop;
  const events = [];
  const types = ["keydown", "keyup", "click"];
  let origin, destination;
  let plain = true;
  let scrolled = false;
  function capture(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      plain = false;
    record(events, origin, destination, event);
  }
  function scroll(event) {
    if (event.isTrusted) scrolled = true;
  }
  const atEnd = () =>
    source.scrollTop > 0 &&
    Math.abs(source.scrollHeight - source.clientHeight - source.scrollTop) <= 1;
  for (const type of types) document.addEventListener(type, capture, true);
  source.addEventListener("scroll", scroll);
  window.readerKeys = {
    start(step) {
      events.length = 0;
      scrolled = false;
      [origin, destination] = {
        back: [heading, back],
        skip: [back, skip],
        read: [skip, source],
        end: [source, source],
        home: [home, home],
      }[step];
      if (step === "home") {
        home.focus();
        // Focusing the button must not itself perform the return.
        const marked = !!source.querySelector("[data-byte-target]");
        if (
          mode === "first"
            ? !marked || source.scrollTop !== 0
            : marked || !atEnd()
        )
          throw Error("Lost reader position before Enter");
        if (
          home.getAttribute("aria-disabled") !== "false" ||
          home.hasAttribute("title")
        )
          throw Error("Incorrect sample start availability before Enter");
      }
      return !!origin && document.activeElement === origin;
    },
    released: () => events.some(([type]) => type === "keyup"),
    atEnd,
    finish() {
      const r = destination.getBoundingClientRect();
      return {
        events,
        plain,
        focused: document.activeElement === destination,
        visible:
          destination.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
          }) &&
          r.width > 0 &&
          r.height > 0 &&
          r.left >= -1 &&
          r.right <= innerWidth + 1 &&
          r.top >= -1 &&
          r.bottom <= innerHeight + 1 &&
          destination.contains(
            document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            ),
          ),
        retained:
          source === $(".source-text") &&
          row === $(".pattern[aria-pressed=true]") &&
          home === findHome(),
        initial,
        top: source.scrollTop,
        scrolled,
        atEnd: atEnd(),
        disabled: home.getAttribute("aria-disabled"),
        hint: home.getAttribute("title"),
        marked: !!source.querySelector("[data-byte-target]"),
        cleared:
          $(".byte-jump input").value === "" &&
          !$('.byte-jump [role="status"], .byte-steps, .selection-range'),
      };
    },
    dispose() {
      for (const type of types)
        document.removeEventListener(type, capture, true);
      source.removeEventListener("scroll", scroll);
      delete window.readerKeys;
    },
  };
}

const keys = {
  back: ["Tab", 9],
  skip: ["Tab", 9],
  read: ["Enter", 13],
  end: ["End", 35],
  home: ["Enter", 13],
};

function verifyReaderKey(state, mode, step) {
  const [key] = keys[step];
  const expected = [["keydown", "origin", key, false]];
  if (key === "Enter") expected.push(["click", "origin", "", false]);
  const same = step === "end" || step === "home";
  expected.push(["keyup", same ? "origin" : "destination", key, false]);
  assert.deepEqual(state.events, expected, step + " input sequence");
  assert(state.plain && state.focused && state.visible, step + " destination");
  assert(state.retained, "replaced local evidence");
  assert(mode === "range" ? state.initial > 0 : state.initial === 0);
  if (step === "end") {
    assert(
      state.scrolled && state.atEnd && state.top > 0,
      "End did not scroll",
    );
  } else if (step === "home") {
    assert.equal(state.top, 0);
    assert(state.cleared, "stale byte feedback");
  } else assert.equal(state.top, state.initial);
  const marked = mode !== "text" && step !== "home";
  assert.equal(state.marked, marked, "reader byte marker");
  const atStart = !marked && state.top === 0;
  assert.equal(state.disabled, String(atStart), "sample start availability");
  assert.equal(
    state.hint,
    atStart ? "已在样本开头" : null,
    "sample start hint",
  );
}

async function exerciseReaderKeys(
  { evaluate, wait, send, pressEnter, check },
  record,
  mode,
  address = null,
) {
  await evaluate(`(${watchReaderKeys})("${mode}", ${record})`);
  try {
    const steps = mode === "first" ? ["home"] : ["back", "skip", "read"];
    if (mode === "text") steps.push("end", "home");
    for (const step of steps) {
      const name = `reader ${mode} ${step}`;
      assert(
        await evaluate(`window.readerKeys.start("${step}")`),
        name + " origin",
      );
      const [key, code] = keys[step];
      if (key === "Enter") pressEnter();
      else
        for (const type of ["rawKeyDown", "keyUp"])
          send("Input.dispatchKeyEvent", {
            type,
            key,
            code: key,
            windowsVirtualKeyCode: code,
          });
      await wait(name, "window.readerKeys.released()");
      if (step === "end") await wait(name, "window.readerKeys.atEnd()");
      verifyReaderKey(await evaluate("window.readerKeys.finish()"), mode, step);
      if (step === "read" || step === "end")
        await check(name, "17", { hex: mode === "range", address });
      if (step === "home")
        await check(name, "17", {
          hex: mode === "first",
          control: "回到样本",
          disabled: true,
        });
    }
  } finally {
    await evaluate("window.readerKeys.dispose()");
  }
}

module.exports = { exerciseReaderKeys, verifyReaderKey };
