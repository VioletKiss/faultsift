import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import App from "./App";
import type { Group, Progress, Summary } from "./api";
import profileLines from "./test/profile-examples.txt?raw";

const zeroGrouping = {
  eligible: "0",
  fallback: "0",
  missingLogger: "0",
  emptyLogger: "0",
  invalidLogger: "0",
  noFailureEvidence: "0",
};
const zeroSeries = { warn: "0", error: "0", patterns: "0" };
const doc: Summary = {
  id: "12",
  name: "service.log",
  profile: "springModern",
  noHeaders: false,
  bytes: "9007199254740993",
  events: "41",
  groups: 1,
  grouping: { ...zeroGrouping, eligible: "3", noFailureEvidence: "38" },
  utc: false,
  missing: "0",
  invalid: "1",
  missingSeries: zeroSeries,
  invalidSeries: zeroSeries,
  errorPeak: null,
  warnPeak: null,
  patternPeak: null,
  globalMostFrequent: null,
};
const group = {
  index: 0,
  firstMinute: 0,
  exception: null,
  logger: "orders.Service",
  loggerRange: null,
  message: "orderId=17 failed",
  messageRange: null,
  count: "1",
  global: "3",
};
const timeline = {
  total: 1,
  rows: [{ start: 60, warn: "1", error: "0", patterns: "1", groups: 1 }],
};
const patterns = { total: 1, rows: [group] };
const minute = (start: number, timelinePage = 0, patternPage = 0) => ({
  start,
  timelinePage,
  patternPage,
});
const neighbor = (target: ReturnType<typeof minute>, count = "1") => ({
  ...target,
  count,
});
const neighbors = { previous: null, next: null, count: "1", globalPage: 0 };
const activity = {
  activeMinutes: 2,
  untimed: "1",
  range: {
    first: minute(-60),
    firstCount: "1",
    last: minute(60),
    lastCount: "1",
    peak: minute(-60),
    count: "1",
  },
};
const evidence = {
  start: "0",
  continuesPreviousLine: false,
  continuesNextLine: true,
  startsWithSplitCrlf: false,
  endsWithSplitCrlf: false,
  sampleStart: "0",
  sampleEnd: "1",
  bytes: [65],
  invalidUtf8: null,
  directionControl: null,
  selectedStart: 0,
  selectedEnd: 1,
  sampleEndPage: 0,
  sampleMinute: null,
  sampleMinuteCount: null,
  sampleTime: null,
  loggerSpan: null,
  messageSpan: null,
  classSpans: [],
  firstLine: "1",
  lastLine: "1",
  previous: false,
  next: true,
};
const changed = {
  kind: "fileChanged",
  message: "日志文件已变化，请重新打开。",
};
const expired = {
  kind: "sessionExpired",
  message: "文件会话已关闭或已替换，请重新打开日志。",
};
const temporary = { kind: "retryable", message: "读取日志失败，请重试。" };
function openFile() {
  fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
}
function expectFreshEnter(control: HTMLElement) {
  const held = { key: "Enter", repeat: true };
  expect(fireEvent.keyDown(control, held)).toBe(false);
  expect(fireEvent.keyDown(control, { ...held, isComposing: true })).toBe(true);
  expect(fireEvent.keyDown(control, { key: " ", repeat: true })).toBe(true);
  expect(fireEvent.keyDown(control, { key: "Enter" })).toBe(true);
}
function bridge(
  handle: (cmd: string, args: Record<string, unknown>) => unknown,
) {
  const invoke = vi.fn(async (cmd: string, args: Record<string, unknown>) =>
    handle(cmd, args),
  );
  vi.stubGlobal("__TAURI__", { core: { invoke } });
  return invoke;
}
function deferred<T>() {
  let resolve!: (result: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe("desktop investigation", () => {
  it("locates byte zero on the last sample without a read or a change to text decoding", async () => {
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page")
        return args.sample === "last"
          ? {
              ...evidence,
              start: "123",
              previous: true,
              sampleStart: "123",
              sampleEnd: "125",
              bytes: [0xf0, 0x9f],
              selectedEnd: 2,
              invalidUtf8: 0,
            }
          : {
              ...evidence,
              sampleEnd: "3",
              bytes: [0xef, 0xbf, 0xbd],
              selectedEnd: 3,
            };
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    expect((await screen.findByLabelText("日志原文")).textContent).toBe("�");
    expect(screen.queryByLabelText("原文编码提示")).toBeNull();
    const last = screen.getByRole("button", { name: "末个样本" });
    fireEvent.click(last);
    const notice = await screen.findByLabelText("原文编码提示");
    expect(screen.queryByLabelText("本段无效 UTF-8 序列")).toBeNull();
    expect(notice).toHaveTextContent("本段首处无效 UTF-8 · 字节 123 · 样本内");
    expect(notice).toHaveTextContent("0xf0 · 十进制 240 · 非 ASCII 字节");
    expect(screen.getByLabelText("原文字节范围")).toHaveTextContent(
      "样本行 1–1 · 字节 [123, 125)",
    );
    const source = screen.getByLabelText("日志原文");
    expect(source.textContent).toBe("�");
    const locate = within(notice).getByRole("button", { name: "定位原始字节" });
    for (let i = 0; i < 2; i++) {
      locate.focus();
      fireEvent.click(locate);
      expect(source).toHaveFocus();
      expect(last).toHaveAttribute("aria-pressed", "true");
      expect(source.textContent).toBe("f0 9f");
      expect(
        source.querySelector("mark [data-invalid-byte]")?.textContent,
      ).toBe("f0");
    }
    fireEvent.click(
      screen.getByRole("button", { name: "十六进制", pressed: true }),
    );
    expect(source.textContent).toBe("�");
    expect(source.querySelector("[data-invalid-byte]")).toBeNull();
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "首个样本" }));
    await screen.findByLabelText("日志原文");
    expect(screen.getByLabelText("原文字节范围")).toHaveTextContent(
      "样本行 1–1 · 字节 [0, 3)",
    );
    expect(screen.queryByLabelText("原文编码提示")).toBeNull();
  });

  it("steps between invalid sequence starts across words, sample edges and exact file offsets", async () => {
    const start = 9007199254740993n;
    const bytes = [
      0xff,
      0xef,
      0xbf,
      0xbd,
      ...Array(27).fill(65),
      0x80,
      0xe2,
      0x82,
      97,
      0x81,
    ];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      start: String(start),
      previous: true,
      sampleStart: String(start),
      sampleEnd: String(start + 32n),
      bytes,
      selectedEnd: 32,
      invalidUtf8: 0,
      invalidUtf8Starts: [0x80000001, 9],
      messageSpan: { start: 4, end: 32 },
    }));
    const source = screen.getByLabelText("日志原文");
    const original = source.textContent;
    const steps = screen.getByLabelText("本段无效 UTF-8 序列");
    const previous = within(steps).getByRole("button", {
      name: "上一处无效 UTF-8",
    });
    const next = within(steps).getByRole("button", {
      name: "下一处无效 UTF-8",
    });
    const reads = invoke.mock.calls.length;
    expect(steps).toHaveTextContent("本段共 4 处 · 从首处起");
    expect(previous).toBeDisabled();
    const check = (index: number, ordinal: number) => {
      const offset = String(start + BigInt(index));
      expect(steps).toHaveTextContent("已定位第 " + ordinal + " 处");
      expect(source).toHaveFocus();
      expect(byteField()).toHaveValue(offset);
      expect(
        within(byteField().closest("form")!).getByRole("status"),
      ).toHaveTextContent(
        "字节 " + offset + " · " + (index < 32 ? "样本内" : "样本外"),
      );
      expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
        bytes[index].toString(16),
      );
      expect(source.querySelector("[data-invalid-byte]")).toHaveTextContent(
        "ff",
      );
      expect(source.textContent).toBe(
        bytes.map((value) => value.toString(16)).join(" "),
      );
    };
    fireEvent.click(next);
    check(31, 2);
    expect(
      source.querySelector("[data-message] [data-byte-target]"),
    ).toHaveTextContent("80");
    fireEvent.change(byteField(), { target: { value: "0" } });
    fireEvent.click(next);
    check(32, 3);
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(steps).toHaveTextContent("从字节 " + String(start + 33n) + " 起");
    fireEvent.click(next);
    check(35, 4);
    expect(next).toBeDisabled();
    fireEvent.click(next);
    fireEvent.click(previous);
    check(32, 3);
    locateByte(String(start + 30n));
    fireEvent.click(previous);
    check(0, 1);
    expect(previous).toBeDisabled();
    expect(
      source.querySelector("[data-invalid-byte][data-byte-target]"),
    ).toHaveTextContent("ff");
    fireEvent.click(next);
    fireEvent.click(screen.getByRole("button", { name: "定位原始字节" }));
    expect(source.querySelector("[data-byte-target]")).toBeNull();
    expect(steps).toHaveTextContent("从首处起");
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(source.textContent).toBe(original);
    expect(invoke).toHaveBeenCalledTimes(reads);
  });

  it("counts malformed UTF-8 chunks at scalar boundaries and a truncated page end", async () => {
    const valid = String.fromCodePoint(
      0x80,
      0x7ff,
      0x800,
      0xd7ff,
      0xe000,
      0xffff,
      0x10000,
      0x10ffff,
    );
    const bytes = [
      ...new TextEncoder().encode(valid + "abcdefgh"), // first 32 bytes
      // Each illegal lead or out-of-range continuation starts a new chunk.
      ...[0xc0, 0xaf, 0xc1, 0xbf],
      ...[0xe0, 0x9f, 0xbf, 0xed, 0xa0, 0x80],
      ...[0xf0, 0x8f, 0xbf, 0xbf, 0xf4, 0x90, 0x80, 0x80],
      ...[0xf5, 0x80, 0x80, 0x80],
      ...[0xf0, 0x9f, 0x92], // a single incomplete chunk at byte 54
    ];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      selectedEnd: bytes.length,
      sampleEnd: String(bytes.length),
      invalidUtf8: 32,
      invalidUtf8Starts: [0, 0x7fffff],
    }));
    const source = screen.getByLabelText("日志原文");
    expect(source.textContent).toBe(valid + "abcdefgh" + "�".repeat(23));
    const reads = invoke.mock.calls.length;
    locateByte("53");
    const next = screen.getByRole("button", { name: "下一处无效 UTF-8" });
    fireEvent.click(next);
    expect(byteField()).toHaveValue("54");
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("f0");
    expect(next).toBeDisabled();
    expect(invoke).toHaveBeenCalledTimes(reads);
  });

  it("keeps a dense page bounded and reaches the final bit of the adjusted page", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: Array(8195).fill(255),
      invalidUtf8: 0,
      invalidUtf8Starts: [...Array(256).fill(0xffffffff), 7],
    }));
    const reads = invoke.mock.calls.length;
    const steps = screen.getByLabelText("本段无效 UTF-8 序列");
    const source = screen.getByLabelText("日志原文");
    expect(within(steps).getAllByRole("button")).toHaveLength(2);
    expect(steps).toHaveTextContent("本段共 8,195 处");
    locateByte("8193");
    const next = screen.getByRole("button", { name: "下一处无效 UTF-8" });
    fireEvent.click(next);
    expect(byteField()).toHaveValue("8194");
    expect(steps).toHaveTextContent("已定位第 8,195 处");
    expect(next).toBeDisabled();
    expect(source.querySelectorAll("span")).toHaveLength(2);
    expect(source.textContent).toBe("ff ".repeat(8194) + "ff");
    expect(invoke).toHaveBeenCalledTimes(reads);
  });

  it("keeps distinct direction and malformed sequence positions for a shared exact byte target", async () => {
    const base = 9007199254740993n;
    const offset = (index: number) => String(base + BigInt(index));
    const bytes = [
      0xd8,
      0x9c,
      255,
      ...Array(28).fill(65),
      0xe2,
      0x80,
      0xae,
      0xd8,
      0x9c,
      0x80,
      0xe2,
      0x81,
      0xa9,
    ];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      start: offset(0),
      previous: true,
      sampleStart: offset(0),
      sampleEnd: offset(34),
      selectedEnd: 34,
      bytes,
      messageSpan: { start: 3, end: 34 },
      directionControl: {
        index: 0,
        codePoint: 0x061c,
        starts: [0x80000001, 36],
      },
      invalidUtf8: 2,
      invalidUtf8Starts: [4, 16],
    }));
    const source = screen.getByLabelText("日志原文");
    const text = source.textContent;
    const calls = invoke.mock.calls.length;
    const controls = screen.getByLabelText("本段方向控制符");
    const invalid = screen.getByLabelText("本段无效 UTF-8 序列");
    const previous = within(controls).getByRole("button", {
      name: "上一处方向控制符",
    });
    const next = within(controls).getByRole("button", {
      name: "下一处方向控制符",
    });
    const check = (index: number, ordinal: number, code: string) => {
      expect(source).toHaveFocus();
      expect(controls).toHaveTextContent(
        `本段共 4 处 · 已定位第 ${ordinal} 处 · U+${code}`,
      );
      expect(controls.textContent).not.toMatch(/\p{Bidi_Control}/u);
      expect(invalid).toHaveTextContent(
        "本段共 2 处 · 从字节 " + offset(index) + " 起",
      );
      expect(byteField()).toHaveValue(offset(index));
      expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
        bytes[index].toString(16),
      );
      expect(source.querySelector("[data-invalid-byte]")).toHaveTextContent(
        "ff",
      );
      expect(
        within(byteField().closest("form")!).getByRole("status"),
      ).toHaveTextContent(index < 34 ? "样本内" : "样本外");
    };
    expect(previous).toBeDisabled();
    expect(next).toHaveAccessibleDescription(
      "定位到字节 " + offset(31) + " · U+202E",
    );
    fireEvent.click(next);
    check(31, 2, "202E");
    expect(
      source.querySelector("[data-message] [data-byte-target]"),
    ).toHaveTextContent("e2");
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(controls).toHaveTextContent("从字节 " + offset(32) + " 起");
    fireEvent.click(previous);
    check(31, 2, "202E");
    fireEvent.change(byteField(), { target: { value: "7" } });
    fireEvent.click(next);
    check(34, 3, "061C");
    fireEvent.click(
      within(invalid).getByRole("button", { name: "下一处无效 UTF-8" }),
    );
    expect(invalid).toHaveTextContent("已定位第 2 处");
    expect(controls).toHaveTextContent("从字节 " + offset(36) + " 起");
    fireEvent.click(next);
    check(37, 4, "2069");
    expect(next).toBeDisabled();
    expect(next).not.toHaveAttribute("title");
    fireEvent.click(screen.getByRole("button", { name: "定位方向控制符" }));
    check(0, 1, "061C");
    expect(previous).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(controls).toHaveTextContent("从首处起");
    expect(source.textContent).toBe(text);
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it("can reach the last of thousands of controls with one pair of buttons", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: Array(4096).fill([0xd8, 0x9c]).flat(),
      selectedEnd: 8192,
      sampleEnd: "8192",
      directionControl: {
        index: 0,
        codePoint: 0x061c,
        starts: Array(256).fill(0x55555555),
      },
    }));
    const reads = invoke.mock.calls.length;
    const steps = screen.getByLabelText("本段方向控制符");
    expect(within(steps).getAllByRole("button")).toHaveLength(2);
    locateByte("8189");
    const next = screen.getByRole("button", { name: "下一处方向控制符" });
    fireEvent.click(next);
    expect(next).toBeDisabled();
    expect(steps).toHaveTextContent(
      "本段共 4,096 处 · 已定位第 4,096 处 · U+061C",
    );
    expect(byteField()).toHaveValue("8190");
    expect(
      screen.getByLabelText("日志原文").querySelectorAll("span"),
    ).toHaveLength(1);
    expect(invoke).toHaveBeenCalledTimes(reads);
  });

  it("locates a direction control past malformed bytes without changing the source or rereading it", async () => {
    const start = 9007199254740993n;
    const invoke = await openScopedSample(() => ({
      ...evidence,
      start: String(start),
      previous: true,
      sampleStart: String(start),
      sampleEnd: String(start + 8n),
      bytes: [255, 231, 149, 140, 226, 128, 174, 65],
      invalidUtf8: 0,
      directionControl: { index: 4, codePoint: 0x202e },
      selectedEnd: 8,
      messageSpan: { start: 1, end: 7 },
    }));
    const calls = invoke.mock.calls.length;
    const source = screen.getByLabelText("日志原文");
    const text = "\ufffd界\u202eA";
    expect(source.textContent).toBe(text);
    const notice = screen.getByLabelText("原文方向提示");
    expect(screen.queryByLabelText("本段方向控制符")).toBeNull();
    expect(notice).toHaveTextContent(
      "本段首个方向控制符 U+202E · 字节 9007199254740997 · 样本内",
    );
    expect(notice).toHaveTextContent("文字显示顺序可能与存储顺序不同");
    expect(notice.textContent).not.toContain("\u202e");
    const locate = within(notice).getByRole("button", {
      name: "定位方向控制符",
    });
    for (let i = 0; i < 2; i++) {
      if (i) fireEvent.change(byteField(), { target: { value: "7" } });
      locate.focus();
      fireEvent.click(locate);
      expect(source).toHaveFocus();
      expect(byteField()).toHaveValue("9007199254740997");
      expect(source.textContent).toBe("ff e7 95 8c e2 80 ae 41");
      expect(
        source.querySelector("mark [data-message] [data-byte-target]"),
      ).toHaveTextContent("e2");
      expect(source.querySelector("[data-invalid-byte]")).toHaveTextContent(
        "ff",
      );
    }
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("80");
    fireEvent.click(screen.getByRole("button", { name: "定位原始字节" }));
    expect(source.querySelector("[data-byte-target]")).toBeNull();
    expect(notice).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(source.textContent).toBe(text);
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it("clears direction metadata on a failed context read and discards late retry results", async () => {
    const late = deferred<unknown>();
    let attempts = 0;
    const page = {
      ...evidence,
      bytes: [65, 0xd8, 0x9c, 255, 255, 0xe2, 0x80, 0x8f],
      directionControl: { index: 1, codePoint: 0x061c, starts: [34] },
      invalidUtf8: 3,
      invalidUtf8Starts: [24],
    };
    const invoke = await openScopedSample(({ sample, page: number }) => {
      if (sample === "last") return evidence;
      if (!number) return page;
      if (++attempts === 1) throw temporary;
      return late.promise;
    });
    const calls = invoke.mock.calls.length;
    expect(screen.getByLabelText("原文方向提示")).toHaveTextContent(
      "U+061C · 字节 1 · 样本外",
    );
    fireEvent.click(screen.getByRole("button", { name: "定位方向控制符" }));
    const source = screen.getByLabelText("日志原文");
    expect(source.querySelector("mark")).toHaveTextContent("41");
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("d8");
    expect(screen.getByLabelText("本段无效 UTF-8 序列")).toHaveTextContent(
      "从字节 1 起",
    );
    fireEvent.click(screen.getByRole("button", { name: "下一处无效 UTF-8" }));
    expect(byteField()).toHaveValue("3");
    expect(screen.getByLabelText("原文方向提示")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "下一处方向控制符" }));
    expect(screen.getByLabelText("本段方向控制符")).toHaveTextContent(
      "已定位第 2 处 · U+200F",
    );
    expect(invoke).toHaveBeenCalledTimes(calls);
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    expect(screen.queryByLabelText("原文方向提示")).toBeNull();
    expect(screen.queryByLabelText("本段无效 UTF-8 序列")).toBeNull();
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    expect(screen.queryByLabelText("原文方向提示")).toBeNull();
    expect(screen.queryByLabelText("本段无效 UTF-8 序列")).toBeNull();
    fireEvent.click(retry);
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    const current = await screen.findByLabelText("日志原文");
    await act(async () => late.resolve(page));
    expect(screen.queryByLabelText("原文方向提示")).toBeNull();
    expect(screen.queryByLabelText("本段无效 UTF-8 序列")).toBeNull();
    expect(current.textContent).toBe("41");
  });

  function expectSourceShortcut(name: string, previous?: HTMLElement) {
    const header = screen
      .getByRole("heading", { name: "原文上下文" })
      .closest("header")!;
    const button = within(header).getByRole("button", { name });
    if (previous) expect(button).toBe(previous);
    expect(button).toHaveTextContent(name);
    expect(
      header.querySelector('[role="status"], [role="alert"], [aria-live]'),
    ).toBeNull();
    if (name === "正在读取" || name === "读取失败")
      expect(button).toBeDisabled();
    else expect(button).toBeEnabled();
    return button;
  }

  function expectSourceLoading(loading: boolean) {
    const pager = screen.getByRole("navigation", { name: "原文分页" });
    expect(pager).toHaveAttribute("aria-busy", String(loading));
    const notice = screen.queryByText("正在读取原文…");
    if (loading) {
      expect(notice).toHaveRole("status");
      expect(notice).toBeVisible();
      expect(pager).not.toContainElement(notice);
    } else {
      expect(notice).toBeNull();
    }
  }

  it("retries an unusable initial source page until the exact EOF is confirmed", async () => {
    const size = "9007199254740995";
    const valid = {
      ...evidence,
      start: "9007199254740994",
      sampleStart: "9007199254740994",
      sampleEnd: size,
      sampleMinute: minute(-60),
      sampleMinuteCount: "1",
      sampleTime: "1970-01-01 01:29:59.999 UTC+01:30",
      previous: true,
      next: false,
      continuesNextLine: false,
    };
    const mixed = {
      ...valid,
      start: "9007199254740990",
      sampleStart: "9007199254740990",
      sampleEnd: "9007199254740993",
      bytes: [65, 66, 67, 68, 69],
      selectedEnd: 3,
    };
    const primary = { kind: "primary", start: 0, end: 1 };
    const cause = { kind: "cause", start: 1, end: 2 };
    let reply = deferred<unknown>();
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, bytes: size, utc: true };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return reply.promise;
    });
    render(<App />);
    openFile();
    const pattern = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    fireEvent.click(pattern);
    const request = [
      "source_page",
      { id: doc.id, index: group.index, sample: "first", page: 0 },
    ];
    for (const invalid of [
      null,
      undefined,
      { ...valid, bytes: [] },
      { ...valid, bytes: [256] },
      { ...evidence, previous: true },
      { ...evidence, continuesPreviousLine: true },
      { ...evidence, continuesNextLine: false },
      { ...evidence, endsWithSplitCrlf: true },
      { ...evidence, bytes: [10] },
      {
        ...evidence,
        bytes: [10],
        startsWithSplitCrlf: true,
        continuesNextLine: false,
      },
      { ...valid, invalidUtf8: undefined },
      { ...valid, invalidUtf8: 0 },
      { ...valid, invalidUtf8Starts: [0] },
      { ...valid, directionControl: undefined },
      { ...valid, directionControl: { index: 0, codePoint: 0x061c } },
      { ...valid, bytes: [255], invalidUtf8: 0, invalidUtf8Starts: [1] },
      {
        ...evidence,
        bytes: [0xd8, 0x9c],
        directionControl: { index: 0, codePoint: 0x061c, starts: [1] },
      },
      { ...evidence, bytes: Array(8196).fill(65) },
      { ...valid, bytes: [65, 66] },
      { ...valid, sampleEnd: "9007199254740996" },
      { ...evidence, sampleMinuteCount: "1" },
      { ...evidence, sampleTime: valid.sampleTime },
      { ...valid, sampleMinute: null },
      { ...valid, sampleMinute: undefined },
      { ...valid, sampleMinute: { start: -60 } },
      { ...valid, sampleMinute: minute(-59) },
      { ...valid, sampleMinute: minute(8_640_000_000_060) },
      // The minute fits, but the positive offset moves it beyond Date's range.
      { ...valid, sampleMinute: minute(8_640_000_000_000) },
      { ...valid, sampleMinute: minute(-60, 6250) },
      { ...valid, sampleMinute: minute(-60, 0, 1) },
      { ...valid, sampleTime: "1969-12-31 23:59:59.999" },
      { ...valid, sampleTime: "1969-12-31 23:59:59.999 UTC-00:00" },
      { ...valid, sampleTime: "1970-01-01 01:29:59.999 UTC+01:29" },
      { ...valid, sampleTime: "1970-01-01 23:59:59.999 UTC+24:00" },
      { ...valid, sampleTime: "1970-01-01 00:59:59.999 UTC+00:60" },
      { ...mixed, selectedStart: 1 },
      { ...mixed, selectedEnd: 2 },
      { ...mixed, selectedEnd: 4 },
      { ...mixed, selectedStart: 3, selectedEnd: 1 },
      { ...mixed, selectedStart: undefined },
      { ...mixed, selectedEnd: 2.5 },
      { ...mixed, loggerSpan: undefined },
      { ...mixed, loggerSpan: { start: 0, end: 1.5 } },
      { ...mixed, messageSpan: { start: 2 } },
      { ...mixed, messageSpan: { start: 2, end: 4 } },
      {
        ...mixed,
        loggerSpan: { start: 1, end: 2 },
        messageSpan: { start: 0, end: 1 },
      },
      { ...mixed, messageSpan: { start: 0, end: 2 }, classSpans: [cause] },
      { ...mixed, classSpans: [{ ...primary, end: 0 }] },
      { ...mixed, classSpans: [{ ...cause, kind: "unknown" }] },
      { ...mixed, classSpans: [primary, { ...cause, kind: "primary" }] },
      { ...mixed, classSpans: [{ ...primary, kind: "cause" }, cause] },
      {
        ...mixed,
        classSpans: [
          { ...primary, kind: "cause" },
          { ...cause, kind: "primary" },
        ],
      },
      { ...mixed, classSpans: [{ ...primary, end: 2 }, cause] },
    ]) {
      expectSourceLoading(true);
      await act(async () => reply.resolve(invalid));
      expectSourceLoading(false);
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(screen.queryByLabelText("全文件样本时间")).toBeNull();
      expect(pattern).toHaveAttribute("aria-pressed", "true");
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("未能确认原文段内容，请重试。");
      const retry = within(alert).getByRole("button", { name: "重试读取原文" });
      if (invalid !== null) expect(retry).toHaveFocus();
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
      ).toEqual([request]);
      invoke.mockClear();
      reply = deferred<unknown>();
      retry.focus();
      fireEvent.click(retry);
    }
    await act(async () => reply.resolve(valid));
    expect(invoke.mock.calls).toEqual([request]);
    expectSourceLoading(false);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("日志原文")).toHaveFocus();
    expect(
      screen.getByLabelText("日志原文").querySelector("mark"),
    ).toHaveTextContent("A");
    expect(
      screen.getByText("本段字节 [9007199254740994, 9007199254740995)"),
    ).toBeVisible();
    expect(screen.getByLabelText("全文件样本时间")).toHaveTextContent(
      "样本时间 " + valid.sampleTime,
    );
    expectSampleDestination("样本分钟 1969-12-31 23:59 · UTC · 此模式 1 次");
  });

  it("rejects invalid last sample metadata and retries without changing scope or mode", async () => {
    const span = { start: 0, end: 1 };
    const valid = {
      ...evidence,
      start: "12",
      sampleStart: "12",
      sampleEnd: "13",
      sampleMinute: minute(60),
      sampleMinuteCount: maxU64,
      sampleTime: "1970-01-01 00:01:00.001",
      bytes: [66, 67],
      previous: true,
    };
    let reply = deferred<unknown>();
    const invoke = await openScopedSample(({ sample }) =>
      sample === "first" ? { ...evidence, loggerSpan: span } : reply.promise,
    );
    expect(
      screen.getByLabelText("日志原文").querySelector("mark [data-logger]"),
    ).toHaveTextContent("A");
    invoke.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    const last = screen.getByRole("button", { name: "末个样本" });
    last.focus();
    fireEvent.click(last);
    const request = [
      "source_page",
      { id: doc.id, index: group.index, sample: "last", page: 0 },
    ];
    for (const invalid of [
      { loggerSpan: span },
      { messageSpan: span },
      { classSpans: [{ ...span, kind: "cause" }] },
      { bytes: [0xe2, 0x82, 65], invalidUtf8: 0 },
      { bytes: [0xc2, 0xa0] },
      { sampleMinuteCount: null },
      { sampleMinuteCount: undefined },
      { sampleMinuteCount: 1 },
      { sampleMinuteCount: "0" },
      { sampleMinuteCount: "01" },
      { sampleMinuteCount: "1.5" },
      { sampleMinuteCount: "18446744073709551616" },
      { sampleTime: null },
      { sampleTime: undefined },
      { sampleTime: 60 },
      { sampleTime: valid.sampleTime + " UTC+00:00" },
      { sampleTime: "1970-01-01 00:01:60.000" },
      { sampleTime: "1970-01-01 00:01:00.01" },
      { sampleTime: "1970-01-01 00:02:00.001" },
    ]) {
      expectSourceLoading(true);
      await act(async () => reply.resolve({ ...valid, ...invalid }));
      expectSourceLoading(false);
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(screen.queryByLabelText("全文件样本时间")).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "未能确认原文段内容，请重试。",
      );
      expect(last).toHaveAttribute("aria-pressed", "true");
      expect(invoke.mock.calls).toEqual([request]);
      invoke.mockClear();
      reply = deferred<unknown>();
      const retry = screen.getByRole("button", { name: "重试读取原文" });
      retry.focus();
      fireEvent.click(retry);
    }
    await act(async () => reply.resolve(valid));
    expect(invoke.mock.calls).toEqual([request]);
    expect(screen.queryByRole("alert")).toBeNull();
    const pane = screen.getByLabelText("日志原文");
    expect(pane).toHaveFocus();
    expect(pane.textContent).toBe("42 43");
    expect(pane.querySelector("mark")?.textContent).toBe("42");
    expect(screen.getByText("样本 1 字节 · 上下文 1 字节")).toBeVisible();
    expectSampleDestination(
      "样本分钟 1970-01-01 00:01 · 日志本地时间 · 此模式 18,446,744,073,709,551,615 次",
      "属于当前分钟",
    );
    expect(
      screen.getByRole("button", { name: /^1970-01-01 00:01/, pressed: true }),
    ).toBeVisible();
  });

  it.each(["source_page", "source_at_byte"])(
    "retries the exact %s request for invalid sample coordinates on a preceding page",
    async (command) => {
      const start = BigInt(maxU64) - 8193n;
      const offset = String(start - 1n);
      // One LF per byte saturates both physical line bounds.
      const sample = {
        ...evidence,
        bytes: [10],
        continuesNextLine: false,
        start: String(start),
        sampleStart: String(start),
        sampleEnd: maxU64,
        sampleEndPage: 1,
        firstLine: String(start + 1n),
        lastLine: maxU64,
        previous: true,
      };
      const context = { ...sample, start: offset, selectedStart: 1 };
      let reply = deferred<unknown>();
      const invoke = await openScopedSample(
        ({ page }) => (page === 0 ? sample : reply.promise),
        () => reply.promise.then((evidence) => ({ page: -1, evidence })),
      );
      const absolute = command === "source_at_byte";
      const request = {
        id: doc.id,
        index: group.index,
        sample: "first",
        ...(absolute ? { offset } : { page: -1 }),
      };
      invoke.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      if (absolute) locateByte(offset);
      else fireEvent.click(screen.getByRole("button", { name: /上一段/ }));
      for (const invalid of [
        { firstLine: "0", lastLine: "1" },
        { firstLine: "01", lastLine: "1" },
        { firstLine: 1, lastLine: "1" },
        { firstLine: "2", lastLine: "1" },
        { firstLine: String(start + 2n) },
        { firstLine: String(start) },
        { lastLine: "0" + maxU64 },
        { lastLine: "18446744073709551616" },
        { lastLine: {} },
        { sampleEndPage: "1" },
        { sampleEndPage: 0 },
        { sampleEndPage: 2 },
      ]) {
        expectSourceLoading(true);
        await act(async () => reply.resolve({ ...context, ...invalid }));
        expectSourceLoading(false);
        expect(
          screen.queryByLabelText("日志原文"),
          JSON.stringify(invalid),
        ).toBeNull();
        expect(screen.queryByLabelText("原文字节范围")).toBeNull();
        expect(screen.queryByLabelText("样本段号")).toBeNull();
        expect(screen.queryByRole("button", { name: "样本末尾" })).toBeNull();
        expect(invoke.mock.calls).toEqual([[command, request]]);
        invoke.mockClear();
        reply = deferred<unknown>();
        const retry = screen.getByRole("button", { name: "重试读取原文" });
        retry.focus();
        fireEvent.click(retry);
      }
      await act(async () => reply.resolve(context));
      expect(invoke.mock.calls).toEqual([[command, request]]);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByLabelText("原文字节范围")).toHaveTextContent(
        `样本行 ${sample.firstLine}–${maxU64}`,
      );
      expect(screen.getByRole("button", { name: "样本末尾" })).toBeVisible();
      expect(
        screen.getByRole("button", {
          name: /^1970-01-01 00:01/,
          pressed: true,
        }),
      ).toBeVisible();
      const pane = screen.getByLabelText("日志原文");
      expect(pane).toHaveFocus();
      expect(pane.textContent).toBe("0a");
      if (absolute) expect(byteField()).toHaveValue(offset);
    },
  );

  it.each(["source_page", "source_at_byte"])(
    "rejects inconsistent text notices or split characters and retries the exact %s request",
    async (command) => {
      const bytes = [
        ...new TextEncoder().encode("🌐\ufffd"),
        0xf0,
        0x90,
        0x80, // one malformed prefix at 7
        0xd8,
        0x9c, // U+061C at 10
        ...Array(19).fill(65),
        0xe2,
        0x80,
        0xae, // U+202E at 31
        0xe2,
        0x82,
        65,
        0x80, // malformed at 34 and 37
        0xd8,
        0x9c, // U+061C at 38
      ];
      const base = BigInt(maxU64) - 40n;
      const offset = (index: number) => String(base + BigInt(index));
      const first = {
        ...evidence,
        start: offset(-8192),
        previous: true,
        sampleStart: offset(-8192),
        sampleEnd: maxU64,
        sampleEndPage: 1,
      };
      const direction = {
        index: 10,
        codePoint: 0x061c,
        starts: [0x80000400, 64],
      };
      const valid = {
        ...first,
        start: offset(0),
        bytes,
        selectedEnd: bytes.length,
        previous: true,
        next: false,
        continuesNextLine: false,
        invalidUtf8: 7,
        invalidUtf8Starts: [128, 36],
        directionControl: direction,
      };
      let reply = deferred<unknown>();
      const invoke = await openScopedSample(
        ({ page }) => (page === 0 ? first : reply.promise),
        () => reply.promise.then((evidence) => ({ page: 1, evidence })),
      );
      const absolute = command === "source_at_byte";
      const request = {
        id: doc.id,
        index: group.index,
        sample: "first",
        ...(absolute ? { offset: offset(34) } : { page: 1 }),
      };
      invoke.mockClear();
      const next = screen.getByRole("button", { name: /下一段/ });
      if (absolute) locateByte(offset(34));
      else {
        next.focus();
        fireEvent.click(next);
      }
      const damaged = [
        // Clipped spans are ordered and in bounds, but separate decoding
        // would insert replacement characters before the next selection.
        { sampleStart: offset(1), selectedStart: 1, sampleEndPage: 0 },
        { sampleEnd: offset(35), selectedEnd: 35 },
        { loggerSpan: { start: 2, end: 4 } },
        { loggerSpan: { start: 0, end: 5 } },
        { messageSpan: { start: 8, end: 10 } },
        { messageSpan: { start: 7, end: 9 } },
        { classSpans: [{ kind: "primary", start: 32, end: 34 }] },
        { classSpans: [{ kind: "cause", start: 36, end: 39 }] },
        { invalidUtf8Starts: [128, 40] }, // shifted into a continuation byte
        { invalidUtf8: null },
        { invalidUtf8: 4 }, // literal replacement character
        { invalidUtf8: "7" },
        { invalidUtf8: 34 },
        ...[
          undefined,
          null,
          "128,36",
          [128],
          [128, 36, 0],
          [0, 36],
          [128, 4],
          [128, 37],
          [128, 292], // first, last, extra, padding
          [128, "36"],
          [128, 36.5],
          [128, 0x100000024],
        ].map((invalidUtf8Starts) => ({ invalidUtf8Starts })),
        { directionControl: null },
        { directionControl: [] },
        { directionControl: {} },
        { directionControl: { ...direction, index: "10" } },
        { directionControl: { ...direction, index: 38 } },
        { directionControl: { ...direction, codePoint: 0x202e } },
        { directionControl: { ...direction, codePoint: null } },
        ...[
          undefined,
          null,
          {},
          [0x80000400],
          [0x80000400, 64, 0],
          [0x80000000, 64],
          [1024, 64],
          [0x80000400, 32],
          [0x80000400, 320],
          [-2147482624, 64], // bit 31 set, but serialized as signed
        ].map((starts) => ({ directionControl: { ...direction, starts } })),
      ];
      for (const [attempt, invalid] of damaged.entries()) {
        await act(async () => reply.resolve({ ...valid, ...invalid }));
        expect(
          screen.queryByLabelText("日志原文"),
          JSON.stringify(invalid),
        ).toBeNull();
        expect(screen.queryByLabelText("原文字节范围")).toBeNull();
        expect(screen.queryByLabelText("本段无效 UTF-8 序列")).toBeNull();
        expect(screen.queryByLabelText("本段方向控制符")).toBeNull();
        const alert = screen.getByRole("alert");
        expect(alert).toHaveTextContent(
          absolute
            ? "未能确认目标字节所在的原文段，请重试。"
            : "未能确认原文段内容，请重试。",
        );
        const retry = within(alert).getByRole("button", {
          name: "重试读取原文",
        });
        expect(!absolute && attempt === 0 ? next : retry).toHaveFocus();
        expect(invoke.mock.calls).toEqual([[command, request]]);
        invoke.mockClear();
        reply = deferred<unknown>();
        retry.focus();
        fireEvent.click(retry);
      }
      await act(async () =>
        reply.resolve({
          ...valid,
          loggerSpan: { start: 34, end: 37 },
          messageSpan: { start: 37, end: 40 }, // 0x80 starts its own chunk
        }),
      );
      expect(screen.queryByRole("alert")).toBeNull();
      const source = screen.getByLabelText("日志原文");
      expect(source).toHaveFocus();
      expect(resultRows("故障模式列表")[0]).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByLabelText("本段方向控制符")).toHaveTextContent(
        "本段共 3 处",
      );
      expect(screen.getByLabelText("本段无效 UTF-8 序列")).toHaveTextContent(
        "本段共 3 处",
      );
      if (absolute) {
        expect(byteField()).toHaveValue(offset(34));
        expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
          "e2",
        );
      } else {
        expect(source.textContent).toBe(
          new TextDecoder().decode(Uint8Array.from(bytes)),
        );
        locateByte(offset(34));
      }
      fireEvent.click(screen.getByRole("button", { name: "下一处方向控制符" }));
      expect(byteField()).toHaveValue(offset(38));
      expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
        "d8",
      );
      fireEvent.click(screen.getByRole("button", { name: "上一处无效 UTF-8" }));
      expect(byteField()).toHaveValue(offset(37));
      expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
        "80",
      );
      expect(invoke.mock.calls).toEqual([[command, request]]);
    },
  );

  it("keeps selections after a standalone continuation at a field boundary", async () => {
    const bytes = [0xe7, 0x95, 0x8c, 0x80, 88, 89, 90];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      invalidUtf8: 3,
      sampleEnd: "7",
      selectedEnd: 7,
      loggerSpan: { start: 0, end: 3 },
      messageSpan: { start: 3, end: 7 },
    }));
    const pane = screen.getByLabelText("日志原文");
    expect(pane.textContent).toBe("界�XYZ");
    const message = pane.querySelector("[data-message]")!.firstChild!;
    invoke.mockClear();
    pane.focus();
    window.getSelection()!.setBaseAndExtent(message, 1, message, 2);
    fireEvent.keyDown(pane, { key: "Enter", ctrlKey: true });
    expect(byteField()).toHaveValue("4");
    expect(pane.querySelector("[data-byte-target]")).toHaveTextContent("58");
    expect(invoke).not.toHaveBeenCalled();
  });

  it.each(["source_page", "source_at_byte"])(
    "retries impossible source edges from %s without guessing unseen bytes",
    async (command) => {
      const start = String(BigInt(maxU64) - 3n);
      const absolute = command === "source_at_byte";
      const sample = {
        ...evidence,
        start: String(BigInt(start) - 8192n),
        previous: true,
        bytes: [...Array(8191).fill(65), 13],
        endsWithSplitCrlf: true,
        sampleStart: String(BigInt(start) - 8192n),
        sampleEnd: maxU64,
        selectedEnd: 8192,
        sampleEndPage: 1,
        lastLine: "2",
      };
      const valid = {
        ...sample,
        start,
        bytes: [10, 90, 13],
        selectedEnd: 3,
        continuesPreviousLine: true,
        startsWithSplitCrlf: true,
        next: false,
        continuesNextLine: false,
        endsWithSplitCrlf: false,
      };
      let reply = deferred<unknown>();
      const invoke = await openScopedSample(
        ({ page }) => (page === 0 ? sample : reply.promise),
        () => reply.promise.then((evidence) => ({ page: 1, evidence })),
      );
      const offset = String(BigInt(maxU64) - 1n);
      const request = [
        command,
        {
          id: doc.id,
          sample: "first",
          index: 0,
          ...(absolute ? { offset } : { page: 1 }),
        },
      ];
      invoke.mockClear();
      if (absolute) locateByte(offset);
      else fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
      for (const invalid of [
        { previous: false },
        { next: true },
        { continuesPreviousLine: false },
        { continuesNextLine: true },
        { endsWithSplitCrlf: true },
        { bytes: [90, 90, 13] },
        { startsWithSplitCrlf: "false" },
        { endsWithSplitCrlf: 0 },
        { continuesPreviousLine: null },
        { continuesNextLine: undefined },
        { previous: 1 },
        { next: null },
      ]) {
        await act(async () => reply.resolve({ ...valid, ...invalid }));
        expect(screen.queryByLabelText("日志原文")).toBeNull();
        expect(screen.queryByLabelText("原文字节范围")).toBeNull();
        expect(invoke.mock.calls).toEqual([request]);
        const retry = screen.getByRole("button", { name: "重试读取原文" });
        invoke.mockClear();
        reply = deferred<unknown>();
        retry.focus();
        fireEvent.click(retry);
      }
      await act(async () => reply.resolve(valid));
      const source = screen.getByLabelText("日志原文");
      expect(source).toHaveFocus();
      expect(source.getAttribute("aria-description")).toContain(
        "首字节 LF 与上段 CR 组成 CRLF",
      );
      expect(
        screen.getByRole("button", { name: /下一段/ }),
      ).toHaveAccessibleDescription("已到文件末尾");
      if (!absolute) locateByte(offset);
      expect(byteField()).toHaveValue(offset);
      expect(byteLine()).toHaveTextContent("单独 CR · 行内内容");
      locateByte(start);
      expect(byteLine()).toHaveTextContent("CRLF 行尾 · 第 2/2 字节");
      expect(invoke.mock.calls).toEqual([request]);
    },
  );

  it("uses nominal sample coordinates when UTF-8 moves the segment boundary", async () => {
    const start = 9007199254740992n;
    const first = {
      ...evidence,
      sampleEnd: "8192",
      bytes: Array(8192).fill(65),
      selectedEnd: 8192,
    };
    const last = {
      ...first,
      start: String(start),
      previous: true,
      sampleStart: String(start),
      sampleEnd: String(start + 8193n),
      sampleEndPage: 1,
      bytes: Array(8190).fill(65),
      selectedEnd: 8190,
    };
    await openScopedSample(({ sample, page }) => {
      if (sample === "first") return first;
      if (page === 0) return last;
      return {
        ...last,
        start: String(start + 8190n),
        bytes: [0xe7, 0x95, 0x8c],
        selectedEnd: 3,
      };
    });
    expect(screen.queryByLabelText("样本段号")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    fireEvent.click(await screen.findByRole("button", { name: "样本末尾" }));
    expect(await screen.findByText("样本第 2 / 2 段")).toBeVisible();
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("界");
  });

  it.each([
    ["sample coordinates", { firstLine: "2", lastLine: "2" }],
    ["empty bytes", { bytes: [] }],
    ["missing direction notice", { bytes: [0xd8, 0x9c] }],
    [
      "wrong minute",
      {
        sampleMinute: minute(60),
        sampleMinuteCount: "1",
        sampleTime: "1970-01-01 00:02:00.000",
      },
    ],
  ])(
    "ignores a late unusable source page after switching samples during retry (%s)",
    async (_, invalid) => {
      const late = deferred<unknown>();
      let attempts = 0;
      const invoke = await openScopedSample(({ page, sample }) => {
        if (sample === "last") return { ...evidence, bytes: [66] };
        if (page === 0) return evidence;
        return ++attempts === 1 ? null : late.promise;
      });
      invoke.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      const next = screen.getByRole("button", { name: /下一段/ });
      next.focus();
      fireEvent.click(next);
      const retry = await screen.findByRole("button", { name: "重试读取原文" });
      expect(next).toHaveFocus();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      retry.focus();
      fireEvent.click(retry);
      expectSourceLoading(true);
      const last = screen.getByRole("button", { name: "末个样本" });
      last.focus();
      fireEvent.click(last);
      const pane = await screen.findByLabelText("日志原文");
      await act(async () => late.resolve({ ...evidence, ...invalid }));
      expect(last).toHaveFocus();
      expect(last).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByLabelText("日志原文")).toBe(pane);
      expect(pane.textContent).toBe("42");
      expect(screen.getByLabelText("全文件样本时间")).toHaveTextContent(
        "样本无有效时间",
      );
      const first = {
        id: doc.id,
        index: group.index,
        sample: "first",
        page: 1,
      };
      expect(invoke.mock.calls).toEqual([
        ["source_page", first],
        ["source_page", first],
        ["source_page", { ...first, sample: "last", page: 0 }],
      ]);
    },
  );

  it("clears a context warning during loading, failure and successful retry", async () => {
    const incoming = deferred<void>();
    let attempts = 0;
    bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") {
        if (!args.page)
          return { ...evidence, bytes: [65, 255], invalidUtf8: 1 };
        if (++attempts === 1)
          return incoming.promise.then(() => {
            throw temporary;
          });
        return { ...evidence, selectedEnd: 0, start: "2", previous: true };
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    expect(await screen.findByLabelText("原文编码提示")).toHaveTextContent(
      "字节 1 · 样本外",
    );
    fireEvent.click(screen.getByRole("button", { name: "定位原始字节" }));
    const source = screen.getByLabelText("日志原文");
    expect(source.textContent).toBe("41 ff");
    expect(source.querySelector("mark")?.textContent).toBe("41");
    expect(source.querySelector("[data-invalid-byte]")?.textContent).toBe("ff");
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    expectSourceLoading(true);
    expect(screen.queryByLabelText("原文字节范围")).toBeNull();
    expect(screen.queryByLabelText("原文编码提示")).toBeNull();
    await act(async () => incoming.resolve());
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    expectSourceLoading(false);
    expect(attempts).toBe(1);
    expect(screen.queryByLabelText("原文字节范围")).toBeNull();
    expect(screen.queryByLabelText("原文编码提示")).toBeNull();
    fireEvent.click(retry);
    expectSourceLoading(true);
    expect(await screen.findByLabelText("日志原文")).toHaveTextContent("41");
    expectSourceLoading(false);
    expect(attempts).toBe(2);
    expect(screen.getByText("样本之后")).toBeVisible();
    expect(screen.getByText("本段字节 [2, 3)")).toBeVisible();
    expect(screen.getByText("样本 0 字节 · 上下文 1 字节")).toBeVisible();
    expect(screen.queryByLabelText("原文编码提示")).toBeNull();
  });

  it("keeps the same source controls through a read, ignores repeats and stops at the file boundaries", async () => {
    const incoming = deferred<unknown>();
    const sample = { ...evidence, sampleEndPage: 2, sampleEnd: "16385" };
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, bytes: sample.sampleEnd };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") {
        if (args.page === 1) return incoming.promise;
        if (args.page === 2)
          return {
            ...sample,
            start: "16384",
            previous: true,
            next: false,
            continuesNextLine: false,
            bytes: [67],
          };
        return sample;
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    expectSourceLoading(true);
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    const nav = within(screen.getByRole("navigation", { name: "原文分页" }));
    const next = nav.getByRole("button", { name: /下一段/ });
    const previous = nav.getByRole("button", { name: /上一段/ });
    const home = nav.getByRole("button", { name: "回到样本" });
    const pager = home.closest("nav")!;
    const segment = nav.getByLabelText("样本段号").closest("form")!;
    const tail = nav.getByRole("button", { name: "样本末尾" });
    segment.getBoundingClientRect = () => new DOMRect(0, 0, 150.5, 34);
    tail.getBoundingClientRect = () => new DOMRect(0, 0, 68, 29);
    expect(previous).toHaveAccessibleDescription("已到文件开头");
    fireEvent.click(previous);
    next.focus();
    fireEvent.click(next);
    expect(next).toHaveFocus();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(screen.queryByLabelText("全文件样本时间")).toBeNull();
    for (const button of [previous, next, home]) {
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
    }
    expectSourceLoading(true);
    expect(next).toHaveFocus();
    expect(nav.queryByLabelText("样本段号")).toBeNull();
    expect(nav.queryByRole("button", { name: "样本末尾" })).toBeNull();
    const slots = pager.querySelectorAll('span[aria-hidden="true"]');
    expect(slots).toHaveLength(2);
    expect(slots[0]).toHaveStyle({ width: "150.5px", height: "34px" });
    expect(slots[1]).toHaveStyle({ width: "68px", height: "29px" });
    await act(async () =>
      incoming.resolve({
        ...sample,
        start: "8192",
        previous: true,
        bytes: [66],
      }),
    );
    expect(next).toHaveFocus();
    expectSourceLoading(false);
    expect(pager.querySelector('span[aria-hidden="true"]')).toBeNull();
    expect(nav.getByLabelText("样本段号")).toHaveValue("2");
    expect(nav.getByRole("button", { name: "样本末尾" })).toBeVisible();
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("42");
    fireEvent.click(next);
    expect(await screen.findByLabelText("日志原文")).toHaveTextContent("43");
    expect(next).toHaveFocus();
    expect(next).toHaveAccessibleDescription("已到文件末尾");
    fireEvent.click(next);
    home.focus();
    fireEvent.click(home);
    expectSourceLoading(true);
    expect(await screen.findByLabelText("日志原文")).toHaveTextContent("41");
    expectSourceLoading(false);
    expect(home).toHaveFocus();
    expect(home).toHaveAccessibleDescription("已在样本开头");
    fireEvent.click(home);
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_page")
        .map(([, args]) => args.page),
    ).toEqual([0, 1, 2, 0]);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_activity"),
    ).toHaveLength(1);
  });

  it("opens the previous page at its end but returns to the start of the same page with 回到样本", async () => {
    const invoke = await openScopedSample(
      ({ page }) => ({
        ...evidence,
        start: page === 1 ? "8192" : "0",
        selectedEnd: page === 1 ? 0 : 1,
        previous: page === 1,
        next: page === 0,
        continuesNextLine: page === 0,
      }),
      undefined,
      group,
      "8193",
    );
    const height = vi
      .spyOn(HTMLPreElement.prototype, "scrollHeight", "get")
      .mockReturnValue(960);
    try {
      const previous = screen.getByRole("button", { name: /上一段/ });
      const next = screen.getByRole("button", { name: /下一段/ });
      const home = screen.getByRole("button", { name: "回到样本" });
      const step = async (button: HTMLElement) => {
        button.focus();
        fireEvent.click(button);
        const pane = await screen.findByLabelText("日志原文");
        expect(button).toHaveFocus();
        return pane;
      };
      expect((await step(next)).scrollTop).toBe(0);
      const pane = await step(previous);
      expect(pane.scrollTop).toBeGreaterThan(0);
      expect(previous).toHaveAttribute("aria-disabled", "true");
      pane.scrollTop = 0;
      fireEvent.scroll(pane);
      expect(home).toHaveAttribute("aria-disabled", "true");
      pane.scrollTop = 57;
      fireEvent.scroll(pane);
      fireEvent.click(previous);
      fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      expect(pane.scrollTop).toBe(57);
      expect(home).toHaveAttribute("aria-disabled", "false");
      expect(await step(home)).toBe(pane);
      expect(pane.scrollTop).toBe(0);
      expect(home).toHaveAttribute("aria-disabled", "true");
      expect((await step(next)).scrollTop).toBe(0);
      expect((await step(home)).scrollTop).toBe(0);
      expect(
        invoke.mock.calls
          .filter(([cmd]) => cmd === "source_page")
          .map(([, args]) => args.page),
      ).toEqual([0, 1, 0, 1, 0]);
    } finally {
      height.mockRestore();
    }
  });

  it("tracks a scrolled first sample page without processing its bytes on scroll", async () => {
    let reads = 0;
    const bytes = new Proxy(Array<number>(8192).fill(65), {
      get(array, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads++;
        return Reflect.get(array, key, receiver);
      },
    });
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      sampleEnd: "8192",
      selectedEnd: bytes.length,
    }));
    const before = invoke.mock.calls.length;
    const home = screen.getByRole("button", { name: "回到样本" });
    const pane = screen.getByLabelText("日志原文");
    expect(reads).toBeGreaterThan(0);
    fireEvent.change(byteField(), { target: { value: "123" } });
    expect(home).toHaveAccessibleDescription("已在样本开头");
    for (const hex of [false, true]) {
      pane.focus();
      reads = 0;
      for (const y of [1, 45, 80, 1, 0, 220]) {
        pane.scrollTop = y;
        fireEvent.scroll(pane);
        expect(home).toHaveAttribute("aria-disabled", String(y === 0));
        expect(pane).toHaveFocus();
        expect(reads).toBe(0);
      }
      home.focus();
      fireEvent.click(home);
      expect(screen.getByLabelText("日志原文")).toBe(pane);
      expect(pane.scrollTop).toBe(0);
      expect(home).toHaveFocus();
      expect(home).toHaveAccessibleDescription("已在样本开头");
      fireEvent.click(home);
      expect(byteField()).toHaveValue("123");
      fireEvent.click(
        screen.getByRole("button", { name: "十六进制", pressed: hex }),
      );
    }
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("keeps a confirmed range on sample reselection and clears it only on an explicit return", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: [65, 66, 67],
      selectedEnd: 3,
      sampleEnd: "3",
    }));
    const before = invoke.mock.calls.length;
    const home = screen.getByRole("button", { name: "回到样本" });
    const pane = screen.getByLabelText("日志原文");
    pane.focus();
    window.getSelection()!.selectAllChildren(pane);
    fireEvent.keyDown(pane, { key: "Enter", ctrlKey: true });
    fireEvent.change(byteField(), { target: { value: "2" } });
    const first = screen.getByRole("button", {
      name: "首个样本",
      pressed: true,
    });
    first.focus();
    fireEvent.click(first, { detail: 1 });
    expect(first).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toBe(pane);
    expect(pane.querySelector("[data-byte-target]")).toHaveTextContent("41");
    expect(byteField()).toHaveValue("2");
    pane.scrollTop = 0;
    fireEvent.scroll(pane);
    expect(screen.getByText("原文选区 [0, 3) · 3 字节")).toBeVisible();
    expect(home).toHaveAttribute("aria-disabled", "false");
    home.focus();
    fireEvent.click(home);
    expect(pane.querySelector("[data-byte-target]")).toBeNull();
    expect(screen.queryByText(/原文选区/)).toBeNull();
    expect(screen.queryByText("选区全在样本内")).toBeNull();
    expect(byteField()).toHaveValue("");
    expect(pane.textContent).toBe("41 42 43");
    expect(home).toHaveFocus();
    expect(home).toHaveAttribute("aria-disabled", "true");
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("keeps later text, a pending byte and preceding hex context on last sample reselection", async () => {
    const pending = deferred<unknown>();
    const lastPage = {
      ...evidence,
      start: "8192",
      sampleStart: "8192",
      sampleEnd: "8193",
      previous: true,
    };
    const invoke = await openScopedSample(
      ({ sample, page }) => {
        if (sample === "first") return evidence;
        return page
          ? { ...lastPage, start: "16384", selectedEnd: 0 }
          : lastPage;
      },
      () => pending.promise,
    );
    const last = screen.getByRole("button", { name: "末个样本" });
    last.focus();
    fireEvent.click(last);
    await screen.findByLabelText("日志原文");
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    const later = await screen.findByLabelText("日志原文");
    invoke.mockClear();
    fireEvent.click(last);
    expect(invoke).not.toHaveBeenCalled();
    expect(screen.getByLabelText("日志原文")).toBe(later);
    expect(later.textContent).toBe("A");
    locateByte("0");
    last.focus();
    fireEvent.click(last);
    expectSourceLoading(true);
    await act(async () =>
      pending.resolve({
        page: -1,
        evidence: {
          ...lastPage,
          start: "0",
          previous: false,
          selectedStart: 1,
        },
      }),
    );
    const pane = screen.getByLabelText("日志原文");
    expect(last).toHaveFocus();
    pane.scrollTop = 53;
    fireEvent.scroll(pane);
    fireEvent.change(byteField(), { target: { value: "5" } });
    fireEvent.click(last);
    expect(screen.getByLabelText("日志原文")).toBe(pane);
    expect(pane.scrollTop).toBe(53);
    expect(pane.querySelector("[data-byte-target]")).toHaveTextContent("41");
    expect(byteField()).toHaveValue("5");
    const skip = expectSourceShortcut("跳到标记");
    fireEvent.click(screen.getByRole("button", { name: "首个样本" }));
    expectSourceShortcut("正在读取", skip);
    const first = await screen.findByLabelText("日志原文");
    expectSourceShortcut("跳到原文", skip);
    expect(first.querySelector("[data-byte-target]")).toBeNull();
    expect(byteField()).toHaveValue("");
    expect(invoke.mock.calls).toEqual([
      ["source_at_byte", { id: doc.id, index: 0, sample: "last", offset: "0" }],
      ["source_page", { id: doc.id, index: 0, sample: "first", page: 0 }],
    ]);
  });

  it.each(["relative", "absolute"])(
    "allows deliberate sample reselection after a failed %s read, including single occurrences",
    async (kind) => {
      const head = {
        ...evidence,
        start: "1",
        sampleStart: "1",
        sampleEnd: "2",
        previous: true,
      };
      const fail = () => {
        throw temporary;
      };
      const invoke = await openScopedSample(
        ({ page }) => (page === 0 ? head : fail()),
        fail,
        { ...group, global: "1" },
      );
      const first = screen.getByRole("button", { name: "首个样本" });
      expect(screen.getByRole("button", { name: "末个样本" })).toBeDisabled();
      invoke.mockClear();
      if (kind === "relative")
        fireEvent.click(screen.getByRole("button", { name: /上一段/ }));
      else locateByte("0");
      first.focus();
      const retry = await screen.findByRole("button", { name: "重试读取原文" });
      expect(first).toHaveFocus();
      expectFreshEnter(first);
      fireEvent.click(retry);
      await screen.findByRole("button", { name: "重试读取原文" });
      first.focus();
      fireEvent.click(first);
      await screen.findByLabelText("日志原文");
      expect(first).toHaveFocus();
      expect(byteField()).toHaveValue("");
      const key = { id: doc.id, index: 0, sample: "first" };
      const request =
        kind === "relative"
          ? ["source_page", { ...key, page: -1 }]
          : ["source_at_byte", { ...key, offset: "0" }];
      expect(invoke.mock.calls).toEqual([
        request,
        request,
        ["source_page", { ...key, page: 0 }],
      ]);
    },
  );

  it("keeps the failed page-zero class jump for manual retry on sample reselection", async () => {
    const primary = { name: "A", page: 0 };
    const read = vi
      .fn()
      .mockResolvedValueOnce(evidence)
      .mockResolvedValueOnce(evidence)
      .mockRejectedValueOnce(temporary)
      .mockResolvedValue({
        ...evidence,
        classSpans: [{ kind: "primary", start: 0, end: 1 }],
      });
    await openScopedSample(read, undefined, {
      ...group,
      exception: { primary, cause: null, partial: false },
    });
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    await screen.findByLabelText("日志原文");
    fireEvent.click(
      screen.getByRole("button", { name: /首个样本 · 主异常 A/ }),
    );
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    fireEvent.click(
      screen.getByRole("button", { name: "首个样本", pressed: true }),
    );
    expect(read).toHaveBeenCalledTimes(3);
    expect(retry).toBeVisible();
    const measure = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return this.matches("[data-class=primary]")
          ? new DOMRect(0, 500, 30, 20)
          : new DOMRect();
      });
    onTestFinished(() => measure.mockRestore());
    fireEvent.click(retry);
    const pane = await screen.findByLabelText("日志原文");
    expect(pane).toHaveFocus();
    expect(pane.scrollTop).toBeGreaterThan(0);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it("returns locally after an absolute first-page read and ignores a retired pane", async () => {
    const pending = deferred<unknown>();
    const head = {
      ...evidence,
      bytes: [65, 66],
      sampleEnd: "2",
      selectedEnd: 2,
    };
    const invoke = await openScopedSample(
      ({ page }) =>
        page
          ? { ...head, start: "8192", selectedEnd: 0, previous: true }
          : head,
      () => pending.promise,
    );
    const home = screen.getByRole("button", { name: "回到样本" });
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    const old = await screen.findByLabelText("日志原文");
    old.scrollTop = 90;
    fireEvent.scroll(old);
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    await screen.findByLabelText("日志原文");
    locateByte("1");
    expect(home).toHaveAttribute("aria-disabled", "true");
    const before = invoke.mock.calls.length;
    fireEvent.click(home);
    await act(async () => pending.resolve({ page: 0, evidence: head }));
    const pane = screen.getByLabelText("日志原文");
    expect(pane.querySelector("[data-byte-target]")).toHaveTextContent("42");
    pane.scrollTop = 60;
    fireEvent.scroll(pane);
    expect(home).toHaveAttribute("aria-disabled", "false");
    home.focus();
    fireEvent.click(home);
    expect(screen.getByLabelText("日志原文")).toBe(pane);
    expect(pane.scrollTop).toBe(0);
    expect(pane.textContent).toBe("41 42");
    expect(pane.querySelector("[data-byte-target]")).toBeNull();
    fireEvent.scroll(old);
    expect(home).toHaveAttribute("aria-disabled", "true");
    expect(home).toHaveFocus();
    expect(
      screen.getByRole("button", { name: "末个样本", pressed: true }),
    ).toBeVisible();
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it.each(["retry", "move", "replace"])(
    "keeps the preceding context edge only for its own retry (%s)",
    async (action) => {
      const pending = deferred<unknown>();
      const first = { ...evidence, sampleStart: "8192", sampleEnd: "8193" };
      let attempts = 0;
      const invoke = await openScopedSample(({ page, sample }) => {
        if (sample === "last") return { ...evidence, bytes: [76] };
        if (page === -1) {
          if (++attempts === 1) throw temporary;
          return pending.promise;
        }
        return { ...first, previous: true, start: first.sampleStart };
      });
      const height = vi
        .spyOn(HTMLPreElement.prototype, "scrollHeight", "get")
        .mockReturnValue(1200);
      try {
        fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
        const previous = screen.getByRole("button", { name: /上一段/ });
        previous.focus();
        fireEvent.click(previous);
        expectSourceLoading(true);
        const retry = await screen.findByRole("button", {
          name: "重试读取原文",
        });
        expect(previous).toHaveFocus();
        expect(screen.queryByLabelText("日志原文")).toBeNull();
        fireEvent.click(retry);
        const last = screen.getByRole("button", { name: "末个样本" });
        if (action !== "retry") last.focus();
        if (action === "replace") fireEvent.click(last);
        await act(async () =>
          pending.resolve({ ...first, bytes: [80], selectedStart: 1 }),
        );
        const pane = await screen.findByLabelText("日志原文");
        expectSourceLoading(false);
        expect(action === "retry" ? pane : last).toHaveFocus();
        expect(pane.textContent).toBe(action === "replace" ? "4c" : "50");
        if (action === "replace") expect(pane.scrollTop).toBe(0);
        else expect(pane.scrollTop).toBeGreaterThan(0);
        expect(
          invoke.mock.calls
            .filter(([cmd]) => cmd === "source_page")
            .map(([, args]) => args.page),
        ).toEqual(action === "replace" ? [0, -1, -1, 0] : [0, -1, -1]);
      } finally {
        height.mockRestore();
      }
    },
  );

  it("does not scroll or focus the old pager after the reader moves away or changes sample", async () => {
    const late = deferred<void>(),
      current = deferred<unknown>();
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, bytes: "3" };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") {
        if (args.sample === "last")
          return {
            ...evidence,
            bytes: [76, 13, 10],
            sampleEnd: "3",
            selectedEnd: 3,
            next: false,
            continuesNextLine: false,
          };
        if (args.page === 1) return current.promise;
        if (args.page === 2)
          return late.promise.then(() => {
            throw expired;
          });
        return { ...evidence, bytes: [76], sampleEnd: "3" };
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    await screen.findByLabelText("日志原文");
    const next = screen.getByRole("button", { name: /下一段/ });
    const last = screen.getByRole("button", { name: "末个样本" });
    const reveal = vi.fn();
    Object.defineProperty(next, "scrollIntoView", { value: reveal });
    next.focus();
    fireEvent.click(next);
    last.focus();
    await act(async () =>
      current.resolve({
        ...evidence,
        start: "1",
        bytes: [13],
        sampleEnd: "3",
        previous: true,
        continuesPreviousLine: true,
        endsWithSplitCrlf: true,
      }),
    );
    expect(last).toHaveFocus();
    expect(reveal).not.toHaveBeenCalled();
    next.focus();
    fireEvent.click(next);
    last.focus();
    fireEvent.click(last);
    await act(async () => late.resolve());
    expect(last).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("L");
    for (const button of within(screen.getByLabelText("原文分页")).getAllByRole(
      "button",
    )) {
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
    }
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(4);
  });

  const byteField = () => screen.getByLabelText("文件字节偏移");
  const byteLine = () =>
    byteField().closest("form")!.querySelector('[role="status"] .byte-line');
  function beforeInput(
    field: HTMLElement,
    data: string | null,
    init?: InputEventInit,
  ) {
    return fireEvent(
      field,
      new InputEvent("beforeinput", {
        inputType: "insertText",
        data,
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  }

  function rejectEdit(
    field: HTMLElement,
    event: "paste" | "beforeinput",
    data: string,
  ) {
    field.focus();
    const accepted =
      event === "paste"
        ? fireEvent.paste(field, { clipboardData: { getData: () => data } })
        : beforeInput(field, data);
    expect(accepted).toBe(false);
    expect(field).toHaveValue("");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/请输入/);
    expect(screen.getByRole("alert")).toBeVisible();
  }

  function rejectNumber(
    field: HTMLElement,
    current: string,
    event: "paste" | "beforeinput",
    data = "2\r\n",
  ) {
    fireEvent.change(field, { target: { value: "2" } });
    rejectEdit(field, event, data);
    fireEvent.submit(field.closest("form")!);
    expect(field).toHaveFocus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field).toHaveValue(current);
    expect(screen.queryByRole("alert")).toBeNull();
  }

  function locateByte(value: string) {
    const field = byteField();
    field.focus();
    fireEvent.change(field, { target: { value } });
    fireEvent.submit(field.closest("form")!);
  }

  it("highlights only the class bytes and preserves exact text and hex while jumping within a page", async () => {
    const exception = {
      primary: { name: "AB", page: 0 },
      cause: { name: "C", page: 0 },
      partial: false,
    };
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return { total: 1, rows: [{ ...group, exception }] };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page")
        return {
          ...evidence,
          bytes: [0xe7, 0x95, 0x8c, 65, 66, 32, 67, 255, 67],
          invalidUtf8: 7,
          sampleEnd: "8",
          selectedEnd: 8,
          classSpans: [
            { kind: "primary", start: 3, end: 5 },
            { kind: "cause", start: 6, end: 7 },
          ],
        };
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    const source = await screen.findByLabelText("日志原文");
    expect(source.textContent).toBe("界AB C�C");
    expect(screen.getByText("Ctrl+Enter")).toBeVisible();
    expect(screen.queryByRole("button", { name: /类名末尾/ })).toBeNull();
    expect(source.querySelector("[data-class=primary]")?.textContent).toBe(
      "AB",
    );
    expect(source.querySelector("[data-class=cause]")?.textContent).toBe("C");
    fireEvent.click(
      screen.getByRole("button", { name: /首个样本 · 主异常 AB/ }),
    );
    expect(source).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(screen.queryByText("Ctrl+Enter")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: /首个样本 · 主链最深原因 C/ }),
    );
    expect(source).toHaveFocus();
    expect(source.textContent).toBe("e7 95 8c 41 42 20 43 ff 43");
    expect(source.querySelector("mark [data-invalid-byte]")?.textContent).toBe(
      "ff",
    );
    expect(source.querySelector("mark")?.textContent).toBe(
      "e7 95 8c 41 42 20 43 ff",
    );
    expect(source.querySelector("[data-class=primary]")?.textContent).toBe(
      "41 42",
    );
    const before = invoke.mock.calls.length;
    locateByte("4");
    expect(
      source.querySelector("[data-class=primary] [data-byte-target]")
        ?.textContent,
    ).toBe("42");
    expect(screen.getByText("字节 4 · 样本内")).toBeVisible();
    locateByte("7");
    expect(source.querySelector("[data-invalid-byte]")?.textContent).toBe("ff");
    expect(source.querySelector("[data-byte-target]")?.textContent).toBe("ff");
    expect(source.querySelectorAll("[data-byte-target]")).toHaveLength(1);
    expect(source.textContent).toBe("e7 95 8c 41 42 20 43 ff 43");
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(source.querySelector("[data-byte-target]")).toBeNull();
    expect(source.textContent).toBe("界AB C�C");
    expect(screen.getByText("Ctrl+Enter")).toBeVisible();
    expect(invoke).toHaveBeenCalledTimes(before);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(1);
  });

  it("reveals a truncated primary class end on page zero without reloading or keeping a byte marker", async () => {
    const prefix = "A".repeat(192);
    const bytes = [...new TextEncoder().encode(prefix + "Z: failed")];
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes,
        selectedEnd: bytes.length,
        sampleEnd: String(bytes.length),
        classSpans: [{ kind: "primary", start: 0, end: 193 }],
      }),
      undefined,
      {
        ...group,
        exception: {
          primary: {
            name: prefix + "…",
            page: 0,
            endPage: 0,
            truncatedStart: "0",
          },
          cause: null,
          partial: true,
        },
      },
    );
    const detail = screen.getByLabelText("模式异常信息");
    expect(detail).toHaveTextContent("异常链部分识别");
    expect(within(detail).getAllByRole("button")).toHaveLength(2);
    const link = within(detail).getByRole("button", {
      name: "定位首个样本主异常类名末尾",
    });
    const source = screen.getByLabelText("日志原文");
    const before = invoke.mock.calls.length;
    const token = source.querySelector("[data-class=primary]")!;
    vi.spyOn(source, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 100, 60),
    );
    vi.spyOn(token, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 100, 400),
    );
    fireEvent.click(link);
    expect(source).toHaveFocus();
    expect(source.scrollTop).toBeGreaterThanOrEqual(340);
    expect(token.textContent).toBe(prefix + "Z");
    locateByte("191");
    expect(source.querySelector("[data-byte-target]")).toBeInTheDocument();
    const reveal = vi.fn(() => source.querySelector("[data-byte-target]"));
    source.scrollIntoView = reveal;
    fireEvent.click(link);
    expect(reveal).toHaveReturnedWith(null);
    expect(source).toHaveFocus();
    expect(source.querySelector("[data-byte-target]")).toBeNull();
    expect(byteField()).toHaveValue("");
    expect(source.querySelector("[data-class=primary]")?.textContent).toMatch(
      /41 5a$/,
    );
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it.each([
    "start",
    "end",
    "logger start",
    "fits",
    "partial",
    "window scroll",
    "selection",
    "refocus",
    "mode change",
    "another jump",
  ])(
    "follows only the inspected annotation on resize (%s)",
    async (scenario) => {
      const name = "A".repeat(193);
      const invoke = await openScopedSample(
        () => ({
          ...evidence,
          bytes: [...new TextEncoder().encode("L " + name)],
          sampleEnd: "195",
          selectedEnd: 195,
          loggerSpan: { start: 0, end: 1 },
          classSpans: [{ kind: "primary", start: 2, end: 195 }],
        }),
        undefined,
        {
          ...group,
          loggerRange: { start: "0", end: "1", truncated: false },
          exception: {
            primary: {
              name: name.slice(0, 192) + "…",
              page: 0,
              endPage: 0,
              truncatedStart: "2",
            },
            cause: null,
            partial: false,
          },
        },
      );
      const pane = screen.getByLabelText("日志原文");
      const logger = scenario === "logger start";
      const token = pane.querySelector(
        logger ? "[data-logger]" : "[data-class]",
      )!;
      const reveal = vi.fn();
      pane.scrollIntoView = reveal;
      let y = 100,
        top = 300,
        height = 500;
      pane.getBoundingClientRect = () => new DOMRect(0, y, 500, 220);
      const line = (offset: number, h = 15) =>
        new DOMRect(0, y + top + offset - pane.scrollTop, 80, h);
      token.getBoundingClientRect = () => line(0, height);
      token.getClientRects = () => {
        const lines = [line(0), line(height - 15)];
        return Object.assign(lines, { item: (i: number) => lines[i] ?? null });
      };
      const start = logger || scenario === "start";
      const label = logger ? "定位首个样本 Logger 开头" : /首个样本 · 主异常 A/;
      fireEvent.click(
        screen.getByRole("button", {
          name: start ? label : "定位首个样本主异常类名末尾",
        }),
      );
      expect(pane).toHaveFocus();
      const selection = window.getSelection()!;
      if (scenario === "partial") {
        pane.scrollTop -= 9;
        fireEvent.scroll(pane);
      }
      if (scenario === "window scroll") {
        y = window.innerHeight;
        fireEvent.scroll(window);
      }
      if (scenario === "selection") selection.selectAllChildren(token);
      if (scenario === "refocus") {
        byteField().focus();
        pane.focus();
      }
      if (scenario === "mode change")
        fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      if (scenario === "another jump") jumpLogger("开头");
      reveal.mockClear();
      const calls = invoke.mock.calls.length;
      const scroll = pane.scrollTop;
      vi.stubGlobal("innerWidth", 660);
      if (start) top += 330;
      else if (scenario !== "fits") height += 460;
      // Reflow itself can send a scroll event before the window resize.
      fireEvent.scroll(pane);
      fireEvent.resize(window);
      if (start || scenario === "end") {
        expect(reveal).toHaveBeenCalledTimes(1);
        const edge = token.getClientRects()[start ? 0 : 1];
        expect(edge.top).toBeGreaterThanOrEqual(y);
        expect(edge.bottom).toBeLessThanOrEqual(y + 220);
      } else {
        expect(reveal).not.toHaveBeenCalled();
        expect(pane.scrollTop).toBe(scroll);
      }
      if (scenario === "selection") {
        expect(selection.toString()).toBe(name);
        selection.removeAllRanges();
      }
      expect(pane).toHaveFocus();
      expect(invoke).toHaveBeenCalledTimes(calls);
    },
  );

  it("uses the split cause end in the first sample across retry, late errors and moved focus", async () => {
    const retired = deferred<void>();
    const ready = deferred<void>();
    let attempts = 0;
    const invoke = await openScopedSample(
      async ({ sample, page }) => {
        if (sample === "last" || page === 0) return evidence;
        if (page === 2)
          return {
            ...evidence,
            bytes: [66],
            classSpans: [{ kind: "cause", start: 0, end: 1 }],
          };
        if (++attempts === 1) {
          await retired.promise;
          throw expired;
        }
        if (attempts === 2) throw temporary;
        await ready.promise;
        return {
          ...evidence,
          bytes: [67, 58],
          sampleEnd: "2",
          selectedEnd: 2,
          classSpans: [{ kind: "cause", start: 0, end: 1 }],
        };
      },
      undefined,
      {
        ...group,
        exception: {
          primary: { name: "A", page: 0 },
          cause: { name: "BC", page: 2, endPage: 3 },
          partial: false,
        },
      },
    );
    const link = screen.getByRole("button", {
      name: "定位首个样本主链最深原因类名末尾",
    });
    const start = screen.getByRole("button", {
      name: /首个样本 · 主链最深原因 BC/,
    });
    expect(
      screen.queryByRole("button", { name: "定位首个样本主异常类名末尾" }),
    ).toBeNull();
    fireEvent.click(link);
    fireEvent.click(start);
    const original = await screen.findByLabelText("日志原文");
    await act(async () => retired.resolve());
    expect(original).toHaveFocus();
    expect(original.textContent).toBe("B");
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    fireEvent.click(link);
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    expect(retry).toHaveFocus();
    fireEvent.click(retry);
    start.focus();
    await act(async () => ready.resolve());
    const target = await screen.findByLabelText("日志原文");
    expect(start).toHaveFocus();
    expect(
      screen.getByRole("button", { name: "首个样本", pressed: true }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: /^1970-01-01 00:01/, pressed: true }),
    ).toBeVisible();
    expect(target.querySelector("[data-class=cause]")?.textContent).toBe("43");
    fireEvent.click(link);
    expect(target).toHaveFocus();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd.startsWith("source_"))
        .map(([cmd, args]) => [cmd, args.sample, args.page]),
    ).toEqual([
      ["source_page", "first", 0],
      ["source_page", "first", 3],
      ["source_page", "first", 2],
      ["source_page", "last", 0],
      ["source_page", "first", 3],
      ["source_page", "first", 3],
    ]);
  });

  it("uses first-sample coordinates from a last sample, even on retry and superseded jumps", async () => {
    const exception = {
      primary: { name: "A", page: 0 },
      cause: { name: "B", page: 8 },
      partial: true,
    };
    const retired = deferred<void>();
    let attempts = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return { total: 1, rows: [{ ...group, exception }] };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") {
        if (args.sample === "last") return evidence;
        if (args.page === 0)
          return {
            ...evidence,
            sampleEnd: String(9 * 8192 + 1),
            sampleEndPage: 9,
            classSpans: [{ kind: "primary", start: 0, end: 1 }],
          };
        if (++attempts === 1)
          return retired.promise.then(() => {
            throw expired;
          });
        if (attempts === 2) throw temporary;
        return {
          ...evidence,
          bytes: [66],
          sampleEnd: String(9 * 8192 + 1),
          sampleEndPage: 9,
          classSpans: [{ kind: "cause", start: 0, end: 1 }],
        };
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    const cause = screen.getByRole("button", {
      name: /首个样本 · 主链最深原因 B/,
    });
    fireEvent.click(cause);
    fireEvent.click(
      screen.getByRole("button", { name: /首个样本 · 主异常 A/ }),
    );
    const original = await screen.findByLabelText("日志原文");
    await act(async () => retired.resolve());
    expect(original).toHaveFocus();
    expect(original).toHaveTextContent("41");
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    const last = await screen.findByLabelText("日志原文");
    expect(last.querySelector("[data-class]")).toBeNull();
    fireEvent.click(cause);
    fireEvent.click(
      await screen.findByRole("button", { name: "重试读取原文" }),
    );
    const target = await screen.findByLabelText("日志原文");
    expect(target).toHaveFocus();
    expect(target.querySelector("[data-class=cause]")).toHaveTextContent("42");
    expect(
      screen.getByRole("button", { name: "首个样本", pressed: true }),
    ).toBeVisible();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_page")
        .map(([, args]) => [args.sample, args.page]),
    ).toEqual([
      ["first", 0],
      ["first", 8],
      ["first", 0],
      ["last", 0],
      ["first", 8],
      ["first", 8],
    ]);
  });

  it("distinguishes equal messages by exception and keeps both class previews across minute and sample changes", async () => {
    const primary = "java.lang.IllegalStateException";
    const cause = "java.net.SocketTimeoutException";
    const rows = [cause, "java.sql.SQLException"].map((name, index) => ({
      ...group,
      index,
      exception: {
        primary: { name: primary, page: 0 },
        cause: { name, page: 0 },
        partial: false,
      },
    }));
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: 2 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: 2, rows };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "source_page")
        return {
          ...evidence,
          sampleMinute: minute(60),
          sampleMinuteCount: "1",
          sampleTime: "1970-01-01 00:01:00.005",
        };
    });
    render(<App />);
    openFile();
    const timeout = await screen.findByRole("button", {
      name: /SocketTimeoutException/,
    });
    expect(timeout).toHaveTextContent(group.message);
    expect(within(timeout).getByText("SocketTimeoutException")).toHaveAttribute(
      "title",
      cause,
    );
    expect(
      screen.getByRole("button", { name: /SQLException/ }),
    ).toHaveTextContent(group.message);
    fireEvent.click(timeout);
    const detail = screen.getByLabelText("模式异常信息");
    expect(detail).toHaveTextContent("主异常 " + primary);
    expect(detail).toHaveTextContent("主链最深原因 " + cause);
    expect(detail).not.toHaveTextContent("部分识别");
    fireEvent.click(
      await screen.findByRole("button", { name: "定位样本分钟" }),
    );
    await screen.findByRole("button", {
      name: /SocketTimeoutException/,
      pressed: true,
    });
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    await screen.findByLabelText("日志原文");
    expect(screen.getByLabelText("模式异常信息")).toBe(detail);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
    ).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /SQLException/ }));
    const replacement = screen.getByLabelText("模式异常信息");
    expect(replacement).toHaveTextContent("java.sql.SQLException");
    expect(replacement).not.toHaveTextContent(cause);
    fireEvent.click(screen.getByRole("button", { name: "全部时间" }));
    expect(screen.queryByLabelText("模式异常信息")).toBeNull();
  });

  it("qualifies colliding class names only against the visible pattern page", async () => {
    const cause = "app.api.io.FaultException";
    const primary = "app.db.io.FaultException";
    const logger = group.logger;
    const rows = [
      {
        ...group,
        exception: {
          primary: { name: "app.run.OtherException", page: 0 },
          cause: { name: cause, page: 0 },
          partial: false,
        },
      },
      {
        ...group,
        index: 1,
        exception: {
          primary: { name: primary, page: 0 },
          cause: null,
          partial: true,
        },
      },
    ];
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 21 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") {
        if (args.bucket !== null) return { total: 1, rows: [rows[0]] };
        return {
          total: 21,
          rows:
            args.page === 0
              ? [
                  ...rows,
                  ...Array.from({ length: 18 }, (_, i) => ({
                    ...group,
                    index: i + 2,
                    logger: "other." + i,
                  })),
                ]
              : [{ ...rows[1], index: 20 }],
        };
      }
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    const first = await screen.findByRole("button", {
      name: /api\.io\.FaultException/,
    });
    const second = screen.getByRole("button", {
      name: /部分识别 · db\.io\.FaultException/,
    });
    expect(first).toHaveTextContent(logger);
    expect(first).toHaveTextContent(group.message);
    expect(within(first).getByText("api.io.FaultException")).toHaveAttribute(
      "title",
      cause,
    );
    expect(
      within(second).getByText("部分识别 · db.io.FaultException"),
    ).toHaveAttribute("title", primary);
    const before = invoke.mock.calls.length;
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    expect(invoke).toHaveBeenCalledTimes(before);
    fireEvent.click(second);
    await screen.findByLabelText("日志原文");
    expect(screen.getByLabelText("模式异常信息")).toHaveTextContent(
      "主异常 " + primary,
    );
    fireEvent.click(screen.getByRole("button", { name: "模式下一页" }));
    expect(
      await screen.findByText("部分识别 · FaultException"),
    ).toHaveAttribute("title", primary);
    fireEvent.click(screen.getByRole("button", { name: "模式上一页" }));
    expect(await screen.findByText("api.io.FaultException")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /1970-01-01 00:01/ }));
    expect(await screen.findByText("FaultException")).toHaveAttribute(
      "title",
      cause,
    );
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
    ).toHaveLength(4);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(1);
  });

  it("keeps repeated, nested and incomplete exception names distinct without guessing components", async () => {
    const truncated = "a.".repeat(96) + "…";
    const cases = [
      ["Timeout", "Timeout"],
      ["com.Timeout", "com.Timeout"],
      ["org.com.Timeout", "org.com.Timeout"],
      ["net.Cache$Error", "Cache$Error"],
      ["net.Cache$Error", "Cache$Error"],
      ["a.b.timeout", "timeout"],
      ["org.x.OtherException", "OtherException"],
      ["org.partial.", "org.partial."],
      [truncated, truncated],
    ];
    const rows = cases.map(([name], index) => ({
      ...group,
      index,
      exception: {
        primary:
          name === truncated
            ? { name, page: 0, endPage: 0, truncatedStart: "24" }
            : { name, page: 0 },
        cause: null,
        partial: false,
      },
    }));
    bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    const buttons = await screen.findAllByRole("button", {
      name: /orders.Service/,
    });
    expect(buttons).toHaveLength(cases.length);
    for (const [index, button] of buttons.entries()) {
      const [name, label] = cases[index];
      expect(within(button).getByText(label)).toHaveAttribute("title", name);
    }
  });

  it("distinguishes truncated wrappers hidden by a shared cause using first-sample bytes", async () => {
    const name = "a.".repeat(96) + "…";
    const rows = ["9007199254740993", "9007199254741993"].map(
      (truncatedStart, index) => ({
        ...group,
        index,
        exception: {
          primary: { name, page: 0, endPage: 0, truncatedStart },
          cause: { name: "app.Timeout", page: 0 },
          partial: false,
        },
      }),
    );
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return { ...doc, groups: 2, bytes: "9007199254743993" };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return args.bucket === null
          ? { total: 2, rows }
          : { total: 1, rows: [rows[1]] };
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    const list = within(await screen.findByLabelText("故障模式列表"));
    const [first, second] = list.getAllByRole("button");
    expect(first).toHaveAccessibleName(
      /Timeout 首个样本类名预览已截断 · 主异常起始字节 9007199254740993/,
    );
    expect(second).toHaveAccessibleName(/主异常起始字节 9007199254741993/);
    const before = invoke.mock.calls.length;
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    expect(invoke).toHaveBeenCalledTimes(before);
    fireEvent.click(screen.getByRole("button", { name: /^1970-01-01 00:01/ }));
    const scoped = await screen.findByRole("button", {
      name: /主异常起始字节 9007199254741993 1 \/ 3/,
    });
    fireEvent.keyDown(scoped, { key: "Enter", ctrlKey: true });
    await screen.findByLabelText("日志原文");
    expect(screen.getByLabelText("模式异常信息")).toHaveTextContent(name);
    expect(
      screen.getByRole("button", { name: "定位首个样本主异常类名末尾" }),
    ).toBeVisible();
    expect(invoke.mock.calls.filter(([cmd]) => cmd === "source_page")).toEqual([
      ["source_page", { id: doc.id, index: 1, sample: "first", page: 0 }],
    ]);
  });

  it("labels only truncated class roles and leaves a short split class alone", async () => {
    const long = { name: "A".repeat(192) + "…", page: 0, endPage: 0 };
    const primary = { ...long, truncatedStart: "105" };
    const cause = { ...long, truncatedStart: "410" };
    const split = { name: "app.Failure", page: 0, endPage: 1 };
    const rows = [
      { primary, cause: null, partial: true },
      { primary: null, cause, partial: true },
      { primary, cause, partial: false },
      { primary: split, cause: null, partial: false },
    ].map((exception, index) => ({ ...group, index, exception }));
    bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    const list = within(await screen.findByLabelText("故障模式列表"));
    const [direct, deepest, both, complete] = list.getAllByRole("button");
    expect(direct).toHaveAccessibleName(/部分识别 .*主异常起始字节 105 1$/);
    expect(deepest).toHaveAccessibleName(
      /部分识别 .*首个样本类名预览已截断 · 主链最深原因起始字节 410 1$/,
    );
    expect(both).toHaveAccessibleName(
      /主异常起始字节 105 · 主链最深原因起始字节 410 1$/,
    );
    expect(complete).toHaveAccessibleName(/Failure 1$/);
    expect(complete).not.toHaveTextContent("已截断");
  });

  it("shows distinct primary exceptions behind the same cause only within the current scope", async () => {
    const cause = { name: "java.net.SocketTimeoutException", page: 0 };
    const rows = ["api", "db"].map((service, index) => ({
      ...group,
      index,
      exception: {
        primary: { name: `app.${service}.DispatchException`, page: 0 },
        cause,
        partial: index === 1,
      },
    }));
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return args.bucket === null
          ? { total: 2, rows }
          : { total: 1, rows: [rows[1]] };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    const first = await screen.findByRole("button", {
      name: /主链最深原因 SocketTimeoutException 主异常 api\.DispatchException/,
    });
    const second = screen.getByRole("button", {
      name: /部分识别 · 主链最深原因 SocketTimeoutException 主异常 db\.DispatchException/,
    });
    expect(
      within(first).getByText("主链最深原因 SocketTimeoutException"),
    ).toHaveAttribute("title", cause.name);
    expect(
      within(second).getByText("主异常 db.DispatchException"),
    ).toHaveAttribute("title", rows[1].exception.primary.name);
    const before = invoke.mock.calls.length;
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    expect(invoke).toHaveBeenCalledTimes(before);
    fireEvent.keyDown(second, { key: "Enter", ctrlKey: true });
    await screen.findByLabelText("日志原文");
    expect(screen.getByLabelText("模式异常信息")).toHaveTextContent(
      "主异常 app.db.DispatchException",
    );
    expect(screen.getByLabelText("模式异常信息")).toHaveTextContent(
      "主链最深原因 java.net.SocketTimeoutException",
    );
    expect(invoke).toHaveBeenCalledWith("source_page", {
      id: doc.id,
      index: 1,
      sample: "first",
      page: 0,
    });
    fireEvent.click(screen.getByRole("button", { name: /^1970-01-01 00:01/ }));
    expect(
      await screen.findByText("部分识别 · SocketTimeoutException"),
    ).toHaveAttribute("title", cause.name);
    expect(screen.queryByText(/主异常 /)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "全部时间" }));
    expect(
      await screen.findByText("主异常 api.DispatchException"),
    ).toBeVisible();
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
    ).toHaveLength(3);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(1);
  });

  it("keeps both exception hints and scoped counts on a single keyboard target", async () => {
    const rows = ["api", "web"].map((name, index) => ({
      ...group,
      index,
      count: index ? "1234" : "11",
      global: index ? "5678" : "123",
      exception: {
        primary: { name: "app." + name + ".DispatchException", page: 0 },
        cause: { name: "java.net.SocketTimeoutException", page: 0 },
        partial: false,
      },
    }));
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: 2, rows };
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /1970-01-01 00:01/ }),
    );
    const first = await screen.findByRole("button", {
      name: /主异常 api\.DispatchException 11 \/ 123/,
    });
    const last = screen.getByRole("button", {
      name: /主链最深原因 SocketTimeoutException 主异常 web\.DispatchException 1,234 \/ 5,678/,
    });
    const calls = invoke.mock.calls.length;
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "End" });
    expect(last).toHaveFocus();
    expect(last).toHaveAttribute("tabindex", "0");
    expect(first).toHaveAttribute("tabindex", "-1");
    expect(invoke).toHaveBeenCalledTimes(calls);
    fireEvent.keyDown(last, { key: "Enter", ctrlKey: true });
    await screen.findByLabelText("日志原文");
    expect(last).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("模式异常信息")).toHaveTextContent(
      "主异常 app.web.DispatchException",
    );
  });

  it("distinguishes a wrapper from a direct exception and leaves unrelated rows compact", async () => {
    const type = (name: string) => ({ name, page: 0 });
    const cause = type("app.Timeout");
    const primary = type("app.Outer");
    const chain = { primary, cause, partial: false };
    const long = "org." + "x".repeat(188) + "…";
    const rows = [
      { ...group, exception: chain },
      { ...group, exception: { primary: cause, cause: null, partial: false } },
      {
        ...group,
        exception: {
          ...chain,
          primary: { ...type(long), endPage: 0, truncatedStart: "42" },
          partial: true,
        },
      },
      { ...group, message: "different", exception: chain },
      { ...group, logger: "another.Service", exception: chain },
      { ...group, logger: "another.Service", exception: chain },
      { ...group, exception: { ...chain, cause: type("db.Timeout") } },
      { ...group, exception: { ...chain, primary: null, partial: true } },
    ].map((row, index) => ({ ...row, index }));
    bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    const list = await screen.findByLabelText("故障模式列表");
    const buttons = within(list).getAllByRole("button");
    expect(buttons[0]).toHaveAccessibleName(
      /主链最深原因 app\.Timeout 主异常 Outer/,
    );
    expect(buttons[1]).toHaveTextContent("app.Timeout");
    expect(buttons[2]).toHaveTextContent("部分识别 · 主链最深原因 app.Timeout");
    expect(buttons[2]).toHaveTextContent("主异常 " + long);
    expect(buttons[6]).toHaveTextContent("db.Timeout");
    for (const i of [1, 3, 4, 5, 6, 7])
      expect(buttons[i]).not.toHaveTextContent(/主异常|主链最深原因/);
    expect(buttons[7]).toHaveTextContent("部分识别 · app.Timeout");
  });

  it.each([
    ["primary", "IllegalStateException"],
    ["cause", "TimeoutException"],
    [
      "shared cause",
      "主链最深原因 TimeoutException 主异常 IllegalStateException",
    ],
  ])(
    "separates a real %s hint from literal messages in both scopes",
    async (kind, hint) => {
      const primary = { name: "java.lang.IllegalStateException", page: 0 };
      const cause =
        kind === "primary" ? null : { name: "app.TimeoutException", page: 0 };
      const row = { ...group, firstMinute: 60, message: "charge failed" };
      const rows = [
        { ...row, exception: { primary, cause, partial: false } },
        { ...row, message: `charge failed ${hint}` },
        { ...row, message: `charge failed 异常预览 ${hint}` },
      ];
      if (kind === "shared cause")
        rows.push({
          ...row,
          exception: {
            primary: { name: "app.Wrapper", page: 0 },
            cause,
            partial: false,
          },
        });
      const invoke = bridge((cmd, { bucket }) => {
        if (cmd === "open_log") return { ...doc, groups: rows.length };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page")
          return {
            total: rows.length,
            rows: rows.map((item, index) => ({
              ...item,
              index,
              count: bucket === null ? item.global : item.count,
            })),
          };
      });
      render(<App />);
      openFile();
      function checkNames(counts: string) {
        const [real, literal, quoted] = resultRows("故障模式列表");
        const prefix = "orders.Service 消息预览 charge failed";
        const name = `${prefix} 异常预览 ${hint} ${counts}`;
        expect(real).toHaveAccessibleName(name);
        expect(literal).toHaveAccessibleName(`${prefix} ${hint} ${counts}`);
        expect(quoted).toHaveAccessibleName(
          `${name} 消息预览含 1 处“异常预览”字样`,
        );
      }
      await screen.findByLabelText("故障模式列表");
      checkNames("3");
      fireEvent.click(resultRows("时间线分钟")[0]);
      await screen.findAllByRole("button", { name: /charge failed .* 1 \/ 3/ });
      checkNames("1 / 3");
      expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
    },
  );

  it("counts only literal exception cues by field alongside byte cues and a real hint", async () => {
    const row = {
      ...group,
      logger: "abc首个无效字节异常预览",
      message: "首个无效字节异常预览异常预览",
      exception: {
        primary: { name: "app.Failure", page: 0 },
        cause: null,
        partial: false,
      },
    };
    bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { ...patterns, rows: [row] };
    });
    render(<App />);
    openFile();
    expect(
      await screen.findByRole("button", { name: /abc/ }),
    ).toHaveAccessibleName(
      "abc首个无效字节异常预览 消息预览 首个无效字节异常预览异常预览 异常预览 Failure 1 " +
        "Logger 预览含 1 处“首个无效字节”字样，Logger 预览含 1 处“异常预览”字样，消息预览含 1 处“首个无效字节”字样，消息预览含 2 处“异常预览”字样",
    );
  });

  it("labels partial evidence without inventing classes or treating a truncated package as a short name", async () => {
    const truncated = "org." + "a".repeat(188) + "…";
    const rows = [
      {
        ...group,
        exception: {
          primary: {
            name: truncated,
            page: 0,
            endPage: 0,
            truncatedStart: "17",
          },
          cause: null,
          partial: true,
        },
      },
      {
        ...group,
        index: 1,
        exception: { primary: null, cause: null, partial: true },
      },
      { ...group, index: 2 },
    ];
    bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: 3 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: 3, rows };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    const [known, unknown, plain] = await screen.findAllByRole("button", {
      name: /orders.Service/,
    });
    expect(known).toHaveTextContent("部分识别 · " + truncated);
    expect(unknown).toHaveTextContent("部分识别");
    expect(plain).not.toHaveTextContent("部分识别");
    const prefix = "orders.Service 消息预览 orderId=17 failed";
    expect(known).toHaveAccessibleName(
      `${prefix} 异常预览 部分识别 · ${truncated} 首个样本类名预览已截断 · 主异常起始字节 17 1`,
    );
    expect(unknown).toHaveAccessibleName(`${prefix} 异常预览 部分识别 1`);
    expect(plain).toHaveAccessibleName(`${prefix} 1`);
    fireEvent.click(known);
    const details = () => screen.getByLabelText("模式异常信息");
    expect(details()).toHaveTextContent("主异常 " + truncated);
    expect(details()).not.toHaveTextContent("主链最深原因");
    const buttons = within(details()).getAllByRole("button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName("首个样本 · 主异常 " + truncated);
    expect(buttons[1]).toHaveAccessibleName("定位首个样本主异常类名末尾");
    fireEvent.click(unknown);
    expect(details()).toHaveTextContent(/^异常链部分识别$/);
    expect(within(details()).queryByRole("button")).toBeNull();
    fireEvent.click(plain);
    await screen.findByLabelText("日志原文");
    expect(screen.queryByLabelText("模式异常信息")).toBeNull();
  });

  function expectSampleDestination(destination: string, comparison?: string) {
    const cue = screen.getByLabelText("全文件样本时间");
    const jump = within(cue).getByRole("button", { name: "定位样本分钟" });
    const labels = jump
      .getAttribute("aria-describedby")
      ?.split(" ")
      .map((id) => document.getElementById(id));
    const expected = comparison ? [destination, comparison] : [destination];
    expect(labels?.map((label) => label?.textContent)).toEqual(expected);
    for (const label of labels!) expect(label).toBeVisible();
    // Accessible text can add spaces between the emphasis, bracket and time.
    expect(jump).toHaveAccessibleDescription(
      new RegExp("^" + expected.join(" ").replace("（", "\\s*（\\s*") + "$"),
    );
  }

  it("locates a sample's own minute, preserving context bytes across changes of scope", async () => {
    const original = minute(0, 1, 1);
    const sampleTime = "1969-12-31 20:30:59.007 UTC-03:30";
    const row = { ...group, index: 20 };
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, utc: true, groups: 21 };
      if (cmd === "timeline_page")
        return {
          total: 17,
          rows: [{ ...timeline.rows[0], start: args.page === 0 ? -3600 : 0 }],
        };
      if (cmd === "pattern_page") {
        if (args.bucket === null) return { ...patterns, total: 21 };
        return { total: args.bucket === 0 ? 21 : 1, rows: [row] };
      }
      if (cmd === "pattern_activity")
        return {
          activeMinutes: 2,
          untimed: "1",
          range: {
            first: minute(-3600),
            firstCount: "1",
            last: original,
            lastCount: "1",
            peak: minute(-3600),
            count: "1",
          },
        };
      if (cmd === "pattern_neighbors")
        return args.bucket === 0
          ? { ...neighbors, previous: neighbor(minute(-3600)), globalPage: 1 }
          : { ...neighbors, next: neighbor(original), globalPage: 1 };
      if (cmd === "source_page")
        return {
          ...evidence,
          sampleMinute: original,
          sampleMinuteCount: "1",
          sampleTime,
          sampleStart: "1",
          sampleEnd: "2",
          previous: args.page !== -1,
          ...(args.page === -1
            ? { bytes: [255], invalidUtf8: 0, selectedStart: 1, selectedEnd: 1 }
            : { start: "1" }),
        };
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /^1969-12-31 23:00/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    const cue = () => screen.getByLabelText("全文件样本时间");
    await screen.findByText("不在当前分钟");
    const difference =
      "不在当前分钟（1969-12-31 23:00 UTC）· 样本分钟晚 1 小时";
    const destination = "样本分钟 1970-01-01 00:00 · UTC · 此模式 1 次";
    const sampleJump = () =>
      screen.getByRole("button", { name: "定位样本分钟" });
    expectSampleDestination(destination, difference);
    expect(cue()).toHaveTextContent("样本时间 " + sampleTime);
    fireEvent.click(screen.getByRole("button", { name: /上一段/ }));
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    const source = screen.getByLabelText("日志原文");
    expect(source).toHaveTextContent("ff");
    expect(source.querySelector("[data-invalid-byte]")?.textContent).toBe("ff");
    expect(source.querySelector("mark")?.textContent).toBe("");
    expect(screen.getByText("样本之前")).toBeVisible();
    expect(screen.getByText("样本行 1–1 · 字节 [1, 2)")).toBeVisible();
    expect(screen.getByText("本段字节 [0, 1)")).toBeVisible();
    expect(screen.getByText("样本 0 字节 · 上下文 1 字节")).toBeVisible();
    expect(screen.getByLabelText("原文编码提示")).toHaveTextContent(
      "字节 0 · 样本外",
    );
    expect(cue()).toHaveTextContent("样本分钟 1970-01-01 00:00 · UTC");
    expect(cue()).toHaveTextContent("样本时间 " + sampleTime);
    expect(cue()).toHaveTextContent("不在当前分钟");
    expectSampleDestination(destination, difference);
    fireEvent.click(screen.getByRole("button", { name: "定位样本分钟" }));
    expect(screen.getByRole("heading", { name: "事件时间线" })).toHaveFocus();
    const located = await screen.findByRole("button", {
      name: /^1970-01-01 00:00/,
      pressed: true,
    });
    expect(located).toHaveFocus();
    expectFreshEnter(located);
    expect(
      await screen.findByRole("button", {
        name: /orders.Service/,
        pressed: true,
      }),
    ).toBeVisible();
    expect(cue()).toHaveTextContent("属于当前分钟");
    expect(cue()).not.toHaveTextContent(difference);
    expectSampleDestination(destination, "属于当前分钟");
    expect(cue()).toHaveTextContent("样本时间 " + sampleTime);
    expect(cue()).not.toHaveTextContent("日志本地时间");
    expect(invoke).toHaveBeenCalledWith("pattern_page", {
      id: doc.id,
      bucket: 0,
      page: 1,
    });
    const reads = invoke.mock.calls.length;
    const reveal = vi.fn();
    located.scrollIntoView = reveal;
    sampleJump().focus();
    fireEvent.click(sampleJump());
    expect(located).toHaveFocus();
    expect(reveal).toHaveBeenCalledExactlyOnceWith({
      block: "nearest",
      inline: "nearest",
    });
    fireEvent.keyDown(located, { key: "ArrowRight" });
    const scoped = screen.getByRole("button", {
      name: /orders.Service/,
      pressed: true,
    });
    expect(scoped).toHaveFocus();
    fireEvent.keyDown(scoped, { key: "ArrowLeft" });
    expect(located).toHaveFocus();
    expect(invoke).toHaveBeenCalledTimes(reads);
    fireEvent.click(screen.getByRole("button", { name: "上一活跃分钟" }));
    await screen.findByRole("button", {
      name: /^1969-12-31 23:00/,
      pressed: true,
    });
    expect(cue()).toHaveTextContent("不在当前分钟");
    expectSampleDestination(destination, difference);
    fireEvent.click(screen.getByRole("button", { name: "回到全文件" }));
    await screen.findByText("整个文件");
    expect(cue()).not.toHaveTextContent("当前分钟");
    expectSampleDestination(destination);
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(2);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_activity"),
    ).toHaveLength(1);
  });

  it("hides the previous minute while loading or retrying another sample and ignores a late reply", async () => {
    const pending = deferred<unknown>();
    let attempts = 0;
    bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page")
        return { ...timeline, rows: [{ ...timeline.rows[0], start: 0 }] };
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "source_page") {
        if (args.sample === "first")
          return {
            ...evidence,
            sampleMinute: minute(-60),
            sampleMinuteCount: "1",
            sampleTime: "1969-12-31 23:59:59.991",
          };
        if (++attempts === 1) return pending.promise;
        if (attempts === 2) throw temporary;
        return evidence;
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /^1970-01-01 00:00/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    const last = screen.getByRole("button", { name: "末个样本" });
    await screen.findByRole("button", { name: "定位样本分钟" });
    fireEvent.click(last);
    expect(screen.queryByLabelText("全文件样本时间")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "首个样本" }));
    await screen.findByLabelText("全文件样本时间");
    await act(async () =>
      pending.resolve({
        ...evidence,
        sampleMinute: minute(0),
        sampleMinuteCount: "42",
        sampleTime: "1970-01-01 00:00:00.005",
      }),
    );
    expect(screen.getByLabelText("全文件样本时间")).toHaveTextContent(
      "样本时间 1969-12-31 23:59:59.991 日志本地时间",
    );
    expect(screen.queryByText(/00:00:00\.005/)).toBeNull();
    expect(screen.getByLabelText("全文件样本时间")).toHaveTextContent(
      "1969-12-31 23:59 · 日志本地时间",
    );
    expectSampleDestination(
      "样本分钟 1969-12-31 23:59 · 日志本地时间 · 此模式 1 次",
      "不在当前分钟（1970-01-01 00:00 日志本地时间）· 样本分钟早 1 分钟",
    );
    fireEvent.click(last);
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    expect(screen.queryByLabelText("全文件样本时间")).toBeNull();
    fireEvent.click(retry);
    const cue = await screen.findByLabelText("全文件样本时间");
    expect(cue).toHaveTextContent("样本无有效时间");
    expect(cue).not.toHaveTextContent("此模式");
    expect(cue).not.toHaveTextContent("样本时间");
    expect(cue).not.toHaveTextContent("当前分钟");
    expect(within(cue).queryByRole("button")).toBeNull();
  });

  async function openScopedSample(
    read: (args: Record<string, unknown>) => unknown,
    readByte?: (args: Record<string, unknown>) => unknown,
    row: Group = group,
    size: string = maxU64,
  ) {
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, bytes: size };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return args.bucket === null
          ? { total: row.index + 1, rows: [{ ...row, count: row.global }] }
          : { total: 1, rows: [row] };
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return read(args);
      if (cmd === "source_at_byte") return readByte?.(args);
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /1970-01-01 00:01/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    await screen.findByLabelText("日志原文");
    return invoke;
  }

  const jumpMessage = (edge: "开头" | "末尾") =>
    fireEvent.click(
      screen.getByRole("button", { name: "定位首个样本消息" + edge }),
    );

  const jumpLogger = (edge: "开头" | "末尾") =>
    fireEvent.click(
      screen.getByRole("button", { name: "定位首个样本 Logger " + edge }),
    );

  const inspectPreview = (field: "logger" | "message") =>
    screen.getByRole("button", {
      name:
        field === "logger"
          ? "定位无效字节 · 首个样本 Logger 预览"
          : "定位无效字节 · 首个样本消息预览",
    });

  it("marks only out-of-minute or untimed global previews and ignores a late pattern page", async () => {
    const late = deferred<unknown>();
    const rows = [0, 60, null].map((firstMinute, index) => ({
      ...group,
      index,
      firstMinute,
      logger: index === 0 ? "logger0 消息预览" : `logger${index}`,
    }));
    const invoke = bridge((cmd, { bucket }) => {
      if (cmd === "open_log") return { ...doc, utc: true, groups: rows.length };
      if (cmd === "timeline_page")
        return {
          total: 2,
          rows: [0, 60].map((start) => ({
            ...timeline.rows[0],
            start,
            patterns: start === 0 ? "1" : String(rows.length),
            groups: start === 0 ? 1 : rows.length,
          })),
        };
      if (cmd === "pattern_page")
        return bucket === 0 ? late.promise : { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    await screen.findByText(rows[0].logger);
    expect(screen.getByText("Logger / 全文件首个样本消息")).toBeVisible();
    expect(screen.queryByText(/预览来自其他分钟|预览无有效时间/)).toBeNull();
    const [zero, next] = resultRows("时间线分钟");
    fireEvent.click(zero);
    fireEvent.click(next);
    await screen.findByText(rows[0].logger);
    await act(async () => late.resolve({ total: 1, rows: [rows[1]] }));
    const [other, same, untimed] = resultRows("故障模式列表");
    expect(other).toHaveAccessibleName(
      "logger0 消息预览 消息预览 orderId=17 failed 预览来自其他分钟 · 1970-01-01 00:00 UTC 1 / 3 Logger 预览含 1 处“消息预览”字样",
    );
    expect(same).toHaveAccessibleName(
      "logger1 消息预览 orderId=17 failed 1 / 3",
    );
    expect(untimed).toHaveAccessibleName(
      "logger2 消息预览 orderId=17 failed 预览无有效时间 1 / 3",
    );
    fireEvent.click(zero);
    expect(
      await screen.findByText("预览来自其他分钟 · 1970-01-01 00:01 UTC"),
    ).toBeVisible();
    expect(screen.queryByText("预览无有效时间")).toBeNull();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "pattern_page")
        .map(([, args]) => args.bucket),
    ).toEqual([null, 0, 60, 0]);
  });

  it.each([
    [0, true, "预览来自其他分钟", " · 1970-01-01 00:00 UTC"],
    [-60, false, "预览来自其他分钟", " · 1969-12-31 23:59 日志本地时间"],
    [null, false, "预览无有效时间", ""],
  ] as const)(
    "separates a real preview notice from a literal message for first minute %s",
    async (firstMinute, utc, cue, time) => {
      const notice = cue + time;
      const rows = [
        { ...group, firstMinute },
        {
          ...group,
          index: 1,
          firstMinute: 60,
          message: group.message + " " + notice,
        },
      ];
      bridge((cmd) => {
        if (cmd === "open_log") return { ...doc, utc, groups: 2 };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return { total: 2, rows };
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: /1970-01-01 00:01/ }),
      );
      expect(await screen.findByText(notice)).toBeVisible();
      const [real, literal] = resultRows("故障模式列表");
      const name = `orders.Service 消息预览 orderId=17 failed ${notice} 1 / 3`;
      expect(real).toHaveAccessibleName(name);
      expect(literal).toHaveAccessibleName(
        `${name} 消息预览含 1 处“${cue}”字样`,
      );
    },
  );

  it("counts repeated literal time cues by field with and without a minute filter", async () => {
    const row = {
      ...group,
      logger:
        "orders\u200b消息预览预览无有效时间预览来自其他分钟预览来自其他分钟",
      message: "\u2060预览无有效时间预览无有效时间预览来自其他分钟",
    };
    const suffix =
      "Logger 预览含 1 个特殊字符，消息预览含 1 个特殊字符，Logger 预览含 1 处“消息预览”字样，Logger 预览含 2 处“预览来自其他分钟”字样，Logger 预览含 1 处“预览无有效时间”字样，消息预览含 1 处“预览来自其他分钟”字样，消息预览含 2 处“预览无有效时间”字样";
    const name =
      "特殊字符 orders〔U+200B〕消息预览预览无有效时间预览来自其他分钟预览来自其他分钟 消息预览 特殊字符 〔U+2060〕预览无有效时间预览无有效时间预览来自其他分钟";
    const invoke = bridge((cmd, { bucket }) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return {
          ...patterns,
          rows: [bucket === null ? { ...row, count: row.global } : row],
        };
    });
    render(<App />);
    openFile();
    expect(
      await screen.findByRole("button", { name: /orders/ }),
    ).toHaveAccessibleName(`${name} 3 ${suffix}`);
    fireEvent.click(resultRows("时间线分钟")[0]);
    const notice = "预览来自其他分钟 · 1970-01-01 00:00 日志本地时间";
    expect(await screen.findByText(notice)).toBeVisible();
    expect(resultRows("故障模式列表")[0]).toHaveAccessibleName(
      `${name} ${notice} 1 / 3 ${suffix}`,
    );
    expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
  });

  it("keeps the first preview minute when the last sample matches the filter", async () => {
    await openScopedSample(
      ({ sample }) => ({
        ...evidence,
        sampleMinute: minute(sample === "last" ? 60 : -60),
        sampleMinuteCount: "1",
        sampleTime:
          sample === "last"
            ? "1970-01-01 00:01:00.000"
            : "1969-12-31 23:59:00.000",
      }),
      undefined,
      { ...group, firstMinute: -60 },
    );
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    await screen.findByText("属于当前分钟");
    const [row] = resultRows("故障模式列表");
    expect(
      within(row).getByText("预览来自其他分钟 · 1969-12-31 23:59 日志本地时间"),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "回到全文件" }));
    await screen.findByText("orders.Service");
    expect(screen.queryByText(/预览来自其他分钟/)).toBeNull();
  });

  it("distinguishes empty, literal, whitespace and hidden characters in visible and accessible previews", async () => {
    const name = "故障  日志\u200b.log";
    const joined = "می\u200cروم 👩\u200d💻 ❤️ 〔U+200B〕";
    const cases = [
      ["", "（空消息） · 0 字节"],
      ["（空消息）", "（空消息）"],
      ["（空消息） · 0 字节", "字面文本 （空消息） · 0 字节"],
      ["〔空格〕", "〔空格〕"],
      ["〔Tab〕", "〔Tab〕"],
      ["空白标记 〔空格〕", "字面文本 空白标记 〔空格〕"],
      ["〔空格〕\t", "空白标记 〔〔空格〕〔Tab〕"],
      [" 〔Tab〕", "空白标记 〔空格〕〔〔Tab〕"],
      [" ", "空白标记 〔空格〕"],
      ["  ", "空白标记 〔空格×2〕"],
      ["\t", "空白标记 〔Tab〕"],
      [" 失败 ", "空白标记 〔空格〕失败〔空格〕"],
      ["订单 failed", "订单 failed"],
      ["x …", "x …"],
      ["订单  failed", "空白标记 订单〔空格×2〕failed"],
      ["a \t\t  b", "空白标记 a〔空格〕〔Tab×2〕〔空格×2〕b"],
      [joined, joined],
      ["特殊字符 〔U+200B〕", "字面文本 特殊字符 〔U+200B〕"],
      [
        "\u200b\u200bdisk\u00ad full\u2060\ufeff",
        "特殊字符 〔U+200B〕〔U+200B〕disk〔U+00AD〕 full〔U+2060〕〔U+FEFF〕",
      ],
      [
        "\0\u001b\u001f\u007f\u0085\u009f",
        "特殊字符 〔U+0000〕〔U+001B〕〔U+001F〕〔U+007F〕〔U+0085〕〔U+009F〕",
      ],
    ];
    const rows = cases.map(([message], index) => ({
      ...group,
      index,
      message,
    }));
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, name, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    const buttons = await screen.findAllByRole("button", {
      name: /orders\.Service/,
    });
    const filename = "特殊字符 故障〔空格×2〕日志〔U+200B〕.log";
    expect(screen.getByRole("heading", { name: filename }).textContent).toBe(
      filename,
    );
    expect(buttons).toHaveLength(cases.length);
    for (const [i, button] of buttons.entries()) {
      const expected = cases[i][1];
      expect(button.querySelector("small")).toHaveTextContent(expected);
      const origin = expected.startsWith("特殊字符 ")
        ? " 消息预览含 " +
          (expected.match(/〔U\+/g) ?? []).length +
          " 个特殊字符"
        : "";
      expect(button).toHaveAccessibleName(
        "orders.Service 消息预览 " + expected + " 1" + origin,
      );
    }
    expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
  });

  it.each(["logger", "message"] as const)(
    "distinguishes spaces around direction controls and literal warnings in the %s",
    async (field) => {
      const warning =
        field === "logger" ? "Logger 含方向控制符" : "消息含方向控制符";
      const labels = warning + " 空白标记 ";
      const cases = [
        ["\t\u202e", labels + "〔Tab〕 U+202E"],
        [labels + "〔Tab〕 U+202E", "字面文本 " + labels + "〔Tab〕 U+202E"],
        [
          "空白标记 〔Tab〕\u202e",
          warning + " 字面文本 空白标记 〔Tab〕 U+202E",
        ],
        [
          "字面文本 空白标记 〔Tab〕\u202e",
          warning + " 字面文本 字面文本 空白标记 〔Tab〕 U+202E",
        ],
        ["\u202e\t", labels + "U+202E 〔Tab〕"],
        [
          "空白标记\u202e〔Tab〕",
          warning + " 字面文本 空白标记 U+202E 〔Tab〕",
        ],
        ["a\tb\u202ef", labels + "a〔Tab〕b U+202E f"],
        ["a\tb \u202e f", labels + "a〔Tab〕b〔空格〕 U+202E 〔空格〕f"],
        ["b \u202ef", labels + "b〔空格〕 U+202E f"],
        ["b\u202e f", labels + "b U+202E 〔空格〕f"],
        ["b\u202ef", warning + " b U+202E f"],
        [
          "\u200b〔U+200B〕\t\u202e",
          warning + " 特殊字符 〔U+200B〕〔〔U+200B〕〔Tab〕 U+202E",
        ],
        [
          "特殊字符\u202e〔U+200B〕",
          warning + " 字面文本 特殊字符 U+202E 〔U+200B〕",
        ],
      ];
      const rows = cases.map(([value], index) => ({
        ...group,
        index,
        [field]: value,
      }));
      bridge((cmd) => {
        if (cmd === "open_log") return { ...doc, groups: rows.length };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return { total: rows.length, rows };
      });
      render(<App />);
      openFile();
      const buttons = await screen.findAllByRole("button", {
        name: /含方向控制符/,
      });
      expect(buttons).toHaveLength(cases.length);
      for (const [index, button] of buttons.entries()) {
        const label = cases[index][1];
        const special = cases[index][0].includes("\u200b");
        expect(button).toHaveAccessibleName(
          field === "logger"
            ? label +
                " 消息预览 " +
                group.message +
                " 1" +
                (special ? " Logger 预览含 1 个特殊字符" : "")
            : group.logger +
                " 消息预览 " +
                label +
                " 1" +
                (special ? " 消息预览含 1 个特殊字符" : ""),
        );
      }
    },
  );

  it("identifies the real special-character field when a literal badge crosses the row name boundary", async () => {
    const literal = "特殊字符 〔U+200B〕";
    const rows = [
      ["abc", "\u200b foo"],
      ["abc " + literal, "foo"],
      ["abc x", "\u200b foo"],
      ["abc", "x " + literal + " foo"],
      ["abc\u200b", "\u200b foo"],
      ["abc", "\u200b 特殊字符 \u2060 foo"],
      ["abc " + literal, "\u2060 foo"],
    ].map(([logger, message], index) => ({ ...group, logger, message, index }));
    bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    const buttons = await screen.findAllByRole("button", { name: /abc/ });
    const names = [
      "abc 消息预览 " + literal + " foo 1 消息预览含 1 个特殊字符",
      "abc " + literal + " 消息预览 foo 1",
      "abc x 消息预览 " + literal + " foo 1 消息预览含 1 个特殊字符",
      "abc 消息预览 x " + literal + " foo 1",
      "特殊字符 abc〔U+200B〕 消息预览 " +
        literal +
        " foo 1 Logger 预览含 1 个特殊字符，消息预览含 1 个特殊字符",
      "abc 消息预览 " +
        literal +
        " 特殊字符 〔U+2060〕 foo 1 消息预览含 2 个特殊字符",
      "abc " +
        literal +
        " 消息预览 特殊字符 〔U+2060〕 foo 1 消息预览含 1 个特殊字符",
    ];
    expect(buttons).toHaveLength(names.length);
    buttons.forEach((button, i) =>
      expect(button).toHaveAccessibleName(names[i]),
    );
  });

  it("separates pattern fields even when a logger imitates the message cue", async () => {
    // Each pair would flatten to the same name without the cue or its origin.
    const cases = [
      ["abc", "x foo", "abc 消息预览 x foo 1"],
      ["abc x", "foo", "abc x 消息预览 foo 1"],
      ["abc", "\tfoo", "abc 消息预览 空白标记 〔Tab〕foo 1"],
      ["abc 空白标记", "〔Tab〕foo", "abc 空白标记 消息预览 〔Tab〕foo 1"],
      ["abc", "\u202efoo", "abc 消息预览 消息含方向控制符 U+202E foo 1"],
      [
        "abc 消息含方向控制符",
        "U+202E foo",
        "abc 消息含方向控制符 消息预览 U+202E foo 1",
      ],
      ["abc x", "", "abc x 消息预览 （空消息） · 0 字节 1"],
      ["abc", "x （空消息） · 0 字节", "abc 消息预览 x （空消息） · 0 字节 1"],
      ["abc", "x 消息预览 foo", "abc 消息预览 x 消息预览 foo 1"],
      [
        "abc 消息预览 x",
        "foo",
        "abc 消息预览 x 消息预览 foo 1 Logger 预览含 1 处“消息预览”字样",
      ],
      [
        "abc\u200b",
        "消息预览 foo",
        "特殊字符 abc〔U+200B〕 消息预览 消息预览 foo 1 Logger 预览含 1 个特殊字符",
      ],
      [
        "abc\u200b 消息预览",
        "foo",
        "特殊字符 abc〔U+200B〕 消息预览 消息预览 foo 1 Logger 预览含 1 个特殊字符，Logger 预览含 1 处“消息预览”字样",
      ],
      [
        "abc 消息预览",
        "消息预览 消息预览 foo",
        "abc 消息预览 消息预览 消息预览 消息预览 foo 1 Logger 预览含 1 处“消息预览”字样",
      ],
      [
        "abc 消息预览 消息预览",
        "消息预览 foo",
        "abc 消息预览 消息预览 消息预览 消息预览 foo 1 Logger 预览含 2 处“消息预览”字样",
      ],
      [
        "abc\u200b消息预览消息预览",
        "\u2060foo",
        "特殊字符 abc〔U+200B〕消息预览消息预览 消息预览 特殊字符 〔U+2060〕foo 1 Logger 预览含 1 个特殊字符，消息预览含 1 个特殊字符，Logger 预览含 2 处“消息预览”字样",
      ],
    ];
    const rows = cases.map(([logger, message], index) => ({
      ...group,
      index,
      logger,
      message,
    }));
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    const list = await screen.findByLabelText("故障模式列表");
    const buttons = within(list).getAllByRole("button");
    expect(buttons).toHaveLength(cases.length);
    buttons.forEach((button, i) =>
      expect(button).toHaveAccessibleName(cases[i][2]),
    );
    expect(buttons[0].querySelector("strong")?.textContent).toBe("abc");
    expect(buttons[0].querySelector("small")?.textContent).toBe("x foo");
    expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
  });

  it("distinguishes equal message previews without labeling a literal ellipsis", async () => {
    // A four-byte scalar at byte 189 can push the cut back to 189.
    // Appending an ellipsis then looks exactly like a 192-byte message.
    const message = "x".repeat(189) + "…";
    const rows = [
      { start: "80", end: "274", truncated: true },
      { start: "9007199254740993", end: "9007199254741187", truncated: true },
      { start: "9007199254742000", end: "9007199254742192", truncated: false },
      null,
    ].map((messageRange, index) => ({
      ...group,
      index,
      message: messageRange ? message : "",
      messageRange,
      global: "1",
    }));
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return { ...doc, bytes: "9007199254743000", groups: 4 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: 4, rows };
    });
    render(<App />);
    openFile();
    const buttons = await screen.findAllByRole("button", {
      name: /orders.Service/,
    });
    expect(buttons).toHaveLength(4);
    for (const [i, button] of buttons.entries()) {
      expect(button.textContent).toContain(i === 3 ? "（空消息）" : message);
      if (i < 2) {
        const label =
          "首个样本消息预览已截断 · 起始字节 " + rows[i].messageRange!.start;
        expect(button).toHaveTextContent(label);
        expect(button).toHaveAccessibleName(new RegExp(label));
      } else expect(button).not.toHaveTextContent("已截断");
    }
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
    ).toHaveLength(1);
    expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
  });

  it.each(["logger", "message"] as const)(
    "distinguishes a literal replacement character from invalid preview bytes in the %s",
    async (field) => {
      const rows = [
        {
          ...group,
          [field]: "界�",
          [field + "Range"]: { start: "40", end: "46", truncated: false },
        },
        {
          ...group,
          index: 1,
          [field]: "界�",
          [field + "Range"]: {
            start: "9007199254740990",
            end: "9007199254740994",
            truncated: false,
          },
          [field + "InvalidByte"]: "9007199254740993",
        },
      ];
      const invoke = bridge((cmd) => {
        if (cmd === "open_log")
          return { ...doc, bytes: "9007199254743000", groups: 2 };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return { total: 2, rows };
      });
      render(<App />);
      openFile();
      const [literal, invalid] = await screen.findAllByRole("button", {
        name: field === "logger" ? /界�.*orderId=17/ : /orders.Service.*界�/,
      });
      expect(literal).not.toHaveTextContent("无效 UTF-8");
      const label =
        field === "logger"
          ? "首个样本 Logger 预览含无效 UTF-8 · 首个无效字节 9007199254740993"
          : "首个样本消息预览含无效 UTF-8 · 首个无效字节 9007199254740993";
      expect(invalid).toHaveTextContent(label);
      expect(invalid).toHaveAccessibleName(new RegExp(label));
      expect(invalid).not.toHaveTextContent(
        field === "logger" ? "消息预览含无效" : "Logger 预览含无效",
      );
      expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
    },
  );

  it.each([
    ["message", "首个样本消息预览", "43"],
    ["logger", "首个样本 Logger 预览", "9007199254740993"],
  ] as const)(
    "separates a real %s byte warning from a literal message in both scopes",
    async (field, label, offset) => {
      const warning = label + "含无效 UTF-8 · 首个无效字节 " + offset;
      const row = { ...group, firstMinute: 60, global: "1", [field]: "�" };
      const rows = [
        {
          ...row,
          [field + "Range"]: {
            start: offset,
            end: String(BigInt(offset) + 1n),
            truncated: false,
          },
          [field + "InvalidByte"]: offset,
        },
        { ...row, index: 1, message: row.message + " " + warning },
      ];
      const invoke = bridge((cmd) => {
        if (cmd === "open_log")
          return { ...doc, bytes: "9007199254743000", groups: 2 };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return { total: 2, rows };
      });
      render(<App />);
      openFile();
      function checkNames(counts: string) {
        const [real, literal] = resultRows("故障模式列表");
        const name = `${row.logger} 消息预览 ${row.message} ${warning} ${counts}`;
        expect(real).toHaveAccessibleName(name);
        expect(literal).toHaveAccessibleName(
          `${name} 消息预览含 1 处“首个无效字节”字样`,
        );
        expect(within(literal).getByText(rows[1].message)).toBeVisible();
      }
      expect(await screen.findByText(warning)).toBeVisible();
      checkNames("1");
      fireEvent.click(resultRows("时间线分钟")[0]);
      await screen.findAllByRole("button", { name: /首个无效字节 .* 1 \/ 1/ });
      checkNames("1 / 1");
      expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
    },
  );

  it("distinguishes mixed direction labels from adjacent controls in both scopes", async () => {
    const first = { codePoint: 0x202e, offset: "123" };
    const large = "18446744073709551601";
    const rows = [
      {
        message: "\u202eU+202E",
        messageRange: { start: "123", end: "132", truncated: false },
        messageDirection: first,
      },
      {
        message: "U+202E\u202e",
        messageRange: { start: "450", end: "459", truncated: false },
        messageDirection: { ...first, offset: "456" },
      },
      {
        message: "\u202e\u202e",
        messageRange: { start: "789", end: "795", truncated: false },
        messageDirection: { ...first, offset: "789" },
      },
      {
        logger: "\u200b预览无有效时间\u202eU+200F",
        loggerRange: { start: "800", end: "833", truncated: false },
        loggerDirection: { ...first, offset: "824" },
        message: "首个无效字节U+2069U+2069\u061c",
        messageRange: {
          start: "18446744073709551571",
          end: "18446744073709551603",
          truncated: false,
        },
        messageDirection: { codePoint: 0x061c, offset: large },
      },
    ].map((fields, index) => ({
      ...group,
      firstMinute: 60,
      global: "1",
      index,
      ...fields,
    }));
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return { ...doc, groups: rows.length, bytes: "18446744073709551615" };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    function checkNames(counts: string) {
      const [before, after, adjacent, both] = resultRows("故障模式列表");
      const name = `orders.Service 消息预览 消息含方向控制符 U+202E U+202E ${counts}`;
      const mixed =
        name + " 消息预览含方向控制符的字面写法，首个方向控制符 U+202E 在字节 ";
      expect(before).toHaveAccessibleName(mixed + "123");
      expect(after).toHaveAccessibleName(mixed + "456");
      expect(adjacent).toHaveAccessibleName(name);
      expect(both).toHaveAccessibleName(
        "Logger 含方向控制符 特殊字符 〔U+200B〕预览无有效时间 U+202E U+200F 消息预览 消息含方向控制符 首个无效字节U+2069U+2069 U+061C " +
          counts +
          " Logger 预览含 1 个特殊字符，Logger 预览含 1 处“预览无有效时间”字样，消息预览含 1 处“首个无效字节”字样，" +
          "Logger 预览含方向控制符的字面写法，首个方向控制符 U+202E 在字节 824，" +
          "消息预览含方向控制符的字面写法，首个方向控制符 U+061C 在字节 " +
          large,
      );
    }
    await screen.findByRole("toolbar", { name: "故障模式列表" });
    checkNames("1");
    fireEvent.click(resultRows("时间线分钟")[0]);
    await screen.findAllByRole("button", { name: /U\+202E 1 \/ 1/ });
    checkNames("1 / 1");
    expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
  });

  it("ignores unrelated, partial and other-field direction labels", async () => {
    const padding = "x".repeat(155);
    const row = {
      ...group,
      logger: "U+202E",
      message: "\u202e" + padding + "U+200BU+202eU+202E0U+20660U+202…",
      messageDirection: { codePoint: 0x202e, offset: "80" },
      messageRange: { start: "80", end: "300", truncated: true },
    };
    bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { ...patterns, rows: [row] };
    });
    render(<App />);
    openFile();
    expect(
      await screen.findByRole("button", { name: /消息含方向控制符/ }),
    ).toHaveAccessibleName(
      "U+202E 消息预览 消息含方向控制符 U+202E " +
        padding +
        "U+200BU+202eU+202E0U+20660U+202… 首个样本消息预览已截断 · 起始字节 80 1",
    );
  });

  it("counts only literal byte cues by field alongside control, boundary and time cues", async () => {
    const row = {
      ...group,
      logger: "abc\u200b消息预览预览无有效时间首个无效字节",
      message: "�预览来自其他分钟首个无效字节首个无效字节",
      messageRange: { start: "123", end: "184", truncated: false },
      messageInvalidByte: "123",
    };
    bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { ...patterns, rows: [row] };
    });
    render(<App />);
    openFile();
    expect(
      await screen.findByRole("button", { name: /abc/ }),
    ).toHaveAccessibleName(
      "特殊字符 abc〔U+200B〕消息预览预览无有效时间首个无效字节 消息预览 �预览来自其他分钟首个无效字节首个无效字节 首个样本消息预览含无效 UTF-8 · 首个无效字节 123 1 " +
        "Logger 预览含 1 个特殊字符，Logger 预览含 1 处“消息预览”字样，Logger 预览含 1 处“预览无有效时间”字样，Logger 预览含 1 处“首个无效字节”字样，消息预览含 1 处“预览来自其他分钟”字样，消息预览含 2 处“首个无效字节”字样",
    );
  });

  it("keeps the invalid preview byte separate from the current sample and page", async () => {
    const prefix = "\u202e�\t " + "x".repeat(180) + "\u200b";
    const bytes = [...new TextEncoder().encode("L " + prefix), 0xff, 65];
    const invoke = await openScopedSample(
      ({ sample }) => {
        const start = sample === "last" ? 10000 : 100;
        return {
          ...evidence,
          bytes,
          start: String(start),
          previous: true,
          sampleStart: String(start),
          sampleEnd: String(start + bytes.length),
          selectedEnd: bytes.length,
          sampleMinute: minute(sample === "last" ? 60 : -60),
          sampleMinuteCount: "1",
          sampleTime:
            sample === "last"
              ? "1970-01-01 00:01:00.000"
              : "1969-12-31 23:59:00.000",
          invalidUtf8: 193,
          directionControl: { index: 2, codePoint: 0x202e },
        };
      },
      undefined,
      {
        ...group,
        message: prefix + "�…",
        messageRange: { start: "102", end: "295", truncated: true },
        messageInvalidByte: "293",
      },
    );
    const [row] = resultRows("故障模式列表");
    expect(row).toHaveAccessibleName(/消息含方向控制符 特殊字符 U\+202E/);
    expect(row).toHaveAccessibleName(/〔Tab〕〔空格〕x/);
    expect(row).toHaveAccessibleName(/x〔U\+200B〕�…/);
    expect(row.querySelectorAll(".space-flag")).toHaveLength(1);
    expect(row).toHaveTextContent("首个样本消息预览已截断 · 起始字节 102");
    const label = "首个样本消息预览含无效 UTF-8 · 首个无效字节 293";
    const detail = () => screen.getByRole("group", { name: "首个样本消息" });
    expect(detail()).toHaveTextContent(label);
    expect(detail()).toHaveTextContent("特殊字符 U+202E");
    expect(screen.getByLabelText("日志原文").textContent).toBe(
      "L " + prefix + "�A",
    );
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    await screen.findByText(/本段首处无效 UTF-8 · 字节 10193/);
    expect(detail()).toHaveTextContent(label);
    expect(detail()).toHaveTextContent("〔Tab〕〔空格〕x");
    expect(detail()).toHaveTextContent("x〔U+200B〕�…");
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(2);
  });

  it("keeps both field origins and the first sample message in a different minute", async () => {
    const logger = group.logger + "  L\u007f" + "L".repeat(81);
    const prefix = "\u202e" + "x".repeat(185) + " ";
    // A control beyond the preview must not trigger a special-character badge.
    const message = prefix + "😀\u007f";
    const header = logger + " - ";
    const bytes = [...new TextEncoder().encode(header + message)];
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes,
        selectedEnd: bytes.length,
        sampleEnd: String(bytes.length),
        sampleMinute: minute(-60),
        sampleMinuteCount: "1",
        sampleTime: "1969-12-31 23:59:00.000",
        loggerSpan: { start: 0, end: logger.length },
        messageSpan: { start: header.length, end: bytes.length },
        directionControl: { index: header.length, codePoint: 0x202e },
      }),
      undefined,
      {
        ...group,
        index: 19,
        count: "9007199254740993",
        global: "18446744073709551615",
        logger: logger.slice(0, 96) + "…",
        loggerRange: {
          start: "0",
          end: String(logger.length),
          truncated: true,
        },
        message: prefix + "…",
        messageRange: {
          start: String(header.length),
          end: String(bytes.length),
          truncated: true,
        },
      },
    );
    const [row] = resultRows("故障模式列表");
    expect(screen.queryByRole("button", { name: /定位无效字节/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /定位特殊字符/ })).toBeNull();
    expect(row).toHaveAccessibleName(/消息含方向控制符 空白标记 U\+202E/);
    expect(row).toHaveTextContent("Logger 已截断 · 起始字节 0");
    expect(row).toHaveAccessibleName(
      /特殊字符 orders\.Service〔空格×2〕L〔U\+007F〕/,
    );
    expect(row).toHaveAccessibleName(/x〔空格〕…/);
    expect(row.querySelectorAll(".space-flag")).toHaveLength(2);
    expect(screen.getByText(/· 全文件样本$/)).toHaveTextContent(
      "特殊字符 orders.Service〔空格×2〕L〔U+007F〕",
    );
    const detail = screen.getByRole("group", { name: "首个样本消息" });
    expect(detail).toHaveTextContent("x〔空格〕…");
    expect(row).toHaveTextContent("首个样本消息预览已截断 · 起始字节 102");
    expect(row).toHaveTextContent(
      "9,007,199,254,740,993 / 18,446,744,073,709,551,615",
    );
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(detail).toHaveTextContent("字节 [102, 296)");
    const source = screen.getByLabelText("日志原文");
    expect(source.querySelector("[data-logger]")?.textContent).toBe(logger);
    expect(source.querySelector("[data-message]")?.textContent).toBe(message);
    expect(invoke.mock.calls.filter(([cmd]) => cmd === "source_page")).toEqual([
      ["source_page", { id: doc.id, index: 19, sample: "first", page: 0 }],
    ]);
  });

  it("separates a real Logger truncation notice from a quoted one in both scopes", async () => {
    // A four-byte scalar after 93 ASCII bytes leaves the same preview as a literal ellipsis.
    const logger = "A".repeat(93) + "…";
    const notice = "Logger 已截断 · 起始字节 37";
    const rows = [
      {
        logger,
        loggerRange: { start: "37", end: "134", truncated: true },
        message: "dispatch",
      },
      {
        logger,
        loggerRange: { start: "183", end: "279", truncated: false },
        message: `dispatch ${notice}`,
      },
      { message: "已截断" },
    ].map((fields, index) => ({
      ...group,
      index,
      firstMinute: 60,
      global: "1",
      ...fields,
    }));
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: rows.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: rows.length, rows };
    });
    render(<App />);
    openFile();
    function checkNames(counts: string) {
      const [real, quoted, plain] = resultRows("故障模式列表");
      const name = `${logger} 消息预览 dispatch ${notice} ${counts}`;
      expect(real).toHaveAccessibleName(name);
      expect(quoted).toHaveAccessibleName(
        `${name} 消息预览含 1 处“Logger 已截断”字样`,
      );
      expect(plain).toHaveAccessibleName(
        `orders.Service 消息预览 已截断 ${counts}`,
      );
      expect(within(real).getByText(notice)).toBeVisible();
      expect(within(quoted).getByText(rows[1].message)).toBeVisible();
    }
    await screen.findByLabelText("故障模式列表");
    checkNames("1");
    fireEvent.click(resultRows("时间线分钟")[0]);
    await screen.findAllByRole("button", { name: /dispatch .* 1 \/ 1/ });
    checkNames("1 / 1");
    expect(invoke).not.toHaveBeenCalledWith("source_page", expect.anything());
  });

  it.each([
    ["Logger 已截断", ""],
    ["首个样本消息预览已截断", "Logger 预览含 2 处“消息预览”字样，"],
    ["首个样本类名预览已截断", ""],
  ])(
    "counts literal truncation notices by field including repeated %s",
    async (cue, boundary) => {
      const logger = cue.repeat(2);
      const message =
        "异常预览首个样本类名预览已截断Logger 已截断首个样本消息预览已截断Logger 已截断…";
      const row = {
        ...group,
        logger,
        message,
        messageRange: { start: "120", end: "330", truncated: true },
      };
      bridge((cmd) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return { ...patterns, rows: [row] };
      });
      render(<App />);
      openFile();
      expect(
        await screen.findByRole("button", { name: /异常预览/ }),
      ).toHaveAccessibleName(
        `${logger} 消息预览 ${message} 首个样本消息预览已截断 · 起始字节 120 1 ` +
          `${boundary}Logger 预览含 2 处“${cue}”字样，消息预览含 1 处“异常预览”字样，` +
          "消息预览含 2 处“Logger 已截断”字样，消息预览含 1 处“首个样本消息预览已截断”字样，消息预览含 1 处“首个样本类名预览已截断”字样",
      );
    },
  );

  it("distinguishes matching logger previews by original byte and preserves direction warnings", async () => {
    const logger = "orders.\u202e\t" + "x".repeat(85) + "…";
    const rows = [31, 431].map((start, index) => ({
      ...group,
      index,
      logger,
      loggerRange: {
        start: String(start),
        end: String(start + 100),
        truncated: true,
      },
    }));
    bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: 2 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { total: 2, rows };
    });
    render(<App />);
    openFile();
    const buttons = await screen.findAllByRole("button", {
      name: /Logger 含方向控制符.*orders\..*U\+202E/,
    });
    expect(buttons).toHaveLength(2);
    for (const [index, button] of buttons.entries()) {
      const label = "Logger 已截断 · 起始字节 " + rows[index].loggerRange.start;
      expect(button).toHaveAccessibleName(/〔Tab〕x/);
      expect(button.querySelector("small")?.textContent).toBe(group.message);
      expect(button).toHaveTextContent(label);
      expect(button).toHaveAccessibleName(new RegExp(label));
      expect(button.textContent).not.toContain("\u202e");
    }
  });

  it("keeps invalid logger and message bytes in their own first-sample details", async () => {
    const bytes = [
      ...new TextEncoder().encode(group.logger),
      255,
      32,
      45,
      32,
      254,
    ];
    await openScopedSample(
      ({ sample }) => {
        const start = sample === "last" ? 10000 : 100;
        return {
          ...evidence,
          start: String(start),
          previous: true,
          sampleStart: String(start),
          sampleEnd: String(start + bytes.length),
          bytes,
          selectedEnd: bytes.length,
          invalidUtf8: 14,
          invalidUtf8Starts: [(1 << 14) | (1 << 18)],
        };
      },
      undefined,
      {
        ...group,
        logger: group.logger + "�",
        loggerRange: { start: "100", end: "115", truncated: false },
        loggerInvalidByte: "114",
        message: "�",
        messageRange: { start: "118", end: "119", truncated: false },
        messageInvalidByte: "118",
      },
    );
    const [row] = resultRows("故障模式列表");
    const logger = "首个样本 Logger 预览含无效 UTF-8 · 首个无效字节 114";
    const message = "首个样本消息预览含无效 UTF-8 · 首个无效字节 118";
    expect(row).toHaveAccessibleName(new RegExp(logger));
    expect(row).toHaveAccessibleName(new RegExp(message));
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    await screen.findByText(/本段首处无效 UTF-8 · 字节 10014/);
    const name = screen.getByRole("group", { name: "首个样本 Logger" });
    const detail = screen.getByRole("group", { name: "首个样本消息" });
    expect(name).toHaveTextContent(logger);
    expect(name).not.toHaveTextContent(message);
    expect(detail).toHaveTextContent(message);
    expect(detail).not.toHaveTextContent(logger);
  });

  it("inspects invalid preview bytes on the loaded page without confusing the two fields", async () => {
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes: [
          ...new TextEncoder().encode(group.logger + "�"),
          255,
          32,
          45,
          32,
          254,
        ],
        selectedEnd: 22,
        sampleEnd: "22",
        invalidUtf8: 17,
        invalidUtf8Starts: [(1 << 17) | (1 << 21)],
        loggerSpan: { start: 0, end: 18 },
        messageSpan: { start: 21, end: 22 },
      }),
      undefined,
      {
        ...group,
        logger: group.logger + "��",
        loggerRange: { start: "0", end: "18", truncated: false },
        loggerInvalidByte: "17",
        message: "�",
        messageRange: { start: "21", end: "22", truncated: false },
        messageInvalidByte: "21",
      },
    );
    const calls = invoke.mock.calls.length;
    const source = screen.getByLabelText("日志原文");
    const message = inspectPreview("message");
    expectFreshEnter(message);
    for (let i = 0; i < 2; i++) {
      if (i) {
        locateByte("00");
        expect(screen.getByRole("alert")).toBeVisible();
      }
      message.focus();
      fireEvent.click(message);
      expect(source).toHaveFocus();
      expect(byteField()).toHaveValue("21");
      expect(byteField()).toHaveAttribute("aria-invalid", "false");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(
        source.querySelector("[data-message] [data-byte-target]"),
      ).toHaveTextContent("fe");
      expect(
        source.querySelector("[data-logger] [data-invalid-byte]"),
      ).toHaveTextContent("ff");
    }
    fireEvent.click(inspectPreview("logger"));
    expect(byteField()).toHaveValue("17");
    expect(
      source.querySelector(
        "[data-logger] [data-invalid-byte][data-byte-target]",
      ),
    ).toHaveTextContent("ff");
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(byteField()).toHaveValue("18");
    jumpMessage("开头");
    expect(source.querySelector("[data-byte-target]")).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it("locates the control in each preview independently of page and encoding notices", async () => {
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes: [
          ...new TextEncoder().encode(group.logger),
          255,
          0xe2,
          0x80,
          0xae,
          32,
          45,
          32,
          254,
          0xd8,
          0x9c,
          0xe2,
          0x81,
          0xa9,
        ],
        selectedEnd: 27,
        sampleEnd: "27",
        invalidUtf8: 14,
        invalidUtf8Starts: [(1 << 14) | (1 << 21)],
        directionControl: {
          index: 15,
          codePoint: 0x202e,
          starts: [(1 << 15) | (1 << 22) | (1 << 24)],
        },
        loggerSpan: { start: 0, end: 18 },
        messageSpan: { start: 21, end: 27 },
      }),
      undefined,
      {
        ...group,
        logger: group.logger + "�\u202e",
        loggerRange: { start: "0", end: "18", truncated: false },
        loggerInvalidByte: "14",
        loggerDirection: { offset: "15", codePoint: 0x202e },
        message: "�\u061c\u2069",
        messageRange: { start: "21", end: "27", truncated: false },
        messageInvalidByte: "21",
        messageDirection: { offset: "22", codePoint: 0x061c },
      },
    );
    const calls = invoke.mock.calls.length;
    const [row] = resultRows("故障模式列表");
    expect(row.querySelector("button")).toBeNull();
    const message = within(screen.getByLabelText("首个样本消息")).getByRole(
      "button",
      {
        name: "定位方向控制符 · 首个样本消息预览 · U+061C",
      },
    );
    expectFreshEnter(message);
    expect(message).toHaveAttribute("title", "在十六进制中查看字节 22");
    const source = screen.getByLabelText("日志原文");
    for (let i = 0; i < 2; i++) {
      if (i) fireEvent.change(byteField(), { target: { value: "15" } });
      message.focus();
      fireEvent.click(message);
      expect(source).toHaveFocus();
      expect(byteField()).toHaveValue("22");
      expect(
        source.querySelector("[data-message] [data-byte-target]"),
      ).toHaveTextContent("d8");
      expect(screen.getByLabelText("本段方向控制符")).toHaveTextContent(
        "已定位第 2 处 · U+061C",
      );
    }
    fireEvent.click(inspectPreview("message"));
    expect(byteField()).toHaveValue("21");
    fireEvent.click(
      within(screen.getByLabelText("首个样本 Logger")).getByRole("button", {
        name: "定位方向控制符 · 首个样本 Logger 预览 · U+202E",
      }),
    );
    expect(byteField()).toHaveValue("15");
    expect(
      source.querySelector("[data-logger] [data-byte-target]"),
    ).toHaveTextContent("e2");
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(byteField()).toHaveValue("16");
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it("reveals Unicode separators in both scopes and jumps to their original leading bytes", async () => {
    const logger = "L\u00a0\u00a0x";
    const message =
      "\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a" +
      "\u2028\u2029\u202f\u205f\u3000\u200b\tword space 〔U+1680〕";
    const bytes = [
      ...new TextEncoder().encode(
        "1970-01-01 00:01:00,000 [main] WARN  " + logger + " - " + message,
      ),
    ];
    const at = (index: number) => String(9007199254740993n + BigInt(index));
    const end = at(bytes.length);
    const row: Group = {
      ...group,
      global: "1",
      firstMinute: 60,
      logger,
      loggerRange: { start: at(37), end: at(43), truncated: false },
      loggerSpecial: { offset: at(38), codePoint: 0x00a0 },
      message,
      messageRange: { start: at(46), end, truncated: false },
      messageSpecial: { offset: at(46), codePoint: 0x1680 },
    };
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return {
          ...doc,
          profile: "logback",
          bytes: end,
          grouping: { ...zeroGrouping, eligible: "1", noFailureEvidence: "40" },
        };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return { ...patterns, rows: [row], mostFrequent: null };
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "source_page")
        return {
          ...evidence,
          start: at(0),
          sampleStart: at(0),
          sampleEnd: end,
          sampleMinute: minute(60),
          sampleMinuteCount: "1",
          sampleTime: "1970-01-01 00:01:00.000",
          firstLine: "41",
          lastLine: "41",
          bytes,
          selectedEnd: bytes.length,
          loggerSpan: { start: 37, end: 43 },
          messageSpan: { start: 46, end: bytes.length },
          previous: true,
          next: false,
          continuesNextLine: false,
        };
    });
    render(<App />);
    openFile();
    const preview =
      "特殊字符 L〔U+00A0〕〔U+00A0〕x 消息预览 特殊字符 " +
      "〔U+1680〕〔U+2000〕〔U+2001〕〔U+2002〕〔U+2003〕〔U+2004〕〔U+2005〕" +
      "〔U+2006〕〔U+2007〕〔U+2008〕〔U+2009〕〔U+200A〕〔U+2028〕〔U+2029〕" +
      "〔U+202F〕〔U+205F〕〔U+3000〕〔U+200B〕〔Tab〕word space 〔〔U+1680〕";
    const counts = "Logger 预览含 2 个特殊字符，消息预览含 18 个特殊字符";
    expect(
      await screen.findByRole("button", { name: /word space/ }),
    ).toHaveAccessibleName(preview + " 1 " + counts);
    fireEvent.click(resultRows("时间线分钟")[0]);
    const scoped = await screen.findByRole("button", {
      name: /word space.*1 \/ 1/,
    });
    expect(scoped).toHaveAccessibleName(preview + " 1 / 1 " + counts);
    fireEvent.click(scoped);
    const source = await screen.findByLabelText("日志原文");
    expect(source.textContent).toContain(message);
    const before = invoke.mock.calls.length;
    for (const [name, offset, byte] of [
      ["首个样本 Logger 预览 · U+00A0", at(38), "c2"],
      ["首个样本消息预览 · U+1680", at(46), "e1"],
    ]) {
      fireEvent.click(
        screen.getByRole("button", { name: "定位特殊字符 · " + name }),
      );
      expect(byteField()).toHaveValue(offset);
      expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
        byte,
      );
    }
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("distinguishes invisible operators from literal labels and locates both fields after decoding", async () => {
    const logger = "orders.Service\u2061\u2062";
    const tail = "\u2063\u2064〔U+2063〕";
    const bytes = [
      ...new TextEncoder().encode(logger + " "),
      0xff,
      ...new TextEncoder().encode(tail),
    ];
    const end = String(bytes.length);
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes,
        sampleEnd: end,
        selectedEnd: bytes.length,
        invalidUtf8: 21,
        loggerSpan: { start: 0, end: 20 },
        messageSpan: { start: 21, end: bytes.length },
      }),
      undefined,
      {
        ...group,
        firstMinute: 60,
        logger,
        loggerRange: { start: "0", end: "20", truncated: false },
        loggerSpecial: { offset: "14", codePoint: 0x2061 },
        message: "�" + tail,
        messageRange: { start: "21", end, truncated: false },
        messageInvalidByte: "21",
        messageSpecial: { offset: "22", codePoint: 0x2063 },
      },
    );
    const row = resultRows("故障模式列表")[0];
    expect(row.querySelector("strong")).toHaveTextContent(
      "特殊字符 orders.Service〔U+2061〕〔U+2062〕",
    );
    expect(row).toHaveAccessibleName(
      /特殊字符 �〔U\+2063〕〔U\+2064〕〔〔U\+2063〕.*Logger 预览含 2 个特殊字符，消息预览含 2 个特殊字符/,
    );
    const source = screen.getByLabelText("日志原文");
    expect(source.textContent).toBe(logger + " �" + tail);
    invoke.mockClear();
    for (const [name, offset] of [
      ["首个样本 Logger 预览 · U+2061", "14"],
      ["首个样本消息预览 · U+2063", "22"],
    ]) {
      fireEvent.click(
        screen.getByRole("button", { name: "定位特殊字符 · " + name }),
      );
      expect(byteField()).toHaveValue(offset);
      expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
        "e2",
      );
      expect(source).toHaveFocus();
    }
    expect(invoke).not.toHaveBeenCalled();
  });

  it("inspects the first special byte in each global preview alongside direction and encoding actions", async () => {
    const row: Group = {
      ...group,
      logger: "L\0",
      loggerRange: { start: "0", end: "2", truncated: false },
      loggerSpecial: { offset: "1", codePoint: 0 },
      message: "�\u202e\u200b\u2060",
      messageRange: { start: "3", end: "13", truncated: false },
      messageInvalidByte: "3",
      messageDirection: { offset: "4", codePoint: 0x202e },
      messageSpecial: { offset: "7", codePoint: 0x200b },
    };
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { ...patterns, rows: [row] };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page")
        return {
          ...evidence,
          bytes: [
            76,
            0,
            32,
            255,
            ...new TextEncoder().encode(row.message.slice(1)),
          ],
          sampleEnd: "13",
          selectedEnd: 13,
          invalidUtf8: 3,
          directionControl: { index: 4, codePoint: 0x202e },
          loggerSpan: { start: 0, end: 2 },
          messageSpan: { start: 3, end: 13 },
        };
    });
    render(<App />);
    openFile();
    const pattern = await screen.findByRole("button", { name: /〔U\+0000〕/ });
    expect(pattern.querySelector("button")).toBeNull();
    fireEvent.click(pattern);
    const source = await screen.findByLabelText("日志原文");
    const before = invoke.mock.calls.length;
    expect(
      screen.getAllByRole("button", { name: /定位特殊字符/ }),
    ).toHaveLength(2);
    for (const [field, label, code, offset, byte] of [
      ["logger", "首个样本 Logger", "U+0000", "1", "00"],
      ["message", "首个样本消息", "U+200B", "7", "e2"],
    ]) {
      const preview = label + (field === "logger" ? " 预览" : "预览");
      const button = within(screen.getByLabelText(label)).getByRole("button", {
        name: "定位特殊字符 · " + preview + " · " + code,
      });
      expectFreshEnter(button);
      expect(button).toHaveTextContent("定位特殊字符 " + code);
      expect(button).toHaveAttribute("title", "在十六进制中查看字节 " + offset);
      for (let i = 0; i < 2; i++) {
        button.focus();
        fireEvent.click(button);
        expect(source).toHaveFocus();
        expect(byteField()).toHaveValue(offset);
        expect(
          source.querySelector("[data-" + field + "] [data-byte-target]"),
        ).toHaveTextContent(byte);
      }
    }
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(byteField()).toHaveValue("8");
    fireEvent.click(
      screen.getByRole("button", { name: /^定位方向控制符 · 首个样本消息/ }),
    );
    expect(byteField()).toHaveValue("4");
    fireEvent.click(inspectPreview("message"));
    expect(byteField()).toHaveValue("3");
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("keeps a selection and its draft on re-entry but resets the draft on a repeated logger jump", async () => {
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        sampleEnd: "17",
        selectedEnd: 17,
        bytes: [...new TextEncoder().encode("\u202e" + group.logger)],
        loggerSpan: { start: 0, end: 17 },
        directionControl: { index: 0, codePoint: 0x202e },
      }),
      undefined,
      {
        ...group,
        logger: "\u202e" + group.logger,
        loggerRange: { start: "0", end: "17", truncated: false },
        loggerDirection: { offset: "0", codePoint: 0x202e },
      },
    );
    const before = invoke.mock.calls.length;
    const source = screen.getByLabelText("日志原文");
    source.focus();
    window.getSelection()!.selectAllChildren(source);
    fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
    const range = "原文选区 [0, 17) · 17 字节";
    expect(screen.getByText(range)).toBeVisible();
    const status = within(byteField().closest("form")!).getByRole("status");
    const jump = screen.getByRole("button", {
      name: "定位方向控制符 · 首个样本 Logger 预览 · U+202E",
    });
    for (const draft of ["2", "00"]) {
      if (draft === "00") locateByte(draft);
      else fireEvent.change(byteField(), { target: { value: draft } });
      fireEvent.click(screen.getByRole("button", { name: "跳到标记" }));
      expect(byteField()).toHaveValue(draft);
      expect(byteField()).toHaveAttribute(
        "aria-invalid",
        String(draft === "00"),
      );
      jump.focus();
      fireEvent.click(jump);
      expect(source).toHaveFocus();
      expect(byteField()).toHaveValue("0");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(status).toContainElement(screen.getByText(range));
      expect(screen.getByText(range)).toBeVisible();
      expect(
        source.querySelector("[data-logger] [data-byte-target]"),
      ).toHaveTextContent("e2");
    }
    fireEvent.click(screen.getByRole("button", { name: "选区末字节" }));
    expect(byteField()).toHaveValue("16");
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it.each(["invalid", "direction", "special"])(
    "retries a %s preview byte on First and ignores a superseded lookup",
    async (kind) => {
      const offset = "9007199254740993";
      const invalid = kind === "invalid";
      const direction = kind === "direction";
      const message = direction ? "\u202e" : "\u200b";
      const bytes = invalid
        ? [65, 255]
        : [65, ...new TextEncoder().encode(message)];
      const first = {
        ...evidence,
        start: "9007199254740992",
        previous: true,
        sampleStart: "9007199254740992",
        sampleEnd: invalid ? "9007199254740994" : "9007199254740996",
        selectedEnd: bytes.length,
        bytes,
        invalidUtf8: invalid ? 1 : null,
        directionControl: direction ? { index: 1, codePoint: 0x202e } : null,
        messageSpan: { start: 1, end: bytes.length },
      };
      const later = {
        ...first,
        start: "9007199254750992",
        sampleStart: "9007199254750992",
        sampleEnd: invalid ? "9007199254750994" : "9007199254750996",
        messageSpan: null,
      };
      const retry = deferred<unknown>();
      const retired = deferred<unknown>();
      let attempts = 0;
      const invoke = await openScopedSample(
        ({ sample }) => (sample === "first" ? first : later),
        () => {
          if (++attempts === 1) throw temporary;
          return attempts === 2 ? retry.promise : retired.promise;
        },
        {
          ...group,
          message: invalid ? "�" : message,
          messageRange: {
            start: offset,
            end: first.sampleEnd,
            truncated: false,
          },
          ...(invalid
            ? { messageInvalidByte: offset }
            : direction
              ? { messageDirection: { offset, codePoint: 0x202e } }
              : { messageSpecial: { offset, codePoint: 0x200b } }),
        },
      );
      const last = screen.getByRole("button", { name: "末个样本" });
      fireEvent.click(last);
      await screen.findByLabelText("日志原文");
      const button = invalid
        ? inspectPreview("message")
        : screen.getByRole("button", {
            name: direction
              ? "定位方向控制符 · 首个样本消息预览 · U+202E"
              : "定位特殊字符 · 首个样本消息预览 · U+200B",
          });
      const expected = [
        "source_at_byte",
        { id: doc.id, index: group.index, sample: "first", offset },
      ];
      const calls = invoke.mock.calls.length;
      button.focus();
      const selection = window.getSelection()!;
      selection.selectAllChildren(screen.getByLabelText("日志原文"));
      const clear = vi.spyOn(selection, "removeAllRanges");
      try {
        fireEvent.click(button);
        expect(clear).toHaveBeenCalledOnce();
      } finally {
        clear.mockRestore();
      }
      const again = await screen.findByRole("button", { name: "重试读取原文" });
      expect(again).toHaveFocus();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      fireEvent.click(again);
      last.focus();
      await act(async () => retry.resolve({ page: 0, evidence: first }));
      const source = await screen.findByLabelText("日志原文");
      expect(last).toHaveFocus();
      expect(last).toHaveAttribute("aria-pressed", "false");
      expect(byteField()).toHaveValue(offset);
      expect(
        source.querySelector("[data-message] [data-byte-target]"),
      ).toHaveTextContent(invalid ? "ff" : "e2");
      expect(invoke.mock.calls.slice(calls)).toEqual([expected, expected]);
      fireEvent.click(last);
      await screen.findByLabelText("日志原文");
      const before = invoke.mock.calls.length;
      fireEvent.click(button);
      expect(invoke.mock.calls.slice(before)).toEqual([expected]);
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      fireEvent.click(last);
      const restored = await screen.findByLabelText("日志原文");
      await act(async () => retired.resolve({ page: 0, evidence: first }));
      expect(last).toHaveAttribute("aria-pressed", "true");
      expect(restored).toBe(screen.getByLabelText("日志原文"));
      expect(restored.querySelector("[data-byte-target]")).toBeNull();
      expect(resultRows("故障模式列表")[0]).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    },
  );

  it("coalesces pending invalid preview jumps and retires changed evidence", async () => {
    const read = deferred<void>();
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes: Array(8192).fill(65),
        selectedEnd: 8192,
        sampleEnd: "8220",
        sampleEndPage: 1,
      }),
      async () => {
        await read.promise;
        throw changed;
      },
      {
        ...group,
        logger: group.logger + "�",
        loggerRange: { start: "8192", end: "8207", truncated: false },
        loggerInvalidByte: "8206",
      },
    );
    const before = invoke.mock.calls.length;
    const button = inspectPreview("logger");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(invoke.mock.calls.slice(before)).toEqual([
      [
        "source_at_byte",
        { id: doc.id, index: group.index, sample: "first", offset: "8206" },
      ],
    ]);
    await act(async () => read.resolve());
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "无法继续使用当前日志" }),
      ).toHaveFocus(),
    );
    expect(button).not.toBeInTheDocument();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
  });

  it("keeps a literal logger ellipsis, malformed bytes, selection and adjacent fields exact", async () => {
    const logger = [
      ...new TextEncoder().encode(group.logger),
      0xe2,
      0x82,
      0xe2,
      0x80,
      0xa6,
    ];
    const bytes = [58, ...logger, 32, 45, 32, 77, 13, 10, 69, 10, 90];
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes,
        selectedEnd: 28,
        sampleEnd: "28",
        invalidUtf8: 15,
        loggerSpan: { start: 1, end: 20 },
        messageSpan: { start: 23, end: 24 },
        classSpans: [{ kind: "primary", start: 26, end: 27 }],
      }),
      undefined,
      {
        ...group,
        logger: group.logger + "�…",
        loggerRange: { start: "1", end: "20", truncated: false },
        loggerInvalidByte: "15",
        message: "M",
        messageRange: { start: "23", end: "24", truncated: false },
      },
    );
    const before = invoke.mock.calls.length;
    const preview = screen.getByRole("group", { name: "首个样本 Logger" });
    expect(preview).toHaveTextContent("字节 [1, 20)");
    expect(preview).toHaveTextContent(
      "Logger 预览含无效 UTF-8 · 首个无效字节 15",
    );
    expect(screen.queryByText(/已截断/)).toBeNull();
    const source = screen.getByLabelText("日志原文");
    jumpLogger("开头");
    expect(source).toHaveFocus();
    expect(source.textContent).toBe(":orders.Service�… - M\r\nE\nZ");
    const field = () => source.querySelector("mark [data-logger]")!;
    expect(field().textContent).toBe("orders.Service�…");
    window
      .getSelection()!
      .setBaseAndExtent(
        source.querySelector("[data-message]")!.firstChild!,
        1,
        field().firstChild!,
        14,
      );
    fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
    expect(byteField()).toHaveValue("15");
    expect(field().querySelector("[data-byte-target]")).toHaveTextContent("e2");
    expect(field().querySelector("[data-invalid-byte]")).toHaveTextContent(
      "e2",
    );
    expect(source.querySelector("[data-message]")?.textContent).toBe("4d");
    expect(source.querySelector("[data-class=primary]")?.textContent).toBe(
      "45",
    );
    expect(source.textContent).toBe(
      bytes.map((n) => n.toString(16).padStart(2, "0")).join(" "),
    );
    jumpLogger("末尾");
    expect(source).toHaveFocus();
    expect(source.querySelector("[data-byte-target]")).toBeNull();
    expect(byteField()).toHaveValue("");
    expect(field().textContent).toMatch(/e2 82 e2 80 a6$/);
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it.each([false, true])(
    "keeps raw logger controls out of the row name with message controls = %s",
    async (both) => {
      const logger = "orders.\u202eService";
      const message = both ? "Invalid \u2068name" : "Invalid name";
      const bytes = Array.from(
        new TextEncoder().encode(logger + " - " + message),
      );
      const invoke = bridge((cmd, args) => {
        if (cmd === "open_log")
          return { ...doc, profile: both ? "log4j2" : "logback" };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page")
          return {
            total: 1,
            rows: [
              {
                ...group,
                logger,
                message,
                count: args.bucket === null ? "169812" : "12487",
                global: "169812",
                messageRange: {
                  start: "20",
                  end: String(bytes.length),
                  truncated: false,
                },
              },
            ],
          };
        if (cmd === "pattern_activity") return activity;
        if (cmd === "pattern_neighbors") return neighbors;
        if (cmd === "source_page")
          return {
            ...evidence,
            bytes,
            selectedEnd: bytes.length,
            sampleEnd: String(bytes.length),
            directionControl: {
              index: 7,
              codePoint: 0x202e,
              ...(both ? { starts: [0x10000080, 0] } : {}),
            },
          };
      });
      render(<App />);
      openFile();
      const row = await screen.findByRole("button", { name: /orders\./ });
      expect(row).not.toHaveAccessibleName(/\p{Bidi_Control}/u);
      expect(row).toHaveAccessibleName(
        /Logger 含方向控制符.*orders\..*U\+202E.*Service/,
      );
      expect(row.querySelector("small .direction-flag")?.textContent).toBe(
        both ? "消息含方向控制符" : undefined,
      );
      if (both) expect(row).toHaveAccessibleName(/消息含方向控制符.*U\+2068/);
      fireEvent.click(row);
      const source = await screen.findByLabelText("日志原文");
      expect(source.textContent).toBe(logger + " - " + message);
      const heading = screen
        .getByRole("heading", { name: "原文上下文" })
        .closest("header")!;
      expect(heading.textContent).not.toMatch(/\p{Bidi_Control}/u);
      expect(heading.querySelector(".direction-code")).toHaveTextContent(
        "U+202E",
      );
      const preview = screen.getByLabelText("首个样本消息");
      expect(preview.querySelector(".direction-code")?.textContent).toBe(
        both ? "U+2068" : undefined,
      );
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
      ).toHaveLength(1);
      fireEvent.click(
        screen.getByRole("button", { name: /^1970-01-01 00:01/ }),
      );
      const scoped = await screen.findByRole("button", {
        name: /Logger 含方向控制符.*orders\..*U\+202E.*12,487 \/ 169,812/,
      });
      expect(scoped).not.toHaveAccessibleName(/\p{Bidi_Control}/u);
      if (both)
        expect(scoped).toHaveAccessibleName(/消息含方向控制符.*U\+2068/);
      expect(scoped).toHaveAttribute("tabindex", "0");
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
      ).toHaveLength(1);
    },
  );

  it("isolates each preview direction control and keeps raw evidence and jumps intact", async () => {
    const labels = [
      "061C",
      "200E",
      "200F",
      "202A",
      "202B",
      "202C",
      "202D",
      "202E",
      "2066",
      "2067",
      "2068",
      "2069",
      "2069",
    ];
    const controls = labels
      .map((hex) => String.fromCodePoint(parseInt(hex, 16)))
      .join("");
    const prefix = "שלום عربي U+202E \\u202e ";
    const message = prefix + controls + "123";
    const bytes = Array.from(new TextEncoder().encode(":" + message));
    const index = new TextEncoder().encode(":" + prefix).length;
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes,
        sampleEnd: String(bytes.length),
        selectedEnd: bytes.length,
        messageSpan: { start: 1, end: bytes.length },
        directionControl: {
          index,
          codePoint: 0x061c,
          starts: [0, 0x4924924a, 0x12],
        },
      }),
      undefined,
      {
        ...group,
        message,
        messageRange: {
          start: "1",
          end: String(bytes.length),
          truncated: false,
        },
      },
    );
    const before = invoke.mock.calls.length;
    const row = screen.getByRole("button", {
      name: /orders.Service.*含方向控制符/,
    });
    const detail = screen.getByRole("group", { name: "首个样本消息" });
    expect(row.querySelector("small")?.textContent).toMatch(
      /^消息含方向控制符/,
    );
    expect(detail).toHaveTextContent("预览中的方向控制符已用 U+ 码位标出");
    for (const region of [row, detail]) {
      expect(region.textContent).toContain(prefix.slice(0, -1) + "〔空格〕");
      expect(region.textContent).not.toMatch(/\p{Bidi_Control}/u);
      const codes = region.querySelectorAll("bdi.direction-code[dir=ltr]");
      expect(Array.from(codes, (code) => code.textContent)).toEqual(
        labels.map((hex) => "U+" + hex),
      );
    }
    const source = screen.getByLabelText("日志原文");
    expect(source.querySelector("[data-message]")?.textContent).toBe(message);
    fireEvent.click(screen.getByRole("button", { name: "定位方向控制符" }));
    expect(byteField()).toHaveValue(String(index));
    jumpMessage("末尾");
    expect(source).toHaveFocus();
    expect(source.querySelector("[data-byte-target]")).toBeNull();
    expect(source.textContent).toBe(
      bytes.map((b) => b.toString(16).padStart(2, "0")).join(" "),
    );
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("marks only the supplied first preview and preserves truncation when a different sample is shown", async () => {
    const prefix = "א".repeat(95);
    const message = prefix + "\u061c…";
    const first = {
      ...evidence,
      bytes: Array.from(new TextEncoder().encode(prefix + "\u061c123")),
      selectedEnd: 195,
      sampleEnd: "195",
      messageSpan: { start: 0, end: 195 },
      directionControl: { index: 190, codePoint: 0x061c },
    };
    const invoke = await openScopedSample(
      ({ sample }) => (sample === "last" ? evidence : first),
      () => ({ page: 0, evidence: first }),
      {
        ...group,
        message,
        messageRange: { start: "0", end: "195", truncated: true },
      },
    );
    const detail = screen.getByRole("group", { name: "首个样本消息" });
    expect(detail).toHaveTextContent("预览已截断");
    expect(detail).toHaveTextContent("字节 [0, 195)");
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    expect(await screen.findByLabelText("日志原文")).toHaveTextContent("A");
    expect(screen.queryByLabelText("原文方向提示")).toBeNull();
    expect(detail.querySelector("code")?.textContent).toBe(prefix + "U+061C…");
    jumpMessage("开头");
    expect(await screen.findByLabelText("原文方向提示")).toHaveTextContent(
      "U+061C",
    );
    expect(invoke).toHaveBeenLastCalledWith("source_at_byte", {
      id: doc.id,
      index: 0,
      sample: "first",
      offset: "0",
    });
  });

  it("leaves ordinary RTL, literal labels and an escaped code intact even if the page has a control elsewhere", async () => {
    const message = "שלום عربي U+202E \\u202e �";
    const bytes = Array.from(new TextEncoder().encode(message));
    await openScopedSample(
      () => ({
        ...evidence,
        bytes: [...bytes, 0xe2, 0x80, 0xae],
        selectedEnd: bytes.length,
        sampleEnd: String(bytes.length),
        directionControl: { index: bytes.length, codePoint: 0x202e },
      }),
      undefined,
      {
        ...group,
        message,
        messageRange: {
          start: "0",
          end: String(bytes.length),
          truncated: false,
        },
      },
    );
    expect(screen.getByLabelText("原文方向提示")).toHaveTextContent("样本外");
    expect(
      screen.queryByRole("button", { name: /^定位方向控制符 · 首个样本/ }),
    ).toBeNull();
    expect(
      screen
        .getByRole("button", { name: /orders.Service/ })
        .querySelector("small")?.textContent,
    ).toBe(message);
    expect(
      screen.getByLabelText("首个样本消息").querySelector("code")?.textContent,
    ).toBe(message);
    expect(
      document.querySelector(".direction-code, .direction-flag"),
    ).toBeNull();
  });

  it("keeps a literal ellipsis, invalid bytes and exception spans distinct on local message jumps", async () => {
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes: [58, 255, 0xe2, 0x80, 0xa6, 13, 10, 65, 10, 65],
        selectedEnd: 9,
        sampleEnd: "9",
        invalidUtf8: 1,
        messageSpan: { start: 1, end: 5 },
        classSpans: [{ kind: "primary", start: 7, end: 8 }],
      }),
      undefined,
      {
        ...group,
        message: "�…",
        messageRange: { start: "1", end: "5", truncated: false },
        exception: {
          primary: { name: "A", page: 0 },
          cause: null,
          partial: false,
        },
      },
    );
    const before = invoke.mock.calls.length;
    const preview = screen.getByRole("group", { name: "首个样本消息" });
    expect(preview).toHaveTextContent("首个样本 · 消息预览");
    expect(preview).toHaveTextContent("�…");
    expect(preview).toHaveTextContent("字节 [1, 5)");
    expect(preview).not.toHaveTextContent("预览已截断");
    const source = screen.getByLabelText("日志原文");
    jumpMessage("开头");
    expect(source).toHaveFocus();
    expect(source.textContent).toBe(":�…\r\nA\nA");
    expect(source.querySelector("mark [data-message]")?.textContent).toBe("�…");
    locateByte("1");
    const message = source.querySelector("mark [data-message]");
    expect(message?.textContent).toBe("ff e2 80 a6");
    expect(message?.querySelector("[data-invalid-byte]")).toHaveTextContent(
      "ff",
    );
    expect(message?.querySelector("[data-byte-target]")).toHaveTextContent(
      "ff",
    );
    jumpMessage("末尾");
    expect(source.querySelector("[data-byte-target]")).toBeNull();
    expect(byteField()).toHaveValue("");
    fireEvent.click(
      screen.getByRole("button", { name: /首个样本 · 主异常 A/ }),
    );
    expect(source.querySelector("[data-class=primary]")?.textContent).toBe(
      "41",
    );
    expect(source.textContent).toBe("3a ff e2 80 a6 0d 0a 41 0a 41");
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it.each(["message", "logger"] as const)(
    "follows exact first-%s edges from the last sample and retires superseded jumps",
    async (field) => {
      const span = `${field}Span`;
      const marker = `[data-${field}]`;
      const logger = field === "logger";
      const jump = logger ? jumpLogger : jumpMessage;
      const start = "9007199254740993",
        end = "9007199254749186";
      const first = {
        ...evidence,
        start: "9007199254740992",
        sampleStart: "9007199254740992",
        sampleEnd: "9007199254749188",
        sampleEndPage: 1,
        previous: true,
        bytes: [58, ...Array(8191).fill(65)],
        selectedEnd: 8192,
        [span]: { start: 1, end: 8192 },
      };
      const tail = {
        page: 1,
        evidence: {
          ...first,
          start: "9007199254749184",
          bytes: [66, 67, 13, 10],
          continuesNextLine: false,
          selectedEnd: 4,
          [span]: { start: 0, end: 2 },
        },
      };
      const finalSample = {
        ...evidence,
        start: first.sampleEnd,
        sampleStart: first.sampleEnd,
        sampleEnd: "9007199254749189",
        previous: true,
      };
      const incoming = deferred<unknown>(),
        retired = deferred<unknown>();
      let attempts = 0;
      const invoke = await openScopedSample(
        ({ sample }) => (sample === "first" ? first : finalSample),
        ({ offset }) => {
          if (offset === start) return retired.promise;
          if (++attempts === 1) throw temporary;
          return incoming.promise;
        },
        {
          ...group,
          [field]: logger
            ? group.logger + "A".repeat(82) + "…"
            : "A".repeat(192) + "…",
          [`${field}Range`]: { start, end, truncated: true },
        },
      );
      const last = screen.getByRole("button", { name: "末个样本" });
      fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      fireEvent.click(last);
      expect(
        (await screen.findByLabelText("日志原文")).querySelector(marker),
      ).toBeNull();
      const preview = screen.getByRole("group", {
        name: logger ? "首个样本 Logger" : "首个样本消息",
      });
      expect(preview).toHaveTextContent("预览已截断");
      expect(preview).toHaveTextContent(`字节 [${start}, ${end})`);
      const before = invoke.mock.calls.length;
      jump("末尾");
      fireEvent.click(
        await screen.findByRole("button", { name: "重试读取原文" }),
      );
      last.focus();
      await act(async () => incoming.resolve(tail));
      const source = await screen.findByLabelText("日志原文");
      expect(last).toHaveFocus();
      expect(last).toHaveAttribute("aria-pressed", "false");
      expect(source.querySelector("mark " + marker)?.textContent).toBe("42 43");
      expect(source.querySelector("[data-byte-target]")).toBeNull();
      jump("末尾");
      expect(source).toHaveFocus();
      const args = { id: doc.id, index: group.index, sample: "first" };
      const request = [
        "source_at_byte",
        { ...args, offset: "9007199254749185" },
      ];
      expect(invoke.mock.calls.slice(before)).toEqual([request, request]);
      fireEvent.click(screen.getByRole("button", { name: /上一段/ }));
      await screen.findByLabelText("日志原文");
      expect(invoke).toHaveBeenLastCalledWith("source_page", {
        ...args,
        page: 0,
      });
      fireEvent.click(last);
      await screen.findByLabelText("日志原文");
      jump("开头");
      expect(invoke).toHaveBeenLastCalledWith("source_at_byte", {
        ...args,
        offset: start,
      });
      fireEvent.click(last);
      const restored = await screen.findByLabelText("日志原文");
      await act(async () => retired.resolve({ page: 0, evidence: first }));
      expect(screen.getByLabelText("日志原文")).toBe(restored);
      expect(last).toHaveAttribute("aria-pressed", "true");
      expect(restored.querySelector(marker)).toBeNull();
      expect(
        screen.getByRole("button", { name: /1970-01-01 00:01/, pressed: true }),
      ).toBeVisible();
    },
  );

  it("describes raw bytes independently of text decoding, the first invalid sequence and draft edits", async () => {
    const bytes = [
      0, 1, 9, 10, 13, 27, 32, 60, 126, 127, 0xe7, 0x95, 0x8c, 255,
    ];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      sampleEnd: "13",
      selectedEnd: 13,
      invalidUtf8: 13,
    }));
    const source = screen.getByLabelText("日志原文");
    const original = source.textContent;
    const notice = screen.getByLabelText("原文编码提示");
    const calls = invoke.mock.calls.length;
    const labels = [
      "0x00 · 十进制 0 · NUL",
      "0x01 · 十进制 1 · ASCII 控制符",
      "0x09 · 十进制 9 · TAB（制表符）",
      "0x0a · 十进制 10 · LF（换行）",
      "0x0d · 十进制 13 · CR（回车）",
      "0x1b · 十进制 27 · ESC（转义）",
      "0x20 · 十进制 32 · 空格",
      "0x3c · 十进制 60 · ASCII “<”",
      "0x7e · 十进制 126 · ASCII “~”",
      "0x7f · 十进制 127 · DEL（删除）",
      "0xe7 · 十进制 231 · 非 ASCII 字节",
      "0x95 · 十进制 149 · 非 ASCII 字节",
      "0x8c · 十进制 140 · 非 ASCII 字节",
      "0xff · 十进制 255 · 非 ASCII 字节",
    ];
    for (const [index, label] of labels.entries()) {
      locateByte(String(index));
      const status = within(byteField().closest("form")!).getByRole("status");
      expect(status).toHaveTextContent(label);
      expect(status).toHaveTextContent(
        `字节 ${index} · ${index < 13 ? "样本内" : "样本外"}`,
      );
      expect(notice).toHaveTextContent(labels[13]);
      expect(source.querySelector("[data-byte-target]")?.textContent).toBe(
        label.slice(2, 4),
      );
    }
    locateByte("0");
    fireEvent.change(byteField(), { target: { value: "9" } });
    expect(screen.getByText(labels[0])).toBeVisible();
    locateByte("01");
    expect(screen.getByText(labels[0])).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(screen.queryByText(labels[0])).toBeNull();
    expect(notice).toHaveTextContent(labels[13]);
    expect(source.textContent).toBe(original);
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it("distinguishes identical high bytes inside scalars and damaged chunks without interpreting raw controls", async () => {
    const bytes = [
      ...new TextEncoder().encode("\ufeff界"),
      0x95,
      0x95,
      ...new TextEncoder().encode("\u061c🌐"),
      0xf0,
      0x95,
    ];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      sampleEnd: "14",
      selectedEnd: 14,
      invalidUtf8: 6,
      invalidUtf8Starts: [0x40c0],
      directionControl: { index: 8, codePoint: 0x061c },
    }));
    const before = invoke.mock.calls.length;
    const pane = screen.getByLabelText("日志原文");
    const notice = screen.getByLabelText("原文编码提示");
    for (const [index, label] of [
      [0, "U+FEFF · 第 1/3 字节"],
      [4, "U+754C · 第 2/3 字节"],
      [6, "无效 UTF-8 · 第 1/1 字节"],
      [7, "无效 UTF-8 · 第 1/1 字节"],
      [9, "U+061C · 第 2/2 字节"],
      [10, "U+1F310 · 第 1/4 字节"],
      [13, "U+1F310 · 第 4/4 字节"],
      [15, "无效 UTF-8 · 第 2/2 字节"],
    ] as const) {
      locateByte(String(index));
      const status = within(byteField().closest("form")!).getByRole("status");
      expect(status).toHaveTextContent(label);
      expect(status.textContent).not.toMatch(/[\ufeff界🌐]|\p{Bidi_Control}/u);
      expect(pane).toHaveFocus();
      expect(pane.querySelector("[data-byte-target]")).toHaveTextContent(
        bytes[index].toString(16),
      );
      expect(notice).toHaveTextContent("本段首处无效 UTF-8 · 字节 6 · 样本内");
      expect(notice).toHaveTextContent("0x95 · 十进制 149 · 非 ASCII 字节");
      expect(notice).toHaveTextContent("本段共 3 处");
    }
    fireEvent.change(byteField(), { target: { value: "0" } });
    expect(screen.getByText("无效 UTF-8 · 第 2/2 字节")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(screen.queryByText("无效 UTF-8 · 第 2/2 字节")).toBeNull();
    expect(pane.textContent).toBe("\ufeff界��\u061c🌐�");
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it.each([
    ["wrapped cause", 22],
    ["message start", 22],
    ["retryable error", 22],
    ["already anchored", 0],
    ["partly clipped", 0],
    ["behind banner", 0],
    ["selection", 0],
    ["refocus", 0],
    ["changed mode", 0],
  ] as const)(
    "keeps an inspected edge through late activity (%s)",
    async (scenario, expected) => {
      const late = deferred<void>();
      const row = {
        ...group,
        messageRange: { start: "0", end: "1", truncated: false },
        exception: {
          partial: false,
          primary: { name: "A", page: 0 },
          cause: { name: "BC", page: 0, endPage: 1 },
        },
      };
      const invoke = bridge(async (cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return { total: 1, rows: [row] };
        if (cmd === "source_at_byte" || cmd === "source_page") {
          const end = args.page === 1;
          return {
            ...evidence,
            start: end ? "8192" : "0",
            previous: end,
            bytes: [end ? 67 : 77],
            sampleEnd: "8193",
            sampleEndPage: 1,
            messageSpan: end ? null : { start: 0, end: 1 },
            classSpans: end ? [{ kind: "cause", start: 0, end: 1 }] : [],
          };
        }
        if (cmd === "pattern_activity") {
          await late.promise;
          if (scenario === "retryable error") throw temporary;
          return activity;
        }
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: /orders.Service/ }),
      );
      await screen.findByLabelText("日志原文");
      const start =
        scenario === "message start" || scenario === "behind banner";
      if (start) jumpMessage("开头");
      else
        fireEvent.click(
          screen.getByRole("button", {
            name: "定位首个样本主链最深原因类名末尾",
          }),
        );
      const pane = await screen.findByLabelText("日志原文");
      expect(pane).toHaveFocus();
      const token = pane.querySelector(
        start ? "[data-message]" : "[data-class=cause]",
      )!;
      const pending = screen.getByText("正在读取模式活动…");
      const shift = () =>
        pending.isConnected || scenario === "already anchored" ? 0 : 22;
      pane.scrollTop = 125;
      pane.getBoundingClientRect = () => new DOMRect(0, 50 + shift(), 500, 300);
      token.getClientRects = () => {
        const top = scenario === "behind banner" ? 65 : 85;
        const end = scenario === "partly clipped" ? 336 : 330;
        const lines = (start ? [top, 600] : [-100, end]).map(
          (y) => new DOMRect(0, y + shift(), 100, 15),
        );
        return Object.assign(lines, { item: (i: number) => lines[i] ?? null });
      };
      const selection = window.getSelection()!;
      if (scenario === "selection") selection.selectAllChildren(token);
      if (scenario === "refocus") {
        byteField().focus();
        pane.focus();
      }
      if (scenario === "changed mode")
        fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      const before = invoke.mock.calls.length;
      const root = document.documentElement;
      const padding = root.style.scrollPaddingTop;
      const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
      try {
        root.style.scrollPaddingTop = "70px";
        await act(async () => late.resolve());
        expect(pending).not.toBeInTheDocument();
        if (expected) expect(scroll.mock.calls).toEqual([[0, expected]]);
        else expect(scroll).not.toHaveBeenCalled();
        expect(pane).toHaveFocus();
        expect(pane.scrollTop).toBe(125);
        if (scenario === "selection") expect(selection.toString()).toBe("C");
        expect(invoke).toHaveBeenCalledTimes(before);
      } finally {
        selection.removeAllRanges();
        root.style.scrollPaddingTop = padding;
        scroll.mockRestore();
      }
    },
  );

  it.each([
    // Simulated layout shift and expected window adjustment in CSS pixels.
    ["last byte", 22, 22],
    ["wrapped", 86.25, 86],
    ["failure", 39, 39],
    ["retry", -14, -14],
    ["already anchored", 0, 0],
    ["other focus", 22, 0],
    ["inner scroll", 22, 0],
    ["window scroll", 22, 0],
    ["banner", 22, 0],
    ["another sample", 22, 0],
  ] as const)(
    "anchors a visible reader byte across late activity (%s)",
    async (scenario, shift, expected) => {
      const late = deferred<void>();
      let attempts = 0;
      const invoke = bridge((cmd) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
        if (cmd === "source_page")
          return {
            ...evidence,
            bytes: [65, 66],
            sampleEnd: "2",
            selectedEnd: 2,
          };
        if (cmd === "pattern_activity") {
          if (scenario === "retry" && ++attempts === 1) throw temporary;
          return late.promise.then(() => {
            if (scenario === "failure") throw temporary;
            return activity;
          });
        }
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: /orders.Service/ }),
      );
      if (scenario === "retry")
        fireEvent.click(
          await screen.findByRole("button", { name: "重试读取模式活动" }),
        );
      const source = await screen.findByLabelText("日志原文");
      locateByte("0");
      fireEvent.keyDown(source, { key: "ArrowRight" });
      const marker = source.querySelector("[data-byte-target]")!;
      expect(marker).toHaveTextContent("42");
      expect(source).toHaveFocus();
      if (scenario === "other focus") byteField().focus();
      if (scenario === "another sample") {
        fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
        (await screen.findByLabelText("日志原文")).focus();
        expect(
          screen.getByLabelText("日志原文").querySelector("[data-byte-target]"),
        ).toBeNull();
      }
      const owner = document.activeElement;
      const root = document.documentElement;
      const padding = root.style.scrollPaddingTop;
      const bottom = window.innerHeight;
      const top =
        scenario === "banner"
          ? 62
          : scenario === "window scroll"
            ? bottom - 5
            : bottom - 30;
      const pending = screen.getByText("正在读取模式活动…");
      const moved = () => (pending.isConnected ? 0 : shift);
      const readerBottom =
        scenario === "inner scroll" ? bottom - 20 : bottom + 40;
      source.scrollTop = 83;
      source.getBoundingClientRect = () =>
        new DOMRect(0, moved(), 500, readerBottom);
      marker.getBoundingClientRect = () =>
        new DOMRect(60, top + moved(), 22, 15);
      const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
      const before = invoke.mock.calls.length;
      try {
        root.style.scrollPaddingTop = "70px";
        expect(pending).toBeVisible();
        await act(async () => late.resolve());
        expect(screen.queryByText("正在读取模式活动…")).toBeNull();
        if (expected) {
          expect(scroll).toHaveBeenCalledTimes(1);
          expect(scroll).toHaveBeenCalledWith(0, expected);
        } else expect(scroll).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(owner);
        expect(source.scrollTop).toBe(83);
        if (scenario !== "another sample")
          expect(source.querySelector("[data-byte-target]")).toBe(marker);
        expect(invoke).toHaveBeenCalledTimes(before);
      } finally {
        root.style.scrollPaddingTop = padding;
        scroll.mockRestore();
      }
    },
  );

  it.each([
    "narrower",
    "wider",
    "shorter",
    "still fits",
    "reader scroll",
    "window scroll",
    "other focus",
    "selection",
    "text",
  ])("keeps a visible byte through window resize (%s)", async (scenario) => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: [65, 66, 67],
      sampleEnd: "3",
      selectedEnd: 3,
    }));
    locateByte("0");
    const source = screen.getByLabelText("日志原文");
    fireEvent.keyDown(source, { key: "ArrowRight" });
    const marker = source.querySelector("[data-byte-target]")!;
    expect(marker).toHaveTextContent("42");
    const reveal = vi.fn();
    source.scrollIntoView = reveal;
    let pane = 220,
      row = 124;
    source.scrollTop = 90;
    source.getBoundingClientRect = () => new DOMRect(0, pane, 500, 300);
    marker.getBoundingClientRect = () =>
      new DOMRect(45, pane + row - source.scrollTop, 18, 15);
    fireEvent.scroll(source);
    if (scenario === "reader scroll") {
      source.scrollTop = 200;
      fireEvent.scroll(source);
    }
    if (scenario === "window scroll") {
      pane = window.innerHeight;
      fireEvent.scroll(window);
    }
    if (scenario === "other focus") byteField().focus();
    if (scenario === "text") {
      fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      source.focus();
      expect(source.querySelector("[data-byte-target]")).toBeNull();
    }
    const selection = window.getSelection()!;
    if (scenario === "selection") selection.selectAllChildren(source);
    const owner = document.activeElement;
    const before = invoke.mock.calls.length;
    const scrollTop = source.scrollTop;
    if (scenario === "shorter") {
      vi.stubGlobal("innerHeight", 240);
    } else {
      vi.stubGlobal("innerWidth", scenario === "wider" ? 1360 : 660);
      if (scenario !== "still fits") row = scenario === "wider" ? 10 : 1820;
    }
    fireEvent.resize(window);
    if (["narrower", "wider", "shorter"].includes(scenario)) {
      expect(reveal).toHaveBeenCalledTimes(1);
      const rect = marker.getBoundingClientRect();
      expect(rect.top).toBeGreaterThanOrEqual(pane);
      expect(rect.bottom).toBeLessThanOrEqual(pane + 300);
    } else {
      expect(reveal).not.toHaveBeenCalled();
      expect(source.scrollTop).toBe(scrollTop);
    }
    if (scenario === "selection") {
      expect(selection.toString()).toBe("41 42 43");
      selection.removeAllRanges();
    }
    if (scenario !== "text")
      expect(source.querySelector("[data-byte-target]")).toBe(marker);
    expect(document.activeElement).toBe(owner);
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it.each([
    "widen",
    "sticky",
    "last row",
    "still fits",
    "scrolled status",
    "partly scrolled status",
    "selected text",
    "other focus",
    "same size",
    "cleared",
  ])("keeps a paired byte readout through reflow (%s)", async (scenario) => {
    const invoke = await openScopedSample(() => evidence);
    vi.stubGlobal("innerHeight", 520);
    vi.stubGlobal("innerWidth", 960);
    locateByte("0");
    const pane = screen.getByLabelText("日志原文");
    const status = within(byteField().closest("form")!).getByRole("status");
    const marker = pane.querySelector("[data-byte-target]")!;
    const root = document.documentElement;
    const padding = root.style.scrollPaddingTop;
    const selection = window.getSelection()!;
    const before = invoke.mock.calls.length;
    let y = 62.25;
    const shift = vi.fn((_x: number, dy: number) => {
      y -= dy;
    });
    vi.stubGlobal("scrollBy", shift);
    const space = () => pane.style.getPropertyValue("--byte-status-space");
    status.getBoundingClientRect = () => new DOMRect(0, y, 460, 35);
    pane.getBoundingClientRect = () =>
      new DOMRect(0, y + 182.25, 460, 520 - (parseFloat(space()) || 245));
    const last = scenario === "last row";
    marker.getBoundingClientRect = () => {
      const box = pane.getBoundingClientRect();
      return new DOMRect(0, last ? box.bottom - 32 : box.top + 32, 16, 15);
    };
    try {
      root.style.scrollPaddingTop = "62px";
      locateByte("00");
      fireEvent.click(screen.getByRole("button", { name: "跳到标记" }));
      expect(space()).toBe("245px");
      const reveal = vi.fn();
      pane.scrollIntoView = reveal;
      pane.scrollTop = 140;
      fireEvent.scroll(pane);
      if (
        scenario === "scrolled status" ||
        scenario === "partly scrolled status"
      ) {
        y = scenario === "scrolled status" ? 5 : 60;
        fireEvent.scroll(window);
      }
      if (scenario === "selected text") selection.selectAllChildren(marker);
      if (scenario === "other focus") byteField().focus();
      if (scenario === "cleared") {
        fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
        pane.focus();
        reveal.mockClear();
      }
      const owner = document.activeElement;
      const oldScroll = pane.scrollTop;
      if (scenario !== "same size")
        vi.stubGlobal("innerWidth", scenario === "widen" ? 1280 : 959);
      if (scenario === "widen") y = -12.75;
      else if (scenario !== "still fits") root.style.scrollPaddingTop = "83px";
      // Native layout may emit scroll before resize.
      fireEvent.scroll(window);
      fireEvent.resize(window);
      if (["widen", "sticky", "last row"].includes(scenario)) {
        expect(shift).toHaveBeenCalledExactlyOnceWith(
          0,
          scenario === "widen" ? -75 : -21,
        );
        expect(y).toBeGreaterThanOrEqual(
          parseFloat(root.style.scrollPaddingTop),
        );
        expect(marker.getBoundingClientRect().bottom + 2).toBeLessThanOrEqual(
          520,
        );
      } else expect(shift).not.toHaveBeenCalled();
      if (last) {
        expect(space()).toBe("266px");
        expect(reveal).toHaveBeenCalledOnce();
      } else {
        expect(reveal).not.toHaveBeenCalled();
        expect(pane.scrollTop).toBe(oldScroll);
      }
      if (scenario === "selected text") expect(selection.toString()).toBe("41");
      if (scenario !== "cleared") {
        expect(pane.querySelector("[data-byte-target]")).toBe(marker);
        expect(byteField()).toHaveValue("00");
        expect(byteField()).toHaveAttribute("aria-invalid", "true");
      }
      expect(document.activeElement).toBe(owner);
      expect(invoke).toHaveBeenCalledTimes(before);
    } finally {
      root.style.scrollPaddingTop = padding;
      selection.removeAllRanges();
    }
  });

  it("reserves the wrapped byte readout and notices before positioning a page-end marker", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: [0xff, 0xe2, 0x80, 0x8e, 90],
      sampleEnd: "5",
      selectedEnd: 5,
      invalidUtf8: 0,
      directionControl: { index: 1, codePoint: 0x200e },
    }));
    const before = invoke.mock.calls.length;
    locateByte("4");
    const pane = screen.getByLabelText("日志原文");
    const status = within(byteField().closest("form")!).getByRole("status");
    const marker = pane.querySelector("[data-byte-target]")!;
    const root = document.documentElement;
    const padding = root.style.scrollPaddingTop;
    // Model a final row that cannot be scrolled any further inside the pane.
    const space = () => pane.style.getPropertyValue("--byte-status-space");
    const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    let gap = 162.25;
    let positionedWith: string | undefined;
    status.getBoundingClientRect = () => new DOMRect(0, 28, 460, 15);
    pane.getBoundingClientRect = () => new DOMRect(0, 28 + gap, 460, 330);
    marker.getBoundingClientRect = () => {
      positionedWith ??= space();
      return new DOMRect(0, 487, 15, 15);
    };
    try {
      root.style.scrollPaddingTop = "83px";
      locateByte("4");
      expect(positionedWith).toBe("246px");
      locateByte("00");
      gap += 22;
      root.style.scrollPaddingTop = "139px";
      expect(space()).toBe("246px");
      fireEvent.click(screen.getByRole("button", { name: "跳到标记" }));
      expect(space()).toBe("324px");
      expect(pane).toHaveFocus();
      expect(byteField()).toHaveValue("00");
      expect(marker).toHaveTextContent("5a");
      const reveal = vi.fn(space);
      pane.scrollIntoView = reveal;
      fireEvent.click(screen.getByRole("button", { name: "定位原始字节" }));
      expect(reveal).toHaveReturnedWith("");
      expect(space()).toBe("");
      expect(pane.querySelector("[data-byte-target]")).toBeNull();
      expect(pane.querySelector("[data-invalid-byte]")).toHaveTextContent("ff");
      expect(invoke).toHaveBeenCalledTimes(before);
    } finally {
      root.style.scrollPaddingTop = padding;
      scroll.mockRestore();
    }
  });

  it("reveals the clipped byte status below a sticky banner only when the marker still fits", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: [0xc2, 0x95],
      sampleEnd: "2",
      selectedEnd: 2,
    }));
    const before = invoke.mock.calls.length;
    locateByte("1");
    const pane = screen.getByLabelText("日志原文");
    const status = within(byteField().closest("form")!).getByRole("status");
    const marker = pane.querySelector("[data-byte-target]")!;
    const root = document.documentElement;
    const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const box = vi.spyOn(status, "getBoundingClientRect");
    const byte = vi.spyOn(marker, "getBoundingClientRect");
    const padding = root.style.scrollPaddingTop;
    try {
      root.style.scrollPaddingTop = "80px";
      box.mockReturnValue(new DOMRect(0, 15, 460, 35));
      byte.mockReturnValue(new DOMRect(0, 280, 15, 15));
      locateByte("1");
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.calls[0][1]).toBeLessThanOrEqual(-65);
      scroll.mockClear();
      byte.mockReturnValue(new DOMRect(0, window.innerHeight - 30, 15, 15));
      locateByte("1");
      expect(scroll).not.toHaveBeenCalled();
      box.mockReturnValue(new DOMRect(0, 100, 460, 35));
      byte.mockReturnValue(new DOMRect(0, 280, 15, 15));
      locateByte("1");
      expect(scroll).not.toHaveBeenCalled();
      expect(pane).toHaveFocus();
      expect(invoke).toHaveBeenCalledTimes(before);
    } finally {
      root.style.scrollPaddingTop = padding;
      box.mockRestore();
      byte.mockRestore();
      scroll.mockRestore();
    }
  });

  it("reveals navigation errors only on explicit attempts at a window edge", async () => {
    const invoke = await openScopedSample(() => evidence);
    locateByte("0");
    const marker = document.querySelector("[data-byte-target]");
    expect(marker).toHaveTextContent("41");
    const before = invoke.mock.calls.length;
    const field = screen.getByLabelText<HTMLInputElement>("文件字节偏移");
    const submit = () => fireEvent.submit(field.form!);
    let y = 490;
    const scroll = vi.fn((_: number, delta: number) => {
      y -= delta;
    });
    vi.stubGlobal("innerHeight", 520);
    vi.stubGlobal("scrollBy", scroll);
    field.getBoundingClientRect = () => new DOMRect(0, y, 160, 24);
    const alertBox = () => new DOMRect(0, y + 62, 320, 15);
    const measure = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return this.getAttribute("role") === "alert"
          ? alertBox()
          : new DOMRect();
      });
    try {
      locateByte("00");
      expect(field).toHaveFocus();
      expect(field).toHaveValue("00");
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, 2]);
      expect(field).toHaveAccessibleDescription(/请输入/);
      expect(alertBox().bottom).toBe(516);
      submit();
      expect(scroll).toHaveBeenCalledTimes(1);

      y = 490;
      fireEvent.scroll(window);
      fireEvent.change(screen.getByRole("combobox"), {
        target: { value: "logback" },
      });
      expect(field).toHaveFocus();
      expect(scroll).toHaveBeenCalledTimes(1);
      submit();
      expect(alertBox().bottom).toBe(516);
      for (const event of ["beforeinput", "paste"] as const) {
        y = 490;
        fireEvent.keyDown(field, { key: "Escape" });
        expect(field).toHaveValue("0");
        expect(beforeInput(field, "1")).toBe(true);
        expect(y).toBe(490);
        rejectEdit(field, event, "2\n");
        expect(alertBox().bottom).toBe(516);
      }
      expect(document.querySelector("[data-byte-target]")).toBe(marker);
      expect(invoke).toHaveBeenCalledTimes(before);
    } finally {
      measure.mockRestore();
    }
  });

  it("respects sticky space and current focus when revealing navigation errors", async () => {
    await openScopedSample(() => evidence);
    locateByte("00");
    const field = byteField();
    const error = screen.getByRole("alert");
    const submit = () => fireEvent.submit(field.closest("form")!);
    const scroll = vi.fn();
    vi.stubGlobal("scrollBy", scroll);
    const style = document.documentElement.style;
    const padding = style.scrollPaddingTop;
    field.getBoundingClientRect = () => new DOMRect(0, 90, 160, 24);
    error.getBoundingClientRect = () => new DOMRect(0, 150, 320, 30);
    try {
      style.scrollPaddingTop = "80px";
      vi.stubGlobal("innerHeight", 150);
      submit();
      expect(scroll).not.toHaveBeenCalled();
      vi.stubGlobal("innerHeight", 520);
      style.scrollPaddingTop = "110px";
      field.blur();
      expect(beforeInput(field, "2\n")).toBe(false);
      expect(scroll).not.toHaveBeenCalled();
      submit();
      expect(scroll).toHaveBeenCalledExactlyOnceWith(0, -24);
    } finally {
      style.scrollPaddingTop = padding;
    }
  });

  it("validates exact byte offsets and retains a local hex target across reader round trips", async () => {
    const invoke = await openScopedSample(() => evidence);
    expect(
      screen.queryByRole("button", { name: /定位首个样本消息/ }),
    ).toBeNull();
    expect(
      screen.getByLabelText("日志原文").querySelector("[data-message]"),
    ).toBeNull();
    const before = invoke.mock.calls.length;
    expect(byteField()).toHaveValue("");
    for (const bad of [
      "",
      "01",
      "-1",
      "1e2",
      "1.0",
      "18446744073709551615",
      "1".repeat(80),
    ]) {
      locateByte(bad);
      expect(screen.getByRole("alert")).toHaveTextContent(
        "请输入 0 到 18446744073709551614 之间的整数",
      );
    }
    fireEvent.keyDown(byteField(), { key: "Escape" });
    expect(byteField()).toHaveValue("");
    expect(screen.queryByRole("alert")).toBeNull();
    for (const pasted of ["1234\n", "12\r\n34", "\r1234", "1".repeat(22)]) {
      fireEvent.change(byteField(), { target: { value: "42" } });
      rejectEdit(byteField(), "paste", pasted);
      fireEvent.click(screen.getByRole("button", { name: "定位字节" }));
      expect(invoke).toHaveBeenCalledTimes(before);
      fireEvent.keyDown(byteField(), { key: "Escape" });
    }
    expect(
      fireEvent.paste(byteField(), {
        clipboardData: { getData: () => "1234" },
      }),
    ).toBe(true);
    locateByte("0");
    const source = screen.getByLabelText("日志原文");
    expect(source).toHaveFocus();
    expect(source.querySelector("mark [data-byte-target]")?.textContent).toBe(
      "41",
    );
    rejectNumber(byteField(), "0", "beforeinput");
    fireEvent.change(byteField(), { target: { value: "25" } });
    fireEvent.keyDown(byteField(), { key: "Escape" });
    expect(byteField()).toHaveValue("0");
    fireEvent.click(screen.getByRole("button", { name: "定位字节" }));
    expect(source).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "返回所选模式" }));
    fireEvent.click(screen.getByRole("button", { name: "查看所选原文" }));
    expect(source.querySelector("[data-byte-target]")?.textContent).toBe("41");
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("locates a backward source selection across message and class spans on Ctrl+Enter", async () => {
    const bytes = [...new TextEncoder().encode("\ufeffA界🌐\r\nAB")];
    const invoke = await openScopedSample(
      () => ({
        ...evidence,
        bytes,
        next: false,
        continuesNextLine: false,
        sampleStart: "3",
        selectedStart: 3,
        sampleEnd: "15",
        selectedEnd: 15,
        messageSpan: { start: 4, end: 11 },
        classSpans: [{ kind: "primary", start: 13, end: 15 }],
      }),
      undefined,
      group,
      String(bytes.length),
    );
    const before = invoke.mock.calls.length;
    const pane = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    const description =
      "选中原文后，点击十六进制或按 Ctrl+Enter 定位选区首字节并查看字节范围";
    expect(mode).toHaveAttribute("title", description);
    expect(pane).toHaveAttribute("aria-description", description);
    expect(mode).toHaveAttribute("aria-keyshortcuts", "Control+Enter");
    const hint = within(byteField().closest("form")!).getByText("Ctrl+Enter", {
      selector: "kbd",
    }).parentElement!;
    expect(hint).toBeVisible();
    expect(hint).toHaveTextContent(
      /^选中原文后按 Ctrl\+Enter 查看选区字节范围$/,
    );
    expect(hint).toHaveAttribute("aria-hidden", "true");
    const selection = window.getSelection()!;
    const shortcut = { key: "Enter", ctrlKey: true };
    pane.focus();
    selection.setBaseAndExtent(
      pane.querySelector("[data-class]")!.firstChild!,
      2,
      pane.querySelector("[data-message]")!.firstChild!,
      1,
    );
    expect(fireEvent.copy(pane)).toBe(true);
    for (const key of [
      "repeat",
      "altKey",
      "shiftKey",
      "metaKey",
      "isComposing",
    ])
      expect(fireEvent.keyDown(pane, { ...shortcut, [key]: true })).toBe(true);
    expect(selection.toString()).toBe("🌐\r\nAB");
    expect(hint).toBeVisible();
    expect(mode).toHaveAttribute("aria-pressed", "false");
    const clear = vi.spyOn(selection, "removeAllRanges");
    try {
      expect(fireEvent.keyDown(pane, shortcut)).toBe(false);
      expect(clear).toHaveBeenCalledOnce();
    } finally {
      clear.mockRestore();
    }
    // Returning focus can create a caret without selecting any hex text.
    expect(selection.isCollapsed).toBe(true);
    expect(selection.toString()).toBe("");
    expect(pane).toHaveFocus();
    expect(byteField()).toHaveValue("7");
    expect(
      pane.querySelector("[data-message] [data-byte-target]")?.textContent,
    ).toBe("f0");
    expect(pane.querySelector("[data-class]")?.textContent).toBe("41 42");
    expect(screen.getByText("字节 7 · 样本内")).toBeVisible();
    expect(screen.getByText("原文选区 [7, 15) · 8 字节")).toBeVisible();
    expect(screen.queryByText("Ctrl+Enter")).toBeNull();
    expect(screen.getByText("选区全在样本内")).toBeVisible();
    fireEvent.keyDown(pane, { key: "ArrowRight" });
    expect(byteField()).toHaveValue("8");
    fireEvent.change(byteField(), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "选区末字节" }));
    expect(pane).toHaveFocus();
    expect(byteField()).toHaveValue("14");
    expect(
      pane.querySelector("[data-class] [data-byte-target]")?.textContent,
    ).toBe("42");
    fireEvent.click(screen.getByRole("button", { name: "选区首字节" }));
    expect(byteField()).toHaveValue("7");
    expect(pane).toHaveFocus();
    fireEvent.click(mode);
    expect(pane.textContent).toBe("\ufeffA界🌐\r\nAB");
    expect(screen.getByText("Ctrl+Enter")).toBeVisible();
    expect(byteField()).toHaveValue("");
    expect(screen.queryByText(/原文选区/)).toBeNull();
    selection.selectAllChildren(pane);
    fireEvent.click(mode);
    expect(byteField()).toHaveValue("0");
    expect(screen.getByText("字节 0 · 样本外")).toBeVisible();
    expect(screen.getByText("原文选区 [0, 15) · 15 字节")).toBeVisible();
    expect(
      screen.getByText("选区跨界 · 前文 3 字节 · 样本内 12 字节"),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "选区末字节" }));
    expect(screen.getByText("字节 14 · 样本内")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "选区首字节" }));
    fireEvent.keyDown(pane, { key: "ArrowRight" });
    expect(byteField()).toHaveValue("1");
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("distinguishes selected context from the current byte across a high sample boundary", async () => {
    const start = 18446744073709551603n;
    const at = (n: number) => String(start + BigInt(n));
    const bytes = [
      ...new TextEncoder().encode("AB界C\r\n"),
      0xe2,
      0x82,
      68,
      69,
    ];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      start: at(0),
      previous: true,
      sampleStart: at(2),
      sampleEnd: at(8),
      selectedStart: 2,
      selectedEnd: 8,
      invalidUtf8: 8,
      next: false,
      continuesNextLine: false,
    }));
    const before = invoke.mock.calls.length;
    const pane = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    const selection = window.getSelection()!;
    const mixed = "选区跨界 · 样本内 3 字节 · 后文 2 字节";
    pane.focus();
    selection.setBaseAndExtent(
      pane.lastChild!,
      1,
      pane.querySelector("mark")!.firstChild!,
      1,
    );
    expect(selection.toString()).toBe("C\r\n�");
    fireEvent.keyDown(pane, { key: "Enter", ctrlKey: true });
    expect(
      screen.getByText(`原文选区 [${at(5)}, ${at(10)}) · 5 字节`),
    ).toBeVisible();
    expect(screen.getByText(`字节 ${at(5)} · 样本内`)).toBeVisible();
    expect(screen.getByText(mixed)).toBeVisible();
    fireEvent.change(byteField(), { target: { value: "1" } });
    expect(screen.getByText(mixed)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "选区末字节" }));
    expect(screen.getByText(`字节 ${at(9)} · 样本外`)).toBeVisible();
    expect(screen.getByText("无效 UTF-8 · 第 2/2 字节")).toBeVisible();
    expect(screen.getByText(mixed)).toBeVisible();
    for (const n of [8, 7]) {
      fireEvent.keyDown(pane, { key: "ArrowLeft" });
      expect(byteField()).toHaveValue(at(n));
      expect(screen.getByText(mixed)).toBeVisible();
    }
    locateByte(at(10));
    expect(screen.queryByText(mixed)).toBeNull();
    locateByte(at(9));
    expect(screen.queryByText(mixed)).toBeNull();
    fireEvent.click(mode);
    for (const [part, expected] of [
      ["before", "选区全在样本前"],
      ["sample", "选区全在样本内"],
      ["after", "选区全在样本后"],
      ["all", "选区跨界 · 前文 2 字节 · 样本内 6 字节 · 后文 4 字节"],
    ] as const) {
      const node = {
        before: pane.firstChild!,
        sample: pane.querySelector("mark")!,
        after: pane.lastChild!,
        all: pane,
      }[part];
      if (node instanceof Text)
        selection.setBaseAndExtent(node, 0, node, node.length);
      else selection.selectAllChildren(node);
      expect(selection.isCollapsed).toBe(false);
      fireEvent.click(mode);
      expect(screen.getByText(expected)).toBeVisible();
      expect(pane.textContent).toBe("41 42 e7 95 8c 43 0d 0a e2 82 44 45");
      fireEvent.click(mode);
      expect(screen.queryByText(expected)).toBeNull();
    }
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("uses original bytes for selections after literal and malformed replacements across bitmap words", async () => {
    const start = 9007199254740993n;
    const bytes = [
      ...new TextEncoder().encode("a".repeat(28) + "\ufffd"),
      0x80,
      0xf0,
      0x90,
      0x80,
      65,
      0xe2,
      0x82,
    ];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      start: String(start),
      previous: true,
      bytes,
      sampleStart: String(start),
      sampleEnd: String(start + 38n),
      selectedEnd: 38,
      invalidUtf8: 31,
      invalidUtf8Starts: [0x80000000, 17],
    }));
    const before = invoke.mock.calls.length;
    const pane = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    for (const [index, byte, length, unit] of [
      [27, 27, 1, null],
      [28, 28, 3, "U+FFFD"],
      [29, 31, 1, "无效 UTF-8"],
      [30, 32, 3, "无效 UTF-8"],
      [31, 35, 1, null],
      [32, 36, 2, "无效 UTF-8"],
    ] as const) {
      const text = pane.querySelector("mark")!.firstChild!;
      fireEvent.change(byteField(), { target: { value: "0" } });
      window.getSelection()!.setBaseAndExtent(text, index, text, index + 1);
      fireEvent.click(mode);
      expect(byteField()).toHaveValue(String(start + BigInt(byte)));
      expect(pane.querySelector("[data-byte-target]")?.textContent).toBe(
        bytes[byte].toString(16),
      );
      const from = start + BigInt(byte),
        end = from + BigInt(length);
      expect(
        screen.getByText(`原文选区 [${from}, ${end}) · ${length} 字节`),
      ).toBeVisible();
      expect(screen.getByText("选区全在样本内")).toBeVisible();
      if (unit)
        expect(screen.getByText(`${unit} · 第 1/${length} 字节`)).toBeVisible();
      else expect(screen.queryByText(/ · 第 \d\/\d 字节/)).toBeNull();
      if (length === 1) {
        expect(
          screen.queryByRole("button", { name: /选区[首末]字节/ }),
        ).toBeNull();
      } else {
        fireEvent.click(screen.getByRole("button", { name: "选区末字节" }));
        expect(byteField()).toHaveValue(String(end - 1n));
        expect(
          screen.getByText(`${unit} · 第 ${length}/${length} 字节`),
        ).toBeVisible();
        expect(pane.querySelector("[data-byte-target]")?.textContent).toBe(
          bytes[byte + length - 1].toString(16),
        );
      }
      expect(pane).toHaveFocus();
      fireEvent.click(mode);
      expect(pane.textContent).toBe("a".repeat(28) + "���A�");
    }
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("includes an entire touched scalar and forgets the range on exit, page and sample changes", async () => {
    const bytes = [...new TextEncoder().encode("a🌐b")];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      selectedEnd: 6,
      sampleEnd: "6",
    }));
    const pane = screen.getByLabelText("日志原文");
    const mode = () => screen.getByRole("button", { name: "十六进制" });
    const label = "原文选区 [1, 5) · 4 字节";
    for (const i of [1, 2]) {
      const text = pane.querySelector("mark")!.firstChild!;
      window.getSelection()!.setBaseAndExtent(text, i, text, i + 1);
      fireEvent.click(mode());
      expect(byteField()).toHaveValue("1");
      expect(screen.getByText(label)).toBeVisible();
      locateByte("3");
      fireEvent.click(screen.getByRole("button", { name: "返回所选模式" }));
      fireEvent.click(screen.getByRole("button", { name: "查看所选原文" }));
      expect(screen.getByText(label)).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "选区末字节" }));
      expect(byteField()).toHaveValue("4");
      fireEvent.keyDown(pane, { key: "ArrowRight" });
      expect(byteField()).toHaveValue("5");
      expect(screen.queryByText(label)).toBeNull();
      fireEvent.keyDown(pane, { key: "ArrowLeft" });
      expect(byteField()).toHaveValue("4");
      expect(screen.queryByText(label)).toBeNull();
      fireEvent.click(mode());
    }
    for (const control of [/下一段/, /末个样本/]) {
      window
        .getSelection()!
        .selectAllChildren(screen.getByLabelText("日志原文"));
      fireEvent.click(mode());
      expect(screen.getByText("原文选区 [0, 6) · 6 字节")).toBeVisible();
      expect(screen.getByText("选区全在样本内")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: control }));
      await screen.findByLabelText("日志原文");
      locateByte("2");
      expect(screen.queryByText(/原文选区/)).toBeNull();
      expect(screen.queryByText("选区全在样本内")).toBeNull();
      fireEvent.click(mode());
    }
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd.startsWith("source_")),
    ).toHaveLength(3);
  });

  it("retires selected text before notice jumps without using it as the destination", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: [65, 32, 66, 255, 0xe2, 0x80, 0x8e, 254],
      invalidUtf8: 3,
      invalidUtf8Starts: [(1 << 3) | (1 << 7)],
      directionControl: { index: 4, codePoint: 0x200e },
      loggerSpan: { start: 0, end: 1 },
      messageSpan: { start: 2, end: 8 },
      selectedEnd: 8,
      sampleEnd: "8",
    }));
    const calls = invoke.mock.calls.length;
    const pane = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    const selection = window.getSelection()!;
    const clear = vi.spyOn(selection, "removeAllRanges");
    try {
      for (const [name, address] of [
        ["定位方向控制符", "4"],
        ["下一处无效 UTF-8", "7"],
        ["定位原始字节", ""],
      ] as const) {
        const button = screen.getByRole("button", { name });
        button.focus();
        selection.setBaseAndExtent(
          pane.querySelector("[data-message]")!.firstChild!,
          1,
          pane.querySelector("[data-logger]")!.firstChild!,
          0,
        );
        expect(selection.toString()).toBe("A B");
        clear.mockClear();
        fireEvent.click(button);
        // Focusing the heading alone can collapse this range in jsdom.
        expect(clear).toHaveBeenCalledOnce();
        expect(selection.isCollapsed).toBe(true);
        expect(pane).toHaveFocus();
        expect(pane.textContent).toBe("41 20 42 ff e2 80 8e fe");
        expect(pane.querySelector("[data-invalid-byte]")).toHaveTextContent(
          "ff",
        );
        expect(byteField()).toHaveValue(address);
        expect(screen.queryByText(/原文选区/)).toBeNull();
        if (address) {
          expect(fireEvent.keyDown(pane, { key: "ArrowLeft" })).toBe(false);
          expect(byteField()).toHaveValue(String(Number(address) - 1));
        } else {
          expect(pane.querySelector("[data-byte-target]")).toBeNull();
          expect(fireEvent.keyDown(pane, { key: "Escape" })).toBe(false);
          expect(resultRows("故障模式列表")[0]).toHaveFocus();
        }
        fireEvent.click(mode);
      }
      expect(invoke).toHaveBeenCalledTimes(calls);
    } finally {
      clear.mockRestore();
    }
  });

  it("does not clear unrelated or same-mode selections on byte jumps", async () => {
    await openScopedSample(() => ({
      ...evidence,
      bytes: [255],
      invalidUtf8: 0,
    }));
    const button = screen.getByRole("button", { name: "定位原始字节" });
    const mode = screen.getByRole("button", { name: "十六进制" });
    const pane = screen.getByLabelText("日志原文");
    const selection = window.getSelection()!;
    const clear = vi.spyOn(selection, "removeAllRanges");
    try {
      for (const kind of ["outside", "cross", "caret", "hex"]) {
        if (kind === "hex") fireEvent.click(mode);
        button.focus();
        if (kind === "outside") selection.selectAllChildren(mode);
        if (kind === "cross") selection.setBaseAndExtent(mode, 0, pane, 1);
        if (kind === "caret") selection.collapse(pane, 0);
        if (kind === "hex") selection.selectAllChildren(pane);
        clear.mockClear();
        fireEvent.click(button);
        expect(pane.textContent).toBe("ff");
        expect(clear).not.toHaveBeenCalled();
        fireEvent.click(mode);
      }
    } finally {
      clear.mockRestore();
      selection.removeAllRanges();
    }
  });

  it("keeps directed hex selections through local marker changes", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: [65, 66, 67, 68],
      sampleEnd: "4",
      selectedEnd: 4,
      loggerSpan: { start: 0, end: 1 },
      messageSpan: { start: 1, end: 4 },
    }));
    const calls = invoke.mock.calls.length;
    const pane = screen.getByLabelText("日志原文");
    const selection = window.getSelection()!;
    const marker = () =>
      pane.querySelector("[data-message] [data-byte-target]")!;
    const hex = "41 42 43 44";
    const check = (anchor: number, focus: number) => {
      expect(pane.textContent).toBe(hex);
      const prefix = document.createRange();
      prefix.selectNodeContents(pane);
      prefix.setEnd(selection.anchorNode!, selection.anchorOffset);
      expect(prefix.toString()).toBe(hex.slice(0, anchor));
      prefix.setEnd(selection.focusNode!, selection.focusOffset);
      expect(prefix.toString()).toBe(hex.slice(0, focus));
      expect(selection.toString()).toBe(
        hex.slice(Math.min(anchor, focus), Math.max(anchor, focus)),
      );
    };
    locateByte("1");
    // jsdom collapses a selection on every focus change. Keep focus in the
    // reader as the heading round trip would otherwise mask DOM mutations.
    const heading = screen.getByRole("heading", { name: "原文上下文" });
    const focus = vi
      .spyOn(heading, "focus")
      .mockImplementation(() => undefined);
    try {
      const logger = pane.querySelector("[data-logger]")!;
      const next = () => screen.getByRole("button", { name: "下一字节" });
      selection.setBaseAndExtent(marker().firstChild!, 1, logger, 0);
      check(4, 0);
      fireEvent.click(next());
      check(4, 0);
      expect(marker()).toHaveTextContent("43");
      expect(byteField()).toHaveValue("2");
      expect(pane).toHaveFocus();
      expect(fireEvent.keyDown(pane, { key: "ArrowRight" })).toBe(true);
      expect(fireEvent.keyDown(pane, { key: "Escape" })).toBe(true);
      check(4, 0);

      const home = screen.getByRole("button", { name: "回到样本" });
      home.focus();
      selection.setBaseAndExtent(marker(), 0, pane, pane.childNodes.length);
      fireEvent.click(home);
      check(6, hex.length);
      expect(home).toHaveFocus();
      expect(pane.querySelector("[data-byte-target]")).toBeNull();

      pane.focus();
      fireEvent.change(byteField(), { target: { value: "2" } });
      const message = pane.querySelector("[data-message]")!.firstChild!;
      selection.setBaseAndExtent(message, 2, message, 3);
      fireEvent.click(screen.getByRole("button", { name: "定位字节" }));
      check(5, 6); // Just the separator before 43.
      const digits = marker().firstChild!;
      selection.setBaseAndExtent(digits, 2, digits, 1);
      fireEvent.click(screen.getByRole("button", { name: "上一字节" }));
      check(8, 7);
      expect(marker()).toHaveTextContent("42");
      selection.selectAllChildren(logger);
      fireEvent.click(next());
      check(0, 2);
      expect(marker()).toHaveTextContent("43");
    } finally {
      focus.mockRestore();
      selection.removeAllRanges();
    }
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it.each([false, true])(
    "retires a hex selection across annotations on text return (marked %s)",
    async (marked) => {
      const invoke = await openScopedSample(() => ({
        ...evidence,
        bytes: [32, 65, 32, 66],
        sampleEnd: "4",
        selectedEnd: 4,
        loggerSpan: { start: 1, end: 2 },
        messageSpan: { start: 3, end: 4 },
      }));
      const calls = invoke.mock.calls.length;
      const pane = screen.getByLabelText("日志原文");
      const mode = screen.getByRole("button", { name: "十六进制" });
      if (marked) locateByte("0");
      else fireEvent.click(mode);
      pane.focus();
      const selection = window.getSelection()!;
      const logger = pane.querySelector("[data-logger]")!;
      const message = pane.querySelector("[data-message]")!;
      const select = () =>
        selection.setBaseAndExtent(
          marked ? message : logger,
          marked ? 1 : 0,
          marked ? logger : message,
          marked ? 0 : 1,
        );
      select();
      expect(fireEvent.copy(pane)).toBe(true);
      expect(fireEvent.keyDown(pane, { key: "ArrowRight" })).toBe(true);
      expect(fireEvent.keyDown(pane, { key: "Escape" })).toBe(true);
      expect(selection.toString()).toBe("41 20 42");
      mode.focus();
      // WebView2 retains the selection on the way to the mode button.
      select();
      fireEvent.click(mode);
      expect(selection.isCollapsed).toBe(true);
      expect(mode).toHaveFocus();
      expect(pane.textContent).toBe(" A B");
      expect(byteField()).toHaveValue("");
      expect(fireEvent.keyDown(mode, { key: "Escape" })).toBe(false);
      expect(resultRows("故障模式列表")[0]).toHaveFocus();
      fireEvent.click(mode);
      expect(pane.textContent).toBe("20 41 20 42");
      expect(pane.querySelector("[data-byte-target]")).toBeNull();
      fireEvent.click(mode);
      selection.selectAllChildren(pane.querySelector("[data-message]")!);
      fireEvent.click(mode);
      expect(byteField()).toHaveValue("3");
      expect(invoke).toHaveBeenCalledTimes(calls);
    },
  );

  it("leaves unrelated, collapsed and multiple ranges alone on marker removal and text return", async () => {
    await openScopedSample(() => evidence);
    const pane = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    const home = screen.getByRole("button", { name: "回到样本" });
    const selection = window.getSelection()!;
    const clear = vi.spyOn(selection, "removeAllRanges");
    const set = vi.spyOn(selection, "setBaseAndExtent");
    const count = vi.spyOn(selection, "rangeCount", "get");
    try {
      for (const kind of ["outside", "cross", "caret", "multiple"]) {
        locateByte("0");
        const select = () => {
          if (kind === "outside") selection.selectAllChildren(mode);
          if (kind === "cross") selection.setBaseAndExtent(mode, 0, pane, 1);
          if (kind === "caret") selection.collapse(pane, 0);
          if (kind === "multiple") {
            selection.selectAllChildren(pane);
            count.mockReturnValue(2); // jsdom supports only one range.
          }
        };
        select();
        set.mockClear();
        fireEvent.click(home);
        expect(pane.querySelector("[data-byte-target]")).toBeNull();
        expect(set).not.toHaveBeenCalled();
        select();
        fireEvent.click(mode);
        expect(pane.textContent).toBe("A");
        expect(clear).not.toHaveBeenCalled();
      }
    } finally {
      count.mockRestore();
      set.mockRestore();
      clear.mockRestore();
      selection.removeAllRanges();
    }
  });

  it("ignores empty and cross-boundary selections and retires selections with their page or sample", async () => {
    const invoke = await openScopedSample(({ page }) => ({
      ...evidence,
      bytes: [page ? 66 : 65],
    }));
    const pane = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    const selection = window.getSelection()!;
    for (const part of ["empty", "outside", "cross"]) {
      pane.focus();
      if (part === "empty") selection.collapse(pane, 0);
      if (part === "outside") selection.selectAllChildren(mode);
      if (part === "cross") selection.setBaseAndExtent(mode, 0, pane, 1);
      expect(fireEvent.keyDown(pane, { key: "Enter", ctrlKey: true })).toBe(
        true,
      );
      fireEvent.click(mode);
      expect(pane.textContent).toBe("41");
      expect(byteField()).toHaveValue("");
      fireEvent.click(mode);
    }
    selection.selectAllChildren(pane);
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    const next = await screen.findByLabelText("日志原文");
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(next.textContent).toBe("42");
    expect(byteField()).toHaveValue("");
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(2);
    locateByte("0");
    selection.selectAllChildren(next.querySelector("[data-byte-target]")!);
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    expect((await screen.findByLabelText("日志原文")).textContent).toBe("41");
    expect(selection.isCollapsed).toBe(true);
    expect(byteField()).toHaveValue("");
  });

  it("reveals the confirmed byte in decoded text across annotations, malformed input and surrogate pairs", async () => {
    const base = 9007199254740993n;
    const bytes = [
      ...new TextEncoder().encode("\ufeffA界🌐"),
      0xe2,
      0x82,
      13,
      10,
      ...new TextEncoder().encode("AB \ufffd"),
      0xf0,
      0x9f,
    ];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      start: String(base),
      previous: true,
      bytes,
      sampleStart: String(base + 3n),
      sampleEnd: String(base + 17n),
      selectedStart: 3,
      selectedEnd: 17,
      invalidUtf8: 11,
      invalidUtf8Starts: [(1 << 11) | (1 << 21)],
      messageSpan: { start: 4, end: 13 },
      classSpans: [{ kind: "primary", start: 15, end: 17 }],
    }));
    const before = invoke.mock.calls.length;
    const source = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    expectFreshEnter(mode);
    const create = document.createRange.bind(document);
    const measured: [string, number][] = [];
    const ranges = vi.spyOn(document, "createRange").mockImplementation(() => {
      const range = create();
      range.getBoundingClientRect = () => {
        const prefix = create();
        prefix.selectNodeContents(source);
        prefix.setEnd(range.startContainer, range.startOffset);
        measured.push([range.toString(), prefix.toString().length]);
        return new DOMRect(0, 200, 10, 16);
      };
      return range;
    });
    try {
      for (const [offset, character, index] of [
        [0, "\ufeff", 0],
        [4, "界", 2],
        [6, "界", 2],
        [7, "🌐", 3],
        [8, "🌐", 3],
        [10, "🌐", 3],
        [12, "\ufffd", 5],
        [14, "\n", 7],
        [15, "A", 8],
        [19, "\ufffd", 11],
        [22, "\ufffd", 12],
      ] as const) {
        locateByte(String(base + BigInt(offset)));
        fireEvent.change(byteField(), { target: { value: "7" } });
        mode.focus();
        source.scrollTop = 0;
        fireEvent.click(mode);
        expect(measured.splice(0)).toEqual([[character, index]]);
        expect(source.scrollTop).toBeGreaterThan(0);
        expect(mode).toHaveFocus();
        expect(byteField()).toHaveValue("");
        expect(source.querySelector("[data-byte-target]")).toBeNull();
        expect(source.textContent).toBe("\ufeffA界🌐�\r\nAB ��");
      }
      fireEvent.click(mode);
      source.scrollTop = 41;
      fireEvent.click(mode);
      expect(measured).toEqual([]);
      expect(source.scrollTop).toBe(41);
      expect(invoke).toHaveBeenCalledTimes(before);
    } finally {
      ranges.mockRestore();
    }
  });

  it("wraps trailing source whitespace only in text and preserves its selection bytes", async () => {
    const message = "🌐" + " \t".repeat(150);
    const text = message + "\r\n";
    const bytes = [...new TextEncoder().encode(text)];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      continuesNextLine: false,
      sampleEnd: String(bytes.length),
      selectedEnd: bytes.length,
      messageSpan: { start: 0, end: bytes.length - 2 },
    }));
    const pane = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    const tail = pane.querySelector("[data-message]")!.lastChild!;
    expect(pane).toHaveStyle({ whiteSpace: "break-spaces" });
    invoke.mockClear();
    pane.focus();
    const end = message.length;
    window.getSelection()!.setBaseAndExtent(tail, end - 2, tail, end);
    fireEvent.keyDown(pane, { key: "Enter", ctrlKey: true });
    expect(byteField()).toHaveValue("302");
    expect(screen.getByText("原文选区 [302, 304) · 2 字节")).toBeVisible();
    expect(pane).toHaveStyle({ whiteSpace: "pre-wrap" });
    expect(pane.textContent).toMatch(/20 09 0d 0a$/);
    mode.focus();
    fireEvent.click(mode);
    expect(pane).toHaveStyle({ whiteSpace: "break-spaces" });
    expect(pane.textContent).toBe(text);
    expect(pane.querySelector("[data-message]")?.textContent).toBe(message);
    expect(mode).toHaveFocus();
    expect(byteField()).toHaveValue("");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("returns from either CRLF byte to the same rendered line without changing the selected byte", async () => {
    const start = 9007199254740995n;
    const tail = "\r\n\r\n\r\n\rZ\n\r";
    const bytes = [0xe2, 0x82, ...new TextEncoder().encode("🌐界" + tail)];
    const invoke = await openScopedSample(() => ({
      ...evidence,
      start: String(start),
      previous: true,
      bytes,
      invalidUtf8: 0,
      sampleStart: String(start),
      sampleEnd: String(start + BigInt(bytes.length)),
      selectedEnd: bytes.length,
      messageSpan: { start: 2, end: 9 },
    }));
    const before = invoke.mock.calls.length;
    const pane = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    const create = document.createRange.bind(document);
    const measured: number[] = [];
    const ranges = vi.spyOn(document, "createRange").mockImplementation(() => {
      const range = create();
      range.getBoundingClientRect = () => {
        expect(range.startContainer.textContent).toBe(tail);
        expect(range.endOffset).toBe(range.startOffset + 1);
        measured.push(range.startOffset);
        return new DOMRect(0, 200, 0, 15);
      };
      return range;
    });
    try {
      // The last CR has no local successor. The CR before Z is content.
      const destinations = [1, 1, 3, 3, 5, 5, 6, 7, 8, 9];
      for (const [i, destination] of destinations.entries()) {
        const node = pane.querySelector("mark")!.lastChild!;
        const address = start + BigInt(9 + i);
        pane.focus();
        window.getSelection()!.setBaseAndExtent(node, i, node, i + 1);
        fireEvent.keyDown(pane, { key: "Enter", ctrlKey: true });
        expect(byteField()).toHaveValue(String(address));
        expect(
          screen.getByText(`原文选区 [${address}, ${address + 1n}) · 1 字节`),
        ).toBeVisible();
        expect(pane.querySelector("[data-byte-target]")).toHaveTextContent(
          bytes[9 + i].toString(16).padStart(2, "0"),
        );
        if (i === tail.length - 1)
          expect(byteLine()).toHaveTextContent("单独 CR · 行内内容");
        mode.focus();
        fireEvent.click(mode);
        expect(measured.splice(0)).toEqual([destination]);
        expect(pane.textContent).toBe("�🌐界" + tail);
        expect(pane.querySelector("[data-message]")).toHaveTextContent("🌐界");
        expect(mode).toHaveFocus();
        expect(byteField()).toHaveValue("");
        expect(pane.querySelector("[data-byte-target]")).toBeNull();
        expect(byteLine()).toBeNull();
      }
      expect(invoke).toHaveBeenCalledTimes(before);
    } finally {
      ranges.mockRestore();
    }
  });

  it("reveals a decoded line below the window only when the mode switch has a byte target", async () => {
    const invoke = await openScopedSample(() => evidence);
    const before = invoke.mock.calls.length;
    const source = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    locateByte("0");
    mode.focus();
    const bottom = window.innerHeight;
    vi.spyOn(source, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, bottom + 60, 500, 100),
    );
    const range = document.createRange();
    range.getBoundingClientRect = () => new DOMRect(0, bottom + 80, 10, 20);
    const create = vi.spyOn(document, "createRange").mockReturnValue(range);
    const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    try {
      fireEvent.click(mode);
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.calls[0][1]).toBeGreaterThanOrEqual(100);
      expect(mode).toHaveFocus();
      fireEvent.click(mode);
      fireEvent.click(mode);
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledTimes(1);
      expect(invoke).toHaveBeenCalledTimes(before);
    } finally {
      create.mockRestore();
      scroll.mockRestore();
    }
  });

  it("steps over a maximal hex page without revisiting unrelated raw bytes", async () => {
    const raw = [65, 255, ...Array(8192).fill(66), 10];
    const seen = new Set<number>();
    const bytes = new Proxy(raw, {
      get(array, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) seen.add(Number(key));
        return Reflect.get(array, key, receiver);
      },
    });
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes,
      continuesNextLine: false,
      sampleEnd: "8195",
      sampleEndPage: 1,
      selectedEnd: raw.length,
      invalidUtf8: 1,
      messageSpan: { start: 1, end: 3 },
    }));
    const before = invoke.mock.calls.length;
    const source = screen.getByLabelText("日志原文");
    const original = "A�" + "B".repeat(8192) + "\n";
    const hex = "41 ff " + "42 ".repeat(8192) + "0a";
    expect(source.textContent).toBe(original);
    seen.clear();
    locateByte("1");
    expect(seen.size).toBe(raw.length);
    expect(source.textContent).toBe(hex);
    expect(
      source.querySelector(
        "[data-message] [data-invalid-byte][data-byte-target]",
      ),
    ).toHaveTextContent("ff");
    seen.clear();
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(source.querySelector("[data-message]")?.textContent).toBe("ff 42");
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("42");
    fireEvent.keyDown(source, { key: "ArrowLeft" });
    locateByte("0");
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("41");
    expect(seen).toEqual(new Set([0, 1, 2]));
    seen.clear();
    locateByte("8194");
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("0a");
    expect(byteLine()).toHaveTextContent("单独 LF · 行尾");
    expect(source.querySelector("mark")?.textContent).toBe(hex);
    expect(source.textContent).toBe(hex);
    // The LF needs exactly its left neighbor. The invalid marker stays put.
    expect(seen).toEqual(new Set([1, 8193, 8194]));
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(source.textContent).toBe(original);
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("formats the same offsets from a replacement session using only its own bytes", async () => {
    let id = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, id: String(++id) };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page")
        return {
          ...evidence,
          bytes: args.id === "1" ? [0, 1, 10] : [65, 66, 10],
          continuesNextLine: false,
          sampleEnd: "3",
          selectedEnd: 3,
        };
    });
    render(<App />);
    for (const expected of ["00 01 0a", "41 42 0a"]) {
      const previous = screen.queryByLabelText("日志原文");
      openFile();
      if (previous)
        await waitFor(() => expect(previous).not.toBeInTheDocument());
      fireEvent.click(
        await screen.findByRole("button", { name: /orders.Service/ }),
      );
      const pane = await screen.findByLabelText("日志原文");
      locateByte("1");
      expect(pane.textContent).toBe(expected);
      expect(pane.querySelector("[data-byte-target]")?.textContent).toBe(
        expected.slice(3, 5),
      );
    }
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(2);
  });

  it("steps from the confirmed byte without reading, interfering with selection or following drafts", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: [13, 10, 0],
      sampleEnd: "2",
      selectedEnd: 2,
    }));
    const source = screen.getByLabelText("日志原文");
    const calls = invoke.mock.calls.length;
    const next = () => screen.getByRole("button", { name: "下一字节" });
    const previous = () => screen.getByRole("button", { name: "上一字节" });
    const right = { key: "ArrowRight" };
    source.focus();
    expect(fireEvent.keyDown(source, right)).toBe(true);
    expect(screen.queryByRole("button", { name: "下一字节" })).toBeNull();
    locateByte("0");
    expect(source).toHaveFocus();
    expect(previous()).toBeDisabled();
    fireEvent.keyDown(source, { key: "ArrowLeft" });
    for (const modifier of [
      "ctrlKey",
      "altKey",
      "shiftKey",
      "metaKey",
      "isComposing",
    ]) {
      expect(fireEvent.keyDown(source, { ...right, [modifier]: true })).toBe(
        true,
      );
    }
    fireEvent.keyDown(source, { ...right, repeat: true });
    const selected = window.getSelection()!;
    selected.selectAllChildren(source);
    expect(fireEvent.keyDown(source, right)).toBe(true);
    expect(selected.toString()).toBe("0d 0a 00");
    selected.removeAllRanges();
    expect(byteField()).toHaveValue("0");
    fireEvent.keyDown(source, right);
    expect(byteField()).toHaveValue("1");
    expect(screen.getByText("0x0a · 十进制 10 · LF（换行）")).toBeVisible();
    fireEvent.change(byteField(), { target: { value: "0" } });
    expect(byteLine()).toHaveTextContent("CRLF 行尾 · 第 2/2 字节");
    locateByte("01");
    expect(byteLine()).toHaveTextContent("CRLF 行尾 · 第 2/2 字节");
    expect(fireEvent.keyDown(byteField(), right)).toBe(true);
    fireEvent.click(next());
    expect(byteField()).toHaveValue("2");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("字节 2 · 样本外")).toBeVisible();
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("00");
    expect(byteLine()).toBeNull();
    fireEvent.click(previous());
    expect(source).toHaveFocus();
    expect(byteField()).toHaveValue("1");
    expect(invoke).toHaveBeenCalledTimes(calls);
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(source).not.toHaveAttribute("aria-keyshortcuts");
    expect(screen.queryByRole("button", { name: "上一字节" })).toBeNull();
  });

  it("disables both steps for a single file byte", async () => {
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, bytes: "1" };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page")
        return { ...evidence, next: false, continuesNextLine: false };
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByText("orders.Service"));
    const source = await screen.findByLabelText("日志原文");
    const calls = invoke.mock.calls.length;
    for (const name of ["样本前一字节", "样本后一字节"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
    expect(byteField()).toHaveValue("");
    locateByte("0");
    expect(screen.getByRole("button", { name: "上一字节" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "下一字节" })).toBeDisabled();
    fireEvent.keyDown(source, { key: "ArrowLeft" });
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(byteField()).toHaveValue("0");
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it("uses the exclusive sample end even on a repeated jump with an invalid draft", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      sampleEnd: "2",
      selectedEnd: 2,
      bytes: [13, 10, 255, 66],
      invalidUtf8: 2,
    }));
    const calls = invoke.mock.calls.length;
    const source = screen.getByLabelText("日志原文");
    const before = screen.getByRole("button", { name: "样本前一字节" });
    expect(before).toBeDisabled();
    expect(before).toHaveAttribute("title", "样本始于文件开头");
    for (const draft of ["3", "02"]) {
      if (draft === "02") {
        locateByte(draft);
        expect(screen.getByRole("alert")).toBeVisible();
      } else {
        fireEvent.change(byteField(), { target: { value: draft } });
      }
      const after = screen.getByRole("button", { name: "样本后一字节" });
      expect(after).toHaveAttribute("title", "定位到字节 2");
      fireEvent.click(after);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(byteField()).toHaveValue("2");
      expect(screen.getByText("字节 2 · 样本外")).toBeVisible();
      expect(source).toHaveFocus();
      expect(
        source.querySelector("[data-byte-target][data-invalid-byte]"),
      ).toHaveTextContent("ff");
    }
    fireEvent.keyDown(source, { key: "ArrowLeft" });
    expect(screen.getByText("字节 1 · 样本内")).toBeVisible();
    expect(source.querySelector("mark [data-byte-target]")).toHaveTextContent(
      "0a",
    );
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it("jumps to both sides of an exact multi-page sample and drops retired context", async () => {
    const start = 9007199254740995n;
    const end = start + 8194n;
    const sample = {
      ...evidence,
      start: String(start),
      sampleStart: String(start),
      sampleEnd: String(end),
      bytes: Array(8192).fill(65),
      selectedEnd: 8192,
      sampleEndPage: 1,
      previous: true,
    };
    const context = {
      page: -1,
      evidence: {
        ...sample,
        start: String(start - 8192n),
        bytes: [...Array(8191).fill(66), 10],
        continuesNextLine: false,
        selectedStart: 8192,
      },
    };
    const last = {
      ...evidence,
      start: "18446744073709551614",
      sampleStart: "18446744073709551614",
      sampleEnd: "18446744073709551615",
      previous: true,
      next: false,
      continuesNextLine: false,
    };
    let attempts = 0;
    const retry = deferred<void>();
    const retired = deferred<void>();
    const invoke = await openScopedSample(
      (args) => (args.sample === "first" ? sample : last),
      async ({ offset }) => {
        if (offset === String(end))
          return {
            page: 1,
            evidence: {
              ...sample,
              start: String(end - 2n),
              bytes: [13, 10, 67],
              selectedEnd: 2,
            },
          };
        if (++attempts === 1) throw temporary;
        await (attempts === 2 ? retry : retired).promise;
        return context;
      },
    );
    const before = () => screen.getByRole("button", { name: "样本前一字节" });
    const after = () => screen.getByRole("button", { name: "样本后一字节" });
    expect(before()).toHaveAttribute("title", `定位到字节 ${start - 1n}`);
    fireEvent.click(before());
    const failed = await screen.findByRole("button", { name: "重试读取原文" });
    expect(failed).toHaveFocus();
    expect(screen.queryByRole("button", { name: "样本后一字节" })).toBeNull();
    fireEvent.click(failed);
    const switchSample = screen.getByRole("button", { name: "末个样本" });
    switchSample.focus();
    await act(async () => retry.resolve());
    expect(switchSample).toHaveFocus();
    expect(screen.getByText(`字节 ${start - 1n} · 样本外`)).toBeVisible();
    expect(
      screen.getByLabelText("日志原文").querySelector("[data-byte-target]"),
    ).toHaveTextContent("0a");
    expect(after()).toHaveAttribute("title", `定位到字节 ${end}`);
    fireEvent.click(after());
    const tail = await screen.findByLabelText("日志原文");
    expect(tail).toHaveFocus();
    expect(tail.textContent).toBe("0d 0a 43");
    expect(tail.querySelector("[data-byte-target]")).toHaveTextContent("43");
    expect(screen.getByText(`字节 ${end} · 样本外`)).toBeVisible();
    fireEvent.click(before());
    expect(screen.queryByRole("button", { name: "样本前一字节" })).toBeNull();
    fireEvent.click(switchSample);
    await screen.findByLabelText("日志原文");
    await act(async () => retired.resolve());
    expect(after()).toBeDisabled();
    expect(after()).toHaveAttribute("title", "样本止于文件末尾");
    expect(before()).toHaveAttribute(
      "title",
      "定位到字节 18446744073709551613",
    );
    expect(byteField()).toHaveValue("");
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_at_byte"),
    ).toEqual(
      [start - 1n, start - 1n, end, start - 1n].map((offset) => [
        "source_at_byte",
        { id: doc.id, index: 0, sample: "first", offset: String(offset) },
      ]),
    );
  });

  it("retries the exact adjacent byte across an adjusted boundary and retires a late step", async () => {
    const start = 9007199254740993n;
    const edge = start + 8191n;
    const page = {
      ...evidence,
      start: String(start),
      previous: true,
      sampleStart: String(start),
      sampleEnd: String(edge + 3n),
      bytes: Array(8191).fill(65),
      selectedEnd: 8191,
      sampleEndPage: 1,
    };
    const second = {
      page: 1,
      evidence: {
        ...page,
        start: String(edge),
        bytes: [0xe7, 0x95, 0x8c],
        selectedEnd: 3,
        previous: true,
      },
    };
    const incoming = deferred<void>(),
      late = deferred<void>();
    let reads = 0;
    const invoke = await openScopedSample(
      ({ sample }) => (sample === "first" ? page : evidence),
      async ({ offset }) => {
        if (offset === String(edge - 1n)) return { page: 0, evidence: page };
        if (++reads === 1) throw temporary;
        await (reads === 2 ? incoming : late).promise;
        return second;
      },
    );
    locateByte(String(edge - 1n));
    const step = (key: string) =>
      fireEvent.keyDown(screen.getByLabelText("日志原文"), { key });
    step("ArrowRight");
    expect(screen.queryByLabelText("文件字节偏移")).toBeNull();
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    expect(retry).toHaveFocus();
    expect(screen.queryByRole("button", { name: "下一字节" })).toBeNull();
    fireEvent.click(retry);
    const last = screen.getByRole("button", { name: "末个样本" });
    last.focus();
    await act(async () => incoming.resolve());
    expect(last).toHaveFocus();
    expect(byteField()).toHaveValue(String(edge));
    const source = screen.getByLabelText("日志原文");
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("e7");
    expect(screen.getByText("U+754C · 第 1/3 字节")).toBeVisible();
    source.focus();
    step("ArrowRight");
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("95");
    expect(screen.getByText("U+754C · 第 2/3 字节")).toBeVisible();
    step("ArrowLeft");
    step("ArrowLeft");
    expect(screen.queryByText(/U\+754C/)).toBeNull();
    expect(await screen.findByLabelText("文件字节偏移")).toHaveValue(
      String(edge - 1n),
    );
    expect(screen.getByLabelText("日志原文")).toHaveFocus();
    step("ArrowRight");
    fireEvent.click(last);
    await screen.findByLabelText("日志原文");
    await act(async () => late.resolve());
    expect(byteField()).toHaveValue("");
    expect(screen.queryByText(/U\+754C/)).toBeNull();
    expect(screen.queryByRole("button", { name: "上一字节" })).toBeNull();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_at_byte")
        .map(([, args]) => args.offset),
    ).toEqual([edge, edge, edge - 1n, edge].map(String));
  });

  it("rejects malformed byte replies until an explicit retry confirms the exact offset", async () => {
    const size = 18446744073709551615n;
    const offset = String(size - 2n);
    const start = String(size - 3n);
    const page = 2 ** 51 - 2;
    const first = {
      ...evidence,
      start: "8191",
      sampleStart: "8191",
      sampleEnd: "8192",
      sampleMinute: minute(60),
      sampleMinuteCount: "1",
      sampleTime: "1970-01-01 00:01:12.010",
      previous: true,
    };
    const located = (
      start: string,
      bytes: unknown,
      invalidUtf8: number | null = null,
    ) => ({
      page,
      evidence: {
        ...first,
        start,
        bytes,
        invalidUtf8,
        next: false,
        continuesNextLine: false,
        selectedEnd: 0,
      },
    });
    const valid = located(
      String(size - 8195n),
      [0xf0, 0x9f, 0x98, 0x80, ...Array(8188).fill(65), 0, 66, 255],
      8194,
    );
    let reply = deferred<unknown>();
    const invoke = await openScopedSample(
      () => first,
      () => reply.promise,
    );
    const request = [
      "source_at_byte",
      { id: doc.id, index: group.index, sample: "first", offset },
    ];
    invoke.mockClear();
    locateByte(offset);
    const reveal = trackScroll();
    for (const invalid of [
      null,
      { page },
      { ...valid, page: Number.MAX_SAFE_INTEGER + 1 },
      { page, evidence: { start: offset, bytes: [65] } },
      { page, evidence: { ...valid.evidence, sampleEnd: "8191" } },
      { page, evidence: { ...valid.evidence, classSpans: [null] } },
      { page, evidence: { ...valid.evidence, invalidUtf8: 8195 } },
      { page, evidence: { ...valid.evidence, selectedEnd: 1 } },
      { page, evidence: { ...valid.evidence, sampleMinute: minute(0) } },
      { page, evidence: { ...valid.evidence, sampleMinuteCount: "0" } },
      {
        page,
        evidence: {
          ...valid.evidence,
          messageSpan: { start: 0, end: 1 },
        },
      },
      {
        page: -1,
        evidence: {
          ...first,
          start: offset,
          sampleStart: String(size - 1n),
          sampleEnd: String(size),
          selectedEnd: 0, // Before the sample, both indices must be at page end.
        },
      },
      located(start, [65]), // The requested byte is the exclusive end.
      located(String(size - 1n), [65]),
      located("0" + start, [65, 66]),
      located(offset, [65, 66, 67]), // Extends beyond EOF.
      located(offset, null),
      located(offset, []),
      located(offset, [65, 256]),
      located(start, ["65", 66]),
      located(offset, [-1]),
      located(offset, [0.5]),
      located(String(size - 8196n), Array(8196).fill(65)),
    ]) {
      reveal.mockClear();
      await act(async () => reply.resolve(invalid));
      expect(screen.queryByText("正在读取原文…")).toBeNull();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(screen.queryByLabelText("全文件样本时间")).toBeNull();
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("未能确认目标字节所在的原文段，请重试。");
      const retry = within(alert).getByRole("button", { name: "重试读取原文" });
      expect(retry).toHaveFocus();
      expect(reveal.mock.contexts[0]).toBe(alert);
      expect(reveal).toHaveBeenCalledExactlyOnceWith({
        block: "nearest",
        inline: "nearest",
      });
      expect(invoke.mock.calls).toEqual([request]);
      invoke.mockClear();
      reply = deferred<unknown>();
      fireEvent.click(retry);
    }
    await act(async () => reply.resolve(valid));
    expect(invoke.mock.calls).toEqual([request]);
    expect(byteField()).toHaveValue(offset);
    const pane = screen.getByLabelText("日志原文");
    expect(pane).toHaveFocus();
    expect(pane.textContent).toBe(
      "f0 9f 98 80 " + "41 ".repeat(8188) + "00 42 ff",
    );
    expect(pane.querySelector("[data-byte-target]")).toHaveTextContent("42");
    expect(pane.querySelector("mark")?.textContent).toBe("");
    expect(screen.getByText(`字节 ${offset} · 样本外`)).toBeVisible();
    expectSampleDestination(
      "样本分钟 1970-01-01 00:01 · 日志本地时间 · 此模式 1 次",
      "属于当前分钟",
    );
    expect(resultRows("故障模式列表")[0]).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("ignores a malformed byte reply after switching samples", async () => {
    const late = deferred<unknown>();
    const invoke = await openScopedSample(
      ({ sample }) =>
        sample === "first" ? evidence : { ...evidence, bytes: [66] },
      () => late.promise,
      {
        ...group,
        messageRange: { start: "8192", end: "8193", truncated: false },
      },
    );
    jumpMessage("开头");
    expect(invoke).toHaveBeenLastCalledWith("source_at_byte", {
      id: doc.id,
      index: group.index,
      sample: "first",
      offset: "8192",
    });
    const last = screen.getByRole("button", { name: "末个样本" });
    last.focus();
    fireEvent.click(last);
    const pane = await screen.findByLabelText("日志原文");
    await act(async () => late.resolve({ page: 0, evidence }));
    expect(last).toHaveFocus();
    expect(last).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("日志原文")).toBe(pane);
    expect(pane.textContent).toBe("B");
  });

  it("retries the exact last byte and continues paging without stale targets or late focus changes", async () => {
    const offset = "18446744073709551614";
    const last = {
      ...evidence,
      start: "16381",
      sampleStart: "16381",
      sampleEnd: "16382",
      previous: true,
    };
    const end = {
      page: 2 ** 51 - 2,
      evidence: {
        ...last,
        start: "18446744073709551613",
        bytes: [66, 67],
        selectedEnd: 0,
        next: false,
        continuesNextLine: false,
      },
    };
    const incoming = deferred<unknown>(),
      retired = deferred<unknown>();
    let attempts = 0;
    const invoke = await openScopedSample(
      ({ sample, page }) => {
        if (sample === "first") return evidence;
        return page
          ? { ...last, start: "18446744073709543421", selectedEnd: 0 }
          : last;
      },
      () => {
        if (++attempts === 1) throw temporary;
        return attempts === 2 ? incoming.promise : retired.promise;
      },
    );
    const first = screen.getByRole("button", { name: "首个样本" });
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    await screen.findByLabelText("日志原文");
    locateByte(offset);
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    fireEvent.click(
      await screen.findByRole("button", { name: "重试读取原文" }),
    );
    first.focus();
    await act(async () => incoming.resolve(end));
    const source = await screen.findByLabelText("日志原文");
    expect(first).toHaveFocus();
    expect(source.textContent).toBe("42 43");
    expect(source.querySelector("[data-byte-target]")?.textContent).toBe("43");
    expect(screen.getByText(`字节 ${offset} · 样本外`)).toBeVisible();
    expect(screen.getByText("0x43 · 十进制 67 · ASCII “C”")).toBeVisible();
    expect(screen.getByRole("button", { name: "下一字节" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "上一字节" }));
    expect(byteField()).toHaveValue(end.evidence.start);
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(byteField()).toHaveValue(offset);
    locateByte(end.evidence.start);
    expect(screen.getByText("0x42 · 十进制 66 · ASCII “B”")).toBeVisible();
    expect(source.querySelector("[data-byte-target]")?.textContent).toBe("42");
    expect(source).toHaveFocus();
    const request = { id: doc.id, index: 0, sample: "last", offset };
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_at_byte")
        .map(([, a]) => a),
    ).toEqual([request, request]);
    fireEvent.click(screen.getByRole("button", { name: /上一段/ }));
    expect(
      (await screen.findByLabelText("日志原文")).querySelector(
        "[data-byte-target]",
      ),
    ).toBeNull();
    locateByte(offset);
    expect(attempts).toBe(3);
    fireEvent.click(first);
    await screen.findByLabelText("日志原文");
    await act(async () => retired.resolve(end));
    expect(
      screen.getByLabelText("日志原文").querySelector("[data-byte-target]"),
    ).toBeNull();
    expect(byteField()).toHaveValue("");
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_page")
        .map(([, a]) => a.page),
    ).toEqual([0, 0, end.page - 1, 0]);
  });

  it("distinguishes reverse-ordered global samples within the same local second", async () => {
    await openScopedSample(({ sample }) => ({
      ...evidence,
      sampleMinute: minute(60),
      sampleMinuteCount: "2",
      sampleTime: "1970-01-01 00:01:00." + (sample === "first" ? "999" : "005"),
    }));
    for (const [button, fraction] of [
      ["末个样本", "005"],
      ["首个样本", "999"],
    ]) {
      fireEvent.click(screen.getByRole("button", { name: button }));
      const cue = await screen.findByLabelText("全文件样本时间");
      expect(cue).toHaveTextContent(
        `样本时间 1970-01-01 00:01:00.${fraction} 日志本地时间`,
      );
      expect(cue).toHaveTextContent("样本分钟 1970-01-01 00:01 · 日志本地时间");
      expect(cue).toHaveTextContent("属于当前分钟");
      expect(cue).not.toHaveTextContent(/样本分钟[早晚]/);
      expectSampleDestination(
        "样本分钟 1970-01-01 00:01 · 日志本地时间 · 此模式 2 次",
        "属于当前分钟",
      );
      expect(cue).not.toHaveTextContent("UTC");
    }
  });

  it("keeps the exact sample minute count on a byte jump outside the sample", async () => {
    const timed = {
      ...evidence,
      sampleMinute: minute(120),
      sampleMinuteCount: "9007199254740993",
      sampleTime: "1970-01-01 00:02:00.003",
    };
    const invoke = await openScopedSample(
      () => timed,
      () => ({
        page: 1,
        evidence: { ...timed, start: "1", selectedEnd: 0, previous: true },
      }),
    );
    const check = () =>
      expectSampleDestination(
        "样本分钟 1970-01-01 00:02 · 日志本地时间 · 此模式 9,007,199,254,740,993 次",
        "不在当前分钟（1970-01-01 00:01 日志本地时间）· 样本分钟晚 1 分钟",
      );
    check();
    const before = invoke.mock.calls.length;
    locateByte("1");
    expect(await screen.findByText("样本之后")).toBeVisible();
    expect(screen.getByLabelText("日志原文")).toHaveFocus();
    check();
    expect(invoke.mock.calls.slice(before).map(([cmd]) => cmd)).toEqual([
      "source_at_byte",
    ]);
  });

  it("labels both physical line continuations outside the original bytes after an absolute jump", async () => {
    const at = 9007199254740993n;
    const invoke = await openScopedSample(
      () => ({ ...evidence, bytes: [65, 10], continuesNextLine: false }),
      () => ({
        page: 2 ** 40,
        evidence: {
          ...evidence,
          start: String(at - 1n),
          bytes: [10, 65, 13],
          selectedEnd: 0,
          previous: true,
          continuesPreviousLine: true,
          continuesNextLine: true,
        },
      }),
    );
    expect(screen.queryByText(/接续上一段|延续到下一段/)).toBeNull();
    locateByte(String(at));
    const pane = await screen.findByLabelText("日志原文");
    const hint = "首行接续上一段 · 末行延续到下一段";
    const ranges = screen.getByLabelText("原文字节范围");
    expect(within(ranges).getByText(hint)).toBeVisible();
    expect(pane).toHaveFocus();
    expect(pane).toHaveAttribute("aria-description", hint);
    expect(pane.textContent).toBe("0a 41 0d");
    const before = invoke.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    expect(within(ranges).getByText(hint)).toBeVisible();
    expect(pane.getAttribute("aria-description")).toContain(hint);
    expect(pane.getAttribute("aria-description")).toContain("Ctrl+Enter");
    expect(pane.textContent).toBe("\nA\r");
    expect(invoke).toHaveBeenCalledTimes(before);
    fireEvent.click(screen.getByRole("button", { name: "回到样本" }));
    const original = await screen.findByLabelText("日志原文");
    expect(original.getAttribute("aria-description")).not.toContain(hint);
    expect(screen.queryByText(/接续上一段|延续到下一段/)).toBeNull();
  });

  it.each([true, false])(
    "uses split flags only at the matching page edges (split at start: %s)",
    async (startsWithSplitCrlf) => {
      const start = 9007199254740995n;
      const invoke = await openScopedSample(() => ({
        ...evidence,
        start: String(start),
        sampleStart: String(start),
        sampleEnd: String(start + 6n),
        selectedEnd: 6,
        bytes: [10, 13, 13, 10, 10, 13],
        previous: true,
        continuesPreviousLine: true,
        continuesNextLine: true,
        startsWithSplitCrlf,
        endsWithSplitCrlf: !startsWithSplitCrlf,
      }));
      const calls = invoke.mock.calls.length;
      const first = "CRLF 行尾 · 第 1/2 字节";
      const second = "CRLF 行尾 · 第 2/2 字节";
      const cr = "单独 CR · 行内内容";
      const lf = "单独 LF · 行尾";
      const expected = [
        startsWithSplitCrlf ? second : lf,
        cr,
        first,
        second,
        lf,
        startsWithSplitCrlf ? cr : first,
      ];
      for (const [index, label] of expected.entries()) {
        locateByte(String(start + BigInt(index)));
        expect(byteLine()?.textContent).toBe(label);
      }
      expect(invoke).toHaveBeenCalledTimes(calls);
    },
  );

  it("identifies both halves of split CRLF on paging and byte jumps without changing the evidence", async () => {
    const first = "首行接续上一段（首字节 LF 与上段 CR 组成 CRLF）";
    const last = "末行延续到下一段（末字节 CR 与下段 LF 组成 CRLF）";
    // Place both CRLFs across consecutive 8 KiB boundaries.
    const sample = {
      ...evidence,
      sampleEnd: "16385",
      sampleEndPage: 2,
      lastLine: "2",
    };
    const head = {
      previous: true,
      continuesPreviousLine: true,
      startsWithSplitCrlf: true,
    };
    const tail = { continuesNextLine: true, endsWithSplitCrlf: true };
    const pages = [
      {
        ...sample,
        ...tail,
        bytes: [...Array(8191).fill(65), 13],
        selectedEnd: 8192,
      },
      {
        ...sample,
        ...head,
        ...tail,
        start: "8192",
        bytes: [10, ...Array(8190).fill(66), 13],
        selectedEnd: 8192,
      },
      {
        ...sample,
        ...head,
        start: "16384",
        bytes: [10, 67],
        next: false,
        continuesNextLine: false,
      },
    ];
    const invoke = await openScopedSample(
      ({ page }) => pages[Number(page)],
      ({ offset }) => {
        const page = offset === "16384" ? 2 : 1;
        return { page, evidence: pages[page] };
      },
      group,
      "16386",
    );
    const check = async (hint: string, bytes: string) => {
      const source = await screen.findByLabelText("日志原文");
      const ranges = screen.getByLabelText("原文字节范围");
      expect(within(ranges).getByText(hint)).toBeVisible();
      expect(source.getAttribute("aria-description")).toContain(hint);
      expect(source.textContent).toBe(bytes);
      return source;
    };
    await check(last, "A".repeat(8191) + "\r");
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    const both = `${first} · ${last}`;
    await check(both, "\n" + "B".repeat(8190) + "\r");
    locateByte("16384");
    const lf = await check(first, "0a 43");
    expect(lf).toHaveFocus();
    expect(lf).toHaveAttribute("aria-description", first);
    expect(lf.querySelector("mark [data-byte-target]")).toHaveTextContent("0a");
    locateByte("16383");
    const cr = await check(both, "0a " + "42 ".repeat(8190) + "0d");
    expect(cr).toHaveFocus();
    expect(byteLine()).toHaveTextContent("CRLF 行尾 · 第 1/2 字节");
    expect(cr).toHaveAttribute("aria-description", both);
    expect(cr.querySelector("mark [data-byte-target]")).toHaveTextContent("0d");
    locateByte("8192");
    expect(byteLine()).toHaveTextContent("CRLF 行尾 · 第 2/2 字节");
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd.startsWith("source_"))
        .map(([cmd, args]) => [cmd, args.page ?? args.offset]),
    ).toEqual([
      ["source_page", 0],
      ["source_page", 1],
      ["source_at_byte", "16384"],
      ["source_at_byte", "16383"],
    ]);
  });

  it("keeps the full sample interval across an adjusted UTF-8 split and counts only the bytes on this page", async () => {
    const sample = {
      ...evidence,
      sampleStart: "9",
      sampleEnd: "8203",
      sampleEndPage: 1,
      lastLine: "21",
      previous: true,
    };
    await openScopedSample(
      ({ page }) =>
        page === 0
          ? {
              ...sample,
              start: "9",
              bytes: Array(8191).fill(65),
              selectedEnd: 8191,
              continuesNextLine: true,
            }
          : {
              ...sample,
              start: "8200",
              bytes: [0xe7, 0x95, 0x8c, 255, 0],
              selectedEnd: 3,
              invalidUtf8: 3,
              continuesPreviousLine: true,
              next: false,
              continuesNextLine: false,
            },
      undefined,
      group,
      "8205",
    );
    const complete = "样本行 1–21 · 字节 [9, 8203)";
    expect(screen.getByText(complete)).toBeVisible();
    expect(screen.getByText("本段字节 [9, 8200)")).toBeVisible();
    expect(screen.getByText("末行延续到下一段")).toBeVisible();
    expect(screen.getByText("样本 8191 字节 · 上下文 0 字节")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    const source = await screen.findByLabelText("日志原文");
    expect(source.querySelector("mark")?.textContent).toBe("界");
    expect(screen.getByText("本段字节 [8200, 8205)")).toBeVisible();
    expect(screen.getByText("首行接续上一段")).toBeVisible();
    expect(source.getAttribute("aria-description")).toContain("首行接续上一段");
    expect(screen.getByText(complete)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "定位原始字节" }));
    expect(source.textContent).toBe("e7 95 8c ff 00");
    expect(source).toHaveAttribute("aria-description", "首行接续上一段");
    expect(screen.getByText(complete)).toBeVisible();
    expect(screen.getByText("样本 3 字节 · 上下文 2 字节")).toBeVisible();
  });

  it("validates segment numbers locally and jumps to the largest possible last-sample segment", async () => {
    const total = 2 ** 51;
    const invoke = await openScopedSample(({ sample }) =>
      sample === "first"
        ? evidence
        : {
            ...evidence,
            sampleEnd: "18446744073709551615",
            sampleEndPage: total - 1,
          },
    );
    expect(screen.queryByLabelText("样本段号")).toBeNull();
    expect(screen.queryByLabelText("跳转样本段号")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    const field = await screen.findByLabelText("样本段号");
    const jump = screen.getByLabelText("跳转样本段号");
    const source = screen.getByLabelText("日志原文");
    const calls = invoke.mock.calls.length;
    const invalid = ["", "0", "01", "-2", "2.5", "1e2", String(total + 1)];
    for (const value of invalid) {
      fireEvent.change(field, { target: { value } });
      fireEvent.click(jump);
      expect(field).toHaveFocus();
      expect(field).toHaveAccessibleDescription(
        "请输入 1 到 2251799813685248 之间的整数段号",
      );
    }
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field).toHaveValue("1");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(jump);
    fireEvent.change(field, { target: { value: String(total) } });
    expect(invoke).toHaveBeenCalledTimes(calls);
    expect(screen.getByLabelText("日志原文")).toBe(source);
    fireEvent.click(jump);
    expect(await screen.findByLabelText("日志原文")).toHaveFocus();
    expect(screen.getByLabelText("样本段号")).toHaveValue(String(total));
    expect(invoke).toHaveBeenCalledTimes(calls + 1);
    expect(invoke).toHaveBeenLastCalledWith("source_page", {
      id: doc.id,
      index: group.index,
      sample: "last",
      page: total - 1,
    });
  });

  it("retries only the requested segment, respects moved focus and discards superseded bytes", async () => {
    const incoming = deferred<unknown>(),
      retired = deferred<unknown>();
    const long = {
      ...evidence,
      sampleEndPage: 12,
      sampleEnd: String(12 * 8192 + 1),
      continuesNextLine: true,
      sampleMinute: minute(60),
      sampleMinuteCount: "1",
      sampleTime: "1970-01-01 00:01:01.001",
    };
    let attempts = 0;
    const invoke = await openScopedSample(({ sample, page }) => {
      if (sample === "last")
        return { ...evidence, bytes: [65, 10], continuesNextLine: false };
      if (page === 5) {
        if (++attempts === 1) throw temporary;
        return {
          ...long,
          start: "40960",
          previous: true,
          bytes: [255],
          invalidUtf8: 0,
        };
      }
      if (page === 7) return incoming.promise;
      if (page === 9) return retired.promise;
      return long;
    });
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    function jump(value: string) {
      const field = screen.getByLabelText("样本段号");
      field.focus();
      fireEvent.change(field, { target: { value } });
      fireEvent.submit(field.closest("form")!);
    }
    jump("6");
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    expect(screen.queryByText("末行延续到下一段")).toBeNull();
    fireEvent.click(retry);
    const source = await screen.findByLabelText("日志原文");
    expect(screen.getByText("末行延续到下一段")).toBeVisible();
    expect(source).toHaveFocus();
    expect(source.querySelector("[data-invalid-byte]")).toHaveTextContent("ff");
    expect(screen.getByLabelText("全文件样本时间")).toHaveTextContent(
      "属于当前分钟",
    );
    expect(screen.getByLabelText("全文件样本时间")).toHaveTextContent(
      "样本时间 1970-01-01 00:01:01.001 日志本地时间",
    );
    jump("8");
    expect(screen.queryByText("末行延续到下一段")).toBeNull();
    expect(screen.queryByLabelText("原文编码提示")).toBeNull();
    const last = screen.getByRole("button", { name: "末个样本" });
    last.focus();
    await act(async () => incoming.resolve({ ...long, bytes: [66] }));
    expect(last).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("42");
    jump("10");
    last.focus();
    fireEvent.click(last);
    await screen.findByLabelText("日志原文");
    await act(async () =>
      retired.resolve({
        ...long,
        bytes: [255, 13],
        selectedEnd: 2,
        invalidUtf8: 0,
        endsWithSplitCrlf: true,
      }),
    );
    expect(screen.queryByText(/末行延续到下一段|CRLF/)).toBeNull();
    expect(screen.getByLabelText("日志原文")).not.toHaveAttribute(
      "aria-description",
    );
    expect(last).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("41");
    expect(screen.queryByLabelText("原文编码提示")).toBeNull();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_page")
        .map(([, args]) => args.page),
    ).toEqual([0, 5, 5, 7, 9, 0]);
  });

  it("allows segment edits that fit the selection and rejects UTF-16 overflow", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      sampleEndPage: 1,
      sampleEnd: "8193",
    }));
    const before = invoke.mock.calls.length;
    const source = screen.getByLabelText("日志原文");
    const field = screen.getByLabelText<HTMLInputElement>("样本段号");
    expect(field.maxLength).toBe(2);
    field.focus();
    expect(beforeInput(field, "12")).toBe(true);
    fireEvent.change(field, { target: { value: "12" } });
    field.setSelectionRange(1, 2);
    expect(beforeInput(field, "1")).toBe(true);
    expect(
      beforeInput(field, "🚀", {
        inputType: "insertCompositionText",
        isComposing: true,
        cancelable: false,
      }),
    ).toBe(true);
    expect(
      beforeInput(field, null, { inputType: "deleteContentBackward" }),
    ).toBe(true);
    expect(field).toHaveValue("12");
    expect(screen.queryByRole("alert")).toBeNull();
    rejectEdit(field, "paste", "34");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field).toHaveValue("1");
    field.setSelectionRange(1, 1);
    expect(beforeInput(field, "2")).toBe(true);
    rejectEdit(field, "beforeinput", "🚀");
    fireEvent.submit(field.form!);
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("jumps straight to the last sample page, retries it and distinguishes following bytes", async () => {
    let fail = true;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") {
        const page = Number(args.page);
        const base = {
          ...evidence,
          previous: page >= 0,
          sampleEndPage: 12,
          sampleStart: "8192",
          sampleEnd: String(13 * 8192 + 1),
          start: String(8192 * (page + 1)),
          selectedStart: page < 0 ? 1 : 0,
          selectedEnd: page > 12 ? 0 : 1,
        };
        if (page === 12) {
          if (fail) {
            fail = false;
            throw temporary;
          }
          return { ...base, bytes: [255, 66], invalidUtf8: 0 };
        }
        return base;
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    await screen.findByText("样本第 1 / 13 段");
    const tail = () =>
      fireEvent.click(screen.getByRole("button", { name: "样本末尾" }));
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    tail();
    fireEvent.click(
      await screen.findByRole("button", { name: "重试读取原文" }),
    );
    const source = await screen.findByLabelText("日志原文");
    expect(source).toHaveFocus();
    expect(source).toHaveTextContent("ff 42");
    expect(source.querySelector("mark")).toHaveTextContent(/^ff$/);
    expect(screen.getByText("样本第 13 / 13 段")).toBeVisible();
    tail();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    await screen.findByText("样本之后");
    expect(screen.getByLabelText("样本段号")).toHaveValue("");
    rejectNumber(screen.getByLabelText("样本段号"), "", "beforeinput");
    fireEvent.click(screen.getByRole("button", { name: "回到样本" }));
    await screen.findByText("样本第 1 / 13 段");
    fireEvent.click(screen.getByRole("button", { name: /上一段/ }));
    await screen.findByText("样本之前");
    expect(screen.getByLabelText("样本段号")).toHaveValue("");
    tail();
    await screen.findByText("样本第 13 / 13 段");
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_page")
        .map(([, args]) => args.page),
    ).toEqual([0, 12, 12, 13, 0, -1, 12]);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_activity"),
    ).toHaveLength(1);
  });

  it("does not focus a late tail over another control or publish one after switching samples", async () => {
    const late = deferred<unknown>(),
      retired = deferred<void>();
    let reads = 0;
    const long = {
      ...evidence,
      sampleEnd: String(6 * 8192 + 1),
      sampleEndPage: 6,
    };
    bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") {
        if (args.sample === "last") return { ...evidence, bytes: [66] };
        if (args.page === 0) return long;
        return ++reads === 1
          ? late.promise
          : retired.promise.then(() => {
              throw changed;
            });
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "样本末尾" }));
    const last = screen.getByRole("button", { name: "末个样本" });
    last.focus();
    await act(async () => late.resolve({ ...long, bytes: [67] }));
    expect(last).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("C");
    fireEvent.click(screen.getByRole("button", { name: "回到样本" }));
    fireEvent.click(await screen.findByRole("button", { name: "样本末尾" }));
    fireEvent.click(last);
    await act(async () => retired.resolve());
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("B");
    expect(screen.queryByRole("button", { name: "样本末尾" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    {
      utc: true,
      start: "1970-01-01 00:01",
      previous: "1970-01-01 00:00",
      earlier: "早 1 分钟",
      next: "1970-01-02 02:04",
      later: "晚 1 天 2 小时 3 分钟",
    },
    {
      utc: false,
      start: "2024-03-10 03:00",
      previous: "2024-03-10 01:59",
      earlier: "早 1 小时 1 分钟",
      next: "2024-03-12 03:00",
      later: "晚 2 天",
    },
  ])(
    "describes active minute distances on the log axis at $start",
    async ({ utc, start, previous, earlier, next, later }) => {
      const seconds = (stamp: string) =>
        Date.parse(stamp.replace(" ", "T") + ":00Z") / 1000;
      const first = minute(seconds(previous)),
        last = minute(seconds(next));
      const invoke = bridge((cmd) => {
        if (cmd === "open_log") return { ...doc, utc };
        if (cmd === "timeline_page")
          return {
            total: 3,
            rows: [first.start, seconds(start), last.start].map((start) => ({
              ...timeline.rows[0],
              start,
            })),
          };
        if (cmd === "pattern_page") return patterns;
        if (cmd === "pattern_activity")
          return {
            activeMinutes: 3,
            untimed: "0",
            range: {
              first,
              firstCount: "7",
              last,
              lastCount: "13",
              peak: last,
              count: "13",
            },
          };
        if (cmd === "pattern_neighbors")
          return {
            ...neighbors,
            previous: neighbor(first, "7"),
            next: neighbor(last, "13"),
          };
        if (cmd === "source_page") return evidence;
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: new RegExp("^" + start) }),
      );
      fireEvent.click(await screen.findByText("orders.Service"));
      await screen.findByLabelText("日志原文");
      for (const [name, distance, count, destination] of [
        ["上一活跃分钟", earlier, "7 次", previous],
        ["下一活跃分钟", later, "13 次", next],
      ]) {
        const button = screen.getByRole("button", { name });
        const time = destination + (utc ? " UTC" : " 日志本地时间");
        expect(within(button).getByText(distance)).toBeVisible();
        expect(within(button).getByText(count)).toBeVisible();
        expect(button).toHaveAttribute("title", time);
        expect(button).toHaveAccessibleDescription(
          [distance, count, time].join(" "),
        );
      }
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "pattern_neighbors"),
      ).toEqual([
        ["pattern_neighbors", { id: doc.id, index: 0, bucket: seconds(start) }],
      ]);
    },
  );

  it("keeps exact neighbor counts when another pattern's response arrives late", async () => {
    const late = deferred<void>();
    const huge = "9007199254740993";
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 2 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return {
          total: 2,
          rows: [group, { ...group, index: 1, logger: "other.Service" }],
        };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
      if (cmd === "pattern_neighbors") {
        if (args.index === 0)
          return late.promise.then(() => ({
            ...neighbors,
            next: neighbor(minute(120), "17"),
          }));
        return { ...neighbors, previous: neighbor(minute(0), huge) };
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByRole("button", { name: /^1970-01-01/ }));
    fireEvent.click(await screen.findByText("orders.Service"));
    fireEvent.click(screen.getByText("other.Service"));
    const previous = screen.getByRole("button", { name: "上一活跃分钟" });
    const exact = "9,007,199,254,740,993 次";
    expect(await within(previous).findByText(exact)).toBeVisible();
    await act(async () => late.resolve());
    expect(previous).toHaveAccessibleDescription(
      "早 1 分钟 " + exact + " 1970-01-01 00:00 日志本地时间",
    );
    const next = screen.getByRole("button", { name: "下一活跃分钟" });
    expect(next).toHaveAccessibleDescription("已是最晚");
    expect(next).not.toHaveTextContent("次");
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_neighbors"),
    ).toHaveLength(2);
  });

  it("uses file order for spacing from the selected minute across long local gaps", async () => {
    const invoke = await openScopedSample(({ sample }) => {
      const time = sample === "first" ? "9999-12-31 23:59" : "1969-12-30 21:58";
      return {
        ...evidence,
        sampleMinute: minute(
          Date.parse(time.replace(" ", "T") + ":00Z") / 1000,
        ),
        sampleMinuteCount: sample === "first" ? "4" : "7",
        sampleTime: time + ":59.999",
      };
    });
    for (const [sample, destination, interval] of [
      [
        "首个样本",
        "9999-12-31 23:59 · 日志本地时间 · 此模式 4 次",
        "晚 2,932,896 天 23 小时 58 分钟",
      ],
      [
        "末个样本",
        "1969-12-30 21:58 · 日志本地时间 · 此模式 7 次",
        "早 1 天 2 小时 3 分钟",
      ],
    ]) {
      fireEvent.click(screen.getByRole("button", { name: sample }));
      await screen.findByLabelText("全文件样本时间");
      expectSampleDestination(
        "样本分钟 " + destination,
        "不在当前分钟（1970-01-01 00:01 日志本地时间）· 样本分钟" + interval,
      );
    }
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(2);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_activity"),
    ).toHaveLength(1);
  });

  it("steps through sparse minutes and reveals the same global row without reloading evidence", async () => {
    const middle = deferred<unknown>();
    const row = { ...group, index: 40 };
    const first = minute(-3600),
      last = minute(3600, 2);
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 41 };
      if (cmd === "timeline_page")
        return {
          total: 33,
          rows: [
            { ...timeline.rows[0], start: (Number(args.page) - 1) * 3600 },
          ],
        };
      if (cmd === "pattern_page") {
        if (args.bucket === null)
          return {
            total: 41,
            rows: args.page === 2 ? [{ ...row, count: "3" }] : [group],
          };
        return { total: args.bucket === 0 ? 21 : 1, rows: [row] };
      }
      if (cmd === "pattern_activity")
        return {
          activeMinutes: 3,
          untimed: "0",
          range: {
            first,
            firstCount: "1",
            last,
            lastCount: "1",
            peak: first,
            count: "1",
          },
        };
      if (cmd === "pattern_neighbors") {
        if (args.bucket === 0) return middle.promise;
        return {
          ...neighbors,
          globalPage: 2,
          [args.bucket === -3600 ? "next" : "previous"]: neighbor(
            minute(0, 1, 1),
          ),
        };
      }
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /^1969-12-31 23:00/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    const source = await screen.findByLabelText("日志原文");
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    const next = screen.getByRole("button", { name: "下一活跃分钟" });
    const prev = screen.getByRole("button", { name: "上一活跃分钟" });
    expect(prev).toHaveAttribute("aria-disabled", "true");
    expect(prev).toHaveAccessibleDescription("已是最早");
    expect(next).toHaveAccessibleDescription(
      "晚 1 小时 1 次 1970-01-01 00:00 日志本地时间",
    );
    fireEvent.click(prev);
    next.focus();
    fireEvent.click(next);
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(prev).toHaveAttribute("aria-disabled", "true");
    for (const button of [prev, next]) {
      expect(button).not.toHaveAccessibleDescription();
      expect(button).not.toHaveAttribute("title");
      expect(button).not.toHaveTextContent(/已是|小时|次/);
    }
    fireEvent.click(next);
    expect(screen.getByRole("button", { name: "回到全文件" })).toBeDisabled();
    expect(screen.getByLabelText("所选模式的活跃分钟")).toHaveTextContent(
      "1970-01-01 00:00 · 读取中",
    );
    await act(async () =>
      middle.resolve({
        ...neighbors,
        previous: neighbor(first),
        next: neighbor(last),
        globalPage: 2,
      }),
    );
    expect(screen.getByRole("textbox", { name: "模式页码" })).toHaveValue("2");
    fireEvent.click(next);
    await screen.findByRole("button", {
      name: /^1970-01-01 01:00/,
      pressed: true,
    });
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(prev).toHaveAttribute("aria-disabled", "false");
    expect(next).toHaveAccessibleDescription("已是最晚");
    expect(prev).toHaveAccessibleDescription(
      "早 1 小时 1 次 1970-01-01 00:00 日志本地时间",
    );
    prev.focus();
    fireEvent.click(prev);
    await screen.findByRole("button", {
      name: /^1970-01-01 00:00/,
      pressed: true,
    });
    expect(prev).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "回到全文件" }));
    expect(screen.getByRole("heading", { name: "故障模式" })).toHaveFocus();
    const selected = await screen.findByRole("button", {
      name: /orders.Service/,
      pressed: true,
    });
    expect(selected).toHaveFocus();
    expectFreshEnter(selected);
    expect(screen.getByRole("textbox", { name: "模式页码" })).toHaveValue("3");
    expect(screen.getByRole("textbox", { name: "时间线页码" })).toHaveValue(
      "2",
    );
    expect(screen.queryByLabelText("所选模式的活跃分钟")).toBeNull();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source).toHaveTextContent("41");
    const calls = (name: string) =>
      invoke.mock.calls.filter(([cmd]) => cmd === name).map(([, args]) => args);
    expect(calls("pattern_neighbors")).toEqual(
      [-3600, 0, 3600, 0].map((bucket) => ({ id: doc.id, index: 40, bucket })),
    );
    expect(calls("source_page")).toHaveLength(1);
    expect(calls("pattern_activity")).toHaveLength(1);
  });

  it.each([
    ["return", "success"],
    ["retry", "success"],
    ["return", "late success"],
    ["return", "late failure"],
    ["retry", "late success"],
    ["retry", "late failure"],
    ["minute retry", "late success"],
    ["minute retry", "late failure"],
  ])("respects pattern focus after %s (%s)", async (action, outcome) => {
    const scoped = action === "minute retry";
    const revisit = outcome !== "success";
    const pending = deferred<void>();
    const row = { ...group, index: 1, firstMinute: -60 };
    const other = {
      ...group,
      logger: "other.Service",
      count: "5",
      global: "5",
    };
    const global = { total: 2, rows: [other, { ...row, count: "3" }] };
    let attempts = 0;
    const invoke = bridge(async (cmd, args) => {
      if (cmd === "open_log")
        return {
          ...doc,
          groups: 2,
          globalMostFrequent: { index: 0, page: 0, count: "5", tied: false },
        };
      if (cmd === "timeline_page")
        return {
          total: 2,
          rows: [{ ...timeline.rows[0], start: -60 }, timeline.rows[0]],
        };
      if (cmd === "pattern_page") {
        if (args.bucket === 60) return { total: 1, rows: [row] };
        if (++attempts === 1) return global;
        if (action !== "return" && attempts === 2) throw temporary;
        await pending.promise;
        if (outcome === "late failure") throw temporary;
        return scoped ? { total: 1, rows: [row] } : global;
      }
      if (cmd === "pattern_neighbors")
        return args.bucket === 60
          ? { ...neighbors, previous: neighbor(minute(-60)) }
          : { ...neighbors, next: neighbor(minute(60)) };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByRole("button", { name: /00:01，WARN/ }));
    fireEvent.click(await screen.findByText("orders.Service"));
    const source = await screen.findByLabelText("日志原文");
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    const heading = screen.getByRole("heading", { name: "故障模式" });
    const retry = { name: "重试读取故障模式" };
    const before = invoke.mock.calls.length;
    const back = screen.getByRole("button", {
      name: scoped ? "上一活跃分钟" : "回到全文件",
    });
    back.focus();
    fireEvent.click(back);
    if (!scoped) expect(heading).toHaveFocus();
    if (action !== "return") {
      const button = await screen.findByRole("button", retry);
      if (!scoped) {
        expect(button).toHaveFocus();
        expectFreshEnter(button);
      }
      fireEvent.click(button);
      expect(heading).toHaveFocus();
    }
    if (revisit) {
      source.focus();
      expect(source).toHaveFocus();
      fireEvent.keyDown(source, { key: "Escape" });
      expect(heading).toHaveFocus();
    }
    const reveal = trackScroll();
    const top = vi
      .spyOn(HTMLElement.prototype, "offsetTop", "get")
      .mockReturnValue(180);
    onTestFinished(() => top.mockRestore());
    await act(async () => pending.resolve());
    if (revisit) {
      expect(heading).toHaveFocus();
      expect(reveal).not.toHaveBeenCalled();
    }
    if (outcome === "late failure") {
      expect(screen.getByRole("button", retry)).toBeVisible();
    } else {
      const selected = screen.getByRole("button", {
        name: /orders.Service/,
        pressed: true,
      });
      expect(selected.parentElement!.scrollTop).toBe(180);
      expect(tabStops(resultRows("故障模式列表"))).toEqual(
        scoped ? [0] : [-1, 0],
      );
      if (revisit) {
        source.focus();
        fireEvent.keyDown(source, { key: "Escape" });
      }
      expect(selected).toHaveFocus();
      expect(reveal.mock.contexts).toEqual([selected]);
      expectFreshEnter(selected);
    }
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source).toHaveTextContent("41");
    const calls = invoke.mock.calls.slice(before);
    const page = { id: doc.id, bucket: scoped ? -60 : null, page: 0 };
    const pages = action === "return" ? [page] : [page, page];
    expect(calls).toHaveLength(pages.length + (scoped ? 1 : 0));
    expect(
      calls.filter(([cmd]) => cmd === "pattern_page").map(([, args]) => args),
    ).toEqual(pages);
    if (scoped)
      expect(calls).toContainEqual([
        "pattern_neighbors",
        { id: doc.id, index: 1, bucket: -60 },
      ]);
  });

  const far = minute(6_000_060, 6249);
  const exact = "9007199254740993";
  const rounded = "9007199254740992";
  const maxU64 = "18446744073709551615";
  const withRange = (changes: Partial<typeof activity.range>) => ({
    ...activity,
    range: { ...activity.range, ...changes },
  });
  it("keeps a rejected whole-file page hidden when timeline paging clears the selection", async () => {
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page")
        return {
          total: 17,
          rows: [{ ...timeline.rows[0], start: args.page ? 1020 : 60 }],
        };
      if (cmd === "pattern_page")
        return args.bucket === null
          ? { total: 1, rows: [{ ...group, count: group.global }] }
          : patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByRole("button", { name: /00:01，WARN/ }));
    fireEvent.click(await screen.findByText("orders.Service"));
    await screen.findByLabelText("日志原文");
    invoke.mockResolvedValueOnce({
      total: 1,
      rows: [{ ...group, count: "2" }],
    });
    fireEvent.click(screen.getByRole("button", { name: "回到全文件" }));
    const error = "未能确认故障模式页内容，请重试。";
    expect(await screen.findByRole("alert")).toHaveTextContent(error);
    expect(screen.queryByLabelText("故障模式列表")).toBeNull();

    invoke.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "时间线下一页" }));
    await screen.findByRole("button", { name: /00:17，WARN/ });
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(invoke.mock.calls).toEqual([
      ["timeline_page", { id: doc.id, page: 1 }],
    ]);
    expect(screen.queryByLabelText("故障模式列表")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(error);
    invoke.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "重试读取故障模式" }));
    const row = await screen.findByRole("button", {
      name: /orders.Service/,
      pressed: false,
    });
    expect(within(row).getByText("3")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(invoke.mock.calls).toEqual([
      ["pattern_page", { id: doc.id, bucket: null, page: 0 }],
    ]);
  });

  const retained = { ...group, index: 25, firstMinute: -60, global: exact };
  const sibling = { ...group, index: 23, logger: "other.Service", global: "1" };
  it.each([
    [/定位此模式最早/, -60, 1, { total: 22, rows: [sibling] }],
    [/定位样本分钟/, -60, 0, { total: 0, rows: [] }],
    [
      /上一活跃分钟/,
      -60,
      1,
      { total: 22, rows: [sibling, { ...retained, global: rounded }] },
    ],
    [
      /回到全文件/,
      null,
      1,
      { total: 26, rows: [sibling, { ...retained, count: rounded }] },
    ],
  ] as const)(
    "retries an inconsistent retained pattern destination for %s",
    async (name, bucket, page, invalid) => {
      const whole = bucket === null;
      const first = minute(-60, 0, page);
      const total = whole ? 26 : page * 20 + 2;
      let reply = deferred<unknown>();
      const invoke = bridge((cmd, args) => {
        if (cmd === "open_log") return { ...doc, groups: 26 };
        if (cmd === "timeline_page")
          return {
            total: 2,
            rows: [{ ...timeline.rows[0], start: -60 }, timeline.rows[0]],
          };
        if (cmd === "pattern_page") {
          if (args.bucket === 60) return { total: 1, rows: [retained] };
          if (args.bucket === null && !args.page)
            return { ...patterns, total: 26 };
          return reply.promise;
        }
        if (cmd === "pattern_activity")
          return withRange({ first, peak: first, firstCount: "2", count: "2" });
        if (cmd === "pattern_neighbors")
          return {
            ...neighbors,
            globalPage: 1,
            previous: args.bucket === 60 ? neighbor(first, "2") : null,
          };
        if (cmd === "source_page")
          return {
            ...evidence,
            sampleMinute: first,
            sampleMinuteCount: "2",
            sampleTime: "1969-12-31 23:59:00.000",
          };
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: /00:01，WARN/ }),
      );
      fireEvent.click(await screen.findByText("orders.Service"));
      const source = await screen.findByLabelText("日志原文");
      fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      locateByte("0");
      invoke.mockClear();
      fireEvent.click(screen.getByRole("button", { name }));
      const request = ["pattern_page", { id: doc.id, bucket, page }];
      expect(invoke.mock.calls).toHaveLength(whole ? 1 : 2);
      expect(invoke.mock.calls).toContainEqual(request);
      if (!whole)
        expect(invoke.mock.calls).toContainEqual([
          "pattern_neighbors",
          { id: doc.id, bucket, index: retained.index },
        ]);
      for (let attempt = 0; attempt < 2; attempt++) {
        invoke.mockClear();
        await act(async () => reply.resolve(invalid));
        const alert = screen.getByRole("alert");
        expect(alert).toHaveTextContent("未能确认故障模式页内容，请重试。");
        expect(screen.queryByLabelText("故障模式列表")).toBeNull();
        expect(screen.getByLabelText("日志原文")).toBe(source);
        expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
          "41",
        );
        expect(invoke).not.toHaveBeenCalled();
        const retry = within(alert).getByRole("button", {
          name: "重试读取故障模式",
        });
        if (whole || attempt) expect(retry).toHaveFocus();
        if (!whole)
          expect(resultRows("时间线分钟")[0]).toHaveAttribute(
            "aria-pressed",
            "true",
          );
        reply = deferred<unknown>();
        fireEvent.click(retry);
        expect(invoke.mock.calls).toEqual([request]);
      }
      if (!whole) source.focus();
      const recovered = { ...retained, count: whole ? exact : "2" };
      await act(async () =>
        reply.resolve({ total, rows: [sibling, recovered] }),
      );
      const selected = screen.getByRole("button", {
        name: /orders.Service/,
        pressed: true,
      });
      expect(whole ? selected : source).toHaveFocus();
      expect(selected).toHaveTextContent(
        (whole ? "" : "2 / ") + "9,007,199,254,740,993",
      );
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(invoke.mock.calls).toEqual([request]);
    },
  );

  it.each([
    {
      cmd: "pattern_activity",
      label: "模式活动",
      region: "模式活动",
      other: "所选模式的活跃分钟",
      invalid: [
        null,
        { activeMinutes: 0, untimed: "1" },
        { activeMinutes: 0, untimed: "0", range: null },
        { ...activity, range: null },
        { ...activity, untimed: "01" },
        { ...activity, untimed: maxU64 },
        { ...activity, activeMinutes: 1 },
        { ...activity, activeMinutes: 4 },
        { ...withRange({ last: minute(3600) }), activeMinutes: 17 },
        { ...withRange({ last: far }), activeMinutes: 100_001 },
        withRange({ last: minute(900, 2) }),
        withRange({ last: minute(61) }),
        withRange({ last: minute(8_640_000_000_060) }),
        withRange({ last: minute(far.start, 6250) }),
        withRange({ last: minute(60, 0, 1) }),
        withRange({ last: minute(-120) }),
        {
          ...withRange({ last: minute(-60), lastCount: "2" }),
          activeMinutes: 1,
        },
        {
          ...withRange({
            first: minute(0),
            peak: minute(60, 1),
            last: minute(120, 2),
            count: "2",
          }),
          activeMinutes: 3,
        },
        withRange({ peak: minute(0), count: "2" }),
        withRange({ peak: minute(-60, 1) }),
        withRange({ peak: minute(60) }),
        withRange({ firstCount: exact, count: rounded }),
        withRange({ firstCount: rounded, count: rounded, lastCount: exact }),
      ],
      valid: withRange({
        last: far,
        peak: far,
        firstCount: rounded,
        count: exact,
        lastCount: exact,
      }),
    },
    {
      cmd: "pattern_neighbors",
      label: "相邻活跃分钟",
      region: "所选模式的活跃分钟",
      other: "模式活动",
      invalid: [
        null,
        { count: "1", globalPage: 0, next: null },
        { ...neighbors, globalPage: 1 },
        { ...neighbors, globalPage: "0" },
        { ...neighbors, count: "0" },
        { ...neighbors, count: "18446744073709551616" },
        { ...neighbors, previous: neighbor(minute(60)) },
        { ...neighbors, previous: neighbor(minute(120)) },
        { ...neighbors, next: neighbor(minute(60, 1)) },
        { ...neighbors, next: neighbor(minute(0, 1)) },
        { ...neighbors, next: neighbor(minute(121, 1)) },
        { ...neighbors, previous: neighbor(minute(-3600, 2)) },
        { ...neighbors, next: neighbor(minute(3600, 0)) },
        { ...neighbors, next: neighbor(minute(1020, 3)) },
        {
          ...neighbors,
          previous: neighbor(minute(0)),
          next: neighbor(minute(120, 2)),
        },
        { ...neighbors, next: neighbor(minute(3600, 1.5)) },
        { ...neighbors, next: neighbor(minute(3600, 1, 1)) },
        { ...neighbors, previous: neighbor(minute(0, 1), "-1") },
        { ...neighbors, next: neighbor(far, maxU64) },
      ],
      valid: {
        ...neighbors,
        previous: neighbor(minute(-3600)),
        next: neighbor(far, exact),
      },
    },
  ])(
    "retries unusable $cmd destinations only on request",
    async ({ cmd, label, region, other, invalid, valid }) => {
      let reply = deferred<unknown>();
      const invoke = bridge((command, args) => {
        if (command === "open_log") return doc;
        if (command === "timeline_page")
          return {
            total: 100_000,
            rows: [{ ...timeline.rows[0], start: args.page ? 60 : -3600 }],
          };
        if (command === "pattern_page") return patterns;
        if (command === "source_page") return evidence;
        if (command === cmd) return reply.promise;
        if (command === "pattern_activity") return activity;
        if (command === "pattern_neighbors") return neighbors;
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: "时间线下一页" }),
      );
      fireEvent.click(
        await screen.findByRole("button", { name: /^1970-01-01/ }),
      );
      fireEvent.click(await screen.findByText("orders.Service"));
      const source = await screen.findByLabelText("日志原文");
      const sibling = screen.getByLabelText(other);
      const request = [
        cmd,
        cmd === "pattern_activity"
          ? { id: doc.id, index: 0 }
          : { id: doc.id, index: 0, bucket: 60 },
      ];
      expect(invoke.mock.calls.filter(([name]) => name === cmd)).toEqual([
        request,
      ]);
      invoke.mockClear();
      for (const value of invalid) {
        source.focus();
        await act(async () => reply.resolve(value));
        const panel = within(
          screen.getByLabelText(
            cmd === "pattern_activity" ? "模式活动状态" : region,
          ),
        );
        expect(panel.getByRole("alert")).toHaveTextContent(
          "未能确认" + label + "，请重试。",
        );
        const retry = panel.getByRole("button");
        expect(retry).toHaveAccessibleName("重试读取" + label);
        expect(screen.getByLabelText(other)).toBe(sibling);
        expect(source).toHaveFocus();
        expect(invoke).not.toHaveBeenCalled();
        reply = deferred<unknown>();
        retry.focus();
        fireEvent.click(retry);
        expect(invoke.mock.calls).toEqual([request]);
        invoke.mockClear();
      }
      await act(async () => reply.resolve(valid));
      expect(screen.getByLabelText(region)).toHaveFocus();
      expect(screen.getByLabelText(region)).toHaveTextContent(
        "9,007,199,254,740,993 次",
      );
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByLabelText(other)).toBe(sibling);
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(invoke).not.toHaveBeenCalled();
    },
  );

  it("retires both unusable activity retries when the selected pattern changes", async () => {
    const late = deferred<null>();
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 2 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return {
          total: 2,
          rows: [group, { ...group, index: 1, logger: "other.Service" }],
        };
      if (cmd === "source_page") return evidence;
      if (cmd === "pattern_activity" || cmd === "pattern_neighbors") {
        if (args.index === 0) return null;
        return cmd === "pattern_activity" ? activity : neighbors;
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByRole("button", { name: /^1970-01-01/ }));
    fireEvent.click(await screen.findByText("orders.Service"));
    await screen.findByLabelText("日志原文");
    for (const label of ["模式活动", "相邻活跃分钟"]) {
      invoke.mockReturnValueOnce(late.promise);
      fireEvent.click(screen.getByRole("button", { name: "重试读取" + label }));
    }
    fireEvent.click(screen.getByText("other.Service"));
    const source = await screen.findByLabelText("日志原文");
    source.focus();
    const before = invoke.mock.calls.length;
    await act(async () => late.resolve(null));
    expect(source).toHaveFocus();
    expect(screen.getByLabelText("模式活动")).toBeVisible();
    expect(screen.getByRole("button", { name: "回到全文件" })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it.each([
    ["pattern_activity", "模式活动", "模式活动"],
    ["pattern_neighbors", "相邻活跃分钟", "所选模式的活跃分钟"],
  ])(
    "keeps focus in %s across failed and successful retries",
    async (name, label, region) => {
      const isActivity = name === "pattern_activity";
      const recovered = deferred<unknown>();
      let calls = 0;
      const invoke = bridge((cmd) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
        if (cmd === "source_page") return evidence;
        if (cmd === name && ++calls === 3) return recovered.promise;
        if (cmd === "pattern_neighbors" || cmd === "pattern_activity")
          throw temporary;
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: /^1970-01-01/ }),
      );
      const row = await screen.findByRole("button", { name: /orders.Service/ });
      row.focus();
      const reveal = trackScroll();
      fireEvent.click(row);
      const source = await screen.findByLabelText("日志原文");
      const retry = () =>
        screen.findByRole("button", { name: "重试读取" + label });
      const first = await retry();
      expect(row).toHaveFocus();
      const pending = screen.getByLabelText(
        isActivity ? "模式活动状态" : region,
      );
      expect(reveal.mock.contexts).not.toContain(pending);
      function retryAndCheckReading(button: HTMLElement, detail: number) {
        const alert = within(pending).getByRole("alert");
        reveal.mockClear();
        reveal.mockImplementationOnce(() => {
          const message = within(pending).queryByText(
            isActivity ? "正在读取模式活动…" : /读取中…/,
          );
          return {
            focused: document.activeElement === pending,
            failed: alert.isConnected,
            reading: !!message && !message.closest("[hidden]"),
          };
        });
        fireEvent.click(button, { detail });
        expect(pending).toHaveFocus();
        expect(reveal.mock.contexts[0]).toBe(pending);
        expect(reveal).toHaveBeenCalledExactlyOnceWith({
          block: "nearest",
          inline: "nearest",
        });
        expect(reveal).toHaveReturnedWith({
          focused: true,
          failed: false,
          reading: true,
        });
        reveal.mockClear();
      }
      const before = invoke.mock.calls.length;
      first.focus();
      retryAndCheckReading(first, 0);
      const again = await retry();
      expect(again).not.toBe(first);
      expectRetryReveal(reveal, again);
      expectFreshEnter(again);
      within(pending).getByRole("alert").getBoundingClientRect = () =>
        new DOMRect(0, 0, 460, window.innerHeight + 100);
      retryAndCheckReading(again, 1);
      expect(pending).toHaveAttribute("tabindex", "-1");
      await act(async () =>
        recovered.resolve(isActivity ? activity : neighbors),
      );
      const summary = screen.getByLabelText(region);
      expect(summary).toBe(pending);
      expect(summary).toHaveFocus();
      expect(reveal.mock.contexts).toEqual([summary]);
      expect(within(summary).getAllByRole("button").length).toBeGreaterThan(0);
      expect(fireEvent.keyDown(summary, { key: "Escape" })).toBe(!isActivity);
      expect(isActivity ? row : summary).toHaveFocus();
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(screen.getAllByRole("button", { name: /^重试读取/ })).toHaveLength(
        1,
      );
      const args = isActivity
        ? { id: doc.id, index: 0 }
        : { id: doc.id, index: 0, bucket: 60 };
      expect(invoke.mock.calls.slice(before)).toEqual([
        [name, args],
        [name, args],
      ]);
    },
  );

  it.each(["success", "failure"])(
    "returns on Escape during an activity retry and keeps focus after late %s",
    async (outcome) => {
      const late = deferred<void>();
      let attempts = 0;
      const invoke = bridge(async (cmd) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
        if (cmd === "pattern_neighbors") return neighbors;
        if (cmd === "source_page") return evidence;
        if (cmd === "pattern_activity") {
          if (++attempts === 1) throw temporary;
          await late.promise;
          if (outcome === "failure") throw temporary;
          return activity;
        }
      });
      render(<App />);
      openFile();
      const minute = await screen.findByRole("button", { name: /^1970-01-01/ });
      fireEvent.click(minute);
      const row = await screen.findByRole("button", { name: /orders.Service/ });
      fireEvent.click(row);
      const source = await screen.findByLabelText("日志原文");
      const retry = { name: "重试读取模式活动" };
      const button = await screen.findByRole("button", retry);
      const before = invoke.mock.calls.length;
      button.focus();
      fireEvent.click(button);
      const panel = screen.getByLabelText("模式活动状态");
      expect(panel).toHaveFocus();
      const selection = window.getSelection()!;
      selection.selectAllChildren(panel);
      expect(fireEvent.keyDown(panel, { key: "Escape" })).toBe(true);
      expect(selection.toString()).toContain("正在读取模式活动");
      selection.removeAllRanges();
      expectGuardedEscape(panel);
      expect(fireEvent.keyDown(panel, { key: "Escape" })).toBe(false);
      expect(row).toHaveFocus();
      const reveal = trackScroll();
      await act(async () => late.resolve());
      expect(reveal).not.toHaveBeenCalled();
      if (outcome === "failure")
        expect(screen.getByRole("button", retry)).toBeVisible();
      else expect(screen.getByLabelText("模式活动")).toBeVisible();
      expect(row).toHaveFocus();
      expect(minute).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(invoke.mock.calls.slice(before)).toEqual([
        ["pattern_activity", { id: doc.id, index: 0 }],
      ]);
    },
  );

  it.each([
    "clipped",
    "fits",
    "moved",
    "returned",
    "scrolled",
    "browsing",
    "control",
    "outline",
  ])(
    "keeps the stepped minute in view when a late neighbor hint wraps (%s)",
    async (position) => {
      const late = deferred<void>();
      const invoke = bridge((cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page")
          return {
            total: 2,
            rows: [timeline.rows[0], { ...timeline.rows[0], start: 93780 }],
          };
        if (cmd === "pattern_page") return patterns;
        if (cmd === "source_page") return evidence;
        if (cmd === "pattern_activity") return activity;
        if (cmd === "pattern_neighbors")
          return args.bucket === 60
            ? { ...neighbors, next: neighbor(minute(93780)) }
            : late.promise.then(() => ({
                ...neighbors,
                previous: neighbor(minute(60)),
              }));
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: /^1970-01-01/ }),
      );
      fireEvent.click(await screen.findByText("orders.Service"));
      const source = await screen.findByLabelText("日志原文");
      const next = screen.getByRole("button", { name: "下一活跃分钟" });
      next.focus();
      fireEvent.click(next);
      const row = await screen.findByRole("button", {
        name: /^1970-01-02 02:03/,
        pressed: true,
      });
      await screen.findByText("orders.Service");
      if (position === "moved" || position === "returned") source.focus();
      if (position === "returned") next.focus();
      const edge = window.innerHeight;
      const control = position === "control" || position === "outline";
      const showButton = vi.fn();
      next.scrollIntoView = showButton;
      const top = control
        ? edge - (position === "outline" ? 73 : 44)
        : position === "scrolled"
          ? -100
          : edge - 340;
      next.getBoundingClientRect = () => new DOMRect(0, top, 100, 70);
      row.parentElement!.getBoundingClientRect = () =>
        new DOMRect(0, edge - 228, 300, 260);
      const bottom = control
        ? edge - 120
        : position === "fits"
          ? edge
          : edge + (position === "browsing" ? 100 : 31);
      row.getBoundingClientRect = () => new DOMRect(0, bottom - 65, 300, 65);
      const reveal = vi.fn();
      row.scrollIntoView = reveal;
      const before = invoke.mock.calls.length;
      await act(async () => late.resolve());
      expect(screen.getByText("早 1 天 2 小时 2 分钟")).toBeVisible();
      if (position === "clipped")
        expect(reveal).toHaveBeenCalledExactlyOnceWith({
          block: "nearest",
          inline: "nearest",
        });
      else expect(reveal).not.toHaveBeenCalled();
      expect(showButton).toHaveBeenCalledTimes(control ? 1 : 0);
      expect(position === "moved" ? source : next).toHaveFocus();
      expect(invoke).toHaveBeenCalledTimes(before);
    },
  );

  it.each(["active", "scrolled", "opposite", "returned", "reader"])(
    "respects the initiating step when the timeline page arrives last (%s)",
    async (position) => {
      const late = deferred<void>();
      bridge((cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page")
          return args.page === 0
            ? { ...timeline, total: 17 }
            : late.promise.then(() => ({
                total: 17,
                rows: [{ ...timeline.rows[0], start: 93780 }],
              }));
        if (cmd === "pattern_page") return patterns;
        if (cmd === "source_page") return evidence;
        if (cmd === "pattern_activity") return activity;
        if (cmd === "pattern_neighbors")
          return args.bucket === 60
            ? { ...neighbors, next: neighbor(minute(93780, 1)) }
            : { ...neighbors, previous: neighbor(minute(60)) };
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: /^1970-01-01/ }),
      );
      fireEvent.click(await screen.findByText("orders.Service"));
      const source = await screen.findByLabelText("日志原文");
      const next = screen.getByRole("button", { name: "下一活跃分钟" });
      const panel = next.closest("section")!;
      panel.getBoundingClientRect = () => new DOMRect(0, 0, 310, 650);
      next.focus();
      fireEvent.click(next);
      await screen.findByText("早 1 天 2 小时 2 分钟");
      expect(panel.style.minHeight).toBe("650px");
      expect(screen.getByRole("button", { name: "下一活跃分钟" })).toBe(next);
      next.getBoundingClientRect = () =>
        new DOMRect(0, position === "scrolled" ? -100 : 50, 100, 70);
      const previous = screen.getByRole("button", { name: "上一活跃分钟" });
      previous.getBoundingClientRect = () => new DOMRect(0, 50, 100, 70);
      if (position === "opposite" || position === "returned") previous.focus();
      if (position === "returned") next.focus();
      if (position === "reader") source.focus();
      const owner = document.activeElement;
      const reveal = vi.fn();
      // The new minute button mounts and aligns in the same commit.
      const buttons = HTMLButtonElement.prototype;
      const original = Object.getOwnPropertyDescriptor(
        buttons,
        "scrollIntoView",
      );
      Object.defineProperty(buttons, "scrollIntoView", {
        configurable: true,
        value: reveal,
      });
      try {
        await act(async () => late.resolve());
        const row = screen.getByRole("button", {
          name: /^1970-01-02 02:03/,
          pressed: true,
        });
        expect(panel.style.minHeight).toBe("");
        expect(screen.getByRole("button", { name: "下一活跃分钟" })).toBe(next);
        expect(owner).toHaveFocus();
        expect(reveal.mock.contexts).toEqual(
          position === "active" ? [row] : [],
        );
      } finally {
        if (original)
          Object.defineProperty(buttons, "scrollIntoView", original);
        else Reflect.deleteProperty(buttons, "scrollIntoView");
      }
    },
  );

  it.each(["recover", "fail", "terminal"])(
    "keeps ownership when a focused neighbor step fails and retries (%s)",
    async (result) => {
      const pending = deferred<void>();
      let calls = 0;
      bridge((cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page")
          return {
            total: 2,
            rows: [timeline.rows[0], { ...timeline.rows[0], start: 120 }],
          };
        if (cmd === "pattern_page") return patterns;
        if (cmd === "source_page") return evidence;
        if (cmd === "pattern_activity") return activity;
        if (cmd === "pattern_neighbors") {
          if (args.bucket === 60)
            return { ...neighbors, next: neighbor(minute(120), "7") };
          if (++calls === 1) throw temporary;
          return pending.promise.then(() => {
            if (result === "terminal")
              throw { kind: "other", message: "无法定位。" };
            if (result === "fail") throw temporary;
            return { ...neighbors, count: "7", previous: neighbor(minute(60)) };
          });
        }
      });
      render(<App />);
      openFile();
      fireEvent.click(
        await screen.findByRole("button", { name: /^1970-01-01 00:01/ }),
      );
      fireEvent.click(
        await screen.findByRole("button", { name: /orders.Service/ }),
      );
      const source = await screen.findByLabelText("日志原文");
      const next = screen.getByRole("button", { name: "下一活跃分钟" });
      expect(within(next).getByText("7 次")).toBeVisible();
      next.focus();
      fireEvent.click(next);
      const reveal = trackScroll();
      const retry = { name: "重试读取相邻活跃分钟" };
      const failed = await screen.findByRole("button", retry);
      expect(next).not.toHaveTextContent("7 次");
      expectRetryReveal(reveal, failed);
      fireEvent.click(failed);
      if (result !== "terminal") source.focus();
      reveal.mockClear();
      await act(async () => pending.resolve());
      if (result === "terminal") {
        expect(screen.queryByRole("button", retry)).toBeNull();
        expect(document.activeElement).toHaveTextContent("无法定位。");
        expect(document.activeElement).toHaveAttribute("tabindex", "-1");
      } else {
        expect(reveal).not.toHaveBeenCalled();
        expect(source).toHaveFocus();
        expect(!!screen.queryByRole("button", retry)).toBe(result === "fail");
        if (result === "recover") {
          expect(next).toHaveAccessibleDescription("已是最晚");
          expect(
            screen.getByRole("button", { name: "上一活跃分钟" }),
          ).toHaveAccessibleDescription(
            "早 1 分钟 1 次 1970-01-01 00:01 日志本地时间",
          );
        }
      }
      expect(
        screen.getByRole("button", {
          name: /^1970-01-01 00:02/,
          pressed: true,
        }),
      ).toBeVisible();
      expect(calls).toBe(2);
    },
  );

  it("retries neighbor reads, discards retired failures and invalidates only the active selection", async () => {
    const late = deferred<void>();
    const huge = "9007199254740993";
    let attempts = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 2 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return {
          total: 2,
          rows: [
            group,
            {
              ...group,
              index: 1,
              logger: "other.Service",
              count: huge,
              global: huge,
            },
          ],
        };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
      if (cmd === "pattern_neighbors") {
        if (args.index === 0) {
          if (++attempts === 1)
            return late.promise.then(() => {
              throw expired;
            });
          throw changed;
        }
        if (++attempts === 2) throw temporary;
        return { ...neighbors, count: huge };
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByRole("button", { name: /^1970-01-01/ }));
    const orders = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    fireEvent.click(orders);
    fireEvent.click(screen.getByRole("button", { name: /other.Service/ }));
    const retry = await screen.findByRole("button", {
      name: "重试读取相邻活跃分钟",
    });
    expect(screen.queryByRole("button", { name: "下一活跃分钟" })).toBeNull();
    expectFreshEnter(retry);
    const source = screen.getByLabelText("日志原文");
    const before = invoke.mock.calls.length;
    fireEvent.click(retry);
    await act(async () => late.resolve());
    expect(screen.getByLabelText("所选模式的活跃分钟")).toHaveTextContent(
      "9,007,199,254,740,993 次",
    );
    expect(screen.getByText("已是最早")).toBeVisible();
    expect(screen.getByText("已是最晚")).toBeVisible();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(invoke).toHaveBeenCalledTimes(before + 1);
    fireEvent.click(orders);
    expect(await screen.findByRole("alert")).toHaveTextContent(changed.message);
    expect(screen.queryByLabelText("日志原文")).toBeNull();
  });

  it("skips reader controls without resetting scroll and reveals a confirmed byte despite an invalid draft", async () => {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      bytes: [0xe7, 0x95, 0x8c, 65],
      selectedEnd: 4,
      sampleEnd: "4",
    }));
    const before = invoke.mock.calls.length;
    const row = resultRows("故障模式列表")[0];
    const source = screen.getByLabelText("日志原文");
    const mode = screen.getByRole("button", { name: "十六进制" });
    function skip(name: string) {
      fireEvent.keyDown(row, { key: "Enter", ctrlKey: true });
      expect(screen.getByRole("heading", { name: "原文上下文" })).toHaveFocus();
      const button = screen.getByRole("button", { name });
      button.focus();
      expectFreshEnter(button);
      fireEvent.click(button);
      expect(source).toHaveFocus();
    }
    for (const hex of [false, true]) {
      source.scrollTop = 80;
      skip("跳到原文");
      expect(source.scrollTop).toBe(80);
      expect(mode).toHaveAttribute("aria-pressed", String(hex));
      fireEvent.click(mode);
    }
    source.focus();
    window.getSelection()!.selectAllChildren(source);
    fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(source, { key: "ArrowRight" });
    const marker = source.querySelector("[data-byte-target]")!;
    expect(marker).toHaveTextContent("95");
    const box = vi
      .spyOn(source, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(0, 200, 500, 200));
    const byte = vi
      .spyOn(marker, "getBoundingClientRect")
      .mockImplementation(() => new DOMRect(0, 300 - source.scrollTop, 15, 15));
    try {
      source.scrollTop = 420;
      locateByte("01");
      expect(byteField()).toHaveAttribute("aria-invalid", "true");
      skip("跳到标记");
      expect(byteField()).toHaveValue("01");
      expect(byteField()).toHaveAttribute("aria-invalid", "true");
      expect(marker.getBoundingClientRect().top).toBeGreaterThanOrEqual(200);
      expect(marker.getBoundingClientRect().bottom).toBeLessThanOrEqual(400);
      expect(screen.getByText("U+754C · 第 2/3 字节")).toBeVisible();
      expect(screen.getByText("原文选区 [0, 4) · 4 字节")).toBeVisible();
    } finally {
      box.mockRestore();
      byte.mockRestore();
    }
    fireEvent.keyDown(source, { key: "ArrowRight" });
    expect(byteField()).toHaveValue("2");
    fireEvent.keyDown(source, { key: "Escape" });
    expect(row).toHaveFocus();
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  function trackScroll() {
    // The failure and its button can mount and scroll in the same commit.
    const proto = HTMLElement.prototype;
    const original = Object.getOwnPropertyDescriptor(proto, "scrollIntoView");
    const reveal = vi.fn();
    Object.defineProperty(proto, "scrollIntoView", {
      configurable: true,
      value: reveal,
    });
    onTestFinished(() => {
      if (original) Object.defineProperty(proto, "scrollIntoView", original);
      else Reflect.deleteProperty(proto, "scrollIntoView");
    });
    return reveal;
  }

  function expectRetryReveal(
    reveal: ReturnType<typeof trackScroll>,
    retry: HTMLElement,
  ) {
    expect(retry).toHaveFocus();
    expect(reveal.mock.contexts[0]).toBe(retry.closest('[role="alert"]'));
    expect(reveal).toHaveBeenCalledExactlyOnceWith({
      block: "nearest",
      inline: "nearest",
    });
  }

  it("skips to retry without activating it and ignores missing and retired source destinations", async () => {
    const late = deferred<unknown>();
    let reads = 0;
    const invoke = await openScopedSample(({ sample, page }) => {
      if (sample === "last") throw { kind: "other", message: "无法读取" };
      if (!page) return evidence;
      if (++reads === 1) throw temporary;
      return late.promise;
    });
    const before = invoke.mock.calls.length;
    const skip = expectSourceShortcut("跳到原文");
    const reveal = trackScroll();
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    expectSourceShortcut("正在读取", skip);
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    expectSourceShortcut("跳到重试", skip);
    expect(reveal).not.toHaveBeenCalled();
    const alert = screen.getByRole("alert");
    const style = document.documentElement.style;
    const padding = style.scrollPaddingTop;
    vi.stubGlobal("innerHeight", 240);
    try {
      style.scrollPaddingTop = "80px";
      for (const [height, target, block] of [
        [160, alert, "nearest"],
        [161, retry, "center"],
      ] as const) {
        alert.getBoundingClientRect = () => new DOMRect(0, 100, 460, height);
        skip.focus();
        fireEvent.click(skip);
        expect(retry).toHaveFocus();
        expect(reveal.mock.contexts[0]).toBe(target);
        expect(reveal).toHaveBeenCalledExactlyOnceWith({
          block,
          inline: "nearest",
        });
        reveal.mockClear();
      }
    } finally {
      style.scrollPaddingTop = padding;
    }
    expectFreshEnter(retry);
    expect(invoke).toHaveBeenCalledTimes(before + 1);
    expect(reads).toBe(1);
    fireEvent.click(retry);
    expectSourceShortcut("正在读取", skip);
    const last = screen.getByRole("button", { name: "末个样本" });
    last.focus();
    fireEvent.click(last);
    expectSourceShortcut("正在读取", skip);
    expectSourceLoading(true);
    await screen.findByText("无法读取");
    expectSourceLoading(false);
    expect(screen.getByRole("alert")).toHaveTextContent("原文读取失败");
    expectSourceShortcut("读取失败", skip);
    reveal.mockClear();
    await act(async () => late.resolve(evidence));
    expect(reveal).not.toHaveBeenCalled();
    expect(last).toHaveFocus();
    expectSourceShortcut("读取失败", skip);
    expect(screen.queryByRole("button", { name: "跳到重试" })).toBeNull();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(before + 3);
  });

  function expectGuardedEscape(target: HTMLElement) {
    const key = { key: "Escape" };
    for (const modifier of [
      "altKey",
      "metaKey",
      "shiftKey",
      "ctrlKey",
      "repeat",
      "isComposing",
    ]) {
      expect(fireEvent.keyDown(target, { ...key, [modifier]: true })).toBe(
        true,
      );
    }
    target.addEventListener("keydown", (event) => event.preventDefault(), {
      once: true,
    });
    fireEvent.keyDown(target, key);
    expect(target).toHaveFocus();
  }

  it("returns from the reader on Escape without disturbing selection, input drafts or evidence", async () => {
    const invoke = await openScopedSample(({ page }) => ({
      ...evidence,
      start: page ? "8192" : "0",
      previous: Boolean(page),
      sampleEndPage: 1,
      sampleEnd: "8195",
      bytes: [65, 66, 67],
      selectedEnd: 3,
    }));
    const row = resultRows("故障模式列表")[0];
    const key = { key: "Escape" };
    const back = screen.getByRole("button", { name: "返回所选模式" });
    expect(back).toHaveAttribute("aria-keyshortcuts", "Escape");
    expect(back).toHaveTextContent("Esc");
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    await screen.findByLabelText("日志原文");
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    const source = await screen.findByLabelText("日志原文");
    const before = invoke.mock.calls.length;
    source.focus();
    const selection = window.getSelection()!;
    selection.selectAllChildren(source);
    expect(fireEvent.keyDown(source, key)).toBe(true);
    expect(selection.toString()).toBe("ABC");
    expect(source).toHaveFocus();
    fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
    expect(byteField()).toHaveValue("8192");
    selection.selectAllChildren(source);
    expect(fireEvent.keyDown(source, key)).toBe(true);
    expect(selection.toString()).toBe("41 42 43");
    selection.removeAllRanges();
    expectGuardedEscape(source);
    for (const [field, expected] of [
      [byteField(), "8192"],
      [screen.getByLabelText("样本段号"), "2"],
    ] as const) {
      field.focus();
      fireEvent.change(field, { target: { value: "9" } });
      fireEvent.keyDown(field, key);
      expect(field).toHaveFocus();
      expect(field).toHaveValue(expected);
    }
    fireEvent.click(screen.getByRole("button", { name: "选区末字节" }));
    source.scrollTop = 41;
    expect(fireEvent.keyDown(source, key)).toBe(false);
    expect(row).toHaveFocus();
    expect(fireEvent.keyDown(row, key)).toBe(true);
    fireEvent.keyDown(row, { key: "Enter", ctrlKey: true });
    const heading = screen.getByRole("heading", { name: "原文上下文" });
    expect(heading).toHaveFocus();
    fireEvent.keyDown(heading, key);
    expect(row).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source.scrollTop).toBe(41);
    expect(
      screen.getByRole("button", { name: "末个样本", pressed: true }),
    ).toBeVisible();
    expect(screen.getByText("原文选区 [8192, 8195) · 3 字节")).toBeVisible();
    expect(byteField()).toHaveValue("8194");
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("43");
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  function sourceViewport() {
    const heading = screen.getByRole("heading", { name: "原文上下文" });
    const panel = heading.closest(".evidence")!;
    vi.stubGlobal("innerHeight", 600);
    vi.stubGlobal("scrollY", 2100);
    const top = () => 1000 - window.scrollY;
    panel.getBoundingClientRect = () => new DOMRect(0, top(), 500, 1680);
    heading.getBoundingClientRect = () => new DOMRect(0, top() + 16, 200, 24);
    const scroll = vi.fn();
    vi.stubGlobal("scrollBy", scroll);
    const reveal = trackScroll();
    async function deliver(reply: () => void, position = "hidden") {
      expectSourceLoading(true);
      reveal.mockClear();
      const active = document.activeElement;
      // One visible pixel of panel still counts, even with the heading hidden.
      if (position !== "stationary")
        vi.stubGlobal("scrollY", position === "partial" ? 401 : 400);
      await act(async () => reply());
      expectSourceLoading(false);
      if (position === "hidden") {
        expect(active).toHaveFocus();
        expect(reveal).not.toHaveBeenCalled();
        expect(scroll).not.toHaveBeenCalled();
        vi.stubGlobal("scrollY", 1000);
      } else {
        expect(reveal.mock.contexts).toEqual([
          screen.getByLabelText("日志原文"),
        ]);
      }
    }
    return { heading, reveal, deliver };
  }

  it.each(["hidden", "retry", "partial", "stationary"])(
    "respects the source viewport during a delayed byte jump (%s)",
    async (action) => {
      let read = deferred<boolean>();
      const invoke = await openScopedSample(
        () => evidence,
        async () => {
          if (!(await read.promise)) throw temporary;
          return {
            page: 1,
            evidence: {
              ...evidence,
              start: "8192",
              bytes: [66, 67],
              selectedEnd: 0,
              previous: true,
            },
          };
        },
      );
      const { heading, reveal, deliver } = sourceViewport();
      const measure = vi
        .spyOn(HTMLElement.prototype, "getBoundingClientRect")
        .mockImplementation(function (this: HTMLElement) {
          return this.matches("[data-byte-target]")
            ? new DOMRect(0, 500, 30, 20)
            : new DOMRect();
        });
      onTestFinished(() => measure.mockRestore());
      const skip = expectSourceShortcut("跳到原文");
      invoke.mockClear();
      locateByte("8193");
      const failures = action === "retry" ? 2 : 0;
      for (let i = 0; i < failures; i++) {
        expect(heading).toHaveFocus();
        await deliver(() => read.resolve(false));
        fireEvent.click(expectSourceShortcut("跳到重试", skip));
        const retry = screen.getByRole("button", { name: "重试读取原文" });
        expectRetryReveal(reveal, retry);
        read = deferred<boolean>();
        fireEvent.click(retry);
      }
      expect(heading).toHaveFocus();
      expectSourceShortcut("正在读取", skip);
      const position = action === "retry" ? "hidden" : action;
      await deliver(() => read.resolve(true), position);
      const pane = screen.getByLabelText("日志原文");
      expect(pane.querySelector("[data-byte-target]")).toHaveTextContent("43");
      expect(pane.scrollTop).toBeGreaterThan(0);
      expect(byteField()).toHaveValue("8193");
      if (position === "hidden")
        fireEvent.click(expectSourceShortcut("跳到标记", skip));
      expect(pane).toHaveFocus();
      expect(invoke.mock.calls).toEqual(
        Array(failures + 1).fill([
          "source_at_byte",
          { id: doc.id, index: 0, sample: "first", offset: "8193" },
        ]),
      );
    },
  );

  it.each([-1, 1])(
    "respects the source viewport during a delayed page turn (%i)",
    async (page) => {
      let read = deferred<boolean>();
      const sample = { ...evidence, sampleStart: "8192", sampleEnd: "8193" };
      const invoke = await openScopedSample(async (args) => {
        if (!args.page) return { ...sample, start: "8192", previous: true };
        if (!(await read.promise)) throw temporary;
        if (page === 1)
          return { ...sample, start: "16384", previous: true, selectedEnd: 0 };
        return { ...sample, bytes: [80], selectedStart: 1 };
      });
      const { heading, deliver } = sourceViewport();
      const height = vi
        .spyOn(HTMLPreElement.prototype, "scrollHeight", "get")
        .mockReturnValue(1200);
      onTestFinished(() => height.mockRestore());
      const button = screen.getByRole("button", {
        name: page === 1 ? /下一段/ : /上一段/,
      });
      const pager = button.closest("nav")!;
      const reader = screen.getByLabelText("日志原文").parentElement!;
      reader.getBoundingClientRect = () => new DOMRect(0, -120, 500, 600);
      pager.getBoundingClientRect = () => new DOMRect(0, 480, 500, 70);
      invoke.mockClear();
      button.focus();
      fireEvent.click(button);
      expect(button).toHaveFocus();
      expect(pager.style.minHeight).toBe("70px");
      expect(reader.style.minHeight).toBe("600px");
      await deliver(() => read.resolve(page === -1));
      expect(pager.style.minHeight).toBe("");
      expect(reader.style.minHeight).toBe("");
      if (page === 1) {
        read = deferred<boolean>();
        fireEvent.click(expectSourceShortcut("跳到重试"));
        fireEvent.click(screen.getByRole("button", { name: "重试读取原文" }));
        expect(heading).toHaveFocus();
        await deliver(() => read.resolve(true));
      }
      const pane = screen.getByLabelText("日志原文");
      expect(pane).toHaveTextContent(page === 1 ? "A" : "P");
      expect(pane.scrollTop).toBe(page === 1 ? 0 : 1200);
      const request = [
        "source_page",
        { id: doc.id, index: 0, sample: "first", page },
      ];
      expect(invoke.mock.calls).toEqual(
        page === 1 ? [request, request] : [request],
      );
    },
  );

  function reenterReader() {
    const heading = screen.getByRole("heading", { name: "原文上下文" });
    expect(heading).toHaveFocus();
    fireEvent.keyDown(heading, { key: "Escape" });
    const row = screen.getByRole("button", { name: /orders.Service/ });
    expect(row).toHaveFocus();
    fireEvent.keyDown(row, { key: "Enter", ctrlKey: true });
    expect(heading).toHaveFocus();
    return heading;
  }

  it.each(["success", "failure", "file alert"])(
    "preserves a new reader entry during a pending byte jump (%s)",
    async (outcome) => {
      const read = deferred<void>();
      const destination = {
        page: 1,
        evidence: {
          ...evidence,
          start: "8192",
          bytes: [66, 67],
          selectedEnd: 0,
          previous: true,
        },
      };
      let attempts = 0;
      const invoke = await openScopedSample(
        () => evidence,
        async () => {
          await read.promise;
          if (++attempts === 1 && outcome === "failure") throw temporary;
          return destination;
        },
      );
      const skip = expectSourceShortcut("跳到原文");
      locateByte("8193");
      expectSourceShortcut("正在读取", skip);
      const heading = screen.getByRole("heading", { name: "原文上下文" });
      if (outcome === "file alert") {
        invoke.mockResolvedValueOnce(undefined).mockRejectedValueOnce(changed);
        fireEvent.keyDown(heading, { key: "o", ctrlKey: true });
        fireEvent.click(
          await screen.findByRole("button", { name: "返回原文" }),
        );
      } else reenterReader();
      expect(heading).toHaveFocus();
      const before = invoke.mock.calls.length;
      const reveal = trackScroll();
      await act(async () => read.resolve());
      expect(heading).toHaveFocus();
      expect(reveal).not.toHaveBeenCalled();
      expect(invoke).toHaveBeenCalledTimes(before);
      if (outcome === "failure") {
        expectSourceShortcut("跳到重试", skip);
        fireEvent.click(skip);
        const retry = screen.getByRole("button", { name: "重试读取原文" });
        expect(retry).toHaveFocus();
        expect(invoke).toHaveBeenCalledTimes(before);
        fireEvent.click(retry);
        expectSourceShortcut("正在读取", skip);
        await screen.findByLabelText("日志原文");
        expect(invoke.mock.calls.slice(before)).toEqual([
          [
            "source_at_byte",
            { id: doc.id, index: 0, sample: "first", offset: "8193" },
          ],
        ]);
      } else {
        fireEvent.click(screen.getByRole("button", { name: "跳到标记" }));
        expect(invoke).toHaveBeenCalledTimes(before);
      }
      expectSourceShortcut("跳到标记", skip);
      const pane = screen.getByLabelText("日志原文");
      expect(pane).toHaveFocus();
      expect(pane.querySelector("[data-byte-target]")).toHaveTextContent("43");
      expect(byteField()).toHaveValue("8193");
    },
  );

  it.each(["segment", "retry", "retry failure"])(
    "preserves a new reader entry during a pending page read (%s)",
    async (action) => {
      const read = deferred<void>();
      let attempts = 0;
      const invoke = await openScopedSample(async ({ page }) => {
        const sample = { ...evidence, sampleEndPage: 1, sampleEnd: "8193" };
        if (!page) return sample;
        if (++attempts === 1 && action !== "segment") throw temporary;
        await read.promise;
        if (action === "retry failure") throw temporary;
        return { ...sample, start: "8192", previous: true, bytes: [66] };
      });
      if (action === "segment") {
        fireEvent.change(screen.getByLabelText("样本段号"), {
          target: { value: "2" },
        });
        fireEvent.click(screen.getByLabelText("跳转样本段号"));
      } else {
        fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
        fireEvent.click(
          await screen.findByRole("button", { name: "重试读取原文" }),
        );
      }
      const before = invoke.mock.calls.length;
      const heading = reenterReader();
      const reveal = trackScroll();
      await act(async () => read.resolve());
      expect(heading).toHaveFocus();
      expect(reveal).not.toHaveBeenCalled();
      if (action === "retry failure") {
        expect(
          screen.getByRole("button", { name: "重试读取原文" }),
        ).toBeEnabled();
      } else {
        expect(screen.getByLabelText("日志原文")).toHaveTextContent("B");
        expect(screen.getByLabelText("样本段号")).toHaveValue("2");
      }
      expect(invoke).toHaveBeenCalledTimes(before);
    },
  );

  it("returns on Escape before a source reply and follows the current pattern across replacement", async () => {
    const late = deferred<unknown>();
    let id = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, id: String(++id), groups: 2 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return {
          total: 2,
          rows: [group, { ...group, index: 1, logger: "second" }],
        };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") {
        if (args.index === 1) throw temporary;
        return args.id === "1" ? late.promise : evidence;
      }
    });
    render(<App />);
    openFile();
    const key = { key: "Escape" };
    const open = { key: "Enter", ctrlKey: true };
    const first = await screen.findByRole("button", { name: /orders.Service/ });
    fireEvent.keyDown(first, open);
    fireEvent.keyDown(screen.getByRole("heading", { name: "原文上下文" }), key);
    expect(first).toHaveFocus();
    await act(async () => late.resolve(evidence));
    expect(first).toHaveFocus();
    const second = resultRows("故障模式列表")[1];
    fireEvent.keyDown(second, open);
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    retry.focus();
    fireEvent.keyDown(retry, key);
    expect(second).toHaveFocus();
    openFile();
    await waitFor(() => expect(first).not.toBeInTheDocument());
    const next = await screen.findByRole("button", { name: /orders.Service/ });
    fireEvent.keyDown(next, open);
    const source = await screen.findByLabelText("日志原文");
    source.focus();
    fireEvent.keyDown(source, key);
    expect(next).toHaveFocus();
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(3);
  });

  it("jumps to the reader only on explicit pattern actions and never waits for source bytes to move focus", async () => {
    const pending = deferred<unknown>();
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 2 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return {
          total: 2,
          rows: [group, { ...group, index: 1, logger: "other.Service" }],
        };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "source_page") {
        if (args.index === 0) return pending.promise;
        throw temporary;
      }
    });
    render(<App />);
    openFile();
    const view = await screen.findByRole("button", { name: "查看所选原文" });
    expect(view).toBeDisabled();
    const [first, second] = resultRows("故障模式列表");
    const shortcut = { key: "Enter", ctrlKey: true };
    expect(first).toHaveAttribute("aria-keyshortcuts", "Control+Enter");
    expect(fireEvent.keyDown(resultRows("时间线分钟")[0], shortcut)).toBe(true);
    act(() => first.focus());
    fireEvent.keyDown(first, { ...shortcut, isComposing: true });
    expect(fireEvent.keyDown(first, { ...shortcut, repeat: true })).toBe(false);
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute("aria-pressed", "false");
    fireEvent.keyDown(first, shortcut);
    const reader = () => screen.getByRole("heading", { name: "原文上下文" });
    expect(reader()).toHaveFocus();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    const skip = expectSourceShortcut("正在读取");
    expectSourceLoading(true);
    expect(view).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "返回所选模式" }));
    expect(first).toHaveFocus();
    await act(async () => pending.resolve(evidence));
    expect(first).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("A");
    expectSourceShortcut("跳到原文", skip);
    expectSourceLoading(false);

    act(() => second.focus());
    fireEvent.click(second);
    expect(second).toHaveFocus();
    fireEvent.click(second);
    fireEvent.doubleClick(second);
    expect(reader()).toHaveFocus();
    await screen.findByRole("button", { name: "重试读取原文" });
    expect(reader()).toHaveFocus();
    expect(screen.getByRole("button", { name: "跳到重试" })).toBeEnabled();
    expect(second).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "返回所选模式" }));
    expect(second).toHaveFocus();
    fireEvent.click(resultRows("时间线分钟")[0]);
    expect(
      await screen.findByRole("button", { name: "查看所选原文" }),
    ).toBeDisabled();
    expect(screen.queryByRole("button", { name: "返回所选模式" })).toBeNull();
    // The scoped list needs space for the controls before the first click.
    const slot = screen.getByText(/选择下方的故障模式/).parentElement;
    expect(invoke.mock.calls.some(([cmd]) => cmd === "pattern_neighbors")).toBe(
      false,
    );
    fireEvent.click(resultRows("故障模式列表")[0]);
    await screen.findByLabelText("日志原文");
    expect(slot).toContainElement(screen.getByLabelText("所选模式的活跃分钟"));
    expect(screen.queryByText(/选择下方的故障模式/)).toBeNull();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_page")
        .map(([, args]) => [args.index, args.sample, args.page]),
    ).toEqual([
      [0, "first", 0],
      [1, "first", 0],
      [0, "first", 0],
    ]);
  });

  it("labels each distinct activity minute with its own exact pattern count before navigation", async () => {
    const global = "27021597764222985";
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, utc: true, events: global };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return { total: 1, rows: [{ ...group, count: global, global }] };
      if (cmd === "pattern_activity")
        return {
          activeMinutes: 3,
          untimed: "0",
          range: {
            first: minute(-60),
            firstCount: "9007199254740993",
            last: minute(60),
            lastCount: "9007199254740995",
            peak: minute(0),
            count: "9007199254740997",
          },
        };
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    const actions = within(
      await screen.findByLabelText("模式活动"),
    ).getAllByRole("button");
    expect(actions).toHaveLength(3);
    for (const [index, [label, time, count]] of [
      ["最早", "1969-12-31 23:59", "9,007,199,254,740,993"],
      ["峰值", "1970-01-01 00:00", "9,007,199,254,740,997"],
      ["最晚", "1970-01-01 00:01", "9,007,199,254,740,995"],
    ].entries()) {
      const action = actions[index]!;
      expect(action).toHaveAccessibleName(
        `定位此模式${label}，${time} UTC，${count} 次`,
      );
      expect(action).toHaveTextContent(`${label} ${time} · ${count} 次`);
      expect(within(action).getByText(`${count} 次`)).toBeVisible();
    }
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
    ).toHaveLength(1);
    expect(invoke.mock.calls.some(([cmd]) => cmd === "pattern_neighbors")).toBe(
      false,
    );
  });

  it("locates the peak on both pages and retries just the scoped patterns, preserving the evidence page", async () => {
    let fail = true;
    const row = { ...group, index: 40, global: "4" };
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 41 };
      if (cmd === "timeline_page")
        return {
          total: 17,
          rows: [{ ...timeline.rows[0], start: args.page ? 0 : -3600 }],
        };
      if (cmd === "pattern_page") {
        if (args.bucket === 0 && fail) {
          fail = false;
          throw temporary;
        }
        return args.bucket === null
          ? {
              total: 41,
              rows: args.page === 2 ? [{ ...row, count: "4" }] : [group],
            }
          : {
              total: 22,
              rows: [
                { ...group, index: 39, logger: "other.Service" },
                { ...row, count: "3" },
              ],
            };
      }
      if (cmd === "pattern_neighbors") return { ...neighbors, globalPage: 2 };
      if (cmd === "pattern_activity")
        return {
          activeMinutes: 2,
          untimed: "0",
          range: {
            first: minute(-3600),
            firstCount: "1",
            last: minute(0, 1, 1),
            lastCount: "3",
            peak: minute(0, 1, 1),
            count: "3",
          },
        };
      if (cmd === "source_page")
        return args.page
          ? {
              ...evidence,
              start: "8192",
              previous: true,
              bytes: [255],
              invalidUtf8: 0,
              selectedEnd: 0,
            }
          : evidence;
    });
    render(<App />);
    openFile();
    const input = await screen.findByRole("textbox", { name: "模式页码" });
    fireEvent.change(input, { target: { value: "3" } });
    fireEvent.submit(input.closest("form")!);
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "末个样本" }));
    await screen.findByLabelText("日志原文");
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    const source = screen.getByLabelText("日志原文");
    expect(source).toHaveTextContent("ff");
    const actions = within(screen.getByLabelText("模式活动")).getAllByRole(
      "button",
    );
    expect(actions).toHaveLength(2);
    expect(actions[0]).toHaveAccessibleName(
      "定位此模式最早，1969-12-31 23:00 日志本地时间，1 次",
    );
    const peak = screen.getByRole("button", {
      name: /定位此模式最晚 · 峰值，1970-01-01 00:00 日志本地时间，3 次/,
    });
    fireEvent.click(peak);
    expect(screen.getByRole("heading", { name: "事件时间线" })).toHaveFocus();
    const retry = await screen.findByRole("button", {
      name: "重试读取故障模式",
    });
    const destination = await screen.findByRole("button", {
      name: /^1970-01-01 00:00/,
      pressed: true,
    });
    expect(destination).toHaveFocus();
    expectFreshEnter(destination);
    const back = screen.getByRole("button", { name: "返回所选模式" });
    source.focus();
    fireEvent.keyDown(source, { key: "Escape" });
    expect(screen.getByRole("heading", { name: "故障模式" })).toHaveFocus();
    fireEvent.click(back);
    expect(screen.getByRole("heading", { name: "故障模式" })).toHaveFocus();
    fireEvent.click(retry);
    const selected = await screen.findByRole("button", {
      name: /orders.Service/,
      pressed: true,
    });
    expect(selected).toHaveTextContent("3 / 4");
    expect(selected).toHaveFocus();
    expect(tabStops(resultRows("故障模式列表"))).toEqual([-1, 0]);
    expect(screen.getByRole("textbox", { name: "时间线页码" })).toHaveValue(
      "2",
    );
    expect(screen.getByRole("textbox", { name: "模式页码" })).toHaveValue("2");
    expect(
      screen.getByRole("button", { name: /^1970-01-01 00:00/, pressed: true }),
    ).toBeVisible();
    const calls = invoke.mock.calls.length;
    source.scrollTop = 57;
    fireEvent.click(screen.getByRole("button", { name: "查看所选原文" }));
    expect(screen.getByRole("heading", { name: "原文上下文" })).toHaveFocus();
    fireEvent.click(back);
    expect(selected).toHaveFocus();
    expect(source.scrollTop).toBe(57);
    fireEvent.click(peak);
    expect(destination).toHaveFocus();
    expect(invoke).toHaveBeenCalledTimes(calls);
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(screen.getByRole("button", { name: "末个样本" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "十六进制" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_activity"),
    ).toHaveLength(1);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(3);
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "pattern_page")
        .map(([, args]) => [args.bucket, args.page]),
    ).toEqual([
      [null, 0],
      [null, 2],
      [0, 1],
      [0, 1],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "全部时间" }));
    expect(
      await screen.findByRole("textbox", { name: "模式页码" }),
    ).toHaveValue("1");
    expect(screen.queryByLabelText("日志原文")).toBeNull();
  });

  it.each(["focused", "left", "scrolled"])(
    "keeps a reader's destination visible when the neighbor hint wraps (%s)",
    async (action) => {
      const late = deferred<void>();
      bridge((cmd) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
        if (cmd === "pattern_activity") return activity;
        if (cmd === "source_page")
          return {
            ...evidence,
            sampleMinute: minute(60),
            sampleMinuteCount: "1",
            sampleTime: "1970-01-01 00:01:00.000",
          };
        if (cmd === "pattern_neighbors")
          return late.promise.then(() => ({
            ...neighbors,
            next: neighbor(minute(93780), "5"),
          }));
      });
      render(<App />);
      openFile();
      fireEvent.click(await screen.findByText("orders.Service"));
      fireEvent.click(
        await screen.findByRole("button", { name: "定位样本分钟" }),
      );
      const row = screen.getByRole("button", {
        name: /^1970-01-01 00:01/,
        pressed: true,
      });
      expect(row).toHaveFocus();
      const source = await screen.findByLabelText("日志原文");
      if (action === "left") source.focus();
      const y = window.innerHeight + (action === "scrolled" ? 200 : -16);
      row.getBoundingClientRect = () => new DOMRect(0, y, 300, 47);
      row.parentElement!.getBoundingClientRect = () =>
        new DOMRect(0, y - 218, 300, 265);
      const reveal = vi.fn();
      row.scrollIntoView = reveal;
      await act(async () => late.resolve());
      expect(action === "left" ? source : row).toHaveFocus();
      if (action === "focused")
        expect(reveal).toHaveBeenCalledExactlyOnceWith({
          block: "nearest",
          inline: "nearest",
        });
      else expect(reveal).not.toHaveBeenCalled();
    },
  );

  it.each(["scrolled", "failed"])(
    "does not focus a reader jump after leaving the timeline or a failed read (%s)",
    async (outcome) => {
      const late = deferred<void>();
      const target = minute(3600, 1);
      bridge((cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "pattern_page") return patterns;
        if (cmd === "pattern_activity") return activity;
        if (cmd === "pattern_neighbors") return neighbors;
        if (cmd === "source_page")
          return {
            ...evidence,
            sampleMinute: target,
            sampleMinuteCount: "1",
            sampleTime: "1970-01-01 01:00:00.000",
          };
        if (cmd === "timeline_page") {
          if (!args.page) return { ...timeline, total: 17 };
          return late.promise.then(() => {
            if (outcome === "failed") throw temporary;
            return {
              total: 17,
              rows: [{ ...timeline.rows[0], start: target.start }],
            };
          });
        }
      });
      render(<App />);
      openFile();
      fireEvent.click(await screen.findByText("orders.Service"));
      const heading = screen.getByRole("heading", { name: "事件时间线" });
      const panel = heading.closest("section")!;
      panel.getBoundingClientRect = () => new DOMRect(0, 100, 320, 702);
      fireEvent.click(
        await screen.findByRole("button", { name: "定位样本分钟" }),
      );
      expect(heading).toHaveFocus();
      expect(panel.style.minHeight).toBe("702px");
      if (outcome === "scrolled")
        heading.getBoundingClientRect = () => new DOMRect(0, -100, 120, 20);
      await act(async () => late.resolve());
      expect(heading).toHaveFocus();
      expect(panel.style.minHeight).toBe("");
      if (outcome === "failed")
        expect(
          screen.getByRole("button", { name: "重试读取时间线" }),
        ).toBeEnabled();
      else
        expect(
          screen.getByRole("button", {
            name: /^1970-01-01 01:00/,
            pressed: true,
          }),
        ).toBeVisible();
    },
  );

  async function startTimelineReplacement(invoke: ReturnType<typeof bridge>) {
    vi.useFakeTimers();
    invoke
      .mockResolvedValueOnce(undefined)
      .mockReturnValueOnce(deferred<null>().promise);
    await act(async () => openFile());
    const cancel = screen.getByRole("button", { name: "取消" });
    const bar = cancel.closest<HTMLElement>(".replacement-progress")!;
    bar.getBoundingClientRect = () =>
      new DOMRect(0, 0, 691, bar.querySelector('[role="alert"]') ? 120 : 77);
    // The focus margin is reserved space, not part of the sticky banner.
    const style = document.documentElement.style;
    const padding = style.scrollPaddingTop;
    style.scrollPaddingTop = "83px";
    onTestFinished(() => {
      style.scrollPaddingTop = padding;
    });
    return cancel;
  }

  it.each([
    [/定位样本分钟/, 3, "covered"],
    [/定位此模式最早/, 1, "edge"],
    [/定位此模式峰值/, 2, "partial"],
    [/定位样本分钟/, 3, "re-enter"],
    [/定位此模式最晚/, 3, "re-enter"],
    [/定位此模式最早/, 1, "retry and re-enter"],
    [/定位样本分钟/, 3, "retry and re-enter"],
    [/定位此模式峰值/, 2, "stay"],
    [/定位样本分钟/, 3, "retry"],
    [/定位此模式最晚/, 3, "repeat"],
  ] as const)(
    "respects heading focus during a delayed reader jump (%s, row %i, %s)",
    async (name, index, action) => {
      const late = deferred<void>();
      const retry = action.startsWith("retry");
      let fail = retry;
      const first = minute(3600, 1);
      const peak = minute(3660, 1);
      const last = minute(3720, 1);
      const rows = [3540, first.start, peak.start, last.start].map((start) => ({
        ...timeline.rows[0],
        start,
      }));
      const invoke = bridge((cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page") {
          if (!args.page) return { ...timeline, total: 20 };
          if (fail) {
            fail = false;
            throw temporary;
          }
          return late.promise.then(() => ({ total: 20, rows }));
        }
        if (cmd === "pattern_page") return patterns;
        if (cmd === "pattern_neighbors") return neighbors;
        if (cmd === "pattern_activity")
          return {
            activeMinutes: 3,
            untimed: "0",
            range: {
              first,
              firstCount: "1",
              last,
              lastCount: "1",
              peak,
              count: "2",
            },
          };
        if (cmd === "source_page")
          return {
            ...evidence,
            sampleMinute: last,
            sampleMinuteCount: "1",
            sampleTime: "1970-01-01 01:02:00.000",
          };
      });
      render(<App />);
      openFile();
      fireEvent.click(await screen.findByText("orders.Service"));
      const source = await screen.findByLabelText("日志原文");
      fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
      expect(source).toHaveTextContent("41");
      const heading = screen.getByRole("heading", { name: "事件时间线" });
      const jump = (destination: HTMLElement = heading) => {
        const button = screen.getByRole("button", { name });
        button.focus();
        fireEvent.click(button);
        expect(destination).toHaveFocus();
      };
      const covered = action === "covered" || action === "edge";
      if (covered || action === "partial")
        await startTimelineReplacement(invoke);
      const before = invoke.mock.calls.length;
      jump();
      if (covered || action === "partial") {
        const bottom = action === "covered" ? 68 : action === "edge" ? 77 : 78;
        heading.getBoundingClientRect = () =>
          new DOMRect(0, bottom - 20, 200, 20);
      }
      if (retry) {
        if (action === "retry") reenterList(heading);
        const button = await screen.findByRole("button", {
          name: "重试读取时间线",
        });
        expect(heading).toHaveFocus();
        button.focus();
        fireEvent.click(button);
        expect(heading).toHaveFocus();
      }
      const reentered = action.endsWith("re-enter");
      const reveal = covered
        ? trackScroll()
        : reentered && reenterList(heading);
      if (action === "repeat") {
        reenterList(heading);
        jump();
      }
      const top = vi
        .spyOn(HTMLElement.prototype, "offsetTop", "get")
        .mockReturnValue(180);
      onTestFinished(() => top.mockRestore());
      await act(async () => late.resolve());
      const buttons = resultRows("时间线分钟");
      const row = buttons[index];
      expect(row).toHaveAttribute("aria-pressed", "true");
      expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([row]);
      expect(row.parentElement!.scrollTop).toBe(180);
      expect(reentered || covered ? heading : row).toHaveFocus();
      if (reveal) expect(reveal).not.toHaveBeenCalled();
      // A fresh reader action reveals the heading before handing off focus.
      if (covered)
        heading.getBoundingClientRect = () => new DOMRect(0, 83, 200, 20);
      jump(row);
      expect(
        screen.getByText("orders.Service").closest("button"),
      ).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(source).toHaveTextContent("41");
      expect(
        screen.getByRole("button", { name: "首个样本", pressed: true }),
      ).toBeVisible();
      const id = doc.id,
        bucket = rows[index].start;
      const request = ["timeline_page", { id, page: 1 }];
      expect(invoke.mock.calls.slice(before)).toEqual([
        ["pattern_neighbors", { id, bucket, index: 0 }],
        request,
        ["pattern_page", { id, bucket, page: 0 }],
        ...(retry ? [request] : []),
      ]);
    },
  );

  it("keeps the latest activity jump and user focus across out-of-order replies", async () => {
    const obsolete = deferred<void>(),
      current = deferred<void>();
    const huge = "9007199254740993";
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, utc: true };
      if (cmd === "timeline_page") {
        if (args.page === 1)
          return obsolete.promise.then(() => {
            throw expired;
          });
        if (args.page === 2)
          return current.promise.then(() => ({
            total: 33,
            rows: [{ ...timeline.rows[0], start: 7200 }],
          }));
        return timeline;
      }
      if (cmd === "pattern_page") {
        if (args.bucket === 3600)
          return obsolete.promise.then(() => ({ total: 0, rows: [] }));
        return patterns;
      }
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity")
        return {
          activeMinutes: 3,
          untimed: "0",
          range: {
            first: minute(60),
            firstCount: "1",
            last: minute(7200, 2),
            lastCount: "1",
            peak: minute(3600, 1),
            count: huge,
          },
        };
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    const summary = within(await screen.findByLabelText("模式活动"));
    expect(summary.getAllByRole("button")).toHaveLength(3);
    fireEvent.click(
      summary.getByRole("button", {
        name: /峰值.*UTC，9,007,199,254,740,993 次/,
      }),
    );
    fireEvent.click(summary.getByRole("button", { name: /最晚/ }));
    const source = screen.getByLabelText("日志原文");
    source.focus();
    await act(async () => current.resolve());
    await act(async () => obsolete.resolve());
    expect(source).toHaveFocus();
    expect(
      screen.getByRole("button", { name: /^1970-01-01 02:00/, pressed: true }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: /orders.Service/, pressed: true }),
    ).toBeVisible();
    fireEvent.click(summary.getByRole("button", { name: /最早/ }));
    const first = await screen.findByRole("button", {
      name: /^1970-01-01 00:01/,
      pressed: true,
    });
    expect(first).toHaveFocus();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "timeline_page")
        .map(([, args]) => args.page),
    ).toEqual([0, 1, 2, 0]);
  });

  const untimedLabel = "全文件未计入时间线的事件";
  function expectUntimedRows(...rows: string[][]) {
    const details = screen.getByText(untimedLabel).closest("details")!;
    expect(details).toHaveAttribute("open");
    const table = within(details).getByRole("table") as HTMLTableElement;
    expect(
      Array.from(table.rows, (row) =>
        Array.from(row.cells, (cell) => cell.textContent),
      ),
    ).toEqual([["原因", "WARN", "ERROR", "模式次数"], ...rows]);
  }

  it("keeps overlapping untimed series separate from event totals and minute filters", async () => {
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return {
          ...doc,
          missing: "4",
          invalid: "10",
          missingSeries: { warn: "1", error: "2", patterns: "3" },
          invalidSeries: { warn: "4", error: "5", patterns: "6" },
          grouping: {
            ...zeroGrouping,
            eligible: "10",
            noFailureEvidence: "31",
          },
        };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    const row = await screen.findByRole("button", {
      name: /^1970-01-01 00:01/,
    });
    const summary = screen.getByText(untimedLabel);
    const details = summary.closest("details")!;
    expect(
      details.closest("section")?.querySelector("footer"),
    ).toHaveTextContent("缺失时间 4 · 无效时间 10");
    expect(details.querySelector("p")).toHaveTextContent(
      /同一事件.*分钟峰值.*全文件/,
    );
    expectUntimedRows(["缺失时间", "1", "2", "3"], ["无效时间", "4", "5", "6"]);
    const before = invoke.mock.calls.length;
    fireEvent.click(summary);
    expect(invoke).toHaveBeenCalledTimes(before);
    fireEvent.click(row);
    await screen.findByRole("button", { name: /orders.Service/ });
    expect(
      screen.getByText(untimedLabel).closest("details"),
    ).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText(untimedLabel));
    expectUntimedRows(["缺失时间", "1", "2", "3"], ["无效时间", "4", "5", "6"]);
    expect(row).toHaveAttribute("aria-pressed", "true");
  });

  it("retries all-untimed activity without replacing evidence or rounding counts", async () => {
    let attempts = 0;
    const total = "9007199254740993";
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return {
          ...doc,
          events: total,
          invalid: total,
          invalidSeries: { ...zeroSeries, patterns: total },
          grouping: { ...zeroGrouping, eligible: total },
        };
      if (cmd === "timeline_page") return { total: 0, rows: [] };
      if (cmd === "pattern_page")
        return { total: 1, rows: [{ ...group, count: total, global: total }] };
      if (cmd === "source_page") return evidence;
      if (cmd === "pattern_activity") {
        if (++attempts < 3) throw temporary;
        return { activeMinutes: 0, untimed: total, range: null };
      }
    });
    render(<App />);
    openFile();
    await screen.findByRole("button", { name: /orders.Service/ });
    expectUntimedRows(["无效时间", "0", "0", "9,007,199,254,740,993"]);
    expect(screen.queryByRole("group", { name: "全文件分钟峰值" })).toBeNull();
    expect(screen.queryByLabelText("定位分钟（日志本地时间）")).toBeNull();
    expect(invoke.mock.calls.some(([cmd]) => cmd === "pattern_activity")).toBe(
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: /orders.Service/ }));
    const source = await screen.findByLabelText("日志原文");
    const action = { name: "重试读取模式活动" };
    const retry = await screen.findByRole("button", action);
    expectFreshEnter(retry);
    fireEvent.click(retry);
    const reveal = trackScroll();
    const again = await screen.findByRole("button", action);
    expectRetryReveal(reveal, again);
    fireEvent.click(again);
    const summary = await screen.findByLabelText("模式活动");
    expect(attempts).toBe(3);
    expect(summary).toHaveTextContent("没有可定位的分钟");
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent("无有效时间 9,007,199,254,740,993 次");
    expect(summary).not.toHaveTextContent("峰值");
    expect(within(summary).queryByRole("button")).toBeNull();
    const before = invoke.mock.calls.length;
    expect(fireEvent.keyDown(summary, { key: "Escape" })).toBe(false);
    expect(resultRows("故障模式列表")[0]).toHaveFocus();
    expect(invoke).toHaveBeenCalledTimes(before);
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(1);
  });

  it("ignores retired activity failures, keeps epoch zero and retires a stale selection", async () => {
    const retired = deferred<void>();
    let first = true;
    bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 2, utc: true };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return {
          total: 2,
          rows: [group, { ...group, index: 1, logger: "other.Service" }],
        };
      if (cmd === "source_page") return evidence;
      if (cmd === "pattern_activity") {
        if (args.index === 1)
          return {
            activeMinutes: 1,
            untimed: "0",
            range: {
              first: minute(0),
              firstCount: "3",
              last: minute(0),
              lastCount: "3",
              peak: minute(0),
              count: "3",
            },
          };
        if (!first) throw changed;
        first = false;
        return retired.promise.then(() => {
          throw expired;
        });
      }
    });
    render(<App />);
    openFile();
    const orders = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    fireEvent.click(orders);
    await screen.findByText("正在读取模式活动…");
    fireEvent.click(screen.getByRole("button", { name: /other.Service/ }));
    const summary = await screen.findByLabelText("模式活动");
    await act(async () => retired.resolve());
    expect(summary).toBeVisible();
    expect(summary).toHaveTextContent("此模式 · 全文件 · UTC");
    expect(summary).toHaveTextContent("峰值 1970-01-01 00:00 · 3 次");
    expect(within(summary).getByRole("button")).toHaveAccessibleName(
      "定位此模式峰值，1970-01-01 00:00 UTC，3 次",
    );
    expect(summary).not.toHaveTextContent(/最早|最晚|无有效时间/);
    expect(within(summary).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(orders);
    expect(await screen.findByRole("alert")).toHaveTextContent(changed.message);
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(screen.queryByLabelText("模式活动")).toBeNull();
  });

  const earlier = { start: -60, page: 0 };
  const later = { start: 60, page: 1 };
  const distant = { start: 1800, page: 2 };
  const hit = (exact: typeof earlier) => ({
    exact,
    previous: null,
    next: null,
  });
  async function openLocator(
    lookup: (start: number) => unknown,
    utc = false,
    beforeLastPage?: () => Promise<void>,
    warnPeak: Summary["warnPeak"] = null,
  ) {
    const invoke = bridge(async (cmd, args) => {
      if (cmd === "open_log") return { ...doc, utc, warnPeak };
      if (cmd === "timeline_page") {
        if (args.page === distant.page) await beforeLastPage?.();
        const starts = [[earlier.start], [later.start], [1740, distant.start]];
        return {
          total: 34,
          rows: starts[Number(args.page)].map((start) => ({
            ...timeline.rows[0],
            start,
          })),
        };
      }
      if (cmd === "locate_minute") return lookup(Number(args.start));
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    await screen.findByRole("button", { name: /^1969-12-31 23:59/ });
    const field = () =>
      screen.getByLabelText(
        utc ? "定位分钟（UTC）" : "定位分钟（日志本地时间）",
      );
    function submit(value: string) {
      field().focus();
      fireEvent.change(field(), { target: { value } });
      fireEvent.submit(field().closest("form")!);
    }
    const requests = (command: string) =>
      invoke.mock.calls
        .filter(([cmd]) => cmd === command)
        .map(([, args]) => args);
    return { field, submit, requests, invoke };
  }

  function minuteViewport(field: HTMLElement) {
    vi.stubGlobal("innerHeight", 520);
    vi.stubGlobal("scrollY", 0);
    const scroll = vi.fn((_: number, delta: number) => {
      vi.stubGlobal("scrollY", window.scrollY + delta);
    });
    vi.stubGlobal("scrollBy", scroll);
    field.getBoundingClientRect = () =>
      new DOMRect(0, 486 - window.scrollY, 160, 28);
    const measure = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (!this.closest(".minute-locator")) return new DOMRect();
        const top = 520 - window.scrollY;
        if (this.matches(".minute-options"))
          return new DOMRect(0, top, 320, 85);
        if (this.matches('[role="alert"]')) return new DOMRect(0, top, 320, 54);
        if (this.matches('[role="status"]'))
          return new DOMRect(0, top, 320, 20);
        return new DOMRect();
      });
    onTestFinished(() => measure.mockRestore());
    return scroll;
  }

  it("reveals minute lookup progress and then both choices at the bottom edge", async () => {
    const reply = deferred<unknown>();
    const { field, submit, requests } = await openLocator(() => reply.promise);
    const scroll = minuteViewport(field());
    submit("1970-01-01 00:00");
    const loading = screen.getByText("正在定位分钟…");
    expect.soft(loading.getBoundingClientRect().bottom).toBe(516);
    await act(async () =>
      reply.resolve({ exact: null, previous: earlier, next: later }),
    );
    const options = screen
      .getByText("该分钟没有时间线记录")
      .closest(".minute-options")!;
    expect(options.querySelectorAll("button")).toHaveLength(2);
    expect(options.getBoundingClientRect().bottom).toBe(516);
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(field()).toHaveFocus();
    expect(requests("locate_minute")).toHaveLength(1);
    expect(requests("timeline_page")).toHaveLength(1);
  });

  it("reveals the minute lookup failure and restores visible focus while retrying", async () => {
    const retry = deferred<unknown>();
    const lookup = vi.fn(() => retry.promise).mockRejectedValueOnce(temporary);
    const { field, submit, requests } = await openLocator(lookup);
    const scroll = minuteViewport(field());
    submit("1970-01-01 00:00");
    const button = await screen.findByText("重试定位分钟");
    expect
      .soft(screen.getByRole("alert").getBoundingClientRect().bottom)
      .toBe(516);
    act(() => button.focus());
    vi.stubGlobal("scrollY", 516);
    fireEvent.click(button);
    expect(screen.getByText("正在定位分钟…")).toBeVisible();
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("1970-01-01 00:00");
    expect(field().getBoundingClientRect().top).toBe(4);
    expect(requests("locate_minute").map(({ start }) => start)).toEqual([0, 0]);
    scroll.mockClear();
    await act(async () =>
      retry.resolve({ exact: null, previous: earlier, next: later }),
    );
    expect(screen.getByText("该分钟没有时间线记录")).toBeVisible();
    expect(scroll).not.toHaveBeenCalled();
  });

  it.each(["scroll", "focus"])(
    "respects a change of %s during a delayed minute lookup",
    async (change) => {
      const reply = deferred<unknown>();
      const { field, submit } = await openLocator(() => reply.promise);
      const scroll = minuteViewport(field());
      submit("1970-01-01 00:00");
      const button = screen.getByRole("button", { name: "定位" });
      if (change === "scroll") {
        vi.stubGlobal("scrollY", window.scrollY + 8);
        fireEvent.scroll(window);
      } else act(() => button.focus());
      scroll.mockClear();
      await act(async () =>
        reply.resolve({ exact: null, previous: earlier, next: later }),
      );
      expect(screen.getByText("该分钟没有时间线记录")).toBeVisible();
      expect(scroll).not.toHaveBeenCalled();
      expect(change === "scroll" ? field() : button).toHaveFocus();
    },
  );

  it.each(["hidden", "covered", "partial", "loading adjustment"])(
    "keeps evidence on a repeated exact minute lookup (%s)",
    async (view) => {
      const reply = deferred<unknown>();
      const { field, submit, invoke } = await openLocator(() => reply.promise);
      const [row] = resultRows("时间线分钟");
      fireEvent.click(row);
      fireEvent.click(await screen.findByText("orders.Service"));
      const source = await screen.findByLabelText("日志原文");
      if (view === "covered" || view === "partial")
        await startTimelineReplacement(invoke);
      const input = field();
      const scroll = minuteViewport(input);
      invoke.mockClear();
      submit("1969-12-31 23:59");
      expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 24);
      if (view === "loading adjustment") {
        // The viewport shrank, but only the loading message moved the window.
        vi.stubGlobal("innerHeight", 450);
      } else {
        // The banner ends at 77, before the 83px scroll padding.
        const bottom = view === "hidden" ? 0 : view === "covered" ? 77 : 78;
        vi.stubGlobal("scrollY", 514 - bottom);
        fireEvent.scroll(window);
      }
      const reveal = trackScroll();
      await act(async () => reply.resolve(hit(earlier)));
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(row).toHaveAttribute("aria-pressed", "true");
      expect(invoke.mock.calls).toEqual([
        ["locate_minute", { id: doc.id, start: earlier.start }],
      ]);
      expect(scroll).toHaveBeenCalledTimes(1);
      const away = view === "hidden" || view === "covered";
      expect(away ? input : row).toHaveFocus();
      expect(reveal.mock.contexts).toEqual(away ? [] : [row]);
    },
  );

  it("selects a new exact minute on the current page without scrolling back", async () => {
    const reply = deferred<unknown>();
    const { field, submit, requests } = await openLocator(() => reply.promise);
    const scroll = minuteViewport(field());
    const heading = screen.getByRole("heading", { name: "事件时间线" });
    const focus = vi.spyOn(heading, "focus");
    submit("1969-12-31 23:59");
    vi.stubGlobal("scrollY", 530);
    fireEvent.scroll(window);
    const reveal = trackScroll();
    await act(async () => reply.resolve(hit(earlier)));
    expect(heading).toHaveFocus();
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    expect(reveal).not.toHaveBeenCalled();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(resultRows("时间线分钟")[0]).toHaveAttribute("aria-pressed", "true");
    expect(requests("timeline_page")).toHaveLength(1);
    expect(requests("pattern_page").map((a) => a.bucket)).toEqual([null, -60]);
  });

  it.each(["success", "retry"])(
    "respects scrolling during an exact minute lookup through page load (%s)",
    async (outcome) => {
      const reply = deferred<unknown>();
      const page = deferred<void>();
      const lookup = vi.fn(() => reply.promise);
      const read = vi.fn(() => page.promise);
      const retry = outcome === "retry";
      if (retry) {
        lookup.mockRejectedValueOnce(temporary);
        read.mockImplementationOnce(async () => {
          await page.promise;
          throw temporary;
        });
      }
      const { field, submit, requests } = await openLocator(
        lookup,
        false,
        read,
      );
      const scroll = minuteViewport(field());
      vi.stubGlobal("innerHeight", 430);
      submit("1970-01-01 00:30");
      if (retry) {
        const button = await screen.findByText("重试定位分钟");
        button.focus();
        fireEvent.click(button);
      }
      expect(field()).toHaveFocus();
      // Scroll the field below the window but leave the heading in view.
      vi.stubGlobal("scrollY", 0);
      fireEvent.scroll(window);
      scroll.mockClear();
      const reveal = trackScroll();
      const heading = screen.getByRole("heading", { name: "事件时间线" });
      heading.getBoundingClientRect = () => new DOMRect(0, 360, 200, 20);
      await act(async () => reply.resolve(hit(distant)));
      expect(heading).toHaveFocus();
      expect(requests("timeline_page").map((a) => a.page)).toEqual([0, 2]);
      const top = vi
        .spyOn(HTMLElement.prototype, "offsetTop", "get")
        .mockReturnValue(180);
      onTestFinished(() => top.mockRestore());
      await act(async () => page.resolve());
      expect(heading).toHaveFocus();
      expect(reveal).not.toHaveBeenCalled();
      expect(scroll).not.toHaveBeenCalled();
      if (retry) {
        const button = screen.getByRole("button", { name: "重试读取时间线" });
        button.focus();
        await act(async () => fireEvent.click(button));
      }
      const rows = resultRows("时间线分钟");
      expect(tabStops(rows)).toEqual([-1, 0]);
      expect(rows[1]).toHaveAttribute("aria-pressed", "true");
      expect(rows[1].parentElement!.scrollTop).toBe(180);
      expect(retry ? rows[1] : heading).toHaveFocus();
      expect(requests("locate_minute")).toHaveLength(retry ? 2 : 1);
      expect(requests("timeline_page").map((a) => a.page)).toEqual(
        retry ? [0, 2, 2] : [0, 2],
      );
      expect(requests("pattern_page").map((a) => a.bucket)).toEqual([
        null,
        1800,
      ]);
    },
  );

  it.each(["invalid", "gap", "pending", "retry"])(
    "keeps the clicked minute in place when retiring locator feedback (%s)",
    async (state) => {
      const late = deferred<unknown>();
      const { field, submit, requests } = await openLocator(() => {
        if (state === "retry") throw temporary;
        if (state === "pending") return late.promise;
        return { exact: null, previous: earlier, next: later };
      });
      submit(state === "invalid" ? "!" : "1970-01-01 00:00");
      if (state === "gap") await screen.findByText("该分钟没有时间线记录");
      if (state === "retry") await screen.findByText("重试定位分钟");
      const form = () => field().closest("form")!;
      const main = screen.getByRole("main");
      const [row] = resultRows("时间线分钟");
      form().getBoundingClientRect = () => new DOMRect(0, -100, 600, 96);
      main.getBoundingClientRect = () => new DOMRect(0, -462, 660, 1120);
      vi.stubGlobal("scrollY", 530);
      vi.stubGlobal("innerHeight", 520);
      act(() => row.focus());
      if (state === "pending") {
        expect(screen.queryByText("正在定位分钟…")).toBeNull();
        expect(form().style.minHeight).toBe("96px");
      }
      fireEvent.click(row, { detail: 1 });
      expect(form().style.minHeight).toBe("96px");
      expect(main.style.minHeight).toBe("982px");
      expect(form().querySelector("[role]")).toBeNull();
      await act(async () => late.resolve(hit(distant)));
      expect(row).toHaveFocus();
      expect(row).toHaveAttribute("aria-pressed", "true");
      expect(requests("timeline_page")).toHaveLength(1);
      expect(requests("pattern_page").map((args) => args.bucket)).toEqual([
        null,
        -60,
      ]);
      expect(main.style.minHeight).toBe("982px");
      fireEvent.resize(window);
      expect(main.style.minHeight).toBe("");
      expect(form().style.minHeight).toBe("");
      expect(row).toHaveFocus();
    },
  );

  it.each([
    ["pointer", "success", "resize"],
    ["pointer", "fileChanged", "refocus"],
    ["keyboard", "success", "none"],
  ])(
    "keeps timeline paging stable when leaving a pending minute lookup by %s (%s, %s)",
    async (input, result, release) => {
      const late = deferred<void>();
      const { field, submit, requests } = await openLocator(async () => {
        await late.promise;
        if (result === "fileChanged") throw changed;
        return hit(distant);
      });
      submit("1970-01-01 00:30");
      expect(screen.getByText("正在定位分钟…")).toBeVisible();
      const form = field().closest("form")!;
      form.getBoundingClientRect = () => new DOMRect(0, 0, 600, 87.5);
      const next = screen.getByRole("button", { name: "时间线下一页" });
      const main = screen.getByRole("main");
      // jsdom does not propagate a pointer press to :active ancestors.
      const matches = main.matches.bind(main);
      const press = vi
        .spyOn(main, "matches")
        .mockImplementation((selector) =>
          selector === ":active" ? input === "pointer" : matches(selector),
        );
      act(() => next.focus());
      const height = input === "pointer" ? "87.5px" : "";
      expect(screen.queryByText("正在定位分钟…")).toBeNull();
      expect(form.style.minHeight).toBe(height);
      await act(async () => late.resolve());
      expect(next).toHaveFocus();
      expect(field()).toHaveValue("1970-01-01 00:30");
      expect(form.style.minHeight).toBe(height);
      expect(requests("timeline_page")).toHaveLength(1);
      press.mockRestore();
      if (release === "resize") fireEvent.resize(window);
      if (release === "refocus") act(() => field().focus());
      expect(form.style.minHeight).toBe("");
    },
  );

  it("retires minute options and pending results on multiline edits without losing evidence", async () => {
    const exact = deferred<unknown>(),
      stale = deferred<void>();
    const { field, submit, invoke } = await openLocator((start) => {
      if (start === 0) return { exact: null, previous: earlier, next: later };
      if (start === 60) return exact.promise;
      return stale.promise.then(() => {
        throw changed;
      });
    });
    const row = screen.getByRole("button", { name: /^1969-12-31 23:59/ });
    fireEvent.click(row);
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    const source = await screen.findByLabelText("日志原文");
    const before = invoke.mock.calls.length;
    submit("1970-01-01 00:00");
    await screen.findByText("该分钟没有时间线记录");
    rejectEdit(field(), "paste", "1970-01-01\n 00:01");
    expect(screen.queryByRole("button", { name: /^(前|后)一个 / })).toBeNull();
    fireEvent.submit(field().closest("form")!);
    submit("1970-01-01 00:01");
    rejectEdit(field(), "beforeinput", "1970-01-01 00:30\r");
    await act(async () => exact.resolve(hit(later)));
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("");
    submit("1970-01-01 00:30");
    rejectEdit(field(), "paste", "1970-01-01 00:30\n");
    await act(async () => stale.resolve());
    expect(field()).toHaveAccessibleDescription(/请输入有效的分钟/);
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field()).toHaveValue("1969-12-31 23:59");
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(invoke.mock.calls.slice(before)).toEqual(
      [0, 60, 1800].map((start) => ["locate_minute", { id: doc.id, start }]),
    );
  });

  it("ignores a late minute lookup after an overlong edit and accepts a retry", async () => {
    const late = deferred<unknown>();
    const { field, submit, requests } = await openLocator((start) =>
      start === 60 ? late.promise : hit(earlier),
    );
    submit("1970-01-01 00:01");
    rejectEdit(field(), "paste", "1".repeat(25));
    fireEvent.submit(field().closest("form")!);
    await act(async () => late.resolve(hit(later)));
    expect(field()).toHaveAccessibleDescription(/请输入有效的分钟/);
    expect(requests("timeline_page")).toHaveLength(1);
    submit("1969-12-31 23:59");
    expect(
      await screen.findByRole("button", {
        name: /^1969-12-31 23:59/,
        pressed: true,
      }),
    ).toHaveFocus();
    expect(requests("locate_minute").map(({ start }) => start)).toEqual([
      60, -60,
    ]);
  });

  it("keeps UTC evidence through repeated, invalid and missing minute lookups until an explicit choice", async () => {
    const { field, submit, requests } = await openLocator(
      (start) =>
        start === -60
          ? hit(earlier)
          : { exact: null, previous: earlier, next: later },
      true,
    );
    submit("1969-12-31T23:59");
    const selected = await screen.findByRole("button", {
      name: /^1969-12-31 23:59/,
      pressed: true,
    });
    expect(selected).toHaveFocus();
    expectFreshEnter(selected);
    expect(requests("locate_minute")).toEqual([{ id: doc.id, start: -60 }]);
    const scoped = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    fireEvent.keyDown(selected, { key: "ArrowRight" });
    expect(scoped).toHaveFocus();
    fireEvent.keyDown(scoped, { key: "ArrowLeft" });
    expect(selected).toHaveFocus();
    fireEvent.click(scoped);
    const source = await screen.findByLabelText("日志原文");
    fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
    submit("2025-02-29 00:00");
    expect(screen.getByRole("alert")).toBeVisible();
    expect(requests("locate_minute")).toHaveLength(1);
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field()).toHaveValue("1969-12-31 23:59");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "定位" }));
    await waitFor(() => expect(selected).toHaveFocus());
    expect(scoped).toHaveAttribute("aria-pressed", "true");
    expect(source).toHaveTextContent("41");
    submit("1970-01-01 00:00");
    expect(await screen.findByText("该分钟没有时间线记录")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "前一个 1969-12-31 23:59" }),
    ).toBeVisible();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(requests("timeline_page")).toHaveLength(1);
    expect(requests("pattern_page")).toHaveLength(2);
    expect(requests("source_page")).toHaveLength(1);
    fireEvent.click(
      screen.getByRole("button", { name: "后一个 1970-01-01 00:01" }),
    );
    const next = await screen.findByRole("button", {
      name: /^1970-01-01 00:01/,
      pressed: true,
    });
    expect(next).toHaveFocus();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(requests("pattern_page")[2]).toEqual({
      id: doc.id,
      bucket: 60,
      page: 0,
    });
  });

  it("keeps the investigation through unusable minute replies until an explicit retry and choice", async () => {
    let reply = deferred<unknown>();
    const { field, submit, invoke } = await openLocator(() => reply.promise);
    const [row] = resultRows("时间线分钟");
    fireEvent.click(row);
    const pattern = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    fireEvent.click(pattern);
    const source = await screen.findByLabelText("日志原文");
    const draft = "1970-01-01T00:00";
    const request = ["locate_minute", { id: doc.id, start: 0 }];
    const zero = { start: 0, page: 0 };
    const gap = { exact: null, previous: earlier, next: later };
    invoke.mockClear();
    submit(draft);
    for (const invalid of [
      hit(later),
      { ...hit(zero), previous: earlier },
      { exact: zero },
      hit({ start: 0, page: 3 }),
      { ...gap, next: { start: 1, page: 1 } },
      { ...gap, next: { start: 8_640_000_000_060, page: 1 } },
      { ...gap, previous: { start: -60, page: 0.5 } },
      { exact: null, previous: null, next: null },
      { ...gap, previous: later },
      { ...gap, next: zero },
      { ...gap, next: distant },
      { ...gap, previous: null },
      { ...gap, next: null },
    ]) {
      await act(async () => reply.resolve(invalid));
      const error = screen.getByRole("alert");
      expect(error).toHaveTextContent("未能确认分钟定位结果，请重试。");
      expect(field()).toHaveFocus();
      expect(field()).toHaveValue(draft);
      expect(row).toHaveAttribute("aria-pressed", "true");
      expect(pattern).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(screen.queryByText("该分钟没有时间线记录")).toBeNull();
      expect(invoke.mock.calls).toEqual([request]);
      invoke.mockClear();
      reply = deferred<unknown>();
      fireEvent.click(
        within(error).getByRole("button", { name: "重试定位分钟" }),
      );
    }
    await act(async () => reply.resolve(gap));
    const choice = screen.getByRole("button", {
      name: "后一个 1970-01-01 00:01",
    });
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(invoke.mock.calls).toEqual([request]);
    fireEvent.click(choice);
    expect(
      await screen.findByRole("button", {
        name: /^1970-01-01 00:01/,
        pressed: true,
      }),
    ).toHaveFocus();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
  });

  it("offers the first minute and same-page gap choices without fetching their pages", async () => {
    const { submit, requests } = await openLocator((start) =>
      start < earlier.start
        ? { exact: null, previous: null, next: earlier }
        : { exact: null, previous: later, next: { start: 180, page: 1 } },
    );
    submit("1969-12-31 23:58");
    expect(
      await screen.findByRole("button", { name: "后一个 1969-12-31 23:59" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /^前一个/ })).toBeNull();
    submit("1970-01-01 00:02");
    expect(
      await screen.findByRole("button", { name: "前一个 1970-01-01 00:01" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "后一个 1970-01-01 00:03" }),
    ).toBeVisible();
    expect(requests("timeline_page")).toHaveLength(1);
  });

  it("offers only the available neighbor beyond the last occupied minute", async () => {
    const { submit, requests } = await openLocator(() => ({
      exact: null,
      previous: distant,
      next: null,
    }));
    submit("1970-01-01 00:31");
    const previous = await screen.findByRole("button", {
      name: "前一个 1970-01-01 00:30",
    });
    expect(screen.queryByRole("button", { name: /^后一个/ })).toBeNull();
    expect(requests("timeline_page")).toHaveLength(1);
    fireEvent.click(previous);
    expect(screen.getByRole("heading", { name: "事件时间线" })).toHaveFocus();
    const row = await screen.findByRole("button", {
      name: /^1970-01-01 00:30/,
      pressed: true,
    });
    expect(row).toHaveFocus();
  });

  it("keeps a located minute failure under a growing banner until explicit retry", async () => {
    const page = deferred<void>();
    let attempts = 0;
    const { invoke, submit, requests } = await openLocator(
      () => hit(distant),
      false,
      async () => {
        await page.promise;
        if (++attempts === 1) throw temporary;
      },
    );
    const cancel = await startTimelineReplacement(invoke);
    await act(async () => submit("1970-01-01 00:30"));
    const heading = screen.getByRole("heading", { name: "事件时间线" });
    expect(heading).toHaveFocus();
    heading.getBoundingClientRect = () => new DOMRect(0, 90, 200, 20);
    invoke.mockRejectedValueOnce(temporary);
    await act(async () => fireEvent.click(cancel));
    expect(screen.getByText(/取消失败，可重试/)).toBeVisible();
    document.documentElement.style.scrollPaddingTop = "139px";
    const reveal = trackScroll();
    await act(async () => page.resolve());
    const retry = screen.getByRole("button", { name: "重试读取时间线" });
    expect(retry).toBeEnabled();
    expect(heading).toHaveFocus();
    expect(reveal).not.toHaveBeenCalled();
    heading.getBoundingClientRect = () => new DOMRect(0, 101, 200, 20);
    retry.focus();
    await act(async () => fireEvent.click(retry));
    expect(
      screen.getByRole("button", {
        name: /^1970-01-01 00:30/,
        pressed: true,
      }),
    ).toHaveFocus();
    expect(requests("timeline_page").map((a) => a.page)).toEqual([0, 2, 2]);
    expect(requests("locate_minute")).toHaveLength(1);
  });

  it.each(["stay", "retry", "leave", "return", "scroll"])(
    "respects focus while loading a located minute beyond the first row (%s)",
    async (action) => {
      const page = deferred<void>();
      let attempts = 0;
      const { submit, requests } = await openLocator(
        () => hit(distant),
        false,
        async () => {
          await page.promise;
          if (++attempts === 1 && action === "retry") throw temporary;
        },
      );
      submit("1970-01-01 00:30");
      const heading = screen.getByRole("heading", { name: "事件时间线" });
      await waitFor(() => expect(heading).toHaveFocus());
      const close = screen.getByRole("button", { name: "关闭文件" });
      if (action === "leave" || action === "return") act(() => close.focus());
      if (action === "return") act(() => heading.focus());
      if (action === "scroll")
        heading.getBoundingClientRect = () => new DOMRect(0, -100, 200, 20);
      await act(async () => page.resolve());
      if (action === "retry") {
        const retry = await screen.findByRole("button", {
          name: "重试读取时间线",
        });
        expect(retry).toHaveFocus();
        expectFreshEnter(retry);
        fireEvent.click(retry);
        expect(heading).toHaveFocus();
      }
      const row = await screen.findByRole("button", {
        name: /^1970-01-01 00:30/,
        pressed: true,
      });
      if (action === "leave") expect(close).toHaveFocus();
      else if (action === "return" || action === "scroll")
        expect(heading).toHaveFocus();
      else expect(row).toHaveFocus();
      expect(requests("timeline_page").map((a) => a.page)).toEqual(
        action === "retry" ? [0, 2, 2] : [0, 2],
      );
      expect(requests("locate_minute")).toHaveLength(1);
    },
  );

  it("checks the latest peak when two jumps share an in-flight timeline page", async () => {
    const pending = deferred<unknown>();
    const lookup = deferred<unknown>();
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return {
          ...doc,
          errorPeak: { start: 1200, count: "2", page: 1 },
          warnPeak: { start: 1800, count: "3", page: 1 },
        };
      if (cmd === "timeline_page")
        return args.page === 0 ? { ...timeline, total: 18 } : pending.promise;
      if (cmd === "locate_minute") return lookup.promise;
      if (cmd === "pattern_page") return patterns;
    });
    const field = () => screen.getByLabelText("定位分钟（日志本地时间）");
    const submit = () => screen.getByRole("button", { name: "定位" });
    function expectUnavailable() {
      expect(field()).toBeDisabled();
      expect(submit()).toBeDisabled();
      expect(field()).toHaveValue("");
      const form = field().closest("form")!;
      const before = invoke.mock.calls.length;
      fireEvent.submit(form);
      expect(invoke).toHaveBeenCalledTimes(before);
      expect(within(form).queryByRole("status")).toBeNull();
      expect(within(form).queryByRole("alert")).toBeNull();
    }
    render(<App />);
    openFile();
    await screen.findByRole("toolbar", { name: "时间线分钟" });
    fireEvent.change(field(), { target: { value: "1970-01-01 00:01" } });
    fireEvent.click(submit());
    expect(screen.getByText("正在定位分钟…")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /定位 ERROR 峰值/ }));
    expectUnavailable();
    const warn = screen.getByRole("button", { name: /定位 WARN 峰值/ });
    warn.focus();
    fireEvent.click(warn, { detail: 1 });
    await act(async () => lookup.resolve(hit({ start: 60, page: 0 })));
    expectUnavailable();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "pattern_page")
        .map(([, args]) => args.bucket),
    ).toEqual([null, 1200, 1800]);
    const first = {
      ...timeline.rows[0],
      start: 1200,
      previous: 960,
      error: "2",
    };
    await act(async () => pending.resolve({ total: 18, rows: [first] }));
    const retry = screen.getByRole("button", { name: "重试读取时间线" });
    expectUnavailable();
    expect(warn).toHaveFocus();
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "timeline_page"),
    ).toHaveLength(2);
    invoke.mockClear().mockResolvedValueOnce({
      total: 18,
      rows: [
        first,
        { ...timeline.rows[0], start: 1800, previous: 1200, warn: "3" },
      ],
    });
    fireEvent.click(retry);
    expectUnavailable();
    const selected = await screen.findByRole("button", {
      name: /^1970-01-01 00:30/,
      pressed: true,
    });
    expect(selected).toHaveFocus();
    expect(invoke.mock.calls).toEqual([
      ["timeline_page", { id: doc.id, page: 1 }],
    ]);
    expect(field()).toBeEnabled();
    expect(field()).toHaveValue("1970-01-01 00:30");
    expect(submit()).toBeEnabled();
    invoke.mockClear().mockResolvedValueOnce(hit({ start: 1800, page: 1 }));
    await act(async () => {
      fireEvent.click(submit());
    });
    expect(invoke.mock.calls).toEqual([
      ["locate_minute", { id: doc.id, start: 1800 }],
    ]);
  });

  it("retries a missing located minute on the loaded page without repeating the lookup or patterns", async () => {
    const { submit, requests, invoke } = await openLocator(() =>
      hit({ start: 0, page: 0 }),
    );
    submit("1970-01-01 00:00");
    const retry = await screen.findByRole("button", { name: "重试读取时间线" });
    // The timeline can focus Retry before the scoped pattern read starts.
    await screen.findByRole("button", { name: /orders\.Service.*1 \/ 3/ });
    expect(retry).toHaveFocus();
    expect(screen.queryByRole("toolbar", { name: "时间线分钟" })).toBeNull();
    expect(requests("timeline_page")).toHaveLength(1);
    expect(requests("pattern_page").map((a) => a.bucket)).toEqual([null, 0]);
    invoke.mockClear().mockResolvedValueOnce({
      total: 34,
      rows: [
        { ...timeline.rows[0], start: -60, previous: null },
        { ...timeline.rows[0], start: 0, previous: -60 },
      ],
    });
    fireEvent.click(retry);
    const target = await screen.findByRole("button", {
      name: /^1970-01-01 00:00/,
      pressed: true,
    });
    expect(target).toHaveFocus();
    expect(invoke.mock.calls).toEqual([
      ["timeline_page", { id: doc.id, page: 0 }],
    ]);
  });

  it.each(["clear", "peak"])(
    "keeps a rejected timeline page hidden until retry after a scope change (%s)",
    async (action) => {
      const clear = action === "clear";
      const page = clear ? later.page : earlier.page;
      const { submit, requests, invoke } = await openLocator(
        () => hit({ start: 0, page }),
        false,
        undefined,
        { ...earlier, count: "1" },
      );
      const retry = () =>
        screen.getByRole("button", { name: "重试读取时间线" });
      const expectHidden = () => {
        expect(
          screen.queryByRole("toolbar", { name: "时间线分钟" }),
        ).toBeNull();
        expect(retry()).toBeEnabled();
      };
      const read = ["timeline_page", { id: doc.id, page }];
      await act(async () => submit("1970-01-01 00:00"));
      expectHidden();
      expect(requests("timeline_page").map((args) => args.page)).toEqual(
        clear ? [0, 1] : [0],
      );
      if (clear) {
        invoke.mockClear();
        await act(async () => fireEvent.click(retry()));
        expectHidden();
        expect(invoke.mock.calls).toEqual([read]);
      }

      invoke.mockClear();
      const change = screen.getByRole("button", {
        name: clear ? "全部时间" : /定位 WARN 峰值/,
      });
      change.focus();
      await act(async () => fireEvent.click(change));
      expectHidden();
      const bucket = clear ? null : earlier.start;
      expect(invoke.mock.calls).toEqual([
        ["pattern_page", { id: doc.id, bucket, page: 0 }],
      ]);

      // The locator may have supplied the wrong page. A fresh response
      // still lacks 00:00 but now satisfies the current scope.
      invoke.mockClear();
      retry().focus();
      await act(async () => fireEvent.click(retry()));
      expect(invoke.mock.calls).toEqual([read]);
      const rows = screen.getByRole("toolbar", { name: "时间线分钟" });
      expect(
        within(rows).getByRole("button", { pressed: !clear }),
      ).toHaveFocus();
    },
  );

  it("guards a completed minute lookup and its gap options against held Enter", async () => {
    const { field, submit, requests } = await openLocator(() => ({
      exact: null,
      previous: earlier,
      next: later,
    }));
    submit("1970-01-01 00:00");
    const option = await screen.findByRole("button", { name: /^后一个/ });
    expect(field()).toHaveFocus();
    expectFreshEnter(field());
    expectFreshEnter(screen.getByRole("button", { name: "定位" }));
    option.focus();
    expectFreshEnter(option);
    expect(option).toHaveFocus();
    expect(requests("locate_minute")).toHaveLength(1);
    expect(requests("timeline_page")).toHaveLength(1);
    fireEvent.keyDown(option, { key: "Escape" });
    expect(option).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it("retries the local civil minute verbatim and goes directly to its page", async () => {
    let attempts = 0;
    const { field, submit, requests } = await openLocator(() => {
      if (++attempts === 1) throw temporary;
      return hit(distant);
    });
    submit("1970-01-01 00:30");
    const retry = await screen.findByRole("button", { name: "重试定位分钟" });
    expectFreshEnter(field());
    expectFreshEnter(retry);
    expect(requests("locate_minute")).toHaveLength(1);
    fireEvent.click(retry);
    await screen.findByRole("button", {
      name: /^1970-01-01 00:30/,
      pressed: true,
    });
    expect(requests("locate_minute").map((a) => a.start)).toEqual([1800, 1800]);
    expect(requests("timeline_page").map((a) => a.page)).toEqual([0, 2]);
  });

  it("guards duplicate minute submissions and discards lookups after edits, dismissal and scope changes", async () => {
    const edit = deferred<unknown>(),
      dismiss = deferred<unknown>(),
      change = deferred<unknown>();
    const pending = [edit, dismiss, change];
    const { field, submit, requests } = await openLocator(
      () => pending.shift()?.promise,
    );
    submit("1970-01-01 00:30");
    fireEvent.submit(field().closest("form")!);
    expect(requests("locate_minute")).toHaveLength(1);
    fireEvent.change(field(), { target: { value: "1970-01-01 00:01" } });
    await act(async () => edit.resolve(hit(distant)));
    expect(field()).toHaveValue("1970-01-01 00:01");
    submit("1970-01-01 00:01");
    fireEvent.keyDown(field(), { key: "Escape" });
    await act(async () => dismiss.resolve(hit(later)));
    submit("1970-01-01 00:30");
    const row = screen.getByRole("button", { name: /^1969-12-31 23:59/ });
    fireEvent.click(row);
    row.focus();
    await act(async () => change.resolve(hit(distant)));
    expect(requests("locate_minute")).toHaveLength(3);
    expect(requests("timeline_page")).toHaveLength(1);
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(row).toHaveFocus();
  });

  it("does not steal focus for a late minute result and retires an expired session", async () => {
    const incoming = deferred<unknown>();
    const { submit } = await openLocator((start) => {
      if (start === 60) throw expired;
      return incoming.promise;
    });
    submit("1970-01-01 00:30");
    const close = screen.getByRole("button", { name: "关闭文件" });
    act(() => close.focus());
    await act(async () => incoming.resolve(hit(distant)));
    expect(close).toHaveFocus();
    submit("1970-01-01 00:01");
    expect(await screen.findByRole("alert")).toHaveTextContent(expired.message);
    expect(screen.queryByLabelText("定位分钟（日志本地时间）")).toBeNull();
  });

  it("validates one-based timeline jumps locally and restores the current page on Escape", async () => {
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page")
        return {
          total: 100000,
          rows: [{ ...timeline.rows[0], start: Number(args.page) * 960 }],
        };
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    const field = await screen.findByRole("textbox", { name: "时间线页码" });
    const jump = screen.getByRole("button", { name: "跳转时间线页码" });
    expect(field).toHaveValue("1");
    expect(screen.queryByRole("textbox", { name: "模式页码" })).toBeNull();
    const requests = invoke.mock.calls.length;
    for (const value of ["", "0", "02", "-1", "1.5", "1e2", "6251", "62500"]) {
      fireEvent.change(field, { target: { value } });
      fireEvent.click(jump);
      expect(field).toHaveFocus();
      expect(field).toHaveAccessibleDescription(
        "请输入 1 到 6250 之间的整数页码",
      );
      expect(field).toHaveAttribute("aria-invalid", "true");
    }
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field).toHaveValue("1");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(field, { target: { value: "6250" } });
    expect(invoke).toHaveBeenCalledTimes(requests);
    fireEvent.click(jump);
    expect(screen.getByRole("heading", { name: "事件时间线" })).toHaveFocus();
    expect(await screen.findByText("99985–100000 / 100000")).toBeVisible();
    expect(screen.getByRole("heading", { name: "事件时间线" })).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "时间线页码" })).toHaveValue(
      "6250",
    );
    expect(screen.getByRole("button", { name: "时间线下一页" })).toBeDisabled();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "timeline_page")
        .map(([, args]) => args.page),
    ).toEqual([0, 6249]);
  });

  function openThreePages(size: number) {
    const total = size * 2 + 1;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return { ...timeline, total };
      if (cmd === "pattern_page")
        return { total, rows: [{ ...group, index: Number(args.page) * 20 }] };
    });
    render(<App />);
    openFile();
    return { invoke, total };
  }

  it.each([
    ["时间线", "事件时间线", "timeline_page", 16],
    ["模式", "故障模式", "pattern_page", 20],
  ] as const)(
    "keeps %s paging in the same direction and stops at both edges",
    async (label, heading, command, size) => {
      const { invoke, total } = openThreePages(size);
      await screen.findByRole("button", { name: label + "下一页" });
      const title = screen.getByRole("heading", { name: heading });
      const panel = title.closest("section")!;
      const focus = vi.spyOn(title, "focus");
      const turn = async (
        direction: string,
        page: number,
        input: "keyboard" | "pointer",
      ) => {
        const arrow = () =>
          screen.getByRole("button", { name: label + direction });
        const reveal = vi.fn();
        title.scrollIntoView = reveal;
        arrow().focus();
        fireEvent.click(arrow(), { detail: input === "keyboard" ? 0 : 1 });
        expect(title).toHaveFocus();
        expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
        const status = within(panel).getByRole("status");
        expect(status).toHaveTextContent(
          label === "模式" ? "正在读取故障模式…" : "正在读取时间线…",
        );
        expect(Boolean(status.closest(".page-wait"))).toBe(input === "pointer");
        expect(within(panel).queryByRole("toolbar")).toBeNull();
        if (input === "keyboard")
          expect(reveal).toHaveBeenCalledExactlyOnceWith({
            block: "nearest",
            inline: "nearest",
          });
        else expect(reveal).not.toHaveBeenCalled();
        const range = await screen.findByText(
          `${page * size + 1}–${Math.min((page + 1) * size, total)} / ${total}`,
        );
        expect(panel.querySelector(".page-wait")).toBeNull();
        expect(status).not.toBeInTheDocument();
        if (page === 0 || page === 2) {
          expect(range).toHaveFocus();
          expect(range.tabIndex).toBe(-1);
          expect(arrow()).toBeDisabled();
          fireEvent.click(arrow());
        } else {
          expect(arrow()).toHaveFocus();
          expect(
            fireEvent.keyDown(arrow(), { key: "Enter", repeat: true }),
          ).toBe(true);
        }
      };
      await turn("下一页", 1, "keyboard");
      await turn("下一页", 2, "pointer");
      await turn("上一页", 1, "pointer");
      await turn("上一页", 0, "keyboard");
      expect(
        invoke.mock.calls
          .filter(([cmd]) => cmd === command)
          .map(([, args]) => args.page),
      ).toEqual([0, 1, 2, 1, 0]);
    },
  );

  it.each([
    ["时间线", "下一页", "release"],
    ["时间线", "上一页", "blur"],
    ["模式", "下一页", "fresh Enter"],
    ["模式", "上一页", "click"],
    ["时间线", "上一页", "Space"],
    ["模式", "下一页", "pointer retry"],
  ])(
    "protects the recovered %s%s from a held retry key until %s",
    async (label, direction, action) => {
      const { invoke } = openThreePages(label === "时间线" ? 16 : 20);
      const next = () =>
        screen.findByRole("button", { name: label + "下一页" });
      const previous = direction === "上一页";
      if (previous) {
        fireEvent.click(await next());
        fireEvent.click(await next());
      }
      const arrow = () =>
        screen.findByRole("button", { name: label + direction });
      const start = await arrow();
      const panel = within(start.closest("section")!);
      invoke.mockRejectedValueOnce(temporary);
      fireEvent.click(start);
      const retry = await panel.findByRole("button", { name: /^重试读取/ });
      expect(retry).toHaveFocus();
      const pointer = action === "pointer retry";
      const enter = { key: "Enter" };
      const held = { ...enter, repeat: true };
      const reads = invoke.mock.calls.length;
      if (!pointer) expect(fireEvent.keyDown(retry, enter)).toBe(true);
      fireEvent.click(retry, { detail: pointer ? 1 : 0 });
      if (!pointer) fireEvent.keyDown(panel.getByRole("heading"), held);
      const restored = await arrow();
      expect(restored).toHaveFocus();
      expect(fireEvent.keyDown(restored, held)).toBe(pointer);
      expect(fireEvent.keyDown(restored, { ...held, isComposing: true })).toBe(
        true,
      );
      expect(fireEvent.keyDown(restored, held)).toBe(pointer);
      expect(restored).toHaveFocus();
      const page = () => panel.getByLabelText(label + "页码");
      expect(page()).toHaveValue("2");
      expect(invoke).toHaveBeenCalledTimes(reads + 1);
      if (action === "release") fireEvent.keyUp(restored, enter);
      if (action === "blur") {
        page().focus();
        restored.focus();
      }
      if (action === "fresh Enter")
        expect(fireEvent.keyDown(restored, enter)).toBe(true);
      if (action === "Space") {
        expect(fireEvent.keyDown(restored, { key: " " })).toBe(true);
        fireEvent.keyUp(restored, { key: " " });
      } else if (action !== "click")
        expect(fireEvent.keyDown(restored, held)).toBe(true);
      fireEvent.click(restored, { detail: action === "click" ? 1 : 0 });
      await arrow();
      expect(page()).toHaveValue(previous ? "1" : "3");
      expect(invoke).toHaveBeenCalledTimes(reads + 2);
    },
  );

  function reenterList(heading: HTMLElement) {
    expect(heading).toHaveFocus();
    const close = screen.getByRole("button", { name: "关闭文件" });
    act(() => close.focus());
    expect(close).toHaveFocus();
    act(() => heading.focus());
    expect(heading).toHaveFocus();
    return trackScroll();
  }

  it.each([
    ["时间线", "下一页", "turn", "success"],
    ["模式", "上一页", "turn", "success"],
    ["时间线", "上一页", "retry", "success"],
    ["模式", "下一页", "retry", "success"],
    ["时间线", "下一页", "turn", "failure"],
    ["模式", "上一页", "turn", "failure"],
    ["时间线", "上一页", "retry", "failure"],
    ["模式", "下一页", "retry", "failure"],
  ])(
    "preserves heading re-entry during %s%s (%s, %s)",
    async (label, direction, action, outcome) => {
      const time = label === "时间线";
      const previous = direction === "上一页";
      const command = time ? "timeline_page" : "pattern_page";
      const page = (index: number) =>
        time
          ? { ...timeline, total: 33 }
          : { total: 41, rows: [{ ...group, index: index * 20 }] };
      const invoke = bridge((cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === command) return page(Number(args.page));
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
      });
      render(<App />);
      openFile();
      const next = await screen.findByRole("button", {
        name: label + "下一页",
      });
      if (previous) fireEvent.click(next);
      const arrow = await screen.findByRole("button", {
        name: label + direction,
      });
      const panel = arrow.closest("section")!;
      const title = within(panel).getByRole("heading");
      const retry = () =>
        within(panel).getByRole("button", { name: /^重试读取/ });
      vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 600, 372),
      );
      const late = deferred<void>();
      if (action === "retry") invoke.mockRejectedValueOnce(temporary);
      invoke.mockImplementationOnce(async (_, args) => {
        await late.promise;
        if (outcome === "failure") throw temporary;
        return page(Number(args.page));
      });
      arrow.focus();
      fireEvent.click(arrow, { detail: time ? 0 : 1 });
      expect(panel.style.minHeight).toBe("372px");
      if (action === "retry") {
        await within(panel).findByRole("alert");
        expect(retry()).toHaveFocus();
        fireEvent.click(retry(), { detail: time ? 1 : 0 });
      }
      const status = within(panel).getByRole("status");
      const pointer = action === "retry" ? time : !time;
      expect(Boolean(status.closest(".page-wait"))).toBe(pointer);
      const reveal = reenterList(title);
      await act(async () => late.resolve());
      expect(status).not.toBeInTheDocument();
      expect(panel.style.minHeight).toBe("");
      expect(panel.querySelector(".page-wait")).toBeNull();
      expect(title).toHaveFocus();
      expect(reveal).not.toHaveBeenCalled();
      if (outcome === "failure") {
        expect(within(panel).getByRole("alert")).toHaveTextContent(
          temporary.message,
        );
        retry().focus();
        fireEvent.click(retry());
      }
      const range = await within(panel).findByText(/^\d+–\d+ \/ \d+$/);
      expect(within(panel).getByLabelText(label + "页码")).toHaveValue(
        previous ? "1" : "2",
      );
      if (outcome === "failure") {
        expect(
          previous
            ? range
            : within(panel).getByRole("button", { name: label + direction }),
        ).toHaveFocus();
      }
      const attempts =
        1 + Number(action === "retry") + Number(outcome === "failure");
      expect(
        invoke.mock.calls
          .filter(([cmd]) => cmd === command)
          .map(([, args]) => args.page),
      ).toEqual([
        ...(previous ? [0, 1] : [0]),
        ...Array(attempts).fill(previous ? 0 : 1),
      ]);
    },
  );

  it.each([
    ["时间线", "下一页", "turn", "hidden"],
    ["模式", "上一页", "edge", "covered"],
    ["时间线", "上一页", "turn", "failure"],
    ["模式", "下一页", "retry", "failure"],
    ["模式", "上一页", "retry", "hidden"],
    ["时间线", "下一页", "retry", "covered"],
    ["时间线", "页码", "jump", "failure"],
    ["模式", "页码", "jump", "failure"],
    ["模式", "页码", "retry", "hidden"],
    ["时间线", "下一页", "turn", "partial"],
    ["模式", "上一页", "turn", "offscreen start"],
    ["时间线", "上一页", "retry", "offscreen start"],
  ])(
    "respects scrolling during %s%s paging (%s, %s)",
    async (label, control, action, outcome) => {
      const time = label === "时间线";
      const { invoke } = openThreePages(time ? 16 : 20);
      const next = await screen.findByRole("button", {
        name: label + "下一页",
      });
      const panel = next.closest("section")!;
      const list = within(panel);
      const heading = list.getByRole("heading");
      const arrow = (direction: string) =>
        list.getByRole("button", { name: label + direction });
      const retry = () => list.getByRole("button", { name: /^重试读取/ });
      const placeHeading = (bottom: number) => {
        heading.getBoundingClientRect = () =>
          new DOMRect(0, bottom - 20, 200, 20);
      };
      const edge = action === "edge";
      const previous = control === "上一页";
      if (previous) {
        await act(async () => fireEvent.click(next));
        if (!edge) await act(async () => fireEvent.click(arrow("下一页")));
      }
      const partial = outcome === "partial";
      if (partial || outcome === "covered")
        await startTimelineReplacement(invoke);
      vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 600, 372),
      );
      const number = control === "页码";
      const offscreen = outcome === "offscreen start";
      const pointer = offscreen || !time;
      const start = () => {
        if (number) {
          const input = list.getByLabelText(label + "页码");
          input.focus();
          fireEvent.change(input, { target: { value: "2" } });
          fireEvent.submit(input.closest("form")!);
        } else {
          arrow(control).focus();
          fireEvent.click(arrow(control), { detail: pointer ? 1 : 0 });
        }
      };
      if (action === "retry") {
        // The failed attempt and its retry start with opposite visibility.
        placeHeading(offscreen ? 140 : 0);
        invoke.mockRejectedValueOnce(temporary);
        await act(async () => start());
        expect(retry()).toHaveFocus();
      }
      const late = deferred<void>();
      const read = invoke.getMockImplementation()!;
      const reads = invoke.mock.calls.length;
      const failed = outcome === "failure";
      invoke.mockImplementationOnce(async (cmd, args) => {
        await late.promise;
        if (failed) throw temporary;
        return read(cmd, args);
      });
      placeHeading(offscreen ? 0 : 140);
      if (action === "retry")
        fireEvent.click(retry(), { detail: pointer ? 1 : 0 });
      else start();
      expect(heading).toHaveFocus();
      const status = list.getByRole("status");
      const waiting = status.parentElement!;
      expect(waiting.classList.contains("page-wait")).toBe(
        pointer && action !== "jump",
      );
      if (!number && action !== "retry")
        expect(panel.style.minHeight).toBe("372px");
      placeHeading(partial ? 78 : outcome === "covered" ? 77 : 0);
      const reveal = trackScroll();
      await act(async () => late.resolve());
      expect(status).not.toBeInTheDocument();
      expect(panel.style.minHeight).toBe("");
      expect(waiting).not.toHaveClass("page-wait");
      expect(waiting.style.minHeight).toBe("");
      if (!partial && !offscreen) {
        expect(heading).toHaveFocus();
        expect(reveal).not.toHaveBeenCalled();
      }
      if (failed) {
        expect(list.getByRole("alert")).toHaveTextContent(temporary.message);
        placeHeading(140);
        retry().focus();
        await act(async () => fireEvent.click(retry()));
      }
      expect(list.getByLabelText(label + "页码")).toHaveValue(edge ? "1" : "2");
      const [first] = resultRows(time ? "时间线分钟" : "故障模式列表");
      expect(first).toHaveAttribute("aria-pressed", "false");
      if (edge) expect(arrow(control)).toBeDisabled();
      if (failed || partial || offscreen)
        expect(number ? first : arrow(control)).toHaveFocus();
      expect(invoke).toHaveBeenCalledTimes(reads + 1 + Number(failed));
      const attempts = 1 + Number(action === "retry") + Number(failed);
      expect(
        invoke.mock.calls
          .filter(([cmd]) => cmd === (time ? "timeline_page" : "pattern_page"))
          .map(([, args]) => args.page),
      ).toEqual([
        ...(previous ? (edge ? [0, 1] : [0, 1, 2]) : [0]),
        ...Array(attempts).fill(edge ? 0 : 1),
      ]);
    },
  );

  it.each(["success", "failure", "scope"])(
    "leaves a newer focus alone during a delayed pattern turn (%s)",
    async (outcome) => {
      const pending = deferred<void>();
      const invoke = bridge(async (cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") {
          if (args.page === 1) {
            await pending.promise;
            if (outcome !== "success") throw temporary;
          }
          return {
            total: 41,
            rows: [{ ...group, index: Number(args.page) * 20 }],
          };
        }
      });
      render(<App />);
      openFile();
      const next = await screen.findByRole("button", { name: "模式下一页" });
      const panel = next.closest("section")!;
      vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 600, 372),
      );
      const title = screen.getByRole("heading", { name: "故障模式" });
      const reveal = vi.fn();
      title.scrollIntoView = reveal;
      next.focus();
      fireEvent.click(next, { detail: 0 });
      expect(panel.style.minHeight).toBe("372px");
      expect(title).toHaveFocus();
      expect(reveal).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(title, { key: "Enter", repeat: true });
      const minute = screen.getByRole("button", { name: /1970-01-01/ });
      minute.focus();
      if (outcome === "scope") fireEvent.click(minute);
      await act(async () => pending.resolve());
      expect(panel.style.minHeight).toBe("");
      expect(minute).toHaveFocus();
      expect(reveal).toHaveBeenCalledTimes(1);
      if (outcome === "failure") {
        expect(
          screen.getByRole("button", { name: "重试读取故障模式" }),
        ).toBeEnabled();
      } else {
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.getByLabelText("模式页码")).toHaveValue(
          outcome === "scope" ? "1" : "2",
        );
      }
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
      ).toHaveLength(outcome === "scope" ? 3 : 2);
    },
  );

  it("keeps the global pattern page when browsing unfiltered timeline pages", async () => {
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 21 };
      if (cmd === "timeline_page") return { ...timeline, total: 17 };
      if (cmd === "pattern_page")
        return { total: 21, rows: [{ ...group, index: args.page ? 20 : 0 }] };
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByRole("button", { name: "模式下一页" }));
    await screen.findByText("21–21 / 21");
    fireEvent.click(screen.getByRole("button", { name: "时间线下一页" }));
    await screen.findByText("17–17 / 17");
    expect(screen.getByRole("textbox", { name: "模式页码" })).toHaveValue("2");
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
    ).toHaveLength(2);
  });

  it("preserves heading re-entry during a direct timeline jump failure", async () => {
    const late = deferred<void>();
    const invoke = bridge(async (cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "timeline_page") {
        if (args.page === 1) {
          await late.promise;
          throw temporary;
        }
        return { ...timeline, total: 17 };
      }
    });
    render(<App />);
    openFile();
    const input = await screen.findByLabelText("时间线页码");
    input.focus();
    fireEvent.change(input, { target: { value: "2" } });
    fireEvent.submit(input.closest("form")!);
    const heading = screen.getByRole("heading", { name: "事件时间线" });
    const reveal = reenterList(heading);
    await act(async () => late.resolve());
    expect(heading).toHaveFocus();
    expect(reveal).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "重试读取时间线" }),
    ).toBeEnabled();
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "timeline_page"),
    ).toHaveLength(2);
  });

  it("keeps direct timeline jump failures on retry until the first row is available", async () => {
    let attempts = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "timeline_page") {
        if (args.page === 2 && ++attempts < 3) throw temporary;
        return {
          total: 33,
          rows: [{ ...timeline.rows[0], start: Number(args.page) * 960 }],
        };
      }
    });
    render(<App />);
    openFile();
    const input = await screen.findByLabelText("时间线页码");
    input.focus();
    fireEvent.change(input, { target: { value: "3" } });
    fireEvent.submit(input.closest("form")!);
    for (const attempt of [1, 2]) {
      expect(screen.getByRole("heading", { name: "事件时间线" })).toHaveFocus();
      const retry = await screen.findByRole("button", {
        name: "重试读取时间线",
      });
      expect(retry).toHaveFocus();
      expectFreshEnter(retry);
      expect(attempts).toBe(attempt);
      fireEvent.click(retry);
    }
    const row = await screen.findByRole("button", {
      name: /^1970-01-01 00:32/,
    });
    expect(row).toHaveFocus();
    expect(row).toHaveAttribute("aria-pressed", "false");
    expectFreshEnter(row);
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "timeline_page")
        .map(([, args]) => args.page),
    ).toEqual([0, 2, 2, 2]);
  });

  it("retains the minute when jumping pattern pages and clears scope on a timeline jump", async () => {
    let fail = true;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return { ...doc, warnPeak: { start: 60, count: "41", page: 0 } };
      if (cmd === "timeline_page")
        return {
          total: 33,
          rows: [
            args.page === 0
              ? { ...timeline.rows[0], warn: "41" }
              : { ...timeline.rows[0], start: 1980 },
          ],
        };
      if (cmd === "pattern_page") {
        if (args.page === 2 && fail) {
          fail = false;
          throw temporary;
        }
        return { ...patterns, total: 41 };
      }
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    const jump = (label: string, value: string) => {
      const field = screen.getByRole("textbox", { name: label + "页码" });
      fireEvent.change(field, { target: { value } });
      fireEvent.submit(field.closest("form")!);
    };
    await screen.findByRole("textbox", { name: "时间线页码" });
    jump("时间线", "9");
    fireEvent.click(screen.getByRole("button", { name: /定位 WARN 峰值/ }));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    await screen.findByLabelText("日志原文");
    const reads = invoke.mock.calls.length;
    rejectNumber(screen.getByLabelText("时间线页码"), "1", "beforeinput");
    rejectNumber(screen.getByLabelText("模式页码"), "1", "paste");
    rejectNumber(screen.getByLabelText("时间线页码"), "1", "paste", "2🚀");
    rejectNumber(screen.getByLabelText("模式页码"), "1", "beforeinput", "2🚀");
    jump("模式", "1");
    jump("时间线", "1");
    expect(screen.getByLabelText("日志原文")).toBeVisible();
    expect(invoke).toHaveBeenCalledTimes(reads);
    jump("模式", "3");
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    const retry = await screen.findByRole("button", {
      name: "重试读取故障模式",
    });
    expect(retry).toHaveFocus();
    expectFreshEnter(retry);
    fireEvent.click(retry);
    expect(await screen.findByText("41–41 / 41")).toBeVisible();
    expect(resultRows("故障模式列表")[0]).toHaveFocus();
    expect(resultRows("故障模式列表")[0]).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    rejectNumber(screen.getByLabelText("模式页码"), "3", "beforeinput");
    expect(invoke).toHaveBeenLastCalledWith("pattern_page", {
      id: doc.id,
      bucket: 60,
      page: 2,
    });
    jump("模式", "4");
    expect(screen.getByRole("alert")).toBeVisible();
    jump("时间线", "3");
    expect(await screen.findByText("33–33 / 33")).toBeVisible();
    expect(screen.getByText("整个文件")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      await screen.findByRole("textbox", { name: "模式页码" }),
    ).toHaveValue("1");
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "pattern_page")
        .map(([, args]) => [args.bucket, args.page]),
    ).toEqual([
      [null, 0],
      [60, 0],
      [60, 2],
      [60, 2],
      [null, 0],
    ]);
  });

  async function openFrequencyFixture(
    readTarget?: () => Promise<void>,
    globalMostFrequent: Summary["globalMostFrequent"] = null,
  ) {
    const huge = "9007199254740993";
    const common = { ...group, global: "9007199254740999" };
    const leader = {
      ...group,
      index: 79,
      logger: "payments.Worker",
      global: "9007199254740996",
    };
    const tied = { ...group, index: 80, logger: "other.Worker", count: "3" };
    const first = { ...group, index: 75, logger: "events.Queue" };
    const groups = globalMostFrequent ? 82 : 81;
    const invoke = bridge(async (cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups, globalMostFrequent };
      if (cmd === "timeline_page")
        return {
          total: 2,
          rows: [
            { ...timeline.rows[0], patterns: "7", groups: 3 },
            {
              ...timeline.rows[0],
              start: 120,
              patterns: "9007199254741034",
              groups: 42,
            },
          ],
        };
      if (cmd === "pattern_page") {
        if (args.bucket === null && args.page === 4 && globalMostFrequent) {
          await readTarget?.();
          const count = globalMostFrequent.count;
          const row = {
            ...group,
            index: 81,
            logger: "untimed.Worker",
            firstMinute: null,
            count,
            global: count,
          };
          return { total: groups, rows: [tied, row], mostFrequent: null };
        }
        if (args.bucket === null)
          return { rows: [common], total: groups, mostFrequent: null };
        if (args.bucket === 60)
          return {
            total: 3,
            rows: [common, { ...leader, count: "3" }, tied],
            mostFrequent: { index: 79, count: "3", page: 0, tied: true },
          };
        if (args.page === 2) await readTarget?.();
        return {
          total: 42,
          rows:
            args.page === 2 ? [first, { ...leader, count: huge }] : [common],
          mostFrequent: { index: 79, count: huge, page: 2, tied: false },
        };
      }
      if (cmd === "pattern_activity" && args.index === 81 && globalMostFrequent)
        return {
          activeMinutes: 0,
          untimed: globalMostFrequent.count,
          range: null,
        };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "pattern_neighbors")
        return {
          ...neighbors,
          globalPage: Math.floor(Number(args.index) / 20),
        };
      if (cmd === "source_page")
        return { ...evidence, bytes: [args.sample === "last" ? 76 : 65] };
    });
    render(<App />);
    openFile();
    await screen.findByRole("button", { name: /orders.Service/ });
    if (!globalMostFrequent)
      expect(screen.queryByRole("button", { name: /最高频/ })).toBeNull();
    return invoke;
  }

  function resultRows(name: string) {
    const toolbar = screen.getByRole("toolbar", { name });
    expect(toolbar).toHaveAttribute("aria-orientation", "vertical");
    return within(toolbar).getAllByRole("button");
  }
  const tabStops = (rows: HTMLElement[]) => rows.map((row) => row.tabIndex);

  it("keeps the minute list ahead of the hint and active controls between pointer clicks", async () => {
    const invoke = await openFrequencyFixture();
    const [first, second] = resultRows("时间线分钟");
    const before = invoke.mock.calls.length;
    const click = (button: HTMLElement, detail = 1) => {
      act(() => button.focus());
      fireEvent.click(button, { detail });
    };
    const hint = () => screen.findByText(/选择下方的故障模式/);
    function checkPosition(control: HTMLElement) {
      expect(
        second.compareDocumentPosition(control) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        control.compareDocumentPosition(
          screen.getByRole("heading", { name: "故障模式" }),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(screen.queryByText(/选择下方的故障模式/)).toBeNull();
    click(second);
    const guidance = await hint();
    checkPosition(guidance);
    expect(guidance).toHaveTextContent("已选 1970-01-01 00:02");
    expect(guidance).toHaveTextContent("所选分钟行按右方向键前往故障模式区");
    expect(guidance).toHaveTextContent("模式行按左方向键返回");
    expect(guidance).toHaveTextContent("查看本分钟的出现次数");
    expect(guidance).toHaveTextContent(/若有其他活跃分钟.*可在这里跳转/);
    expect(second).toHaveFocus();
    click(second, 2);
    await screen.findByText("orders.Service");
    expect(screen.queryByText(/选择下方的故障模式/)).toBeNull();
    expect(second).toHaveAttribute("aria-pressed", "false");
    expect(second).toHaveFocus();
    click(first);
    const slot = (await hint()).parentElement!;
    click(await screen.findByRole("button", { name: /payments.Worker/ }));
    const control = await screen.findByRole("button", { name: "上一活跃分钟" });
    expect(slot).toContainElement(control);
    expect(screen.queryByText(/所选分钟行按右方向键/)).toBeNull();
    checkPosition(control);
    click(second);
    checkPosition(await hint());
    expect(second).toHaveFocus();
    expect(tabStops(resultRows("时间线分钟"))).toEqual([-1, 0]);
    expect(
      invoke.mock.calls
        .slice(before)
        .filter(([cmd]) => cmd === "pattern_page")
        .map(([, args]) => args.bucket),
    ).toEqual([120, null, 60, 120]);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "timeline_page"),
    ).toHaveLength(1);
  });

  it.each([
    // Scenario, initial row top in a 520px window, needs a reveal.
    ["select", 487, true],
    ["clear", 10, true],
    ["switch to empty", 10, true],
    ["sticky", 145, true],
    ["fits", 110, false],
    ["pointer", 487, false],
    ["scrolled away", 495, false],
    ["other focus", 487, false],
  ] as const)(
    "keeps focus on a visible minute through direct activation (%s)",
    async (scenario, top, clipped) => {
      vi.stubGlobal("innerHeight", 520);
      const scoped = ["clear", "switch to empty", "sticky"].includes(scenario);
      const empty = scenario === "switch to empty";
      const late = deferred<void>();
      const invoke = bridge((cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page")
          return {
            total: 2,
            rows: [
              timeline.rows[0],
              { ...timeline.rows[0], start: 120, patterns: "0", groups: 0 },
            ],
          };
        if (cmd === "pattern_page") {
          if (args.bucket === 120) return { total: 0, rows: [] };
          if (!scoped && args.bucket === 60)
            return late.promise.then(() => patterns);
          return patterns;
        }
      });
      render(<App />);
      openFile();
      await screen.findByText("orders.Service");
      const [first, second] = resultRows("时间线分钟");
      if (scoped) {
        fireEvent.click(first);
        await screen.findByText("orders.Service");
      }
      const row = empty ? second : first;
      const list = row.parentElement!;
      const root = document.documentElement;
      const padding = root.style.scrollPaddingTop;
      // Simulate a layout shift above the list on scope changes.
      let shift = 0;
      const hintHeight = () =>
        document.querySelector(".minute-navigation") ? 105 : 0;
      const base = top - hintHeight();
      const y = () => base + hintHeight() + shift;
      row.getBoundingClientRect = () => new DOMRect(0, y(), 390, 33);
      list.getBoundingClientRect = () => new DOMRect(0, y() - 110, 390, 190);
      const reveal = vi.fn();
      row.scrollIntoView = reveal;
      try {
        if (scenario === "sticky") root.style.scrollPaddingTop = "80px";
        const owner = scenario === "other focus" ? second : row;
        act(() => owner.focus());
        const before = invoke.mock.calls.length;
        fireEvent.click(row, { detail: scenario === "pointer" ? 1 : 0 });
        if (clipped)
          expect(reveal).toHaveBeenCalledExactlyOnceWith({
            block: "nearest",
            inline: "nearest",
          });
        else expect(reveal).not.toHaveBeenCalled();
        expect(owner).toHaveFocus();
        expect(row).toHaveAttribute("aria-pressed", String(!scoped || empty));
        expect(fireEvent.keyDown(owner, { key: "Enter", repeat: true })).toBe(
          false,
        );
        shift = window.innerHeight;
        fireEvent.scroll(window);
        await act(async () => late.resolve());
        if (empty) expect(screen.queryByText(/选择下方的故障模式/)).toBeNull();
        expect(reveal).toHaveBeenCalledTimes(clipped ? 1 : 0);
        expect(owner).toHaveFocus();
        expect(tabStops([first, second])).toEqual(
          owner === first ? [0, -1] : [-1, 0],
        );
        expect(invoke.mock.calls.slice(before)).toEqual([
          [
            "pattern_page",
            {
              id: doc.id,
              bucket: empty ? 120 : scoped ? null : 60,
              page: 0,
            },
          ],
        ]);
      } finally {
        root.style.scrollPaddingTop = padding;
      }
    },
  );

  it.each(["时间线分钟", "故障模式列表"])(
    "keeps the browsed row visible when resizing %s without selecting it",
    async (name) => {
      const invoke = await openFrequencyFixture();
      const minutes = resultRows("时间线分钟");
      fireEvent.click(minutes[0]);
      await screen.findByRole("button", { name: /payments.Worker/ });
      const rows = resultRows("故障模式列表");
      fireEvent.click(rows[0]);
      const source = await screen.findByLabelText("日志原文");
      const before = invoke.mock.calls.length;
      const list = name === "时间线分钟" ? minutes : rows;
      const [first, row] = list;
      const pane = row.parentElement!;
      let paneTop = 100;
      let offset = 70;
      pane.getBoundingClientRect = () => new DOMRect(0, paneTop, 300, 190);
      row.getBoundingClientRect = () =>
        new DOMRect(0, paneTop + offset, 300, 50);
      const reveal = vi.fn(() => {
        paneTop = 100;
        offset = 70;
      });
      row.scrollIntoView = reveal;
      act(() => first.focus());
      fireEvent.keyDown(first, { key: "ArrowDown" });
      expect(row).toHaveFocus();
      reveal.mockClear();

      // The list can scroll during reflow before the resize event is sent.
      vi.stubGlobal("innerWidth", 660);
      offset = 175;
      fireEvent.scroll(pane);
      fireEvent.resize(window);
      expect(reveal).toHaveBeenCalledExactlyOnceWith({
        block: "nearest",
        inline: "nearest",
      });
      // A single pixel of the inset focus ring would fall below the window.
      paneTop = 401;
      vi.stubGlobal("innerHeight", 520);
      fireEvent.resize(window);
      expect(reveal).toHaveBeenCalledTimes(2);
      expect(document.activeElement).toBe(row);
      expect(tabStops(list)).toEqual(
        list.map((item) => (item === row ? 0 : -1)),
      );
      expect(row).toHaveAttribute("aria-pressed", "false");
      expect(minutes[0]).toHaveAttribute("aria-pressed", "true");
      expect(rows[0]).toHaveAttribute("aria-pressed", "true");
      fireEvent.keyDown(row, { key: "ArrowUp" });
      expect(first).toHaveFocus();
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(invoke).toHaveBeenCalledTimes(before);
    },
  );

  it.each([
    "sticky",
    "still visible",
    "unchanged size",
    "list scroll",
    "window scroll",
    "selection",
    "focus moved",
    "unmounted",
  ])("respects ownership before a result row resize (%s)", async (scenario) => {
    const invoke = await openFrequencyFixture();
    const [row, next] = resultRows("时间线分钟");
    const pane = row.parentElement!;
    const reveal = vi.fn();
    row.scrollIntoView = reveal;
    let paneTop = 10;
    let offset = 90;
    pane.getBoundingClientRect = () => new DOMRect(0, paneTop, 320, 190);
    row.getBoundingClientRect = () => new DOMRect(0, paneTop + offset, 320, 48);
    act(() => row.focus());
    const selection = window.getSelection()!;
    const root = document.documentElement;
    const padding = root.style.scrollPaddingTop;
    try {
      if (scenario === "list scroll") {
        offset = -5;
        fireEvent.scroll(pane);
      }
      if (scenario === "window scroll") {
        paneTop = window.innerHeight;
        fireEvent.scroll(window);
      }
      if (scenario === "selection") selection.selectAllChildren(row);
      if (scenario === "focus moved") act(() => next.focus());
      if (scenario === "unmounted") cleanup();
      const before = invoke.mock.calls.length;
      const owner = document.activeElement;
      if (scenario !== "unchanged size") vi.stubGlobal("innerWidth", 660);
      if (scenario === "sticky") {
        root.style.scrollPaddingTop = "80px";
        offset = 55;
      } else if (scenario !== "still visible") offset = 210;
      fireEvent.resize(window);
      expect(reveal).toHaveBeenCalledTimes(scenario === "sticky" ? 1 : 0);
      expect(document.activeElement).toBe(owner);
      if (scenario === "selection") expect(selection.isCollapsed).toBe(false);
      expect(invoke).toHaveBeenCalledTimes(before);
    } finally {
      root.style.scrollPaddingTop = padding;
      selection.removeAllRanges();
    }
  });

  it("moves only between the selected minute and its current pattern page without reading or selecting", async () => {
    const invoke = await openFrequencyFixture();
    const [other, minute] = resultRows("时间线分钟");
    const right = { key: "ArrowRight" };
    const left = { key: "ArrowLeft" };
    expect(fireEvent.keyDown(minute, right)).toBe(true);
    expect(fireEvent.keyDown(resultRows("故障模式列表")[0], left)).toBe(true);
    expect(screen.queryByRole("button", { name: "查看模式" })).toBeNull();
    expect(screen.queryByRole("button", { name: "返回分钟" })).toBeNull();
    fireEvent.click(minute);
    const page = await screen.findByRole("textbox", { name: "模式页码" });
    fireEvent.change(page, { target: { value: "3" } });
    fireEvent.submit(page.closest("form")!);
    await screen.findByText("events.Queue");
    const [first, last] = resultRows("故障模式列表");
    const reads = invoke.mock.calls.length;
    expect(minute).toHaveAttribute("aria-keyshortcuts", "ArrowRight");
    expect(first).toHaveAttribute(
      "aria-keyshortcuts",
      "Control+Enter ArrowLeft",
    );
    expect(fireEvent.keyDown(other, right)).toBe(true);
    act(() => minute.focus());
    const guards = ["altKey", "ctrlKey", "shiftKey", "metaKey", "isComposing"];
    for (const key of guards) {
      expect(fireEvent.keyDown(minute, { ...right, [key]: true })).toBe(true);
    }
    fireEvent.keyDown(minute, { ...right, repeat: true });
    expect(minute).toHaveFocus();
    fireEvent.keyDown(minute, right);
    expect(first).toHaveFocus();
    const heldEnter = { key: "Enter", repeat: true };
    expect(fireEvent.keyDown(first, heldEnter)).toBe(false);
    expect(fireEvent.keyDown(first, { key: "Enter" })).toBe(true);
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    fireEvent.keyDown(first, left);
    expect(minute).toHaveFocus();
    expect(fireEvent.keyDown(minute, heldEnter)).toBe(false);
    expect(fireEvent.keyDown(minute, { key: "Enter" })).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(reads);

    fireEvent.click(last);
    await screen.findByLabelText("日志原文");
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    const source = screen.getByLabelText("日志原文");
    source.scrollTop = 47;
    const calls = invoke.mock.calls.length;
    act(() => first.focus());
    fireEvent.keyDown(first, left);
    expect(minute).toHaveFocus();
    const forward = screen.getByRole("button", { name: "查看模式" });
    const back = screen.getByRole("button", { name: "返回分钟" });
    for (const link of [forward, back]) {
      expect(link).toHaveAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight");
      for (const [key, target] of [
        [left, minute],
        [right, last],
      ] as const) {
        act(() => link.focus());
        for (const guard of guards) {
          expect(fireEvent.keyDown(link, { ...key, [guard]: true })).toBe(true);
        }
        fireEvent.keyDown(link, { ...key, repeat: true });
        expect(link).toHaveFocus();
        fireEvent.keyDown(link, key);
        expect(target).toHaveFocus();
      }
      act(() => link.focus());
      expectFreshEnter(link);
      expect(fireEvent.keyDown(link, { key: " " })).toBe(true);
      expect(link).toHaveFocus();
    }
    expect(minute).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(forward);
    expect(last).toHaveFocus();
    fireEvent.click(back);
    expect(minute).toHaveFocus();
    expect(last).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("模式页码")).toHaveValue("3");
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source.textContent).toBe("4c");
    expect(source.scrollTop).toBe(47);
    expect(invoke).toHaveBeenCalledTimes(calls);
    const clear = screen.getByRole("button", { name: "全部时间" });
    clear.focus();
    fireEvent.click(clear);
    await screen.findByText("orders.Service");
    expect(screen.getByRole("heading", { name: "事件时间线" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "返回分钟" })).toBeNull();
    expect(minute).not.toHaveAttribute("aria-keyshortcuts");
  });

  it("keeps the timeline link focused when the scoped minute arrives after its patterns", async () => {
    const incoming = deferred<void>();
    const invoke = bridge(async (cmd, args) => {
      if (cmd === "open_log")
        return { ...doc, errorPeak: { start: 0, page: 1, count: "1" } };
      if (cmd === "timeline_page") {
        if (args.page === 0)
          return { total: 17, rows: [{ ...timeline.rows[0], start: -960 }] };
        await incoming.promise;
        return {
          total: 17,
          rows: [{ ...timeline.rows[0], start: 0, error: "1" }],
        };
      }
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /定位 ERROR 峰值/ }),
    );
    const pattern = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    const forward = screen.getByRole("button", { name: "查看模式" });
    const back = screen.getByRole("button", { name: "返回分钟" });
    const left = { key: "ArrowLeft" };
    act(() => pattern.focus());
    const calls = invoke.mock.calls.length;
    fireEvent.keyDown(pattern, left);
    expect(forward).toHaveFocus();
    expect(fireEvent.keyDown(forward, { key: "Enter", repeat: true })).toBe(
      false,
    );
    fireEvent.keyDown(forward, left);
    expect(forward).toHaveFocus();
    expect(forward).toHaveAttribute("aria-keyshortcuts", "ArrowRight");
    fireEvent.keyDown(forward, { key: "ArrowRight" });
    expect(pattern).toHaveFocus();
    act(() => back.focus());
    fireEvent.keyDown(back, left);
    expect(forward).toHaveFocus();
    await act(async () => incoming.resolve());
    expect(forward).toHaveFocus();
    expect(forward).toHaveAttribute(
      "aria-keyshortcuts",
      "ArrowLeft ArrowRight",
    );
    fireEvent.keyDown(forward, { ...left, repeat: true });
    expect(forward).toHaveFocus();
    fireEvent.keyDown(forward, left);
    expect(resultRows("时间线分钟")[0]).toHaveFocus();
    act(() => back.focus());
    fireEvent.click(back);
    expect(resultRows("时间线分钟")[0]).toHaveFocus();
    expect(invoke).toHaveBeenCalledTimes(calls);
  });

  it.each(["empty", "failure", "success", "focus moved"])(
    "uses the scoped return control without waiting for pattern results (%s)",
    async (result) => {
      const incoming = deferred<void>();
      const invoke = bridge(async (cmd, args) => {
        if (cmd === "open_log") return doc;
        if (cmd === "timeline_page")
          return {
            total: 1,
            rows: [{ ...timeline.rows[0], start: 0 }],
          };
        if (cmd === "pattern_page") {
          if (args.bucket === null) return patterns;
          await incoming.promise;
          if (result === "failure") throw temporary;
          return result === "empty" ? { total: 0, rows: [] } : patterns;
        }
      });
      render(<App />);
      openFile();
      await screen.findByText("orders.Service");
      const minute = resultRows("时间线分钟")[0];
      fireEvent.click(minute);
      const back = screen.getByRole("button", { name: "返回分钟" });
      const forward = screen.getByRole("button", { name: "查看模式" });
      const right = { key: "ArrowRight" };
      const calls = invoke.mock.calls.length;
      fireEvent.click(forward);
      expect(back).toHaveFocus();
      expect(fireEvent.keyDown(back, { key: "Enter", repeat: true })).toBe(
        false,
      );
      fireEvent.keyDown(back, { key: "ArrowLeft" });
      expect(minute).toHaveFocus();
      fireEvent.keyDown(minute, right);
      expect(back).toHaveFocus();
      fireEvent.keyDown(back, right);
      expect(back).toHaveFocus();
      expect(back).toHaveAttribute("aria-keyshortcuts", "ArrowLeft");
      act(() => forward.focus());
      fireEvent.keyDown(forward, right);
      expect(back).toHaveFocus();
      if (result === "focus moved") fireEvent.click(back);
      await act(async () => incoming.resolve());
      expect(result === "focus moved" ? minute : back).toHaveFocus();
      if (result !== "focus moved") {
        fireEvent.keyDown(back, { ...right, repeat: true });
        expect(back).toHaveFocus();
        fireEvent.keyDown(back, right);
        if (result === "success") {
          const first = resultRows("故障模式列表")[0];
          expect(first).toHaveFocus();
          expect(first).toHaveAttribute("aria-pressed", "false");
          expect(back).toHaveAttribute(
            "aria-keyshortcuts",
            "ArrowLeft ArrowRight",
          );
        } else {
          expect(back).toHaveFocus();
          expect(back).toHaveAttribute("aria-keyshortcuts", "ArrowLeft");
        }
      }
      if (result === "failure")
        expect(
          screen.getByRole("button", { name: "重试读取故障模式" }),
        ).toBeEnabled();
      if (result === "empty")
        expect(screen.getByText("此范围没有符合条件的模式。")).toBeVisible();
      fireEvent.click(back);
      expect(minute).toHaveFocus();
      expect(invoke).toHaveBeenCalledTimes(calls);
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
      ).toHaveLength(2);
    },
  );

  it("moves a single tab stop without selecting rows, paging or rereading evidence", async () => {
    const invoke = await openFrequencyFixture();
    const minutes = resultRows("时间线分钟");
    expect(tabStops(minutes)).toEqual([0, -1]);
    act(() => minutes[0].focus());
    for (const modifier of [
      "shiftKey",
      "ctrlKey",
      "altKey",
      "metaKey",
      "isComposing",
    ]) {
      expect(
        fireEvent.keyDown(minutes[0], { key: "ArrowDown", [modifier]: true }),
      ).toBe(true);
      expect(minutes[0]).toHaveFocus();
    }
    fireEvent.click(minutes[0]);
    await screen.findByRole("button", { name: /payments.Worker/ });
    const rows = resultRows("故障模式列表");
    expect(tabStops(rows)).toEqual([0, -1, -1]);
    act(() => rows[0].focus());
    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    expect(rows[1]).toHaveFocus();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    fireEvent.click(rows[1]);
    const source = await screen.findByLabelText("日志原文");
    const calls = invoke.mock.calls.length;
    fireEvent.keyDown(rows[1], { key: "End" });
    fireEvent.keyDown(rows[2], { key: "ArrowDown" });
    expect(rows[2]).toHaveFocus();
    expect(tabStops(rows)).toEqual([-1, -1, 0]);
    fireEvent.keyDown(rows[2], { key: "ArrowUp" });
    expect(rows[1]).toHaveFocus();
    fireEvent.keyDown(rows[1], { key: "Home" });
    fireEvent.keyDown(rows[0], { key: "ArrowUp" });
    expect(rows[0]).toHaveFocus();
    expect(rows[1]).toHaveAttribute("aria-pressed", "true");
    act(() => minutes[0].focus());
    expect(tabStops(rows)).toEqual([-1, 0, -1]);
    fireEvent.keyDown(minutes[0], { key: "ArrowDown" });
    expect(minutes[1]).toHaveFocus();
    expect(tabStops(minutes)).toEqual([-1, 0]);
    expect(minutes[0]).toHaveAttribute("aria-pressed", "true");
    act(() => source.focus());
    expect(tabStops(minutes)).toEqual([0, -1]);
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(invoke).toHaveBeenCalledTimes(calls);
    fireEvent.click(minutes[1]);
    await screen.findByRole("button", { name: /定位最高频/ });
    const [first] = resultRows("故障模式列表");
    expect(first.tabIndex).toBe(0);
    expect(screen.getByRole("button", { name: "模式下一页" })).toBeEnabled();
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "End" });
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(first).toHaveFocus();
    expect(screen.getByLabelText("模式页码")).toHaveValue("1");
  });

  it("omits result toolbars when neither list has rows", async () => {
    bridge((cmd) => {
      if (cmd === "open_log")
        return {
          ...doc,
          groups: 0,
          invalid: "0",
          grouping: { ...zeroGrouping, noFailureEvidence: doc.events },
        };
      if (cmd === "timeline_page" || cmd === "pattern_page")
        return { total: 0, rows: [] };
    });
    render(<App />);
    openFile();
    await screen.findByText("没有带有效时间的 WARN、ERROR 或故障模式事件。");
    expect(screen.queryByLabelText("按本页缩放")).toBeNull();
    await screen.findByText("此范围没有符合条件的模式。");
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(screen.queryByText(untimedLabel)).toBeNull();
    const details = screen.getByText(/^全文件分组明细/).closest("details")!;
    expect(details).toHaveAttribute("open");
    expect(details.querySelector("summary")).toHaveTextContent(
      "已归组 0 / 41 个事件",
    );
    expect(details.querySelectorAll("dt")).toHaveLength(1);
    expect(details.querySelector("dt")).toHaveTextContent("未识别到故障信号");
    expect(details.querySelector("dd")).toHaveTextContent("41");
  });

  it("keeps exact file-wide counts and each exclusion reason across a minute filter", async () => {
    const grouping = {
      eligible: "9007199254740993",
      fallback: "1",
      missingLogger: "2",
      emptyLogger: "3",
      invalidLogger: "4",
      noFailureEvidence: "9007199254740995",
    };
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return {
          ...doc,
          grouping,
          events: "18014398509481998",
          missing: "1",
          bytes: "18446744073709551615",
        };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") {
        const count = args.bucket === null ? grouping.eligible : "1";
        return {
          total: 1,
          rows: [{ ...group, count, global: grouping.eligible }],
        };
      }
    });
    render(<App />);
    openFile();
    const row = await screen.findByRole("button", { name: /1970-01-01 00:01/ });
    const summary = screen.getByText(/^全文件分组明细/);
    const details = summary.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    const before = invoke.mock.calls.length;
    fireEvent.click(summary);
    expect(invoke).toHaveBeenCalledTimes(before);
    fireEvent.click(row);
    await screen.findByRole("button", { name: /orders.Service/ });
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(details).toBeVisible();
    expect(details).toHaveAttribute("open");
    expect(details).toHaveTextContent(
      /有效的 Logger.*WARN、ERROR、FATAL.*主异常/,
    );
    expect(details).toHaveTextContent("每个事件只计一次");
    expect(details.querySelector("summary")).toHaveTextContent(
      "全文件分组明细 · 已归组 9,007,199,254,740,993 / 18,014,398,509,481,998 个事件",
    );
    expect(
      Array.from(
        details.querySelectorAll("dl dt, dl dd"),
        (node) => node.textContent,
      ),
    ).toEqual([
      "未识别日志头",
      "1",
      "缺少 Logger 字段",
      "2",
      "Logger 为空",
      "3",
      "Logger 无效",
      "4",
      "未识别到故障信号",
      "9,007,199,254,740,995",
    ]);
  });

  async function checkTiedJump(
    invoke: ReturnType<typeof bridge>,
    name: string,
    pages: number,
  ) {
    const jump = await screen.findByRole("button", { name });
    expect(jump.title).toContain("按列表顺序定位第一个");
    const row = screen.getByRole("button", { name: /payments.Worker/ });
    const reveal = vi.fn();
    row.scrollIntoView = reveal;
    jump.focus();
    fireEvent.click(jump);
    await screen.findByLabelText("日志原文");
    expect(row).toHaveFocus();
    expect(reveal).toHaveBeenCalledWith({
      block: "nearest",
      inline: "nearest",
    });
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
    ).toHaveLength(pages);
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    const source = screen.getByLabelText("日志原文");
    expect(source.textContent).toBe("4c");
    const calls = invoke.mock.calls.length;
    act(() => jump.focus());
    expect(tabStops(resultRows("故障模式列表"))).toEqual([-1, 0, -1]);
    fireEvent.click(jump);
    expect(row).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source.textContent).toBe("4c");
    expect(invoke).toHaveBeenCalledTimes(calls);
  }

  it("focuses the first tied minute leader and preserves its last sample on a repeated jump", async () => {
    const invoke = await openFrequencyFixture();
    fireEvent.click(screen.getByRole("button", { name: /^1970-01-01 00:01/ }));
    await checkTiedJump(invoke, "定位并列最高频 · 3 次", 2);
  });

  it("focuses the first tied whole-file leader and preserves its last hex sample without paging", async () => {
    const rows = [
      { ...group, global: "1" },
      { ...group, index: 1, logger: "payments.Worker", count: "3" },
      { ...group, index: 2, logger: "other.Worker", count: "3" },
    ];
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return {
          ...doc,
          groups: 3,
          globalMostFrequent: { index: 1, count: "3", page: 0, tied: true },
        };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return args.bucket === null
          ? { total: 3, rows, mostFrequent: null }
          : { total: 1, rows: [rows[0]], mostFrequent: null };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page")
        return { ...evidence, bytes: [args.sample === "last" ? 76 : 65] };
    });
    render(<App />);
    openFile();
    await checkTiedJump(invoke, "定位全文件并列最高频 · 3 次", 1);
    fireEvent.click(resultRows("时间线分钟")[0]);
    await screen.findByText("orders.Service");
    expect(screen.queryByRole("button", { name: /最高频/ })).toBeNull();
  });

  it("isolates whole-file retries from a different minute leader and jumps directly to the untimed winner", async () => {
    const late = deferred<void>();
    let attempts = 0;
    const invoke = await openFrequencyFixture(
      async () => {
        if (++attempts === 1) await late.promise;
        else if (attempts === 2) throw temporary;
      },
      { index: 81, page: 4, count: "9007199254741001", tied: false },
    );
    const name = "定位全文件最高频 · 9,007,199,254,741,001 次";
    const [minute] = resultRows("时间线分钟");
    fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.queryByRole("button", { name })).toBeNull();
    fireEvent.click(minute);
    fireEvent.click(
      await screen.findByRole("button", { name: "定位并列最高频 · 3 次" }),
    );
    const source = await screen.findByLabelText("日志原文");
    await act(async () => late.resolve());
    expect(screen.queryByRole("button", { name })).toBeNull();
    expect(
      screen.getByRole("button", { name: /payments.Worker/, pressed: true }),
    ).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    fireEvent.click(minute);
    fireEvent.click(await screen.findByRole("button", { name }));
    const retry = await screen.findByRole("button", {
      name: "重试读取故障模式",
    });
    expect(retry).toHaveFocus();
    expect(screen.queryByRole("button", { name })).toBeNull();
    fireEvent.click(retry);
    await screen.findByLabelText("日志原文");
    expect(
      screen.getByRole("button", { name: /untimed.Worker/, pressed: true }),
    ).toHaveFocus();
    const reads = (command: string) =>
      invoke.mock.calls
        .filter(([cmd]) => cmd === command)
        .map(([, args]) => args);
    expect(
      reads("pattern_page").map(({ bucket, page }) => [bucket, page]),
    ).toEqual([
      [null, 0],
      [null, 4],
      [60, 0],
      [null, 0],
      [null, 4],
      [null, 4],
    ]);
    expect(reads("source_page").map((args) => args.index)).toEqual([79, 81]);
    expect(reads("pattern_activity").map((args) => args.index)).toEqual([
      79, 81,
    ]);
  });

  it.each([
    ["file", "jump"],
    ["minute", "jump"],
    ["file", "retry"],
    ["minute", "retry"],
    ["file", "recover"],
    ["minute", "recover"],
  ])(
    "respects heading re-entry during a delayed %s leader jump (%s)",
    async (scope, action) => {
      const file = scope === "file";
      const bucket = file ? null : 120;
      const index = file ? 81 : 79;
      const page = file ? 4 : 2;
      const late = deferred<void>();
      const failure = deferred<void>();
      const read = vi.fn(() => late.promise);
      if (action !== "jump")
        read.mockImplementationOnce(async () => {
          await failure.promise;
          throw temporary;
        });
      const invoke = await openFrequencyFixture(
        read,
        file ? { index, page, count: "9007199254741001", tied: false } : null,
      );
      if (!file) fireEvent.click(resultRows("时间线分钟")[1]);
      const name = file ? /定位全文件最高频/ : /定位最高频/;
      const jump = await screen.findByRole("button", { name });
      const heading = screen.getByRole("heading", { name: "故障模式" });
      const before = invoke.mock.calls.length;
      jump.focus();
      fireEvent.click(jump);
      const recover = action === "recover";
      if (action !== "jump") {
        const reveal = recover && reenterList(heading);
        await act(async () => failure.resolve());
        const retry = screen.getByRole("button", { name: "重试读取故障模式" });
        if (reveal) {
          expect(heading).toHaveFocus();
          expect(reveal).not.toHaveBeenCalled();
          retry.focus();
        } else expect(retry).toHaveFocus();
        fireEvent.click(retry);
      }
      const reveal = !recover && reenterList(heading);
      await act(async () => late.resolve());
      const source = screen.getByLabelText("日志原文");
      const row = screen.getByRole("button", {
        name: file ? /untimed.Worker/ : /payments.Worker/,
        pressed: true,
      });
      expect(tabStops(resultRows("故障模式列表"))).toEqual([-1, 0]);
      expect(recover ? row : heading).toHaveFocus();
      if (reveal) expect(reveal).not.toHaveBeenCalled();
      const again = screen.getByRole("button", { name });
      act(() => again.focus());
      fireEvent.click(again);
      expect(row).toHaveFocus();
      expect(screen.getByLabelText("日志原文")).toBe(source);
      const id = doc.id;
      const request = ["pattern_page", { id, page, bucket }];
      expect(invoke.mock.calls.slice(before)).toEqual([
        request,
        ...(action === "jump" ? [] : [request]),
        ...(file ? [] : [["pattern_neighbors", { id, index, bucket }]]),
        ["pattern_activity", { id, index }],
        ["source_page", { id, index, sample: "first", page: 0 }],
      ]);
    },
  );

  it.each([
    ["file", "jump", "hidden"],
    ["minute", "retry", "covered"],
    ["minute", "jump", "failure"],
    ["file", "retry", "failure"],
    ["minute", "jump", "partial"],
    ["file", "jump", "offscreen start"],
    ["minute", "retry", "offscreen start"],
  ])(
    "respects scrolling during a delayed %s leader %s (%s)",
    async (scope, action, outcome) => {
      const file = scope === "file";
      const late = deferred<void>();
      const read = vi.fn(() => Promise.resolve());
      if (action === "retry") read.mockRejectedValueOnce(temporary);
      const failed = outcome === "failure";
      read.mockImplementationOnce(async () => {
        await late.promise;
        if (failed) throw temporary;
      });
      const invoke = await openFrequencyFixture(
        read,
        file
          ? { index: 81, page: 4, count: "9007199254741001", tied: false }
          : null,
      );
      if (!file) fireEvent.click(resultRows("时间线分钟")[1]);
      let button = await screen.findByRole("button", { name: /最高频/ });
      const heading = screen.getByRole("heading", { name: "故障模式" });
      const placeHeading = (bottom: number) => {
        heading.getBoundingClientRect = () =>
          new DOMRect(0, bottom - 20, 200, 20);
      };
      const retry = () =>
        screen.getByRole("button", { name: "重试读取故障模式" });
      const partial = outcome === "partial";
      if (partial || outcome === "covered")
        await startTimelineReplacement(invoke);
      const offscreen = outcome === "offscreen start";
      if (action === "retry") {
        // A new attempt must sample its own starting position.
        placeHeading(offscreen ? 140 : 0);
        await act(async () => fireEvent.click(button));
        button = retry();
        expect(button).toHaveFocus();
      }
      placeHeading(offscreen ? 0 : 140);
      button.focus();
      fireEvent.click(button, {
        detail: offscreen || action === "retry" ? 1 : 0,
      });
      expect(heading).toHaveFocus();
      placeHeading(partial ? 78 : outcome === "covered" ? 77 : 0);
      const reveal = trackScroll();
      const top = vi
        .spyOn(HTMLElement.prototype, "offsetTop", "get")
        .mockReturnValue(180);
      onTestFinished(() => top.mockRestore());
      await act(async () => late.resolve());
      const stay = !offscreen && !partial;
      if (stay) {
        expect(heading).toHaveFocus();
        expect(reveal).not.toHaveBeenCalled();
      }
      if (failed) {
        expect(retry()).toBeEnabled();
        placeHeading(140);
        retry().focus();
        await act(async () => fireEvent.click(retry()));
      }
      const row = screen.getByRole("button", {
        name: file ? /untimed.Worker/ : /payments.Worker/,
        pressed: true,
      });
      expect(tabStops(resultRows("故障模式列表"))).toEqual([-1, 0]);
      if (stay && !failed) expect(row.parentElement!.scrollTop).toBe(180);
      else expect(row).toHaveFocus();
      const source = screen.getByLabelText("日志原文");
      const calls = invoke.mock.calls.length;
      fireEvent.click(screen.getByRole("button", { name: /最高频/ }));
      expect(row).toHaveFocus();
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(invoke).toHaveBeenCalledTimes(calls);
      expect(read).toHaveBeenCalledTimes(
        1 + Number(action === "retry") + Number(failed),
      );
    },
  );

  it.each(["leader", "number", "superseded"])(
    "does not take focus from a different minute after a delayed direct jump failure (%s)",
    async (action) => {
      const late = deferred<void>();
      const invoke = await openFrequencyFixture(async () => {
        await late.promise;
        throw temporary;
      });
      const [other, selected] = resultRows("时间线分钟");
      fireEvent.click(selected);
      const jump = await screen.findByRole("button", { name: /定位最高频/ });
      if (action === "leader") fireEvent.click(jump);
      else {
        fireEvent.change(screen.getByLabelText("模式页码"), {
          target: { value: "3" },
        });
        fireEvent.click(screen.getByLabelText("跳转模式页码"));
      }
      expect(screen.getByRole("heading", { name: "故障模式" })).toHaveFocus();
      act(() => other.focus());
      if (action === "superseded") {
        fireEvent.click(other);
        await screen.findByText("other.Worker");
      }
      await act(async () => late.resolve());
      expect(other).toHaveFocus();
      expect(
        Boolean(screen.queryByRole("button", { name: "重试读取故障模式" })),
      ).toBe(action !== "superseded");
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
      ).toHaveLength(0);
    },
  );

  it("retries unusable initial timeline pages only on request", async () => {
    let reply = deferred<unknown>();
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return reply.promise;
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    const pattern = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    const request = ["timeline_page", { id: doc.id, page: 0 }];
    const row = { ...timeline.rows[0], previous: null };
    for (const invalid of [
      null,
      { ...timeline, total: 100_001 },
      {
        total: 17,
        rows: Array.from({ length: 17 }, (_, i) => ({ ...row, start: i * 60 })),
      },
      { total: 2, rows: [row, row] },
      { total: 1, rows: [{ ...row, start: Number.MAX_SAFE_INTEGER }] },
      { total: 1, rows: [{ ...row, start: 61 }] },
      { total: 1, rows: [{ ...row, previous: 0 }] },
      { total: 1, rows: [{ ...row, previous: row.start }] },
      { total: 2, rows: [row, { ...row, start: 180, previous: 120 }] },
      { total: 1, rows: [{ ...row, groups: 16_385 }] },
      { total: 1, rows: [{ ...row, groups: 2 }] },
      { total: 1, rows: [{ ...row, warn: "-1" }] },
      { total: 1, rows: [{ ...row, error: "1.5" }] },
      { total: 1, rows: [{ ...row, patterns: "18446744073709551616" }] },
    ]) {
      await act(async () => reply.resolve(invalid));
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("未能确认时间线页内容，请重试。");
      expect(pattern).toBeEnabled();
      expect(screen.queryByRole("toolbar", { name: "时间线分钟" })).toBeNull();
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "timeline_page"),
      ).toEqual([request]);
      invoke.mockClear();
      reply = deferred<unknown>();
      fireEvent.click(
        within(alert).getByRole("button", { name: "重试读取时间线" }),
      );
    }
    await act(async () => reply.resolve(timeline));
    expect(resultRows("时间线分钟")[0]).toHaveFocus();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(invoke.mock.calls).toEqual([request]);
  });

  it("retries unusable initial pattern pages only on request", async () => {
    let reply = deferred<unknown>();
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return reply.promise;
    });
    render(<App />);
    openFile();
    const minute = await screen.findByRole("button", { name: /^1970-01-01/ });
    const request = ["pattern_page", { id: doc.id, bucket: null, page: 0 }];
    const range = { start: "8176", end: "8179", truncated: false };
    const direction = { offset: range.start, codePoint: 0x202e };
    const logger = {
      logger: "\u202e",
      loggerRange: range,
      loggerDirection: direction,
    };
    const message = {
      message: "界�",
      messageRange: { ...range, end: "8180" },
      messageInvalidByte: "8179",
    };
    const badPreviews = [
      { ...logger, loggerDirection: { ...direction, offset: "1" } },
      { ...logger, loggerDirection: { ...direction, offset: "08176" } },
      { ...logger, loggerDirection: { ...direction, codePoint: null } },
      { ...logger, loggerDirection: { ...direction, codePoint: 0x202d } },
      { ...logger, loggerSpecial: direction },
      { ...logger, loggerRange: null },
      { ...logger, logger: "U+202E", loggerRange: { ...range, end: "8182" } },
      { ...logger, loggerRange: { ...range, end: "8178" } },
      {
        logger: "\u202e\u202e",
        loggerRange: { ...range, end: "8182" },
        loggerDirection: { ...direction, offset: "8179" },
      },
      { loggerRange: { ...range, start: "08176" } },
      { loggerRange: { ...range, start: range.end } },
      { messageRange: { ...range, end: "8175" } },
      {
        messageRange: { ...range, end: "9007199254740994", truncated: true },
        message: "…",
      },
      { ...logger, ...message },
      { ...logger, loggerRange: { ...range, truncated: true } },
      { messageRange: { ...range, end: "8369" } },
      { logger: "x".repeat(97) },
      { message: "x".repeat(193) },
      {
        logger: "x".repeat(94) + "\u202e…",
        loggerRange: { ...range, end: "8273", truncated: true },
        loggerDirection: { ...direction, offset: "8270" },
      },
      { ...message, messageInvalidByte: "8178" },
      { ...message, messageInvalidByte: "8180" },
      { ...message, messageInvalidByte: null },
      { ...message, messageRange: null },
      { ...message, message: "界x" },
      { ...message, messageRange: { ...range, end: "8183" } },
      { ...message, messageSpecial: null },
    ];
    for (const invalid of [
      null,
      { ...patterns, total: -1 },
      { ...patterns, total: 16_385 },
      { ...patterns, rows: [] },
      { ...patterns, rows: [null] },
      { ...patterns, rows: [{ ...group, index: 99 }] },
      { total: 21, rows: [{ ...group, index: 20 }] },
      { ...patterns, rows: [{ ...group, index: 16_384 }] },
      {
        ...patterns,
        rows: [{ ...group, firstMinute: Number.MAX_SAFE_INTEGER }],
      },
      { ...patterns, rows: [{ ...group, logger: 1 }] },
      { ...patterns, rows: [{ ...group, count: "1.5" }] },
      { ...patterns, rows: [{ ...group, global: "18446744073709551616" }] },
      ...badPreviews.map((fields) => ({
        ...patterns,
        rows: [{ ...group, ...fields }],
      })),
    ]) {
      await act(async () => reply.resolve(invalid));
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("未能确认故障模式页内容，请重试。");
      expect(minute).toBeEnabled();
      expect(
        screen.queryByRole("toolbar", { name: "故障模式列表" }),
      ).toBeNull();
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
      ).toEqual([request]);
      invoke.mockClear();
      reply = deferred<unknown>();
      fireEvent.click(
        within(alert).getByRole("button", { name: "重试读取故障模式" }),
      );
    }
    await act(async () => reply.resolve(patterns));
    expect(
      screen.getByRole("button", { name: /orders.Service/ }),
    ).toHaveFocus();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(invoke.mock.calls).toEqual([request]);
  });

  it("withholds impossible exception class destinations until a valid global retry", async () => {
    const primary = { name: "AB", page: 0 };
    const chain = { primary, cause: null, partial: false };
    const full = "a.$_9".padEnd(192, "Z");
    const long = { name: full + "…", page: 0, endPage: 0, truncatedStart: "0" };
    // The default file has exactly one byte on its final nominal page.
    const last = 2 ** 40;
    const tail = { ...long, page: last - 1, endPage: last };
    const split = { ...primary, endPage: 1 };
    const invalid = [
      { ...chain, partial: "false" },
      { ...chain, primary: null },
      { ...chain, primary: null, cause: primary },
      { ...chain, cause: false },
      { partial: true, primary: null },
      { ...chain, primary: { ...primary, page: 1 }, cause: primary },
      { ...chain, primary: split, cause: split },
      { ...chain, primary: long, cause: { ...long, truncatedStart: "192" } },
      // Page 1 at 8192 requires a zero anchor. Page 1 at 16384 excludes it.
      {
        ...chain,
        primary: { ...long, page: 1, endPage: 1, truncatedStart: "8192" },
        cause: { ...long, page: 1, endPage: 2, truncatedStart: "16384" },
      },
      ...[
        { name: "AB" },
        { ...primary, page: "0" },
        { ...primary, endPage: "1" },
        { ...primary, page: -1 },
        { ...primary, page: 0.5 },
        { ...primary, page: last },
        { ...primary, endPage: 0 },
        { ...primary, endPage: 2 },
        { ...primary, truncatedStart: "0" },
        { name: "A", page: 0, endPage: 1 },
        ...["", "A\n", "A:B", "界", full + "A", "A…", long.name].map(
          (name) => ({ name, page: 0 }),
        ),
        { ...long, name: "A…" },
        { ...long, page: 1, endPage: 1 },
        { ...long, page: 1, truncatedStart: "8192" },
        { ...long, endPage: last + 1 },
        { ...tail, truncatedStart: String(BigInt(doc.bytes) - 192n) },
        { name: long.name, page: 0, endPage: 0 },
        { name: long.name, page: 0, truncatedStart: "0" },
        ...[null, {}, "01", "18446744073709551616"].map((truncatedStart) => ({
          ...long,
          truncatedStart,
        })),
      ].map((primary) => ({ ...chain, primary })),
    ];
    const valid = [
      { ...chain, primary: { name: full, page: 0 } },
      { ...chain, primary: { name: "Z", page: last } },
      {
        ...chain,
        primary: { ...tail, truncatedStart: String(BigInt(doc.bytes) - 193n) },
      },
    ];
    let reply = deferred<unknown>();
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: valid.length };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return reply.promise;
    });
    render(<App />);
    await act(async () => openFile());
    const request = ["pattern_page", { id: doc.id, bucket: null, page: 0 }];
    invoke.mockClear();
    for (const exception of invalid) {
      await act(async () =>
        reply.resolve({
          total: valid.length,
          rows: [
            group,
            { ...group, index: 1, exception },
            { ...group, index: 2 },
          ],
        }),
      );
      expect(
        screen.queryByLabelText("故障模式列表"),
        JSON.stringify(exception),
      ).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "未能确认故障模式页内容，请重试。",
      );
      expect(invoke.mock.calls).toEqual([]);
      reply = deferred<unknown>();
      fireEvent.click(screen.getByRole("button", { name: "重试读取故障模式" }));
      expect(invoke.mock.calls).toEqual([request]);
      invoke.mockClear();
    }
    await act(async () =>
      reply.resolve({
        total: valid.length,
        rows: valid.map((exception, index) => ({ ...group, index, exception })),
      }),
    );
    const [first, second, third] = resultRows("故障模式列表");
    expect(first).toHaveFocus();
    expect(within(first).getByTitle(full)).toBeVisible();
    expect(second).toHaveAccessibleName(/异常预览 Z 1$/);
    expect(third).toHaveAccessibleName(/主异常起始字节 9007199254740800 1$/);
    expect(invoke.mock.calls).toEqual([]);
  });

  it("recovers minute exception class destinations on the global first sample", async () => {
    const at = (offset: number) => String(BigInt(doc.bytes) + BigInt(offset));
    const primary = { name: "AB", page: 0, endPage: 1 };
    const cause = {
      name: "C".repeat(192) + "…",
      page: 1,
      endPage: 2,
      truncatedStart: at(16384 - 192),
    };
    const exception = { primary, cause, partial: false };
    const row = {
      ...group,
      exception,
      logger: "L",
      message: "M",
      loggerRange: { start: at(0), end: at(1), truncated: false },
      messageRange: { start: at(2), end: at(3), truncated: false },
    };
    const invoke = bridge((cmd, { page }) => {
      if (cmd === "open_log") return { ...doc, bytes: at(16385) };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return { ...patterns, rows: [row] };
      if (cmd === "pattern_activity") return activity;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "source_page")
        return {
          ...evidence,
          sampleStart: at(0),
          sampleEnd: at(16385),
          sampleEndPage: 2,
          start: at(page === 2 ? 16384 : 0),
          bytes: [page === 2 ? 90 : 76],
          classSpans: page === 2 ? [{ kind: "cause", start: 0, end: 1 }] : [],
          previous: true,
          next: page !== 2,
          continuesNextLine: page !== 2,
        };
    });
    render(<App />);
    await act(async () => openFile());
    const minute = resultRows("时间线分钟")[0];
    minute.focus();
    let action = minute;
    const request = ["pattern_page", { id: doc.id, bucket: 60, page: 0 }];
    for (const invalid of [
      { exception: { ...exception, primary: { ...primary, endPage: "1" } } },
      // Only one byte between the message and the cause for the split AB.
      {
        messageRange: { ...row.messageRange, start: at(8190), end: at(8191) },
        exception: {
          ...exception,
          cause: { ...cause, truncatedStart: at(8192) },
        },
      },
      // Page zero cannot extend past the logger start plus 8192.
      { messageRange: { ...row.messageRange, start: at(8191), end: at(8192) } },
    ]) {
      invoke
        .mockClear()
        .mockResolvedValueOnce({ ...patterns, rows: [{ ...row, ...invalid }] });
      await act(async () => fireEvent.click(action));
      expect(screen.queryByLabelText("故障模式列表")).toBeNull();
      expect(minute).toHaveAttribute("aria-pressed", "true");
      expect(invoke.mock.calls).toEqual([request]);
      action = screen.getByRole("button", { name: "重试读取故障模式" });
    }
    fireEvent.click(action);
    const pattern = await screen.findByRole("button", {
      name: /主链最深原因起始字节 .* 1 \/ 3/,
    });
    expect(pattern).toHaveFocus();
    expect(invoke.mock.calls).toEqual([request, request]);
    fireEvent.keyDown(pattern, { key: "Enter", ctrlKey: true });
    await screen.findByLabelText("日志原文");
    invoke.mockClear();
    fireEvent.click(
      screen.getByRole("button", { name: "定位首个样本主链最深原因类名末尾" }),
    );
    const source = await screen.findByLabelText("日志原文");
    expect(source.querySelector("[data-class=cause]")).toHaveTextContent("Z");
    expect(invoke.mock.calls).toEqual([
      ["source_page", { id: doc.id, index: 0, sample: "first", page: 2 }],
    ]);
  });

  it("limits UTF-8 alignment to three bytes after a damaged preview prefix", async () => {
    // FF E2 82, then U+202E and 87 ASCII bytes. A four-byte character
    // crossing the 96-byte cap leaves exactly 93 original preview bytes.
    let reads = 0;
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return {
          total: 1,
          rows: [
            {
              ...group,
              logger: "��\u202e" + "x".repeat(87) + "…",
              loggerRange: { start: "0", end: "97", truncated: true },
              loggerInvalidByte: "0",
              loggerDirection: {
                offset: ++reads === 1 ? "2" : "3",
                codePoint: 0x202e,
              },
            },
          ],
        };
    });
    render(<App />);
    await act(async () => openFile());
    // Offset 2 would leave only 92 bytes, even though it can follow two replacements.
    expect(screen.queryByRole("toolbar", { name: "故障模式列表" })).toBeNull();
    invoke.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "重试读取故障模式" }));
    expect(
      await screen.findByRole("button", { name: /Logger 含方向控制符/ }),
    ).toHaveFocus();
    expect(invoke.mock.calls).toEqual([
      ["pattern_page", { id: doc.id, bucket: null, page: 0 }],
    ]);
  });

  it.each([1, 2, 3])(
    "recovers exact minute preview targets after a literal replacement and %i damaged bytes",
    async (width) => {
      const damage = [0xf0, 0x90, 0x80].slice(0, width);
      const bytes = [76, 32, 0xef, 0xbf, 0xbd, ...damage, 0xd8, 0x9c, 0];
      const end = String(bytes.length);
      const row = {
        ...group,
        index: 1,
        global: "1",
        logger: "L",
        loggerRange: { start: "0", end: "1", truncated: false },
        message: "��\u061c\0",
        messageRange: { start: "2", end, truncated: false },
        messageInvalidByte: "5",
        messageDirection: { offset: String(5 + width), codePoint: 0x061c },
        messageSpecial: { offset: String(7 + width), codePoint: 0 },
      };
      const first = { ...group, global: "2" };
      const invoke = bridge((cmd) => {
        if (cmd === "open_log") return { ...doc, bytes: end, groups: 2 };
        if (cmd === "timeline_page")
          return {
            ...timeline,
            rows: [{ ...timeline.rows[0], groups: 2, patterns: "2" }],
          };
        if (cmd === "pattern_page") return { total: 2, rows: [first, row] };
        if (cmd === "pattern_neighbors") return neighbors;
        if (cmd === "pattern_activity") return activity;
        if (cmd === "source_page")
          return {
            ...evidence,
            bytes,
            sampleEnd: end,
            selectedEnd: bytes.length,
            invalidUtf8: 5,
            directionControl: { index: 5 + width, codePoint: 0x061c },
            messageSpan: { start: 2, end: bytes.length },
            next: false,
            continuesNextLine: false,
          };
      });
      render(<App />);
      openFile();
      await screen.findByRole("toolbar", { name: "故障模式列表" });
      const minute = resultRows("时间线分钟")[0];
      // The special byte instead points into the second byte of U+061C.
      const messageSpecial = { offset: String(6 + width), codePoint: 0 };
      invoke.mockClear().mockResolvedValueOnce({
        total: 2,
        rows: [first, { ...row, messageSpecial }],
      });
      minute.focus();
      fireEvent.click(minute);
      const retry = await screen.findByRole("button", {
        name: "重试读取故障模式",
      });
      expect(minute).toBeEnabled();
      expect(minute).toHaveFocus();
      expect(
        screen.queryByRole("toolbar", { name: "故障模式列表" }),
      ).toBeNull();
      const request = ["pattern_page", { id: doc.id, bucket: 60, page: 0 }];
      expect(invoke.mock.calls).toEqual([request]);
      fireEvent.click(retry);
      const pattern = await screen.findByRole("button", {
        name: /消息含方向控制符/,
      });
      expect(resultRows("故障模式列表")[0]).toHaveFocus();
      expect(invoke.mock.calls).toEqual([request, request]);
      fireEvent.click(pattern);
      const source = await screen.findByLabelText("日志原文");
      invoke.mockClear();
      for (const [name, offset, byte] of [
        [/定位无效字节 · 首个样本消息/, "5", "f0"],
        [/定位方向控制符 · 首个样本消息/, row.messageDirection.offset, "d8"],
        [/定位特殊字符 · 首个样本消息/, row.messageSpecial.offset, "00"],
      ] as const) {
        fireEvent.click(screen.getByRole("button", { name }));
        expect(byteField()).toHaveValue(offset);
        expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
          byte,
        );
      }
      expect(invoke).not.toHaveBeenCalled();
    },
  );

  it("rejects whole-file pattern indices outside the requested page or total", async () => {
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 21 };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return { total: 21, rows: [{ ...group, index: args.page ? 20 : 0 }] };
    });
    render(<App />);
    openFile();
    let action = await screen.findByRole("button", { name: "模式下一页" });
    for (const index of [0, 21]) {
      invoke.mockClear().mockResolvedValueOnce({
        total: 21,
        rows: [{ ...group, index }],
      });
      fireEvent.click(action);
      action = await screen.findByRole("button", { name: "重试读取故障模式" });
      expect(action).toHaveFocus();
      expect(invoke.mock.calls).toEqual([
        ["pattern_page", { id: doc.id, bucket: null, page: 1 }],
      ]);
    }
    fireEvent.click(action);
    expect(await screen.findByText("21–21 / 21")).toHaveFocus();
  });

  it("retries unusable minute leader pages against the original identity and exact count", async () => {
    const invoke = await openFrequencyFixture();
    fireEvent.click(resultRows("时间线分钟")[1]);
    let action = await screen.findByRole("button", { name: /定位最高频/ });
    const count = "9007199254740993";
    const target = { index: 79, page: 2, count, tied: false };
    const leader = { ...group, index: 79, count, global: "9007199254740996" };
    const other = { ...group, index: 75 };
    const rounded = { ...leader, count: "9007199254740992" };
    const request = ["pattern_page", { id: doc.id, bucket: 120, page: 2 }];
    for (const invalid of [
      { rows: [other, { ...leader, index: 80 }], mostFrequent: target },
      { rows: [leader, leader], mostFrequent: target },
      { rows: [other, leader], mostFrequent: null },
      { rows: [other, leader], mostFrequent: { ...target, tied: true } },
      {
        rows: [
          { ...leader, index: 75 },
          { ...leader, count: "1" },
        ],
        mostFrequent: { ...target, index: 75 },
      },
      { rows: [other, rounded], mostFrequent: target },
      {
        rows: [other, rounded],
        mostFrequent: { ...target, count: rounded.count },
      },
    ]) {
      invoke.mockClear().mockResolvedValueOnce({ total: 42, ...invalid });
      fireEvent.click(action);
      action = await screen.findByRole("button", { name: "重试读取故障模式" });
      expect(action).toHaveFocus();
      expect(
        screen.queryByRole("toolbar", { name: "故障模式列表" }),
      ).toBeNull();
      expect(invoke.mock.calls).toEqual([request]);
    }
    invoke.mockClear();
    fireEvent.click(action);
    await screen.findByLabelText("日志原文");
    const selected = screen.getByRole("button", {
      name: /payments.Worker/,
      pressed: true,
    });
    expect(selected).toHaveFocus();
    expect(selected).toHaveTextContent(
      "9,007,199,254,740,993 / 9,007,199,254,740,996",
    );
    const key = { id: doc.id, index: 79 };
    expect(invoke.mock.calls).toHaveLength(4);
    expect(invoke.mock.calls).toEqual(
      expect.arrayContaining([
        request,
        ["pattern_activity", key],
        ["pattern_neighbors", { ...key, bucket: 120 }],
        ["source_page", { ...key, sample: "first", page: 0 }],
      ]),
    );
  });

  it("leaves the retry destination to the scoped leader even after another failure", async () => {
    let attempts = 0;
    const invoke = await openFrequencyFixture(async () => {
      if (++attempts < 3) throw temporary;
    });
    fireEvent.click(resultRows("时间线分钟")[1]);
    fireEvent.click(await screen.findByRole("button", { name: /定位最高频/ }));
    const retry = () =>
      screen.findByRole("button", { name: "重试读取故障模式" });
    const firstFailure = await retry();
    expect(firstFailure).toHaveFocus();
    expectFreshEnter(firstFailure);
    expect(attempts).toBe(1);
    fireEvent.click(firstFailure);
    expect(await retry()).toHaveFocus();
    fireEvent.click(await retry());
    await screen.findByLabelText("日志原文");
    const leader = screen.getByRole("button", {
      name: /payments.Worker/,
      pressed: true,
    });
    expect(leader).toHaveFocus();
    expectFreshEnter(leader);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(1);
  });

  it("retries the exact scoped leader page and respects focus moved during the read", async () => {
    const incoming = deferred<void>();
    let attempts = 0;
    const invoke = await openFrequencyFixture(async () => {
      if (++attempts === 1) throw temporary;
      await incoming.promise;
    });
    const minute = screen.getByRole("button", { name: /^1970-01-01 00:02/ });
    fireEvent.click(minute);
    const jump = await screen.findByRole("button", {
      name: "定位最高频 · 9,007,199,254,740,993 次",
    });
    fireEvent.click(screen.getByRole("button", { name: /orders.Service/ }));
    await screen.findByLabelText("日志原文");
    fireEvent.click(jump);
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    fireEvent.click(
      await screen.findByRole("button", { name: "重试读取故障模式" }),
    );
    minute.focus();
    await act(async () => incoming.resolve());
    await screen.findByLabelText("日志原文");
    expect(minute).toHaveFocus();
    expect(minute).toHaveAttribute("aria-pressed", "true");
    expect(tabStops(resultRows("故障模式列表"))).toEqual([-1, 0]);
    expect(
      screen.getByRole("button", { name: /payments.Worker/, pressed: true }),
    ).toBeVisible();
    expect(invoke).toHaveBeenCalledWith("source_page", {
      id: doc.id,
      index: 79,
      sample: "first",
      page: 0,
    });
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "pattern_page")
        .map(([, args]) => [args.bucket, args.page]),
    ).toEqual([
      [null, 0],
      [120, 0],
      [120, 2],
      [120, 2],
    ]);
  });

  it("discards a pending leader jump when another minute supersedes it", async () => {
    const late = deferred<void>();
    const invoke = await openFrequencyFixture(() => late.promise);
    fireEvent.click(screen.getByRole("button", { name: /^1970-01-01 00:02/ }));
    fireEvent.click(await screen.findByRole("button", { name: /定位最高频/ }));
    fireEvent.click(screen.getByRole("button", { name: /^1970-01-01 00:01/ }));
    const row = await screen.findByRole("button", { name: /orders.Service/ });
    row.focus();
    fireEvent.click(row);
    const source = await screen.findByLabelText("日志原文");
    await act(async () => late.resolve());
    expect(row).toHaveFocus();
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "source_page")
        .map(([, args]) => args.index),
    ).toEqual([0]);
  });

  it.each([
    {
      utc: true,
      previous: "1969-12-31 23:59",
      current: "1970-01-02 02:02",
      distance: "1 天 2 小时 3 分钟",
    },
    {
      utc: false,
      previous: "2024-03-10 01:59",
      current: "2024-03-10 03:00",
      distance: "1 小时 1 分钟",
    },
    {
      utc: true,
      previous: "1970-01-01 00:00",
      current: "9999-12-31 23:59",
      distance: "2,932,896 天 23 小时 59 分钟",
    },
  ])(
    "shows sparse bucket spacing on the log axis at $current",
    async ({ utc, previous, current, distance }) => {
      const seconds = (time: string) =>
        Date.parse(time.replace(" ", "T") + ":00Z") / 1000;
      const start = seconds(previous);
      const rows = [
        { ...timeline.rows[0], start: start - 60, previous: null },
        { ...timeline.rows[0], start, previous: start - 60 },
        { ...timeline.rows[0], start: seconds(current), previous: start },
      ];
      const invoke = bridge((cmd) => {
        if (cmd === "open_log") return { ...doc, utc };
        if (cmd === "timeline_page") return { total: rows.length, rows };
        if (cmd === "pattern_page") return patterns;
      });
      render(<App />);
      openFile();
      const list = await screen.findByRole("toolbar", { name: "时间线分钟" });
      const [first, consecutive, sparse] = within(list).getAllByRole("button");
      expect(first).not.toHaveAccessibleDescription();
      expect(consecutive).not.toHaveAccessibleDescription();
      expect(within(list).getAllByText(/^距上一时间桶/)).toHaveLength(1);
      expect(
        within(sparse).getByText("距上一时间桶 " + distance),
      ).toBeVisible();
      expect(sparse).toHaveAccessibleName(
        current + "，WARN 1 次，ERROR 0 次，模式匹配 1 次，共 1 种",
      );
      expect(sparse).toHaveAccessibleDescription(
        `上一时间桶 ${previous} ${utc ? "UTC" : "日志本地时间"}，起点相隔 ${distance}`,
      );
      fireEvent.keyDown(first, { key: "End" });
      expect(sparse).toHaveFocus();
      fireEvent.click(sparse);
      await screen.findByText(current + ":00 起的一分钟");
      expect(sparse).toHaveAttribute("aria-pressed", "true");
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "timeline_page"),
      ).toHaveLength(1);
    },
  );

  it("drops obsolete bucket spacing during a failed jump, retry and replacement", async () => {
    const late = deferred<void>();
    let opens = 0,
      attempts = 0;
    const page = (start: number, previous: number, error = "0") => ({
      total: 33,
      rows: [{ ...timeline.rows[0], start, previous, error }],
    });
    bridge((cmd, args) => {
      if (cmd === "open_log")
        return ++opens === 1
          ? { ...doc, errorPeak: { start: 3600, page: 2, count: "3" } }
          : { ...doc, id: "13" };
      if (cmd === "timeline_page") {
        if (args.id === "13") return timeline;
        if (args.page === 1) return late.promise.then(() => page(2400, 1800));
        if (args.page === 2) {
          if (++attempts === 1) throw temporary;
          return page(3600, 3300, "3");
        }
        return {
          total: 33,
          rows: [
            { ...timeline.rows[0], start: 0, previous: null },
            { ...timeline.rows[0], start: 120, previous: 0 },
          ],
        };
      }
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    const gap = /^距上一时间桶/;
    await screen.findByText("距上一时间桶 2 分钟");
    fireEvent.click(screen.getByRole("button", { name: "时间线下一页" }));
    expect(screen.queryByText(gap)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /定位 ERROR 峰值/ }));
    const retry = await screen.findByRole("button", { name: "重试读取时间线" });
    expect(screen.queryByText(gap)).toBeNull();
    fireEvent.click(retry);
    const current = await screen.findByText("距上一时间桶 5 分钟");
    await act(async () => late.resolve());
    expect(screen.getByText(gap)).toBe(current);
    openFile();
    await screen.findByRole("button", { name: /00:01，WARN/ });
    expect(screen.queryByText(gap)).toBeNull();
  });

  it("compares equal counts on sparse pages and zooms without changing the selected evidence", async () => {
    const rows = Array.from({ length: 16 }, (_, i) => ({
      start: i * 60,
      warn: "3",
      error: "0",
      patterns: "3",
      groups: 1,
    }));
    const peak = { start: 86400, page: 1, count: "12" };
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return {
          ...doc,
          warnPeak: { start: 0, page: 0, count: "3" },
          errorPeak: { ...peak, count: "3" },
          patternPeak: peak,
          missing: "100",
          missingSeries: { ...zeroSeries, warn: "100" },
        };
      if (cmd === "timeline_page")
        return {
          total: 17,
          rows:
            args.page === 0
              ? rows
              : [
                  {
                    start: peak.start,
                    previous: 15 * 60,
                    warn: "0",
                    error: "3",
                    patterns: "12",
                    groups: 1,
                  },
                ],
        };
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    const widths = (row: HTMLElement) =>
      Array.from(
        row.querySelectorAll<HTMLElement>(".metric i"),
        (bar) => bar.style.width,
      );
    render(<App />);
    openFile();
    const scale = await screen.findByRole("checkbox", { name: "按本页缩放" });
    expect(scale).not.toBeChecked();
    expect(screen.getByText("全文件 · 满格 12 次")).toBeVisible();
    const row = screen.getByRole("button", { name: /00:15，WARN/ });
    expect(widths(row)).toEqual(["25%", "0%", "25%"]);
    fireEvent.click(row);
    const pattern = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    fireEvent.click(pattern);
    const source = await screen.findByLabelText("日志原文");
    const list = screen.getByRole("toolbar", { name: "时间线分钟" });
    list.scrollTop = 100;
    const reads = invoke.mock.calls.length;
    scale.focus();
    fireEvent.click(scale);
    expect(scale).toHaveFocus();
    expect(screen.getByText("当前页 · 满格 3 次")).toBeVisible();
    expect(widths(row)).toEqual(["100%", "0%", "100%"]);
    expect(list.scrollTop).toBe(100);
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(pattern).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(invoke).toHaveBeenCalledTimes(reads);
    fireEvent.click(
      screen.getByRole("button", { name: /定位 模式次数峰值，12 次/ }),
    );
    const destination = await screen.findByRole("button", {
      name: /01-02 00:00，WARN/,
      pressed: true,
    });
    expect(screen.getByText("当前页 · 满格 12 次")).toBeVisible();
    expect(destination).toHaveAccessibleDescription(
      "上一时间桶 1970-01-01 00:15 日志本地时间，起点相隔 23 小时 45 分钟",
    );
    const toggle = screen.getByRole("checkbox", { name: "按本页缩放" });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(
      within(destination).getByText("距上一时间桶 23 小时 45 分钟"),
    ).toBeVisible();
    expect(screen.getByText("全文件 · 满格 12 次")).toBeVisible();
    expect(widths(destination)).toEqual(["0%", "25%", "100%"]);
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "timeline_page")
        .map(([, args]) => args.page),
    ).toEqual([0, 1]);
  });

  it("keeps exact adjacent maxima above the safe integer limit and resets the scale on replacement", async () => {
    let opens = 0;
    const count = "9007199254740992";
    bridge((cmd) => {
      if (cmd === "open_log")
        return {
          ...doc,
          id: String(++opens),
          name: `log-${opens}`,
          errorPeak: { start: 60, page: 0, count },
          warnPeak: { start: 3600, page: 1, count: "9007199254740993" },
        };
      if (cmd === "timeline_page")
        return {
          total: 17,
          rows: [
            { start: 60, warn: "0", error: count, patterns: "0", groups: 0 },
          ],
        };
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    const label = "全文件 · 满格 9,007,199,254,740,993 次";
    await screen.findByText(label);
    fireEvent.click(screen.getByLabelText("按本页缩放"));
    expect(
      screen.getByText("当前页 · 满格 9,007,199,254,740,992 次"),
    ).toBeVisible();
    openFile();
    expect(await screen.findByText(label)).toBeVisible();
    expect(screen.getByLabelText("按本页缩放")).not.toBeChecked();
  });

  it("keeps minute totals exact and offers line breaks only between thousands groups", async () => {
    const rows = [
      {
        start: -60,
        warn: "157331",
        error: "135948",
        patterns: "293279",
        groups: 16384,
      },
      {
        start: 0,
        warn: "1000000",
        error: "9007199254740993",
        patterns: "18446744073709551615",
        groups: 1,
      },
    ];
    bridge((cmd) => {
      if (cmd === "open_log") return { ...doc, groups: 16384 };
      if (cmd === "timeline_page") return { total: rows.length, rows };
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    const first = await screen.findByRole("button", {
      name: "1969-12-31 23:59，WARN 157,331 次，ERROR 135,948 次，模式匹配 293,279 次，共 16,384 种",
    });
    const second = screen.getByRole("button", {
      name: "1970-01-01 00:00，WARN 1,000,000 次，ERROR 9,007,199,254,740,993 次，模式匹配 18,446,744,073,709,551,615 次，共 1 种",
    });
    for (const [row, expected] of [
      [first, ["157,331", "135,948", "293,279", "16,384"]],
      [
        second,
        [
          "1,000,000",
          "9,007,199,254,740,993",
          "18,446,744,073,709,551,615",
          "1",
        ],
      ],
    ] as const) {
      const cells = row.querySelectorAll(".metric, .distinct-groups");
      expect(Array.from(cells, (cell) => cell.textContent)).toEqual(expected);
      row.querySelectorAll(".metric").forEach((cell, i) => {
        const breaks = cell.querySelectorAll("wbr");
        expect(
          Array.from(breaks, (br) => br.previousSibling?.textContent),
        ).toEqual(expected[i].match(/\d+,/g));
      });
    }
  });

  it("distinguishes matching events from distinct groups without requesting pattern previews per minute", async () => {
    const rows = [
      { start: -60, warn: "1", error: "0", patterns: "0", groups: 0 },
      { start: 0, warn: "0", error: "2", patterns: "2", groups: 1 },
      {
        start: 60,
        warn: "0",
        error: "0",
        patterns: "9007199254740993",
        groups: 16384,
      },
    ];
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return { ...doc, groups: 16384 };
      if (cmd === "timeline_page") return { total: rows.length, rows };
      if (cmd === "pattern_page")
        return { total: args.bucket === 0 ? 1 : 16384, rows: [group] };
    });
    render(<App />);
    openFile();
    expect(
      await screen.findByText("模式次数", { selector: ".column-labels span" }),
    ).toHaveAccessibleDescription(
      "匹配故障模式的事件次数，可与 WARN 和 ERROR 重叠",
    );
    expect(screen.getByText("模式种数")).toBeVisible();
    expect(screen.queryByLabelText("按本页缩放")).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "1969-12-31 23:59，WARN 1 次，ERROR 0 次，模式匹配 0 次，共 0 种",
      }),
    ).toBeVisible();
    const repeated = screen.getByRole("button", {
      name: "1970-01-01 00:00，WARN 0 次，ERROR 2 次，模式匹配 2 次，共 1 种",
    });
    expect(
      within(repeated).getByText("2", { selector: ".metric.patterns" }),
    ).toBeVisible();
    expect(
      within(repeated).getByText("1", { selector: ".distinct-groups" }),
    ).toBeVisible();
    const many = screen.getByRole("button", {
      name: /模式匹配 9,007,199,254,740,993 次，共 16,384 种/,
    });
    expect(within(many).getByText("9,007,199,254,740,993")).toBeVisible();
    expect(within(many).getByText("16,384")).toBeVisible();
    expect(many.querySelectorAll(".metric i")).toHaveLength(3);
    fireEvent.click(repeated);
    await screen.findByText("1–1 / 1");
    expect(repeated).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(repeated);
    await screen.findByText("1–20 / 16384");
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "timeline_page"),
    ).toHaveLength(1);
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "pattern_page")
        .map(([, args]) => args.bucket),
    ).toEqual([null, 0, null]);
  });

  function activatePeak(button: HTMLElement) {
    act(() => button.focus());
    fireEvent.click(button, { detail: 0 });
  }

  it("checks declared peaks independently on unselected timeline pages and retries", async () => {
    const high = "9007199254740993";
    const low = "9007199254740992";
    const peak = { ...timeline.rows[0], start: -60, warn: "3", patterns: high };
    const earlier = { ...peak, start: -120, warn: "2", patterns: low };
    const later = { ...peak, start: 0 };
    let reply = deferred<unknown>();
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return {
          ...doc,
          warnPeak: { start: -60, page: 0, count: "3" },
          patternPeak: { start: -60, page: 0, count: high },
          errorPeak: { start: 1200, page: 1, count: "4" },
        };
      if (cmd === "timeline_page") return reply.promise;
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    await screen.findByText("orders.Service");
    const request = ["timeline_page", { id: doc.id, page: 0 }];
    for (const invalid of [
      { total: 0, rows: [] },
      { total: 16, rows: [peak] },
      { total: 17, rows: [earlier, later] },
      { total: 17, rows: [{ ...peak, warn: "2" }] },
      { total: 17, rows: [{ ...peak, patterns: low }] },
      { total: 17, rows: [{ ...earlier, warn: "3" }, peak] },
      { total: 17, rows: [{ ...earlier, patterns: high }, peak] },
      { total: 17, rows: [peak, { ...later, warn: "4" }] },
      { total: 17, rows: [peak, { ...later, error: "4" }] },
      { total: 17, rows: [peak, { ...later, start: 1200 }] },
      { total: 17, rows: [peak, { ...later, start: 1260 }] },
    ]) {
      await act(async () => reply.resolve(invalid));
      expect(screen.getByRole("alert")).toHaveTextContent(
        "未能确认时间线页内容，请重试。",
      );
      expect(screen.queryByRole("toolbar", { name: "时间线分钟" })).toBeNull();
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "timeline_page"),
      ).toEqual([request]);
      invoke.mockClear();
      reply = deferred<unknown>();
      fireEvent.click(screen.getByRole("button", { name: "重试读取时间线" }));
    }
    await act(async () =>
      reply.resolve({ total: 17, rows: [earlier, peak, later] }),
    );
    expect(resultRows("时间线分钟")).toHaveLength(3);
    expect(invoke.mock.calls).toEqual([request]);
  });

  it("checks later pages and explicit previous minutes against declared peaks when paging", async () => {
    const peak = {
      ...timeline.rows[0],
      start: 0,
      patterns: "9007199254740992",
    };
    const later = { ...peak, start: 1200 };
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return {
          ...doc,
          patternPeak: { start: 0, page: 0, count: peak.patterns },
        };
      if (cmd === "timeline_page") return { total: 33, rows: [peak] };
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    await act(async () => openFile());
    async function read(
      name: string,
      row: typeof peak & { previous?: number },
    ) {
      invoke.mockResolvedValueOnce({ total: 33, rows: [row] });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name }));
      });
    }
    const next = "时间线下一页";
    const retry = "重试读取时间线";
    await read(next, { ...peak, start: -60, patterns: "1" });
    await read(retry, { ...peak, patterns: "1" });
    await read(retry, { ...later, previous: -60 });
    await read(retry, { ...later, patterns: "9007199254740993" });
    await read(retry, { ...later, previous: 0 });
    expect(resultRows("时间线分钟")).toHaveLength(1);
    await read(next, { ...later, start: 2400, previous: 0 });
    await read(retry, { ...later, start: 2400, previous: 2100 });
    expect(resultRows("时间线分钟")).toHaveLength(1);
  });

  it("retries only the timeline after a keyboard jump contradicts declared peaks", async () => {
    let attempts = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return { ...doc, errorPeak: { start: 1200, page: 1, count: "4" } };
      if (cmd === "timeline_page") {
        if (args.page === 0) return { ...timeline, total: 17 };
        const error = ["3", "5", "4"][attempts++];
        return {
          total: 17,
          rows: [{ ...timeline.rows[0], start: 1200, error }],
        };
      }
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    await screen.findByRole("toolbar", { name: "时间线分钟" });
    await act(async () =>
      activatePeak(screen.getByRole("button", { name: /定位 ERROR 峰值/ })),
    );
    const retry = () => screen.getByRole("button", { name: "重试读取时间线" });
    expect(retry()).toHaveFocus();
    expect(screen.queryByRole("toolbar", { name: "时间线分钟" })).toBeNull();
    expect(invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page")).toEqual(
      [
        ["pattern_page", { id: doc.id, bucket: null, page: 0 }],
        ["pattern_page", { id: doc.id, bucket: 1200, page: 0 }],
      ],
    );
    fireEvent.click(screen.getByRole("button", { name: /orders.Service/ }));
    const source = await screen.findByLabelText("日志原文");
    invoke.mockClear();
    await act(async () => {
      fireEvent.click(retry());
    });
    expect(retry()).toHaveFocus();
    expect(screen.queryByRole("toolbar", { name: "时间线分钟" })).toBeNull();
    fireEvent.click(retry());
    expect(
      await screen.findByRole("button", {
        name: /^1970-01-01 00:20，WARN 1 次，ERROR 4 次/,
        pressed: true,
      }),
    ).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    const request = ["timeline_page", { id: doc.id, page: 1 }];
    expect(invoke.mock.calls).toEqual([request, request]);
  });

  it("focuses a keyboard peak on the current page and preserves the last hex sample on repeat", async () => {
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return { ...doc, warnPeak: { start: 60, page: 0, count: "1" } };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page")
        return { ...evidence, bytes: [args.sample === "last" ? 76 : 65] };
    });
    render(<App />);
    openFile();
    const row = await screen.findByRole("button", {
      name: /^1970-01-01 00:01/,
    });
    const jump = screen.getByRole("button", { name: /定位 WARN 峰值/ });
    invoke.mockClear();
    activatePeak(jump);
    expect(row).toHaveFocus();
    expectFreshEnter(row);
    expect(row).toHaveAttribute("aria-pressed", "true");
    const pattern = await screen.findByRole("button", {
      name: /orders.Service/,
    });
    fireEvent.keyDown(row, { key: "ArrowRight" });
    expect(pattern).toHaveFocus();
    fireEvent.keyDown(pattern, { key: "ArrowLeft" });
    expect(row).toHaveFocus();
    expect(invoke.mock.calls).toEqual([
      ["pattern_page", { id: doc.id, page: 0, bucket: 60 }],
    ]);
    fireEvent.click(pattern);
    const last = await screen.findByRole("button", { name: "末个样本" });
    fireEvent.click(last);
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    const source = screen.getByLabelText("日志原文");
    source.scrollTop = 47;
    invoke.mockClear();
    activatePeak(jump);
    expect(row).toHaveFocus();
    expect(pattern).toHaveAttribute("aria-pressed", "true");
    expect(last).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source.textContent).toBe("4c");
    expect(source.scrollTop).toBe(47);
    expect(invoke).not.toHaveBeenCalled();
  });

  it.each([
    "stay",
    "repeat",
    "leave",
    "scroll",
    "retry scroll",
    "covered",
    "pointer edge",
    "pointer partial",
    "pointer partial to hidden",
    "pointer edge to visible",
    "pointer above viewport",
    "pointer edge of viewport",
    "pointer partial in viewport",
    "pointer re-enter",
    "other peak",
    "return to peak",
  ])(
    "respects focus during a delayed peak jump by keyboard or pointer (%s)",
    async (action) => {
      const pending = deferred<void>();
      let fail = action === "retry scroll";
      const invoke = bridge(async (cmd, args) => {
        if (cmd === "open_log")
          return {
            ...doc,
            errorPeak: { start: 1800, page: 1, count: "3" },
            warnPeak: { start: 60, page: 0, count: "1" },
          };
        if (cmd === "timeline_page") {
          if (args.page === 0) return { ...timeline, total: 18 };
          if (fail) {
            fail = false;
            throw temporary;
          }
          await pending.promise;
          return {
            total: 18,
            rows: [
              { ...timeline.rows[0], start: 1200 },
              { ...timeline.rows[0], start: 1800, error: "3" },
            ],
          };
        }
        if (cmd === "pattern_page") return patterns;
      });
      render(<App />);
      openFile();
      await screen.findByRole("toolbar", { name: "时间线分钟" });
      const jump = screen.getByRole("button", { name: /定位 ERROR 峰值/ });
      const heading = screen.getByRole("heading", { name: "事件时间线" });
      const close = screen.getByRole("button", { name: "关闭文件" });
      const pointer = action.startsWith("pointer");
      const hides = action === "pointer partial to hidden";
      const appears = action === "pointer edge to visible";
      const plain = action.endsWith("viewport");
      if ((pointer && !plain) || action === "covered") {
        const cancel = await startTimelineReplacement(invoke);
        if (hides) {
          invoke.mockRejectedValueOnce(temporary);
          await act(async () => fireEvent.click(cancel));
          expect(screen.getByText(/取消失败，可重试/)).toBeVisible();
        }
      }
      if (pointer) {
        jump.getBoundingClientRect = () => new DOMRect(0, 130, 120, 60);
        jump.focus();
        fireEvent.click(jump, { detail: 1 });
        const edge = plain ? 0 : 77;
        let before = hides ? 122 : edge + 1;
        if (action.startsWith("pointer edge")) before = edge;
        if (action === "pointer above viewport") before = -1;
        const after = hides || plain ? -234 : appears ? 160 : before;
        // Inserting the rows can move the still-focused peak in either direction.
        jump.getBoundingClientRect = () => {
          const bottom = document.querySelector(".bucket") ? after : before;
          return new DOMRect(0, bottom - 60, 120, 60);
        };
        if (action === "pointer re-enter") {
          act(() => heading.focus());
          act(() => jump.focus());
        }
        expect(jump).toHaveFocus();
        expect(invoke).toHaveBeenCalledWith("pattern_page", {
          id: doc.id,
          bucket: 1800,
          page: 0,
        });
      } else {
        activatePeak(jump);
        expect(heading).toHaveFocus();
        if (action === "covered")
          heading.getBoundingClientRect = () => new DOMRect(0, 48, 200, 20);
      }
      if (action === "retry scroll") {
        const retry = await screen.findByRole("button", {
          name: "重试读取时间线",
        });
        expect(retry).toHaveFocus();
        fireEvent.click(retry);
        expect(heading).toHaveFocus();
      }
      invoke.mockClear();
      if (action === "repeat") {
        activatePeak(jump);
        expect(heading).toHaveFocus();
      }
      if (action === "leave") act(() => close.focus());
      const scrolled = action === "scroll" || action === "retry scroll";
      if (scrolled)
        heading.getBoundingClientRect = () => new DOMRect(0, -100, 200, 20);
      const browsing = action === "other peak" || action === "return to peak";
      const owner =
        action === "other peak"
          ? screen.getByRole("button", { name: /定位 WARN 峰值/ })
          : jump;
      if (browsing) act(() => owner.focus());
      const reveal = trackScroll();
      const top = vi
        .spyOn(HTMLElement.prototype, "offsetTop", "get")
        .mockReturnValue(180);
      onTestFinished(() => top.mockRestore());
      await act(async () => pending.resolve());
      const row = screen.getByRole("button", {
        name: /^1970-01-01 00:30/,
        pressed: true,
      });
      if (action === "leave") expect(close).toHaveFocus();
      else if (scrolled || action === "covered") expect(heading).toHaveFocus();
      else if (browsing || pointer) expect(owner).toHaveFocus();
      else expect(row).toHaveFocus();
      expect(row.parentElement!.scrollTop).toBe(180);
      const shouldReveal =
        action === "stay" ||
        action === "repeat" ||
        action.startsWith("pointer partial");
      expect(reveal.mock.contexts).toEqual(shouldReveal ? [row] : []);
      if (appears || action === "pointer re-enter") {
        fireEvent.click(jump, { detail: 1 });
        expect(reveal.mock.contexts).toEqual([row]);
        expect(jump).toHaveFocus();
      }
      expect(invoke).not.toHaveBeenCalled();
    },
  );

  it.each(["ERROR 峰值", "模式次数峰值"])(
    "jumps directly to a sparse %s page, reveals its row and keeps evidence on a repeated jump",
    exercisePeakJump,
  );

  async function exercisePeakJump(label: string) {
    const byPattern = label === "模式次数峰值";
    const peak = { start: 92100, page: 5, count: "9007199254740993" };
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return {
          ...doc,
          utc: true,
          [byPattern ? "patternPeak" : "errorPeak"]: peak,
        };
      if (cmd === "timeline_page") {
        const start = Number(args.page) * 16;
        return {
          total: 96,
          rows: Array.from({ length: 16 }, (_, i) => ({
            start: start + i === 95 ? peak.start : (start + i) * 60,
            warn: "0",
            error: byPattern ? "0" : start + i === 95 ? peak.count : "1",
            patterns: byPattern && start + i === 95 ? peak.count : "1",
            groups: 1,
          })),
        };
      }
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    const jump = await screen.findByRole("button", {
      name: `定位 ${label}，9,007,199,254,740,993 次，1970-01-02 01:35 UTC`,
    });
    const peaks = screen.getByRole("group", { name: "全文件分钟峰值" });
    expect(within(peaks).getAllByRole("button")).toEqual([jump]);
    expect(screen.queryByRole("button", { name: /定位 WARN/ })).toBeNull();
    expect(jump).toHaveTextContent(label);
    expect(screen.getByText("整个文件")).toBeVisible();
    jump.focus();
    fireEvent.click(jump, { detail: 1 });
    const row = (
      await screen.findByText("1970-01-02 01:35", {
        selector: ".bucket time",
      })
    ).closest("button")!;
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(jump).toHaveFocus();
    expect(resultRows("时间线分钟").filter((b) => b.tabIndex === 0)).toEqual([
      row,
    ]);
    expect(invoke).toHaveBeenCalledWith("pattern_page", {
      id: doc.id,
      bucket: peak.start,
      page: 0,
    });
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    const source = await screen.findByLabelText("日志原文");
    expect(source).toBeVisible();
    const before = invoke.mock.calls.length;
    Object.defineProperty(row, "offsetTop", { value: 450 });
    Object.defineProperty(row, "offsetHeight", { value: 30 });
    Object.defineProperty(row.parentElement!, "clientHeight", { value: 120 });
    const reveal = vi.fn();
    Object.defineProperty(row, "scrollIntoView", { value: reveal });
    jump.focus();
    fireEvent.click(jump, { detail: 1 });
    expect(jump).toHaveFocus();
    expect(reveal).toHaveBeenCalledWith({
      block: "nearest",
      inline: "nearest",
    });
    const hex = screen.getByRole("button", { name: "十六进制" });
    hex.focus();
    fireEvent.click(jump);
    expect(hex).toHaveFocus();
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(row.parentElement!.scrollTop).toBe(360);
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source).toBeVisible();
    expect(invoke).toHaveBeenCalledTimes(before);
    fireEvent.click(screen.getByRole("button", { name: "全部时间" }));
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(await screen.findByText("整个文件")).toBeVisible();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "timeline_page")
        .map(([, args]) => args.page),
    ).toEqual([0, 5]);
  }

  it.each(["WARN", "pattern"])(
    "keeps the latest %s peak across a late page failure, retry and session replacement",
    exercisePeakRetry,
  );

  async function exercisePeakRetry(series: string) {
    const late = deferred<void>();
    const peaks = {
      errorPeak: { start: 1200, page: 1, count: "4" },
      warnPeak: { start: 2400, page: 2, count: "9" },
      patternPeak: { start: 2400, page: 2, count: "7" },
    };
    let opens = 0,
      reads = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return ++opens === 1 ? { ...doc, ...peaks } : { ...doc, id: "13" };
      if (cmd === "timeline_page") {
        if (args.page === 1)
          return late.promise.then(() => {
            throw changed;
          });
        if (args.page === 2) {
          if (++reads === 1) throw temporary;
          return {
            total: 33,
            rows: [
              { start: 2400, warn: "9", error: "0", patterns: "7", groups: 1 },
            ],
          };
        }
        return { ...timeline, total: 33 };
      }
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    expect(await screen.findByLabelText("日志原文")).toBeVisible();
    activatePeak(screen.getByRole("button", { name: /定位 ERROR 峰值/ }));
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    const warn = screen.getByRole("button", {
      name: /定位 WARN 峰值，9 次.*日志本地时间/,
    });
    const pattern = screen.getByRole("button", {
      name: "定位 模式次数峰值，7 次，1970-01-01 00:40 日志本地时间",
    });
    activatePeak(series === "WARN" ? warn : pattern);
    const retry = await screen.findByRole("button", { name: "重试读取时间线" });
    expect(retry).toHaveFocus();
    invoke.mockClear();
    const reveal = trackScroll();
    activatePeak(series === "WARN" ? pattern : warn);
    expectRetryReveal(reveal, retry);
    expectFreshEnter(retry);
    expect(invoke).not.toHaveBeenCalled();
    fireEvent.click(retry);
    await act(async () => late.resolve());
    expect(await screen.findByText("33–33 / 33")).toBeVisible();
    expect(resultRows("时间线分钟")[0]).toHaveFocus();
    fireEvent.click(series === "WARN" ? pattern : warn);
    expect(reads).toBe(2);
    expect(screen.getByText("1970-01-01 00:40:00 起的一分钟")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    openFile();
    expect(await screen.findByText("整个文件")).toBeVisible();
    expect(screen.queryByRole("group", { name: "全文件分钟峰值" })).toBeNull();
  }

  it("leaves unrelated open chords and composition with the active draft", async () => {
    const invoke = await openScopedSample(() => evidence);
    locateByte("0");
    const field = byteField();
    field.focus();
    fireEvent.change(field, { target: { value: "123" } });
    const calls = invoke.mock.calls.length;
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
      for (const event of [
        { key: "o", altKey: true },
        { key: "O", shiftKey: true },
        { key: "o", isComposing: true },
        { key: "o", ctrlKey: true, metaKey: true },
        { key: "p", code: "KeyO" },
      ])
        expect(fireEvent.keyDown(field, { ...modifier, ...event })).toBe(true);
    }
    expect(fireEvent.keyDown(field, { key: "o" })).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(calls);
    expect(field).toHaveFocus();
    expect(field).toHaveValue("123");
    expect(screen.getByText("字节 0 · 样本内")).toBeVisible();
  });

  it("keeps file recovery available when a control consumed the open shortcut", async () => {
    const invoke = bridge(() => {
      throw temporary;
    });
    render(<App />);
    openFile();
    const alert = await screen.findByRole("alert");
    const dismiss = within(alert).getByRole("button", { name: "关闭提示" });
    dismiss.addEventListener("keydown", (event) => event.preventDefault(), {
      once: true,
    });
    const calls = invoke.mock.calls.length;
    expect(fireEvent.keyDown(dismiss, { key: "o", ctrlKey: true })).toBe(false);
    expect(invoke).toHaveBeenCalledTimes(calls);
    expect(alert).toBeVisible();
    expect(dismiss).toHaveFocus();
  });

  it("consumes exact open shortcuts without duplicating a pending request", async () => {
    const result = deferred<null>();
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return result.promise;
    });
    render(<App />);
    const landing = screen.getByRole("button", { name: /打开日志/ });
    const ctrl = { key: "O", ctrlKey: true };
    const meta = { key: "o", metaKey: true };
    expect(fireEvent.keyDown(landing, { ...ctrl, repeat: true })).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(landing, ctrl)).toBe(false);
    const cancel = await screen.findByRole("button", { name: "取消" });
    expect(fireEvent.keyDown(cancel, meta)).toBe(false);
    expect(invoke).toHaveBeenCalledTimes(2);
    await act(async () => result.resolve(null));
    expect(landing).toHaveFocus();
    expect(fireEvent.keyDown(landing, meta)).toBe(false);
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(4));
    expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
      "begin_open",
      "open_log",
      "begin_open",
      "open_log",
    ]);
  });

  it.each(["first open", "replacement"])(
    "orders manual retries of a %s across consecutive bridge failures",
    async (operation) => {
      const replacing = operation === "replacement";
      const invoke = replacing
        ? await openScopedSample(() => evidence)
        : bridge((cmd) => {
            if (cmd === "timeline_page") return timeline;
            if (cmd === "pattern_page") return patterns;
          });
      if (!replacing) render(<App />);
      const source = screen.queryByLabelText("日志原文");
      if (replacing) {
        locateByte("0");
        fireEvent.change(byteField(), { target: { value: "123" } });
      }
      const before = invoke.mock.calls.length;
      invoke
        .mockRejectedValueOnce(Error("private: lost begin reply"))
        .mockRejectedValueOnce(Error("private: dropped begin"))
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(Error("private: dropped open"))
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ ...doc, id: "13", name: "fresh.log" });

      for (const calls of [1, 2, 5]) {
        openFile();
        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent("未能与桌面应用通信，请重试。");
        expect(alert).not.toHaveTextContent("private");
        expect(screen.queryByRole("button", { name: "重新确认" })).toBeNull();
        expect(invoke).toHaveBeenCalledTimes(before + calls);
        if (replacing) {
          expect(alert).toHaveTextContent("未切换文件");
          expect(screen.getByLabelText("日志原文")).toBe(source);
          expect(screen.getByText("字节 0 · 样本内")).toBeVisible();
          expect(byteField()).toHaveValue("123");
        }
        fireEvent.click(
          within(alert).getByRole("button", { name: "关闭提示" }),
        );
      }
      openFile();
      expect(await screen.findByText("fresh.log")).toHaveFocus();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      const owner = String(invoke.mock.calls[0][1].request).split(":")[0];
      const first = replacing ? 2 : 1;
      expect(invoke.mock.calls[before + 4][1].previousId).toBe(
        replacing ? doc.id : null,
      );
      expect(
        invoke.mock.calls
          .slice(before, before + 7)
          .map(([cmd, args]) => [cmd, args.request]),
      ).toEqual([
        ["begin_open", `${owner}:${first}`],
        ["begin_open", `${owner}:${first + 1}`],
        ["begin_open", `${owner}:${first + 2}`],
        ["open_log", `${owner}:${first + 2}`],
        ["recover_open", `${owner}:${first + 2}`],
        ["begin_open", `${owner}:${first + 3}`],
        ["open_log", `${owner}:${first + 3}`],
      ]);
    },
  );

  function expectPaused(workbench: HTMLElement, message = "正在确认打开结果…") {
    expect(workbench).toBeInTheDocument();
    expect(workbench).toHaveAttribute("inert");
    const status = screen
      .getByText(message)
      .closest<HTMLElement>('[role="status"]');
    expect(status).toBeVisible();
    expect(workbench).not.toContainElement(status);
    expect(status).toHaveAttribute("tabindex", "-1");
    expect(status).toHaveFocus();
  }

  it("pauses only during confirmation and resumes the same reader without a read", async () => {
    const invoke = await openScopedSample(() => evidence);
    const workbench = screen.getByRole("main");
    const lost = deferred<void>();
    const recovered = deferred<null>();
    invoke
      .mockClear()
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(async () => {
        await lost.promise;
        throw Error("lost");
      });
    vi.useFakeTimers();
    await act(async () => openFile());
    expect(screen.getByRole("button", { name: "取消" })).toBeEnabled();
    expect(workbench).not.toHaveAttribute("inert");
    const last = screen.getByRole("button", { name: "末个样本" });
    await act(async () => fireEvent.click(last));
    const source = screen.getByLabelText("日志原文");
    locateByte("0");
    fireEvent.change(byteField(), { target: { value: "123" } });
    source.scrollTop = 87;
    invoke.mockReturnValueOnce(recovered.promise);
    await act(async () => lost.resolve());
    expectPaused(workbench);
    expect(workbench).toContainElement(source);
    await act(async () => recovered.resolve(null));
    expect(workbench).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "返回原文" }));
    expect(screen.getByRole("heading", { name: "原文上下文" })).toHaveFocus();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source.scrollTop).toBe(87);
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("41");
    expect(byteField()).toHaveValue("123");
    expect(last).toHaveAttribute("aria-pressed", "true");
    expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
      "begin_open",
      "open_log",
      "source_page",
      "recover_open",
    ]);
  });

  it.each(["empty", "expired", "expires during confirmation"])(
    "keeps the previous recovery screen paused until non-publication (%s)",
    async (state) => {
      const read = deferred<void>();
      const recovered = deferred<null>();
      let invoke: ReturnType<typeof bridge>;
      if (state === "empty") {
        invoke = bridge(() => ({ ...doc, bytes: "0", events: "0" }));
        render(<App />);
        await act(async () => openFile());
      } else {
        invoke = await openScopedSample(async ({ page }) => {
          if (!page) return evidence;
          await read.promise;
          throw expired;
        });
        fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
        if (state === "expired") await act(async () => read.resolve());
      }
      const workbench = screen.getByRole("main");
      invoke
        .mockClear()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(Error("lost"))
        .mockReturnValueOnce(recovered.promise);
      await act(async () => openFile());
      expectPaused(workbench);
      if (state === "expires during confirmation") {
        await act(async () => read.resolve());
        expectPaused(workbench);
      }
      const heading = screen.getByText(
        state === "empty" ? "日志文件为空" : "文件会话已失效",
      );
      expect(workbench).toContainElement(heading);
      await act(async () => recovered.resolve(null));
      expect(workbench).not.toHaveAttribute("inert");
      expect(heading).toBeVisible();
      expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
      expect(
        screen.getByRole("button", { name: "重新选择文件" }),
      ).toBeEnabled();
      expect(screen.queryByRole("button", { name: "返回原文" })).toBeNull();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(invoke).toHaveBeenCalledTimes(3);
    },
  );

  it.each(["first open", "replacement"])(
    "recovers the published %s without reopening or resuming late progress",
    async (operation) => {
      const replacing = operation === "replacement";
      const invoke = replacing
        ? await openScopedSample(() => evidence)
        : bridge(() => {});
      if (!replacing) render(<App />);
      const start = deferred<void>();
      const poll = deferred<Progress>();
      const cancel = deferred<void>();
      const recovered = deferred<Summary>();
      invoke.mockClear().mockImplementation(async (cmd) => {
        if (cmd === "open_log") {
          await start.promise;
          throw Error("private: reply lost");
        }
        if (cmd === "open_progress") return poll.promise;
        if (cmd === "cancel_open") {
          await cancel.promise;
          throw temporary;
        }
        if (cmd === "recover_open") return recovered.promise;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
      });
      vi.useFakeTimers();
      await act(async () => openFile());
      await act(() => vi.advanceTimersByTimeAsync(200));
      fireEvent.click(screen.getByRole("button", { name: "取消" }));
      const main = screen.getByRole("main");
      await act(async () => start.resolve());
      if (replacing) expectPaused(main);
      expect(screen.getByText("正在确认打开结果…")).toBeVisible();
      expect(screen.queryByRole("button", { name: /取消/ })).toBeNull();
      expect(screen.getByRole("button", { name: /打开日志/ })).toBeDisabled();
      if (replacing)
        expect(screen.getByRole("button", { name: "关闭文件" })).toBeDisabled();
      fireEvent.keyDown(window, { ctrlKey: true, key: "o" });
      await act(async () => {
        poll.resolve({ scanned: "8", total: "8", name: "late.log" });
        cancel.resolve();
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(screen.queryByText("late.log")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      const request = invoke.mock.calls[0][1].request;
      expect(
        invoke.mock.calls.map(([cmd, args]) => [cmd, args.request]),
      ).toEqual([
        ["begin_open", request],
        ["open_log", request],
        ["open_progress", request],
        ["cancel_open", request],
        ["recover_open", request],
      ]);
      expect(invoke.mock.calls[4][1].previousId).toBe(
        replacing ? doc.id : null,
      );
      await act(async () =>
        recovered.resolve({ ...doc, id: "13", name: "published.log" }),
      );
      expect(screen.getByText("published.log")).toHaveFocus();
      expect(screen.getByRole("main")).not.toHaveAttribute("inert");
      expect(screen.queryByText("正在确认打开结果…")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(
        invoke.mock.calls.slice(5).map(([cmd, args]) => [cmd, args.id]),
      ).toEqual([
        ["timeline_page", "13"],
        ["pattern_page", "13"],
      ]);
    },
  );

  it.each(["first open", "replacement"])(
    "does not claim a file is current when confirmation also fails on %s",
    async (operation) => {
      const replacing = operation === "replacement";
      const invoke = replacing
        ? await openScopedSample(() => evidence)
        : bridge(() => {});
      if (!replacing) render(<App />);
      invoke
        .mockClear()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce("private/secret.log")
        .mockRejectedValueOnce(
          replacing ? expired : Error("private/second.log"),
        );
      openFile();
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("无法确认打开结果");
      expect(alert).toHaveTextContent("重新选择日志");
      expect(alert).not.toHaveTextContent(/private|未切换文件|返回原文/);
      expect(screen.queryByText(doc.name)).toBeNull();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      const dismiss = within(alert).getByRole("button", { name: "关闭提示" });
      expect(dismiss).toHaveFocus();
      const retry = within(alert).queryByRole("button", { name: "重新确认" });
      if (replacing) expect(retry).toBeNull();
      else expect(retry).toBeEnabled();
      fireEvent.click(dismiss);
      expect(screen.queryByRole("button", { name: "重新确认" })).toBeNull();
      expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
      expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
        "begin_open",
        "open_log",
        "recover_open",
      ]);
      invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce({
        ...doc,
        id: "14",
        name: "manual.log",
        bytes: "0",
        events: "0",
      });
      openFile();
      expect(await screen.findByText("manual.log")).toBeVisible();
      expect(
        screen.getByRole("heading", { name: "日志文件为空" }),
      ).toHaveFocus();
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  const summaryPeak = { start: -60, page: 0, count: "1" };
  const summaryLeader = { index: 0, page: 0, count: "2", tied: false };
  const beyondU64 = "18446744073709551616";
  it.each([
    ...[undefined, 13, "0", "013", beyondU64, "9", doc.id].map((id) => ({
      id,
    })),
    { release: false },
    { name: 12 },
    { profile: "constructor" },
    { noHeaders: 0 },
    { utc: "false" },
    { bytes: "00" },
    { events: "invalid" },
    { missing: -1 },
    { invalid: beyondU64 },
    { groups: -1 },
    { groups: 1.5 },
    { groups: 16_385 },
    { grouping: null },
    ...Object.keys(zeroGrouping).map((key) => ({
      grouping: { ...zeroGrouping, [key]: undefined },
    })),
    { missingSeries: { ...zeroSeries, patterns: "01" } },
    { invalidSeries: { ...zeroSeries, warn: 0 } },
    { errorPeak: undefined },
    { errorPeak: { ...summaryPeak, start: 8_640_000_000_060 } },
    { warnPeak: { ...summaryPeak, start: -1 } },
    { patternPeak: { ...summaryPeak, page: 6250 } },
    { errorPeak: { ...summaryPeak, page: -1 } },
    { warnPeak: { ...summaryPeak, page: 0.5 } },
    { patternPeak: { ...summaryPeak, count: "0" } },
    { globalMostFrequent: undefined },
    { globalMostFrequent: summaryLeader },
    ...[
      { index: 21, page: 1 },
      { index: 20, page: 0 },
      { index: 0.5 },
      { count: "1" },
      { count: beyondU64 },
      { tied: 0 },
    ].map((fields) => ({
      groups: 21,
      globalMostFrequent: { ...summaryLeader, ...fields },
    })),
  ])(
    "confirms an invalid direct summary (%#) before loading any evidence",
    async (fields) => {
      const replacing =
        "release" in fields ||
        ("id" in fields && (fields.id === "9" || fields.id === doc.id));
      const published = { ...doc, id: "14", name: "published.log" };
      const invoke = bridge((cmd) => {
        if (cmd === "open_log")
          return { ...doc, id: "13", name: "unverified.log", ...fields };
        if (cmd === "recover_open") return published;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
      });
      render(<App />);
      if (replacing) {
        invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce(doc);
        await act(async () => openFile());
        invoke.mockClear();
      }
      await act(async () => openFile());
      const request = invoke.mock.calls[0][1].request;
      expect(invoke.mock.calls).toEqual([
        ["begin_open", { request }],
        ["open_log", { request, profile: "springModern" }],
        ["recover_open", { request, previousId: replacing ? doc.id : null }],
        ["timeline_page", expect.objectContaining({ id: published.id })],
        ["pattern_page", expect.objectContaining({ id: published.id })],
      ]);
      expect(screen.getByText(published.name)).toHaveFocus();
      expect(screen.queryByText("unverified.log")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it.each(["unchanged", "malformed", "lost"])(
    "settles a missing direct reply with one automatic confirmation (%s)",
    async (result) => {
      const invoke = await openScopedSample(() => evidence);
      const source = screen.getByLabelText("日志原文");
      invoke
        .mockClear()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined);
      if (result === "lost") invoke.mockRejectedValueOnce(Error("private"));
      else invoke.mockResolvedValueOnce(result === "unchanged" ? null : doc);
      await act(async () => openFile());
      const request = invoke.mock.calls[0][1].request;
      const recovery = ["recover_open", { request, previousId: doc.id }];
      expect(invoke.mock.calls).toEqual([
        ["begin_open", { request }],
        ["open_log", { request, profile: "springModern" }],
        recovery,
      ]);
      const alert = screen.getByRole("alert");
      expect(alert).not.toHaveTextContent("private");
      if (result === "unchanged") {
        expect(alert).toHaveTextContent("未切换文件");
        expect(screen.getByLabelText("日志原文")).toBe(source);
      } else {
        expect(alert).toHaveTextContent("无法确认打开结果");
        expect(screen.queryByText(doc.name)).toBeNull();
        expect(screen.queryByLabelText("日志原文")).toBeNull();
      }
      const retry = { name: "重新确认" };
      if (result !== "lost") {
        expect(within(alert).queryByRole("button", retry)).toBeNull();
        return;
      }
      invoke.mockClear().mockResolvedValueOnce({
        ...doc,
        id: "13",
        bytes: "0",
        events: "0",
      });
      await act(async () =>
        fireEvent.click(within(alert).getByRole("button", retry)),
      );
      expect(screen.getByText("日志文件为空")).toHaveFocus();
      expect(invoke.mock.calls).toEqual([recovery]);
    },
  );

  it("accepts adjacent direct IDs at the u64 limit without confirmation", async () => {
    const invoke = bridge(() => {});
    render(<App />);
    for (const id of ["18446744073709551614", "18446744073709551615"]) {
      invoke
        .mockClear()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ ...doc, id })
        .mockResolvedValueOnce(timeline)
        .mockResolvedValueOnce(patterns);
      await act(async () => openFile());
      expect(invoke.mock.calls.map(([cmd, args]) => [cmd, args.id])).toEqual([
        ["begin_open", undefined],
        ["open_log", undefined],
        ["timeline_page", id],
        ["pattern_page", id],
      ]);
    }
  });

  it("accepts exact summary counts and the last legal peak and leader pages", async () => {
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return {
          ...doc,
          bytes: maxU64,
          events: maxU64,
          groups: 16_384,
          warnPeak: { start: -60, page: 6249, count: maxU64 },
          globalMostFrequent: { ...summaryLeader, index: 16_383, page: 819 },
        };
      if (cmd === "timeline_page")
        return {
          total: 100_000,
          rows: [{ ...timeline.rows[0], start: -6_000_000 }],
        };
      if (cmd === "pattern_page") return { ...patterns, total: 16_384 };
    });
    render(<App />);
    await act(async () => openFile());
    expect(
      screen.getByRole("button", {
        name: /定位 WARN 峰值，18,446,744,073,709,551,615 次，1969-12-31 23:59/,
      }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "定位全文件最高频 · 2 次" }),
    ).toBeEnabled();
    expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
      "begin_open",
      "open_log",
      "timeline_page",
      "pattern_page",
    ]);
  });

  it.each([
    undefined,
    doc,
    { ...doc, id: "13", name: "unverified.log", grouping: null },
    { ...doc, id: "13", name: "unverified.log", groups: 16_385 },
    ...[
      13,
      "0",
      "013",
      "13\n",
      "9",
      "18446744073709551616",
      "1".repeat(21),
    ].map((id) => ({ ...doc, id, name: "unverified.log" })),
  ])("rejects an invalid session in the recovery reply (%#)", async (reply) => {
    const invoke = await openScopedSample(() => evidence);
    invoke
      .mockClear()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(Error("lost"))
      .mockResolvedValueOnce(reply);
    await act(async () => openFile());
    expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
      "begin_open",
      "open_log",
      "recover_open",
    ]);
    expect(screen.getByRole("alert")).toHaveTextContent("无法确认打开结果");
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    expect(
      screen.queryByRole("button", { name: /重新确认|关闭.*文件|重试关闭/ }),
    ).toBeNull();
    expect(screen.queryByText("unverified.log")).toBeNull();
    expect(screen.queryByText(doc.name)).toBeNull();
    expect(screen.queryByLabelText("日志原文")).toBeNull();

    invoke
      .mockClear()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        ...doc,
        id: "14",
        name: "fresh.log",
        bytes: "0",
        events: "0",
      });
    await act(async () => openFile());
    expect(screen.getByText("fresh.log")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
      "begin_open",
      "open_log",
    ]);
  });

  const closedSummary = {
    ...doc,
    id: "18446744073709551614",
    name: "closed.log",
    bytes: "0",
    events: "0",
    groups: 0,
    invalid: "0",
    grouping: zeroGrouping,
  };
  async function releasePublication(path: "direct" | "confirmed" | "stale") {
    const invoke = bridge(() => {});
    render(<App />);
    invoke.mockResolvedValueOnce(undefined);
    if (path !== "direct") invoke.mockRejectedValueOnce(Error("lost"));
    if (path === "stale")
      invoke.mockRejectedValueOnce({ ...changed, closeId: closedSummary.id });
    else invoke.mockResolvedValueOnce(closedSummary);
    await act(async () => openFile());
    const name = path === "stale" ? "关闭失效文件" : "关闭文件";
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name }));
    });
    expect(invoke).toHaveBeenLastCalledWith("close_log", {
      id: closedSummary.id,
    });
    return invoke.mockClear();
  }

  it.each(["direct", "confirmed", "stale"] as const)(
    "confirms a replay after closing a %s publication and cancelling the picker",
    async (path) => {
      const invoke = await releasePublication(path);
      invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce(null);
      await act(async () => openFile());
      expect(invoke).toHaveBeenCalledTimes(2);
      invoke
        .mockClear()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(closedSummary)
        .mockResolvedValueOnce({ ...doc, id: maxU64 })
        .mockResolvedValueOnce(timeline)
        .mockResolvedValueOnce(patterns);
      await act(async () => openFile());
      const request = invoke.mock.calls[0][1].request;
      expect(invoke.mock.calls).toEqual([
        ["begin_open", { request }],
        ["open_log", { request, profile: "springModern" }],
        ["recover_open", { request, previousId: null }],
        ["timeline_page", expect.objectContaining({ id: maxU64 })],
        ["pattern_page", expect.objectContaining({ id: maxU64 })],
      ]);
      expect(screen.getByText(doc.name)).toHaveFocus();
      expect(screen.queryByText(closedSummary.name)).toBeNull();
    },
  );

  it.each([
    ["automatic", "summary"],
    ["manual", "summary"],
    ["automatic", "closeId"],
    ["manual", "closeId"],
  ])(
    "rejects a replay after close on %s confirmation of a %s",
    async (path, kind) => {
      const invoke = await releasePublication("direct");
      const manual =
        path === "manual" ? await loseConfirmation(invoke, null) : null;
      if (!manual)
        invoke
          .mockResolvedValueOnce(undefined)
          .mockRejectedValueOnce(Error("lost"));
      if (kind === "summary") invoke.mockResolvedValueOnce(closedSummary);
      else invoke.mockRejectedValueOnce({ ...changed, closeId: "9" });
      await act(async () => {
        if (manual) fireEvent.click(manual.button);
        else openFile();
      });
      if (manual) expect(invoke.mock.calls).toEqual([manual.recovery]);
      else {
        expect(invoke).toHaveBeenCalledTimes(3);
        expect(invoke).toHaveBeenLastCalledWith("recover_open", {
          request: invoke.mock.calls[0][1].request,
          previousId: null,
        });
      }
      expect(screen.queryByText(closedSummary.name)).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent("无法确认打开结果");
      expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
      expect(
        screen.queryByRole("button", { name: /重新确认|关闭.*文件|重试关闭/ }),
      ).toBeNull();
      invoke
        .mockClear()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({
          ...closedSummary,
          id: maxU64,
          name: "fresh.log",
        });
      await act(async () => openFile());
      expect(screen.getByText("fresh.log")).toBeVisible();
      expect(invoke).toHaveBeenCalledTimes(2);
    },
  );

  it("rejects a replay after retirement without trusting a malformed higher ID", async () => {
    const invoke = await openScopedSample(() => evidence);
    await loseConfirmation(invoke, doc.id);
    invoke
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(doc)
      .mockResolvedValueOnce({ ...doc, id: maxU64, events: null });
    await act(async () => openFile());
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(invoke).toHaveBeenLastCalledWith("recover_open", {
      request: invoke.mock.calls[0][1].request,
      previousId: null,
    });
    expect(screen.getByRole("alert")).toHaveTextContent("无法确认打开结果");
    expect(screen.queryByText(doc.name)).toBeNull();
    invoke
      .mockClear()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ ...doc, id: maxU64, events: null })
      .mockResolvedValueOnce({
        ...closedSummary,
        id: "18",
        name: "recovered.log",
      });
    await act(async () => openFile());
    expect(screen.getByText("recovered.log")).toBeVisible();
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("recovers adjacent session IDs at the u64 limit after a stale publication", async () => {
    const previousId = "18446744073709551614";
    const id = "18446744073709551615";
    const invoke = bridge(() => {});
    render(<App />);
    invoke
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(Error("lost"))
      .mockRejectedValueOnce({ ...changed, closeId: previousId });
    await act(async () => openFile());
    expect(screen.getByRole("button", { name: "关闭失效文件" })).toHaveFocus();

    const { button, recovery } = await loseConfirmation(invoke, previousId);
    invoke
      .mockResolvedValueOnce({ ...doc, id })
      .mockResolvedValueOnce(timeline)
      .mockResolvedValueOnce(patterns);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByText(doc.name)).toHaveFocus();
    expect(invoke.mock.calls).toEqual([
      recovery,
      ["timeline_page", expect.objectContaining({ id })],
      ["pattern_page", expect.objectContaining({ id })],
    ]);
  });

  async function loseConfirmation(
    invoke: ReturnType<typeof bridge>,
    previousId: string | null,
  ) {
    invoke
      .mockClear()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(Error("private: open"))
      .mockRejectedValueOnce("private: confirmation");
    await act(async () => openFile());
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("无法确认打开结果");
    expect(alert).not.toHaveTextContent("private");
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    const button = within(alert).getByRole("button", { name: "重新确认" });
    expectFreshEnter(button);
    const request = invoke.mock.calls[0][1].request;
    const recovery = ["recover_open", { request, previousId }];
    expect(invoke.mock.calls).toEqual([
      ["begin_open", { request }],
      ["open_log", { request, profile: "springModern" }],
      recovery,
    ]);
    invoke.mockClear();
    return { button, recovery };
  }

  it.each(["first open", "replacement"])(
    "limits manual confirmation to the original %s and focuses the recovered investigation",
    async (operation) => {
      const replacing = operation === "replacement";
      const late = deferred<void>();
      const invoke = replacing
        ? await openScopedSample(async ({ page }) => {
            if (!page) return evidence;
            await late.promise;
            throw expired;
          })
        : bridge(() => {});
      if (replacing)
        fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
      else render(<App />);
      const { button, recovery } = await loseConfirmation(
        invoke,
        replacing ? doc.id : null,
      );
      const result = deferred<Summary>();
      invoke.mockReturnValueOnce(result.promise);
      fireEvent.change(screen.getByLabelText("日志格式"), {
        target: { value: "logback" },
      });
      vi.useFakeTimers();
      fireEvent.click(button);
      expect(screen.getByRole("status")).toHaveTextContent("正在确认打开结果…");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(
        screen.queryByRole("button", { name: /取消|重新确认/ }),
      ).toBeNull();
      expect(screen.getByRole("button", { name: /打开日志/ })).toBeDisabled();
      expect(screen.getByLabelText("日志格式")).toBeDisabled();
      fireEvent.keyDown(window, { ctrlKey: true, key: "o" });
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(invoke.mock.calls).toEqual([recovery]);

      const id = "9007199254740993";
      const next = { ...doc, id, name: "published.log" };
      const empty = {
        ...next,
        bytes: "0",
        events: "0",
        groups: 0,
        invalid: "0",
        grouping: zeroGrouping,
      };
      await act(async () => result.resolve(replacing ? next : empty));
      await act(async () => late.resolve());
      const name = replacing ? next.name : "日志文件为空";
      expect(screen.getByRole("heading", { name })).toHaveFocus();
      expect(screen.getByText("当前格式 Spring Boot Modern")).toBeVisible();
      expect(screen.getByLabelText("下次打开的日志格式")).toHaveValue(
        "logback",
      );
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(
        invoke.mock.calls.slice(1).map(([cmd, args]) => [cmd, args.id]),
      ).toEqual(
        replacing
          ? [
              ["timeline_page", id],
              ["pattern_page", id],
            ]
          : [],
      );
    },
  );

  it.each([
    temporary,
    expired,
    { ...doc, id: undefined },
    doc,
    { ...doc, id: "9" },
    { ...doc, id: "18446744073709551616" },
    { ...doc, id: "13", patternPeak: { ...summaryPeak, count: beyondU64 } },
  ])(
    "keeps manual confirmation through transport loss but retires it on a terminal response (%#)",
    async (reply) => {
      const invoke = await openScopedSample(() => evidence);
      const { button, recovery } = await loseConfirmation(invoke, doc.id);
      invoke.mockRejectedValueOnce(Error("private"));
      fireEvent.click(button);
      const retry = await screen.findByRole("button", { name: "重新确认" });
      expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
      expect(screen.getByRole("alert")).not.toHaveTextContent("private");
      if ("kind" in reply) invoke.mockRejectedValueOnce(reply);
      else invoke.mockResolvedValueOnce(reply);
      await act(async () => {
        fireEvent.click(retry);
      });
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("无法确认打开结果");
      expect(alert).not.toHaveTextContent(
        /private|读取日志失败|文件会话已关闭/,
      );
      expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
      expect(
        screen.queryByRole("button", { name: /重新确认|关闭.*文件|重试关闭/ }),
      ).toBeNull();
      expect(screen.queryByText(doc.name)).toBeNull();
      expect(invoke.mock.calls).toEqual([recovery, recovery]);
    },
  );

  it.each(["first open", "automatic replacement", "manual replacement"])(
    "focuses the stale publication release after %s and retries only that close",
    async (operation) => {
      const replacing = operation !== "first open";
      const late = deferred<void>();
      const invoke = replacing
        ? await openScopedSample(async ({ page }) => {
            if (!page) return evidence;
            await late.promise;
            throw expired;
          })
        : bridge(() => {});
      const closeId = "18446744073709551615";
      const failure = { ...changed, message: "private", closeId };
      if (replacing)
        fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
      else render(<App />);
      if (operation === "manual replacement") {
        const { button, recovery } = await loseConfirmation(invoke, doc.id);
        invoke.mockRejectedValueOnce(failure);
        await act(async () => {
          fireEvent.click(button);
        });
        expect(invoke.mock.calls).toEqual([recovery]);
      } else {
        invoke
          .mockClear()
          .mockResolvedValueOnce(undefined)
          .mockRejectedValueOnce(Error("private"))
          .mockRejectedValueOnce(failure);
        await act(async () => openFile());
        const request = invoke.mock.calls[0][1].request;
        expect(invoke.mock.calls).toEqual([
          ["begin_open", { request }],
          ["open_log", { request, profile: "springModern" }],
          ["recover_open", { request, previousId: replacing ? doc.id : null }],
        ]);
      }
      await act(async () => late.resolve());
      const warning = screen.getByRole("alert");
      expect(warning).toHaveTextContent("日志已变化或无法验证");
      expect(warning).not.toHaveTextContent(/private|重新确认|重试/);
      expect(screen.queryByText(doc.name)).toBeNull();
      expect(screen.queryByText(group.logger)).toBeNull();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      const release = within(warning).getByRole("button", {
        name: "关闭失效文件",
      });
      expect(release).toHaveFocus();
      expectFreshEnter(release);
      const open = screen.getByRole("button", { name: /打开日志/ });
      expect(open).toBeEnabled();

      const pending = deferred<void>();
      invoke.mockClear().mockImplementationOnce(async () => {
        await pending.promise;
        throw temporary;
      });
      fireEvent.click(release);
      expect(screen.getByRole("button", { name: "正在关闭…" })).toBeDisabled();
      expect(open).toBeDisabled();
      fireEvent.keyDown(window, { ctrlKey: true, key: "o" });
      const close = ["close_log", { id: closeId }];
      expect(invoke.mock.calls).toEqual([close]);
      await act(async () => pending.resolve());
      const retry = screen.getByRole("button", { name: "重试关闭" });
      expect(retry).toHaveFocus();
      expectFreshEnter(retry);
      invoke
        .mockRejectedValueOnce(Error("private"))
        .mockRejectedValueOnce(expired);
      await act(async () => {
        fireEvent.click(retry);
      });
      expect(screen.queryByRole("alert")).toBeNull();
      expect(open).toHaveFocus();
      expect(invoke.mock.calls).toEqual([close, close, close]);
    },
  );

  it.each([
    {},
    { closeId: 13 },
    { closeId: "0" },
    { closeId: "013" },
    { closeId: "+13" },
    { closeId: "13\n" },
    { closeId: "18446744073709551616" },
    { closeId: doc.id },
    { closeId: "9" },
    { kind: "sessionExpired", closeId: "13" },
    { kind: "retryable", closeId: "13" },
    { kind: "other", closeId: "13" },
    { message: "", closeId: "13" },
  ])(
    "rejects an invalid stale publication identity or error (%#)",
    async (fields) => {
      const replacing = fields.closeId === doc.id || fields.closeId === "9";
      const invoke = replacing
        ? await openScopedSample(() => evidence)
        : bridge(() => {});
      if (!replacing) render(<App />);
      invoke
        .mockClear()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(Error())
        .mockRejectedValueOnce({ ...changed, message: "private", ...fields });
      await act(async () => openFile());
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("无法确认打开结果");
      expect(alert).not.toHaveTextContent("private");
      expect(
        screen.queryByRole("button", { name: /关闭.*文件|重试关闭/ }),
      ).toBeNull();
      const retry = screen.queryByRole("button", { name: "重新确认" });
      if (fields.message === "") expect(retry).toBeEnabled();
      else expect(retry).toBeNull();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(invoke).toHaveBeenCalledTimes(3);
    },
  );

  it("keeps a stale publication through cancelled and failed opens until replacement", async () => {
    const invoke = bridge(() => {});
    render(<App />);
    const { button } = await loseConfirmation(invoke, null);
    const previousId = "9007199254740992";
    invoke.mockRejectedValueOnce({ ...changed, closeId: previousId });
    fireEvent.click(button);
    const release = await screen.findByRole("button", { name: "关闭失效文件" });
    const cancelled = deferred<null>();
    invoke
      .mockResolvedValueOnce(undefined)
      .mockReturnValueOnce(cancelled.promise);
    fireEvent.keyDown(release, { ctrlKey: true, key: "o" });
    const cancel = await screen.findByRole("button", { name: "取消" });
    expect(release).toBeDisabled();
    fireEvent.click(cancel);
    await act(async () => cancelled.resolve(null));
    expect(release).toHaveFocus();
    invoke
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce({ ...changed, closeId: "99" });
    await act(async () => openFile());
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    expect(release).toBeEnabled();

    const closeId = "9007199254740993";
    invoke
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(Error())
      .mockRejectedValueOnce({ ...changed, closeId });
    await act(async () => openFile());
    expect(invoke).toHaveBeenLastCalledWith("recover_open", {
      request: expect.any(String),
      previousId,
    });
    expect(screen.getByRole("button", { name: "关闭失效文件" })).toHaveFocus();
    const next = { ...doc, id: "9007199254740994", bytes: "0", events: "0" };
    invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce(next);
    await act(async () => openFile());
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
    await screen.findByRole("heading", { name: "打开日志" });
    expect(invoke.mock.calls.filter(([cmd]) => cmd === "close_log")).toEqual([
      ["close_log", { id: next.id }],
    ]);
  });

  it("explains a negative manual confirmation with no predecessor", async () => {
    const invoke = bridge(() => null);
    render(<App />);
    const { button, recovery } = await loseConfirmation(invoke, null);
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "这次没有打开日志",
    );
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    expect(
      screen.queryByRole("button", { name: /重新确认|关闭原文件|重试关闭/ }),
    ).toBeNull();
    expect(invoke.mock.calls).toEqual([recovery]);
  });

  it.each(["ready", "unconfirmed close"])(
    "offers only the original release action after negative manual confirmation (%s)",
    async (state) => {
      const id = "9007199254740993";
      const invoke = bridge((cmd) => {
        if (cmd === "open_log") return { ...doc, id };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
      });
      render(<App />);
      openFile();
      await screen.findByText("orders.Service");
      const ready = state === "ready";
      if (!ready) {
        invoke.mockRejectedValueOnce(Error()).mockRejectedValueOnce(temporary);
        fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
        await screen.findByRole("button", { name: "重试关闭" });
      }
      const { button, recovery } = await loseConfirmation(invoke, id);
      invoke.mockResolvedValueOnce(null);
      fireEvent.click(button);
      const warning = await screen.findByRole("alert");
      expect(warning).toHaveTextContent(
        ready ? "新日志未打开" : "无法确认关闭结果",
      );
      const release = within(warning).getByRole("button", {
        name: ready ? "关闭原文件" : "重试关闭",
      });
      expect(release).toHaveFocus();
      expectFreshEnter(release);
      expect(screen.queryByText(doc.name)).toBeNull();
      expect(screen.queryByText("orders.Service")).toBeNull();
      expect(screen.queryByRole("button", { name: "重新确认" })).toBeNull();
      expect(invoke.mock.calls).toEqual([recovery]);
      invoke.mockRejectedValueOnce(temporary);
      release.blur();
      await act(async () => {
        fireEvent.click(release);
      });
      expect(screen.getByRole("alert")).toHaveTextContent("无法确认关闭结果");
      const retry = screen.getByRole("button", { name: "重试关闭" });
      expect(retry).toHaveFocus();
      fireEvent.click(retry);
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
      const close = ["close_log", { id }];
      expect(invoke.mock.calls).toEqual([recovery, close, close]);
    },
  );

  it("retires manual confirmation even when the next open is cancelled", async () => {
    const result = deferred<null>();
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return result.promise;
    });
    render(<App />);
    const { button } = await loseConfirmation(invoke, null);
    button.focus();
    fireEvent.keyDown(button, { ctrlKey: true, key: "o" });
    expect(screen.queryByRole("alert")).toBeNull();
    const cancel = await screen.findByRole("button", { name: "取消" });
    expect(cancel).toHaveFocus();
    fireEvent.click(cancel);
    await act(async () => result.resolve(null));
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "重新确认" })).toBeNull();
    expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
      "begin_open",
      "open_log",
      "cancel_open",
    ]);
  });

  it.each(["dismiss", "cancel", "move", "retry", "detach"])(
    "restores Ctrl+O focus only while the reader still owns it (%s)",
    async (action) => {
      const invoke = await openScopedSample(() => evidence);
      const last = screen.getByRole("button", { name: "末个样本" });
      fireEvent.click(last);
      const source = await screen.findByLabelText("日志原文");
      source.scrollTop = 73;
      source.focus();
      const registration = deferred<void>(),
        result = deferred<null>();
      invoke
        .mockImplementationOnce(() => registration.promise)
        .mockImplementationOnce(() => result.promise);
      fireEvent.keyDown(source, { ctrlKey: true, key: "o" });
      if (action === "move") last.focus();
      await act(async () => registration.resolve());
      const cancel = screen.getByRole("button", { name: "取消" });
      expect(action === "move" ? last : cancel).toHaveFocus();
      if (action === "cancel") {
        fireEvent.click(cancel);
        expect(cancel).toBeDisabled();
      }
      if (action === "retry") {
        invoke.mockRejectedValueOnce(temporary);
        fireEvent.click(cancel);
        last.focus();
        await screen.findByRole("alert");
        expect(cancel).toBeEnabled();
        expect(last).toHaveFocus();
      }
      if (action === "detach") {
        fireEvent.click(screen.getByRole("button", { name: "全部时间" }));
        expect(source).not.toBeInTheDocument();
      }
      await act(async () => result.resolve(null));
      if (action === "detach") {
        expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
        return;
      }
      expect(
        action === "move" || action === "retry" ? last : source,
      ).toHaveFocus();
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(source.scrollTop).toBe(73);
      expect(last).toHaveAttribute("aria-pressed", "true");
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
      ).toHaveLength(2);
    },
  );

  it.each([
    ["文件字节偏移", "dismiss", "307", 1, 2, "backward", "357"],
    [
      "定位分钟（日志本地时间）",
      "cancel",
      "1970-01-01 00:7",
      14,
      14,
      "none",
      "1970-01-01 00:57",
    ],
    ["样本段号", "revisit", "307", 0, 1, "forward", "507"],
  ] as const)(
    "resumes the latest Ctrl+O edit after cancellation in %s",
    async (label, action, value, start, end, direction, edited) => {
      const invoke = await openScopedSample(() => ({
        ...evidence,
        sampleEnd: String(399 * 8192 + 1),
        sampleEndPage: 399,
      }));
      const field = screen.getByLabelText<HTMLInputElement>(label);
      const registration = deferred<void>(),
        result = deferred<null>();
      invoke
        .mockClear()
        .mockImplementationOnce(() => registration.promise)
        .mockImplementationOnce(() => result.promise);
      field.focus();
      fireEvent.change(field, { target: { value: value.slice(0, -1) } });
      fireEvent.keyDown(field, { ctrlKey: true, key: "o" });
      fireEvent.change(field, { target: { value } });
      if (action === "revisit") field.setSelectionRange(1, 2, "backward");
      else field.setSelectionRange(start, end, direction);
      await act(async () => registration.resolve());
      const cancel = screen.getByRole("button", { name: "取消" });
      expect(cancel).toHaveFocus();
      if (action === "revisit") {
        field.focus();
        field.setSelectionRange(start, end, direction);
        cancel.focus();
      }
      if (action !== "dismiss") fireEvent.click(cancel);
      await act(async () => result.resolve(null));
      expect(field).toHaveFocus();
      expect(field).toHaveValue(value);
      expect(field.selectionStart).toBe(start);
      expect(field.selectionEnd).toBe(end);
      expect(field.selectionDirection).toBe(direction);
      field.setRangeText("5");
      expect(field).toHaveValue(edited);
      field.blur();
      field.focus();
      expect(field.selectionStart).toBe(0);
      expect(field.selectionEnd).toBe(field.value.length);
      expect(
        invoke.mock.calls
          .map(([cmd]) => cmd)
          .filter((cmd) => cmd !== "open_progress"),
      ).toEqual(
        action === "dismiss"
          ? ["begin_open", "open_log"]
          : ["begin_open", "open_log", "cancel_open"],
      );
    },
  );

  it("returns Ctrl+O focus to the scale checkbox without editing it", async () => {
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return { ...timeline, total: 17 };
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    const field = await screen.findByRole("checkbox", { name: "按本页缩放" });
    field.focus();
    const result = deferred<null>();
    invoke
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(() => result.promise);
    fireEvent.keyDown(field, { ctrlKey: true, key: "o" });
    expect(await screen.findByRole("button", { name: "取消" })).toHaveFocus();
    await act(async () => result.resolve(null));
    expect(field).toHaveFocus();
    expect(field).not.toBeChecked();
  });

  it.each(["close", "page", "input", "moved"])(
    "does not pass the held cancel key to the restored Ctrl+O origin (%s)",
    async (kind) => {
      const invoke = await openScopedSample(() => evidence);
      const result = deferred<null>();
      invoke.mockImplementation(async (cmd) => {
        if (cmd === "open_log") return result.promise;
        if (cmd === "cancel_open") result.resolve(null);
      });
      const close = screen.getByRole("button", { name: "关闭文件" });
      const next = screen.getByRole("button", { name: /下一段/ });
      const origin =
        kind === "close" ? close : kind === "page" ? next : byteField();
      const source = screen.getByLabelText("日志原文");
      fireEvent.change(byteField(), { target: { value: "123" } });
      origin.focus();
      fireEvent.keyDown(origin, { key: "o", ctrlKey: true });
      const cancel = await screen.findByRole("button", { name: "取消" });
      expect(cancel).toHaveFocus();
      expect(fireEvent.keyDown(cancel, { key: "Enter" })).toBe(true);
      fireEvent.click(cancel);
      if (kind === "moved") next.focus();
      await waitFor(() => expect(cancel).not.toBeInTheDocument());
      const repeat = { key: "Enter", repeat: true };
      if (kind === "moved") {
        expect(next).toHaveFocus();
        expect(fireEvent.keyDown(next, repeat)).toBe(true);
      } else {
        expect(origin).toHaveFocus();
        expect(fireEvent.keyDown(origin, repeat)).toBe(false);
        expect(fireEvent.keyDown(origin, repeat)).toBe(false);
        expect(
          fireEvent.keyDown(origin, { ...repeat, isComposing: true }),
        ).toBe(true);
        expect(fireEvent.keyDown(origin, { key: " ", repeat: true })).toBe(
          true,
        );
        if (kind === "input") {
          next.focus();
          expect(fireEvent.keyDown(next, repeat)).toBe(true);
        }
        if (kind === "page") {
          fireEvent.keyUp(next, { key: "Enter" });
          expect(fireEvent.keyDown(next, { key: "Enter" })).toBe(true);
          expect(fireEvent.keyDown(next, repeat)).toBe(true);
        }
      }
      expect(byteField()).toHaveValue("123");
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "cancel_open"),
      ).toHaveLength(1);
      expect(
        invoke.mock.calls.some(
          ([cmd]) => cmd === "close_log" || cmd === "source_at_byte",
        ),
      ).toBe(false);
    },
  );

  it("samples serially, freezes exact counts during cancellation and waits for the worker", async () => {
    vi.useFakeTimers();
    const result = deferred<null>();
    const first = deferred<Progress>();
    const late = deferred<Progress>();
    let polls = 0;
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return result.promise;
      if (cmd === "open_progress")
        return ++polls === 1 ? first.promise : late.promise;
    });
    render(<App />);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /打开日志/ })),
    );
    expect(screen.getByRole("status")).toHaveTextContent("正在准备");
    expect(screen.queryByText(/新文件 ·/)).toBeNull();
    expect(document.querySelector(".replacement-progress")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(199));
    expect(polls).toBe(0);
    await act(() => vi.advanceTimersByTimeAsync(1001));
    expect(polls).toBe(1);
    await act(async () =>
      first.resolve({ scanned: "9007199254740992", total: "9007199254740993" }),
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "99.9");
    expect(screen.getByRole("status")).toHaveTextContent(
      "9,007,199,254,740,992 / 9,007,199,254,740,993 字节",
    );
    await act(() => vi.advanceTimersByTimeAsync(199));
    expect(polls).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(polls).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    fireEvent.keyDown(window, { ctrlKey: true, key: "o" });
    await act(async () =>
      late.resolve({ scanned: doc.bytes, total: doc.bytes }),
    );
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(polls).toBe(2);
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "99.9");
    expect(screen.getByRole("button", { name: "取消中…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /打开日志/ })).toBeDisabled();
    expect(
      invoke.mock.calls.filter(([name]) => name === "begin_open"),
    ).toHaveLength(1);
    await act(async () => result.resolve(null));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("button", { name: /打开日志/ })).toBeEnabled();
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(polls).toBe(2);
  });

  it("retries failed sampling and cancellation, distinguishes empty input and EOF from publication", async () => {
    vi.useFakeTimers();
    const result = deferred<null>();
    const failure = deferred<void>();
    let polls = 0,
      cancels = 0;
    bridge((cmd) => {
      if (cmd === "open_log") return result.promise;
      if (cmd === "open_progress") {
        if (++polls === 1) throw Error("sampling");
        return { scanned: "0", total: "0" };
      }
      if (cmd === "cancel_open" && ++cancels === 1)
        return failure.promise.then(() => {
          throw { kind: "retryable", message: "retry" };
        });
    });
    render(<App />);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /打开日志/ })),
    );
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(screen.getByRole("status")).toHaveTextContent("正在整理");
    expect(screen.getByRole("status")).toHaveTextContent("0 / 0 字节");
    expect(screen.queryByRole("progressbar")).toBeNull();
    const cancel = screen.getByRole("button", { name: "取消" });
    expect(cancel).toHaveFocus();
    // jsdom keeps a disabled button focused, so model focus loss before disabling it.
    cancel.blur();
    fireEvent.click(cancel);
    expect(document.body).toHaveFocus();
    await act(async () => failure.resolve());
    expect(screen.getByRole("alert")).toHaveTextContent("retry");
    expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
    expectFreshEnter(cancel);
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(cancels).toBe(2);
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => result.resolve(null));
  });

  it.each([true, false, 0, "", "private", expired])(
    "resumes sampling until a manual cancellation retry after a non-unit reply (%j)",
    async (reply) => {
      vi.useFakeTimers();
      const result = deferred<null>();
      const pending = deferred<unknown>();
      let polls = 0;
      const invoke = bridge((cmd) => {
        if (cmd === "open_log") return result.promise;
        if (cmd === "open_progress")
          return {
            scanned: String(++polls),
            total: "2",
            name: polls === 1 ? "a.log" : undefined,
          };
        if (cmd === "cancel_open") return null;
      });
      render(<App />);
      await act(async () => openFile());
      const { request } = invoke.mock.calls[0][1];
      await act(() => vi.advanceTimersByTimeAsync(200));
      const cancel = screen.getByRole("button", { name: "取消" });
      cancel.blur();
      invoke.mockClear().mockReturnValueOnce(pending.promise);
      fireEvent.click(cancel);
      expect(cancel).toBeDisabled();
      fireEvent.click(cancel);
      await act(() => vi.advanceTimersByTimeAsync(400));
      expect(invoke.mock.calls).toEqual([["cancel_open", { request }]]);
      await act(async () => pending.resolve(reply));
      expect(screen.getByRole("alert").textContent).toBe(
        "未能确认取消请求，可重试。",
      );
      expect(cancel).toBeEnabled();
      expect(cancel).toHaveFocus();
      expectFreshEnter(cancel);
      await act(() => vi.advanceTimersByTimeAsync(199));
      expect(screen.getByRole("status")).toHaveTextContent("1 / 2 字节");
      expect(polls).toBe(1);
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(screen.getByTitle("a.log")).toBeVisible();
      expect(screen.getByRole("status")).toHaveTextContent("2 / 2 字节");
      await act(async () => fireEvent.click(cancel));
      await act(() => vi.advanceTimersByTimeAsync(600));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(cancel).toBeDisabled();
      expect(screen.getByRole("status")).toHaveTextContent("正在取消");
      expect(invoke.mock.calls).toEqual([
        ["cancel_open", { request }],
        ["open_progress", { request, includeName: false }],
        ["cancel_open", { request }],
      ]);
      await act(async () => result.resolve(null));
      expect(screen.queryByRole("status")).toBeNull();
    },
  );

  it("discards malformed scan samples and their names while preparing", async () => {
    vi.useFakeTimers();
    const result = deferred<null>();
    let sample: object;
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return result.promise;
      if (cmd === "open_progress") return sample;
    });
    render(<App />);
    await act(async () => openFile());
    const status = screen.getByRole("status");
    for (const counters of [
      { scanned: "bad", total: "3" },
      { scanned: "1" },
      { total: "3" },
      { scanned: 1, total: "3" },
      { scanned: "0", total: null },
      { scanned: "-1", total: "3" },
      { scanned: "01", total: "3" },
      { scanned: "0", total: " 3" },
      { scanned: "1", total: "0x3" },
      { scanned: "0", total: "18446744073709551616" },
      { scanned: "0", total: "9".repeat(1000) },
      { scanned: "4", total: "3" },
    ]) {
      sample = { ...counters, name: "rejected.log" };
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(status).toHaveTextContent("正在准备");
      expect(status).not.toHaveTextContent(/rejected.log|已扫描/);
    }
    sample = { scanned: "0", total: "3", name: "accepted.log" };
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(invoke).toHaveBeenLastCalledWith("open_progress", {
      request: invoke.mock.calls[0][1].request,
      includeName: true,
    });
    expect(status).toHaveTextContent("accepted.log");
    expect(status).toHaveTextContent("0 / 3 字节0.0%");
    expect(screen.getByRole("button", { name: "取消" })).toBeEnabled();
    await act(async () => result.resolve(null));
  });

  it("keeps exact scan samples monotonic through EOF and resets on replacement", async () => {
    vi.useFakeTimers();
    const first = deferred<Summary>();
    const next = deferred<null>();
    const total = "18446744073709551615";
    const scanned = "18446744073709551614";
    let sample: Progress;
    let opens = 0;
    const invoke = bridge((cmd) => {
      if (cmd === "open_log")
        return ++opens === 1 ? first.promise : next.promise;
      if (cmd === "open_progress") return sample;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
    });
    async function poll(reading: Progress) {
      sample = reading;
      await act(() => vi.advanceTimersByTimeAsync(200));
    }
    render(<App />);
    await act(async () => openFile());
    const status = screen.getByRole("status");
    await poll({ scanned, total });
    for (const counters of [
      { scanned: "18446744073709551613", total },
      { scanned, total: scanned },
      { scanned: "18446744073709551616", total },
    ]) {
      await poll({ ...counters, name: "rejected.log" });
      expect(status).toHaveTextContent(
        "18,446,744,073,709,551,614 / 18,446,744,073,709,551,615 字节99.9%",
      );
      expect(status).not.toHaveTextContent("rejected.log");
    }
    await poll({ scanned, total, name: "accepted.log" });
    expect(status).toHaveTextContent("accepted.log");
    await poll({ scanned: total, total, name: "ignored.log" });
    expect(invoke).toHaveBeenLastCalledWith("open_progress", {
      request: invoke.mock.calls[0][1].request,
      includeName: false,
    });
    expect(status).toHaveTextContent("正在整理");
    await poll({ scanned, total });
    expect(status).toHaveTextContent("正在整理");
    expect(status).toHaveTextContent("accepted.log");
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "100");
    await act(async () => first.resolve({ ...doc, bytes: total }));
    await act(async () => openFile());
    await poll({ scanned: "1", total: "3", name: "next.log" });
    expect(screen.getByTitle("next.log")).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "33.3");
    await act(async () => next.resolve(null));
  });

  it("only requests the pending basename until a usable sample and retires it on publication", async () => {
    vi.useFakeTimers();
    const result = deferred<Summary>();
    const name = "订单-U+202E.log";
    let polls = 0;
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return result.promise;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "open_progress") {
        if (++polls === 1) throw temporary;
        if (polls === 2) return null;
        if (polls === 3) return { scanned: "1", total: "2", name };
        return { scanned: "2", total: "2" };
      }
    });
    render(<App />);
    await act(async () => openFile());
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(screen.queryByText(name)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(200));
    const pending = within(screen.getByRole("status")).getByText(name);
    expect(pending).toHaveAttribute("title", name);
    expect(screen.queryByText("文件名含方向控制符")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(pending).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("正在整理");
    const request = invoke.mock.calls[0][1].request;
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "open_progress"),
    ).toEqual(
      [true, true, true, false].map((includeName) => [
        "open_progress",
        { request, includeName },
      ]),
    );
    await act(async () => result.resolve({ ...doc, name }));
    expect(pending).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name })).toHaveFocus();
  });

  function observePendingName() {
    let resize: () => void;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", function (callback: () => void) {
      resize = callback;
      return { observe, disconnect };
    });
    function fit(label: HTMLElement, width: number) {
      Object.defineProperties(label, {
        clientWidth: { configurable: true, value: width },
        scrollWidth: { configurable: true, value: 720 },
      });
      act(() => resize?.());
    }
    return { observe, disconnect, fit };
  }

  it.each(["ltr", "rtl"])(
    "inspects the clipped pending name locally across samples and resizes (%s)",
    async (direction) => {
      vi.useFakeTimers();
      const { observe, disconnect, fit } = observePendingName();
      const result = deferred<null>();
      const rtl = direction === "rtl";
      const name = (rtl ? "ملف" : "订单").repeat(32) + "-2.log";
      bridge((cmd, args) => {
        if (cmd === "open_log") return result.promise;
        if (cmd === "open_progress")
          return args.includeName
            ? { scanned: "1", total: "2", name }
            : { scanned: "2", total: "2" };
      });
      render(<App />);
      await act(async () => openFile());
      await act(() => vi.advanceTimersByTimeAsync(200));
      const label = within(screen.getByRole("status")).getByTitle(name);
      const cancel = screen.getByRole("button", { name: "取消" });
      label.style.direction = direction;
      fit(label, 720);
      expect(label.tabIndex).toBe(-1);
      fit(label, 120);
      expect(label.tabIndex).toBe(0);
      expect(observe).toHaveBeenCalledWith(label);
      expect(label).toHaveAccessibleName(name);
      expect(label.getAttribute("aria-keyshortcuts")?.split(" ")).toEqual(
        expect.arrayContaining(["ArrowLeft", "ArrowRight", "Home", "End"]),
      );
      expect(cancel).toHaveFocus();
      label.focus();
      const press = (key: string, options?: KeyboardEventInit) =>
        fireEvent.keyDown(label, { key, ...options });
      const offset = () => label.scrollLeft * (rtl ? -1 : 1);
      expect(press(rtl ? "ArrowLeft" : "ArrowRight")).toBe(false);
      const step = offset();
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(label.clientWidth);
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(screen.getByRole("status")).toHaveTextContent("正在整理");
      expect(label).toHaveFocus();
      expect(offset()).toBe(step);
      for (const flag of [
        "ctrlKey",
        "altKey",
        "shiftKey",
        "metaKey",
        "isComposing",
      ]) {
        expect(press("End", { [flag]: true })).toBe(true);
      }
      expect(press("Tab")).toBe(true);
      expect(offset()).toBe(step);
      expect(press(rtl ? "ArrowRight" : "ArrowLeft")).toBe(false);
      expect(offset()).toBeLessThan(step);
      expect(press("End")).toBe(false);
      expect(offset()).toBeGreaterThanOrEqual(
        label.scrollWidth - label.clientWidth,
      );
      expect(press("Home")).toBe(false);
      expect(label.scrollLeft).toBe(0);
      press("End");
      cancel.focus();
      expect(label.scrollLeft).toBe(0);
      label.focus();
      fit(label, 720);
      expect(label.tabIndex).toBe(-1);
      expect(label).toHaveFocus();
      expect(press("End")).toBe(true);
      expect(disconnect).not.toHaveBeenCalled();
      await act(async () => result.resolve(null));
      expect(label).not.toBeInTheDocument();
      expect(disconnect).toHaveBeenCalled();
      expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
    },
  );

  async function checkBasename(
    name: string,
    visible: string,
    pendingName = visible,
    accessible = visible,
  ) {
    vi.useFakeTimers();
    const result = deferred<Summary>();
    bridge((cmd) => {
      if (cmd === "open_log") return result.promise;
      if (cmd === "open_progress") return { scanned: "1", total: "2", name };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    await act(async () => openFile());
    await act(() => vi.advanceTimersByTimeAsync(200));
    const pending = within(screen.getByRole("status")).getByTitle(pendingName);
    expect(pending.textContent).toBe(pendingName);
    expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
    await act(async () => result.resolve({ ...doc, name }));
    expect(pending).not.toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: accessible });
    expect(heading.textContent).toBe(visible);
    expect(heading).toHaveFocus();
  }

  it.each([
    ["订单 失败.log", "订单 失败.log"],
    ["订单\u00a0失败.log", "特殊字符 订单〔U+00A0〕失败.log"],
    ["订单\u2063失败.log", "特殊字符 订单〔U+2063〕失败.log"],
    [
      "特殊字符 订单〔U+2063〕失败.log",
      "字面文本 特殊字符 订单〔U+2063〕失败.log",
    ],
    [
      "特殊字符 订单〔U+00A0〕失败.log",
      "字面文本 特殊字符 订单〔U+00A0〕失败.log",
    ],
    ["订单  失败.log", "空白标记 订单〔空格×2〕失败.log"],
    [
      "空白标记 订单〔空格×2〕失败.log",
      "字面文本 空白标记 订单〔空格×2〕失败.log",
    ],
    [
      " 订单\t\t〔Tab〕.log ",
      "空白标记 〔空格〕订单〔Tab×2〕〔〔Tab〕.log〔空格〕",
    ],
    ["订单.log", "订单.log"],
    ["订单\u200b.log", "特殊字符 订单〔U+200B〕.log"],
    ["特殊字符 订单〔U+200B〕.log", "字面文本 特殊字符 订单〔U+200B〕.log"],
    ["字面文本 订单.log", "字面文本 字面文本 订单.log"],
    [
      "文件名含方向控制符 · 订单[U+202E].log",
      "字面文本 文件名含方向控制符 · 订单[U+202E].log",
    ],
    [
      "〔X〕\u001b\u0085\u00ad\u2060\ufeff.log",
      "特殊字符 〔〔X〕〔U+001B〕〔U+0085〕〔U+00AD〕〔U+2060〕〔U+FEFF〕.log",
    ],
    ["می\u200cروم 👩\u200d💻.log", "می\u200cروم 👩\u200d💻.log"],
    ["[U+200F].log", "[U+200F].log"],
  ])(
    "identifies basename %# during scanning and after publication",
    (name, visible) => checkBasename(name, visible),
  );

  it.each([
    [
      "x\u200b[U+202E]\u200f.log",
      "x〔U+200B〕[[U+202E][U+200F].log",
      "x〔U+200B〕[[U+202E] [U+200F] .log",
    ],
    [
      "x\u200b\u202e[U+200F].log",
      "x〔U+200B〕[U+202E][[U+200F].log",
      "x〔U+200B〕 [U+202E] [[U+200F].log",
    ],
    [
      "U+202E\u200f\u200b.log",
      "U+202E[U+200F]〔U+200B〕.log",
      "U+202E [U+200F] 〔U+200B〕.log",
    ],
    [
      "\u202eU+200F \u200b.log",
      "[U+202E]U+200F 〔U+200B〕.log",
      "[U+202E] U+200F 〔U+200B〕.log",
    ],
  ])(
    "separates literal and inserted direction codes in basename %#",
    (name, visible, accessible) =>
      checkBasename(
        name,
        "文件名含方向控制符 特殊字符 " + visible,
        "文件名含方向控制符 · 特殊字符 " + visible,
        "文件名含方向控制符 特殊字符 " + accessible,
      ),
  );

  it("does not mislabel current evidence when a named replacement fails", async () => {
    const invoke = await openScopedSample(() => evidence);
    const source = screen.getByLabelText("日志原文");
    const result = deferred<void>();
    const name = "备份\u200b\u202e" + "a".repeat(180) + "\u2069.log";
    const visible =
      "文件名含方向控制符 · 特殊字符 备份〔U+200B〕[U+202E]" +
      "a".repeat(180) +
      "[U+2069].log";
    invoke.mockImplementation(async (cmd) => {
      if (cmd === "open_log") {
        await result.promise;
        throw temporary;
      }
      if (cmd === "open_progress") return { scanned: "4", total: "12", name };
    });
    vi.useFakeTimers();
    await act(async () => openFile());
    await act(() => vi.advanceTimersByTimeAsync(200));
    const pending = screen.getByTitle(visible);
    expect(pending.textContent).toBe(visible);
    expect(pending.closest('[role="status"]')?.textContent).not.toMatch(
      /\p{Bidi_Control}/u,
    );
    expect(screen.getByRole("heading", { name: doc.name })).toBeVisible();
    await act(async () => result.resolve());
    expect(pending).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: doc.name })).toBeVisible();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("打开日志失败，未切换文件");
    expect(alert).toHaveTextContent(temporary.message);
    expect(alert.textContent).not.toContain("备份");
    expect(screen.queryByRole("button", { name: "重新确认" })).toBeNull();
    expect(invoke.mock.calls.some(([cmd]) => cmd === "recover_open")).toBe(
      false,
    );
  });

  async function pendingReplacementFailure() {
    const invoke = await openScopedSample(() => ({
      ...evidence,
      sampleEnd: String(399 * 8192 + 1),
      sampleEndPage: 399,
    }));
    locateByte("0");
    const source = screen.getByLabelText("日志原文");
    const registration = deferred<void>(),
      result = deferred<void>();
    invoke
      .mockClear()
      .mockImplementationOnce(() => registration.promise)
      .mockImplementationOnce(async () => {
        await result.promise;
        throw temporary;
      });
    source.focus();
    fireEvent.keyDown(source, { ctrlKey: true, key: "o" });
    await act(async () => registration.resolve());
    expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
    return { invoke, source, result };
  }

  it.each([
    ["文件字节偏移", "307", 1, 2, "backward", "357"],
    [
      "定位分钟（日志本地时间）",
      "1970-01-01 00:7",
      14,
      14,
      "none",
      "1970-01-01 00:57",
    ],
    ["样本段号", "307", 0, 1, "forward", "507"],
  ] as const)(
    "keeps the active %s edit when a replacement fails",
    async (label, value, start, end, direction, edited) => {
      const { invoke, source, result } = await pendingReplacementFailure();
      const field = screen.getByLabelText<HTMLInputElement>(label);
      field.focus();
      fireEvent.change(field, { target: { value } });
      field.setSelectionRange(start, end, direction);
      const blur = vi.fn();
      field.addEventListener("blur", blur);
      await act(async () => result.resolve());
      expect(screen.getByLabelText(label)).toBe(field);
      expect(field).toHaveFocus();
      expect(blur).not.toHaveBeenCalled();
      expect(field).toHaveValue(value);
      expect(field.selectionStart).toBe(start);
      expect(field.selectionEnd).toBe(end);
      expect(field.selectionDirection).toBe(direction);
      field.setRangeText("5");
      fireEvent.input(field);
      expect(field).toHaveValue(edited);

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("打开日志失败，未切换文件");
      expect(alert).toHaveTextContent(temporary.message);
      const dismiss = within(alert).getByRole("button", { name: "关闭提示" });
      const resume = within(alert).getByRole("button", { name: "返回原文" });
      expect(dismiss).toBeEnabled();
      expect(resume).toBeEnabled();
      const returning = label === "样本段号";
      fireEvent.click(returning ? resume : dismiss);
      expect(alert).not.toBeInTheDocument();
      expect(field).toHaveValue(edited);
      expect(
        returning
          ? screen.getByRole("heading", { name: "原文上下文" })
          : screen.getByRole("button", { name: /打开日志/ }),
      ).toHaveFocus();
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(source.querySelector("[data-byte-target]")).toHaveTextContent(
        "41",
      );
      expect(
        invoke.mock.calls
          .map(([cmd]) => cmd)
          .filter((cmd) => cmd !== "open_progress"),
      ).toEqual(["begin_open", "open_log"]);
    },
  );

  it("focuses dismissal when a replacement fails after leaving an edit", async () => {
    const { result } = await pendingReplacementFailure();
    const field = byteField();
    field.focus();
    fireEvent.change(field, { target: { value: "307" } });
    screen.getByRole("button", { name: "末个样本" }).focus();
    await act(async () => result.resolve());
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    expect(field).toHaveValue("307");
  });

  it("returns from a failed replacement to retained evidence after removing the alert", async () => {
    const invoke = await openScopedSample(() => evidence);
    const last = screen.getByRole("button", { name: "末个样本" });
    fireEvent.click(last);
    const source = await screen.findByLabelText("日志原文");
    locateByte("0");
    fireEvent.change(byteField(), { target: { value: "123" } });
    source.scrollTop = 87;
    const heading = screen.getByRole("heading", { name: "原文上下文" });
    const reveal = vi.fn(() => screen.queryByRole("alert"));
    heading.scrollIntoView = reveal;
    invoke.mockRejectedValueOnce(Error("private/name.log"));
    fireEvent.keyDown(source, { ctrlKey: true, key: "o" });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("打开日志失败，未切换文件");
    expect(alert.textContent).not.toContain("private");
    expect(
      within(alert).getByRole("button", { name: "关闭提示" }),
    ).toHaveFocus();
    const resume = within(alert).getByRole("button", { name: "返回原文" });
    const before = invoke.mock.calls.length;
    resume.focus();
    expectFreshEnter(resume);
    fireEvent.click(resume);
    expect(alert).not.toBeInTheDocument();
    expect(heading).toHaveFocus();
    expect(reveal).toHaveBeenCalledExactlyOnceWith({
      block: "start",
      inline: "nearest",
    });
    expect(reveal).toHaveReturnedWith(null);
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source.scrollTop).toBe(87);
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("41");
    expect(byteField()).toHaveValue("123");
    expect(last).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: /1970-01-01 00:01/, pressed: true }),
    ).toBeVisible();
    expect(invoke).toHaveBeenCalledTimes(before);
  });

  it("offers failed replacement return only for the currently selected reader", async () => {
    const invoke = await openScopedSample(() => evidence);
    const source = screen.getByLabelText("日志原文");
    invoke.mockResolvedValueOnce(undefined).mockRejectedValueOnce(changed);
    openFile();
    const alert = await screen.findByRole("alert");
    const resume = () =>
      within(alert).queryByRole("button", { name: "返回原文" });
    expect(resume()).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "全部时间" }));
    expect(source).not.toBeInTheDocument();
    expect(resume()).toBeNull();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    expect(await screen.findByLabelText("日志原文")).not.toBe(source);
    const heading = screen.getByRole("heading", { name: "原文上下文" });
    fireEvent.click(resume()!);
    expect(heading).toHaveFocus();
    expect(alert).not.toBeInTheDocument();
  });

  it.each(["pending", "retry", "expired"])(
    "handles a failed replacement during a %s source read",
    async (state) => {
      const read = deferred<void>();
      const invoke = await openScopedSample(({ page }) => {
        if (!page) return evidence;
        return read.promise.then(() => {
          throw state === "expired" ? expired : temporary;
        });
      });
      fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
      invoke.mockResolvedValueOnce(undefined).mockRejectedValueOnce(changed);
      openFile();
      const alert = await screen.findByRole("alert");
      const resume = within(alert).getByRole("button", { name: "返回原文" });
      resume.focus();
      const before = invoke.mock.calls.length;
      if (state !== "pending") await act(async () => read.resolve());
      if (state === "expired") {
        expect(resume).not.toBeInTheDocument();
        expect(
          within(alert).queryByRole("button", { name: "返回原文" }),
        ).toBeNull();
        expect(
          screen.getByRole("heading", { name: "文件会话已失效" }),
        ).toHaveFocus();
      } else {
        fireEvent.click(resume);
        expect(
          screen.getByRole("heading", { name: "原文上下文" }),
        ).toHaveFocus();
        expect(alert).not.toBeInTheDocument();
        if (state === "pending") {
          const close = screen.getByRole("button", { name: "关闭文件" });
          close.focus();
          await act(async () => read.resolve());
          expect(close).toHaveFocus();
        }
        expect(
          screen.getByRole("button", { name: "重试读取原文" }),
        ).toBeEnabled();
      }
      expect(invoke).toHaveBeenCalledTimes(before);
    },
  );

  async function replacementByte(
    y: number,
    last = false,
    jump?: "new" | "changed",
  ) {
    const invoke = await openScopedSample(() =>
      jump
        ? { ...evidence, bytes: [65, 90], sampleEnd: "2", selectedEnd: 2 }
        : evidence,
    );
    vi.stubGlobal("innerHeight", 520);
    vi.stubGlobal("innerWidth", last ? 959 : 960);
    if (jump !== "new") locateByte("0");
    const pane = screen.getByLabelText("日志原文");
    const result = deferred<null>();
    invoke.mockClear().mockImplementation(async (cmd) => {
      if (cmd === "open_log") return result.promise;
      if (cmd === "open_progress") return { scanned: "1", total: "2" };
      if (cmd === "cancel_open") throw temporary;
    });
    vi.useFakeTimers();
    const open = () =>
      fireEvent.keyDown(document.activeElement!, { ctrlKey: true, key: "o" });
    if (jump === "new") {
      expect(pane.querySelector("[data-byte-target]")).toBeNull();
      pane.focus();
      await act(async () => open());
      locateByte("1");
    }
    const sticky = () => {
      const bar = document.querySelector(".replacement-progress");
      if (!bar) return 0;
      return (last ? 94 : 70) + (bar.querySelector('[role="alert"]') ? 64 : 0);
    };
    const computed = window.getComputedStyle;
    vi.stubGlobal("getComputedStyle", (node: Element, pseudo?: string) => {
      const style = computed(node, pseudo);
      if (node === document.documentElement)
        style.scrollPaddingTop = `${sticky()}px`;
      return style;
    });
    const shift = vi.fn((_x: number, dy: number) => {
      y -= dy;
    });
    vi.stubGlobal("scrollBy", shift);
    // At the last row the marker starts 17 px above the bottom. Shortening
    // the pane alone leaves it below the new edge until the reader scrolls.
    const gap = last ? 203 : 170;
    pane.getBoundingClientRect = () => {
      const space = parseFloat(
        pane.style.getPropertyValue("--byte-status-space"),
      );
      const height = Math.max(100, Math.min(330, innerHeight - (space || 0)));
      return new DOMRect(0, y + gap, 460, height);
    };
    const position = (row: number) => {
      const marker = pane.querySelector("[data-byte-target]")!;
      const status = within(byteField().closest("form")!).getByRole("status");
      status.getBoundingClientRect = () => new DOMRect(0, y, 460, 35);
      marker.getBoundingClientRect = () =>
        new DOMRect(0, y + gap + row + 140 - pane.scrollTop, 16, 15);
      locateByte("00");
      fireEvent.click(screen.getByRole("button", { name: "跳到标记" }));
      pane.scrollTop = 140;
      expect(pane).toHaveFocus();
      return { marker, status };
    };
    let pair = position(last && !jump ? 285 : 32);
    if (jump === "changed") {
      const before = pair.marker;
      await act(async () => open());
      // The new status has no geometry in jsdom until position runs.
      const top = y;
      locateByte("1");
      y = top;
      shift.mockClear();
      pair = position(last ? 204 : 32);
      expect(pair.marker).not.toBe(before);
    }
    return { pane, ...pair, sticky, shift, result, open, invoke };
  }

  it.each(["new", "changed"] as const)(
    "keeps a %s byte visible when cancelling from the reader fails",
    async (jump) => {
      const last = jump === "changed";
      const { pane, marker, status, sticky, shift, result, invoke } =
        await replacementByte(95, last, jump);
      const cancel = screen.getByRole("button", { name: "取消" });
      const original = pane.textContent;
      const space = () => pane.style.getPropertyValue("--byte-status-space");
      expect(marker).toHaveTextContent("5a");
      expect(status.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        sticky(),
      );
      cancel.focus({ preventScroll: true });
      expect(shift).not.toHaveBeenCalled();
      for (let retry = 0; retry < 2; retry++) {
        await act(async () => fireEvent.click(cancel));
        expect(screen.getByText(/取消失败，可重试/)).toBeVisible();
        expect(cancel).toHaveFocus();
        expect(status.getBoundingClientRect().top).toBeGreaterThanOrEqual(
          sticky(),
        );
        const box = pane.getBoundingClientRect();
        const byte = marker.getBoundingClientRect();
        expect(byte.top - 2).toBeGreaterThanOrEqual(box.top);
        expect(byte.bottom + 2).toBeLessThanOrEqual(
          Math.min(innerHeight, box.bottom),
        );
        expect(shift).toHaveBeenCalledOnce();
      }
      await act(async () => result.resolve(null));
      expect(pane.textContent).toBe(original);
      expect(pane.querySelector("[data-byte-target]")).toBe(marker);
      expect(space()).toBe(last ? "203px" : "170px");
      expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
        "begin_open",
        "open_log",
        "cancel_open",
        "cancel_open",
      ]);
    },
  );

  it.each([
    "hidden marker",
    "selection",
    "other origin",
    "later scroll",
    "later resize",
    "later focus",
  ])(
    "leaves a new byte alone on cancellation failure (%s)",
    async (scenario) => {
      const { pane, marker, shift, result } = await replacementByte(
        95,
        false,
        "new",
      );
      const cancel = screen.getByRole("button", { name: "取消" });
      const selection = window.getSelection()!;
      if (scenario === "hidden marker") pane.scrollTop += 60;
      if (scenario === "selection") selection.selectAllChildren(marker);
      if (scenario === "other origin") byteField().focus();
      cancel.focus({ preventScroll: true });
      await act(async () => {
        fireEvent.click(cancel);
        if (scenario === "later scroll") pane.scrollTop += 8;
        if (scenario === "later resize") vi.stubGlobal("innerHeight", 540);
        if (scenario === "later focus") byteField().focus();
      });
      expect(screen.getByText(/取消失败，可重试/)).toBeVisible();
      expect(scenario === "later focus" ? byteField() : cancel).toHaveFocus();
      expect(shift).not.toHaveBeenCalled();
      selection.removeAllRanges();
      await act(async () => result.resolve(null));
    },
  );

  it("protects the retained byte while inspecting a clipped pending name during cancellation", async () => {
    const { pane, open, invoke, result, status, sticky } =
      await replacementByte(95);
    const { fit } = observePendingName();
    const suffix = "a".repeat(160) + "-1.log";
    const name = "日志  " + suffix;
    await act(async () => open());
    invoke.mockResolvedValueOnce({ scanned: "1", total: "2", name });
    await act(() => vi.advanceTimersByTimeAsync(200));
    const label = screen.getByTitle("空白标记 日志〔空格×2〕" + suffix);
    fit(label, 120);
    const cancel = screen.getByRole("button", { name: "取消" });
    const tab = { key: "Tab" };
    const back = { ...tab, shiftKey: true };
    const inspect = vi.spyOn(label, "focus");
    expect(fireEvent.keyDown(cancel, tab)).toBe(true);
    expect(fireEvent.keyDown(cancel, { ...back, ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(cancel, back)).toBe(false);
    expect(inspect).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    inspect.mockRestore();
    expect(label).toHaveFocus();
    expect(fireEvent.keyDown(label, back)).toBe(true);
    expect(fireEvent.keyDown(label, tab)).toBe(false);
    expect(cancel).toHaveFocus();
    fireEvent.click(cancel);
    expect(cancel).toBeDisabled();
    label.focus();
    expect(fireEvent.keyDown(label, tab)).toBe(true);
    await act(async () => fireEvent.keyDown(label, { key: "End" }));
    expect(cancel).toBeEnabled();
    expect(label).toHaveFocus();
    expect(label.scrollLeft).toBeGreaterThan(0);
    expect(status.getBoundingClientRect().top).toBeGreaterThanOrEqual(sticky());
    expect(fireEvent.keyDown(label, tab)).toBe(false);
    expect(cancel).toHaveFocus();
    expect(label.scrollLeft).toBe(0);
    invoke.mockResolvedValueOnce(undefined);
    await act(async () => fireEvent.click(cancel));
    label.focus();
    const focus = vi.spyOn(pane, "focus");
    await act(async () => result.resolve(null));
    expect(pane).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
    expect(status.getBoundingClientRect().top).toBe(95);
  });

  it.each(["registration", "failure only", "last row"])(
    "keeps the byte readout clear of replacement feedback (%s)",
    async (scenario) => {
      const last = scenario === "last row";
      const y = last ? 0.25 : scenario === "failure only" ? 95 : 9.25;
      const reader = await replacementByte(y, last);
      const { pane, marker, shift, invoke } = reader;
      const original = pane.getBoundingClientRect();
      const expectPair = () => {
        expect(
          reader.status.getBoundingClientRect().top,
        ).toBeGreaterThanOrEqual(reader.sticky());
        const box = pane.getBoundingClientRect();
        const byte = marker.getBoundingClientRect();
        expect(byte.top - 2).toBeGreaterThanOrEqual(box.top);
        expect(byte.bottom + 2).toBeLessThanOrEqual(Math.min(520, box.bottom));
        if (last) expect(box.height).toBeLessThan(original.height);
        else {
          expect(box.height).toBe(original.height);
          expect(pane.scrollTop).toBe(140);
        }
      };
      await act(async () => reader.open());
      const cancel = screen.getByRole("button", { name: "取消" });
      expect(cancel).toHaveFocus();
      expectPair();
      const shifts = scenario === "failure only" ? 0 : 1;
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(shift).toHaveBeenCalledTimes(shifts);
      for (let retry = 0; retry < 2; retry++) {
        await act(async () => fireEvent.click(cancel));
        expect(screen.getByText(/取消失败，可重试/)).toBeVisible();
        expect(cancel).toHaveFocus();
        expectPair();
        expect(shift).toHaveBeenCalledTimes(shifts + 1);
      }
      invoke.mockResolvedValueOnce(undefined);
      await act(async () => fireEvent.click(cancel));
      expect(cancel).toBeDisabled();
      const focus = vi.spyOn(pane, "focus");
      await act(async () => reader.result.resolve(null));
      expect(pane).toHaveFocus();
      // Native focus would round a fractional pane bottom into another
      // window scroll and clip the readout on the next Ctrl+O.
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      focus.mockRestore();
      const restored = pane.getBoundingClientRect();
      expect(restored.top).toBe(original.top);
      expect(restored.height).toBe(original.height);
      expect(pane.scrollTop).toBe(140);
      expect(pane.querySelector("[data-byte-target]")).toBe(marker);
      expect(byteField()).toHaveValue("00");
      expect(byteField()).toHaveAttribute("aria-invalid", "true");
      expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
        "begin_open",
        "open_log",
        "open_progress",
        "cancel_open",
        "cancel_open",
        "cancel_open",
      ]);
    },
  );

  it.each([
    "other origin",
    "selection",
    "no room",
    "scrolled status",
    "scrolled marker",
    "later focus",
    "later scroll",
    "scrolled up",
  ])("leaves the reader alone during replacement (%s)", async (scenario) => {
    const { pane, marker, shift, result, open, invoke } = await replacementByte(
      scenario.startsWith("later") ? 95 : 10,
    );
    const selection = window.getSelection()!;
    if (scenario === "selection") selection.selectAllChildren(marker);
    if (scenario === "no room") vi.stubGlobal("innerHeight", 237);
    if (scenario === "other origin") byteField().focus();
    const registration = deferred<void>();
    invoke.mockImplementationOnce(() => registration.promise);
    open();
    if (scenario === "scrolled status") {
      shift(0, 15);
      shift.mockClear();
    }
    if (scenario === "scrolled marker") pane.scrollTop = 210;
    await act(async () => registration.resolve());
    const cancel = screen.getByRole("button", { name: "取消" });
    if (scenario === "scrolled up") {
      shift(0, -400);
      shift.mockClear();
    }
    if (scenario === "later scroll") pane.scrollTop += 10;
    const scroll = pane.scrollTop;
    await act(async () => {
      fireEvent.click(cancel);
      if (scenario === "later focus") byteField().focus();
    });
    expect(screen.getByText(/取消失败，可重试/)).toBeVisible();
    expect(scenario === "later focus" ? byteField() : cancel).toHaveFocus();
    if (scenario === "no room") {
      expect(marker.getBoundingClientRect().top - 2).toBeGreaterThanOrEqual(
        pane.getBoundingClientRect().top,
      );
      expect(marker.getBoundingClientRect().bottom + 2).toBeLessThanOrEqual(
        innerHeight,
      );
    }
    const focus = vi.spyOn(pane, "focus");
    await act(async () => result.resolve(null));
    if (scenario === "scrolled up") {
      expect(pane).toHaveFocus();
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    }
    focus.mockRestore();
    expect(shift).not.toHaveBeenCalled();
    expect(pane.scrollTop).toBe(scroll);
    selection.removeAllRanges();
  });

  it.each(["cancel", "retry", "open failure", "cleared"])(
    "releases replacement space after a new byte jump (%s)",
    async (scenario) => {
      const invoke = await openScopedSample(() => ({
        ...evidence,
        bytes: [65, 90],
        sampleEnd: "2",
        selectedEnd: 2,
      }));
      locateByte("0");
      const pane = screen.getByLabelText("日志原文");
      const space = () => pane.style.getPropertyValue("--byte-status-space");
      pane.getBoundingClientRect = () => new DOMRect(0, 162.25, 460, 330);
      const reveal = vi.fn();
      vi.stubGlobal("scrollBy", reveal);
      const result = deferred<void>();
      invoke.mockClear().mockImplementation(async (cmd) => {
        if (cmd === "cancel_open") throw temporary;
        if (cmd !== "open_log") return;
        await result.promise;
        if (scenario === "open failure") throw temporary;
        return null;
      });
      vi.useFakeTimers();
      const root = document.documentElement;
      const padding = root.style.scrollPaddingTop;
      try {
        await act(async () =>
          fireEvent.keyDown(pane, { ctrlKey: true, key: "o" }),
        );
        const cancel = screen.getByRole("button", { name: "取消" });
        root.style.scrollPaddingTop = "83px";
        locateByte("1");
        expect(space()).toBe("246px");
        const marker = pane.querySelector("[data-byte-target]");
        expect(marker).toHaveTextContent("5a");
        if (scenario === "retry") {
          await act(async () => fireEvent.click(cancel));
          expect(screen.getByText(/取消失败，可重试/)).toBeVisible();
          root.style.scrollPaddingTop = "139px";
          locateByte("00");
          fireEvent.click(screen.getByRole("button", { name: "跳到标记" }));
          expect(space()).toBe("302px");
        }
        if (scenario === "cleared")
          fireEvent.click(screen.getByRole("button", { name: "十六进制" }));
        if (scenario !== "open failure") {
          invoke.mockResolvedValueOnce(undefined);
          await act(async () => fireEvent.click(cancel));
        }
        reveal.mockClear();
        pane.scrollIntoView = reveal;
        pane.scrollTop = 117;
        if (scenario === "retry") byteField().focus();
        const owner = document.activeElement;
        // Reflow the readout at the same time the sticky banner leaves.
        if (scenario !== "cleared") {
          const status = within(byteField().closest("form")!).getByRole(
            "status",
          );
          status.getBoundingClientRect = () => new DOMRect(0, -22, 460, 35);
        }
        root.style.scrollPaddingTop = "0px";
        await act(async () => result.resolve());
        if (scenario === "open failure")
          expect(
            screen.getByRole("button", { name: "关闭提示" }),
          ).toHaveFocus();
        else expect(document.activeElement).toBe(owner);
        expect(reveal).not.toHaveBeenCalled();
        expect(pane.scrollTop).toBe(117);
        expect(pane.querySelector("[data-byte-target]")).toBe(
          scenario === "cleared" ? null : marker,
        );
        if (scenario === "retry") expect(byteField()).toHaveValue("00");
        expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
          "begin_open",
          "open_log",
          ...(scenario === "retry" ? ["cancel_open"] : []),
          ...(scenario === "open failure" ? [] : ["cancel_open"]),
        ]);
        expect(space()).toBe(scenario === "cleared" ? "" : "185px");
      } finally {
        root.style.scrollPaddingTop = padding;
      }
    },
  );

  it("keeps one replacement banner and its cancellation error with the retained reader", async () => {
    const invoke = await openScopedSample(() => evidence);
    const source = screen.getByLabelText("日志原文");
    source.scrollTop = 123;
    const result = deferred<null>();
    const total = "18446744073709551615";
    let polls = 0,
      cancels = 0;
    invoke.mockImplementation(async (cmd) => {
      if (cmd === "open_log") return result.promise;
      if (cmd === "open_progress")
        return {
          scanned: ++polls === 1 ? "18446744073709551614" : total,
          total,
          name: polls === 1 ? "pending  2.log" : undefined,
        };
      if (cmd === "cancel_open") {
        if (++cancels <= 2) throw temporary;
        if (cancels === 3) return temporary;
      }
    });
    vi.useFakeTimers();
    await act(async () => openFile());
    const phase = screen.getByText("新文件 · 正在准备打开日志…");
    const bar = phase.closest<HTMLElement>(".replacement-progress")!;
    const cancel = within(bar).getByRole("button", { name: "取消" });
    source.focus();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
    expect(within(bar).getByRole("status")).toHaveTextContent(
      "已扫描 18,446,744,073,709,551,614 / 18,446,744,073,709,551,615 字节99.9%",
    );
    expect(phase).toHaveTextContent("新文件 · 正在扫描日志");
    expect(source).toHaveFocus();
    await act(async () => fireEvent.click(cancel));
    expect(within(bar).getByRole("alert")).toHaveTextContent(
      "取消失败，可重试",
    );
    expect(cancel).toBeEnabled();
    expect(source).toHaveFocus();
    // Model the browser dropping focus when it disables Cancel.
    source.blur();
    const focus = vi.spyOn(cancel, "focus");
    await act(async () => fireEvent.click(cancel));
    expect(cancel).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
    source.focus();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(phase).toHaveTextContent("新文件 · 正在整理分析结果");
    await act(async () => fireEvent.click(cancel));
    expect(within(bar).getByRole("alert").textContent).toBe(
      "未能确认取消请求，可重试。",
    );
    expect(source).toHaveFocus();
    expect(cancel).toBeEnabled();
    expectFreshEnter(cancel);
    await act(async () => fireEvent.click(cancel));
    expect(within(bar).queryByRole("alert")).toBeNull();
    expect(cancel).toBeDisabled();
    expect(phase).toHaveTextContent("新文件 · 正在取消");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(
      within(bar).getByTitle("空白标记 pending〔空格×2〕2.log"),
    ).toBeVisible();
    expect(polls).toBe(2);
    await act(async () => result.resolve(null));
    expect(bar).not.toBeInTheDocument();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expect(source).toHaveFocus();
    expect(source.scrollTop).toBe(123);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(1);
  });

  it.each(["rejection", "non-unit reply"])(
    "honors a winning publication and isolates late progress and cancellation %s from the next open",
    async (outcome) => {
      vi.useFakeTimers();
      const first = deferred<Summary>(),
        second = deferred<null>();
      const progress = deferred<Progress>(),
        cancel = deferred<void>();
      let opens = 0;
      bridge((cmd) => {
        if (cmd === "open_log")
          return ++opens === 1 ? first.promise : second.promise;
        if (cmd === "open_progress")
          return opens === 1
            ? progress.promise
            : { scanned: "7", total: "7", name: "second.log" };
        if (cmd === "cancel_open")
          return cancel.promise.then(() => {
            if (outcome === "non-unit reply") return expired;
            throw Error("obsolete");
          });
        if (cmd === "pattern_page" || cmd === "timeline_page")
          return { total: 0, rows: [] };
      });
      render(<App />);
      const open = () =>
        fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
      await act(async () => open());
      await act(() => vi.advanceTimersByTimeAsync(200));
      fireEvent.click(screen.getByRole("button", { name: "取消" }));
      await act(async () => first.resolve(doc));
      expect(screen.getByText("service.log")).toBeVisible();
      expect(screen.getByText("service.log")).toHaveFocus();
      await act(async () => open());
      const disclosure = screen.getByText(untimedLabel);
      disclosure.focus();
      await act(() => vi.advanceTimersByTimeAsync(200));
      await act(async () => {
        progress.resolve({ scanned: "2", total: "10", name: "late.log" });
        cancel.resolve();
      });
      expect(screen.getByTitle("second.log")).toBeVisible();
      expect(screen.queryByText("late.log")).toBeNull();
      expect(screen.getByRole("progressbar")).toHaveAttribute("value", "100");
      expect(screen.getByText(/正在整理/)).toBeVisible();
      expect(screen.getByRole("button", { name: "关闭文件" })).toBeDisabled();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(disclosure).toHaveFocus();
      await act(async () => second.resolve(null));
      expect(screen.getByRole("button", { name: "关闭文件" })).toBeEnabled();
      expect(disclosure).toHaveFocus();
    },
  );
  function checkFormatExamples(
    selector: HTMLElement,
    summary: HTMLElement,
    prefix = "",
  ) {
    const details = summary.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    fireEvent.click(summary);
    // The desktop Rust test opens these same rows. Preserve level padding.
    const lines = profileLines.replace(/\r?\n$/, "").split(/\r?\n/);
    const profiles = [
      ["springModern", "Spring Boot Modern"],
      ["springClassic", "Spring Boot Classic"],
      ["logback", "Logback"],
      ["log4j2", "Log4j2"],
    ] as const;
    expect(lines).toHaveLength(profiles.length);
    for (const [index, [value, label]] of profiles.entries()) {
      if (index > 0) fireEvent.change(selector, { target: { value } });
      expect(selector).toHaveValue(value);
      expect(details).toHaveAttribute("open");
      expect(summary.textContent).toBe(`${prefix}${label} 格式示例`);
      expect(details.querySelector("code")?.textContent).toBe(lines[index]);
    }
    fireEvent.click(summary);
    expect(details).not.toHaveAttribute("open");
  }
  it("shows the exact selected format example without opening a file", () => {
    const invoke = bridge(() => {});
    render(<App />);
    checkFormatExamples(
      screen.getByLabelText("日志格式"),
      screen.getByText("Spring Boot Modern 格式示例", { selector: "summary" }),
    );
    expect(invoke).not.toHaveBeenCalled();
  });

  it("restores the format example on picker cancellation and supports failed open recovery", async () => {
    const picker = deferred<null>();
    let attempts = 0;
    const invoke = bridge((cmd) => {
      if (cmd !== "open_log") return;
      if (++attempts === 1) return picker.promise;
      throw temporary;
    });
    render(<App />);
    const selector = screen.getByLabelText("日志格式");
    fireEvent.change(selector, { target: { value: "logback" } });
    const summary = screen.getByText("Logback 格式示例");
    fireEvent.click(summary);
    summary.focus();
    const shortcut = { key: "o", ctrlKey: true };
    expect(fireEvent.keyDown(summary, shortcut)).toBe(false);
    expect(await screen.findByRole("button", { name: "取消" })).toHaveFocus();
    expect(invoke).toHaveBeenCalledWith(
      "open_log",
      expect.objectContaining({ profile: "logback" }),
    );
    await act(async () => picker.resolve(null));
    expect(summary).toHaveFocus();
    expect(summary.closest("details")).toHaveAttribute("open");
    expectFreshEnter(summary);
    expect(selector).toBeEnabled();
    fireEvent.keyDown(summary, shortcut);
    const dismiss = await screen.findByRole("button", { name: "关闭提示" });
    expect(dismiss).toHaveFocus();
    fireEvent.click(dismiss);
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
    expect(selector).toBeEnabled();
    expect(selector).toHaveValue("logback");
    expect(summary.closest("details")).toHaveAttribute("open");
  });

  it("opens a profile, selects a bucket and reads the global last sample in bounded pages", async () => {
    const invoke = bridge((cmd, args) => {
      switch (cmd) {
        case "begin_open":
          return;
        case "open_log":
          return {
            ...doc,
            profile: "springClassic",
            bytes: "9007199254740996",
          };
        case "timeline_page":
          return {
            total: 1,
            rows: [
              { start: 60, warn: "1", error: "0", patterns: "1", groups: 1 },
            ],
          };
        case "pattern_page":
          return {
            total: 1,
            rows: [{ ...group, count: args.bucket === null ? "3" : "1" }],
          };
        case "pattern_neighbors":
          return neighbors;
        case "pattern_activity":
          return activity;
        case "source_page":
          return {
            start: "9007199254740993",
            sampleStart: "9007199254740993",
            sampleEnd: "9007199254740994",
            bytes: [65, 0, 255],
            invalidUtf8: 2,
            directionControl: null,
            selectedStart: 0,
            selectedEnd: 1,
            sampleEndPage: 0,
            sampleMinute: minute(-60),
            sampleMinuteCount: "1",
            sampleTime: "1969-12-31 23:59:59.450",
            loggerSpan: null,
            messageSpan: null,
            classSpans: [],
            firstLine: "21",
            lastLine: "21",
            previous: true,
            next: false,
            continuesPreviousLine: false,
            continuesNextLine: false,
            startsWithSplitCrlf: false,
            endsWithSplitCrlf: false,
          };
        case "close_log":
          return;
        default:
          throw new Error(cmd);
      }
    });
    render(<App />);
    fireEvent.change(screen.getByLabelText("日志格式"), {
      target: { value: "springClassic" },
    });
    const example = "Spring Boot Classic 格式示例";
    fireEvent.click(screen.getByText(example));
    fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
    const title = await screen.findByRole("heading", {
      name: "service.log",
      level: 1,
    });
    expect(title).toBeVisible();
    expect(title).toHaveFocus();
    expect(title.tabIndex).toBe(-1);
    expect(invoke).toHaveBeenCalledWith(
      "open_log",
      expect.objectContaining({ profile: "springClassic" }),
    );
    expect(screen.getByText("当前格式 Spring Boot Classic")).toBeVisible();
    expect(screen.queryByText(/格式示例/)).toBeNull();
    expect(screen.queryByText(/^下次打开 /)).toBeNull();
    fireEvent.click(
      await screen.findByRole("button", { name: /1970-01-01 00:01/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    expect(await screen.findByText(/9007199254740996/)).toBeVisible();
    expect(
      screen.getByText(
        "样本行 21–21 · 字节 [9007199254740993, 9007199254740994)",
      ),
    ).toBeVisible();
    expect(
      screen.getByText("本段字节 [9007199254740993, 9007199254740996)"),
    ).toBeVisible();
    expect(screen.getByLabelText("原文编码提示")).toHaveTextContent(
      "字节 9007199254740995 · 样本外",
    );
    const summary = await screen.findByLabelText("模式活动");
    expect(summary).toHaveTextContent("此模式 · 全文件 · 日志本地时间");
    expect(summary).toHaveTextContent("活跃 2 分钟");
    expect(summary).toHaveTextContent("最早 · 峰值 1969-12-31 23:59");
    expect(within(summary).getAllByRole("button")).toHaveLength(2);
    expect(summary).toHaveTextContent("最晚 1970-01-01 00:01 · 1 次");
    expect(
      within(summary).getByRole("button", {
        name: "定位此模式最晚，1970-01-01 00:01 日志本地时间，1 次",
      }),
    ).toBeVisible();
    expect(summary).toHaveTextContent("峰值 1969-12-31 23:59 · 1 次");
    expect(summary).toHaveTextContent("无有效时间 1 次");
    fireEvent.click(screen.getByRole("button", { name: "末个样本" }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("source_page", {
        id: "12",
        index: 0,
        sample: "last",
        page: 0,
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    expect(screen.getByLabelText("日志原文")).toHaveTextContent("41 00 ff");
    fireEvent.click(screen.getByRole("button", { name: /上一段/ }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("source_page", {
        id: "12",
        index: 0,
        sample: "last",
        page: -1,
      }),
    );
    expect(invoke).toHaveBeenCalledWith("pattern_page", {
      id: "12",
      bucket: 60,
      page: 0,
    });
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_activity"),
    ).toEqual([["pattern_activity", { id: "12", index: 0 }]]);
    fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
    expect(
      await screen.findByRole("heading", { name: "打开日志" }),
    ).toBeVisible();
    expect(screen.getByLabelText("日志格式")).toHaveValue("springClassic");
    expect(screen.getByText(example).closest("details")).not.toHaveAttribute(
      "open",
    );
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
  });
  it("discards an old filter response and preserves the ready file after cancelling replacement", async () => {
    const old = deferred<unknown>(),
      replacement = deferred<Summary | null>();
    let opens = 0;
    const invoke = bridge((cmd, args) => {
      switch (cmd) {
        case "begin_open":
          return;
        case "open_log":
          return ++opens === 1 ? doc : replacement.promise;
        case "timeline_page":
          return {
            total: 1,
            rows: [
              { start: 0, warn: "1", error: "0", patterns: "1", groups: 1 },
            ],
          };
        case "pattern_page":
          return args.bucket === null
            ? old.promise
            : { total: 1, rows: [group] };
        case "cancel_open":
          replacement.resolve(null);
          return;
        default:
          throw new Error(cmd);
      }
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
    fireEvent.click(await screen.findByRole("button", { name: /1970-01-01/ }));
    expect(await screen.findByText("orders.Service")).toBeVisible();
    old.resolve({ total: 1, rows: [{ ...group, logger: "obsolete" }] });
    const selector = screen.getByLabelText("下次打开的日志格式");
    fireEvent.change(selector, { target: { value: "log4j2" } });
    fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
    const cancel = await screen.findByRole("button", { name: "取消" });
    expect(selector).toBeDisabled();
    expect(screen.getByText("当前格式 Spring Boot Modern")).toBeVisible();
    fireEvent.click(cancel);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "取消" })).toBeNull(),
    );
    expect(invoke).toHaveBeenCalledWith(
      "cancel_open",
      expect.objectContaining({ request: expect.any(String) }),
    );
    expect(screen.getByText("service.log")).toBeVisible();
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
    expect(selector).toHaveValue("log4j2");
    expect(screen.getByText("当前格式 Spring Boot Modern")).toBeVisible();
    expect(screen.getByText("下次打开 Log4j2")).toBeVisible();
    expect(screen.queryByText("obsolete")).toBeNull();
  });
  it("reports an open error and allows retry", async () => {
    bridge(() => {
      throw { kind: "fileChanged", message: "日志已变化" };
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("日志已变化");
    expect(screen.getByRole("alert")).not.toHaveTextContent("未切换文件");
    expect(screen.queryByRole("button", { name: "返回原文" })).toBeNull();
    expect(screen.getByRole("button", { name: /打开日志/ })).toBeEnabled();
  });
  it.each(["empty", "expired", "changed"])(
    "identifies a file with direction marks on the %s recovery screen",
    async (state) => {
      const name = "日志  \u3000\u2060\u200e\u2066Arabic\u2069-U+202E.log";
      const invoke = bridge((cmd) => {
        if (cmd === "open_log")
          return { ...doc, name, bytes: state === "empty" ? "0" : doc.bytes };
        if (cmd === "timeline_page")
          throw state === "expired" ? expired : changed;
        if (cmd === "pattern_page") return patterns;
      });
      render(<App />);
      openFile();
      const heading = await screen.findByRole("heading", {
        name: {
          empty: "日志文件为空",
          expired: "文件会话已失效",
          changed: "无法继续使用当前日志",
        }[state],
      });
      const card = screen.getByRole(state === "empty" ? "status" : "alert");
      expect(card).toContainElement(heading);
      // Recovery hands off focus after the file action's layout effect.
      await waitFor(() => expect(heading).toHaveFocus());
      expect(heading.tabIndex).toBe(-1);
      expect(within(card).getByText("文件名含方向控制符")).toBeVisible();
      const file = card.querySelector(".file-kicker")!;
      expect(file.textContent).not.toMatch(/\p{Bidi_Control}/u);
      expect(file.textContent).toBe(
        "文件名含方向控制符 特殊字符 日志〔空格×2〕〔U+3000〕〔U+2060〕[U+200E][U+2066]Arabic[U+2069]-U+202E.log",
      );
      expect(
        file.querySelectorAll('bdi.direction-code[dir="ltr"]'),
      ).toHaveLength(3);
      expect(
        screen.getByRole("button", { name: "重新选择文件" }),
      ).toBeEnabled();
      const workbench = screen.getByRole("main");
      fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
      expectPaused(workbench, "正在关闭文件…");
      expect(
        await screen.findByRole("heading", { name: "打开日志" }),
      ).toBeVisible();
      expect(file).not.toBeInTheDocument();
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "open_log"),
      ).toHaveLength(1);
    },
  );

  it("keeps the active format and selected evidence until a replacement succeeds", async () => {
    let opens = 0;
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") {
        if (++opens === 1) return { ...doc, name: "日志\u200b\u200f-01.log" };
        if (opens === 2) throw changed;
        if (opens === 3) return null;
        return {
          ...doc,
          id: "13",
          name: "next-שלום-U+200F.log",
          profile: "logback",
          events: "3",
          grouping: { ...zeroGrouping, eligible: "3" },
        };
      }
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") return evidence;
    });
    render(<App />);
    openFile();
    const title = await screen.findByRole("heading", {
      name: /文件名含方向控制符 特殊字符 日志〔U\+200B〕.*U\+200F.*-01\.log/,
    });
    expect(title).toHaveFocus();
    expect(title).not.toHaveAccessibleName(/\p{Bidi_Control}/u);
    fireEvent.click(await screen.findByRole("button", { name: /1970-01-01/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    const source = screen.getByLabelText("日志原文");
    const selector = screen.getByLabelText("下次打开的日志格式");
    function expectOriginal() {
      expect(title).toBeVisible();
      expect(title.querySelector(".direction-code")).toHaveTextContent(
        "U+200F",
      );
      expect(screen.getByText("当前格式 Spring Boot Modern")).toBeVisible();
      expect(screen.getByText("下次打开 Logback")).toBeVisible();
      expect(screen.getByLabelText("日志原文")).toBe(source);
      expect(source).toHaveTextContent("41");
      expectUntimedRows(["无效时间", "0", "0", "0"]);
      expect(
        screen.getByText(/^全文件分组明细/).closest("details"),
      ).toHaveAttribute("open");
    }
    const before = invoke.mock.calls.length;
    expect(
      screen.getByText(untimedLabel).closest("details"),
    ).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText(untimedLabel));
    fireEvent.click(screen.getByText(/^全文件分组明细/));
    fireEvent.change(selector, { target: { value: "logback" } });
    expect(invoke).toHaveBeenCalledTimes(before);
    expectOriginal();
    openFile();
    expect(await screen.findByRole("alert")).toHaveTextContent("打开日志失败");
    expectFreshEnter(screen.getByRole("button", { name: "关闭提示" }));
    expectOriginal();
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "关闭提示" }));
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
    expect(screen.queryByRole("alert")).toBeNull();
    openFile();
    await waitFor(() => expect(selector).toBeEnabled());
    expectOriginal();
    expect(
      screen.getByRole("button", { name: /^1970-01-01 00:01/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
    ).toHaveLength(1);
    openFile();
    const next = await screen.findByText("next-שלום-U+200F.log");
    expect(next).toHaveFocus();
    expect(next.querySelector(".direction-code")).toBeNull();
    expect(title).not.toBeInTheDocument();
    expect(
      screen.getByText(untimedLabel).closest("details"),
    ).not.toHaveAttribute("open");
    const summary = screen.getByText(/^全文件分组明细/);
    expect(summary.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(summary);
    expect(summary.closest("details")).toHaveTextContent("已归组 3 / 3 个事件");
    expect(summary.closest("details")?.querySelector("dl")).toBeNull();
    expect(screen.getByText("当前格式 Logback")).toBeVisible();
    expect(screen.queryByText(/^下次打开 /)).toBeNull();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(
      invoke.mock.calls
        .filter(([cmd]) => cmd === "open_log")
        .map(([, a]) => a.profile),
    ).toEqual(["springModern", "logback", "logback", "logback"]);
  });
  it.each([
    ["fallback only", "1", "1", "0", true],
    ["malformed header", "1", "0", "1", false],
    ["INFO only", "1", "0", "0", false],
    ["mixed", "2", "1", "0", false],
  ] as const)(
    "uses header recognition for the format hint on %s logs",
    async (_, events, missing, invalid, noHeaders) => {
      const invoke = bridge((cmd) => {
        if (cmd === "open_log")
          return {
            ...doc,
            profile: "log4j2",
            groups: 0,
            events,
            missing,
            invalid,
            noHeaders,
            grouping: {
              ...zeroGrouping,
              fallback: missing,
              noFailureEvidence: noHeaders ? "0" : "1",
            },
          };
        if (cmd === "pattern_page" || cmd === "timeline_page")
          return { total: 0, rows: [] };
      });
      render(<App />);
      fireEvent.change(screen.getByLabelText("日志格式"), {
        target: { value: "log4j2" },
      });
      openFile();
      await screen.findByText("当前格式 Log4j2");
      await screen.findByText("此范围没有符合条件的模式。");
      expect(screen.queryByRole("alert")).toBeNull();
      if (noHeaders) {
        const hint = screen.getByRole("note");
        expect(hint).toHaveTextContent("未识别到日志头");
        expect(hint).toHaveTextContent(/格式.*重新/);
        const summary = screen.getByText(untimedLabel);
        expect(summary.closest("details")).not.toHaveAttribute("open");
        fireEvent.click(summary);
        expectUntimedRows(["缺失时间", "0", "0", "0"]);
        const before = invoke.mock.calls.length;
        const selector = screen.getByLabelText("下次打开的日志格式");
        const example = screen.getByText("下次打开 · Log4j2 格式示例", {
          selector: "summary",
        });
        expect(example.closest("[aria-live]")).toBeNull();
        fireEvent.change(selector, { target: { value: "springModern" } });
        checkFormatExamples(selector, example, "下次打开 · ");
        expect(invoke).toHaveBeenCalledTimes(before);
        expect(screen.getByText("当前格式 Log4j2")).toBeVisible();
        expect(summary.closest("details")).toHaveAttribute("open");
      } else {
        expect(screen.queryByText(/未识别到日志头/)).toBeNull();
        expect(screen.queryByText(/格式示例/)).toBeNull();
      }
    },
  );
  const unrecognized = {
    ...doc,
    events: "1",
    missing: "1",
    invalid: "0",
    groups: 0,
    noHeaders: true,
    grouping: { ...zeroGrouping, fallback: "1" },
  };
  it("keeps the next format example until the unrecognized session is replaced", async () => {
    const picker = deferred<null>();
    let opens = 0;
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") {
        if (++opens === 1) return unrecognized;
        if (opens === 2) return picker.promise;
        if (opens === 3) throw temporary;
        if (opens === 4)
          return { ...unrecognized, id: "13", profile: "logback" };
        return { ...doc, id: "14", profile: "logback" };
      }
      if (cmd === "pattern_page")
        return opens === 5 ? patterns : { total: 0, rows: [] };
      if (cmd === "timeline_page")
        return opens === 5 ? timeline : { total: 0, rows: [] };
    });
    render(<App />);
    openFile();
    await screen.findByText("此范围没有符合条件的模式。");
    const selector = screen.getByLabelText("下次打开的日志格式");
    const summary = screen.getByText("下次打开 · Spring Boot Modern 格式示例");
    fireEvent.click(summary);
    fireEvent.change(selector, { target: { value: "logback" } });
    const label = "下次打开 · Logback 格式示例";
    expect(screen.getByText(label)).toBe(summary);
    expect(screen.getByText("当前格式 Spring Boot Modern")).toBeVisible();
    summary.focus();
    expect(fireEvent.keyDown(summary, { ctrlKey: true, key: "o" })).toBe(false);
    expect(await screen.findByRole("button", { name: "取消" })).toHaveFocus();
    expect(invoke).toHaveBeenCalledWith(
      "open_log",
      expect.objectContaining({ profile: "logback" }),
    );
    await act(async () => picker.resolve(null));
    expect(summary).toHaveFocus();
    expectFreshEnter(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
    openFile();
    expect(await screen.findByRole("alert")).toHaveTextContent("未切换文件");
    expect(selector).toBeEnabled();
    expect(selector).toHaveValue("logback");
    expect(summary.closest("details")).toHaveAttribute("open");
    expect(screen.getByText("当前格式 Spring Boot Modern")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "关闭提示" }));
    openFile();
    await screen.findByText("当前格式 Logback");
    const next = screen.getByText(label);
    expect(next.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(next);
    openFile();
    await screen.findByRole("button", { name: /orders.Service/ });
    expect(screen.queryByText(/格式示例/)).toBeNull();
    expect(screen.queryByText(/未识别到日志头/)).toBeNull();
  });
  it.each([
    ["timeline_page", "时间线", "事件时间线", "时间线分钟"],
    ["pattern_page", "故障模式", "故障模式", "故障模式列表"],
  ])(
    "reveals only keyboard retries of %s and restores the entry without selecting it",
    async (command, label, heading, toolbar) => {
      let attempts = 0;
      const invoke = bridge((cmd) => {
        if (cmd === "open_log") return doc;
        if (cmd === command && ++attempts < 3) throw temporary;
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
      });
      render(<App />);
      openFile();
      const retry = () =>
        screen.findByRole("button", { name: "重试读取" + label });
      const first = await retry();
      expect(screen.getByRole("heading", { name: doc.name })).toHaveFocus();
      const title = screen.getByRole("heading", { name: heading });
      const focus = vi.spyOn(title, "focus");
      const reveal = vi.fn();
      title.scrollIntoView = reveal;
      const panel = title.closest("section")!;
      vi.spyOn(
        within(panel).getByRole("alert"),
        "getBoundingClientRect",
      ).mockReturnValue(new DOMRect(0, 0, 360, 126));
      first.focus();
      fireEvent.click(first, { detail: 1 });
      expect(title).toHaveFocus();
      expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
      expect(reveal).not.toHaveBeenCalled();
      const status = within(panel).getByRole("status");
      expect(status).toHaveTextContent(`正在读取${label}…`);
      expect(status.closest(".page-wait")).toHaveStyle({ minHeight: "126px" });
      const next = await retry();
      expect(panel.querySelector(".page-wait")).toBeNull();
      expect(status).not.toBeInTheDocument();
      expect(next).toHaveFocus();
      expectFreshEnter(next);
      fireEvent.click(next, { detail: 0 });
      expect(title).toHaveFocus();
      expect(screen.getByText(`正在读取${label}…`)).toBeVisible();
      expect(panel.querySelector(".page-wait")).toBeNull();
      expect(reveal).toHaveBeenCalledExactlyOnceWith({
        block: "nearest",
        inline: "nearest",
      });
      await screen.findByRole("toolbar", { name: toolbar });
      const [entry] = resultRows(toolbar);
      expect(entry).toHaveFocus();
      expectFreshEnter(entry);
      expect(entry).toHaveAttribute("aria-pressed", "false");
      expect(attempts).toBe(3);
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "source_page"),
      ).toHaveLength(0);
    },
  );

  it("stops at the range on recovery of an empty scoped pattern page", async () => {
    let attempts = 0;
    bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") {
        if (args.bucket === null) return patterns;
        if (++attempts === 1) throw temporary;
        return { total: 0, rows: [] };
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByRole("button", { name: /00:01，WARN/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "重试读取故障模式" }),
    );
    const range = await screen.findByText("0 / 0");
    expect(range).toHaveFocus();
    expect(range.tabIndex).toBe(-1);
    expect(attempts).toBe(2);
  });

  it.each([
    ["success", "keyboard"],
    ["error", "keyboard"],
    ["scope", "keyboard"],
    ["replacement", "keyboard"],
    ["success", "pointer"],
    ["error", "pointer"],
    ["scope", "pointer"],
    ["replacement", "pointer"],
  ])(
    "retires list retry focus when the user moves on (%s, %s)",
    async (outcome, input) => {
      const late = deferred<void>();
      let reads = 0,
        opens = 0;
      bridge((cmd, args) => {
        if (cmd === "open_log")
          return ++opens === 1 ? doc : { ...doc, id: "13", name: "other.log" };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") {
          if (args.id === "13" || args.bucket !== null)
            return {
              total: 1,
              rows: [{ ...group, logger: "current.Service" }],
            };
          if (++reads === 1) throw temporary;
          return late.promise.then(() => {
            if (outcome === "error") throw temporary;
            return patterns;
          });
        }
      });
      render(<App />);
      openFile();
      const retry = await screen.findByRole("button", {
        name: "重试读取故障模式",
      });
      const title = screen.getByRole("heading", { name: "故障模式" });
      const reveal = vi.fn();
      title.scrollIntoView = reveal;
      const panel = title.closest("section")!;
      const keyboard = input === "keyboard";
      vi.spyOn(
        within(panel).getByRole("alert"),
        "getBoundingClientRect",
      ).mockReturnValue(new DOMRect(0, 0, 300, 103));
      retry.focus();
      fireEvent.click(retry, { detail: keyboard ? 0 : 1 });
      expect(title).toHaveFocus();
      expect(reveal).toHaveBeenCalledTimes(keyboard ? 1 : 0);
      const minute = screen.getByRole("button", { name: /00:01，WARN/ });
      minute.focus();
      const status = within(panel).getByRole("status");
      if (!keyboard)
        expect(status.closest(".page-wait")).toHaveStyle({
          minHeight: "103px",
        });
      if (outcome === "scope") fireEvent.click(minute);
      if (outcome === "replacement") openFile();
      const changed = outcome === "scope" || outcome === "replacement";
      if (changed) await screen.findByText("current.Service");
      if (changed) expect(document.querySelector(".page-wait")).toBeNull();
      const scroll = trackScroll();
      await act(async () => late.resolve());
      expect(scroll).not.toHaveBeenCalled();
      expect(status).not.toBeInTheDocument();
      expect(document.querySelector(".page-wait")).toBeNull();
      expect(panel.style.minHeight).toBe("");
      expect(reveal).toHaveBeenCalledTimes(keyboard ? 1 : 0);
      expect(
        outcome === "replacement"
          ? screen.getByRole("heading", { name: "other.log" })
          : minute,
      ).toHaveFocus();
      expect(Boolean(screen.queryByText("orders.Service"))).toBe(
        outcome === "success",
      );
      expect(Boolean(screen.queryByRole("alert"))).toBe(outcome === "error");
      expect(reads).toBe(2);
    },
  );

  it("only retries the failed timeline page on request and hides transport diagnostics", async () => {
    let reads = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") {
        if (args.page === 0) return { ...timeline, total: 17 };
        if (++reads === 1) throw Error("private/path.log");
        if (reads === 2) throw temporary;
        return { ...timeline, total: 17 };
      }
      if (cmd === "pattern_page") return patterns;
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByLabelText("按本页缩放"));
    fireEvent.click(
      await screen.findByRole("button", { name: "时间线下一页" }),
    );
    const reveal = trackScroll();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "未能与桌面应用通信",
    );
    expect(screen.queryByText(/private/)).toBeNull();
    expect(screen.queryByLabelText("按本页缩放")).toBeNull();
    const retry = () => screen.getByRole("button", { name: "重试读取时间线" });
    expectRetryReveal(reveal, retry());
    expectFreshEnter(retry());
    expect(reads).toBe(1);
    fireEvent.click(retry());
    expect(screen.getByRole("heading", { name: "事件时间线" })).toHaveFocus();
    reveal.mockClear();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      temporary.message,
    );
    expectRetryReveal(reveal, retry());
    expectFreshEnter(retry());
    expect(reads).toBe(2);
    fireEvent.click(retry());
    expect(await screen.findByText("17–17 / 17")).toBeVisible();
    expect(screen.getByText("17–17 / 17")).toHaveFocus();
    expect(screen.getByLabelText("按本页缩放")).toBeChecked();
    expect(reads).toBe(3);
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
    ).toHaveLength(1);
  });
  it("keeps the bucket and page on retry and ignores a late failure after changing filters", async () => {
    const late = deferred<void>();
    let reads = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log") return doc;
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") {
        if (args.bucket === null) return patterns;
        if (args.page === 0) return { ...patterns, total: 21 };
        if (++reads === 1) throw temporary;
        return late.promise.then(() => {
          throw changed;
        });
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(await screen.findByRole("button", { name: /1970-01-01/ }));
    fireEvent.click(await screen.findByRole("button", { name: "模式下一页" }));
    const reveal = trackScroll();
    const retry = await screen.findByRole("button", {
      name: "重试读取故障模式",
    });
    expectRetryReveal(reveal, retry);
    expectFreshEnter(retry);
    expect(reads).toBe(1);
    fireEvent.click(retry);
    expect(invoke).toHaveBeenLastCalledWith("pattern_page", {
      id: doc.id,
      bucket: 60,
      page: 1,
    });
    expect(reads).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "全部时间" }));
    expect(await screen.findByText("orders.Service")).toBeVisible();
    reveal.mockClear();
    await act(async () => late.resolve());
    expect(reveal).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("整个文件")).toBeVisible();
  });
  it.each(["success", "failure", "other sample"])(
    "does not reclaim focus from a control used during manual source retry (%s)",
    async (outcome) => {
      const pending = deferred<void>();
      let reads = 0;
      const invoke = await openScopedSample(({ sample }) => {
        if (sample === "first") return evidence;
        if (++reads === 1) throw temporary;
        return pending.promise.then(() => {
          if (outcome === "failure") throw temporary;
          return { ...evidence, bytes: [66] };
        });
      });
      const first = screen.getByRole("button", { name: "首个样本" });
      const last = screen.getByRole("button", { name: "末个样本" });
      last.focus();
      fireEvent.click(last);
      const retry = await screen.findByRole("button", { name: "重试读取原文" });
      expect(last).toHaveFocus();
      expect(screen.queryByText("Ctrl+Enter")).toBeNull();
      retry.focus();
      fireEvent.click(retry);
      expect(screen.queryByText("Ctrl+Enter")).toBeNull();
      expect(screen.getByRole("heading", { name: "原文上下文" })).toHaveFocus();
      first.focus();
      if (outcome === "other sample") fireEvent.click(first);
      await act(async () => pending.resolve());
      expect(first).toHaveFocus();
      if (outcome === "failure") {
        expect(
          screen.getByRole("button", { name: "重试读取原文" }),
        ).toBeEnabled();
      } else {
        expect(screen.getByLabelText("日志原文").textContent).toBe(
          outcome === "success" ? "B" : "A",
        );
        expect(screen.getByText("Ctrl+Enter")).toBeVisible();
      }
      expect(reads).toBe(2);
      expect(
        invoke.mock.calls.filter(([cmd]) => cmd === "pattern_page"),
      ).toHaveLength(2);
    },
  );

  it("retries the same sample and source page, then retires all evidence on snapshot change", async () => {
    const failedAgain = deferred<void>();
    let reads = 0,
      opens = 0;
    const invoke = bridge((cmd, args) => {
      if (cmd === "open_log")
        return ++opens === 1 ? doc : { ...doc, id: "13", name: "fresh.log" };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page") return patterns;
      if (cmd === "pattern_neighbors") return neighbors;
      if (cmd === "pattern_activity") return activity;
      if (cmd === "source_page") {
        if (args.page === 0) return evidence;
        if (++reads === 1) throw temporary;
        if (reads === 2)
          return failedAgain.promise.then(() => {
            throw temporary;
          });
        if (reads === 3) return { ...evidence, bytes: [66] };
        throw changed;
      }
    });
    render(<App />);
    openFile();
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "末个样本" }));
    fireEvent.click(await screen.findByRole("button", { name: "十六进制" }));
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    const retry = await screen.findByRole("button", { name: "重试读取原文" });
    const failedReads = invoke.mock.calls.length;
    for (const button of within(screen.getByLabelText("原文分页")).getAllByRole(
      "button",
    )) {
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
    }
    expect(invoke).toHaveBeenCalledTimes(failedReads);
    retry.focus();
    fireEvent.click(retry);
    const title = screen.getByRole("heading", { name: "原文上下文" });
    expect(title).toHaveFocus();
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    await act(async () => failedAgain.resolve());
    const again = screen.getByRole("button", { name: "重试读取原文" });
    expect(again).toHaveFocus();
    expectFreshEnter(again);
    expect(reads).toBe(2);
    fireEvent.click(again);
    expect(title).toHaveFocus();
    const reveal = vi.fn();
    title.closest("section")!.addEventListener(
      "focusin",
      ({ target }) => {
        if (target instanceof HTMLPreElement) target.scrollIntoView = reveal;
      },
      { once: true },
    );
    const request = {
      id: doc.id,
      index: 0,
      sample: "last",
      page: 1,
    };
    const restored = await screen.findByLabelText("日志原文");
    expect(restored).toHaveFocus();
    expect(reveal).toHaveBeenCalledWith({
      block: "nearest",
      inline: "nearest",
    });
    expect(restored).toHaveTextContent("42");
    expect(invoke.mock.calls.slice(failedReads)).toEqual([
      ["source_page", request],
      ["source_page", request],
    ]);
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(changed.message);
    expect(screen.queryByLabelText("日志原文")).toBeNull();
    expect(screen.queryByText(/逻辑事件/)).toBeNull();
    expect(screen.queryByText("orders.Service")).toBeNull();
    expect(screen.queryByText(/1970-01-01/)).toBeNull();
    expect(opens).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "重新选择文件" }));
    expect(await screen.findByText("fresh.log")).toBeVisible();
    expect(await screen.findByText("orders.Service")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it.each(["reader", "toolbar", "replacement", "simultaneous dismissal"])(
    "keeps keyboard orientation on a terminal source failure from %s",
    async (owner) => {
      const read = deferred<void>();
      const invoke = await openScopedSample(({ page }) => {
        if (page === 0) return evidence;
        return read.promise.then(() => {
          throw changed;
        });
      });
      const next = screen.getByRole("button", { name: /下一段/ });
      next.focus();
      fireEvent.click(next);
      expect(next).toHaveFocus();
      const { results } = invoke.mock;
      const pageRead = results[results.length - 1].value;
      const close = screen.getByRole("button", { name: "关闭文件" });
      const result = deferred<null>();
      if (owner === "toolbar") close.focus();
      const simultaneous = owner === "simultaneous dismissal";
      if (owner === "replacement" || simultaneous) {
        invoke
          .mockResolvedValueOnce(undefined)
          .mockReturnValueOnce(result.promise);
        fireEvent.keyDown(next, { ctrlKey: true, key: "o" });
        expect(
          await screen.findByRole("button", { name: "取消" }),
        ).toHaveFocus();
      }
      const before = invoke.mock.calls.length;
      const refocused = vi.fn();
      next.addEventListener("focus", refocused);
      await act(async () => {
        read.resolve();
        if (simultaneous) {
          // Settle both calls before React removes the pager. A dismissal
          // committed earlier could legitimately focus Next again.
          await expect(pageRead).rejects.toBe(changed);
          expect(next).toBeInTheDocument();
          result.resolve(null);
        }
      });
      const heading = screen.getByRole("heading", {
        name: "无法继续使用当前日志",
      });
      expect(next).not.toBeInTheDocument();
      expect(refocused).not.toHaveBeenCalled();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      if (owner === "replacement" || simultaneous) {
        if (!simultaneous) {
          expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
          await act(async () => result.resolve(null));
        }
        expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
      } else {
        expect(owner === "toolbar" ? close : heading).toHaveFocus();
      }
      const choose = screen.getByRole("button", { name: "重新选择文件" });
      expect(choose).toBeEnabled();
      expectFreshEnter(choose);
      choose.focus();
      fireEvent.change(screen.getByRole("combobox"), {
        target: { value: "logback" },
      });
      expect(choose).toHaveFocus();
      expect(invoke).toHaveBeenCalledTimes(before);
    },
  );
  it("keeps registration and open error focus when a session expires before Cancel mounts", async () => {
    const read = deferred<void>();
    const invoke = await openScopedSample(({ page }) => {
      if (!page) return evidence;
      return read.promise.then(() => {
        throw expired;
      });
    });
    const next = screen.getByRole("button", { name: /下一段/ });
    next.focus();
    fireEvent.click(next);
    const registration = deferred<void>();
    const result = deferred<void>();
    invoke
      .mockReturnValueOnce(registration.promise)
      .mockImplementationOnce(async () => {
        await result.promise;
        throw temporary;
      });
    fireEvent.keyDown(next, { ctrlKey: true, key: "o" });
    await act(async () => read.resolve());
    const heading = screen.getByRole("heading", { name: "文件会话已失效" });
    expect(heading).not.toHaveFocus();
    expect(screen.getByRole("button", { name: "重新选择文件" })).toBeDisabled();
    await act(async () => registration.resolve());
    expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
    await act(async () => result.resolve());
    const dismiss = screen.getByRole("button", { name: "关闭提示" });
    expect(dismiss).toHaveFocus();
    fireEvent.click(dismiss);
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
    expect(heading).toBeVisible();
    expect(screen.getByRole("button", { name: "重新选择文件" })).toBeEnabled();
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "open_log"),
    ).toHaveLength(2);
  });
  it("keeps a valid session when close fails and returns focus for retry", async () => {
    const invoke = await openScopedSample(() => evidence);
    const workbench = screen.getByRole("main");
    const source = screen.getByLabelText("日志原文");
    const close = screen.getByRole("button", { name: "关闭文件" });
    locateByte("0");
    source.scrollTop = 87;
    fireEvent.change(byteField(), { target: { value: "307" } });
    invoke.mockClear().mockRejectedValueOnce(temporary);
    fireEvent.click(close);
    expectPaused(workbench, "正在关闭文件…");
    expect(await screen.findByRole("alert")).toHaveTextContent("关闭文件失败");
    const command = ["close_log", { id: doc.id }];
    expect(invoke.mock.calls).toEqual([command]);
    expect(workbench).not.toHaveAttribute("inert");
    expect(source.scrollTop).toBe(87);
    expect(source.querySelector("[data-byte-target]")).toHaveTextContent("41");
    expect(byteField()).toHaveValue("307");
    expect(screen.queryByRole("button", { name: "返回原文" })).toBeNull();
    expect(screen.getByLabelText("日志原文")).toBe(source);
    expectFreshEnter(screen.getByRole("button", { name: "关闭提示" }));
    expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
    expect(screen.getByText("orders.Service")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "关闭提示" }));
    expect(close).toHaveFocus();
    invoke.mockResolvedValueOnce(null);
    fireEvent.click(close);
    expect(
      await screen.findByRole("heading", { name: "打开日志" }),
    ).toBeVisible();
    expect(invoke.mock.calls).toEqual([command, command]);
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
  });
  it.each(["success", "refusal"])(
    "keeps a late terminal read inside the paused workbench until close settles (%s)",
    async (result) => {
      const read = deferred<void>();
      const close = deferred<void>();
      const invoke = await openScopedSample(async ({ page }) => {
        if (!page) return evidence;
        await read.promise;
        throw expired;
      });
      const workbench = screen.getByRole("main");
      fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
      invoke.mockClear().mockImplementationOnce(async () => {
        await close.promise;
        if (result === "refusal") throw temporary;
      });
      fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
      await act(async () => read.resolve());
      expectPaused(workbench, "正在关闭文件…");
      const heading = screen.getByText("文件会话已失效");
      expect(workbench).toContainElement(heading);
      await act(async () => close.resolve());
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(invoke.mock.calls).toEqual([["close_log", { id: doc.id }]]);
      if (result === "refusal") {
        expect(workbench).not.toHaveAttribute("inert");
        expect(heading).toBeVisible();
        expect(screen.getByText("关闭文件失败")).toBeVisible();
        expect(screen.getByRole("button", { name: "关闭提示" })).toHaveFocus();
      } else {
        expect(workbench).not.toBeInTheDocument();
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
      }
    },
  );
  it.each(["lost request", "lost reply", "false", "resolved expiry"])(
    "confirms an uncertain close (%s) once with the original ID and keeps the picker blocked",
    async (outcome) => {
      const id = "9007199254740993";
      const first = deferred<void>(),
        second = deferred<void>();
      let closes = 0;
      const invoke = bridge(async (cmd) => {
        if (cmd === "open_log") return { ...doc, id };
        if (cmd === "timeline_page") return timeline;
        if (cmd === "pattern_page") return patterns;
        if (cmd === "close_log") {
          if (++closes === 1) {
            await first.promise;
            if (outcome === "false") return false;
            if (outcome === "resolved expiry") return expired;
            throw Error("private");
          }
          await second.promise;
          if (outcome === "lost reply" || outcome === "resolved expiry")
            throw expired;
          if (outcome === "false") return null;
        }
      });
      render(<App />);
      openFile();
      await screen.findByText("orders.Service");
      invoke.mockClear();
      const close = ["close_log", { id }];
      const workbench = screen.getByRole("main");
      fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
      expectPaused(workbench, "正在关闭文件…");
      expect(invoke.mock.calls).toEqual([close]);
      await act(async () => first.resolve());
      expectPaused(workbench, "正在关闭文件…");
      expect(screen.getByRole("button", { name: "正在关闭…" })).toBeDisabled();
      expect(screen.getByRole("button", { name: /打开日志/ })).toBeDisabled();
      fireEvent.keyDown(window, { ctrlKey: true, key: "o" });
      expect(invoke.mock.calls).toEqual([close, close]);
      await act(async () => second.resolve());
      expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByText("orders.Service")).toBeNull();
      expect(invoke.mock.calls).toEqual([close, close]);
    },
  );
  it.each([
    { failure: "transport", rejection: Error("private") },
    { failure: "command", rejection: temporary },
    { failure: "string then command", first: "private", rejection: temporary },
    { failure: "transport then number", second: 0 },
    { failure: "two malformed replies", first: { id: "99" }, second: expired },
  ])(
    "retires evidence on a second close failure ($failure) until an explicit retry confirms release",
    async (scenario) => {
      const invoke = await openScopedSample(() => evidence);
      const manual = deferred<void>();
      invoke.mockClear();
      if ("first" in scenario) invoke.mockResolvedValueOnce(scenario.first);
      else invoke.mockRejectedValueOnce(Error("private"));
      if ("second" in scenario) invoke.mockResolvedValueOnce(scenario.second);
      else invoke.mockRejectedValueOnce(scenario.rejection);
      invoke.mockImplementationOnce(async () => {
        await manual.promise;
        throw temporary;
      });
      fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
      const warning = await screen.findByRole("alert");
      expect(warning).toHaveTextContent("无法确认关闭结果");
      expect(warning).toHaveTextContent("文件可能仍被占用");
      expect(warning).not.toHaveTextContent(
        /private|读取日志失败|文件会话已关闭/,
      );
      expect(screen.getByRole("heading", { name: "打开日志" })).toBeVisible();
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(screen.queryByText("orders.Service")).toBeNull();
      const retry = within(warning).getByRole("button", { name: "重试关闭" });
      expect(retry).toHaveFocus();
      expectFreshEnter(retry);
      const close = ["close_log", { id: doc.id }];
      expect(invoke.mock.calls).toEqual([close, close]);

      retry.blur();
      fireEvent.click(retry);
      expect(screen.getByRole("button", { name: "正在关闭…" })).toBeDisabled();
      expect(screen.queryByText("正在关闭文件…")).toBeNull();
      fireEvent.keyDown(window, { ctrlKey: true, key: "o" });
      await act(async () => manual.resolve());
      expect(invoke.mock.calls).toEqual([close, close, close]);
      expect(screen.getByRole("alert")).toHaveTextContent("无法确认关闭结果");
      expect(screen.queryByLabelText("日志原文")).toBeNull();
      expect(retry).toHaveFocus();
      if (scenario.failure === "transport")
        invoke.mockRejectedValueOnce(expired);
      fireEvent.click(retry);
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
      expect(invoke.mock.calls).toEqual([close, close, close, close]);
    },
  );
  it("keeps an uncertain close through cancelled and failed opens but retires it on replacement", async () => {
    const late = deferred<void>();
    const invoke = await openScopedSample(async ({ page }) => {
      if (!page) return evidence;
      await late.promise;
      throw expired;
    });
    fireEvent.click(screen.getByRole("button", { name: /下一段/ }));
    expect(invoke).toHaveBeenLastCalledWith(
      "source_page",
      expect.objectContaining({ page: 1 }),
    );
    invoke
      .mockRejectedValueOnce(Error("private"))
      .mockRejectedValueOnce(Error("private"));
    fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
    const retry = await screen.findByRole("button", { name: "重试关闭" });
    const cancelled = deferred<null>();
    invoke
      .mockResolvedValueOnce(undefined)
      .mockReturnValueOnce(cancelled.promise);
    fireEvent.keyDown(retry, { ctrlKey: true, key: "o" });
    const cancel = await screen.findByRole("button", { name: "取消" });
    expect(retry).toBeDisabled();
    fireEvent.click(cancel);
    await act(async () => cancelled.resolve(null));
    expect(retry).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent("无法确认关闭结果");

    invoke.mockResolvedValueOnce(undefined).mockRejectedValueOnce(temporary);
    openFile();
    const dismiss = await screen.findByRole("button", { name: "关闭提示" });
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(retry).toBeEnabled();
    fireEvent.click(dismiss);
    expect(screen.getByRole("alert")).toHaveTextContent("无法确认关闭结果");
    const next = { ...doc, id: "13", name: "new.log" };
    invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce(next);
    openFile();
    const title = await screen.findByRole("heading", { name: next.name });
    await act(async () => late.resolve());
    expect(title).toHaveFocus();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "重试关闭" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
    await screen.findByRole("heading", { name: "打开日志" });
    expect(invoke.mock.calls.filter(([cmd]) => cmd === "close_log")).toEqual([
      ["close_log", { id: doc.id }],
      ["close_log", { id: doc.id }],
      ["close_log", { id: next.id }],
    ]);
  });
  it("closes an expired session and blocks overlapping picker requests", async () => {
    const close = deferred<void>();
    const invoke = bridge((cmd) => {
      if (cmd === "open_log") return unrecognized;
      if (cmd === "timeline_page") throw expired;
      if (cmd === "pattern_page") return { total: 0, rows: [] };
      if (cmd === "close_log")
        return close.promise.then(() => {
          throw expired;
        });
    });
    render(<App />);
    openFile();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "文件会话已失效",
    );
    expect(screen.queryByText(/未识别到日志头/)).toBeNull();
    expect(screen.queryByText(/格式示例/)).toBeNull();
    expect(screen.queryByText(/^全文件分组明细/)).toBeNull();
    expect(screen.queryByText(untimedLabel)).toBeNull();
    const workbench = screen.getByRole("main");
    fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
    expectPaused(workbench, "正在关闭文件…");
    expect(screen.getByRole("button", { name: "正在关闭…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "重新选择文件" })).toBeDisabled();
    fireEvent.keyDown(window, { ctrlKey: true, key: "o" });
    expect(
      invoke.mock.calls.filter(([cmd]) => cmd === "begin_open"),
    ).toHaveLength(1);
    await act(async () => close.resolve());
    expect(screen.getByRole("heading", { name: "打开日志" })).toBeVisible();
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("ignores errors from an old session after opening an empty file via keyboard", async () => {
    const late = deferred<void>();
    let opens = 0;
    const invoke = bridge((cmd) => {
      if (cmd === "open_log" && opens === 2) return null;
      if (cmd === "open_log")
        return ++opens === 1
          ? doc
          : {
              ...doc,
              id: "13",
              bytes: "0",
              name: "empty.log",
              events: "0",
              groups: 0,
              invalid: "0",
              grouping: zeroGrouping,
            };
      if (cmd === "timeline_page") return timeline;
      if (cmd === "pattern_page")
        return late.promise.then(() => {
          throw expired;
        });
    });
    render(<App />);
    openFile();
    expect(await screen.findByText(/1970-01-01/)).toBeVisible();
    fireEvent.keyDown(window, { ctrlKey: true, key: "o", repeat: true });
    expect(opens).toBe(1);
    fireEvent.keyDown(window, { ctrlKey: true, key: "o" });
    const title = await screen.findByRole("heading", {
      name: "日志文件为空",
      level: 1,
    });
    expect(title).toBeVisible();
    expect(title.tabIndex).toBe(-1);
    await act(async () => late.resolve());
    expect(title).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("0 字节");
    expect(screen.getByText("当前格式 Spring Boot Modern")).toBeVisible();
    expect(screen.queryByText(/未识别到日志头/)).toBeNull();
    expect(screen.queryByText(/格式示例/)).toBeNull();
    expect(screen.queryByText(/^全文件分组明细/)).toBeNull();
    expect(screen.queryByText(untimedLabel)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(invoke.mock.calls.some(([, args]) => args.id === "13")).toBe(false);
    const choose = screen.getByRole("button", { name: "重新选择文件" });
    expectFreshEnter(choose);
    expectFreshEnter(screen.getByRole("button", { name: /打开日志/ }));
    expectFreshEnter(screen.getByRole("button", { name: "关闭文件" }));
    invoke.mockRejectedValueOnce(temporary);
    fireEvent.click(choose);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("打开日志失败，未切换文件");
    expect(
      within(alert).queryByRole("button", { name: "返回原文" }),
    ).toBeNull();
    fireEvent.click(within(alert).getByRole("button", { name: "关闭提示" }));
    fireEvent.click(choose);
    await waitFor(() => expect(choose).toHaveFocus());
  });
  it("registers a request before offering cancellation", async () => {
    const registration = deferred<void>(),
      result = deferred<Summary | null>();
    const invoke = bridge((cmd) => {
      if (cmd === "begin_open") return registration.promise;
      if (cmd === "open_log") return result.promise;
      if (cmd === "cancel_open") result.resolve(null);
    });
    render(<App />);
    const landing = screen.getByRole("button", { name: /打开日志/ });
    expectFreshEnter(landing);
    fireEvent.click(landing);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "取消" })).toBeNull();
    registration.resolve();
    const cancel = await screen.findByRole("button", { name: "取消" });
    expect(cancel).toHaveFocus();
    expectFreshEnter(cancel);
    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(screen.getByRole("button", { name: /打开日志/ })).toHaveFocus();
    const request = invoke.mock.calls[0][1].request;
    expect(invoke.mock.calls.map(([cmd, args]) => [cmd, args.request])).toEqual(
      [
        ["begin_open", request],
        ["open_log", request],
        ["cancel_open", request],
      ],
    );
  });
});
