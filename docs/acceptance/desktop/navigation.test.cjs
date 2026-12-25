const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { probePort, connect } = require("../v0.1.0/run_desktop.cjs");
const { runIsolated } = require("./run_navigation.cjs");
const {
  fixture,
  expectedPage,
  recordInput,
  verifyByte,
  verifyNotices,
  verifyRead,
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

test("the prelude interleaves malformed chunks and controls before a literal U+FFFD", () => {
  const { sampleStart } = expectedPage(-1);
  assert.equal(sampleStart, 207);
  assert.equal(
    fixture.subarray(191, sampleStart).toString("hex"),
    "ffe280aee282d89cffe281a9efbfbd0a",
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

test("a retained marker uses page-relative hex coordinates and must clear with its label", () => {
  const { start, end } = expectedPage(3);
  const state = {
    targets: [{ text: "95", offset: 3, visible: true }],
    addressLabel: `字节 ${start + 1} · 样本内`,
    byteValue: "0x95 · 十进制 149 · 非 ASCII 字节",
    focused: false,
  };
  verifyByte(state, start + 1, start, end, true, false);
  const cleared = (s) => verifyByte(s, null, start, end, false);
  cleared({ targets: [], addressLabel: null, byteValue: null });
  assert.throws(() => cleared({ ...state, targets: [], addressLabel: null }));
  assert.throws(() => cleared({ ...state, targets: [] }));
  assert.throws(() => cleared({ ...state, addressLabel: null }));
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
