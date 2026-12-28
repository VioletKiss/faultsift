// Fast Windows smoke check with generated fixtures and a fresh WebView2 profile.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { connect, powershell, until } = require("../v0.1.0/run_desktop.cjs");
const { fixture, verifyNavigation } = require("./navigation.cjs");
const { patternFixture } = require("./patterns.cjs");
const { classFixture } = require("./classes.cjs");
const { breakFixture } = require("./breaks.cjs");
const { frequencyFixture } = require("./frequency.cjs");
const { overlapFixture } = require("./overlap.cjs");
const { previewFixture, directionFixture } = require("./preview.cjs");

async function checkFixture(file, length, expected) {
  // Include one byte past the expected end to detect appended data.
  const after = createHash("sha256");
  for await (const chunk of fs.createReadStream(file, { end: length })) {
    after.update(chunk);
  }
  assert.equal(after.digest("hex"), expected, path.basename(file) + " changed");
}

async function withLockedByte(file, offset, test) {
  assert(
    Number.isSafeInteger(offset) && offset >= 0 && offset < fixture.length,
  );
  // The read-only helper holds one byte until stdin closes, including on
  // driver exit. Its one-byte reply avoids partial reads of a readiness line.
  const locker = spawn(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$ErrorActionPreference = 'Stop'
       $file = [IO.File]::Open($env:FS_FIXTURE, 'Open', 'Read', 'ReadWrite')
       try {
         $offset = [long]$env:FS_OFFSET
         if ($offset -ge $file.Length) { throw 'Missing fixture byte' }
         $file.Lock($offset, 1)
         [Console]::Write('L')
         $null = [Console]::ReadLine()
         $file.Unlock($offset, 1)
       } finally { $file.Dispose() }`,
    ],
    {
      env: { ...process.env, FS_FIXTURE: file, FS_OFFSET: String(offset) },
      windowsHide: true,
      stdio: ["pipe", "pipe", "inherit"],
      timeout: 45000,
    },
  );
  const closed = once(locker, "close");
  const earlyExit = closed.then(() => {
    throw new Error("Fixture lock released before the check finished");
  });
  try {
    const [reply] = await Promise.race([
      once(locker.stdout, "data"),
      earlyExit,
    ]);
    assert.equal(reply.toString(), "L", "Fixture lock not confirmed");
    await Promise.race([test(), earlyExit]);
  } finally {
    locker.stdin.end();
    const [code] = await closed;
    assert.equal(code, 0, "Fixture lock helper failed");
  }
}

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
    patternBytes: patternFixture.length,
    patternSha256: createHash("sha256").update(patternFixture).digest("hex"),
    previewBytes: previewFixture.length,
    previewSha256: createHash("sha256").update(previewFixture).digest("hex"),
    directionBytes: directionFixture.length,
    directionSha256: createHash("sha256")
      .update(directionFixture)
      .digest("hex"),
    classBytes: classFixture.length,
    classSha256: createHash("sha256").update(classFixture).digest("hex"),
    breakBytes: breakFixture.length,
    breakSha256: createHash("sha256").update(breakFixture).digest("hex"),
    frequencyBytes: frequencyFixture.length,
    frequencySha256: createHash("sha256")
      .update(frequencyFixture)
      .digest("hex"),
    overlapBytes: overlapFixture.length,
    overlapSha256: createHash("sha256").update(overlapFixture).digest("hex"),
    attempts: 0,
    rejectedPorts: 0,
    checks: [],
  };
  try {
    const file = path.join(run, "rc-desktop.log");
    const patterns = path.join(run, "rc-sentinel.log");
    const previews = path.join(run, "preview", "rc-desktop.log");
    const directions = path.join(run, "preview", "rc-sentinel.log");
    const classes = path.join(run, "classes", "rc-desktop.log");
    const breaks = path.join(run, "classes", "rc-sentinel.log");
    const frequency = path.join(run, "frequency", "rc-desktop.log");
    const overlap = path.join(run, "frequency", "rc-sentinel.log");
    fs.mkdirSync(path.dirname(previews));
    fs.mkdirSync(path.dirname(classes));
    fs.mkdirSync(path.dirname(frequency));
    fs.writeFileSync(file, fixture, { flag: "wx" });
    fs.writeFileSync(patterns, patternFixture, { flag: "wx" });
    fs.writeFileSync(previews, previewFixture, { flag: "wx" });
    fs.writeFileSync(directions, directionFixture, { flag: "wx" });
    fs.writeFileSync(classes, classFixture, { flag: "wx" });
    fs.writeFileSync(breaks, breakFixture, { flag: "wx" });
    fs.writeFileSync(frequency, frequencyFixture, { flag: "wx" });
    fs.writeFileSync(overlap, overlapFixture, { flag: "wx" });
    await runIsolated(
      run,
      report,
      (profile) => start(exe, profile),
      connect,
      async (web, pid) => {
        async function pick(selector, target) {
          const open = `document.querySelector('${selector} .primary:enabled')`;
          await until("native picker button", () => web.evaluate("!!" + open));
          await web.evaluate(open + ".click()");
          await powershell("choose_fixture.ps1", [
            "-RootId",
            String(pid),
            "-FilePath",
            target,
          ]);
        }
        async function pickLogback(input) {
          const select =
            "document.querySelector('.open-controls select:enabled')";
          await until("log format selector", () => web.evaluate("!!" + select));
          await web.evaluate(`
            ${select}.value = 'logback';
            ${select}.dispatchEvent(new Event('change', { bubbles: true }));
          `);
          assert.equal(await web.evaluate(select + ".value"), "logback");
          await pick(".open-controls", input);
        }
        await verifyNavigation(
          web,
          () => pick(".landing", file),
          report.checks,
          (offset, test) => withLockedByte(file, offset, test),
          () => pickLogback(patterns),
          () => pickLogback(previews),
          () => pickLogback(directions),
          () => pickLogback(classes),
          () => pickLogback(breaks),
          () => pickLogback(frequency),
          () => pickLogback(overlap),
        );
        assert.equal(report.checks.length, 212);
      },
    ).finally(async () => {
      const hashes = await Promise.allSettled([
        checkFixture(file, report.fixtureBytes, report.fixtureSha256),
        checkFixture(patterns, report.patternBytes, report.patternSha256),
        checkFixture(previews, report.previewBytes, report.previewSha256),
        checkFixture(directions, report.directionBytes, report.directionSha256),
        checkFixture(classes, report.classBytes, report.classSha256),
        checkFixture(breaks, report.breakBytes, report.breakSha256),
        checkFixture(frequency, report.frequencyBytes, report.frequencySha256),
        checkFixture(overlap, report.overlapBytes, report.overlapSha256),
      ]);
      for (const result of hashes)
        if (result.status === "rejected") throw result.reason;
    });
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
