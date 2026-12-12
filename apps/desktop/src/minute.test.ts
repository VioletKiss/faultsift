import { describe, expect, it } from "vitest";
import { parseMinute, stamp } from "./minute";

describe("displayed timeline minutes", () => {
  it("uses the displayed wall clock independent of the host timezone", () => {
    expect(parseMinute("1970-01-01 00:00")).toBe(0);
    expect(parseMinute("1969-12-31T23:59")).toBe(-60);
    expect(parseMinute("2000-02-29 12:34")).toBe(
      Date.UTC(2000, 1, 29, 12, 34) / 1000,
    );
    expect(parseMinute("2026-03-08 02:30")).toBe(
      Date.UTC(2026, 2, 8, 2, 30) / 1000,
    );
  });

  it("round trips early years and offset spillover outside four-digit years", () => {
    for (const text of [
      "-000001-12-31 23:59",
      "0000-02-29 01:23",
      "0099-03-01 00:00",
      "+010000-01-01 00:00",
    ]) {
      const seconds = parseMinute(text);
      expect(seconds).not.toBeNull();
      expect(stamp(seconds!)).toBe(text + ":00");
    }
  });

  it("rejects normalization, timezone conversions and partial or overprecise input", () => {
    for (const text of [
      "",
      "2026-01-03",
      "2026-1-03 05:06",
      "1900-02-29 00:00",
      "2000-02-30 11:23",
      "2026-01-01 24:00",
      "2026-01-01 23:60",
      "2026-01-01 23:59:00",
      "2026-01-01T23:59Z",
      "2026-01-01 23:59+08:00",
      "+999999-01-01 00:00",
      " 2026-01-01 23:59",
    ]) {
      expect(parseMinute(text), text).toBeNull();
    }
  });
});
