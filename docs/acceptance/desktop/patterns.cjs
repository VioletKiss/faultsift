const assert = require("node:assert/strict");
const { exercisePointer } = require("./pointer.cjs");

const cause = "java.net.SocketTimeoutException";
const primary = [
  "app.api.io.FaultException",
  "app.db.io.FaultException",
  "app.api.DispatchException",
  "app.db.DispatchException",
];
const logger = "orders." + "x".repeat(12000) + ".尾";
const frame = "\tat payments.Dispatcher.run(Dispatcher.java:38)\n";
const patternFixture = Buffer.from(
  primary
    .map(
      (name, i) =>
        `1970-01-01 00:0${i}:00,000 [main] ERROR ${logger} - 调用失败\n` +
        name +
        ": failed\n" +
        frame +
        (i < 2 ? "" : "Caused by: " + cause + ": timeout\n" + frame),
    )
    .join(""),
);
assert(patternFixture.length < 128 * 1024);

// The last event runs to EOF. Its identical logger also occurs in each of
// the other three events, so the text of the token alone cannot identify it.
const sample = patternFixture.lastIndexOf("1970-01-01 ");
const origin = patternFixture.lastIndexOf(logger);
const limit = origin + Buffer.byteLength(logger);
const end = patternFixture.length;

function verifyRows(rows, scoped) {
  const hints = [
    [["api.io.FaultException", primary[0]]],
    [["db.io.FaultException", primary[1]]],
    [
      ["主链最深原因 SocketTimeoutException", cause],
      ["主异常 api.DispatchException", primary[2]],
    ],
    [
      ["主链最深原因 SocketTimeoutException", cause],
      ["主异常 db.DispatchException", primary[3]],
    ],
  ];
  assert.equal(rows.length, scoped ? 1 : 4);
  let from = 0;
  for (const [index, row] of rows.entries()) {
    const offset = scoped ? origin : patternFixture.indexOf(logger, from);
    from = offset + 1;
    assert.equal(row.origin, "Logger 已截断 · 起始字节 " + offset);
    assert.equal(row.count, scoped ? "1 / 1" : "1");
    assert.deepEqual(
      row.hints,
      scoped ? [["SocketTimeoutException", cause]] : hints[index],
    );
    assert(row.fits, "visible labels fit the row");
  }
}

function readRows() {
  return [...document.querySelectorAll(".pattern")].map((row) => {
    const labels = [
      ...row.querySelectorAll(".exception-hint, .exception-primary"),
    ];
    return {
      origin: row.querySelector(".logger-origin")?.textContent,
      count: row.querySelector("b").textContent,
      hints: labels.map((el) => [el.innerText, el.title]),
      fits: [...labels, row.querySelector(".logger-origin")].every(
        (el) =>
          el &&
          el.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
          }) &&
          el.clientHeight > 0 &&
          el.clientWidth > 0 &&
          el.scrollWidth <= el.clientWidth + 1 &&
          el.scrollHeight <= el.clientHeight + 1,
      ),
    };
  });
}

function focusedLabelsVisible() {
  const row = document.querySelector(".pattern:focus");
  const pane = row.closest(".rows").getBoundingClientRect();
  const labels = row.querySelectorAll(
    ".logger-origin, .exception-hint, .exception-primary",
  );
  return (
    labels.length >= 2 &&
    [...labels].every((el) => {
      const box = el.getBoundingClientRect();
      return (
        box.top >= Math.max(0, pane.top) - 1 &&
        box.bottom <= Math.min(innerHeight, pane.bottom) + 1 &&
        box.left >= Math.max(0, pane.left) - 1 &&
        box.right <= Math.min(innerWidth, pane.right) + 1 &&
        el.contains(
          document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          ),
        )
      );
    })
  );
}

function readPage(tail) {
  const $ = (s) => document.querySelector(s);
  const source = $(".source-text");
  const mark = source.querySelector("mark");
  const log = mark.querySelector("[data-logger]");
  const edge = document.createRange();
  const at = tail ? log.lastChild.length - 1 : 0;
  const node = tail ? log.lastChild : log.firstChild;
  edge.setStart(node, at);
  edge.setEnd(node, at + 1);
  const box = edge.getBoundingClientRect();
  const pane = source.getBoundingClientRect();
  const hit = document.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  );
  return {
    sample: $(".sample-range").textContent,
    page: $(".source-toolbar .page-range").textContent,
    label: $(".logger-detail span").textContent,
    selected: [...document.querySelectorAll(".pattern")].map((row) =>
      row.getAttribute("aria-pressed"),
    ),
    focused: document.activeElement === source,
    visible:
      box.width > 0 &&
      box.height > 0 &&
      log.contains(hit) &&
      box.left >= Math.max(0, pane.left) - 1 &&
      box.right <= Math.min(innerWidth, pane.left + source.clientWidth) + 1 &&
      box.top >= Math.max(0, pane.top) - 1 &&
      box.bottom <= Math.min(innerHeight, pane.top + source.clientHeight) + 1,
    text: source.textContent,
    marked: mark.textContent,
    logger: log.textContent,
    classes: [...mark.querySelectorAll("[data-class]")].map((el) => [
      el.dataset.class,
      el.textContent,
    ]),
  };
}

function verifyPage(state, tail) {
  const start = tail ? sample + 8192 : sample;
  const stop = tail ? end : sample + 8192;
  const expected = patternFixture.toString("utf8", start, stop);
  assert.deepEqual(state.selected, ["false", "false", "false", "true"]);
  assert(state.sample.endsWith(`字节 [${sample}, ${end})`));
  assert.equal(state.page, `本段字节 [${start}, ${stop})`);
  assert.equal(state.label, `字节 [${origin}, ${limit})`);
  assert(
    state.focused && state.visible,
    "logger edge visible with source focus",
  );
  assert(
    state.text === expected && state.marked === expected,
    "exact sample page",
  );
  const clip = patternFixture.toString(
    "utf8",
    Math.max(origin, start),
    Math.min(limit, stop),
  );
  assert(state.logger === clip, "logger span");
  assert.deepEqual(
    state.classes,
    tail
      ? [
          ["primary", primary[3]],
          ["cause", cause],
        ]
      : [],
  );
}

async function exercisePatterns({
  evaluate,
  wait,
  send,
  enter,
  pressEnter,
  checks,
  resize,
}) {
  async function rows(name, scoped = false, point) {
    await wait(
      name,
      `document.querySelectorAll('.pattern').length === ${scoped ? 1 : 4}`,
    );
    verifyRows(await evaluate(`(${readRows})()`), scoped);
    assert.equal(
      await evaluate(
        "document.querySelector('.bucket[aria-pressed=true] time')?.textContent ?? null",
      ),
      scoped ? "1970-01-01 00:03" : null,
    );
    checks.push(point ? { name, point } : { name });
  }
  await rows("similar patterns");
  await evaluate("document.querySelector('.pattern').focus()");
  for (let n = 1; n <= 4; n++) {
    if (n > 1) {
      const key = {
        key: "ArrowDown",
        code: "ArrowDown",
        windowsVirtualKeyCode: 40,
      };
      send("Input.dispatchKeyEvent", { ...key, type: "rawKeyDown" });
      send("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
    }
    await wait(
      "focus pattern " + n,
      `!!document.querySelector('.pattern:nth-child(${n}):focus')`,
    );
    assert(
      await evaluate(`(${focusedLabelsVisible})()`),
      "visible labels in row " + n,
    );
    assert(
      await evaluate(
        "!document.querySelector('.pattern[aria-pressed=true], .source-text')",
      ),
    );
  }
  checks.push({ name: "move without selecting" });
  pressEnter();
  await wait(
    "wrapper sample",
    `document.querySelector('.sample-range')?.textContent.endsWith('字节 [${sample}, ${end})') && !!document.querySelector('.source-text mark [data-logger]')`,
  );
  for (const tail of [true, false]) {
    const name = tail ? "Logger 末尾" : "Logger 开头";
    await enter(".logger-detail button", name);
    await wait(
      name,
      "!!document.querySelector('.source-text:focus mark [data-logger]')",
    );
    verifyPage(await evaluate(`(${readPage})(${tail})`), tail);
    checks.push({ name, address: tail ? limit - 1 : origin });
  }
  await enter(".bucket", "00:03");
  await rows("compact scoped cause", true);
  await enter(".timeline header button", "全部时间");
  await rows("restore distinct wrappers");
  await exercisePointer({ evaluate, wait, send, pressEnter, rows, resize });
}

module.exports = { patternFixture, verifyRows, verifyPage, exercisePatterns };
