// Windows recovery and profile acceptance, independent of the large RC fixtures.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { connect, powershell, until } = require("./run_desktop.cjs");
const { verifyProfiles } = require("./verify_profiles.cjs");

const record = (message, logger = "sentinel.Ready") =>
  `1970-01-01T00:05:00.000Z  WARN [ctx] 1 --- [app] [main] ${logger.padEnd(40)} : ${message}\n`;
const original = record("initial state");
const sentinel = record("retained session");
const patterns = 16385; // One more than the desktop limit in ADR-0008.

function fixtures(run) {
  function create(name, contents) {
    const dir = path.join(run, name);
    fs.mkdirSync(dir);
    const file = path.join(
      dir,
      name === "fresh" ? "rc-sentinel.log" : "rc-desktop.log",
    );
    fs.writeFileSync(file, contents, { flag: "wx" });
    return file;
  }
  const over = create("over", "");
  const fd = fs.openSync(over, "a");
  try {
    for (let i = 0; i < patterns; i++) {
      fs.writeSync(fd, record("retained session", "Logger" + i));
    }
  } finally {
    fs.closeSync(fd);
  }
  return {
    empty: create("empty", ""),
    old: create("old", original),
    fresh: create("fresh", sentinel),
    over,
  };
}

// Closing stdin releases the lock. The child also exits if the driver dies.
async function withLockedByte(file, test) {
  const locker = spawn(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$ErrorActionPreference='Stop'
     $f=[IO.File]::Open($env:RC_LOCK_FILE, 'Open', 'ReadWrite', 'ReadWrite')
     try {
       $f.Lock(0, 1)
       [Console]::WriteLine('locked')
       [Console]::ReadLine() | Out-Null
       $f.Unlock(0, 1)
     } finally { $f.Dispose() }`,
    ],
    {
      env: { ...process.env, RC_LOCK_FILE: file },
      windowsHide: true,
      stdio: ["pipe", "pipe", "inherit"],
      timeout: 45000,
    },
  );
  await once(locker, "spawn");
  let reply = "";
  locker.stdout.on("data", (chunk) => {
    reply += chunk;
  });
  try {
    await until("first byte locked", () => {
      assert.equal(locker.exitCode, null, "Lock helper exited early");
      return reply.trim() === "locked";
    });
    await test();
  } finally {
    locker.stdin.end("\n");
    try {
      await until(
        "unlock",
        () => locker.exitCode !== null || locker.signalCode !== null,
        5000,
      );
    } finally {
      if (locker.exitCode === null && !locker.signalCode) locker.kill();
    }
    assert.equal(locker.exitCode, 0, "Lock helper failed");
  }
}

async function exercise(run, report) {
  const files = fixtures(run);
  report.fixtureBytes = Object.fromEntries(
    Object.entries(files).map(([name, file]) => [name, fs.statSync(file).size]),
  );
  const profile = path.join(run, "webview");
  fs.mkdirSync(profile);
  const app = spawn(path.resolve(process.argv[2]), [], {
    windowsHide: true,
    stdio: "ignore",
    timeout: 360000,
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        "--remote-debugging-port=0 --remote-debugging-address=127.0.0.1",
    },
  });
  let socket, writer;
  try {
    await once(app, "spawn");
    const web = await connect(profile);
    socket = web.socket;
    const dom = (expr) =>
      web.evaluate(
        `(($, all) => (${expr}))(s => document.querySelector(s), s => [...document.querySelectorAll(s)])`,
      );
    const wait = (expr) => until(expr, () => dom(expr));
    const click = (selector) => dom(`$('${selector}:enabled').click()`);
    async function choose(file, shortcut = false) {
      if (shortcut) {
        await dom(
          "window.dispatchEvent(new KeyboardEvent('keydown',{key:'o',ctrlKey:true}))",
        );
      } else {
        await click(".recovery button");
      }
      assert.equal(app.exitCode, null);
      await powershell("choose_fixture.ps1", [
        "-RootId",
        String(app.pid),
        "-FilePath",
        file,
      ]);
      await wait(
        "!!$('.open-controls button:enabled') && !$('.open-progress')",
      );
    }
    async function check(step, tests) {
      const observation = await dom(`({
        width: innerWidth, height: innerHeight, scrollY,
        contentWidth: document.documentElement.scrollWidth,
        tests: {
          buttonsFit: all('button').every(b => {
            const r = b.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth;
          }),
          ${tests}
        }
      })`);
      report.checks.push({ step, ...observation });
      assert.equal(observation.width, 660, step);
      assert.equal(observation.height, 520, step);
      assert(observation.contentWidth <= 660, step);
      for (const [name, passed] of Object.entries(observation.tests)) {
        assert.equal(passed, true, step + " " + name);
      }
    }
    await wait("!!$('.landing .primary')");
    // Runtime.evaluate uses positive IDs. Verify the override through the DOM.
    socket.send(
      JSON.stringify({
        id: 0,
        method: "Emulation.setDeviceMetricsOverride",
        params: {
          width: 660,
          height: 520,
          deviceScaleFactor: 1,
          mobile: false,
        },
      }),
    );
    await wait("innerWidth === 660 && innerHeight === 520");
    await choose(files.empty, true);
    await check(
      "empty",
      `
      explained: $('.recovery [role=status] h1')?.textContent === '日志文件为空',
      noAlert: !$('[role=alert]'), canChoose: !!$('.recovery button:enabled')`,
    );

    // Keep write access from before the open through the mutation.
    writer = fs.openSync(files.old, "a");
    await choose(files.old);
    const ready =
      "!!$('.pattern strong') && !!$('.bucket') && !!$('.no-source')";
    await wait(ready);
    await withLockedByte(files.old, async () => {
      await click(".pattern");
      await wait("!!$('.evidence .read-failure button:enabled')");
      await check(
        "locked",
        `
        sourceRetryOnly: all('[role=alert]').length === 1 &&
          $('.evidence [role=alert]').textContent.includes('重试'),
        noSource: !$('pre'), selection: !!$('.pattern[aria-pressed=true]'),
        timeline: !!$('.bucket')`,
      );
    });
    await click(".evidence .read-failure button");
    await wait("!!$('pre mark')");
    const retained = `originalExact: $('pre mark')?.textContent === ${JSON.stringify(original)},
      selection: !!$('.pattern[aria-pressed=true]'), timeline: !!$('.bucket')`;
    await dom(
      "($('pre').focus(), window.scrollTo(0, document.body.scrollHeight))",
    );
    await check(
      "retry",
      `${retained}, noAlert: !$('[role=alert]'), scrolled: scrollY > 0`,
    );

    await choose(files.over, true);
    await wait(
      "!!$('.banner.error button') && document.activeElement === $('.banner.error button')",
    );
    await check(
      "capacity",
      `${retained},
      capacityHint: $('.banner.error[role=alert]').textContent.includes('容量上限'),
      focused: document.activeElement === $('.banner.error button'),
      inView: $('.banner.error').getBoundingClientRect().top >= 0 &&
        $('.banner.error').getBoundingClientRect().bottom <= innerHeight`,
    );
    await click(".banner.error button");
    await wait(
      "!$('.banner.error') && document.activeElement === $('.open-controls button:enabled')",
    );
    await check(
      "dismiss",
      `${retained}, noAlert: !$('[role=alert]'),
      focusReturned: document.activeElement === $('.open-controls button:enabled')`,
    );

    fs.writeSync(writer, "extra\n");
    fs.fsyncSync(writer);
    fs.closeSync(writer);
    writer = undefined;
    report.afterAppendBytes = fs.statSync(files.old).size;
    assert(report.afterAppendBytes > report.fixtureBytes.old);
    await click(".bucket");
    await wait("!!$('.recovery [role=alert]')");
    await check(
      "stale",
      `
      changed: $('.recovery [role=alert]').textContent.includes('已变化'),
      cleared: !$('.file-meta, .timeline, .patterns, .evidence, .bucket, .pattern, pre'),
      canChoose: !!$('.recovery button:enabled')`,
    );

    await choose(files.fresh);
    await wait(ready);
    await click(".pattern");
    await wait("!!$('pre mark')");
    await check(
      "fresh",
      `
      newFile: $('.file-heading h1')?.textContent === 'rc-sentinel.log',
      freshExact: $('pre mark').textContent === ${JSON.stringify(sentinel)},
      noAlert: !$('[role=alert]')`,
    );
    await click(".actions > button");
    await wait("!!$('.landing .primary:enabled')");
    await check(
      "closed",
      "landing: !!$('.landing'), cleared: !$('.workbench, [role=alert], pre')",
    );
    report.profiles = await verifyProfiles(web.evaluate, app.pid, run);
  } finally {
    socket?.close();
    if (app.pid && app.exitCode === null && !app.signalCode) app.kill();
    if (writer !== undefined) fs.closeSync(writer);
    if (app.pid)
      await until(
        "desktop exit",
        () => app.exitCode !== null || app.signalCode !== null,
      );
  }
}

async function main() {
  assert(
    process.platform === "win32" && process.argv.length === 4,
    "Usage on Windows: node run_recovery.cjs EXE NEW_RUN_DIR",
  );
  const run = path.resolve(process.argv[3]);
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(process.argv[2]))
    hash.update(chunk);
  fs.mkdirSync(run);
  const report = {
    status: "failed",
    exeSha256: hash.digest("hex"),
    patterns,
    checks: [],
  };
  try {
    await exercise(run, report);
    report.status = "passed";
  } finally {
    fs.writeFileSync(
      path.join(run, "run.json"),
      JSON.stringify(report, null, 2) + "\n",
      { flag: "wx" },
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
