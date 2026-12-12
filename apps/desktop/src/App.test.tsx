import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import type { Summary } from "./api";

const doc: Summary = {
  id: "12",
  name: "service.log",
  bytes: "9007199254740993",
  events: "41",
  groups: 1,
  utc: false,
  missing: "0",
  invalid: "1",
};
const group = {
  index: 0,
  logger: "orders.Service",
  message: "orderId=17 failed",
  count: "1",
  global: "3",
};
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
  vi.unstubAllGlobals();
});
describe("desktop investigation", () => {
  it("opens a profile, selects a bucket and reads the global last sample in bounded pages", async () => {
    const invoke = bridge((cmd, args) => {
      switch (cmd) {
        case "begin_open":
          return;
        case "open_log":
          return doc;
        case "timeline_page":
          return {
            total: 1,
            rows: [{ start: 60, warn: "1", error: "0", patterns: "1" }],
          };
        case "pattern_page":
          return {
            total: 1,
            rows: [{ ...group, count: args.bucket === null ? "3" : "1" }],
          };
        case "source_page":
          return {
            start: "9007199254740993",
            bytes: [65, 0, 255],
            selectedStart: 0,
            selectedEnd: 1,
            firstLine: "21",
            lastLine: "23",
            previous: true,
            next: false,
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
    fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
    expect(
      await screen.findByRole("heading", { name: "service.log" }),
    ).toBeVisible();
    expect(invoke).toHaveBeenCalledWith(
      "open_log",
      expect.objectContaining({ profile: "springClassic" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /1970-01-01 00:01/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /orders.Service/ }),
    );
    expect(await screen.findByText(/9007199254740996/)).toBeVisible();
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
    fireEvent.click(screen.getByRole("button", { name: "关闭文件" }));
    expect(
      await screen.findByRole("heading", { name: "打开日志" }),
    ).toBeVisible();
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
            rows: [{ start: 0, warn: "1", error: "0", patterns: "1" }],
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
    fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
    fireEvent.click(await screen.findByRole("button", { name: "取消" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "取消" })).toBeNull(),
    );
    expect(invoke).toHaveBeenCalledWith(
      "cancel_open",
      expect.objectContaining({ request: expect.any(String) }),
    );
    expect(screen.getByText("service.log")).toBeVisible();
    expect(screen.queryByText("obsolete")).toBeNull();
  });
  it("reports an open error and allows retry", async () => {
    bridge(() => {
      throw new Error("日志已变化");
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("日志已变化");
    expect(screen.getByRole("button", { name: /打开日志/ })).toBeEnabled();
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
    fireEvent.click(screen.getByRole("button", { name: /打开日志/ }));
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "取消" })).toBeNull();
    registration.resolve();
    fireEvent.click(await screen.findByRole("button", { name: "取消" }));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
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
