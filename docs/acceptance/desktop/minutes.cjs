const assert = require("node:assert/strict");

// The activity strip can be below the viewport until the first jump.
function readActivity() {
  return Array.from(document.querySelectorAll(".activity button"), (button) => {
    const box = button.getBoundingClientRect();
    function rendered(el) {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      return (
        el.checkVisibility({
          visibilityProperty: true,
          opacityProperty: true,
        }) &&
        rect.width > 0 &&
        rect.height > 0 &&
        rect.left >= box.left - 1 &&
        rect.top >= box.top - 1 &&
        rect.right <= box.right + 1 &&
        rect.bottom <= box.bottom + 1
      );
    }
    const count = button.querySelector("b");
    return {
      text: button.innerText,
      count: rendered(count) ? count.innerText : null,
      name: button.hasAttribute("aria-labelledby")
        ? null
        : button.getAttribute("aria-label"),
      available:
        rendered(button) &&
        rendered(button.querySelector("time")) &&
        button.matches(":enabled") &&
        button.tabIndex === 0 &&
        !button.closest(
          '[inert], [aria-hidden="true"], [aria-disabled="true"]',
        ),
    };
  });
}

async function checkActivity({ evaluate, wait, checks }) {
  const name = "activity counts";
  await wait(name, `!!document.querySelector(".activity")`);
  const actions = await evaluate(`(${readActivity})()`);
  function action(label, minute, count) {
    const stamp = "1970-01-01 00:" + minute;
    return {
      text: `${label} ${stamp} · ${count}`,
      count,
      name: `定位此模式${label}，${stamp} UTC，${count}`,
      available: true,
    };
  }
  assert.deepEqual(
    actions,
    [action("最早 · 峰值", "03", "2 次"), action("最晚", "17", "1 次")],
    name,
  );
  checks.push({ name, counts: actions.map((a) => a.count) });
}

// The reader may have scrolled past the sample cue. Check its own bounds
// without moving focus or scrolling the evidence out of view.
function readSampleMinute() {
  const cues = document.querySelectorAll(".sample-minute");
  if (cues.length !== 1) return { count: null };
  const cue = cues[0];
  const box = cue.getBoundingClientRect();
  function rendered(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return (
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      !el.closest('[inert], [aria-hidden="true"]') &&
      rect.width > 0 &&
      rect.height > 0 &&
      rect.left >= box.left - 1 &&
      rect.top >= box.top - 1 &&
      rect.right <= box.right + 1 &&
      rect.bottom <= box.bottom + 1
    );
  }
  const counts = cue.querySelectorAll("b");
  const count = counts.length === 1 ? counts[0] : null;
  const buttons = cue.querySelectorAll("button");
  const jump = buttons.length === 1 ? buttons[0] : null;
  const parts = [
    count?.parentElement,
    ...cue.querySelectorAll(":scope > strong, .sample-spacing"),
  ];
  const ids = jump?.getAttribute("aria-describedby")?.trim().split(/\s+/) ?? [];
  const description = parts.map((part, i) => {
    if (!ids[i] || !rendered(part)) return null;
    const refs = document.querySelectorAll("#" + CSS.escape(ids[i]));
    if (refs.length !== 1 || refs[0] !== part) return null;
    if (![...part.querySelectorAll("*")].every(rendered)) return null;
    return part.innerText;
  });
  return {
    count: rendered(count) ? count.innerText : null,
    label:
      rendered(jump) &&
      jump.matches(":enabled") &&
      !jump.closest('[aria-disabled="true"]') &&
      !jump.hasAttribute("aria-labelledby") &&
      (jump.getAttribute("aria-label") ?? jump.innerText) === jump.innerText
        ? jump.innerText
        : null,
    description: ids.length === parts.length ? description : null,
  };
}

function verifySampleMinute(state, minute, last) {
  // File order in the fixture is 00:17, 00:03, 00:03.
  const target = last ? "03" : "17";
  const count = last ? "此模式 2 次" : "此模式 1 次";
  const sample = `${minute ?? "global"} ${last ? "last" : "first"} sample minute`;
  assert.equal(state.count, count, sample + " count");
  assert.equal(state.label, "定位样本分钟", sample + " jump label");
  const description = [`样本分钟 1970-01-01 00:${target} · UTC · ${count}`];
  if (minute !== null) {
    description.push(
      minute === target
        ? "属于当前分钟"
        : `不在当前分钟（1970-01-01 00:${minute} UTC）· 样本分钟${last ? "早" : "晚"} 14 分钟`,
    );
  }
  assert.deepEqual(
    state.description,
    description,
    sample + " jump description",
  );
}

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

module.exports = {
  checkActivity,
  checkMinute,
  verifyMinute,
  readSampleMinute,
  verifySampleMinute,
};
