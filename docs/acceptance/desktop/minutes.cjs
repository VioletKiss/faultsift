const assert = require("node:assert/strict");

// Runs in WebView2 after the pattern results and neighbor summary arrive.
function readMinute() {
  const $ = (selector) => document.querySelector(selector);
  const row = $(".bucket[aria-pressed=true]");
  const list = row.parentElement;
  const focused = document.activeElement;
  const drawn = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  function fits(el, container, margin = 0) {
    const box = el.getBoundingClientRect();
    const bounds = container?.getBoundingClientRect();
    const left = bounds ? bounds.left + container.clientLeft : 0;
    const top = bounds ? bounds.top + container.clientTop : 0;
    return (
      drawn(el) &&
      box.width > 0 &&
      box.height > 0 &&
      box.left - margin >= left - 1 &&
      box.top - margin >= top - 1 &&
      box.right + margin <=
        (bounds ? left + container.clientWidth : innerWidth) + 1 &&
      box.bottom + margin <=
        (bounds ? top + container.clientHeight : innerHeight) + 1
    );
  }
  const controls = [
    ...document.querySelectorAll(".neighbors button[aria-label]"),
  ];
  function direction(button) {
    const ids =
      button.getAttribute("aria-describedby")?.trim().split(/\s+/) ?? [];
    const description = ids.map((id) => {
      const refs = document.querySelectorAll("#" + CSS.escape(id));
      if (refs.length !== 1 || !button.contains(refs[0])) return null;
      return refs[0].textContent;
    });
    const hint = button.querySelector("small span");
    const count = button.querySelector("small b");
    return {
      label: button.getAttribute("aria-label"),
      disabled: button.getAttribute("aria-disabled"),
      title: button.getAttribute("title"),
      hint: hint && fits(hint, button) ? hint.textContent : null,
      count:
        count && !fits(count, button)
          ? "clipped"
          : (count?.textContent ?? null),
      description,
    };
  }
  const style = getComputedStyle(focused);
  const width = parseFloat(style.outlineWidth);
  const margin = Math.max(0, width + parseFloat(style.outlineOffset));
  return {
    selected: row.querySelector("time").textContent,
    current: $(".neighbors p[aria-live=polite][aria-atomic=true]")?.textContent,
    directions: controls.map(direction),
    insideList: fits(row, list),
    insideWindow: fits(row),
    focus:
      focused === row
        ? "row"
        : controls.find((b) => b === focused)?.getAttribute("aria-label"),
    indicator:
      focused.matches(":focus-visible") &&
      width > 0 &&
      fits(focused, null, margin) &&
      (focused !== row || fits(row, list, margin)),
  };
}

function verifyMinute(state, minute, focus) {
  const early = minute === "03";
  const stamp = "1970-01-01 00:" + minute;
  assert.equal(state.selected, stamp);
  assert.equal(state.current, `此模式 · ${stamp} · ${early ? 2 : 1} 次`);
  function preview(label, hint, count = null, title = null) {
    return {
      label,
      disabled: String(count === null),
      title,
      hint,
      count,
      description: count === null ? [hint] : [hint, count, title],
    };
  }
  const directions = early
    ? [
        preview("上一活跃分钟", "已是最早"),
        preview("下一活跃分钟", "晚 14 分钟", "1 次", "1970-01-01 00:17 UTC"),
      ]
    : [
        preview("上一活跃分钟", "早 14 分钟", "2 次", "1970-01-01 00:03 UTC"),
        preview("下一活跃分钟", "已是最晚"),
      ];
  assert.deepEqual(state.directions, directions, "neighbor previews");
  assert(state.insideList && state.insideWindow, "selected minute clipped");
  assert.equal(state.focus, focus, "minute navigation focus");
  assert(state.indicator, "minute focus indicator");
}

async function checkMinute({ evaluate, wait, checks }, name, minute, focus) {
  await wait(name, `!!document.querySelector(".neighbors p b")`);
  const state = await evaluate(`(${readMinute})()`);
  verifyMinute(state, minute, focus);
  checks.push({
    name,
    minute,
    focus,
    counts: state.directions.map((d) => d.count),
  });
}

module.exports = { checkMinute, verifyMinute };
