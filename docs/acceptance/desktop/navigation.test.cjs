const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { probePort, connect } = require("../v0.1.0/run_desktop.cjs");
const { runIsolated } = require("./run_navigation.cjs");
const {
  frequencyFixture,
  verifyPreview,
  verifySplit,
  verifyGlobal,
  verifyActivityReturn,
  verifyLocated,
} = require("./frequency.cjs");
const {
  breakFixture,
  verifyBreakByte,
  verifyBlank,
  verifyPlainMode,
} = require("./breaks.cjs");
const { verifyDrag } = require("./drag.cjs");
const { verifyEdit, watchEditKeys } = require("./edits.cjs");
const { verifyFeedback, visible } = require("./feedback.cjs");
const { patternFixture, verifyRows, verifyPage } = require("./patterns.cjs");
const {
  classFixture,
  verifyOrigins,
  verifyClassEdge,
} = require("./classes.cjs");
const {
  directionFixture,
  verifyDirectionActions,
  verifyDirectionJump,
  verifySpecialActions,
  verifySpecialJump,
  verifySpecialReads,
  verifyLoggerReadout,
  previewFixture,
  verifyPreviewRows,
  verifyPreviewDetails,
  verifyPreviewJump,
} = require("./preview.cjs");
const { verifyPointer } = require("./pointer.cjs");
const { verifyReaderKey } = require("./reader.cjs");
const { holdPages, verifyCalls, verifyPending } = require("./paging.cjs");
const { holdPeak, verifyPeakCalls } = require("./peaks.cjs");
const { faultSource, verifySourceCalls } = require("./source.cjs");
const { faultEdges, verifyEdgeCalls } = require("./edges.cjs");
const {
  faultReplies,
  verifyCalls: verifyReplyCalls,
} = require("./replies.cjs");
const { holdActivity } = require("./activity.cjs");
const { interruptOpens, verifyOpenFailure } = require("./retry.cjs");
const {
  loseSessionReplies,
  verifyPause,
  visibleStatus,
} = require("./session.cjs");
const {
  checkActivity,
  verifyMinute,
  verifySampleMinute,
} = require("./minutes.cjs");
const {
  selectionCase,
  verifyHexSelection,
  verifyPosition,
  verifyRange,
  verifyReader,
  verifyReturn,
} = require("./selection.cjs");
const {
  installInvoke,
  controlReplacement,
  verifyProgress,
  verifyInspection,
  verifyRestored,
} = require("./replacement.cjs");
const {
  fixture,
  expectedPage,
  recordInput,
  verifyByte,
  verifyClass,
  verifyContinuations,
  verifyNotices,
  verifyRead,
  verifyResize,
  verifyRowResize,
  verifyTransfer,
} = require("./navigation.cjs");

function scratch(t) {
  const prefix = path.join(os.tmpdir(), "faultsift-nav-");
  const dir = fs.mkdtempDisposableSync(prefix);
  assert(dir.path.startsWith(prefix));
  t.after(() => dir.remove());
  return dir.path;
}

test("the fixture is small and spans multiple nominal source pages", () => {
  assert(Buffer.isBuffer(fixture));
  assert(fixture.length > 8192 && fixture.length < 128 * 1024);
});

test("the break sample keeps distinct raw positions and complete visible readouts", () => {
  assert.equal(breakFixture.length, 7204);
  assert.equal(breakFixture.indexOf("\u200e"), 69);
  assert.equal(breakFixture.indexOf("\r\n\r\n"), 5400);
  assert.equal(breakFixture.toString("utf8", 5399, 5405), "a\r\n\r\nb");
  assert.equal(
    breakFixture.toString("utf8", 5404),
    "b".repeat(1024) + " ".repeat(512) + "\n" + "\t".repeat(263),
  );
  const page = breakFixture.toString("hex").match(/../g).join(" ");
  const cr = { text: "CRLF 行尾 · 第 1/2 字节", visible: true };
  const lf = { text: "CRLF 行尾 · 第 2/2 字节", visible: true };
  for (const [address, byte, value, unit, line] of [
    [0, "31", "0x31 · 十进制 49 · ASCII “1”"],
    [69, "e2", "0xe2 · 十进制 226 · 非 ASCII 字节", "U+200E · 第 1/3 字节"],
    [70, "80", "0x80 · 十进制 128 · 非 ASCII 字节", "U+200E · 第 2/3 字节"],
    [5402, "0d", "0x0d · 十进制 13 · CR（回车）", undefined, cr],
    [5403, "0a", "0x0a · 十进制 10 · LF（换行）", undefined, lf],
  ]) {
    const feedback = { visible: true, value, range: null, membership: null };
    const state = {
      unit,
      lineContexts: line ? [line] : [],
      address: String(address),
      draft: String(address),
      sample: "first",
      sampleRange: "字节 [0, 7204)",
      page: "本段字节 [0, 7204)",
      hex: page,
      marked: page,
      targets: [{ offset: address * 3, byte }],
      focused: true,
      visible: true,
      feedback,
    };
    verifyBreakByte(state, address);
    if (unit) {
      for (const key of ["range", "membership"])
        assert.throws(
          () =>
            verifyBreakByte(
              { ...state, feedback: { ...feedback, [key]: "stale" } },
              address,
            ),
          assert.AssertionError,
        );
    }
    for (const change of [
      { unit: "U+200E · 第 3/3 字节" },
      { lineContexts: [line === cr ? lf : cr] },
      ...(line
        ? [
            { lineContexts: [] },
            { lineContexts: [line, line] },
            { lineContexts: [{ ...line, visible: false }] },
          ]
        : []),
      { feedback: { ...feedback, visible: false } },
      { feedback: { ...feedback, value: "0x00" } },
      { draft: "00" },
      { address: String(address + 1) },
      { focused: false },
      { visible: false },
      { targets: [{ offset: address * 3 - 3, byte }] },
      { targets: [...state.targets, ...state.targets] },
      { marked: page.slice(3) },
      { hex: page.slice(3) },
      { sampleRange: "字节 [0, 7203)" },
    ])
      assert.throws(
        () => verifyBreakByte({ ...state, ...change }, address),
        assert.AssertionError,
      );
  }
});

test("a trusted drag across annotations must persist until the intended button click", () => {
  for (const backward of [true, false]) {
    const start = backward ? "message" : "logger";
    const end = backward ? "logger" : "message";
    const state = {
      start,
      moved: true,
      end,
      button: backward ? "mode" : "direction",
      trusted: true,
      ranges: 1,
      length: 12,
      anchor: start,
      focus: end,
    };
    verifyDrag(state, backward);
    for (const change of [
      { start: end },
      { moved: false },
      { end: start },
      { button: backward ? "direction" : "mode" },
      { trusted: false },
      { ranges: 0 },
      { ranges: 2 },
      { length: 0 },
      { anchor: end },
      { focus: start },
    ])
      assert.throws(
        () => verifyDrag({ ...state, ...change }, backward),
        assert.AssertionError,
      );
  }
});

test("a plain mode switch cannot carry a native selection or a new marker", () => {
  for (const isHex of [false, true]) {
    const text = isHex
      ? breakFixture.toString("hex").match(/../g).join(" ")
      : breakFixture.toString("utf8");
    const state = {
      text,
      marked: text,
      pressed: String(isHex),
      focused: true,
      collapsed: true,
      draft: "",
      feedback: false,
    };
    verifyPlainMode(state, isHex);
    for (const change of [
      { text: text.slice(1) },
      { marked: text.slice(1) },
      { pressed: String(!isHex) },
      { focused: false },
      { collapsed: false },
      { draft: "37" },
      { feedback: true },
    ])
      assert.throws(
        () => verifyPlainMode({ ...state, ...change }, isHex),
        assert.AssertionError,
      );
  }
});

test("the global and scoped origins distinguish two identical class previews", () => {
  assert.equal(classFixture.length, 17031);
  assert.equal(classFixture.indexOf("app.T"), 68);
  assert.equal(classFixture.indexOf("app.T", 69), 5745);
  assert(
    classFixture.subarray(68, 3067).equals(classFixture.subarray(5745, 8744)),
  );
  assert.equal(classFixture.toString("ascii", 3067, 3069), "X:");
  assert.equal(classFixture.toString("ascii", 8744, 8746), "Y:");
  assert.equal(classFixture.indexOf("1970-01-01 00:17"), 11354);
  const rows = [68, 5745].map((offset, i) => ({
    label: "首个样本类名预览已截断 · 主异常起始字节 " + offset,
    hint: "SocketTimeoutException",
    count: i ? "2" : "1",
    fits: true,
  }));
  verifyOrigins(rows, false);
  const scoped = { ...rows[1], count: "1 / 2" };
  verifyOrigins([scoped], true);
  assert.throws(() => verifyOrigins([rows[0], rows[0]], false));
  for (const patch of [
    { fits: false },
    { count: "1" },
    { label: rows[0].label },
    { hint: "Timeout" },
  ])
    assert.throws(() => verifyOrigins([{ ...scoped, ...patch }], true));
});

test("the class end stays on the first occurrence through reflow and late activity", () => {
  const wide = {
    size: [1050, 680],
    visible: true,
    focused: true,
    retained: true,
    selected: "1 / 2",
    minute: "1970-01-01 00:17",
    sample: "首个样本",
    range: "字节 [5677, 11354)",
    text: classFixture.toString("utf8", 5677, 5677 + 8192),
    mark: classFixture.toString("utf8", 5677, 11354),
    primary: classFixture.toString("ascii", 5745, 8745),
    letter: "Y",
    top: 656,
    scroll: 260,
    height: 1700,
    activity: 30,
    ready: false,
    calls: [
      { cmd: "pattern_activity", id: "1", index: 1 },
      ...["first", "last", "first"].map((sample) => ({
        cmd: "source_page",
        id: "1",
        index: 1,
        sample,
        page: 0,
      })),
    ],
  };
  const compact = {
    ...wide,
    size: [660, 520],
    height: 2450,
    top: 498,
    scroll: 529,
  };
  const ready = { ...compact, top: 499, activity: 52, ready: true };
  verifyClassEdge(wide);
  verifyClassEdge(compact, wide);
  verifyClassEdge(ready, wide, compact);
  for (const patch of [
    { retained: false },
    { visible: false },
    { focused: false },
    { selected: "2" },
    { minute: "1970-01-01 00:03" },
    { range: "字节 [11354, 17031)" },
    { sample: "末个样本" },
    { primary: wide.primary.slice(0, -1) + "X" },
    { letter: "X" },
    { mark: wide.mark.slice(1) },
    { text: "x" + wide.text },
    { height: wide.height },
    { calls: [...wide.calls, wide.calls[1]] },
    { calls: wide.calls.toReversed() },
    { ready: true },
  ])
    assert.throws(() => verifyClassEdge({ ...compact, ...patch }, wide), {
      code: "ERR_ASSERTION",
    });
  for (const patch of [
    { top: 520 },
    { scroll: 0 },
    { activity: 30 },
    { ready: false },
  ])
    assert.throws(
      () => verifyClassEdge({ ...ready, ...patch }, wide, compact),
      { code: "ERR_ASSERTION" },
    );
});

test("the Logback fixture keeps four equal previews and two different wrappers", () => {
  assert.equal(patternFixture.length, 48782);
  const origins = [37, 12183, 24328, 36574];
  for (const offset of origins) {
    assert.equal(patternFixture.indexOf("orders.", offset), offset);
    assert(
      patternFixture
        .subarray(offset, offset + 12011)
        .equals(patternFixture.subarray(37, 12048)),
    );
  }
  assert.equal(patternFixture.toString("utf8", 48582, 48585), "尾");
  assert.equal(patternFixture.lastIndexOf("1970-01-01 "), 36537);
  assert.equal(patternFixture.indexOf("app.api.DispatchException"), 36355);
  assert.equal(patternFixture.indexOf("app.db.DispatchException"), 48601);
});

test("the first preview has malformed bytes on both sides of the page boundary", () => {
  assert.equal(previewFixture.length, 8343);
  const damaged = previewFixture.subarray(8176, 8206);
  assert.equal(
    damaged.toString("hex"),
    "6f72646572732ee7958cefbfbdff202d20e6b688e681afefbfbde2820d0a",
  );
  const literal = "orders.界\ufffd\ufffd - 消息\ufffd\ufffd\r\n";
  assert.equal(damaged.toString(), literal);
  assert.equal(previewFixture.toString("utf8", 8243, 8276), literal);
  assert.equal(previewFixture.indexOf("1970-01-01 00:17:"), 8276);
  assert(previewFixture.subarray(8313).equals(damaged));
});

test("only the malformed preview has field-specific warnings and jump actions", () => {
  const loggerWarning = "首个样本 Logger 预览含无效 UTF-8 · 首个无效字节 8189";
  const messageWarning = "首个样本消息预览含无效 UTF-8 · 首个无效字节 8202";
  const literal = {
    logger: "orders.界\ufffd\ufffd",
    message: "消息\ufffd\ufffd",
    loggerWarning: null,
    messageWarning: null,
    count: "1",
    fits: true,
  };
  const affected = { ...literal, count: "2", loggerWarning, messageWarning };
  verifyPreviewRows([affected, literal]);
  const detail = (warning, action) => ({
    warning,
    actions: [action],
    fits: true,
  });
  const details = {
    logger: detail(loggerWarning, "定位无效字节 · 首个样本 Logger 预览"),
    message: detail(messageWarning, "定位无效字节 · 首个样本消息预览"),
  };
  const clean = { warning: null, actions: [], fits: true };
  const plain = { logger: clean, message: clean };
  verifyPreviewDetails(details, true);
  verifyPreviewDetails(plain, false);
  for (const field of ["logger", "message"]) {
    const key = field + "Warning";
    const other = details[field === "logger" ? "message" : "logger"];
    const current = details[field];
    for (const rows of [
      [{ ...affected, [key]: null }, literal],
      [{ ...affected, [key]: other.warning }, literal],
      [affected, { ...literal, [key]: current.warning }],
      [affected, { ...literal, [field]: literal[field].slice(0, -1) }],
    ])
      assert.throws(() => verifyPreviewRows(rows), assert.AssertionError);
    for (const change of [
      { warning: null },
      { warning: other.warning },
      { actions: [] },
      { actions: other.actions },
      { fits: false },
    ]) {
      const wrong = { ...details, [field]: { ...current, ...change } };
      assert.throws(() => verifyPreviewDetails(wrong, true));
    }
    const stale = { ...clean, actions: current.actions };
    assert.throws(() =>
      verifyPreviewDetails({ ...plain, [field]: stale }, false),
    );
  }
});

test("preview jumps require the first sample and a visible, focused byte on the correct page", () => {
  const hex = (from, to) =>
    previewFixture.toString("hex", from, to).match(/../g).join(" ");
  for (const [field, address, from, to, offset, byte] of [
    ["logger", "8189", 0, 8192, 8189 * 3, "ff"],
    ["message", "8202", 8192, previewFixture.length, 30, "e2"],
  ]) {
    const target = { offset, byte };
    const state = {
      sample: "first",
      minute: "1970-01-01 00:17",
      selected: true,
      page: `本段字节 [${from}, ${to})`,
      sampleRange: "字节 [0, 8206)",
      lineContexts: [],
      address,
      draft: address,
      field,
      focused: true,
      visible: true,
      hex: hex(from, to),
      marked: hex(from, Math.min(to, 8206)),
      targets: [target],
    };
    const check = (change) => verifyPreviewJump({ ...state, ...change }, field);
    check({});
    for (const change of [
      { sample: "last" },
      { minute: "1970-01-01 00:03" },
      { selected: false },
      { page: `本段字节 [${from}, ${to - 1})` },
      { sampleRange: "字节 [0, 8205)" },
      { lineContexts: [{ text: "单独 LF · 行尾", visible: true }] },
      { address: String(Number(address) + 1) },
      { draft: "00" },
      { field: field === "logger" ? "message" : "logger" },
      { focused: false },
      { visible: false },
      { hex: state.hex.slice(3) },
      { marked: state.marked.slice(3) },
      { targets: [] },
      { targets: [target, target] },
      { targets: [{ offset: offset + 3, byte }] },
      { targets: [{ offset, byte: "82" }] },
    ])
      assert.throws(() => check(change), assert.AssertionError);
  }
});

test("direction controls follow damaged bytes and straddle the nominal page boundary", () => {
  assert.equal(directionFixture.length, 8315);
  assert.equal(directionFixture.indexOf("\u2069"), 25);
  assert.equal(directionFixture.indexOf(0), 8174);
  assert.equal(directionFixture.indexOf("\u202e"), 8176);
  assert.equal(directionFixture.indexOf("\u061c"), 8191);
  assert.equal(directionFixture.indexOf("\u200b"), 8193);
  const fields = directionFixture.subarray(8171, 8198);
  assert.equal(
    fields.toString("hex"),
    "50617900ffe280ae58202d20e694afe4bb98e282d89ce2808b0d0a",
  );
  assert.equal(
    directionFixture.toString("utf8", 8198, 8251),
    "1970-01-01 00:03:00,000 [tag] ERROR U+0000 - U+061C\r\n",
  );
  assert.equal(directionFixture.indexOf("1970-01-01 00:17:"), 8251);
  assert(directionFixture.subarray(8288).equals(fields));
});

test("only real direction controls have one usable action per field in the first sample", () => {
  const logger = {
    name: "定位方向控制符 · 首个样本 Logger 预览 · U+202E",
    text: "定位方向控制符 U+202E",
    title: "在十六进制中查看字节 8176",
    ready: true,
  };
  const message = {
    name: "定位方向控制符 · 首个样本消息预览 · U+061C",
    text: "定位方向控制符 U+061C",
    title: "在十六进制中查看字节 8191",
    ready: true,
  };
  checkPreviewActions(verifyDirectionActions, logger, message);
});

test("only actual special characters have one usable action per preview field", () => {
  const logger = {
    name: "定位特殊字符 · 首个样本 Logger 预览 · U+0000",
    text: "定位特殊字符 U+0000",
    title: "在十六进制中查看字节 8174",
    ready: true,
  };
  const message = {
    name: "定位特殊字符 · 首个样本消息预览 · U+200B",
    text: "定位特殊字符 U+200B",
    title: "在十六进制中查看字节 8193",
    ready: true,
  };
  checkPreviewActions(verifySpecialActions, logger, message);
});

function checkPreviewActions(verify, logger, message) {
  const actions = { logger: [logger], message: [message] };
  const literal = { logger: [], message: [] };
  verify(literal, false);
  verify(actions, true);
  for (const [field, current, other] of [
    ["logger", logger, message],
    ["message", message, logger],
  ]) {
    const stale = { ...literal, [field]: [current] };
    assert.throws(() => verify(stale, false), assert.AssertionError);
    for (const buttons of [
      [],
      [current, current],
      [{ ...current, name: other.name }],
      [{ ...current, text: other.text }],
      [{ ...current, title: other.title }],
      [{ ...current, ready: false }],
    ]) {
      const wrong = { ...actions, [field]: buttons };
      assert.throws(() => verify(wrong, true), assert.AssertionError);
    }
  }
}

function directionJumpStates() {
  const hex = (start, end) =>
    directionFixture.toString("hex", start, end).match(/../g).join(" ");
  const common = {
    sample: "first",
    minute: "1970-01-01 00:17",
    selected: true,
    sampleRange: "字节 [0, 8198)",
    lineContexts: [],
    focused: true,
    visible: true,
  };
  return [
    {
      ...common,
      field: "logger",
      page: "本段字节 [0, 8191)",
      address: "8176",
      draft: "8176",
      hex: hex(0, 8191),
      marked: hex(0, 8191),
      targets: [{ offset: 8176 * 3, byte: "e2" }],
      notice: "本段首个方向控制符 U+2069 · 字节 25 · 样本内",
      unit: "U+202E · 第 1/3 字节",
    },
    {
      ...common,
      field: "message",
      page: "本段字节 [8191, 8315)",
      address: "8191",
      draft: "8191",
      hex: hex(8191, 8315),
      marked: hex(8191, 8198),
      targets: [{ offset: 0, byte: "d8" }],
      notice: "本段首个方向控制符 U+061C · 字节 8191 · 样本内",
      unit: "U+061C · 第 1/2 字节",
    },
  ];
}

test("direction jumps distinguish the field target from the first control on the aligned page", () => {
  for (const state of directionJumpStates()) {
    const logger = state.field === "logger";
    const check = (change) =>
      verifyDirectionJump({ ...state, ...change }, state.field);
    check({});
    for (const change of [
      { sample: "last" },
      { minute: "1970-01-01 00:03" },
      { selected: false },
      { sampleRange: "字节 [8251, 8315)" },
      { page: state.page.replace("8191", "8192") },
      { address: logger ? "25" : "8192" },
      { draft: "00" },
      { field: logger ? "message" : "logger" },
      { focused: false },
      { visible: false },
      { hex: state.hex.slice(0, -3) },
      { marked: state.marked.slice(0, -3) },
      {
        targets: [
          logger ? { offset: 25 * 3, byte: "e2" } : { offset: 3, byte: "9c" },
        ],
      },
      { notice: "本段首个方向控制符 U+202E · 字节 8176 · 样本内" },
      { unit: state.unit.replace("1/", "2/") },
    ])
      assert.throws(() => check(change), assert.AssertionError);
  }
});

test("special jumps show NUL and U+200B independently of nearby direction controls", () => {
  for (const direction of directionJumpStates()) {
    const logger = direction.field === "logger";
    const address = logger ? "8174" : "8193";
    const target = logger
      ? { offset: 8174 * 3, byte: "00" }
      : { offset: 6, byte: "e2" };
    const feedback = {
      invalid: "false",
      error: null,
      linked: false,
      described: false,
      visible: true,
      value: logger
        ? "0x00 · 十进制 0 · NUL"
        : "0xe2 · 十进制 226 · 非 ASCII 字节",
      range: null,
      membership: null,
    };
    const state = {
      ...direction,
      address,
      draft: address,
      targets: [target],
      unit: logger ? undefined : "U+200B · 第 1/3 字节",
      feedback,
    };
    const check = (change) =>
      verifySpecialJump({ ...state, ...change }, state.field);
    check({});
    for (const change of [
      { sample: "last" },
      { minute: "1970-01-01 00:03" },
      { selected: false },
      { page: state.page.replace("8191", "8192") },
      { marked: state.marked.slice(3) },
      { hex: state.hex.slice(3) },
      { field: logger ? "message" : "logger" },
      { address: direction.address },
      { draft: direction.draft },
      { targets: [] },
      { targets: [target, ...direction.targets] },
      { targets: direction.targets },
      { focused: false },
      { visible: false },
      { notice: null },
      { unit: direction.unit },
      { feedback: { ...feedback, visible: false } },
      { feedback: { ...feedback, value: "0xff · 十进制 255 · 非 ASCII 字节" } },
      { feedback: { ...feedback, range: "原文选区 [8176, 8180) · 4 字节" } },
    ])
      assert.throws(() => check(change), assert.AssertionError);
  }
});

test("special jumps read Last then each exact First byte only once", () => {
  const group = { id: "7", index: 0 };
  const last = { cmd: "source_page", ...group, sample: "last", page: 0 };
  const first = { cmd: "source_at_byte", ...group, sample: "first" };
  const logger = { ...first, offset: "8174" };
  const message = { ...first, offset: "8193" };
  for (const [field, previous, jump, wrong] of [
    ["logger", [last], logger, "8176"],
    ["message", [last, logger], message, "8191"],
  ]) {
    const calls = [...previous, jump];
    verifySpecialReads(calls, field);
    for (const bad of [
      [],
      previous,
      calls.slice(1),
      [...calls, jump],
      [...calls, last],
      [...previous, { ...jump, id: "8" }],
      [...previous, { ...jump, index: 1 }],
      [...previous, { ...jump, sample: "last" }],
      [...previous, { ...jump, offset: wrong }],
      calls.map((call) => ({ ...call, id: "0" })),
    ])
      assert.throws(
        () => verifySpecialReads(bad, field),
        assert.AssertionError,
      );
  }
});

test("only reader re-entry retains the rejected draft over the selected Logger byte", () => {
  const [logger] = directionJumpStates();
  const error = "请输入 0 到 8314 之间的整数，不含前导零";
  const repeat = {
    invalid: "false",
    error: null,
    linked: false,
    described: false,
    visible: true,
    value: "0xe2 · 十进制 226 · 非 ASCII 字节",
    range: null,
    membership: null,
  };
  const selection = {
    ...repeat,
    range: "原文选区 [8176, 8180) · 4 字节",
    membership: "选区全在样本内",
  };
  const resume = {
    ...selection,
    invalid: "true",
    error,
    linked: true,
    described: true,
  };
  for (const [step, draft, feedback] of [
    ["repeat", "8176", repeat],
    ["selection", "8176", selection],
    ["resume", "00", resume],
  ]) {
    const check = (change) =>
      verifyLoggerReadout({ ...logger, draft, feedback, ...change }, step);
    check({});
    for (const change of [
      { draft: "" },
      { draft: step === "resume" ? "8176" : "00" },
      { address: "00" },
      { sample: "last" },
      { minute: "1970-01-01 00:03" },
      { selected: false },
      { field: "message" },
      { focused: false },
      { visible: false },
      { targets: [{ offset: 25 * 3, byte: "e2" }] },
      { targets: [{ offset: 8176 * 3, byte: "80" }] },
      { unit: "U+202E · 第 2/3 字节" },
    ])
      assert.throws(() => check(change), assert.AssertionError);
    for (const change of [
      { visible: false },
      { value: null },
      { value: "0x80 · 十进制 128 · 非 ASCII 字节" },
      { invalid: feedback.invalid === "true" ? "false" : "true" },
      { error: feedback.error ? null : error },
      { error: error.replace("8314", "8315") },
      { linked: !feedback.linked },
      { described: !feedback.described },
      { range: feedback.range ? null : selection.range },
      { range: "原文选区 [8176, 8179) · 3 字节" },
      { membership: feedback.membership ? null : selection.membership },
      { membership: "选区全在样本前" },
    ])
      assert.throws(
        () => check({ feedback: { ...feedback, ...change } }),
        assert.AssertionError,
      );
  }
});

test("reused titles, wrong origin, hidden text or stale wrapper hints fail", () => {
  const timeout = [
    "主链最深原因 SocketTimeoutException",
    "java.net.SocketTimeoutException",
  ];
  const hints = [
    [["api.io.FaultException", "app.api.io.FaultException"]],
    [["db.io.FaultException", "app.db.io.FaultException"]],
    [timeout, ["主异常 api.DispatchException", "app.api.DispatchException"]],
    [timeout, ["主异常 db.DispatchException", "app.db.DispatchException"]],
  ];
  const rows = [37, 12183, 24328, 36574].map((offset, i) => ({
    origin: "Logger 已截断 · 起始字节 " + offset,
    count: "1",
    fits: true,
    hints: hints[i],
  }));
  verifyRows(rows, false);
  for (const change of [
    { origin: rows[2].origin },
    { hints: [timeout] },
    { hints: [timeout, [hints[3][1][0], hints[2][1][1]]] },
    { fits: false },
  ])
    assert.throws(() =>
      verifyRows([...rows.slice(0, 3), { ...rows[3], ...change }], false),
    );
  const scoped = { ...rows[3], count: "1 / 1" };
  assert.throws(() => verifyRows([scoped], true));
  verifyRows(
    [{ ...scoped, hints: [["SocketTimeoutException", timeout[1]]] }],
    true,
  );
  rows[0].hints[0][0] = "FaultException";
  assert.throws(() => verifyRows(rows, false));
});

test("selecting and clearing a minute require trusted clicks on the same stationary row", () => {
  const input = (x, y) => ({
    point: [x, y],
    events: ["pointerdown", "pointerup", "click"].map((type) => [
      type,
      true,
      true,
      x,
      y,
    ]),
  });
  const { point, events } = input(80, 396);
  const box = [15, 380, 620, 413];
  for (const selected of [true, false]) {
    const state = {
      same: true,
      hit: true,
      visible: true,
      focused: true,
      tabStops: [3],
      pressed: selected ? [3] : [],
      feedback: false,
      source: false,
      patternSelected: false,
      minute: "1970-01-01 00:03",
      box,
      before: [...box],
      point,
      events,
    };
    const check = (patch) => verifyPointer({ ...state, ...patch }, selected);
    check({});
    check({ box: [14.5, 380.5, 620.5, 412.5] });
    for (const patch of [
      { same: false },
      { hit: false },
      { visible: false },
      { focused: false },
      { tabStops: [2] },
      { tabStops: [2, 3] },
      { pressed: selected ? [] : [3] },
      { pressed: [2] },
      { pressed: [2, 3] },
      { feedback: true },
      { source: true },
      { patternSelected: true },
      { minute: "1970-01-01 00:02" },
      ...box.map((v, i) => ({ box: box.with(i, v + 0.51) })),
      ...box.map((v, i) => ({ before: box.with(i, v + 0.51) })),
      input(14, 396),
      input(621, 396),
      input(80, 379),
      input(80, 414),
      { events: events.slice(0, 2) },
      { events: [...events, events[2]] },
      { events: [events[1], events[0], events[2]] },
      ...events.flatMap((event, i) =>
        [false, false, 81, 397].map((value, j) => ({
          events: events.with(i, event.with(j + 1, value)),
        })),
      ),
    ])
      assert.throws(
        () => check(patch),
        assert.AssertionError,
        JSON.stringify(patch),
      );
  }
});

test("logger ends require the right sample, page, classes and visible focused edge", () => {
  const tail = patternFixture.toString("utf8", 44729);
  const page = {
    sample: "首个样本 · 字节 [36537, 48782)",
    page: "本段字节 [44729, 48782)",
    label: "字节 [36574, 48585)",
    selected: ["false", "false", "false", "true"],
    text: tail,
    marked: tail,
    logger: tail.split(" - ")[0],
    visible: true,
    focused: true,
    classes: [
      ["primary", "app.db.DispatchException"],
      ["cause", "java.net.SocketTimeoutException"],
    ],
  };
  verifyPage(page, true);
  for (const change of [
    { sample: "字节 [24291, 36537)" },
    { label: "字节 [36574, 48584)" },
    { logger: page.logger.slice(0, -1) },
    { classes: [["primary", "app.api.DispatchException"], page.classes[1]] },
    { marked: tail.slice(1) },
    { visible: false },
    { focused: false },
  ])
    assert.throws(() => verifyPage({ ...page, ...change }, true));
  const text = patternFixture.toString("utf8", 36537, 44729);
  verifyPage(
    {
      ...page,
      page: "本段字节 [36537, 44729)",
      text,
      marked: text,
      logger: text.slice(37),
      classes: [],
    },
    false,
  );
});

test("selection ranges span annotations and distinguish later occurrences and U+FFFD", () => {
  const { start, end } = expectedPage(0);
  const page = fixture.subarray(start, end).toString();
  const multi = selectionCase(fixture, start, "annotations");
  assert(multi.backward && !multi.click);
  assert.equal(multi.from, page.indexOf("调用失败"));
  assert.equal(multi.address, fixture.indexOf("调用失败", start));
  assert(multi.text.endsWith("\njava.lang.IllegalSt"));
  const repeated = selectionCase(fixture, start, "repeated");
  assert(repeated.click && !repeated.backward);
  assert.equal(repeated.text, "payments");
  assert.equal(repeated.from, page.indexOf("payments", 4096));
  assert.equal(repeated.address, fixture.indexOf("payments", start + 4096));
  assert(repeated.from > page.indexOf("payments"));
  const literal = selectionCase(fixture, 0, "literal");
  assert.equal(literal.text, "\ufffd");
  assert.equal(literal.address, fixture.indexOf("\ufffd"));
  const prelude = fixture.subarray(0, start).toString();
  assert.equal(literal.from, prelude.lastIndexOf("\ufffd"));
  assert(literal.from > prelude.indexOf("\ufffd"));
});

test("byte steps preserve a single directed hex selection across annotations", () => {
  for (const [backward, anchor, focus, text] of [
    [true, 335, 297, "e8 b0 83 e7 94 a8 e5 a4 b1 e8 b4 a5 20"],
    [false, 321, 341, "b1 e8 b4 a5 20 6a 61"],
  ]) {
    const state = { count: 1, anchor, focus, text };
    verifyHexSelection(state, fixture, 207, backward);
    for (const patch of [
      { count: 0 },
      { count: 2 },
      { anchor: null },
      { focus: null },
      { anchor: focus, focus: anchor },
      { anchor: focus, text: "" },
      { anchor: anchor + 3, focus: focus + 3 },
      { anchor: anchor - 1 },
      { focus: focus - 1 },
      { text: text.slice(0, -1) },
      { text: "0" + text.slice(1) },
    ])
      assert.throws(() =>
        verifyHexSelection({ ...state, ...patch }, fixture, 207, backward),
      );
  }
});

test("the cause end must reveal the last text character or both hex digits in the actual token", () => {
  for (const hex of [false, true]) {
    const expected = { page: 4, jump: "end", hex };
    const text = "SocketTimeoutException";
    const token = {
      kind: "cause",
      offset: 0,
      visible: true,
      text: hex
        ? Buffer.from(text).toString("hex").match(/../g).join(" ")
        : text,
      edge: hex ? "6e" : "n",
    };
    const state = { focused: true, tokens: [token] };
    verifyClass(state, expected);
    for (const patch of [
      { visible: false },
      { edge: hex ? "6" : "S" },
      { offset: 1 },
      { kind: "primary" },
      { text: token.text.slice(1) },
    ])
      assert.throws(() =>
        verifyClass({ ...state, tokens: [{ ...token, ...patch }] }, expected),
      );
    assert.throws(() => verifyClass({ ...state, focused: false }, expected));
  }
});

test("the marked page must reflow without replacing the focused evidence or clipping the outline", () => {
  const state = {
    resized: true,
    reflowed: true,
    retained: true,
    outlined: true,
  };
  verifyResize(state);
  for (const field of Object.keys(state)) {
    assert.throws(() => verifyResize({ ...state, [field]: false }), {
      code: "ERR_ASSERTION",
    });
  }
});

test("a resized result must retain the focused selection, single Tab stop and marked page", () => {
  const state = {
    resized: true,
    reflowed: true,
    retained: true,
    selected: true,
    tabStop: true,
    indicator: true,
    visible: true,
  };
  for (const kind of ["bucket", "pattern"]) {
    verifyRowResize(state, kind);
    for (const field of Object.keys(state))
      assert.throws(() => verifyRowResize({ ...state, [field]: false }, kind), {
        code: "ERR_ASSERTION",
      });
  }
});

test("a matching frame at the wrong offset or a surviving selection fails the step", () => {
  const { start } = expectedPage(0);
  const { address } = selectionCase(fixture, start, "repeated");
  const state = { input: String(address), collapsed: true };
  verifyPosition(state, address);
  assert.throws(() =>
    verifyPosition(state, fixture.indexOf("payments", start)),
  );
  assert.throws(() => verifyPosition({ ...state, collapsed: false }, address));
  assert.throws(() => verifyPosition(state, null));
  verifyPosition({ ...state, input: "" }, null);
});

test("endpoint expectations use original byte counts even for identical rendered replacements", () => {
  const damaged = selectionCase(fixture, 0, "damaged");
  const literal = selectionCase(fixture, 0, "literal");
  assert.equal(damaged.text, literal.text);
  assert.equal(
    fixture.subarray(damaged.address, damaged.end).toString("hex"),
    "e282",
  );
  assert.equal(
    fixture.subarray(literal.address, literal.end).toString("hex"),
    "efbfbd",
  );
  assert.equal(selectionCase(fixture, 207, "annotations").end, 406);
  assert.equal(
    fixture.indexOf("java.lang.IllegalSt", 387) + "java.lang.IllegalSt".length,
    406,
  );
});

test("a selection across the sample end retains the same byte counts on both sides", () => {
  const { start, sampleEnd } = expectedPage(4);
  const range = selectionCase(fixture, start, "mixed");
  assert.equal(sampleEnd, fixture.indexOf("1970-01-01T00:03:", start));
  assert.equal(range.address, sampleEnd - 10);
  assert.equal(range.end, sampleEnd + 113);
  assert.equal(
    range.from,
    fixture.subarray(start, range.address).toString().length,
  );
  assert(range.text.startsWith(".java:38)\n1970-01-01T00:03:"));
  assert(range.text.endsWith("调用失败 j"));
  assert.equal(range.text.length, 115);
  assert.equal(Buffer.byteLength(range.text), 123);
  const hint = {
    text: "选区跨界 · 样本内 10 字节 · 后文 113 字节",
    rendered: true,
    visible: true,
  };
  const state = {
    label: "原文选区 [37797, 37920) · 123 字节",
    rendered: true,
    memberships: [hint],
    actions: [{ text: "选区末字节", available: true }],
  };
  verifyRange(state, range, 37797);
  verifyRange(
    { ...state, actions: [{ text: "选区首字节", available: true }] },
    range,
    37919,
  );
  for (const memberships of [
    [],
    [hint, hint],
    [{ ...hint, text: "选区全在样本内" }],
    [{ ...hint, text: "选区跨界 · 样本内 10 字节 · 后文 105 字节" }],
    [{ ...hint, rendered: false }],
    [{ ...hint, visible: false }],
  ])
    assert.throws(() => verifyRange({ ...state, memberships }, range, 37797));
  assert.throws(() => verifyRange(state, range, 37920));
  assert.throws(() =>
    verifyRange({ label: null, actions: [], memberships: [hint] }, range, null),
  );
});

test("selection status rejects stale ranges, shifted bounds, hidden labels and unusable controls", () => {
  const range = selectionCase(fixture, 0, "damaged");
  const start = { text: "选区首字节", available: true };
  const end = { text: "选区末字节", available: true };
  const state = {
    label: "原文选区 [195, 197) · 2 字节",
    rendered: true,
    memberships: [{ text: "选区全在样本前", rendered: true, visible: true }],
    actions: [end],
  };
  verifyRange(state, range, 195);
  verifyRange({ ...state, actions: [start] }, range, 196);
  for (const change of [
    { label: "原文选区 [195, 197) · 1 字节" },
    { label: "原文选区 [194, 196) · 2 字节" },
    { rendered: false },
    { actions: [start] },
    { actions: [] },
    { actions: [{ ...end, available: false }] },
  ])
    assert.throws(() => verifyRange({ ...state, ...change }, range, 195));
  verifyRange({ label: null, actions: [], memberships: [] }, range, null);
  assert.throws(() => verifyRange(state, range, null));
  assert.throws(() => verifyRange({ ...state, label: null }, range, null));
});

test("returning to text requires the correct character, button focus and visible position", () => {
  const state = { text: "调", focused: true, visible: true, hit: true };
  verifyReturn(state, "调");
  for (const patch of [
    { text: "用" },
    { focused: false },
    { visible: false },
    { hit: false },
  ]) {
    assert.throws(() => verifyReturn({ ...state, ...patch }, "调"));
  }
});

test("the prelude interleaves malformed chunks and controls before a literal U+FFFD", () => {
  const { sampleStart } = expectedPage(-1);
  assert.equal(sampleStart, 207);
  assert.equal(
    fixture.subarray(191, sampleStart).toString("hex"),
    "ffe280aee282d89cffe281a9efbfbd0a",
  );
});

test("line hints follow the actual page edges in text and hex", () => {
  const selection =
    "选中原文后，点击十六进制或按 Ctrl+Enter 定位选区首字节并查看字节范围";
  const first = "首行接续上一段";
  const last = "末行延续到下一段";
  const both = first + " · " + last;
  for (const [page, hint] of [
    [expectedPage(-1), null],
    [expectedPage(0), last],
    [expectedPage(1), both],
    [expectedPage(2), both],
    [expectedPage(3), both],
    [expectedPage(4), first],
    [expectedPage(0, true), null],
  ]) {
    const lines = hint ? [{ text: hint, rendered: true }] : [];
    verifyContinuations({ lines, description: hint }, page, true);
    verifyContinuations(
      { lines, description: hint ? hint + "。" + selection : selection },
      page,
      false,
    );
    assert.throws(() =>
      verifyContinuations(
        { lines, description: hint ? null : first },
        page,
        true,
      ),
    );
  }
  const line = { text: first, rendered: true };
  for (const lines of [
    [],
    [line, line],
    [{ ...line, rendered: false }],
    [{ ...line, text: last }],
  ])
    assert.throws(() =>
      verifyContinuations({ lines, description: first }, expectedPage(4), true),
    );
  assert.throws(() =>
    verifyContinuations(
      { lines: [line], description: null },
      expectedPage(-1),
      true,
    ),
  );
});

test("the page ranges cover the file and keep the split UTF-8 character intact", () => {
  const sampleStart = fixture.indexOf("1970-01-01T00:17:");
  const sampleEnd = fixture.indexOf("1970-01-01T00:03:", sampleStart);
  const last = fixture.lastIndexOf("1970-01-01T00:03:");
  assert(0 < sampleStart && sampleStart < sampleEnd && sampleEnd < last);
  const split = fixture.indexOf("界");
  assert.equal(split, sampleStart + 3 * 8192 - 2);
  const edges = [
    0,
    sampleStart,
    sampleStart + 8192,
    sampleStart + 2 * 8192,
    split,
    sampleStart + 4 * 8192,
    fixture.length,
  ];
  for (let i = 0; i + 1 < edges.length; i++) {
    assert.deepEqual(expectedPage(i - 1), {
      start: edges[i],
      end: edges[i + 1],
      sampleStart,
      sampleEnd,
    });
  }
  assert.deepEqual(expectedPage(0, true), {
    start: last,
    end: fixture.length,
    sampleStart: last,
    sampleEnd: fixture.length,
  });
  assert.throws(() => expectedPage(-2));
  assert.throws(() => expectedPage(5));
  assert.throws(() => expectedPage(1, true));
});

test("a matching byte at the wrong position cannot satisfy a jump", () => {
  const { start, end } = expectedPage(-1);
  // The leading '1' in 1970 occurs again in the month.
  assert.equal(fixture[0], fixture[6]);
  const target = { text: "31", offset: 18, visible: true };
  const state = {
    targets: [target],
    addressLabel: "字节 6 · 样本外",
    byteValue: "0x31 · 十进制 49 · ASCII “1”",
    byteUnits: [],
    focused: true,
  };
  verifyByte(state, 6, start, end, false);
  for (const patch of [
    { targets: [] },
    { targets: [target, target] },
    { targets: [{ ...target, offset: 0 }] },
    { targets: [{ ...target, text: "39" }] },
    { targets: [{ ...target, visible: false }] },
    { addressLabel: "字节 6 · 样本内" },
    { addressLabel: "字节 0 · 样本外" },
    { byteValue: null },
    { byteValue: "0x31 · 十进制 6 · ASCII “1”" },
    { byteValue: "0x30 · 十进制 49 · ASCII “1”" },
    { byteUnits: [{ text: "无效 UTF-8 · 第 1/1 字节" }] },
    { focused: false },
  ]) {
    assert.throws(
      () => verifyByte({ ...state, ...patch }, 6, start, end, false),
      { code: "ERR_ASSERTION" },
      JSON.stringify(patch),
    );
  }
  assert.throws(() => verifyByte(state, 6, start, 6, false));
});

test("each high byte needs the exact, visible UTF-8 detail for its fixture sequence", () => {
  for (const [page, address, kind, position] of [
    [-1, 191, "无效 UTF-8", "1/1"],
    [-1, 192, "U+202E", "1/3"],
    [-1, 194, "U+202E", "3/3"],
    [-1, 195, "无效 UTF-8", "1/2"],
    [-1, 196, "无效 UTF-8", "2/2"],
    [-1, 197, "U+061C", "1/2"],
    [-1, 199, "无效 UTF-8", "1/1"],
    [-1, 200, "U+2069", "1/3"],
    [-1, 203, "U+FFFD", "1/3"],
    [-1, 205, "U+FFFD", "3/3"],
    [0, 306, "U+8C03", "1/3"],
    [0, 307, "U+8C03", "2/3"],
    [3, 24781, "U+754C", "1/3"],
    [3, 24782, "U+754C", "2/3"],
  ]) {
    const { start, end, sampleStart } = expectedPage(page);
    const inside = address >= sampleStart;
    const text = fixture[address].toString(16);
    const label = `${kind} · 第 ${position} 字节`;
    const wrongKind = kind === "无效 UTF-8" ? "U+FFFD" : "无效 UTF-8";
    const unit = { text: label, rendered: true, visible: true };
    const state = {
      targets: [{ text, offset: (address - start) * 3, visible: true }],
      addressLabel: `字节 ${address} · ${inside ? "样本内" : "样本外"}`,
      byteValue: `0x${text} · 十进制 ${fixture[address]} · 非 ASCII 字节`,
      byteUnits: [unit],
      focused: true,
    };
    const check = (patch) =>
      verifyByte({ ...state, ...patch }, address, start, end, inside);
    check({});
    for (const patch of [
      { byteUnits: [] },
      { byteUnits: [unit, unit] },
      { byteUnits: [{ ...unit, rendered: false }] },
      { byteUnits: [{ ...unit, visible: false }] },
      { byteUnits: [{ ...unit, text: label.replace(position, "0/1") }] },
      { byteUnits: [{ ...unit, text: label.replace(kind, wrongKind) }] },
      { byteValue: state.byteValue.replace("非 ASCII 字节", "ASCII") },
    ])
      assert.throws(() => check(patch), { code: "ERR_ASSERTION" });
  }
});

test("a retained marker uses page-relative hex coordinates and must clear with its label", () => {
  const { start, end } = expectedPage(3);
  const unit = { text: "U+754C · 第 2/3 字节", rendered: true, visible: false };
  const state = {
    targets: [{ text: "95", offset: 3, visible: true }],
    addressLabel: `字节 ${start + 1} · 样本内`,
    byteValue: "0x95 · 十进制 149 · 非 ASCII 字节",
    byteUnits: [unit],
    focused: false,
  };
  const retained = (byteUnits) =>
    verifyByte({ ...state, byteUnits }, start + 1, start, end, true, false);
  retained([unit]);
  assert.throws(() => retained([]));
  assert.throws(() => retained([{ ...unit, rendered: false }]));
  assert.throws(() => retained([{ ...unit, text: "U+754C · 第 1/3 字节" }]));
  const cleared = (s) => verifyByte(s, null, start, end, false);
  const empty = {
    targets: [],
    addressLabel: null,
    byteValue: null,
    byteUnits: [],
  };
  cleared(empty);
  for (const key of Object.keys(empty))
    assert.throws(() => cleared({ ...empty, [key]: state[key] }));
});

const firstInvalid = { offset: 191 * 3, text: "ff", visible: true };
const invalidLabel = "本段首处无效 UTF-8 · 字节 191 · 样本外";
const controlLabel = "本段首个方向控制符 U+202E · 字节 192 · 样本外";
function step(label, title) {
  return { label, title, disabled: title === null };
}

test("the control at 197 follows one malformed chunk starting at 195", () => {
  const invalid = {
    label: invalidLabel,
    summary: "本段共 3 处 · 从字节 197 起",
    buttons: [
      step("上一处无效 UTF-8", "定位到字节 195"),
      step("下一处无效 UTF-8", "定位到字节 199"),
    ],
  };
  const control = {
    label: controlLabel,
    summary: "本段共 3 处 · 已定位第 2 处 · U+061C",
    buttons: [
      step("上一处方向控制符", "定位到字节 192 · U+202E"),
      step("下一处方向控制符", "定位到字节 200 · U+2069"),
    ],
  };
  const check = (notices) =>
    verifyNotices({ notices, invalid: [firstInvalid] }, -1, true, 197);
  check([invalid, control]);
  for (const notices of [
    [invalid],
    [control],
    [{ ...invalid, summary: "本段共 4 处 · 从字节 197 起" }, control],
    [invalid, { ...control, summary: "本段共 3 处 · 已定位第 1 处 · U+061C" }],
    [invalid, { ...control, label: controlLabel.replace("样本外", "样本内") }],
  ]) {
    assert.throws(() => check(notices), { code: "ERR_ASSERTION" });
  }
  for (const [notice, button, patch] of [
    [0, 0, { title: "定位到字节 196" }],
    [0, 1, { disabled: true }],
    [1, 0, { label: "下一处方向控制符" }],
    [1, 1, { title: "定位到字节 200 · U+202E" }],
  ]) {
    const notices = structuredClone([invalid, control]);
    Object.assign(notices[notice].buttons[button], patch);
    assert.throws(() => check(notices), { code: "ERR_ASSERTION" });
  }
});

test("first-invalid reveal requires the exact visible marker and clears off page", () => {
  const summary = "本段共 3 处 · 从首处起";
  const notices = [
    {
      label: invalidLabel,
      summary,
      buttons: [
        step("上一处无效 UTF-8", null),
        step("下一处无效 UTF-8", "定位到字节 195"),
      ],
    },
    {
      label: controlLabel,
      summary,
      buttons: [
        step("上一处方向控制符", null),
        step("下一处方向控制符", "定位到字节 197 · U+061C"),
      ],
    },
  ];
  const state = { notices, invalid: [firstInvalid], focused: true };
  const check = (patch, page = -1, hex = true) =>
    verifyNotices({ ...state, ...patch }, page, hex, null);
  check({});
  check({ invalid: [] }, -1, false);
  check({ notices: [], invalid: [] }, 0);
  assert.throws(() => check({}, -1, false));
  assert.throws(() => check({ invalid: [] }, 0));
  assert.throws(() => check({ notices: [] }, 0));
  for (const patch of [
    { focused: false },
    { invalid: [] },
    { invalid: [firstInvalid, firstInvalid] },
    { invalid: [{ ...firstInvalid, visible: false }] },
    { invalid: [{ ...firstInvalid, offset: 199 * 3 }] },
    { invalid: [{ ...firstInvalid, text: "fe" }] },
  ]) {
    assert.throws(() => check(patch), { code: "ERR_ASSERTION" });
  }
});

for (const retry of [true, false]) {
  const pathName = retry ? "source retry" : "minute lookup";
  test(`held Enter triggers exactly one ${pathName} before release`, () => {
    const down = ["keydown", "origin", "Enter", false];
    const repeat = ["keydown", retry ? "destination" : "origin", "Enter", true];
    const up = ["keyup", repeat[1], "Enter", false];
    const click = ["click", retry ? "origin" : "destination", "", false];
    const submit = ["submit", "destination", "", false];
    const first = retry ? [down, click] : [down, click, submit];
    const events = [...first, repeat, up];
    const state = {
      events,
      loads: 1,
      prevented: true,
      focused: true,
      visible: true,
      evidence: true,
      options: retry ? [] : ["1970-01-01 00:03", "1970-01-01 00:17"],
    };
    verifyRead(state, retry);
    for (const invalid of [
      [...first, up],
      [...first, repeat],
      [down, repeat, up],
      [...first, ["keydown", "other", "Enter", true], up],
      [...first, repeat, ["click", "destination", "", false], up],
      [...first, repeat, ["click", "destination", "untrusted"], up],
      [...first, repeat, submit, up],
    ]) {
      assert.throws(
        () => verifyRead({ ...state, events: invalid }, retry),
        /one native activation/,
      );
    }
    for (const patch of [
      { loads: 0 },
      { loads: 2 },
      { prevented: false },
      { focused: false },
      { visible: false },
      { evidence: false },
      { options: ["1970-01-01 00:04"] },
    ]) {
      assert.throws(() => verifyRead({ ...state, ...patch }, retry), {
        code: "ERR_ASSERTION",
      });
    }
  });
}

test("reader return needs trusted keys, visible destinations and the original scrolled selection", () => {
  for (const toRow of [true, false]) {
    const key = toRow ? "Escape" : "Enter";
    const down = ["keydown", "origin", key, false];
    const up = ["keyup", "destination", key, false];
    const state = {
      events: [down, up],
      modifiers: true,
      focused: true,
      visible: true,
      retained: true,
      scrolled: true,
      hint: !toRow,
    };
    verifyReader(state, toRow, true);
    for (const events of [
      [down, ["keyup", "origin", key, false]],
      [["keydown", "other", key, false], up],
      [["keydown", "origin", "untrusted"], up],
      [down, ["click", "destination", "untrusted"], up],
      [down, ["click", "destination", "", false], up],
      [["keydown", "origin", key, true], up],
      [down],
    ]) {
      assert.throws(
        () => verifyReader({ ...state, events }, toRow, true),
        /reader input sequence/,
      );
    }
    for (const field of [
      "modifiers",
      "focused",
      "visible",
      "retained",
      "scrolled",
      ...(!toRow ? ["hint"] : []),
    ])
      assert.throws(
        () => verifyReader({ ...state, [field]: false }, toRow, true),
        { code: "ERR_ASSERTION" },
      );
  }
});

test("reader skip requires two genuine Tab transfers and Enter on the intended button", () => {
  const tab = [
    ["keydown", "origin", "Tab", false],
    ["keyup", "destination", "Tab", false],
  ];
  const read = [
    ["keydown", "origin", "Enter", false],
    ["click", "origin", "", false],
    ["keyup", "destination", "Enter", false],
  ];
  for (const step of ["back", "skip", "read"]) {
    const events = step === "read" ? read : tab;
    const state = {
      events,
      plain: true,
      focused: true,
      visible: true,
      retained: true,
      initial: 300,
      top: 300,
      marked: true,
      disabled: "false",
      hint: null,
    };
    verifyReaderKey(state, "range", step);
    for (const change of [
      { events: events.slice(1) },
      { events: [...events].reverse() },
      { events: [["keydown", "origin", "untrusted"], ...events.slice(1)] },
      {
        events: [["keydown", "origin", events[0][2], true], ...events.slice(1)],
      },
      { events: [...events, ["click", "destination", "", false]] },
      {
        events: [
          ...events.slice(0, -1),
          ["keyup", "origin", events[0][2], false],
        ],
      },
      { plain: false },
      { focused: false },
      { visible: false },
      { retained: false },
      { initial: 0, top: 0 },
      { top: 299 },
      { marked: false },
    ])
      assert.throws(() =>
        verifyReaderKey({ ...state, ...change }, "range", step),
      );
  }
});

test("End must reach the first page bottom and enable local return without a stale boundary", () => {
  const state = {
    events: [
      ["keydown", "origin", "End", false],
      ["keyup", "origin", "End", false],
    ],
    plain: true,
    focused: true,
    visible: true,
    retained: true,
    initial: 0,
    top: 3600,
    scrolled: true,
    atEnd: true,
    marked: false,
    disabled: "false",
    hint: null,
  };
  verifyReaderKey(state, "text", "end");
  for (const change of [
    { scrolled: false },
    { atEnd: false },
    { top: 0 },
    { initial: 3600 },
    { marked: true },
    { disabled: "true" },
    { hint: "已在样本开头" },
  ])
    assert.throws(() =>
      verifyReaderKey({ ...state, ...change }, "text", "end"),
    );
});

test("local return must activate once, clear the marker and stay focused at the start", () => {
  const events = [
    ["keydown", "origin", "Enter", false],
    ["click", "origin", "", false],
    ["keyup", "origin", "Enter", false],
  ];
  const state = {
    events,
    plain: true,
    focused: true,
    visible: true,
    retained: true,
    initial: 0,
    top: 0,
    cleared: true,
    marked: false,
    disabled: "true",
    hint: "已在样本开头",
  };
  for (const mode of ["text", "first"]) {
    verifyReaderKey(state, mode, "home");
    for (const change of [
      { events: [events[0], events[2]] },
      { events: [events[0], events[1], events[1], events[2]] },
      { events: [events[0], ["click", "origin", "untrusted"], events[2]] },
      { visible: false },
      { focused: false },
      { retained: false },
      { top: 1 },
      { cleared: false },
      { marked: true },
      { disabled: "false" },
      { hint: null },
    ])
      assert.throws(() =>
        verifyReaderKey({ ...state, ...change }, mode, "home"),
      );
  }
});

test("activity combines the earliest peak and checks both visible counts and UTC names", async () => {
  const first = {
    text: "最早 · 峰值 1970-01-01 00:03 · 2 次",
    count: "2 次",
    name: "定位此模式最早 · 峰值，1970-01-01 00:03 UTC，2 次",
    available: true,
  };
  const last = {
    text: "最晚 1970-01-01 00:17 · 1 次",
    count: "1 次",
    name: "定位此模式最晚，1970-01-01 00:17 UTC，1 次",
    available: true,
  };
  const checks = [];
  const check = (actions) =>
    checkActivity({
      checks,
      wait: async () => {},
      evaluate: async () => actions,
    });
  await check([first, last]);
  for (const actions of [
    [first],
    [first, first, last],
    [last, first],
    [{ ...first, text: first.text.replace(" · 峰值", "") }, last],
    [{ ...first, name: first.name.replace(" UTC", "") }, last],
    [{ ...first, count: "1 次" }, last],
    [first, { ...last, count: null }],
    [first, { ...last, text: last.text.replace("1 次", "2 次") }],
    [first, { ...last, name: last.name.replace("1 次", "2 次") }],
    [first, { ...last, available: false }],
  ])
    await assert.rejects(check(actions), /activity counts/);
  assert.deepEqual(checks, [
    { name: "activity counts", counts: ["2 次", "1 次"] },
  ]);
});

test("sample minute counts follow file order across global and scoped evidence", () => {
  const first = "样本分钟 1970-01-01 00:17 · UTC · 此模式 1 次";
  const last = "样本分钟 1970-01-01 00:03 · UTC · 此模式 2 次";
  const label = "定位样本分钟";
  const global = { label, count: "此模式 1 次", description: [first] };
  verifySampleMinute(global, null, false);
  assert.throws(
    () => verifySampleMinute({ ...global, count: null }, null, false),
    /global first sample minute count/,
  );
  for (const change of [
    { count: "此模式 3 次" },
    { label: "定位当前分钟" },
    { label: null },
    { description: null },
    { description: [null] },
    { description: [last] },
    { description: [first, "属于当前分钟"] },
  ])
    assert.throws(() =>
      verifySampleMinute({ ...global, ...change }, null, false),
    );

  for (const [isLast, minute, count, destination, comparison] of [
    [false, "17", "此模式 1 次", first, "属于当前分钟"],
    [true, "03", "此模式 2 次", last, "属于当前分钟"],
    [
      false,
      "03",
      "此模式 1 次",
      first,
      "不在当前分钟（1970-01-01 00:03 UTC）· 样本分钟晚 14 分钟",
    ],
    [
      true,
      "17",
      "此模式 2 次",
      last,
      "不在当前分钟（1970-01-01 00:17 UTC）· 样本分钟早 14 分钟",
    ],
  ]) {
    const state = { label, count, description: [destination, comparison] };
    const check = (change) =>
      verifySampleMinute({ ...state, ...change }, minute, isLast);
    check({});
    assert.throws(() =>
      check({ count: isLast ? "此模式 1 次" : "此模式 2 次" }),
    );
    for (const description of [
      [destination],
      [destination, null],
      [comparison, destination],
      [destination.replace(" UTC", ""), comparison],
      [destination.replace(count, "此模式 3 次"), comparison],
      [destination, destination],
    ])
      assert.throws(() => check({ description }), /jump description/);
    if (comparison.includes("14 分钟")) {
      for (const wrong of [
        comparison.replace(isLast ? "早" : "晚", isLast ? "晚" : "早"),
        comparison.replace("00:" + minute, "00:04"),
        comparison.replace("14 分钟", "13 分钟"),
      ])
        assert.throws(
          () => check({ description: [destination, wrong] }),
          /jump description/,
        );
    }
  }
});

const earlier = {
  label: "上一活跃分钟",
  disabled: "false",
  title: "1970-01-01 00:03 UTC",
  hint: "早 14 分钟",
  count: "2 次",
  description: ["早 14 分钟", "2 次", "1970-01-01 00:03 UTC"],
};
const latest = {
  label: "下一活跃分钟",
  disabled: "true",
  title: null,
  hint: "已是最晚",
  count: null,
  description: ["已是最晚"],
};
const reached = {
  selected: "1970-01-01 00:17",
  current: "此模式 · 1970-01-01 00:17 · 1 次",
  directions: [earlier, latest],
  focus: "下一活跃分钟",
  indicator: true,
  insideList: true,
  insideWindow: true,
};

test("minute previews distinguish the current scope, neighbor and boundary", () => {
  const check = (patch) =>
    verifyMinute({ ...reached, ...patch }, "17", "下一活跃分钟");
  check({});
  for (const change of [
    { label: "下一活跃分钟" },
    { disabled: "true" },
    { title: "1970-01-01 00:17 UTC" },
    { hint: "晚 14 分钟" },
    { count: "1 次" },
    { count: null },
    { description: [earlier.hint, null, earlier.title] },
    { description: [earlier.hint, earlier.title] },
    { description: [earlier.hint, "1 次", earlier.title] },
  ]) {
    assert.throws(
      () => check({ directions: [{ ...earlier, ...change }, latest] }),
      /neighbor previews/,
    );
  }
  for (const change of [
    { count: "1 次" },
    { disabled: "false" },
    { description: ["已是最晚", earlier.title] },
  ]) {
    assert.throws(
      () => check({ directions: [earlier, { ...latest, ...change }] }),
      /neighbor previews/,
    );
  }
  assert.throws(() => check({ current: "此模式 · 1970-01-01 00:17 · 2 次" }), {
    code: "ERR_ASSERTION",
  });
});

test("minute jumps and steps require distinct focus and a fully visible row", () => {
  const state = {
    ...reached,
    selected: "1970-01-01 00:03",
    current: "此模式 · 1970-01-01 00:03 · 2 次",
    directions: [
      {
        ...latest,
        label: "上一活跃分钟",
        hint: "已是最早",
        description: ["已是最早"],
      },
      {
        label: "下一活跃分钟",
        disabled: "false",
        title: "1970-01-01 00:17 UTC",
        hint: "晚 14 分钟",
        count: "1 次",
        description: ["晚 14 分钟", "1 次", "1970-01-01 00:17 UTC"],
      },
    ],
  };
  for (const focus of ["row", "上一活跃分钟"]) {
    const check = (patch) =>
      verifyMinute({ ...state, focus, ...patch }, "03", focus);
    check({});
    for (const patch of [
      { selected: reached.selected },
      { focus: focus === "row" ? "上一活跃分钟" : "row" },
      { focus: null },
      { indicator: false },
      { insideList: false },
      { insideWindow: false },
    ])
      assert.throws(() => check(patch), { code: "ERR_ASSERTION" });
  }
});

test("a held Enter must reach the destination without clicking or selecting it", () => {
  const down = ["keydown", "origin", "Enter", false];
  const click = ["click", "origin", "", false];
  const repeat = ["keydown", "destination", "Enter", true];
  const up = ["keyup", "destination", "Enter", false];
  const before = {
    events: [down, click, repeat, up],
    focused: true,
    visible: true,
    minute: "1970-01-01 00:03",
    count: "2 / 3",
    selected: "false",
    evidence: false,
    retained: true,
  };
  const check = (patch) =>
    verifyTransfer({ ...before, ...patch }, true, true, false);
  check({});
  for (const events of [
    [down, click, up],
    [down, click, repeat],
    [down, click, ["keydown", "origin", "Enter", true], up],
    [down, click, ["keydown", "destination", "Enter", false], up],
    [down, click, repeat, ["click", "destination", "", false], up],
  ]) {
    assert.throws(() => check({ events }), /scope input sequence/);
  }
  for (const patch of [
    { selected: "true" },
    { evidence: true },
    { focused: false },
    { visible: false },
    { minute: null },
    { count: "3" },
  ]) {
    assert.throws(() => check(patch), { code: "ERR_ASSERTION" });
  }
});

test("capture rejects a scripted click even when the selected pattern stays identical", () => {
  const origin = {},
    destination = {};
  const events = [];
  const state = {
    events,
    focused: true,
    visible: true,
    minute: "1970-01-01 00:17",
    count: "1 / 3",
    selected: "true",
    evidence: true,
    retained: true,
  };
  const check = () => verifyTransfer(state, true, true, true);
  const record = (target, type, isTrusted, repeat = false) =>
    recordInput(events, origin, destination, {
      target,
      type,
      isTrusted,
      repeat,
      key: type === "click" ? undefined : "Enter",
    });
  record(origin, "keydown", true);
  record(origin, "click", true);
  record(destination, "keydown", true, true);
  record(destination, "click", false);
  record(destination, "keyup", true);
  assert.throws(check, /scope input sequence/);
  assert.deepEqual(events.splice(3, 1), [
    ["click", "destination", "untrusted"],
  ]);
  check();
  events.length = 2;
  record(destination, "keydown", false, true);
  record(destination, "keyup", true);
  assert.throws(check, /scope input sequence/);
  for (let i = 0; i < 10; i++) record(destination, "click", false);
  assert.equal(events.length, 6);
});

test("returning with the left arrow keeps scoped evidence and its scroll position", () => {
  const state = {
    events: [
      ["keydown", "origin", "ArrowLeft", false],
      ["keyup", "destination", "ArrowLeft", false],
    ],
    focused: true,
    visible: true,
    minute: "1970-01-01 00:17",
    count: "1 / 3",
    selected: "true",
    evidence: true,
    retained: true,
  };
  verifyTransfer(state, false, false, true);
  assert.throws(
    () => verifyTransfer(state, true, false, true),
    /scope input sequence/,
  );
  for (const patch of [
    { retained: false },
    { selected: "false" },
    { evidence: false },
  ]) {
    assert.throws(
      () => verifyTransfer({ ...state, ...patch }, false, false, true),
      { code: "ERR_ASSERTION" },
    );
  }
});

test("only read a complete port line, allowing either profile location", () => {
  const root = "profile";
  for (const contents of ["", "41", "4190\r"]) {
    assert.equal(
      probePort(root, () => contents),
      undefined,
    );
  }
  for (const code of ["ENOENT", "EBUSY"]) {
    const busy = () => {
      throw Object.assign(new Error(), { code });
    };
    assert.equal(probePort(root, busy), undefined);
    assert.equal(
      probePort(root, (file) =>
        path.dirname(file) === root ? busy() : "49122\r\n/browser",
      ),
      49122,
    );
  }
  assert.equal(
    probePort(root, () => "65535\n"),
    65535,
  );
  for (const line of [
    "",
    "0",
    "01",
    " 91",
    "-2",
    "65536",
    "2.5",
    "9e2",
    "4190x",
  ]) {
    assert.throws(() => probePort(root, () => line + "\n"), /Invalid WebView2/);
  }
  const failure = Object.assign(new Error(), { code: "EIO" });
  assert.throws(
    () =>
      probePort(root, () => {
        throw failure;
      }),
    (e) => e === failure,
  );
});

function profile(t) {
  const dir = scratch(t);
  fs.writeFileSync(path.join(dir, "DevToolsActivePort"), "4190\n", {
    flag: "wx",
  });
  return dir;
}

test("only the initial Fetch port rejection is eligible for restart", async (t) => {
  const dir = profile(t);
  const refused = new TypeError("fetch failed", {
    cause: new Error("bad port"),
  });
  const reject = async (url, options) => {
    assert.equal(url, "http://127.0.0.1:4190/json/list");
    assert.equal(options.redirect, "error");
    throw refused;
  };
  await assert.rejects(
    connect(dir, reject),
    (e) => e.code === "ERR_WEBVIEW_PORT_REJECTED" && e.cause === refused,
  );
  const other = new TypeError("fetch failed", {
    cause: new Error("unavailable"),
  });
  await assert.rejects(
    connect(dir, async () => {
      throw other;
    }),
    (e) => e === other,
  );
  let calls = 0;
  await assert.rejects(
    connect(dir, async (...args) =>
      ++calls === 1 ? { json: async () => [] } : reject(...args),
    ),
    (e) => e === refused,
  );
  assert.equal(calls, 2);
});

test("the socket must point to the same loopback port", async (t) => {
  const dir = profile(t);
  for (const address of ["192.0.2.1:4190", "127.0.0.1:4191"]) {
    const tab = {
      type: "page",
      url: "http://tauri.localhost/",
      webSocketDebuggerUrl: "ws://" + address + "/devtools/page/test",
    };
    await assert.rejects(
      connect(dir, async () => ({ json: async () => [tab] })),
      { code: "ERR_ASSERTION" },
    );
  }
});

function simulated(t, failures) {
  const calls = [];
  const report = { attempts: 0, rejectedPorts: 0 };
  const dir = scratch(t);
  const error = Object.assign(new Error("rejected"), {
    code: "ERR_WEBVIEW_PORT_REJECTED",
  });
  async function launch(profile) {
    const name = path.basename(profile);
    calls.push("start " + name);
    return {
      pid: 123,
      exitCode: null,
      signalCode: null,
      kill() {
        calls.push("stop " + name);
        this.signalCode = "SIGTERM";
      },
    };
  }
  async function attach() {
    if (failures-- > 0) throw error;
    return { socket: { close: () => calls.push("close") } };
  }
  const run = (verify) => runIsolated(dir, report, launch, attach, verify);
  return { run, report, calls, error };
}

test("a rejected port gets one fresh profile after the first app exits", async (t) => {
  const { run, report, calls } = simulated(t, 1);
  await run(async (_, pid) => {
    assert.equal(pid, 123);
    calls.push("verify");
  });
  assert.deepEqual(calls, [
    "start webview-1",
    "stop webview-1",
    "start webview-2",
    "verify",
    "close",
    "stop webview-2",
  ]);
  assert.deepEqual(report, { attempts: 2, rejectedPorts: 1 });
});

test("a second rejection is terminal and still stops the second process", async (t) => {
  const { run, report, calls, error } = simulated(t, 2);
  await assert.rejects(run(assert.fail), (e) => e === error);
  assert.deepEqual(calls, [
    "start webview-1",
    "stop webview-1",
    "start webview-2",
    "stop webview-2",
  ]);
  assert.equal(report.rejectedPorts, 2);
});

test("scenario errors never retry, even if they have the same error code", async (t) => {
  const { run, report, calls, error } = simulated(t, 0);
  await assert.rejects(
    run(async () => {
      throw error;
    }),
    (e) => e === error,
  );
  assert.deepEqual(calls, ["start webview-1", "close", "stop webview-1"]);
  assert.equal(report.rejectedPorts, 0);
});

function replacement() {
  const core = { invoke: assert.fail };
  const control = controlReplacement({ __TAURI__: { core } }, installInvoke);
  const invoke = (command, input) =>
    core.invoke(command, { request: "replacement", ...input });
  return { core, control, invoke };
}

test("the injected controller forwards other calls and restores each bridge shape", () => {
  const install = new Function(
    "window",
    `return (${controlReplacement})(window, ${installInvoke})`,
  );
  for (const frozen of [0, 1, 2]) {
    const input = {};
    const options = {};
    function invoke(...args) {
      assert.equal(this, core);
      assert.deepEqual(args, ["source_page", input, options]);
      return input;
    }
    const core = { invoke };
    const host = { core };
    const win = { __TAURI__: host };
    if (frozen >= 1) Object.freeze(core);
    if (frozen >= 2) Object.freeze(host);
    const control = install(win);
    const bridge = win.__TAURI__.core;
    assert.notEqual(bridge.invoke, invoke);
    assert.equal(bridge.invoke("source_page", input, options), input);
    assert.equal(control.restore(), true);
    assert.equal(win.__TAURI__, host);
    assert.equal(host.core, core);
    assert.equal(core.invoke, invoke);
  }
});

test("open failures must retain evidence and offer both recovery actions", () => {
  const state = {
    retained: true,
    focused: true,
    busy: false,
    title: "打开日志失败，未切换文件",
    message: "未能与桌面应用通信，请重试。",
    actions: ["关闭提示", "返回原文"],
  };
  verifyOpenFailure(state);
  for (const change of [
    { retained: false },
    { focused: false },
    { busy: true },
    { title: "打开日志失败" },
    { message: "另一个文件正在打开。" },
    { message: "injected open failure" },
    { actions: ["关闭提示"] },
  ])
    assert.throws(() => verifyOpenFailure({ ...state, ...change }));
});

const installRetry = new Function(
  "window",
  `return (${interruptOpens})(window, ${installInvoke})`,
);
const injected = { name: "Error", message: "injected open failure" };

function retryBridge(reply = async () => {}) {
  const calls = [];
  const core = Object.freeze({
    invoke(...args) {
      assert.equal(this, core);
      calls.push(args);
      return reply(...args);
    },
  });
  const host = Object.freeze({ core });
  const win = { __TAURI__: host };
  const gate = installRetry(win);
  const send = (cmd, request, fields) =>
    win.__TAURI__.core.invoke(cmd, { request, ...fields }, { headers: {} });
  function begin(request) {
    assert.equal(gate.arm(), true);
    return send("begin_open", request);
  }
  async function firstTwo() {
    for (const id of ["1", "2"]) {
      await assert.rejects(begin(id), injected);
      assert.equal(gate.count(), Number(id));
    }
  }
  async function dropStart() {
    await firstTwo();
    const ack = await begin("3");
    assert.equal(gate.count(), 2);
    await assert.rejects(send("open_log", "3"), injected);
    assert.equal(gate.count(), 2);
    return ack;
  }
  function restore(success = false) {
    assert.equal(gate.restore(), success);
    assert.equal(win.__TAURI__, host);
  }
  return { gate, calls, send, begin, firstTwo, dropStart, restore };
}

test("a dropped start requires a matching host confirmation after two real registrations", async () => {
  const ack = {};
  const previousId = "9007199254740993";
  const { promise, resolve } = Promise.withResolvers();
  const { gate, calls, send, dropStart, restore } = retryBridge((cmd) =>
    cmd === "recover_open" ? promise : ack,
  );
  assert.equal(await dropStart(), ack);
  const pending = send("recover_open", "3", { previousId });
  assert.equal(gate.count(), 2);
  resolve(null);
  assert.equal(await pending, null);
  assert.equal(gate.count(), 3);
  assert.deepEqual(calls, [
    ["begin_open", { request: "1" }, { headers: {} }],
    ["begin_open", { request: "3" }, { headers: {} }],
    ["recover_open", { request: "3", previousId }, { headers: {} }],
  ]);
  restore(true);
});

test("neither registration failure permits a recovery call", async () => {
  for (const id of ["1", "2"]) {
    const { calls, begin, send, restore } = retryBridge();
    await assert.rejects(begin("1"), injected);
    if (id === "2") await assert.rejects(begin("2"), injected);
    await assert.rejects(
      send("recover_open", id, { previousId: "6" }),
      /unexpected open command/,
    );
    assert.equal(calls.length, 1);
    restore();
  }
});

test("missing, mismatched or malformed confirmation fails before host delivery", async () => {
  for (const args of [
    null,
    ["open_progress", "3"],
    ["recover_open", "2", { previousId: "6" }],
    ["recover_open", "3", { previousId: "6", extra: true }],
    ...[undefined, null, "", 6, "0", "06", "+6", "6 "].map((previousId) => [
      "recover_open",
      "3",
      { previousId },
    ]),
  ]) {
    const { calls, send, dropStart, restore } = retryBridge();
    await dropStart();
    if (args)
      await assert.rejects(
        send(...args),
        /unexpected open command|invalid recovery arguments/,
      );
    assert.equal(calls.length, 2);
    restore();
  }
});

test("host rejection of a wrong prior session and non-null replies invalidate recovery", async () => {
  const expired = { kind: "expired" };
  for (const result of [expired, undefined, false, { id: "7" }]) {
    const { gate, send, dropStart, restore } = retryBridge(
      async (cmd, input) => {
        if (cmd !== "recover_open") return;
        if (input.previousId !== "6") throw expired;
        return result;
      },
    );
    await dropStart();
    const wrong = result === expired;
    await assert.rejects(
      send("recover_open", "3", { previousId: wrong ? "5" : "6" }),
      wrong ? (error) => error === expired : /expected a null recovery result/,
    );
    assert.throws(
      gate.count,
      wrong ? /host rejected recovery/ : /expected a null recovery result/,
    );
    restore();
  }
});

test("duplicate recovery fails during and after the single host confirmation", async () => {
  for (const overlap of [true, false]) {
    const { promise, resolve } = Promise.withResolvers();
    const { calls, send, dropStart, restore } = retryBridge((cmd) =>
      cmd === "recover_open" ? promise : null,
    );
    await dropStart();
    const recover = () => send("recover_open", "3", { previousId: "6" });
    const pending = recover();
    if (!overlap) {
      resolve(null);
      await pending;
    }
    await assert.rejects(recover(), /unexpected open command/);
    if (overlap) {
      resolve(null);
      await assert.rejects(pending, /unexpected open command/);
    }
    assert.equal(calls.length, 3);
    restore();
  }
});

test("host rejections survive both registration hooks and invalidate the run", async () => {
  for (const id of ["1", "3"]) {
    const busy = { kind: "busy" };
    const { gate, begin, firstTwo, restore } = retryBridge(
      async (_, { request }) => {
        if (request === id) throw busy;
      },
    );
    if (id === "3") await firstTwo();
    await assert.rejects(begin(id), (err) => err === busy);
    assert.throws(gate.count, /host rejected registration/);
    restore();
  }
});

test("automatic retries, invalid IDs, extra reads and stale starts fail before delivery", async () => {
  for (const [stage, cmd, request] of [
    ["idle", "begin_open", "3"],
    ["armed", "begin_open"],
    ["armed", "begin_open", ""],
    ["armed", "begin_open", 3],
    ["armed", "begin_open", "1"],
    ["armed", "begin_open", "2"],
    ["armed", "open_log", "3"],
    ["armed", "source_page", "3"],
    ["registered", "open_log", "2"],
  ]) {
    const { gate, calls, send, begin, firstTwo, restore } = retryBridge();
    await firstTwo();
    if (stage === "armed") gate.arm();
    if (stage === "registered") await begin("3");
    await assert.rejects(send(cmd, request), /unexpected open command/);
    assert.equal(calls.length, stage === "registered" ? 2 : 1);
    assert.throws(gate.count);
    restore();
  }
});

test("overlap while awaiting a registration cannot count as a lost reply", async () => {
  const { promise, resolve } = Promise.withResolvers();
  const { gate, begin, restore } = retryBridge(() => promise);
  const pending = begin("1");
  assert.equal(gate.count(), 0);
  assert.throws(gate.arm);
  resolve();
  await assert.rejects(pending, /unexpected open command/);
  assert.throws(gate.count);
  restore();
});

const installSession = new Function(
  "window",
  "...options",
  `return (${loseSessionReplies})(window, ${installInvoke}, ${classFixture.length}, ...options)`,
);
const request = "ui:8";
const previousId = "9007199254740993";
const id = "9007199254740994";
const publication = {
  id,
  name: "rc-desktop.log",
  profile: "logback",
  events: "3",
  bytes: String(classFixture.length),
  groups: 2,
  grouping: { eligible: "3" },
};
const expired = { kind: "sessionExpired", message: "gone" };
const sessionReads = {
  timeline_page: { id, page: 0 },
  pattern_page: { id, page: 0, bucket: null },
  pattern_activity: { id, index: 0 },
  source_page: { id, index: 0, page: 0, sample: "first" },
};
const sessionSteps = {
  begin_open: { request },
  open_log: { request, profile: "logback" },
  recover_open: { request, previousId },
  ...sessionReads,
  close_log: { id },
  confirm: { id },
};
const sessionOrder = Object.keys(sessionSteps);
const pauses = { recover_open: "open", close_log: "close", confirm: "repeat" };
const progress = { request, includeName: true };

async function sessionBridge(stop, overrides = {}, pause = false) {
  const calls = [];
  const options = { headers: { test: "session" } };
  const replies = {
    begin_open: null,
    open_log: publication,
    open_progress: { scanned: "0", total: publication.bytes },
    recover_open: structuredClone(publication),
    ...Object.fromEntries(Object.keys(sessionReads).map((cmd) => [cmd, {}])),
    close_log: null,
    confirm: () => Promise.reject(expired),
    ...overrides,
  };
  let closing = false;
  const core = Object.freeze({
    async invoke(...args) {
      const [cmd] = args;
      const step = closing && cmd === "close_log" ? "confirm" : cmd;
      if (cmd === "close_log") closing = true;
      calls.push(step);
      assert.equal(this, core);
      assert.equal(args.length, 3);
      assert.equal(args[1], sessionSteps[step] ?? progress);
      assert.equal(args[2], options);
      const reply = replies[step];
      return typeof reply === "function" ? reply() : reply;
    },
  });
  const host = Object.freeze({ core });
  const win = { __TAURI__: host };
  const gate = pause ? installSession(win, true) : installSession(win);
  function send(step, input = sessionSteps[step]) {
    const cmd = step === "confirm" ? "close_log" : step;
    return win.__TAURI__.core.invoke(cmd, input, options);
  }
  function restore(success = false) {
    assert.equal(gate.restore(), success);
    assert.equal(win.__TAURI__, host);
  }
  // Replay the valid prefix up to (but excluding) the step under test.
  for (const step of sessionOrder) {
    if (step === "close_log") assert.equal(gate.close(), true);
    if (step === stop) break;
    const result = send(step);
    if (pause && pauses[step]) {
      await new Promise(setImmediate);
      assert.equal(gate.resume(pauses[step]), true);
    }
    if (step === "open_log")
      await assert.rejects(result, /injected open reply loss/);
    else if (step === "close_log")
      await assert.rejects(result, /injected close reply loss/);
    else if (step === "confirm")
      await assert.rejects(result, (error) => error === expired);
    else assert.equal(await result, replies[step]);
  }
  return { gate, replies, calls, send, restore };
}

test("only successful open and close replies are lost, with real recovery and expiry", async () => {
  const picker = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { gate, replies, calls, send, restore } = await sessionBridge(
    "open_log",
    {
      open_log: picker.promise,
      close_log: release.promise,
    },
  );
  const opening = send("open_log");
  assert.equal(await send("open_progress", progress), replies.open_progress);
  assert.equal(gate.opened(), false);
  picker.resolve(publication);
  await assert.rejects(opening, /injected open reply loss/);
  assert.equal(gate.opened(), false);
  assert.equal(await send("recover_open"), replies.recover_open);
  assert.equal(gate.opened(), true);
  const commands = Object.keys(sessionReads).reverse();
  const reads = commands.map(async (cmd) => {
    assert.equal(await send(cmd), replies[cmd]);
  });
  assert.equal(gate.read(), false);
  await Promise.all(reads);
  assert.equal(gate.read(), true);
  assert.equal(gate.close(), true);
  const closing = send("close_log");
  assert.equal(gate.closed(), false);
  release.resolve(null);
  await assert.rejects(closing, /injected close reply loss/);
  assert.equal(gate.closed(), false);
  await assert.rejects(send("confirm"), (error) => error === expired);
  assert.equal(gate.closed(), true);
  assert.deepEqual(calls, [
    "begin_open",
    "open_log",
    "open_progress",
    "recover_open",
    ...commands,
    "close_log",
    "confirm",
  ]);
  restore(true);
});

test("pending picker samples require a matching request and a successful host call", async () => {
  const failure = new Error("poll");
  for (const input of [
    { request },
    { ...progress, request: "old" },
    progress,
  ]) {
    const picker = Promise.withResolvers();
    const { gate, calls, send, restore } = await sessionBridge("open_log", {
      open_log: picker.promise,
      open_progress: () => Promise.reject(failure),
    });
    const opening = send("open_log");
    const forwarded = input === progress;
    await assert.rejects(send("open_progress", input), (error) =>
      forwarded ? error === failure : error !== failure,
    );
    assert.equal(calls.length, forwarded ? 3 : 2);
    picker.resolve(publication);
    await assert.rejects(opening);
    assert.throws(gate.opened);
    restore();
  }
});

test("real command failures propagate unchanged and invalidate the session smoke", async () => {
  for (const step of sessionOrder) {
    const failure =
      step === "close_log" ? expired : { kind: "retryable", message: step };
    const { gate, send, restore } = await sessionBridge(step, {
      [step]: () => Promise.reject(failure),
    });
    await assert.rejects(send(step), (error) => error === failure);
    assert.throws(gate.closed);
    restore();
  }
});

test("cancellation, malformed publication, changed recovery and false expiry fail", async () => {
  for (const [step, reply] of [
    ["open_log", null],
    ...[
      { id: 1 },
      { id: "01" },
      { name: "rc-sentinel.log" },
      { profile: "springModern" },
      { bytes: classFixture.length },
      { events: 3 },
      { groups: 1 },
    ].map((patch) => ["open_log", { ...publication, ...patch }]),
    ["recover_open", null],
    ["recover_open", { ...publication, id: previousId }],
    ["recover_open", { ...publication, grouping: { eligible: "2" } }],
    ["confirm", null],
    ["confirm", expired],
    ["confirm", () => Promise.reject({ ...expired, message: " " })],
  ]) {
    const { gate, send, restore } = await sessionBridge(step, {
      [step]: reply,
    });
    await assert.rejects(send(step));
    assert.throws(step === "confirm" ? gate.closed : gate.opened);
    restore();
  }
});

test("mismatched, duplicate and late commands fail before reaching the host", async () => {
  for (const [stage, cmd, input] of [
    ["begin_open", "begin_open", { request: "" }],
    ["open_log", "begin_open"],
    ["open_log", "open_log", { request, profile: "springModern" }],
    ["open_log", "open_log", { request: "old", profile: "logback" }],
    ["recover_open", "open_progress", progress],
    ["recover_open", "recover_open", { request: "old", previousId }],
    ["recover_open", "recover_open", { request, previousId, extra: true }],
    ...[id, "1", "01", null, 1].map((previousId) => [
      "recover_open",
      "recover_open",
      { request, previousId },
    ]),
    ["timeline_page", "recover_open"],
    ["timeline_page", "timeline_page", { id: previousId, page: 0 }],
    ["timeline_page", "timeline_page", { id, page: 1 }],
    ["pattern_page", "timeline_page"],
    ["pattern_page", "pattern_page", { id, page: 0, bucket: 0 }],
    ["pattern_activity", "pattern_activity", { id, index: 1 }],
    [
      "source_page",
      "source_page",
      { ...sessionReads.source_page, sample: "last" },
    ],
    ["source_page", "close_log"],
    ["close_log", "close_log", { id: previousId }],
    ["confirm", "close_log", { id: previousId }],
    ["confirm", "source_page"],
    ["released", "close_log"],
  ]) {
    const { gate, calls, send, restore } = await sessionBridge(stage);
    const count = calls.length;
    await assert.rejects(send(cmd, input));
    assert.equal(calls.length, count);
    assert.throws(gate.closed);
    restore();
  }
});

test("overlapping session calls cannot be repaired by a late success", async () => {
  for (const step of sessionOrder) {
    const pending = Promise.withResolvers();
    const { gate, calls, send, restore } = await sessionBridge(step, {
      [step]: pending.promise,
    });
    const result = send(step);
    const count = calls.length;
    await assert.rejects(send(step));
    assert.equal(calls.length, count);
    if (step === "confirm") {
      pending.reject(expired);
      await assert.rejects(result, (error) => error === expired);
    } else {
      pending.resolve(publication);
      await Promise.allSettled([result]);
    }
    assert.throws(gate.closed);
    restore();
  }
});

test("missing calls fail the smoke while restoring the frozen bridge", async () => {
  for (const step of sessionOrder) {
    const { gate, restore } = await sessionBridge(step);
    if (step in sessionReads) assert.throws(gate.close);
    restore();
  }
});

function pausedBridge(step, overrides) {
  return sessionBridge(step, overrides, true);
}

test("each session pause starts after the host reply and ends before delivery", async () => {
  const { gate, replies, calls, send, restore } =
    await pausedBridge("recover_open");
  for (const [step, phase] of Object.entries(pauses)) {
    const reply = replies[step];
    const host = Promise.withResolvers();
    replies[step] = host.promise;
    let delivered = false;
    const result = send(step).finally(() => {
      delivered = true;
    });
    await new Promise(setImmediate);
    assert.equal(gate.held(phase), false);
    if (phase === "repeat") host.reject(expired);
    else host.resolve(reply);
    await new Promise(setImmediate);
    for (const name of Object.values(pauses))
      assert.equal(gate.held(name), name === phase);
    assert(!delivered && !gate.opened() && !gate.closed());
    assert.equal(gate.resume(phase), true);
    assert.equal(gate.held(phase), false);
    if (phase === "open") {
      assert.equal(await result, reply);
      assert(gate.opened());
      for (const cmd of Object.keys(sessionReads)) await send(cmd);
      assert(gate.close());
    } else if (phase === "close") {
      await assert.rejects(result, /injected close reply loss/);
      assert(!gate.closed());
    } else await assert.rejects(result, (error) => error === expired);
  }
  assert(gate.closed());
  assert.deepEqual(calls, sessionOrder);
  restore(true);
});

test("restoration frees held replies and cannot strand a late host reply", async () => {
  for (const [step, phase] of Object.entries(pauses)) {
    for (const early of [true, false]) {
      const host = Promise.withResolvers();
      const { gate, send, restore } = await pausedBridge(step, {
        [step]: host.promise,
      });
      const done = Promise.allSettled([send(step)]);
      if (early) restore();
      if (phase === "repeat") host.reject(expired);
      else host.resolve(phase === "open" ? publication : null);
      if (!early) {
        await new Promise(setImmediate);
        assert(gate.held(phase));
        restore();
      }
      await done;
    }
  }
});

test("an extra command or invalid release permanently invalidates the pause", async () => {
  for (const [step, phase] of Object.entries(pauses)) {
    for (const misuse of ["early", "wrong", "twice", "duplicate", "read"]) {
      const { gate, calls, send, restore } = await pausedBridge(step);
      const done = Promise.allSettled([send(step)]);
      const count = calls.length;
      if (misuse !== "early") {
        await new Promise(setImmediate);
        assert(gate.held(phase));
      }
      if (misuse === "duplicate") await assert.rejects(send(step));
      else if (misuse === "read") await assert.rejects(send("timeline_page"));
      else if (misuse === "wrong")
        assert.throws(() => gate.resume(phase === "open" ? "close" : "open"));
      else {
        if (misuse === "twice") assert(gate.resume(phase));
        assert.throws(() => gate.resume(phase));
      }
      assert.equal(calls.length, count);
      assert.throws(gate.closed);
      restore();
      await done;
      assert.throws(gate.closed);
    }
  }
});

test("invalid host outcomes never reach a session pause", async () => {
  for (const [step, reply] of [
    ["recover_open", { ...publication, id: previousId }],
    ["close_log", () => Promise.reject(expired)],
    ["confirm", expired],
    ["confirm", () => Promise.reject({ ...expired, message: "" })],
  ]) {
    const { gate, send, restore } = await pausedBridge(step, { [step]: reply });
    await assert.rejects(send(step));
    assert.throws(gate.closed);
    restore();
  }
});

test("a visible banner cannot hide a transparent, clipped or covered phase label", () => {
  const rect = (width) => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: 40,
    width,
    height: 40,
  });
  const label = {
    getBoundingClientRect: () => rect(160),
    checkVisibility: () => true,
    contains: (hit) => hit === label,
  };
  const banner = {
    getBoundingClientRect: () => rect(660),
    checkVisibility: () => true,
    contains: (hit) => hit === banner || hit === label,
    querySelector: () => label,
  };
  const win = {
    innerHeight: 520,
    innerWidth: 660,
    document: { elementFromPoint: (x) => (x < 160 ? label : banner) },
  };
  assert(visibleStatus(win, banner));
  label.checkVisibility = ({ opacityProperty }) => !opacityProperty;
  assert(!visibleStatus(win, banner));
  label.checkVisibility = () => true;
  label.getBoundingClientRect = () => ({ ...rect(160), top: -1 });
  assert(!visibleStatus(win, banner));
  label.getBoundingClientRect = () => rect(160);
  win.document.elementFromPoint = () => banner;
  assert(!visibleStatus(win, banner));
});

test("a pause requires isolated evidence and a visible, focused phase label", () => {
  for (const phase of Object.values(pauses)) {
    const state = {
      label: phase === "open" ? "正在确认打开结果…" : "正在关闭文件…",
      retained: true,
      inert: true,
      hidden: true,
      guarded: true,
      outside: true,
      focused: true,
      visible: true,
      blocked: true,
    };
    verifyPause(state, phase);
    assert.throws(() => verifyPause({}, phase));
    for (const key of Object.keys(state)) {
      const value = key === "label" ? state.label.slice(0, -1) : false;
      assert.throws(() => verifyPause({ ...state, [key]: value }, phase));
    }
  }
});

const installPaging = new Function(
  "window",
  `return (${holdPages})(window, ${installInvoke})`,
);

test("only fulfilled source replies wait for release or a controlled fault", async () => {
  const forwarded = [];
  let reply = Promise.withResolvers();
  const core = Object.freeze({
    invoke(...args) {
      assert.equal(this, core);
      forwarded.push(args);
      return reply.promise;
    },
  });
  const host = Object.freeze({ core });
  const win = { __TAURI__: host };
  const hold = installPaging(win);
  const bridge = win.__TAURI__.core;
  const group = { id: "1", index: 0 };
  const options = { headers: {} };
  assert.equal(bridge.invoke("pattern_activity", group), reply.promise);
  reply.resolve({});
  await reply.promise;
  assert.deepEqual(hold.calls, [{ cmd: "pattern_activity", args: group }]);
  assert(!hold.held());

  for (const [cmd, target] of [
    ["source_page", { page: 2 }],
    ["source_at_byte", { offset: "8193" }],
  ]) {
    const args = { ...group, sample: "first", ...target };
    for (const fault of [true, false]) {
      reply = Promise.withResolvers();
      let delivered = false;
      const pending = bridge.invoke(cmd, args, options).then((value) => {
        delivered = true;
        return value;
      });
      assert.deepEqual(forwarded.at(-1), [cmd, args, options]);
      assert(!hold.held());
      const data = {};
      reply.resolve(data);
      await new Promise(setImmediate);
      assert(hold.held() && !delivered);
      hold.release(fault);
      assert.equal(await pending, fault ? null : data);
      assert(!hold.held());
    }
    const failure = new Error("read failed");
    reply = Promise.withResolvers();
    const rejected = bridge.invoke(cmd, args);
    reply.reject(failure);
    await assert.rejects(rejected, (error) => error === failure);
    assert(!hold.held());
  }
  assert.equal(forwarded.length, 7);
  assert.deepEqual(
    hold.calls,
    forwarded.map(([cmd, args]) => ({ cmd, args })),
  );
  assert(hold.finish());
  assert.equal(win.__TAURI__, host);
});

test("paging cleanup restores invoke and releases both held and late replies", async () => {
  for (const early of [true, false]) {
    const { promise, resolve } = Promise.withResolvers();
    const invoke = () => promise;
    const core = { invoke };
    const hold = installPaging({ __TAURI__: { core } });
    const pending = core.invoke("source_page", { page: 1 });
    const data = {};
    if (!early) {
      resolve(data);
      await promise;
      assert(hold.held());
    }
    assert(hold.finish());
    assert.equal(core.invoke, invoke);
    if (early) resolve(data);
    assert.equal(await pending, data);
    assert(!hold.held());
  }
});

test("page and byte retries require the exact requests in the original session", () => {
  const sample = { id: "7", index: 0, sample: "first" };
  const byte = { cmd: "source_at_byte", args: { ...sample, offset: "8193" } };
  const page = { cmd: "source_page", args: { ...sample, page: 2 } };
  const calls = [byte, byte, page, page];
  const targets = ["8193", "8193", 2, 2];
  verifyCalls(calls, targets);
  const retry = (i, patch) =>
    calls.with(i, { ...calls[i], args: { ...calls[i].args, ...patch } });
  for (const wrong of [
    calls.slice(1),
    [...calls, page],
    calls.toReversed(),
    ...["", "0", 7].map((id) =>
      calls.map(({ cmd, args }) => ({ cmd, args: { ...args, id } })),
    ),
    calls.with(1, { ...byte, cmd: "source_page" }),
    retry(1, { offset: "8194" }),
    retry(1, { offset: 8193 }),
    retry(3, { id: "8" }),
    retry(3, { index: 1 }),
    retry(3, { sample: "last" }),
    retry(3, { page: 1 }),
    retry(3, { offset: "2" }),
  ])
    assert.throws(() => verifyCalls(wrong, targets), assert.AssertionError);
});

test("pending reads retain every pager edge, viewport and a single visible status", () => {
  const before = [55, 481, 145, 519, 720];
  const state = {
    before,
    after: [...before],
    focused: true,
    disabled: true,
    busy: true,
    visible: true,
    separate: true,
    empty: true,
    messages: ["正在读取原文…"],
  };
  verifyPending(state);
  for (const change of [
    { before: null, after: null },
    { before: [0], after: [0] },
    { before: before.with(2, null), after: before.with(2, null) },
    ...before.map((v, i) => ({ after: before.with(i, v + 1) })),
    { focused: false },
    { disabled: false },
    { busy: false },
    { visible: false },
    { separate: false },
    { empty: false },
    { messages: [] },
    { messages: ["读取失败"] },
    { messages: [...state.messages, ...state.messages] },
  ])
    assert.throws(
      () => verifyPending({ ...state, ...change }),
      assert.AssertionError,
    );
});

const installActivity = new Function(
  "window",
  `return (${holdActivity})(window, ${installInvoke})`,
);

test("only the first real activity result waits, with source reads and duplicate calls visible", async () => {
  const activity = Promise.withResolvers();
  const other = Promise.resolve({});
  const forwarded = [];
  function invoke(...args) {
    assert.equal(this, core);
    forwarded.push(args);
    return forwarded.length === 1 ? activity.promise : other;
  }
  const core = Object.freeze({ invoke });
  const host = Object.freeze({ core });
  const win = { __TAURI__: host };
  const hold = installActivity(win);
  const bridge = win.__TAURI__.core;
  const group = { id: "5", index: 1 };
  const options = { headers: {} };
  const page = { ...group, sample: "last", page: 0 };
  const byte = { ...group, sample: "first", offset: "8193" };
  let delivered = false;
  const pending = bridge
    .invoke("pattern_activity", group, options)
    .then((v) => {
      delivered = true;
      return v;
    });
  assert.deepEqual(forwarded, [["pattern_activity", group, options]]);
  assert(!hold.ready());
  assert(!hold.release());
  assert.equal(bridge.invoke("source_page", page), other);
  assert.equal(bridge.invoke("pattern_activity", group), other);
  assert.equal(bridge.invoke("pattern_neighbors", group), other);
  const value = Object.freeze({ activeMinutes: 2 });
  activity.resolve(value);
  await new Promise(setImmediate);
  assert(hold.ready());
  assert(!delivered);
  assert.equal(bridge.invoke("source_at_byte", byte), other);
  assert(hold.release());
  assert(!hold.ready());
  assert(!hold.release());
  assert.equal(await pending, value);
  assert.equal(bridge.invoke("source_page", page), other);
  assert.deepEqual(hold.calls, [
    { cmd: "pattern_activity", ...group },
    { cmd: "source_page", ...page },
    { cmd: "pattern_activity", ...group },
    { cmd: "source_at_byte", ...byte },
    { cmd: "source_page", ...page },
  ]);
  assert(hold.restore());
  assert.equal(win.__TAURI__, host);
});

test("only the first completed activity read can be replaced with a temporary failure", async () => {
  const first = Promise.withResolvers();
  const retry = Promise.resolve({ activeMinutes: 1 });
  const forwarded = [];
  const invoke = (...args) => {
    forwarded.push(args);
    return forwarded.length === 1 ? first.promise : retry;
  };
  const core = { invoke };
  const hold = installActivity({ __TAURI__: { core } });
  const args = ["pattern_activity", { id: "5", index: 38 }];
  const pending = core.invoke(...args);
  assert(!hold.release(true));
  first.resolve({ activeMinutes: 1 });
  await first.promise;
  assert(hold.ready());
  assert(hold.release(true));
  await assert.rejects(pending, { kind: "retryable", message: /\S/ });
  assert(!hold.release(true));
  assert.equal(core.invoke(...args), retry);
  assert.deepEqual(forwarded, [args, args]);
  assert(hold.restore());
  assert.equal(core.invoke, invoke);
});

test("cleanup releases activity even if the driver fails before the native reply", async () => {
  for (const early of [true, false]) {
    const { promise, resolve } = Promise.withResolvers();
    const invoke = () => promise;
    const core = { invoke };
    const hold = installActivity({ __TAURI__: { core } });
    const pending = core.invoke("pattern_activity", {});
    const value = {};
    if (!early) {
      resolve(value);
      await promise;
      assert(hold.ready());
    }
    assert(hold.restore());
    assert.equal(core.invoke, invoke);
    if (early) resolve(value);
    assert.equal(await pending, value);
    assert(!hold.ready());
  }
});

test("activity failures pass through and excessive source reads fail cleanup without losing the bridge", async () => {
  const failure = new Error("read failed");
  const invoke = (cmd) =>
    cmd === "pattern_activity" ? Promise.reject(failure) : Promise.resolve();
  const core = { invoke };
  const hold = installActivity({ __TAURI__: { core } });
  await assert.rejects(
    core.invoke("pattern_activity"),
    (err) => err === failure,
  );
  assert(!hold.ready());
  for (let page = 0; page < 5; page++)
    await core.invoke("source_page", { page });
  assert.equal(hold.calls.length, 5);
  assert.equal(hold.restore(), false);
  assert.equal(core.invoke, invoke);
});

test("a late poll, cancellation retry and worker result settle independently", async () => {
  for (const extraPoll of [false, true]) {
    const { control, invoke } = replacement();
    const poll = (includeName) => invoke("open_progress", { includeName });
    await invoke("begin_open");
    const worker = invoke("open_log");
    const first = poll(true);
    assert.throws(
      () => control.reply("open_progress", {}, false),
      /includeName/,
    );
    assert(control.pending("open_progress"));
    const sample = { name: "next.log" };
    assert(control.reply("open_progress", sample, true));
    assert.equal(await first, sample);
    const late = poll(false);
    const cancel = invoke("cancel_open");
    assert(control.reply("open_progress", null, false));
    assert.equal(await late, null);
    assert(control.pending("cancel_open"));
    assert(control.reply("cancel_open", null, false, { reject: true }));
    await assert.rejects(cancel, {
      kind: "retryable",
      message: "测试命令失败。",
    });
    const inFlight = extraPoll ? poll(false) : null;
    for (const value of [
      false,
      true,
      { kind: "other", message: "discarded" },
    ]) {
      const unconfirmed = invoke("cancel_open");
      assert(control.reply("cancel_open", value));
      assert.equal(await unconfirmed, value);
    }
    const retry = invoke("cancel_open");
    assert(control.reply("cancel_open", null));
    assert.equal(await retry, null);
    assert(control.pending("open_log"));
    assert(control.reply("open_log", null));
    assert.equal(await worker, null);
    assert.equal(await inFlight, null);
    assert(!control.pending("open_progress"));
    assert(control.restore());
  }
});

test("a discarded sample delivers its name but only an accepted name ends name requests", async () => {
  const bad = { scanned: "not-bytes", total: "10", name: "discarded.log" };
  const good = { scanned: "1", total: "10", name: "next.log" };
  for (const mistake of ["skip name", "repeat name", null]) {
    const { control, invoke } = replacement();
    const poll = (includeName) => invoke("open_progress", { includeName });
    await invoke("begin_open");
    const worker = invoke("open_log");
    const first = poll(true);
    assert(control.reply("open_progress", { ...bad }, true, { discard: true }));
    assert.deepEqual(await first, bad);
    if (mistake !== "skip name") {
      const next = poll(true);
      assert(control.reply("open_progress", good, true));
      assert.equal(await next, good);
    }
    const last = poll(mistake === "repeat name");
    if (mistake) {
      await assert.rejects(last, /Unexpected replacement command/);
      assert.throws(() => control.pending("open_progress"), /Unexpected/);
      assert.equal(control.restore(), false);
    } else {
      assert(control.reply("open_progress", null, false));
      assert.equal(await last, null);
      assert(control.reply("open_log", null));
      assert.equal(await worker, null);
      assert(control.restore());
    }
  }
});

test("bad requests and duplicate calls stay visible after the app catches them", async () => {
  const begin = ["begin_open"];
  const open = ["open_log"];
  const cancel = ["cancel_open"];
  const poll = ["open_progress", { includeName: true }];
  for (const calls of [
    [["begin_open", { request: "" }]],
    [open],
    [begin, begin],
    [begin, poll],
    [begin, ["open_log", { request: "old" }]],
    [begin, open, open],
    [begin, open, ["open_progress", { includeName: 1 }]],
    [begin, open, ["open_progress", { request: "old", includeName: true }]],
    [begin, open, poll, poll],
    [begin, open, cancel, cancel],
    [begin, open, cancel, poll],
  ]) {
    const { control, invoke, core } = replacement();
    for (const call of calls.slice(0, -1)) invoke(...call);
    await assert.rejects(
      invoke(...calls.at(-1)),
      /Unexpected replacement command/,
    );
    assert.throws(() => control.pending("open_log"), /Unexpected/);
    assert.throws(() => control.reply("open_log", null), /Unexpected/);
    assert.equal(control.restore(), false);
    assert.equal(core.invoke, assert.fail);
  }
});

function replacementView() {
  const name =
    "文件名含方向控制符 · 特殊字符 备份〔空格×2〕〔U+200B〕[[U+202E][U+202E]" +
    "a".repeat(160) +
    "[U+2069].log";
  return {
    retained: true,
    visible: true,
    disabled: false,
    phase: "新文件 · 正在扫描日志",
    percent: 99.9,
    label:
      "已扫描 18,446,744,073,709,551,614 / 18,446,744,073,709,551,615 字节99.9%",
    name,
    title: name,
  };
}

function checkProgressView(view, phase, scanned, error, changes) {
  const verify = (change) =>
    verifyProgress({ ...view, ...change }, phase, scanned, error);
  verify({});
  for (const change of [
    { retained: false },
    { visible: false },
    { focused: false },
    { disabled: true },
    { name: "discarded.log", title: "discarded.log" },
    ...changes,
  ])
    assert.throws(
      () => verify(change),
      { code: "ERR_ASSERTION" },
      phase + JSON.stringify(change),
    );
}

test("replacement progress must retain the previous byte, exact counters and safely labeled name", () => {
  const view = {
    ...replacementView(),
    focused: true,
    error: "取消失败，可重试。测试命令失败。",
  };
  checkProgressView(view, "正在扫描日志", "18446744073709551614", view.error, [
    { phase: "正在扫描日志" },
    { label: view.label.replace("614", "615") },
    { percent: 100 },
    { name: "old.log", title: "old.log" },
    { title: "备份\u202e.log" },
    { error: undefined },
  ]);
});

test("rejected samples preserve preparation, exact bytes at 0.0% and retry at EOF", () => {
  const preparing = {
    retained: true,
    visible: true,
    focused: true,
    disabled: false,
    phase: "新文件 · 正在准备打开日志…",
  };
  const scanning = {
    ...replacementView(),
    focused: true,
    percent: 0,
    label: "已扫描 1 / 18,446,744,073,709,551,615 字节0.0%",
  };
  const eof = {
    ...scanning,
    phase: "新文件 · 正在整理分析结果…",
    percent: 100,
    label:
      "已扫描 18,446,744,073,709,551,615 / 18,446,744,073,709,551,615 字节100.0%",
    error: "取消失败，可重试。测试命令失败。",
  };
  checkProgressView(preparing, "正在准备打开日志…", undefined, undefined, [
    { phase: scanning.phase },
    { percent: 0 },
    { label: scanning.label },
    { title: "discarded.log" },
  ]);
  checkProgressView(scanning, "正在扫描日志", "1", undefined, [
    { phase: preparing.phase },
    { label: scanning.label.replace("1 /", "2 /") },
    { label: scanning.label.replace("615", "614") },
    { percent: 0.1 },
  ]);
  checkProgressView(
    eof,
    "正在整理分析结果…",
    "18446744073709551615",
    eof.error,
    [
      { phase: scanning.phase },
      { label: eof.label.replace("615", "614") },
      { percent: 99.9 },
      { error: undefined },
    ],
  );
  const notice = "未能确认取消请求，可重试。";
  checkProgressView(
    { ...eof, error: notice },
    "正在整理分析结果…",
    "18446744073709551615",
    notice,
    [{ error: eof.error }, { error: "discarded" }, { error: undefined }],
  );
});

test("pending name inspection keeps the marked byte fixed and returns focus to Cancel", () => {
  const position = [0, 200, 340.5, 217.25];
  for (const [step, offset, suffix] of [
    ["focus", 0, false],
    ["pan", 40, false],
    ["end", 719, true],
    ["home", 0, false],
    ["end again", 720, true],
    ["return", 0, false],
  ]) {
    const nameFocused = step !== "return";
    const inspection = {
      trusted: true,
      focused: nameFocused,
      outlined: nameFocused,
      tabIndex: 0,
      offset,
      width: 180,
      total: 900,
      suffix,
    };
    const view = {
      ...replacementView(),
      focused: !nameFocused,
      position: [...position],
      inspection,
    };
    verifyInspection(view, step, position);
    const reject = (change) =>
      assert.throws(
        () => verifyInspection({ ...view, ...change }, step, position),
        { code: "ERR_ASSERTION" },
        step + ": " + JSON.stringify(change),
      );
    for (const [i, value] of position.entries())
      reject({ position: position.with(i, value + 0.25) });
    const unescaped = view.name.replace("[[", "[");
    for (const change of [
      { retained: false },
      { visible: false },
      { focused: nameFocused },
      { disabled: true },
      { phase: "正在扫描日志" },
      { percent: 100 },
      { label: view.label.replace("614", "615") },
      { name: unescaped, title: unescaped },
      { title: "old.log" },
      { error: "取消失败" },
    ])
      reject(change);
    const invalid = (change) =>
      reject({ inspection: { ...inspection, ...change } });
    invalid({ trusted: false });
    invalid({ tabIndex: -1 });
    invalid({ focused: !nameFocused });
    invalid({ width: 0 });
    invalid({ total: inspection.width });
    if (nameFocused) invalid({ outlined: false });
    if (step === "pan") {
      invalid({ offset: 0 });
      invalid({ offset: inspection.width });
      invalid({ total: inspection.width + offset });
    } else if (suffix) {
      invalid({ offset: 718 });
      invalid({ offset: 722 });
      invalid({ suffix: false });
    } else invalid({ offset: 1 });
  }
});

test("a held cancellation retry must reach the old button without activating it", () => {
  const events = [
    ["keydown", "origin", "Enter", false],
    ["click", "origin", "", false],
    ["keydown", "destination", "Enter", true],
    ["keyup", "destination", "Enter", false],
  ];
  const state = { retained: true, restored: true, events };
  verifyRestored(state);
  for (const change of [
    { retained: false },
    { restored: false },
    { events: events.filter((_, i) => i !== 2) },
    { events: events.toSpliced(2, 1, ["keydown", "destination", "untrusted"]) },
    { events: events.toSpliced(3, 0, ["click", "destination", "", false]) },
  ])
    assert.throws(() => verifyRestored({ ...state, ...change }), {
      code: "ERR_ASSERTION",
    });
});

function editKeys() {
  const field = {};
  const listeners = new Map();
  const keys = watchEditKeys({
    activeElement: field,
    addEventListener(type, listener, capture) {
      assert.equal(capture, true);
      assert(!listeners.has(type));
      listeners.set(type, listener);
    },
    removeEventListener(type, listener, capture) {
      assert.equal(capture, true);
      assert.equal(listeners.get(type), listener);
      listeners.delete(type);
    },
  });
  function send(type, key, shiftKey = false, patch) {
    listeners.get(type)({
      type,
      key,
      target: field,
      isTrusted: true,
      repeat: false,
      shiftKey,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      ...patch,
    });
  }
  return { keys, field, send, listeners };
}

test("each edit waits for its own key press and consumes the release once", () => {
  const { keys, field, send, listeners } = editKeys();
  assert.throws(() => keys.arm({}, "Escape"), /Cannot start/);
  send("keyup", "End");
  assert.equal(keys.released(), false);
  for (const [key, shift] of [
    ["End"],
    ["ArrowLeft"],
    ["ArrowLeft", true],
    ["ArrowRight"],
    ["ArrowRight", true],
    ["Escape"],
    ["Enter"],
  ]) {
    keys.arm(field, key, shift);
    assert.throws(() => keys.arm(field, key, shift), /Cannot start/);
    assert.equal(keys.released(), false);
    send("keydown", key, shift);
    assert.equal(keys.released(), false);
    send("keyup", key, shift);
    assert.equal(keys.released(), true);
    assert.equal(keys.released(), false);
  }
  keys.arm(field, "Escape");
  send("keydown", "Escape");
  send("keyup", "Escape");
  send("keyup", "Escape");
  assert.throws(() => keys.released(), /Unexpected edit key/);
  keys.stop();
  assert.equal(listeners.size, 0);
});

test("either half of an edit key pair fails on wrong order, target or key state", () => {
  for (const type of ["keydown", "keyup"]) {
    for (const patch of [
      { target: {} },
      { key: "ArrowRight" },
      { isTrusted: false },
      { isComposing: true },
      { repeat: true },
      { shiftKey: false },
      { altKey: true },
      { ctrlKey: true },
      { metaKey: true },
      { type: type === "keydown" ? "keyup" : "keydown" },
    ]) {
      const { keys, field, send, listeners } = editKeys();
      keys.arm(field, "ArrowLeft", true);
      if (type === "keyup") send("keydown", "ArrowLeft", true);
      send(patch.type ?? type, "ArrowLeft", true, patch);
      assert.throws(() => keys.released(), /Unexpected edit key/);
      keys.stop();
      assert.equal(listeners.size, 0);
    }
  }
});

function checkEdit(step, draft, changes) {
  const state = {
    focused: true,
    retained: true,
    reads: 0,
    invalid: "false",
    error: null,
    ...draft,
  };
  verifyEdit(state, step);
  for (const change of [
    { focused: false },
    { retained: false },
    { reads: 1 },
    ...changes,
  ])
    assert.throws(
      () => verifyEdit({ ...state, ...change }, step),
      assert.AssertionError,
    );
}

test("cancelling an open preserves the backward selection for a single digit correction", () => {
  for (const step of ["selected", "restored"])
    checkEdit(step, { value: "307", range: [1, 2, "backward"] }, [
      { value: "" },
      { range: [0, 3, "backward"] },
      { range: [1, 2, "forward"] },
      { range: [1, 1, "none"] },
    ]);
  checkEdit("corrected", { value: "357" }, [{ value: "5" }, { value: "307" }]);
  checkEdit("discarded", { value: "" }, [{ value: "357" }]);
});

test("segment overflow rejects the valid prefix and clears the diagnostic on Escape", () => {
  const error = "请输入 1 到 5 之间的整数段号";
  checkEdit("rejected", { value: "", invalid: "true", error }, [
    { value: "2" },
    { invalid: "false" },
    { error: null },
    { error: "请输入 1 到 4 之间的整数段号" },
  ]);
  checkEdit("reset", { value: "1" }, [
    { value: "" },
    { invalid: "true" },
    { error },
  ]);
});

test("feedback must fit the viewport and remain unobstructed at its center", () => {
  const child = {};
  const overlay = {};
  const win = {
    innerWidth: 100,
    innerHeight: 60,
    document: { elementFromPoint: () => child },
  };
  const el = { checkVisibility: () => true, contains: (hit) => hit === child };
  function shown(x, y, width = 40, height = 20) {
    el.getBoundingClientRect = () => ({
      x,
      y,
      left: x,
      top: y,
      right: x + width,
      bottom: y + height,
      width,
      height,
    });
    return visible(win, el);
  }
  assert(shown(0, 0));
  assert(shown(60, 40));
  assert(!shown(-1, 0));
  assert(!shown(0, -1));
  assert(!shown(61, 40));
  assert(!shown(60, 41));
  assert(!shown(0, 0, 0, 20));
  assert(!shown(0, 0, 40, 0));
  win.document.elementFromPoint = (x, y) =>
    x === 80 && y === 50 ? child : overlay;
  assert(shown(60, 40));
  assert(!shown(59, 40));
  for (const property of ["opacityProperty", "visibilityProperty"]) {
    el.checkVisibility = (options) => !options?.[property];
    assert(!shown(60, 40), property);
  }
  el.checkVisibility = () => false;
  assert(!shown(60, 40));
  assert(!visible(win, null));
});

function checkFeedback(phase, expected, changes) {
  const state = {
    focused: true,
    retained: true,
    fieldVisible: true,
    blockVisible: true,
    actionsVisible: true,
    ...expected,
  };
  verifyFeedback(state, phase, fixture.length);
  for (const change of [
    { focused: false },
    { retained: false },
    { fieldVisible: false },
    { blockVisible: false },
    { actionsVisible: false },
    { value: state.value.slice(0, -1) },
    { message: state.message.slice(0, -1) },
    { calls: [...state.calls, "source_page"] },
    ...changes,
  ])
    assert.throws(
      () => verifyFeedback({ ...state, ...change }, phase, fixture.length),
      assert.AssertionError,
      `${phase} accepted ${JSON.stringify(change)}`,
    );
}

test("the invalid byte draft must stay fully selected with its complete range error", () => {
  const draft = {
    value: "00",
    range: [0, 2],
    message: `请输入 0 到 ${fixture.length - 1} 之间的整数，不含前导零`,
    actions: [],
    calls: [],
  };
  checkFeedback("byte", draft, [
    { range: [1, 2] },
    { range: [0, 1] },
    { actions: ["重试定位分钟"] },
  ]);
});

test("minute retry keeps the draft through one failure, a pending lookup and both gap choices", () => {
  const value = "1970-01-01 00:04";
  const retry = ["重试定位分钟"];
  const calls = [240, 240];
  const choices = ["前一个 1970-01-01 00:03", "后一个 1970-01-01 00:17"];
  checkFeedback(
    "failure",
    { value, message: "测试命令失败。", actions: retry, calls: [240] },
    [{ actions: [] }, { calls: [180] }, { calls }],
  );
  checkFeedback(
    "loading",
    { value, message: "正在定位分钟…", actions: [], calls },
    [{ actions: retry }, { calls: [240] }, { calls: [240, 180] }],
  );
  checkFeedback(
    "gap",
    { value, message: "该分钟没有时间线记录", actions: choices, calls },
    [
      { actions: choices.slice(1) },
      { actions: choices.slice(0, 1) },
      { actions: choices.toReversed() },
      { actions: choices.with(1, "后一个 1970-01-01 00:18") },
      { calls: [180, 240] },
      { calls: [240, 240, "timeline_page"] },
      { calls: [240, 240, 240] },
    ],
  );
});

test("returning from a blank CRLF requires the next rendered line and identical scroll positions", () => {
  const text = breakFixture.toString("utf8");
  const state = {
    text,
    mark: text,
    left: 15,
    right: 620,
    lastSpace: { left: 151, right: 159, height: 15 },
    lastTab: { left: 290, right: 322, height: 15 },
    beforeIndex: text.indexOf("\r\n\r\n") - 1,
    beforeTop: 158.5625,
    beforeMeasured: true,
    lineHeight: 21.45,
    lfTop: 180,
    lfBottom: 195,
    lfLeft: 29,
    inPane: true,
    visible: true,
    scrollTop: 2000,
    scrollY: 1000,
    focused: true,
    button: true,
    textMode: true,
    cleared: true,
  };
  verifyBlank(state, text);
  verifyBlank({ ...state, scrollTop: 2001, scrollY: 999 }, text, state);
  for (const change of [
    { text: text.slice(1) },
    { mark: text.slice(1) },
    { beforeIndex: 5399 }, // UTF-8 byte offset instead of UTF-16 index.
    { beforeMeasured: false },
    { lastSpace: { ...state.lastSpace, left: 615, right: 623 } },
    { lastTab: { ...state.lastTab, left: 12, right: 44 } },
    { lastSpace: { ...state.lastSpace, height: 0 } },
    { lastTab: { ...state.lastTab, right: state.lastTab.left } },
    { lfTop: state.beforeTop },
    { lineHeight: 0 },
    { inPane: false },
    { visible: false },
    { focused: false },
    { button: false },
    { textMode: false },
    { cleared: false },
  ])
    assert.throws(() => verifyBlank({ ...state, ...change }, text), {
      code: "ERR_ASSERTION",
    });
  for (const change of [
    { scrollY: 1002 },
    { scrollTop: 1978 },
    { lfLeft: 32 },
    { beforeTop: 136.5625, lfTop: 158, lfBottom: 173 },
  ])
    assert.throws(
      () => verifyBlank({ ...state, ...change }, text, state),
      /CR and LF differ/,
    );
});

test("frequency input has two distinct leaders and a CRLF on the first cut", () => {
  assert.equal(frequencyFixture.length, 11544);
  assert.equal(frequencyFixture.toString("hex", 8191, 8193), "0d0a");
  const lines = frequencyFixture
    .toString()
    .split("\n")
    .filter((l) => l.startsWith("1970-"));
  const counts = new Map();
  const scoped = [];
  for (const line of lines) {
    const name = line.match(/orders\.(\w+)/)[1];
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (line.startsWith("1970-01-01 00:03")) scoped.push(name);
  }
  assert.deepEqual(scoped, ["Current", "Minute", "Minute", "Global"]);
  assert.equal(counts.size, 43);
  assert.equal([...counts.keys()][38], "Other39");
  assert.equal([...counts.keys()][39], "Global");
  assert.equal([...counts.keys()][42], "Peer");
  assert.deepEqual(
    [...counts].filter(([, n]) => n > 1),
    [
      ["Minute", 3],
      ["Global", 5],
      ["Peer", 5],
    ],
  );
});

test("frequency preview rejects mixed scopes, hidden notices and wrong IDs", () => {
  const rows = [
    ["orders.Minute", "orderId=11", "2 / 3"],
    ["orders.Current", "orderId=22", "1 / 1"],
    ["orders.Global", "orderId=71", "1 / 5"],
  ];
  const notes = [
    ["预览来自其他分钟 · 1970-01-01 00:17 日志本地时间"],
    [],
    ["预览无有效时间"],
  ];
  const state = {
    compact: true,
    minute: ["1970-01-01 00:03"],
    page: "1–3 / 3",
    jump: "定位最高频 · 2 次",
    rows,
    notes,
  };
  verifyPreview(state);
  for (const change of [
    { minute: [] },
    { jump: "定位全文件并列最高频 · 5 次" },
    { rows: rows.with(0, ["orders.Minute", "orderId=12", "2 / 3"]) },
    { rows: rows.with(2, ["orders.Global", "orderId=71", "5 / 5"]) },
    { notes: notes.with(0, [null]) },
    { notes: notes.with(0, ["预览来自其他分钟 · 1970-01-01 00:03 UTC"]) },
    { notes: notes.with(1, notes[2]) },
    { notes: notes.with(2, []) },
  ])
    assert.throws(() => verifyPreview({ ...state, ...change }), {
      code: "ERR_ASSERTION",
    });
});

const frequencyHex = (start) =>
  frequencyFixture.subarray(start).toString("hex").match(/../g).join(" ");

test("frequency evidence checks the exact bytes and both split descriptions", () => {
  const cr = "末行延续到下一段（末字节 CR 与下段 LF 组成 CRLF）";
  const lf = "首行接续上一段（首字节 LF 与上段 CR 组成 CRLF）";
  const text = frequencyFixture.toString("utf8", 0, 8192);
  const left = {
    compact: true,
    minute: ["1970-01-01 00:03"],
    rows: [["orders.Minute", "orderId=11", "2 / 3"]],
    selected: [0],
    focused: true,
    sample: "首个样本",
    sampleRange: "样本行 1–2 · 字节 [0, 8193)",
    edges: [cr],
    description:
      cr +
      "。选中原文后，点击十六进制或按 Ctrl+Enter 定位选区首字节并查看字节范围",
    byte: null,
    hex: "false",
    range: "本段字节 [0, 8192)",
    text,
    mark: text,
  };
  const right = {
    ...left,
    focused: false,
    byteFocus: true,
    hex: "true",
    address: "字节 8192 · 样本内",
    byte: "0a",
    range: "本段字节 [8192, 11544)",
    text: frequencyHex(8192),
    mark: "0a",
    edges: [lf],
    description: lf,
  };
  verifySplit(left, false);
  verifySplit(right, true);
  for (const change of [
    { edges: [null] },
    { description: lf },
    { focused: false },
    { mark: text.trimEnd() },
    { text: text.trimEnd() },
  ])
    assert.throws(() => verifySplit({ ...left, ...change }, false), {
      code: "ERR_ASSERTION",
    });
  for (const change of [
    { edges: [cr] },
    { description: cr },
    { byte: "0d" },
    { byteFocus: false },
    { mark: "0a 31" },
    { address: "字节 8191 · 样本内" },
  ])
    assert.throws(() => verifySplit({ ...right, ...change }, true), {
      code: "ERR_ASSERTION",
    });
});

test("whole-file jump verifies tied group, focused row and retained last sample", () => {
  const first = {
    compact: true,
    minute: [],
    jump: "定位全文件并列最高频 · 5 次",
    title: "按列表顺序定位第一个",
    page: "21–40 / 43",
    rows: Array(20).fill(null).with(19, ["orders.Global", "orderId=71", "5"]),
    selected: [19],
    notes: Array(20).fill([]),
    edges: [],
    focused: true,
    sample: "首个样本",
    sampleRange: "样本行 41–41 · 字节 [10656, 10720)",
    hex: "false",
    range: "本段字节 [10656, 11544)",
    text: frequencyFixture.toString("utf8", 10656),
    mark: frequencyFixture.toString("utf8", 10656, 10720),
  };
  const last = {
    ...first,
    sample: "末个样本",
    sampleRange: "样本行 54–54 · 字节 [11480, 11544)",
    hex: "true",
    range: "本段字节 [11480, 11544)",
    text: frequencyHex(11480),
    mark: frequencyHex(11480),
  };
  verifyGlobal(first, "first");
  verifyGlobal({ ...last, focused: false }, "last");
  verifyGlobal(last, "repeat");
  for (const change of [
    { page: "1–20 / 43" },
    { title: "" },
    { rows: first.rows.with(19, ["orders.Peer", "orderId=80", "5"]) },
    { selected: [18] },
    { focused: false },
    { mark: last.mark },
  ])
    assert.throws(() => verifyGlobal({ ...first, ...change }, "first"), {
      code: "ERR_ASSERTION",
    });
  for (const change of [
    { focused: false },
    { minute: ["1970-01-01 00:03"] },
    { selected: [18] },
    { hex: "false" },
    { sample: first.sample },
    { sampleRange: first.sampleRange },
    { text: first.text },
    { mark: last.mark.slice(3) },
  ])
    assert.throws(() => verifyGlobal({ ...last, ...change }, "repeat"), {
      code: "ERR_ASSERTION",
    });
});

test("return after retry requires the same group, exact evidence and no extra reads", () => {
  const rows = Array(20)
    .fill(null)
    .with(18, ["orders.Other39", "orderId=30", "1"]);
  const state = {
    compact: true,
    minute: [],
    page: "21–40 / 43",
    selected: [18],
    rows,
    focused: true,
    sample: "首个样本",
    sampleRange: "样本行 40–40 · 字节 [10591, 10656)",
    hex: "false",
    range: "本段字节 [10591, 11544)",
    text: frequencyFixture.toString("utf8", 10591),
    mark: frequencyFixture.toString("utf8", 10591, 10656),
  };
  const group = { id: "5", index: 38 };
  const activity = { cmd: "pattern_activity", ...group };
  const page = { cmd: "source_page", ...group, sample: "first", page: 0 };
  const calls = [activity, page, activity];
  verifyActivityReturn(state, calls);
  verifyActivityReturn(state, [page, activity, activity]);
  for (const change of [
    { compact: false },
    { minute: ["1970-01-01 00:17"] },
    { page: "1–20 / 43" },
    { selected: [19] },
    { rows: rows.with(18, ["orders.Other38", "orderId=30", "1"]) },
    { focused: false },
    { sample: "末个样本" },
    { sampleRange: "样本行 41–41 · 字节 [10656, 10720)" },
    { hex: "true" },
    { range: "本段字节 [10656, 11544)" },
    { text: state.text.slice(0, -1) },
    { mark: state.mark.slice(0, -1) },
  ])
    assert.throws(
      () => verifyActivityReturn({ ...state, ...change }, calls),
      assert.AssertionError,
    );
  for (const wrong of [
    [activity, page],
    [activity, activity, page],
    [...calls, page],
    [...calls, activity],
    calls.map((c) => ({ ...c, id: "" })),
    calls.map((c) => ({ ...c, id: 5 })),
    calls.map((c) => ({ ...c, index: 39 })),
    calls.with(2, { ...activity, id: "6" }),
    calls.with(1, { ...page, id: "6" }),
    calls.with(1, { ...page, sample: "last" }),
    calls.with(1, { ...page, page: 1 }),
  ])
    assert.throws(
      () => verifyActivityReturn(state, wrong),
      assert.AssertionError,
    );
});

test("lookup and Right move focus from the located minute to its first scoped row", () => {
  const rows = Array(20)
    .fill(null)
    .with(0, ["orders.Minute", "orderId=11", "1 / 3"]);
  for (const atMinute of [true, false]) {
    const state = {
      compact: true,
      minute: ["1970-01-01 00:17"],
      page: "1–20 / 40",
      selected: [],
      rows,
      minuteFocus: atMinute,
      entryFocus: !atMinute,
    };
    verifyLocated(state, atMinute);
    for (const change of [
      { compact: false },
      { minute: ["1970-01-01 00:03"] },
      { page: "1–20 / 43" },
      { selected: [0] },
      { rows: rows.slice(0, -1) },
      { rows: rows.with(0, ["orders.Minute", "orderId=11", "2 / 3"]) },
      { text: "" },
      { minuteFocus: !atMinute },
      { entryFocus: atMinute },
    ])
      assert.throws(
        () => verifyLocated({ ...state, ...change }, atMinute),
        assert.AssertionError,
      );
  }
});

const installReplies = new Function(
  "window",
  `return (${faultReplies})(window, ${installInvoke})`,
);
const timelineReply = { total: 2, rows: [{ start: 180 }, { start: 1020 }] };
const leaderPage = { id, page: 1, bucket: null };
const leaderRows = Array.from({ length: 20 }, (_, i) => {
  const count = i === 19 ? "5" : "1";
  return { index: 20 + i, count, global: count };
});
const patternsReply = { total: 43, rows: leaderRows };
const lookupArgs = { id, start: 1020 };
const exact = { start: 1020, page: 0 };
const lookupReply = { exact, previous: null, next: null };

async function replyBridge() {
  const options = { headers: { test: "replies" } };
  const expected = [];
  const forwarded = [];
  let reply;
  const core = Object.freeze({
    invoke(...args) {
      assert.equal(this, core);
      assert.equal(args[2], options);
      forwarded.push(args);
      return Promise.resolve(reply);
    },
  });
  const host = Object.freeze({ core });
  const win = { __TAURI__: host };
  const { report, finish } = installReplies(win);
  function call(cmd, args, value) {
    expected.push([cmd, args, options]);
    reply = value;
    return win.__TAURI__.core.invoke(cmd, args, options);
  }
  await call("begin_open", sessionSteps.begin_open, null);
  await call("open_progress", progress, null);
  await call("open_log", sessionSteps.open_log, { id });
  assert.equal(report.id, id);
  assert.deepEqual(report.calls, []);
  return {
    call,
    report,
    restore() {
      assert.equal(finish(), true);
      assert.equal(win.__TAURI__, host);
      assert.deepEqual(forwarded, expected);
    },
  };
}

test("only the first matching replies change and each retry reads the original evidence", async () => {
  const { call, report, restore } = await replyBridge();
  const timeline = () =>
    call("timeline_page", sessionReads.timeline_page, timelineReply);
  const getPage = (args = leaderPage) =>
    call("pattern_page", args, patternsReply);
  const locate = () => call("locate_minute", lookupArgs, lookupReply);
  const replies = [timelineReply, patternsReply, lookupReply];
  const originals = structuredClone(replies);
  assert.equal(await timeline(), null);
  assert.equal(await getPage(sessionReads.pattern_page), patternsReply);
  assert.deepEqual(await getPage(), {
    total: 43,
    rows: leaderRows.with(-1, { index: 39, count: "4", global: "4" }),
  });
  assert.equal(await getPage(), patternsReply);
  await call("pattern_activity", { id, index: 39 }, {});
  await call("source_page", { ...sessionReads.source_page, index: 39 }, {});
  assert.equal(await timeline(), timelineReply);
  assert.deepEqual(await locate(), {
    ...lookupReply,
    exact: { ...exact, start: 180 },
  });
  assert.equal(await locate(), lookupReply);
  await call("pattern_page", { id, page: 0, bucket: 1020 }, {});
  assert.deepEqual(replies, originals);
  restore();

  const { calls, faults } = report;
  const verify = (calls, injected = faults) =>
    verifyReplyCalls({ id, calls, faults: injected }, "minute");
  verify(calls);
  const swap = (i) => calls.with(i, calls[i + 1]).with(i + 1, calls[i]);
  verify(swap(0));
  verify(swap(4));
  assert.throws(() => verify(calls, faults.slice(1)), assert.AssertionError);
  const change = (i, patch) =>
    calls.with(i, { ...calls[i], args: { ...calls[i].args, ...patch } });
  for (const wrong of [
    calls.slice(1),
    [...calls, calls[5]],
    swap(6),
    change(3, { page: 0 }),
    change(4, { bucket: 180 }),
    change(5, { sample: "last" }),
    change(8, { id: previousId }),
    change(8, { start: 180 }),
    change(9, { bucket: null }),
  ])
    assert.throws(() => verify(wrong), assert.AssertionError);
});

test("rejected, malformed and late host replies pass through unchanged", async () => {
  const { call, report, restore } = await replyBridge();
  const read = (value) =>
    call("timeline_page", sessionReads.timeline_page, value);
  const failure = new Error("read failed");
  await assert.rejects(read(Promise.reject(failure)), (e) => e === failure);
  const fakeRows = { ...timelineReply.rows, length: 2 };
  const rows = leaderRows.with(19, { ...leaderRows[19], global: "4" });
  for (const [cmd, args, value] of [
    ["timeline_page", { id: previousId, page: 0 }, timelineReply],
    ["timeline_page", sessionReads.timeline_page, { total: 2, rows: fakeRows }],
    ["pattern_page", leaderPage, { total: 43, rows }],
    ["locate_minute", lookupArgs, { ...lookupReply, previous: exact }],
  ])
    assert.equal(await call(cmd, args, value), value);
  const { promise, resolve } = Promise.withResolvers();
  const late = read(promise);
  restore();
  resolve(timelineReply);
  assert.equal(await late, timelineReply);
  assert.deepEqual(report.faults, []);
});

const installPeak = new Function(
  "window",
  "id",
  `return (${holdPeak})(window, ${installInvoke}, id)`,
);
const peakPage = { id, page: 0, bucket: 1020 };
const peakReply = { total: 1, rows: [{ index: 0, count: "1", global: "3" }] };

test("only the first real peak page waits for release in the active session", async () => {
  const options = { headers: {} };
  const expected = [];
  const hostReply = Promise.withResolvers();
  let forwarded = 0;
  const core = Object.freeze({
    invoke(cmd, args, config) {
      const call = expected[forwarded++];
      assert.equal(this, core);
      assert.equal(cmd, call.cmd);
      assert.equal(args, call.args);
      assert.equal(config, options);
      return args === peakPage ? hostReply.promise : Promise.resolve(peakReply);
    },
  });
  const host = Object.freeze({ core });
  const win = { __TAURI__: host };
  const hold = installPeak(win, id);
  const read = (args, cmd = "pattern_page") => {
    expected.push({ cmd, args });
    return win.__TAURI__.core.invoke(cmd, args, options);
  };
  for (const args of [
    { ...peakPage, id: previousId },
    { ...peakPage, page: 1 },
    { ...peakPage, bucket: 180 },
  ])
    assert.equal(await read(args), peakReply);
  assert.equal(
    await read(sessionReads.pattern_activity, "pattern_activity"),
    peakReply,
  );
  let delivered = false;
  const pending = read(peakPage).then((value) => {
    delivered = true;
    return value;
  });
  assert(!hold.held() && !hold.release());
  hostReply.resolve(peakReply);
  await new Promise(setImmediate);
  assert(hold.held() && !delivered);
  assert.equal(await read({ ...peakPage }), peakReply);
  assert(hold.release());
  assert.equal(await pending, peakReply);
  assert.equal(await read({ ...peakPage }), peakReply);
  assert(!hold.held() && !hold.release());
  assert.equal(forwarded, expected.length);
  assert.deepEqual(hold.calls, expected.slice(0, 6));
  assert(hold.finish());
  assert.equal(win.__TAURI__, host);
});

test("rejected and empty peak pages pass through without a pause", async () => {
  const failure = new Error("read failed");
  for (const value of [
    failure,
    null,
    { total: 0, rows: [] },
    { rows: { length: 1 } },
  ]) {
    const core = {
      async invoke() {
        if (value === failure) throw failure;
        return value;
      },
    };
    const hold = installPeak({ __TAURI__: { core } }, id);
    const pending = core.invoke("pattern_page", peakPage);
    if (value === failure)
      await assert.rejects(pending, (error) => error === failure);
    else assert.equal(await pending, value);
    assert(!hold.held() && !hold.release());
    assert(hold.finish());
  }
});

test("peak cleanup frees a held response and cannot strand a late one", async () => {
  for (const early of [true, false]) {
    const { promise, resolve } = Promise.withResolvers();
    const invoke = () => promise;
    const core = { invoke };
    const hold = installPeak({ __TAURI__: { core } }, id);
    const pending = core.invoke("pattern_page", peakPage);
    if (!early) {
      resolve(peakReply);
      await promise;
      assert(hold.held());
    }
    assert(hold.finish());
    assert.equal(core.invoke, invoke);
    if (early) resolve(peakReply);
    assert.equal(await pending, peakReply);
    assert(!hold.held() && !hold.release());
  }
});

test("peak navigation requires two ordered pages and only the three selection reads", () => {
  const pages = [180, 1020].map((bucket) => ({
    cmd: "pattern_page",
    args: { id, page: 0, bucket },
  }));
  const details = [
    { cmd: "pattern_neighbors", args: { id, index: 0, bucket: 1020 } },
    { cmd: "pattern_activity", args: sessionReads.pattern_activity },
    { cmd: "source_page", args: sessionReads.source_page },
  ];
  const calls = [...pages, ...details];
  verifyPeakCalls(id, pages, false);
  verifyPeakCalls(id, calls, true);
  verifyPeakCalls(id, [...pages, ...details.toReversed()], true);
  for (const wrong of [
    pages.toReversed(),
    pages.slice(1),
    [...pages, pages[1]],
    calls,
  ])
    assert.throws(
      () => verifyPeakCalls(id, wrong, false),
      assert.AssertionError,
    );
  const change = (i, patch) =>
    calls.with(i, { ...calls[i], args: { ...calls[i].args, ...patch } });
  for (const wrong of [
    calls.slice(0, -1),
    [...calls, details[0]],
    calls.with(2, details[1]),
    [...pages.toReversed(), ...details],
    change(0, { id: previousId }),
    change(1, { page: 1 }),
    change(2, { bucket: 180 }),
    change(3, { index: 1 }),
    change(3, { bucket: 1020 }),
    change(4, { id: previousId }),
    change(4, { sample: "last" }),
    change(4, { page: 1 }),
  ])
    assert.throws(
      () => verifyPeakCalls(id, wrong, true),
      assert.AssertionError,
    );
});

const installSource = new Function(
  "window",
  "id",
  `return (${faultSource})(window, ${installInvoke}, id)`,
);
const sourceReads = [
  {
    cmd: "source_at_byte",
    args: { id, index: 0, sample: "first", offset: "8192" },
    reply: {
      page: 1,
      evidence: {
        start: "8192",
        selectedStart: 0,
        selectedEnd: 1,
        bytes: [10],
      },
    },
  },
  {
    cmd: "source_page",
    args: { ...sessionReads.source_page, sample: "last" },
    reply: {
      start: "11224",
      sampleMinute: { start: 180 },
      sampleMinuteCount: "2",
    },
  },
  {
    cmd: "source_page",
    args: sessionReads.source_page,
    reply: { start: "0", sampleEnd: "8193", sampleEndPage: 1 },
  },
];

const installEdges = new Function(
  "window",
  "id",
  `return (${faultEdges})(window, ${installInvoke}, id)`,
);
const edgeReads = [
  {
    cmd: "source_at_byte",
    args: { id, index: 0, sample: "first", offset: "8176" },
    reply: {
      page: 0,
      evidence: {
        start: "0",
        loggerSpan: { start: 8171, end: 8180 },
        bytes: [...directionFixture.subarray(0, 8191)],
      },
    },
  },
  {
    cmd: "source_page",
    args: { ...sessionReads.source_page, page: 1 },
    reply: {
      start: "8191",
      continuesPreviousLine: true,
      startsWithSplitCrlf: false,
      bytes: [...directionFixture.subarray(8191)],
    },
  },
];
const edgeBridge = (step) => sourceBridge(step, installEdges, edgeReads);

async function sourceBridge(
  step = 0,
  install = installSource,
  reads = sourceReads,
) {
  const options = { headers: {} };
  const requests = [];
  let forwarded = 0;
  const core = Object.freeze({
    async invoke(cmd, args, config) {
      const expected = requests[forwarded++];
      assert.equal(this, core);
      assert.equal(cmd, expected.cmd);
      assert.equal(args, expected.args);
      assert.equal(config, options);
      return expected.reply;
    },
  });
  const host = Object.freeze({ core });
  const win = { __TAURI__: host };
  const bridge = install(win, id);
  function read(request) {
    requests.push(request);
    return win.__TAURI__.core.invoke(request.cmd, request.args, options);
  }
  for (const prior of reads.slice(0, step)) {
    await read(prior);
    await read(prior);
  }
  return {
    read,
    ...bridge,
    restore() {
      assert(bridge.finish());
      assert.equal(win.__TAURI__, host);
      assert.equal(forwarded, requests.length);
    },
  };
}

test("source retries preserve the original highlight, minute and segment replies", async () => {
  const { read, report, restore } = await sourceBridge();
  const originals = structuredClone(sourceReads);
  const [byte, last, first] = sourceReads.map(({ reply }) => reply);
  const changed = [
    { ...byte, evidence: { ...byte.evidence, selectedEnd: 0 } },
    { ...last, sampleMinuteCount: "0" },
    { ...first, sampleEndPage: 0 },
  ];
  for (const [i, request] of sourceReads.entries()) {
    assert.deepEqual(await read(request), changed[i]);
    verifySourceCalls(id, report, i * 2 + 1);
    assert.equal(await read(request), request.reply);
    verifySourceCalls(id, report, i * 2 + 2);
  }
  assert.deepEqual(sourceReads, originals);
  const { calls, faults } = report;
  assert.deepEqual(faults, ["highlight", "minute", "segments"]);
  const change = (i, patch) =>
    calls.with(i, { ...calls[i], args: { ...calls[i].args, ...patch } });
  for (const wrong of [
    { calls: calls.slice(1), faults },
    { calls: calls.with(2, calls[1]), faults },
    { calls: change(1, { offset: "8193" }), faults },
    { calls: change(3, { id: previousId }), faults },
    { calls: change(5, { page: 1 }), faults },
    { calls, faults: faults.slice(0, -1) },
    { calls, faults: faults.toReversed() },
  ])
    assert.throws(() => verifySourceCalls(id, wrong, 6), assert.AssertionError);
  for (const request of sourceReads)
    assert.equal(await read(request), request.reply);
  assert.equal(calls.length, 7);
  assert.throws(() => verifySourceCalls(id, report, 6), assert.AssertionError);
  restore();
});

test("boundary faults change only the first Logger end and split CRLF flag", async () => {
  const { read, report, restore } = await edgeBridge();
  const originals = structuredClone(edgeReads);
  const changed = structuredClone(edgeReads);
  changed[0].reply.evidence.loggerSpan.end = 8177;
  changed[1].reply.startsWithSplitCrlf = true;
  for (const [i, request] of edgeReads.entries()) {
    assert.deepEqual(await read(request), changed[i].reply);
    verifyEdgeCalls(id, report, i * 2 + 1);
    assert.equal(await read(request), request.reply);
    verifyEdgeCalls(id, report, i * 2 + 2);
  }
  assert.deepEqual(edgeReads, originals);
  const { calls, faults } = report;
  assert.deepEqual(faults, ["logger", "crlf"]);
  const change = (i, patch) =>
    calls.with(i, { ...calls[i], args: { ...calls[i].args, ...patch } });
  for (const wrong of [
    { calls: calls.slice(1), faults },
    { calls: calls.toReversed(), faults },
    { calls: change(1, { offset: "8179" }), faults },
    { calls: change(2, { id: previousId }), faults },
    { calls: change(3, { page: 0 }), faults },
    { calls, faults: faults.slice(0, 1) },
    { calls, faults: faults.toReversed() },
  ])
    assert.throws(() => verifyEdgeCalls(id, wrong, 4), assert.AssertionError);
  assert.throws(() => verifyEdgeCalls(id, report, 5), assert.AssertionError);
  for (const request of edgeReads)
    assert.equal(await read(request), request.reply);
  assert.equal(calls.length, 5);
  assert.throws(() => verifyEdgeCalls(id, report, 4), assert.AssertionError);
  restore();
});

async function checkUnmatchedReads(reads, bridge, verify, malformed) {
  for (const [i, request] of reads.entries()) {
    const { args } = request;
    for (const patch of [
      { cmd: "pattern_page" },
      { args: { ...args, id: previousId } },
      { args: { ...args, index: 1 } },
      { args: { ...args, sample: args.sample === "last" ? "first" : "last" } },
      {
        args:
          "page" in args
            ? { ...args, page: 1 - args.page }
            : { ...args, offset: String(Number(args.offset) + 1) },
      },
      { reply: null },
      ...malformed[i].map((reply) => ({ reply })),
    ]) {
      const { read, report, restore } = await bridge(i);
      const wrong = { ...request, ...patch };
      assert.equal(await read(wrong), wrong.reply);
      assert.equal(await read(request), request.reply);
      assert.equal(report.faults.length, i);
      assert.throws(() => verify(id, report, i * 2 + 2), assert.AssertionError);
      restore();
    }
  }
}

test("incorrect source reads and unrecognized host evidence never trigger a fault", async () => {
  const [byte, last, first] = sourceReads.map(({ reply }) => reply);
  await checkUnmatchedReads(sourceReads, sourceBridge, verifySourceCalls, [
    [{ ...byte, evidence: { ...byte.evidence, bytes: [13] } }],
    [{ ...last, sampleMinute: { start: 1020 } }],
    [{ ...first, sampleEnd: "8192" }],
  ]);
});

test("boundary faults require the exact jump, Logger bytes and continuation", async () => {
  const [byte, page] = edgeReads.map(({ reply }) => reply);
  const { evidence } = byte;
  const jump = (patch) => ({ ...byte, evidence: { ...evidence, ...patch } });
  await checkUnmatchedReads(edgeReads, edgeBridge, verifyEdgeCalls, [
    [
      { ...byte, page: 1 },
      jump({ start: "1" }),
      jump({ loggerSpan: { start: 8172, end: 8180 } }),
      jump({ loggerSpan: { start: 8171, end: 8179 } }),
      jump({ bytes: evidence.bytes.slice(0, -1) }),
      ...[8176, 8177, 8178, 8179].map((i) =>
        jump({ bytes: evidence.bytes.with(i, 0) }),
      ),
    ],
    [
      { ...page, start: "8192" },
      { ...page, continuesPreviousLine: false },
      { ...page, startsWithSplitCrlf: true },
      { ...page, bytes: page.bytes.slice(0, -1) },
      { ...page, bytes: page.bytes.with(0, 10) },
      { ...page, bytes: page.bytes.with(1, 0) },
    ],
  ]);
});

async function checkSourceCleanup(reads, bridge) {
  for (const [i, request] of reads.entries()) {
    const rejected = await bridge(i);
    const error = new Error("source read failed");
    await assert.rejects(
      rejected.read({ ...request, reply: Promise.reject(error) }),
      (e) => e === error,
    );
    assert.equal(rejected.report.faults.length, i);
    rejected.restore();

    const late = await bridge(i);
    const { promise, resolve } = Promise.withResolvers();
    const pending = late.read({ ...request, reply: promise });
    late.restore();
    resolve(request.reply);
    assert.equal(await pending, request.reply);
    assert.equal(late.report.faults.length, i);
  }
}

test("source rejection and delivery after cleanup preserve the native result", async () => {
  await checkSourceCleanup(sourceReads, sourceBridge);
  await checkSourceCleanup(edgeReads, edgeBridge);
});

const { holdDeparture, verifyDepartureCalls } = require("./departure.cjs");
const installDeparture = new Function(
  "window",
  "id",
  `return (${holdDeparture})(window, ${installInvoke}, id)`,
);
const departureCalls = [
  { cmd: "pattern_page", args: { ...peakPage, page: 1 } },
  { cmd: "pattern_page", args: peakPage },
  { cmd: "pattern_neighbors", args: { id, index: 0, bucket: 1020 } },
  { cmd: "source_page", args: sessionReads.source_page },
  { cmd: "pattern_activity", args: sessionReads.pattern_activity },
  { cmd: "locate_minute", args: lookupArgs },
  { cmd: "source_at_byte", args: sourceReads[0].args },
];

async function departureBridge(slot = 0) {
  const bridge = await sourceBridge(0, installDeparture);
  for (const prior of departureCalls.slice(0, slot)) await bridge.read(prior);
  return bridge;
}

test("only the three successful navigation replies wait for release after scrolling", async () => {
  const { read, held, release, calls, restore } = await departureBridge();
  const replies = new Map([
    [0, patternsReply],
    [5, lookupReply],
    [6, sourceReads[0].reply],
  ]);
  for (const [i, request] of departureCalls.entries()) {
    if (!replies.has(i)) {
      const reply = {};
      assert.equal(await read({ ...request, reply }), reply);
      continue;
    }
    const { promise, resolve } = Promise.withResolvers();
    let delivered = false;
    const pending = read({ ...request, reply: promise }).then((reply) => {
      delivered = true;
      return reply;
    });
    assert(!held() && !release());
    resolve(replies.get(i));
    await new Promise(setImmediate);
    assert(held() && !delivered);
    verifyDepartureCalls(id, calls, i + 1);
    assert(release());
    assert.equal(await pending, replies.get(i));
    assert(!held() && !release());
  }
  for (const [i, reply] of replies)
    assert.equal(await read({ ...departureCalls[i], reply }), reply);
  assert.deepEqual(calls, [...departureCalls, departureCalls[0]]);
  assert.throws(
    () => verifyDepartureCalls(id, calls, 7),
    assert.AssertionError,
  );
  restore();
});

test("wrong, empty and rejected navigation reads pass through at every pause", async () => {
  for (const [slot, changes] of [
    [0, [{ page: 0 }, { bucket: 180 }]],
    [5, [{ start: 180 }]],
    [6, [{ index: 1 }, { sample: "last" }, { offset: 8192 }]],
  ]) {
    const request = departureCalls[slot];
    for (const patch of [
      { cmd: "timeline_page" },
      ...[{ id: previousId }, ...changes].map((change) => ({
        args: { ...request.args, ...change },
      })),
      { reply: null },
    ]) {
      const { read, held, release, restore } = await departureBridge(slot);
      const wrong = { ...request, reply: {}, ...patch };
      assert.equal(await read(wrong), wrong.reply);
      assert(!held() && !release());
      restore();
    }
    const { read, held, restore } = await departureBridge(slot);
    const error = new Error("navigation failed");
    await assert.rejects(
      read({ ...request, reply: Promise.reject(error) }),
      (e) => e === error,
    );
    assert(!held());
    restore();
  }
});

test("only a confirmed 00:17 hit can pause the repeated minute lookup", async () => {
  for (const reply of [
    { ...lookupReply, exact: { start: 180, page: 0 } },
    { ...lookupReply, exact: { ...exact, page: 1 } },
    { ...lookupReply, exact: { ...exact, page: "0" } },
    { exact: null, previous: { start: 180, page: 0 }, next: null },
    { ...lookupReply, previous: exact },
    { ...lookupReply, next: exact },
    { exact, previous: null },
    { exact, next: null },
    {},
  ]) {
    const { read, held, restore } = await departureBridge(5);
    const pending = read({ ...departureCalls[5], reply });
    await new Promise(setImmediate);
    const paused = held();
    restore();
    assert.equal(await pending, reply);
    assert.equal(paused, false);
  }
});

test("departure cleanup frees a held reply and cannot strand a late one", async () => {
  for (const early of [true, false]) {
    const { read, held, release, restore } = await departureBridge();
    const { promise, resolve } = Promise.withResolvers();
    const pending = read({ ...departureCalls[0], reply: promise });
    if (!early) {
      resolve(patternsReply);
      await new Promise(setImmediate);
      assert(held());
    }
    restore();
    if (early) resolve(patternsReply);
    assert.equal(await pending, patternsReply);
    assert(!held() && !release());
  }
});

test("departure checkpoints allow reordering only the three selection reads", () => {
  const calls = departureCalls;
  const reject = (wrong, count = 7, session = id) =>
    assert.throws(
      () => verifyDepartureCalls(session, wrong, count),
      assert.AssertionError,
    );
  for (const count of [1, 2, 5, 6, 7]) {
    const prefix = calls.slice(0, count);
    verifyDepartureCalls(id, prefix, count);
    reject(prefix.slice(0, -1), count);
    reject([...prefix, calls[0]], count);
  }
  for (const count of [0, 3, 4, 8]) reject(calls.slice(0, count), count);
  for (const session of [0, 1, "0", "01"])
    reject(
      [{ cmd: "pattern_page", args: { ...peakPage, page: 1, id: session } }],
      1,
      session,
    );
  const swap = (i, j) => calls.with(i, calls[j]).with(j, calls[i]);
  verifyDepartureCalls(id, swap(2, 4), 7);
  const change = (i, patch) =>
    calls.with(i, { ...calls[i], args: { ...calls[i].args, ...patch } });
  for (const wrong of [
    swap(0, 1),
    swap(1, 2),
    swap(4, 5),
    swap(5, 6),
    calls.with(2, calls[4]),
    change(0, { bucket: 180 }),
    change(1, { page: 1 }),
    change(2, { index: 1 }),
    change(3, { sample: "last" }),
    change(4, { bucket: 1020 }),
    calls.with(5, { cmd: "locate_minute", args: { id } }),
    change(5, { id: previousId }),
    change(6, { offset: 8192 }),
  ])
    reject(wrong);
});

const {
  overlapFixture,
  holdTimeline,
  verifyTimelineCalls,
  verifyPress,
} = require("./overlap.cjs");
const installTimeline = new Function(
  "window",
  `return (${holdTimeline})(window, ${installInvoke})`,
);
const secondPage = { id, page: 1 };

test("overlapping peaks are on opposite pages with a unique final ERROR maximum", () => {
  assert(Buffer.isBuffer(overlapFixture));
  const lines = overlapFixture.toString().trimEnd().split(/\r?\n/);
  assert.equal(lines.length, 33);
  for (const [i, line] of lines.entries()) {
    const minute = String(Math.min(i, 31)).padStart(2, "0");
    const level = i ? "ERROR" : "WARN";
    assert(line.startsWith(`1970-01-01 00:${minute}:00,000 [main] ${level} `));
  }
});

async function timelineBridge() {
  const options = {};
  let expected;
  const core = Object.freeze({
    invoke(cmd, args, config) {
      assert.equal(this, core);
      assert.equal(cmd, expected.cmd);
      assert.equal(args, expected.args);
      assert.equal(config, options);
      const { value } = expected;
      expected = null;
      return Promise.resolve(value);
    },
  });
  const host = Object.freeze({ core });
  const win = { __TAURI__: host };
  const hold = installTimeline(win);
  function read(cmd, args, value = timelineReply) {
    expected = { cmd, args, value };
    const result = win.__TAURI__.core.invoke(cmd, args, options);
    assert.equal(expected, null);
    return result;
  }
  await read("begin_open", sessionSteps.begin_open, null);
  const summary = await read("open_log", sessionSteps.open_log, publication);
  assert.equal(summary, publication);
  await read("open_progress", progress, null);
  assert.deepEqual(hold.report, { id, calls: [] });
  return {
    ...hold,
    read,
    restore() {
      assert(hold.finish());
      assert.equal(win.__TAURI__, host);
    },
  };
}

test("only the fulfilled second timeline page waits across the two peak clicks", async () => {
  const { read, report, held, release, restore } = await timelineBridge();
  const patterns = (bucket) => read("pattern_page", { id, page: 0, bucket });
  const first = () => read("timeline_page", sessionReads.timeline_page);
  await first();
  await patterns(null);
  verifyTimelineCalls(report, "open");
  const { promise, resolve } = Promise.withResolvers();
  let delivered = false;
  const pending = read("timeline_page", secondPage, promise).then((page) => {
    delivered = true;
    return page;
  });
  await patterns(1860);
  assert(!held() && !release());
  resolve(timelineReply);
  await new Promise(setImmediate);
  assert(held() && !delivered);
  verifyTimelineCalls(report, "held");
  assert(release());
  assert.equal(await pending, timelineReply);
  assert(!held() && !release());
  await patterns(0);
  await first();
  verifyTimelineCalls(report, "done");
  const { calls } = report;
  const change = (i, patch) =>
    calls.with(i, { ...calls[i], args: { ...calls[i].args, ...patch } });
  for (const wrong of [
    calls.slice(0, -1),
    calls.with(1, calls[0]),
    change(2, { page: 0 }),
    change(3, { bucket: 0 }),
    change(4, { bucket: null }),
    change(5, { id: previousId }),
  ])
    assert.throws(
      () => verifyTimelineCalls({ id, calls: wrong }, "done"),
      assert.AssertionError,
    );
  for (let i = 0; i < 2; ++i)
    assert.equal(await read("timeline_page", secondPage), timelineReply);
  assert.equal(calls.length, 7);
  assert.throws(
    () => verifyTimelineCalls(report, "done"),
    assert.AssertionError,
  );
  restore();
});

test("timeline hold passes through failures, empty pages and other sessions", async () => {
  for (const [args, value] of [
    [secondPage, { rows: [] }],
    [secondPage, { rows: { length: 1 } }],
    [{ id: previousId, page: 1 }, timelineReply],
  ]) {
    const { read, held, restore } = await timelineBridge();
    assert.equal(await read("timeline_page", args, value), value);
    assert(!held());
    restore();
  }
  const { read, restore } = await timelineBridge();
  const failure = new Error("timeline failed");
  await assert.rejects(
    read("timeline_page", secondPage, Promise.reject(failure)),
    (error) => error === failure,
  );
  restore();
});

test("timeline cleanup releases a held page and never strands a late reply", async () => {
  for (const early of [true, false]) {
    const { read, held, restore } = await timelineBridge();
    const { promise, resolve } = Promise.withResolvers();
    const pending = read("timeline_page", secondPage, promise);
    if (!early) {
      resolve(timelineReply);
      await promise;
      assert(held());
    }
    restore();
    if (early) resolve(timelineReply);
    assert.equal(await pending, timelineReply);
    assert(!held());
  }
});

test("WARN stays under the trusted press through delivery until one release and click", () => {
  const point = [40, 25];
  const before = [10, 20, 70, 30];
  const types = ["pointerdown", "pointerup", "click"];
  const events = types.map((type) => [type, true, true, ...point]);
  const pressed = {
    point,
    before,
    box: [10.5, 20, 70, 30],
    hit: true,
    same: true,
    focused: true,
    events: events.slice(0, 1),
  };
  const moved = { box: [10, 61, 70, 71], hit: false };
  const released = { ...pressed, ...moved, events };
  for (const stage of ["pressed", "delivered"]) {
    verifyPress(pressed, stage);
    for (const change of [
      { box: [10, 20, 70, 31] },
      { hit: false },
      { focused: false },
      { same: false },
      { events: [] },
      { events },
      { events: [events[0].with(1, false)] },
    ])
      assert.throws(
        () => verifyPress({ ...pressed, ...change }, stage),
        assert.AssertionError,
      );
  }
  verifyPress(released, "released");
  for (const change of [
    { same: false },
    { focused: false },
    { before: moved.box },
    { events: events.slice(0, 2) },
    { events: [...events, events[2]] },
    { events: events.with(1, events[1].with(2, false)) },
    { events: events.with(2, events[2].with(3, 41)) },
  ])
    assert.throws(
      () => verifyPress({ ...released, ...change }, "released"),
      assert.AssertionError,
    );
});

test("delayed jumps arm one page at a time and keep one extra read as evidence", async () => {
  for (const last of ["reading", "partial"]) {
    const { read, report, arm, held, release, restore } =
      await timelineBridge();
    const patterns = (bucket) => read("pattern_page", { id, page: 0, bucket });
    const timeline = (page) => read("timeline_page", { id, page });
    await timeline(0);
    await patterns(null);
    const first = timeline(1);
    await patterns(1860);
    assert(release());
    assert.equal(await first, timelineReply);
    await timeline(0);
    assert.equal(arm(1), false);
    await patterns(0);
    verifyTimelineCalls(report, "done");

    for (const [stage, page, bucket] of [
      ["reading", 1, 1860],
      ["partial", 0, 0],
    ]) {
      assert.equal(arm(1 - page), false);
      assert.equal(arm(page), true);
      assert.equal(arm(page), false);
      let delivered = false;
      const pending = timeline(page).then((value) => {
        delivered = true;
        return value;
      });
      await patterns(bucket);
      await new Promise(setImmediate);
      assert(held() && !delivered);
      assert.equal(arm(1 - page), false);
      verifyTimelineCalls(report, stage);
      const { calls } = report;
      for (const [index, patch] of [
        [calls.length - 2, { page: 1 - page }],
        [calls.length - 2, { id: previousId }],
        [calls.length - 1, { bucket: 1860 - bucket }],
      ]) {
        const { cmd, args } = calls[index];
        const wrong = calls.with(index, { cmd, args: { ...args, ...patch } });
        assert.throws(
          () => verifyTimelineCalls({ id, calls: wrong }, stage),
          assert.AssertionError,
        );
      }
      if (stage === last) {
        const count = calls.length;
        await patterns(bucket);
        await patterns(bucket);
        assert.equal(calls.length, count + 1);
        assert.throws(
          () => verifyTimelineCalls(report, stage),
          assert.AssertionError,
        );
        restore();
      } else {
        assert(release());
      }
      assert.equal(await pending, timelineReply);
      assert(!held() && !release());
      if (stage === last) break;
    }
  }
});

test("delayed delivery preserves visible patterns or reveals the selected minute", () => {
  const { verifyDelivery } = require("./overlap.cjs");
  const reading = {
    banner: 116,
    peak: 52,
    heading: [164, 184],
    pattern: [247, 300],
    exposed: false,
    row: null,
  };
  const partial = { ...reading, peak: 118, exposed: true };
  const aligned = {
    top: -67,
    bottom: -34,
    list: [-178, -34],
    hit: false,
    tab: 0,
  };
  const revealed = {
    top: 116,
    bottom: 149,
    list: [116, 260],
    hit: true,
    tab: 0,
  };
  for (const reveal of [false, true]) {
    const before = reveal ? partial : reading;
    const row = reveal ? revealed : aligned;
    const after = { ...reading, peak: 16, row };
    const reject = (start, end) =>
      assert.throws(
        () =>
          verifyDelivery({ ...before, ...start }, { ...after, ...end }, reveal),
        assert.AssertionError,
      );
    verifyDelivery(before, after, reveal);
    reject({ banner: 0, peak: reveal ? 2 : 0 }, { banner: 0 });
    reject({}, { banner: 115 });
    reject({ row });
    reject({ exposed: !reveal });
    reject({ peak: 117 });
    reject({}, { row: null });
    for (const patch of [
      { tab: -1 },
      { bottom: row.top },
      { list: [row.top + 1, row.bottom] },
      { list: [row.top, row.bottom - 1] },
    ])
      reject({}, { row: { ...row, ...patch } });
    if (reveal) {
      verifyDelivery(
        before,
        { ...after, heading: [500, 520], pattern: [530, 583] },
        true,
      );
      reject({}, { row: { ...row, hit: false } });
      reject({}, { row: { ...row, top: 115, list: [115, 259] } });
      reject({}, { row: { ...row, top: 488, bottom: 521, list: [488, 632] } });
    } else {
      verifyDelivery(
        { ...before, peak: 116 },
        { ...after, heading: [164.5, 184.5] },
        false,
      );
      reject({}, { heading: [165, 184] });
      reject({}, { pattern: [247, 301] });
      for (const hidden of [{ heading: [115, 135] }, { pattern: [468, 521] }])
        reject(hidden, hidden);
    }
  }
});
