// Runs against an isolated Windows desktop instance and the two generated fixtures.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const assert = require("node:assert/strict");

async function until(label, probe, timeoutMs = 10000) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    const result = await probe();
    if (result) return result;
    await sleep(50);
  }
  throw new Error("Timed out: " + label);
}

function powershell(script, args) {
  const child = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NoLogo",
      "-NonInteractive",
      "-File",
      path.join(__dirname, script),
      ...args,
    ],
    { windowsHide: true, stdio: "inherit" },
  );
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(script + " exited " + code)),
    );
  });
}

// Check independent host CPU observations before the click, without rereading
// the full growing CSV or performing extra IPC while the scan is measured.
function recentScanActivity(csv, startMs, clickedMs) {
  const fd = fs.openSync(csv, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const head = Buffer.alloc(Math.min(2048, size));
    fs.readSync(fd, head, 0, head.length, 0);
    const header = head
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)[0]
      .split(",");
    const columns = ["utc_ms", "sample_ms", "root_cpu_ms"].map((name) => {
      const index = header.indexOf(name);
      assert(index >= 0, "Missing memory.csv column: " + name);
      return index;
    });
    const tail = Buffer.alloc(Math.min(64 * 1024, size));
    const read = fs.readSync(fd, tail, 0, tail.length, size - tail.length);
    // Skip a partial first row (or the header) and any incomplete final row.
    const lines = tail.toString("utf8", 0, read).split(/\r?\n/).slice(1, -1);
    const cutoff = Math.max(startMs, clickedMs - 3000);
    const observations = lines
      .map((line) => {
        const fields = line.split(",");
        return columns.map((index) => Number(fields[index]));
      })
      .filter(
        ([utc, sampleMs]) => utc >= cutoff && utc + sampleMs <= clickedMs,
      );
    assert(
      observations.length >= 2,
      "Insufficient pre-cancel host CPU observations",
    );
    const first = observations[0],
      last = observations.at(-1);
    const cpuDeltaMs = last[2] - first[2];
    assert(
      cpuDeltaMs > 0,
      "Host CPU did not advance while the replacement was pending",
    );
    return {
      firstUtcMs: first[0],
      lastUtcMs: last[0],
      cpuDeltaMs,
      samples: observations.length,
    };
  } finally {
    fs.closeSync(fd);
  }
}

function probePort(profile, read = fs.readFileSync) {
  for (const dir of [profile, path.join(profile, "EBWebView")]) {
    let contents;
    try {
      contents = read(path.join(dir, "DevToolsActivePort"), "utf8");
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "EBUSY") continue;
      throw error;
    }
    // A numeric prefix can name a different port while WebView2 is writing.
    if (!contents.includes("\n")) continue;
    const line = contents.split(/\r?\n/, 1)[0];
    assert(
      /^[1-9]\d{0,4}$/.test(line) && Number(line) <= 65535,
      "Invalid WebView2 debugging port",
    );
    return Number(line);
  }
}

async function connect(profile, request = fetch) {
  const port = await until(
    "private WebView2 debugging port",
    () => probePort(profile),
    30000,
  );
  let firstRequest = true;
  const tab = await until("packaged desktop document", async () => {
    let response;
    try {
      response = await request("http://127.0.0.1:" + port + "/json/list", {
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      if (
        firstRequest &&
        error instanceof TypeError &&
        error.cause?.message === "bad port"
      ) {
        const rejected = new Error("Fetch rejected WebView2 port " + port, {
          cause: error,
        });
        rejected.code = "ERR_WEBVIEW_PORT_REJECTED";
        throw rejected;
      }
      throw error;
    }
    firstRequest = false;
    return (await response.json()).find(
      (t) =>
        t.type === "page" &&
        ["http://tauri.localhost", "https://tauri.localhost"].includes(
          new URL(t.url).origin,
        ),
    );
  });
  const url = new URL(tab.webSocketDebuggerUrl);
  assert(
    ["127.0.0.1", "localhost"].includes(url.hostname) &&
      Number(url.port) === port,
  );
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  const pending = new Map();
  let sequence = 0;
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  async function evaluate(expression) {
    const id = ++sequence;
    let timer;
    try {
      const reply = new Promise((resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Timed out reading test webview")),
          15000,
        );
        pending.set(id, resolve);
      });
      socket.send(
        JSON.stringify({
          id,
          method: "Runtime.evaluate",
          params: { expression, returnByValue: true },
        }),
      );
      const msg = await reply;
      if (msg.error || msg.result.exceptionDetails)
        throw Error(JSON.stringify(msg.error || msg.result.exceptionDetails));
      return msg.result.result.value;
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }
  return { socket, evaluate };
}

async function main() {
  const [exePath, inputDir, outputDir] = process.argv
    .slice(2, 5)
    .map((x) => path.resolve(x));
  const accessMode = process.argv[5] ?? "closed-writer";
  const acceptanceMode = process.argv[6] ?? "standard";
  const lowMemory = acceptanceMode === "low-memory";
  // One independently calibrated open/cancel pair per process for interleaving.
  const progress = process.argv[7] === "progress";
  // The paired run must work identically without a backend probe or progress UI.
  const paired = process.argv[7] === "paired";
  const comparison = progress || paired ? undefined : process.argv[7];
  const singleOpen = !!comparison || progress || paired;
  const calibrated = lowMemory || singleOpen;
  if (
    !exePath ||
    !inputDir ||
    !outputDir ||
    !["closed-writer", "idle-writer"].includes(accessMode) ||
    !["standard", "low-memory"].includes(acceptanceMode) ||
    (paired && accessMode !== "closed-writer") ||
    (comparison !== undefined &&
      (!["25", "50", "70"].includes(comparison) ||
        accessMode !== "closed-writer")) ||
    process.argv.length > 8
  )
    throw Error(
      "Usage: node run_desktop.cjs EXE FIXTURES NEW_RUN_DIR [closed-writer|idle-writer] [standard|low-memory] [25|50|70|progress|paired]",
    );
  const oracle = JSON.parse(
    fs.readFileSync(path.join(inputDir, "oracle.json"), "utf8"),
  );
  const logPath = path.join(inputDir, "rc-desktop.log");
  const fixtureBytes = fs.statSync(logPath).size;
  const ramBytes = os.totalmem();
  assert.equal(fixtureBytes, oracle.bytes);
  if (lowMemory) {
    assert(
      fixtureBytes > ramBytes,
      "Low-memory mode requires a fixture larger than total physical RAM",
    );
  }
  const sentinelPath = path.join(inputDir, "rc-sentinel.log");
  assert(
    fs.statSync(sentinelPath).size <= 8192,
    "Expected a single-page sentinel",
  );
  const sentinelBytes = fs.readFileSync(sentinelPath);
  fs.mkdirSync(outputDir); // Each run has its own profile, statistics and timestamps.
  const profile = path.join(outputDir, "webview");
  fs.mkdirSync(profile);
  const csv = path.join(outputDir, "memory.csv"),
    stop = path.join(outputDir, "stop");
  const report = {
    measurement: process.argv[7],
    accessMode,
    acceptanceMode,
    fixtureBytes,
    exeSha256: crypto
      .createHash("sha256")
      .update(fs.readFileSync(exePath))
      .digest("hex"),
    fixtureSha256: oracle.sha256,
    machine: {
      os: os.version(),
      kernel: os.release(),
      cpu: os.cpus()[0].model,
      logicalCpus: os.cpus().length,
      ramBytes,
      node: process.version,
    },
    trials: [],
    fileSelections: [],
    missedCancelAttempts: [],
    checks: [],
  };
  const save = () =>
    fs.writeFileSync(
      path.join(outputDir, "run.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
  const app = spawn(exePath, [], {
    windowsHide: true,
    stdio: comparison ? ["ignore", "ignore", "pipe"] : "ignore",
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        "--remote-debugging-port=0 --remote-debugging-address=127.0.0.1",
    },
  });
  if (comparison) {
    const lines = require("node:readline").createInterface({
      input: app.stderr,
    });
    report.backends = [];
    lines.on("line", (line) => {
      const match = /^FS041 (\d+) (Mapped|Buffered) (.+)$/.exec(line);
      if (match && Number(match[1]) === fixtureBytes)
        report.backends.push({ backend: match[2], fallback: match[3] });
    });
  }
  let socket,
    sampler,
    sampleError,
    writer,
    pickNumber = 0;
  try {
    // This open handle is never written. Its write access conflicts with the
    // restrictive stability handle required for the Windows mapping backend.
    if (accessMode === "idle-writer") writer = fs.openSync(logPath, "r+");
    await new Promise((resolve, reject) => {
      app.once("spawn", resolve);
      app.once("error", reject);
    });
    const web = await connect(profile);
    socket = web.socket;
    const evaluate = web.evaluate;
    await until("landing", () =>
      evaluate("!!document.querySelector('.landing .primary')"),
    );
    report.userAgent = await evaluate("navigator.userAgent");
    sampler = powershell("sample_memory.ps1", [
      "-RootId",
      String(app.pid),
      "-CsvPath",
      csv,
      "-StopFile",
      stop,
      "-IntervalMs",
      "100",
    ]).catch((e) => {
      sampleError = e;
    });
    await until("first memory observation", () => {
      if (sampleError) throw sampleError;
      return (
        fs.existsSync(csv) &&
        fs.readFileSync(csv, "utf8").trim().split("\n").length >= 2
      );
    });
    const baseline = Date.now();
    await sleep(2000);
    report.trials.push({
      kind: "baseline",
      startMs: baseline,
      endMs: Date.now(),
    });
    // Install the DOM observer before the dialog accepts the file. It timestamps
    // the first rendered investigation with both result panels populated.
    async function pick(name) {
      await evaluate(`(() => {
        window.rcObserver?.disconnect();
        window.rcReadyMs = null;
        window.rcScanError = null;
        window.rcProgress = {updates:0, last:0, stopping:false};
        window.rcObserver = new MutationObserver(() => {
          if (${progress && name === "rc-desktop.log"}) {
            const bar = document.querySelector('.scan progress');
            if (bar) {
              const label = document.querySelector('.scan-label span').textContent.replaceAll(',', '');
              const [done, total] = (label.match(/[0-9]+/g) ?? []).map(Number);
              const p = window.rcProgress;
              if (total !== ${fixtureBytes} || !(done >= p.last && done <= total) ||
                  bar.value !== Math.floor(done * 1000 / total) / 10 ||
                  (p.stopping && done !== p.last)) window.rcScanError = label;
              if (done > p.last) {
                p.last = done;
                p.updates++;
              }
              if (document.querySelector('.open-progress button').disabled) p.stopping = true;
            }
          }
          const alert = document.querySelector('[role=alert]');
          if(alert) window.rcScanError = alert.textContent;
          if (document.querySelector('.file-heading h1')?.textContent === ${JSON.stringify(name)} &&
              !document.querySelector('.banner[role=status]') && document.querySelector('.bucket') &&
              document.querySelector('.pattern')) {
            window.rcReadyMs = Date.now(); window.rcObserver.disconnect();
          }
        });
        // For paired runs watch panel insertion without observing progress ticks.
        window.rcObserver.observe(document.body,{subtree:true,childList:true,characterData:${!paired},attributes:${!paired}});
        document.querySelector('.open-controls .primary').click();
      })()`);
      const stamp = path.join(outputDir, "confirm-" + ++pickNumber + ".txt");
      const memory = () => ({ atMs: Date.now(), availableBytes: os.freemem() });
      const observations = calibrated ? [memory()] : [];
      const timer = calibrated
        ? setInterval(() => observations.push(memory()), 50)
        : null;
      try {
        await powershell("choose_fixture.ps1", [
          "-RootId",
          String(app.pid),
          "-FilePath",
          path.join(inputDir, name),
          "-StampFile",
          stamp,
        ]);
      } finally {
        clearInterval(timer);
      }
      // The chooser helper returns only after it observes the dialog dismissed.
      const afterConfirmation = calibrated ? memory() : null;
      const start = Number(fs.readFileSync(stamp, "utf8"));
      assert(Number.isSafeInteger(start) && start > 0);
      const selection = { name, startMs: start };
      if (calibrated) {
        const beforeConfirmation = observations.findLast((s) => s.atMs < start);
        assert(beforeConfirmation && afterConfirmation.atMs >= start);
        selection.pickerMemory = { beforeConfirmation, afterConfirmation };
        report.fileSelections.push(selection);
      }
      return selection;
    }
    const waitReady = () =>
      until(
        "ready timeline and patterns",
        async () => {
          const [ready, error] = await evaluate(
            "[window.rcReadyMs,window.rcScanError]",
          );
          if (error) throw Error(error);
          if (sampleError) throw sampleError;
          return ready;
        },
        (lowMemory ? 120 : 30) * 60000,
      );

    async function sentinel() {
      await pick("rc-sentinel.log");
      await waitReady();
      assert.equal(
        await evaluate("document.querySelector('.pattern strong').textContent"),
        "sentinel.Ready",
      );
    }

    const { verifyDesktop } = require("./verify_desktop.cjs");
    const verifyCurrentLog = () =>
      verifyDesktop({ evaluate, until, oracle, logPath });
    async function readProgress(cancelled) {
      if (!progress) return;
      const p = await evaluate("window.rcProgress");
      assert(p.updates > 1 && p.stopping === cancelled, JSON.stringify(p));
      return p;
    }
    // Take the state and, only when the old document still has an active
    // replacement, issue the click in the same WebView event-loop turn.
    const inspect = `(() => {
      const banner = document.querySelector('.banner[role=status]');
      const cancel = banner?.querySelector('button');
      return {
        origin: location.origin, observedMs: Date.now(),
        title: document.querySelector('.file-heading h1')?.textContent ?? null,
        alert: document.querySelector('[role=alert]')?.textContent ?? null,
        error: window.rcScanError, busy: !!banner, readyMs: window.rcReadyMs,
        cancelEnabled: !!cancel && !cancel.disabled,
        bucket: !!document.querySelector('.bucket'), pattern: !!document.querySelector('.pattern')
      };
    })()`;
    async function cancelTrial(
      targetDelayMs,
      calibrationFraction,
      calibrationMs,
      attempt = 1,
    ) {
      // Force the evidence panel to mount after cancellation, so the read
      // cannot succeed by reusing the source page from the preceding trial.
      await until("sentinel ready with no open source page", () =>
        evaluate(
          "document.querySelector('.pattern strong')?.textContent === 'sentinel.Ready' && !!document.querySelector('.no-source') && !document.querySelector('pre mark')",
        ),
      );
      console.log(
        "Cancelling pending replacement at target",
        targetDelayMs,
        "ms, attempt",
        attempt,
      );
      const { startMs, pickerMemory } = await pick("rc-desktop.log");
      const targetMs = startMs + targetDelayMs;
      if (progress) {
        await until(
          "quarter of file scanned",
          () =>
            evaluate(
              `window.rcProgress.last >= ${fixtureBytes / 4} || window.rcReadyMs || window.rcScanError`,
            ),
          30 * 60000,
        );
      } else {
        await sleep(Math.max(0, targetMs - Date.now()));
      }
      const action = await evaluate(`(() => {
        const state = ${inspect};
        const cancel = document.querySelector('.banner[role=status] button');
        if(!['http://tauri.localhost','https://tauri.localhost'].includes(state.origin) ||
           state.alert !== null || state.error !== null || state.readyMs !== null ||
           !state.cancelEnabled || state.title !== 'rc-sentinel.log') return {state};
        window.rcCancel = null;
        const observer = new MutationObserver(() => {
          if(!document.querySelector('.banner[role=status]')) {
            window.rcCancel = {endMs:Date.now(),responseMs:performance.now()-clicked}; observer.disconnect();
          }
        });
        observer.observe(document.body,{childList:true,subtree:true});
        const clicked = performance.now(), wall = Date.now();
        cancel.click(); return {state, clickedMs:wall};
      })()`);
      const clickedMs = action.clickedMs;
      if (clickedMs === undefined) {
        let state = action.state;
        const replacementVisible = (s) =>
          ["http://tauri.localhost", "https://tauri.localhost"].includes(
            s.origin,
          ) &&
          s.title === "rc-desktop.log" &&
          !s.busy &&
          s.alert === null &&
          s.error === null;
        if (calibrated && replacementVisible(state)) {
          // Publishing the heading can precede the two page queries. Wait for
          // those panels before classifying the attempt as a completed open.
          if (!state.readyMs || !state.bucket || !state.pattern) {
            try {
              state = await until("published replacement panels", async () => {
                state = await evaluate(inspect);
                if (!replacementVisible(state))
                  throw Error("Replacement changed");
                return state.readyMs && state.bucket && state.pattern
                  ? state
                  : false;
              });
            } catch (e) {
              throw Error(e.message + ": " + JSON.stringify(state));
            }
          }
          assert(
            state.readyMs > startMs && state.readyMs <= state.observedMs,
            JSON.stringify(state),
          );
          const missed = {
            startMs,
            targetMs,
            targetDelayMs,
            readyMs: state.readyMs,
            observedMs: state.observedMs,
            pickerMemory,
            calibrationMs,
            calibrationFraction,
            attempt,
            diagnostics: state,
          };
          report.missedCancelAttempts.push(missed);
          save();
          console.log(
            "Replacement already ready after",
            missed.readyMs - startMs,
            "ms;",
            JSON.stringify(state),
          );
          missed.check = await verifyCurrentLog();
          save();
          return missed.readyMs - startMs;
        }
        throw Error(
          "Unexpected replacement state at cancellation: " +
            JSON.stringify(state),
        );
      }
      // Capture pre-click CPU samples while they are still in the CSV tail.
      const scanActivity = calibrated
        ? recentScanActivity(csv, startMs, clickedMs)
        : undefined;
      const result = await until(
        "cancellation completed",
        () => evaluate("window.rcCancel"),
        lowMemory ? 10 * 60000 : 60000,
      ).catch(async (e) => {
        throw Error(e.message + ": " + JSON.stringify(await evaluate(inspect)));
      });
      const settled = await evaluate(inspect);
      assert(
        settled.title === "rc-sentinel.log" &&
          !settled.busy &&
          settled.alert === null &&
          settled.error === null &&
          settled.readyMs === null,
        "Unexpected state after cancellation: " + JSON.stringify(settled),
      );
      await evaluate("document.querySelector('.pattern').click()");
      const evidence = await until("fresh sentinel evidence", () =>
        evaluate(`(() => {
        const mark = document.querySelector('pre mark');
        const toolbar = document.querySelector('.source-toolbar span');
        if (!mark || !toolbar) return false;
        return { text:mark.textContent, location:toolbar.textContent };
      })()`),
      );
      const observedBytes = Buffer.from(evidence.text, "utf8");
      assert(
        observedBytes.equals(sentinelBytes),
        "Retained evidence differs from the sentinel file",
      );
      const location = /^样本行 (\d+)–(\d+) · 字节 \[(\d+),\s*(\d+)\)$/.exec(
        evidence.location,
      );
      assert(location, evidence.location);
      const [firstLine, lastLine, start, end] = location.slice(1).map(Number);
      assert.deepEqual(
        [firstLine, lastLine, start, end],
        [1, 1, 0, sentinelBytes.length],
      );
      const retainedEvidence = {
        firstLine,
        lastLine,
        start,
        end,
        sha256: crypto.createHash("sha256").update(observedBytes).digest("hex"),
      };
      await evaluate("document.querySelector('.bucket').click()");
      report.trials.push({
        kind: "cancel",
        progress: await readProgress(true),
        startMs,
        clickedMs,
        delayMs: calibrated ? clickedMs - startMs : targetDelayMs,
        targetDelayMs,
        calibrationMs,
        calibrationFraction,
        attempt,
        pickerMemory,
        scanActivity,
        retainedEvidence,
        ...result,
        retained: "sentinel.Ready",
      });
      save();
      console.log(
        "Cancelled replacement after",
        clickedMs - startMs,
        "ms; UI recovered in",
        result.responseMs,
        "ms",
      );
    }

    async function openTrial(index) {
      console.log("Opening large fixture, complete trial", index);
      const { startMs, pickerMemory } = await pick("rc-desktop.log");
      const timer = setInterval(() => {
        console.log(
          "Open",
          index,
          "awaiting populated panels;",
          Date.now() - startMs,
          "ms elapsed",
        );
      }, 30000);
      let endMs;
      try {
        endMs = await waitReady();
      } finally {
        clearInterval(timer);
      }
      assert(endMs > startMs);
      report.trials.push({
        kind: "open",
        progress: await readProgress(false),
        startMs,
        endMs,
        openMs: endMs - startMs,
        pickerMemory,
      });
      save();
      console.log("Open", index, "ready in", endMs - startMs, "ms");
      report.checks.push(await verifyCurrentLog());
      save();
      console.log("Open", index, "passed evidence checks");
      return endMs - startMs;
    }

    await sentinel();
    if (calibrated) {
      const openTimes = [await openTrial(1)];
      for (let index = 2; index <= (singleOpen ? 1 : 3); index++) {
        await sentinel();
        openTimes.push(await openTrial(index));
      }
      const calibrationMs = Math.min(...openTimes);
      console.log("Calibrated open:", calibrationMs, "ms");
      await sentinel();
      const fractions = paired
        ? [0.5]
        : progress
          ? [0.25]
          : comparison
            ? [Number(comparison) / 100]
            : [0.1, 0.5, 0.7];
      for (const fraction of fractions) {
        let delay = Math.round(calibrationMs * fraction);
        for (let attempt = 1; attempt <= 3; attempt++) {
          const missedOpenMs = await cancelTrial(
            delay,
            fraction,
            calibrationMs,
            attempt,
          );
          if (missedOpenMs === undefined) break;
          await sentinel();
          if (attempt === 3)
            throw Error(
              "No in-flight cancellation obtained in three attempts at fraction " +
                fraction,
            );
          delay = Math.max(
            1,
            Math.min(
              Math.floor(delay / 2),
              Math.round(missedOpenMs * fraction),
            ),
          );
        }
      }
    } else {
      for (const delayMs of [1000, 2000, 3000]) await cancelTrial(delayMs);
      for (let i = 1; i <= 3; i++) {
        if (i > 1) await sentinel();
        await openTrial(i);
      }
    }
    if (comparison) {
      assert.equal(
        report.backends.length,
        2 + report.missedCancelAttempts.length,
      );
      const first = report.backends[0].backend;
      assert(
        report.backends.every(
          (d) => d.backend === first && d.fallback === "None",
        ),
        "Expected one consistent backend without fallback",
      );
      console.log("Observed backend:", first);
    }
    report.status = "passed";
  } catch (e) {
    report.status = "failed";
    report.error = String(e.stack || e);
    throw e;
  } finally {
    socket?.close();
    if (sampler) {
      fs.writeFileSync(stop, "");
      await sampler;
    }
    if (app.pid && app.exitCode === null) app.kill();
    if (writer !== undefined) fs.closeSync(writer);
    if (sampleError) {
      report.status = "failed";
      report.samplerError = String(sampleError);
    }
    save();
    if (sampleError) throw sampleError;
  }
}
if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}

module.exports = { until, powershell, probePort, connect };
