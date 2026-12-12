// Fast Windows smoke check with a generated fixture and a fresh WebView2 profile.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { connect, powershell, until } = require("../v0.1.0/run_desktop.cjs");
const { fixture, verifyNavigation } = require("./navigation.cjs");

async function start(exe, profile) {
  const app = spawn(exe, [], {
    windowsHide: true,
    stdio: "ignore",
    timeout: 120000,
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        "--remote-debugging-port=0 --remote-debugging-address=127.0.0.1",
    },
  });
  await once(app, "spawn");
  return app;
}

async function runIsolated(run, report, launch, attach, verify) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const profile = path.join(run, "webview-" + attempt);
    fs.mkdirSync(profile);
    report.attempts = attempt;
    const app = await launch(profile);
    let web;
    try {
      try {
        web = await attach(profile);
      } catch (error) {
        if (error.code !== "ERR_WEBVIEW_PORT_REJECTED") throw error;
        report.rejectedPorts++;
        if (attempt === 2) throw error;
        // The allocated port was refused before any test interaction. The
        // finally block closes this instance before a new profile is used.
        continue;
      }
      await verify(web, app.pid);
      return;
    } finally {
      try {
        web?.socket.close();
      } finally {
        const exited = () => app.exitCode !== null || app.signalCode !== null;
        if (!exited()) app.kill();
        await until("desktop exit", exited);
      }
    }
  }
}

async function main() {
  assert(
    process.platform === "win32" && process.argv.length === 4,
    "Usage on Windows: node run_navigation.cjs EXE NEW_RUN_DIR",
  );
  const exe = path.resolve(process.argv[2]);
  const run = path.resolve(process.argv[3]);
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(exe)) hash.update(chunk);
  fs.mkdirSync(run);
  const report = {
    status: "failed",
    exeSha256: hash.digest("hex"),
    fixtureBytes: fixture.length,
    fixtureSha256: createHash("sha256").update(fixture).digest("hex"),
    attempts: 0,
    rejectedPorts: 0,
    checks: [],
  };
  try {
    const file = path.join(run, "rc-desktop.log");
    fs.writeFileSync(file, fixture, { flag: "wx" });
    await runIsolated(
      run,
      report,
      (profile) => start(exe, profile),
      connect,
      async (web, pid) => {
        async function pick() {
          const open = 'document.querySelector(".landing .primary:enabled")';
          await until("native picker button", () => web.evaluate("!!" + open));
          await web.evaluate(open + ".click()");
          await powershell("choose_fixture.ps1", [
            "-RootId",
            String(pid),
            "-FilePath",
            file,
          ]);
        }
        await verifyNavigation(web, pick, report.checks);
        assert(report.checks.length > 0);
      },
    );
    report.status = "passed";
  } finally {
    fs.writeFileSync(
      path.join(run, "run.json"),
      JSON.stringify(report, null, 2) + "\n",
      { flag: "wx" },
    );
  }
  console.log(
    "PASS desktop navigation",
    report.checks.length,
    "checks",
    report.exeSha256,
  );
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
module.exports = { runIsolated };
