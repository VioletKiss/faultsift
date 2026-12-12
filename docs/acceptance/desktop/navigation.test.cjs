const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { probePort, connect } = require("../v0.1.0/run_desktop.cjs");
const { runIsolated } = require("./run_navigation.cjs");
const { fixture } = require("./navigation.cjs");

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
