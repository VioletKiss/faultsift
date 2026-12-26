const assert = require("node:assert/strict");

// Run inside WebView2. Keep the same element and client coordinates for
// both clicks, even if the first result moves the list or replaces a row.
function watchMinute(gap) {
  const $ = (selector) => document.querySelector(selector);
  const buckets = () => [...document.querySelectorAll(".bucket")];
  const row = buckets()[3];
  const box = () => {
    const { left, top, right, bottom } = row.getBoundingClientRect();
    return [left, top, right, bottom];
  };
  const before = box();
  const [left, top, right, bottom] = before;
  const x = Math.floor((left + right) / 2);
  const y = Math.floor((top + bottom) / 2);
  const events = [];
  const drawn = (element) =>
    element.checkVisibility({
      visibilityProperty: true,
      opacityProperty: true,
    });
  const timeline = $(".timeline").getBoundingClientRect();
  const patterns = $(".panel.patterns").getBoundingClientRect();
  const arranged = gap
    ? timeline.right <= patterns.left &&
      Math.abs(timeline.top - patterns.top) < 1
    : timeline.bottom <= patterns.top &&
      Math.abs(timeline.left - patterns.left) < 1;
  if (!arranged || !patterns.width || !patterns.height)
    throw Error("Unexpected timeline and pattern panel arrangement");
  if (gap) {
    const options = $(".minute-options");
    const option = options.querySelector("button:only-of-type");
    const area = options.getBoundingClientRect();
    const button = option?.getBoundingClientRect();
    if (
      document.documentElement.scrollHeight > innerHeight ||
      !option ||
      !drawn(options) ||
      !drawn(option) ||
      !option.matches(":enabled") ||
      option.closest('[inert], [aria-hidden="true"], [aria-disabled="true"]') ||
      option.innerText !== "前一个 1970-01-01 00:03" ||
      area.top < $(".minute-locator input").getBoundingClientRect().bottom ||
      area.bottom > top ||
      !button.width ||
      !button.height ||
      button.top < area.top ||
      button.bottom > area.bottom ||
      button.left < area.left ||
      button.right > area.right ||
      !option.contains(
        document.elementFromPoint(
          button.left + button.width / 2,
          button.top + button.height / 2,
        ),
      )
    )
      throw Error("Missing visible earlier minute option");
  }
  function capture(event) {
    events.push([
      event.type,
      event.isTrusted,
      row.contains(event.target),
      event.clientX,
      event.clientY,
    ]);
  }
  function inspect() {
    const all = buckets();
    const list = row.parentElement;
    const pane = list?.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    const indices = (match) =>
      all.flatMap((button, i) => (match(button) ? [i] : []));
    return {
      point: [x, y],
      before,
      box: box(),
      same: all.length === 4 && all[3] === row,
      minute: row.querySelector("time")?.textContent,
      visible:
        !!pane &&
        drawn(row) &&
        rect.width > 0 &&
        rect.height > 0 &&
        rect.left >= Math.max(0, pane.left + list.clientLeft) - 0.5 &&
        rect.top >= Math.max(0, pane.top + list.clientTop) - 0.5 &&
        rect.right <=
          Math.min(innerWidth, pane.left + list.clientLeft + list.clientWidth) +
            0.5 &&
        rect.bottom <=
          Math.min(innerHeight, pane.top + list.clientTop + list.clientHeight) +
            0.5,
      hit: row.contains(document.elementFromPoint(x, y)),
      focused: document.activeElement === row,
      tabStops: indices((b) => b.tabIndex === 0),
      pressed: indices((b) => b.getAttribute("aria-pressed") === "true"),
      feedback: !!$(".minute-locator [role]"),
      source: !!$(".evidence"),
      patternSelected: !!$(".pattern[aria-pressed=true]"),
      events: events.splice(0),
    };
  }
  const start = inspect();
  if (
    !start.same ||
    !start.visible ||
    !start.hit ||
    start.pressed.length ||
    start.patternSelected ||
    start.source ||
    start.feedback !== gap ||
    start.minute !== "1970-01-01 00:03"
  )
    throw Error("Unexpected starting minute or layout");
  const types = ["pointerdown", "pointerup", "click"];
  for (const type of types) window.addEventListener(type, capture, true);
  window.minutePointer = {
    inspect,
    stop() {
      for (const type of types) window.removeEventListener(type, capture, true);
      delete window.minutePointer;
    },
  };
  return { x, y };
}

function verifyPointer(state, selected) {
  assert.equal(state.minute, "1970-01-01 00:03");
  assert(
    state.same && state.hit && state.visible,
    "original minute no longer under pointer",
  );
  assert(state.focused, "minute lost focus");
  assert.deepEqual(state.tabStops, [3]);
  assert.deepEqual(state.pressed, selected ? [3] : []);
  assert.equal(state.feedback, false);
  assert.equal(state.source, false);
  assert.equal(state.patternSelected, false);
  const [x, y] = state.point;
  const [left, top, right, bottom] = state.before;
  assert(
    x >= left && x < right && y >= top && y < bottom,
    "point outside minute",
  );
  assert.equal(state.box.length, 4);
  for (let i = 0; i < 4; i++)
    assert(
      Math.abs(state.box[i] - state.before[i]) <= 0.5,
      "minute moved between clicks",
    );
  assert.deepEqual(
    state.events,
    ["pointerdown", "pointerup", "click"].map((type) => [
      type,
      true,
      true,
      x,
      y,
    ]),
  );
}

async function exercisePointer({
  evaluate,
  wait,
  send,
  pressEnter,
  rows,
  resize,
}) {
  async function paint(name) {
    await evaluate(
      "window.minutePainted=false;requestAnimationFrame(()=>requestAnimationFrame(()=>{window.minutePainted=true}))",
    );
    await wait(name + " layout", "window.minutePainted");
  }
  for (const gap of [false, true]) {
    const label = "minute pointer " + (gap ? "gap" : "compact");
    if (gap) {
      resize({ width: 691, height: 1500 });
      await wait(label, "innerWidth===691 && innerHeight===1500");
      const input = "document.querySelector('.minute-locator input')";
      await evaluate(input + ".focus();" + input + ".select()");
      send("Input.insertText", { text: "1970-01-01 00:04" });
      await wait(label + " input", input + ".value==='1970-01-01 00:04'");
      pressEnter();
      await wait(
        label + " options",
        "!!document.querySelector('.minute-options time')",
      );
    } else {
      assert(await evaluate("innerWidth===660 && innerHeight===520"));
      await evaluate(
        "document.querySelectorAll('.bucket')[3].scrollIntoView({block:'end'})",
      );
    }
    try {
      await paint(label);
      const point = await evaluate(`(${watchMinute})(${gap})`);
      send("Input.dispatchMouseEvent", { ...point, type: "mouseMoved" });
      for (const selected of [true, false]) {
        const name = label + (selected ? " select" : " clear");
        for (const type of ["mousePressed", "mouseReleased"])
          send("Input.dispatchMouseEvent", {
            ...point,
            type,
            button: "left",
            clickCount: 1,
          });
        await wait(
          name,
          `document.querySelectorAll('.pattern').length===${selected ? 1 : 4}`,
        );
        await paint(name);
        verifyPointer(
          await evaluate("window.minutePointer.inspect()"),
          selected,
        );
        await rows(name, selected, point);
      }
    } finally {
      await evaluate(
        "window.minutePointer?.stop(); delete window.minutePainted",
      );
    }
  }
}

module.exports = { exercisePointer, verifyPointer };
