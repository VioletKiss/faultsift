const assert = require("node:assert/strict");
const { holdActivity } = require("./activity.cjs");
const { installInvoke } = require("./replacement.cjs");
const { inspectText } = require("./selection.cjs");

// The logger ends before the first sample's page boundary. The message
// starts just past it. Both fields contain a literal U+FFFD before damage.
const header = (minute, thread) =>
  `1970-01-01 00:${minute}:00,000 [${thread}] ERROR `;
const damaged = Buffer.concat([
  Buffer.from("orders.界\ufffd"),
  Buffer.from([0xff]),
  Buffer.from(" - 消息\ufffd"),
  Buffer.from([0xe2, 0x82]),
  Buffer.from("\r\n"),
]);
const first = Buffer.concat([
  Buffer.from(header("03", "t".repeat(8176 - header("03", "").length))),
  damaged,
]);
const literal = Buffer.from(header("03", "main") + damaged.toString("utf8"));
const previewFixture = Buffer.concat([
  first,
  literal,
  Buffer.from(header("17", "main")),
  damaged,
]);
const last = first.length + literal.length;
const offsets = { logger: 8189, message: 8202 };
assert.equal(first.length, 8206);
assert(previewFixture.length < 128 * 1024);

// The first control on page zero belongs to the thread, not the logger.
// In the message, U+061C straddles the nominal 8192-byte cut.
const directed = Buffer.concat([
  Buffer.from("Pay\0"),
  Buffer.from([0xff]),
  Buffer.from("\u202eX - 支付"),
  Buffer.from([0xe2, 0x82]),
  Buffer.from("\u061c\u200b\r\n"),
]);
const padding = 8171 - Buffer.byteLength(header("03", "\u2069"));
const directionFixture = Buffer.concat([
  Buffer.from(header("03", "\u2069" + "t".repeat(padding))),
  directed,
  Buffer.from(header("03", "tag") + "U+0000 - U+061C\r\n"),
  Buffer.from(header("17", "main")),
  directed,
]);
assert.equal(directionFixture.length, 8315);
const controls = {
  logger: { address: 8176, code: "U+202E" },
  message: { address: 8191, code: "U+061C" },
};
const specials = {
  logger: { address: 8174, code: "U+0000" },
  message: { address: 8193, code: "U+200B" },
};

const labels = { logger: "首个样本 Logger 预览", message: "首个样本消息预览" };
const notice = (field) =>
  labels[field] + "含无效 UTF-8 · 首个无效字节 " + offsets[field];

function verifyPreviewRows(rows) {
  assert.deepEqual(
    rows,
    [true, false].map((affected) => ({
      logger: "orders.界\ufffd\ufffd",
      message: "消息\ufffd\ufffd",
      loggerWarning: affected ? notice("logger") : null,
      messageWarning: affected ? notice("message") : null,
      count: affected ? "2" : "1",
      fits: true,
    })),
  );
}

function verifyPreviewDetails(details, affected) {
  for (const field of Object.keys(labels)) {
    assert.deepEqual(details[field], {
      warning: affected ? notice(field) : null,
      actions: affected ? ["定位无效字节 · " + labels[field]] : [],
      fits: true,
    });
  }
}

function verifyActions(actions, affected, characters, label) {
  for (const [field, { code, address }] of Object.entries(characters)) {
    const expected = {
      name: label + " · " + labels[field] + " · " + code,
      text: label + " " + code,
      title: "在十六进制中查看字节 " + address,
      ready: true,
    };
    assert.deepEqual(
      actions[field],
      affected ? [expected] : [],
      field + " " + label,
    );
  }
}

function verifyDirectionActions(actions, affected) {
  verifyActions(actions, affected, controls, "定位方向控制符");
}

function verifySpecialActions(actions, affected) {
  verifyActions(actions, affected, specials, "定位特殊字符");
}

function verifyJump(state, field, input, address, split, sampleEnd) {
  const start = address < split ? 0 : split;
  const end = start === 0 ? split : input.length;
  const hex = (stop) =>
    input.subarray(start, stop).toString("hex").match(/../g).join(" ");
  assert.equal(state.sample, "first");
  assert.equal(state.minute, "1970-01-01 00:17");
  assert.equal(state.selected, true);
  assert.equal(state.sampleRange, "字节 [0, " + sampleEnd + ")");
  assert.equal(state.page, "本段字节 [" + start + ", " + end + ")");
  assert.equal(state.address, String(address));
  assert.equal(state.field, field);
  assert.deepEqual(state.lineContexts, []);
  assert.equal(state.focused, true);
  assert.equal(state.visible, true);
  assert.deepEqual(state.targets, [
    {
      offset: (address - start) * 3,
      byte: input.toString("hex", address, address + 1),
    },
  ]);
  assert(state.hex === hex(end), "exact hex page");
  assert(state.marked === hex(Math.min(end, sampleEnd)), "sample bytes");
}

function verifyPreviewJump(state, field) {
  verifyJump(state, field, previewFixture, offsets[field], 8192, first.length);
  assert.equal(state.draft, String(offsets[field]));
}

function verifyControlJump(state, field, address, draft) {
  verifyJump(state, field, directionFixture, address, 8191, 8198);
  assert.equal(state.draft, draft, "byte offset draft");
  assert.equal(
    state.notice,
    field === "logger"
      ? "本段首个方向控制符 U+2069 · 字节 25 · 样本内"
      : "本段首个方向控制符 U+061C · 字节 8191 · 样本内",
  );
}

function verifyDirectionJump(
  state,
  field,
  draft = String(controls[field].address),
) {
  verifyControlJump(state, field, controls[field].address, draft);
  assert.equal(
    state.unit,
    field === "logger" ? "U+202E · 第 1/3 字节" : "U+061C · 第 1/2 字节",
  );
}

function verifySpecialJump(state, field) {
  const { address } = specials[field];
  verifyControlJump(state, field, address, String(address));
  const nul = field === "logger";
  assert.equal(state.unit, nul ? undefined : "U+200B · 第 1/3 字节");
  assert.deepEqual(state.feedback, {
    invalid: "false",
    error: null,
    linked: false,
    described: false,
    visible: true,
    value: nul ? "0x00 · 十进制 0 · NUL" : "0xe2 · 十进制 226 · 非 ASCII 字节",
    range: null,
    membership: null,
  });
}

function verifySpecialReads(calls, field) {
  const id = calls[0]?.id;
  assert.equal(typeof id, "string");
  assert.match(id, /^[1-9]\d*$/);
  const lookup = (offset) => ({
    cmd: "source_at_byte",
    id,
    index: 0,
    sample: "first",
    offset,
  });
  const expected = [
    { cmd: "source_page", id, index: 0, sample: "last", page: 0 },
    lookup("8174"),
  ];
  if (field === "message") expected.push(lookup("8193"));
  assert.deepEqual(calls, expected);
}

function verifyLoggerReadout(state, step) {
  const rejected = step === "resume";
  const selected = step !== "repeat";
  verifyDirectionJump(state, "logger", rejected ? "00" : "8176");
  assert.deepEqual(
    state.feedback,
    {
      invalid: String(rejected),
      error: rejected ? "请输入 0 到 8314 之间的整数，不含前导零" : null,
      linked: rejected,
      described: rejected,
      visible: true,
      value: "0xe2 · 十进制 226 · 非 ASCII 字节",
      range: selected ? "原文选区 [8176, 8180) · 4 字节" : null,
      membership: selected ? "选区全在样本内" : null,
    },
    step + " byte readout",
  );
}

// Runs in the WebView. Inspect the real buttons and text without replacing IPC.
function readPreviews(details) {
  const fits = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !el.closest('[aria-hidden="true"]') &&
    el.clientWidth > 0 &&
    el.clientHeight > 0 &&
    el.scrollWidth <= el.clientWidth + 1 &&
    el.scrollHeight <= el.clientHeight + 1;
  if (!details) {
    return [...document.querySelectorAll(".pattern")].map((row) => ({
      logger: row.querySelector("strong").textContent,
      message: row.querySelector("small").textContent,
      loggerWarning: row.querySelector(".logger-invalid")?.textContent ?? null,
      messageWarning:
        row.querySelector(".message-invalid")?.textContent ?? null,
      count: row.querySelector("b").textContent,
      fits:
        !row.querySelector("button") &&
        [...row.querySelectorAll("strong, span > small")].every(fits),
    }));
  }
  function field(name) {
    const section = document.querySelector("." + name + "-detail");
    const warning = section.querySelector("." + name + "-invalid");
    const all = [...section.querySelectorAll("button")];
    if (details === "direction" || details === "special") {
      const kind = details === "direction" ? "方向控制符" : "特殊字符";
      return all
        .filter(
          (b) => b.textContent.includes(kind) || b.ariaLabel?.includes(kind),
        )
        .map((b) => ({
          name: b.getAttribute("aria-label"),
          text: b.textContent,
          title: b.title,
          ready:
            fits(b) &&
            b.tabIndex === 0 &&
            !b.disabled &&
            b.getAttribute("aria-disabled") !== "true",
        }));
    }
    const buttons = all.filter(
      (b) =>
        b.textContent === "定位无效字节" ||
        b.ariaLabel?.includes("定位无效字节"),
    );
    return {
      warning: warning?.textContent ?? null,
      actions: buttons.map((b) => b.getAttribute("aria-label")),
      fits:
        (!warning || fits(warning)) &&
        buttons.every(
          (b) =>
            fits(b) &&
            b.textContent === "定位无效字节" &&
            b.tabIndex === 0 &&
            !b.disabled &&
            b.getAttribute("aria-disabled") !== "true",
        ),
    };
  }
  return { logger: field("logger"), message: field("message") };
}

function readJump() {
  const $ = (s) => document.querySelector(s);
  const source = $(".source-text");
  const targets = [...source.querySelectorAll("[data-byte-target]")];
  const target = targets[0];
  const box = target.getBoundingClientRect();
  const pane = source.getBoundingClientRect();
  const hit = document.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  );
  const input = $(".byte-jump input");
  const status = $(".byte-jump [role=status]");
  const alert = $(".byte-jump [role=alert]");
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return (
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      r.width > 0 &&
      r.height > 0 &&
      r.left >= -0.5 &&
      r.top >= -0.5 &&
      r.right <= innerWidth + 0.5 &&
      r.bottom <= innerHeight + 0.5 &&
      el.contains(
        document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
      )
    );
  };
  return {
    draft: input.value,
    feedback: {
      invalid: input.getAttribute("aria-invalid"),
      error: alert?.textContent ?? null,
      linked:
        !!alert?.id && input.getAttribute("aria-describedby") === alert.id,
      described: input.hasAttribute("aria-describedby"),
      visible: visible(status) && [...status.children].every(visible),
      value: status.querySelector(".byte-value")?.textContent,
      range: status.querySelector(".selection-range")?.textContent ?? null,
      membership:
        status.querySelector(".selection-membership")?.textContent ?? null,
    },
    notice: $(".direction-notice > span")?.textContent,
    unit: status.querySelector(".byte-unit")?.textContent,
    lineContexts: [...status.querySelectorAll(".byte-line")].map((el) => ({
      text: el.textContent,
      visible: visible(el) && !el.closest('[aria-hidden="true"]'),
    })),
    sample:
      $('.segmented[aria-label="全文件样本"] [aria-pressed=true]')
        ?.textContent === "首个样本"
        ? "first"
        : "last",
    minute: $(".bucket[aria-pressed=true] time")?.textContent,
    selected:
      document.querySelectorAll(".pattern").length === 1 &&
      $(".pattern[aria-pressed=true] b")?.textContent === "1 / 2",
    sampleRange: $(".sample-range").textContent.split(" · ").pop(),
    page: $(".source-toolbar .page-range").textContent,
    address:
      status
        .querySelector(".byte-address")
        ?.textContent.match(/^字节 ([0-9]+) · 样本内$/)?.[1] ?? null,
    field: target.closest("mark [data-logger]")
      ? "logger"
      : target.closest("mark [data-message]")
        ? "message"
        : null,
    focused: document.activeElement === source,
    visible:
      target.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true,
      }) &&
      box.width > 0 &&
      box.height > 0 &&
      target.contains(hit) &&
      box.top >= Math.max(0, pane.top) - 1 &&
      box.bottom <= Math.min(innerHeight, pane.top + source.clientHeight) + 1 &&
      box.left >= Math.max(0, pane.left) - 1 &&
      box.right <= Math.min(innerWidth, pane.left + source.clientWidth) + 1,
    hex: source.textContent,
    marked: source.querySelector("mark").textContent,
    targets: targets.map((node) => {
      const range = document.createRange();
      range.setStart(source, 0);
      range.setEndBefore(node);
      return { offset: range.toString().length, byte: node.textContent };
    }),
  };
}

async function exerciseReadout({
  evaluate,
  wait,
  enter,
  send,
  pressEnter,
  checks,
}) {
  async function rejectDraft() {
    const input = "document.querySelector('.byte-jump input')";
    await evaluate(input + ".focus(); " + input + ".select()");
    send("Input.insertText", { text: "00" });
    await wait("edited offset", input + ".value==='00'");
    pressEnter();
    await wait(
      "rejected offset",
      "!!document.querySelector('.byte-jump input[aria-invalid=true]:focus') && !!document.querySelector('.byte-jump [role=alert]')",
    );
  }
  async function check(step) {
    const name = "byte readout " + step;
    await wait(
      name,
      "!!document.querySelector('.source-text:focus [data-byte-target]')",
    );
    verifyLoggerReadout(await evaluate("(" + readJump + ")()"), step);
    checks.push({ name, address: controls.logger.address });
  }
  await rejectDraft();
  await enter(".logger-detail button", "定位方向控制符 U+202E");
  await check("repeat");

  await enter(".source-toolbar button", "十六进制");
  await wait(
    "logger text",
    "!!document.querySelector('.source-toolbar button[aria-pressed=false]')",
  );
  const from = directionFixture.toString("utf8", 0, 8176).length;
  const selection = await evaluate(`(${inspectText})(${from}, 2, false)`);
  assert.equal(selection.text, "\u202eX");
  assert(selection.focused && selection.anchored);
  for (const type of ["rawKeyDown", "keyUp"])
    send("Input.dispatchKeyEvent", {
      type,
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
      modifiers: 2,
    });
  await check("selection");
  await rejectDraft();
  await enter(".reader-title button", "跳到标记");
  await check("resume");
}

async function exercisePreviews({
  evaluate,
  wait,
  enter,
  send,
  pressEnter,
  checks,
  pickDirections,
}) {
  async function sample(start, end, isLast = false) {
    await wait(
      "sample " + start,
      `document.querySelector('.sample-range')?.textContent.endsWith('字节 [${start}, ${end})')`,
    );
    assert.deepEqual(
      await evaluate(
        `[...document.querySelectorAll('.segmented[aria-label=全文件样本] [aria-pressed=true]')].map(b => b.textContent)`,
      ),
      [isLast ? "末个样本" : "首个样本"],
    );
  }
  await wait(
    "preview rows",
    "document.querySelectorAll('.pattern').length===2",
  );
  verifyPreviewRows(await evaluate("(" + readPreviews + ")(false)"));
  checks.push({ name: "preview rows" });
  await enter(".pattern:nth-child(2)", "orders.");
  await sample(first.length, last);
  verifyPreviewDetails(await evaluate("(" + readPreviews + ")(true)"), false);
  checks.push({ name: "preview literal" });
  await enter(".bucket", "00:17");
  await wait(
    "scoped preview",
    "document.querySelector('.pattern b')?.textContent==='1 / 2'",
  );
  await enter(".pattern", "orders.");
  await sample(0, first.length);
  verifyPreviewDetails(await evaluate("(" + readPreviews + ")(true)"), true);
  await enter(".segmented[aria-label=全文件样本] button", "末个样本");
  await sample(last, previewFixture.length, true);
  verifyPreviewDetails(await evaluate("(" + readPreviews + ")(true)"), true);
  checks.push({ name: "preview last" });
  async function jump(field, address, label, name, verify) {
    await enter("." + field + "-detail button", label);
    await wait(
      name,
      `!!document.querySelector('.source-text:focus [data-byte-target]') && document.querySelector('.byte-jump input')?.value==='${address}'`,
    );
    await verify(await evaluate("(" + readJump + ")()"), field);
    checks.push({ name, address });
  }
  for (const field of Object.keys(labels)) {
    await jump(
      field,
      offsets[field],
      "定位无效字节",
      "preview " + field,
      verifyPreviewJump,
    );
  }

  await pickDirections();
  async function actions(affected) {
    verifyDirectionActions(
      await evaluate("(" + readPreviews + ")('direction')"),
      affected,
    );
    verifySpecialActions(
      await evaluate("(" + readPreviews + ")('special')"),
      affected,
    );
  }
  await enter(".pattern:nth-child(2)", "U+0000");
  await sample(8198, 8251);
  await actions(false);
  checks.push({ name: "direction preview literal" });
  await enter(".bucket", "00:17");
  await wait(
    "scoped direction preview",
    "document.querySelector('.pattern b')?.textContent==='1 / 2'",
  );
  await enter(".pattern", "Pay");
  await sample(0, 8198);
  await actions(true);
  await enter(".segmented[aria-label=全文件样本] button", "末个样本");
  await sample(8251, directionFixture.length, true);
  await actions(true);
  checks.push({ name: "direction preview last" });
  for (const [field, { address, code }] of Object.entries(controls)) {
    await jump(
      field,
      address,
      "定位方向控制符 " + code,
      "direction preview " + field,
      verifyDirectionJump,
    );
    if (field === "logger")
      await exerciseReadout({
        evaluate,
        wait,
        enter,
        send,
        pressEnter,
        checks,
      });
  }

  // The pattern is already active. Only the switch to Last and two
  // cross-page byte lookups should reach the existing source bridge.
  assert(
    await evaluate(
      `!!(window.specialReads = (${holdActivity})(window, ${installInvoke}))`,
    ),
  );
  try {
    await enter(".segmented[aria-label=全文件样本] button", "末个样本");
    await sample(8251, directionFixture.length, true);
    for (const [field, { address, code }] of Object.entries(specials)) {
      for (const suffix of ["", " repeat"]) {
        await jump(
          field,
          address,
          "定位特殊字符 " + code,
          "special preview " + field + suffix,
          async (state) => {
            verifySpecialJump(state, field);
            verifySpecialReads(await evaluate("specialReads.calls"), field);
          },
        );
      }
    }
    return await evaluate("specialReads.calls[0].id");
  } finally {
    assert(
      await evaluate("specialReads.restore() && delete window.specialReads"),
      "restore preview bridge",
    );
  }
}

module.exports = {
  readJump,
  directionFixture,
  verifyDirectionActions,
  verifyControlJump,
  verifyDirectionJump,
  verifySpecialActions,
  verifySpecialJump,
  verifySpecialReads,
  verifyLoggerReadout,
  previewFixture,
  verifyPreviewRows,
  verifyPreviewDetails,
  verifyPreviewJump,
  exercisePreviews,
};
