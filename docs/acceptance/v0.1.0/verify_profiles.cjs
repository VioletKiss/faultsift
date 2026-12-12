"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { until, powershell } = require("./run_desktop.cjs");

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const orders = "orders.Primary";
const payments = "payments.Worker";

// FS-010, parser tests/headers.rs, and the two repeated failures from generate_fixture.py.
function fixture(profile) {
  function header(clock, level, logger) {
    const time = "2026-09-03 " + clock;
    const thread = "[main\xff\x00]"; // Opaque, invalid UTF-8 and NUL in every sample.
    const spring = level.padStart(5);
    const column = logger.padEnd(40) + " : ";
    if (profile === "springModern")
      return `2026-09-03T${clock}+08:00 ${spring} [ctx] 1 --- [app] ${thread} ${column}`;
    if (profile === "springClassic")
      return `${time} ${spring} 1 --- ${thread} ${column}`;
    const stamp = profile === "logback" ? time.replace(".", ",") : time;
    return `${stamp} ${thread} ${level.padEnd(5)} ${logger} - `;
  }
  const stack = [
    "java.lang.IllegalStateException: retry exhausted",
    "\tat payments.Dispatcher.run(Dispatcher.java:38)",
    "Caused by: java.net.SocketTimeoutException: upstream timed out",
    "\tat payments.Gateway.read(Gateway.java:1)",
  ].join("\r\n");
  const events = [
    header("10:15:59.998", "WARN", orders) + "dispatch failed orderId=101\r\n",
    header("10:15:59.999", "INFO", payments) +
      "payment failed orderId=451\r\n" +
      stack +
      "\r\n",
    header("10:16:00.000", "ERROR", orders) + "dispatch failed orderId=202\r\n",
    header("10:16:00.001", "ERROR", payments) +
      "payment failed orderId=452\r\n" +
      stack,
  ].map((event) => Buffer.from(event, "latin1"));
  const data = Buffer.concat(events);
  assert(data.length < 8192);
  return { data, events };
}

async function investigate(evaluate, pid, dir, profile) {
  const { data, events } = fixture(profile);
  const file = path.join(dir, profile, "rc-desktop.log");
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, data, { flag: "wx" });
  const read = (fn, ...args) =>
    evaluate("(" + fn.toString() + ")(..." + JSON.stringify(args) + ")");
  const wait = (label, fn, ...args) =>
    until(profile + " " + label, () => read(fn, ...args));
  const click = async (selector, index = 0) =>
    assert(
      await read(
        (selector, index) => {
          const button = document.querySelectorAll(selector)[index];
          if (!button || button.disabled || !button.getClientRects().length)
            return false;
          button.click();
          return true;
        },
        selector,
        index,
      ),
      selector,
    );

  await wait(
    "landing",
    () => !!document.querySelector(".landing select:enabled"),
  );
  await read((profile) => {
    const select = document.querySelector(".landing select");
    select.value = profile;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }, profile);
  assert.equal(
    await evaluate("document.querySelector('.landing select').value"),
    profile,
  );
  await click(".open-controls .primary");
  await powershell("choose_fixture.ps1", [
    "-RootId",
    String(pid),
    "-FilePath",
    file,
  ]);
  const result = await wait("summary", () => {
    if (document.querySelector("[role=alert]")) throw Error("Desktop alert");
    if (
      !document.querySelector(".timeline .pager") ||
      !document.querySelector(".panel.patterns .pager")
    )
      return false;
    const text = (selector, root = document) =>
      root.querySelector(selector).textContent;
    const count = (selector, root) =>
      Number(text(selector, root).replaceAll(",", ""));
    const meta = [...document.querySelectorAll(".file-meta > span")];
    return {
      profile: document.querySelector(".open-controls select").value,
      events: count("b", meta[0]),
      groups: count("b", meta[1]),
      bytes: Number(
        meta[2].textContent.replace(" 字节", "").replaceAll(",", ""),
      ),
      axis: text(".timeline header p"),
      diagnostics: text(".timeline footer"),
      buckets: [...document.querySelectorAll(".bucket")].map((row) => ({
        minute: text("time", row),
        warn: count(".warn", row),
        error: count(".error", row),
        patterns: count(".patterns", row),
      })),
      patterns: [...document.querySelectorAll(".pattern")].map((row) => ({
        logger: text("strong", row),
        count: count("b", row),
      })),
    };
  });
  const modern = profile === "springModern";
  const hour = modern ? "2026-09-03 02:" : "2026-09-03 10:";
  assert.deepEqual(result, {
    profile,
    events: 4,
    groups: 2,
    bytes: data.length,
    axis: modern ? "每分钟 · UTC" : "每分钟 · 日志本地时间",
    diagnostics: "缺失时间 0 · 无效时间 0",
    buckets: [
      { minute: hour + "15", warn: 1, error: 0, patterns: 2 },
      { minute: hour + "16", warn: 0, error: 2, patterns: 2 },
    ],
    patterns: [
      { logger: orders, count: 2 },
      { logger: payments, count: 2 },
    ],
  });
  result.fixtureSha256 = sha(data);
  // Select the second minute. First samples must still come from the first minute.
  await click(".bucket", 1);
  const scoped = await wait("minute counts", () => {
    if (
      !document.querySelector(".bucket[aria-pressed=true]") ||
      !document.querySelector(".panel.patterns .pager")
    )
      return false;
    return [...document.querySelectorAll(".pattern b")].map(
      (n) => n.textContent,
    );
  });
  assert.deepEqual(scoped, ["1 / 2", "1 / 2"]);
  for (const [group, pattern] of result.patterns.entries()) {
    pattern.minuteCounts = scoped[group];
    await click(".pattern", group);
    for (const [sample, label] of ["首个样本", "末个样本"].entries()) {
      if (sample) await click(".segmented button", 1);
      await wait(
        "sample",
        (logger, label) =>
          document.querySelector(".evidence header p")?.textContent ===
            logger + " · 全文件样本" &&
          document.querySelector(".segmented [aria-pressed=true]")
            ?.textContent === label &&
          !!document.querySelector(".source-toolbar button"),
        pattern.logger,
        label,
      );
      if (!sample) await click(".source-toolbar button");
      const view = await wait("hex", () => {
        if (!document.querySelector(".source-toolbar [aria-pressed=true]"))
          return false;
        const toolbar = document.querySelector(".source-toolbar");
        return {
          title: toolbar.querySelector("span").textContent,
          sample: toolbar.querySelector(".sample-range")?.textContent,
          range: toolbar.querySelector(".page-range")?.textContent,
          counts: toolbar.querySelector(".byte-counts")?.textContent,
          hex: document.querySelector("pre mark").textContent,
        };
      });
      const i = sample * 2 + group;
      const start = events.slice(0, i).reduce((n, e) => n + e.length, 0);
      const [firstLine, lastLine] = [
        [1, 1],
        [2, 6],
        [7, 7],
        [8, 12],
      ][i];
      const title = `样本行 ${firstLine}–${lastLine} · 字节`;
      const range = `[${start}, ${data.length})`;
      if (view.sample == null && view.range == null && view.counts == null) {
        // v0.1.0 displayed the page interval beside the sample lines.
        assert.equal(view.title, `${title} ${range}`);
      } else {
        const length = events[i].length;
        assert.equal(view.title, view.sample);
        assert.equal(view.sample, `${title} [${start}, ${start + length})`);
        assert.equal(view.range, `本段字节 ${range}`);
        assert.equal(
          view.counts,
          `样本 ${length} 字节 · 上下文 ${data.length - start - length} 字节`,
        );
      }
      assert.equal(view.hex, events[i].toString("hex").match(/../g).join(" "));
      const selected = Buffer.from(view.hex.replaceAll(" ", ""), "hex");
      const binaryOffset = selected.indexOf(Buffer.from([0xff, 0]));
      assert(binaryOffset >= 0);
      pattern[sample ? "last" : "first"] = {
        firstLine,
        lastLine,
        start,
        end: start + selected.length,
        ff00Offset: start + binaryOffset,
        sha256: sha(selected),
      };
    }
  }
  assert(!(await evaluate("!!document.querySelector('[role=alert]')")));
  await click(".actions > button");
  await wait(
    "closed",
    () => !!document.querySelector(".landing select:enabled"),
  );
  return result;
}

async function verifyProfiles(evaluate, pid, dir) {
  const profiles = [];
  for (const name of ["springModern", "springClassic", "logback", "log4j2"]) {
    profiles.push(await investigate(evaluate, pid, dir, name));
    console.log("PASS", name);
  }
  return profiles;
}

module.exports = { verifyProfiles };
