import { hiddenCharacters } from "./direction";
import { stamp } from "./minute";
import { isTextBoundary } from "./sourceSelection";

const profiles = [
  "springModern",
  "springClassic",
  "logback",
  "log4j2",
] as const;
export type Profile = (typeof profiles)[number];
export type Sample = "first" | "last";
export type Progress = { scanned: string; total: string; name?: string };
export type DesktopFailure = {
  kind: "fileChanged" | "sessionExpired" | "retryable" | "other";
  message: string;
};

// Command rejections have a stable shape. A transport failure can instead be
// an arbitrary string or exception, which may contain system diagnostics.
export function isDesktopFailure(reason: unknown): reason is DesktopFailure {
  return (
    !!reason &&
    typeof reason === "object" &&
    "kind" in reason &&
    "message" in reason &&
    (reason.kind === "fileChanged" ||
      reason.kind === "sessionExpired" ||
      reason.kind === "retryable" ||
      reason.kind === "other") &&
    typeof reason.message === "string" &&
    reason.message.trim().length > 0
  );
}
export function desktopFailure(reason: unknown): DesktopFailure {
  if (isDesktopFailure(reason))
    return { kind: reason.kind, message: reason.message };
  return { kind: "retryable", message: "未能与桌面应用通信，请重试。" };
}

const maxU64 = 0xffff_ffff_ffff_ffffn;
export function positiveU64(input: unknown): bigint | null {
  if (typeof input !== "string" || !/^[1-9][0-9]{0,19}$/.test(input))
    return null;
  const value = BigInt(input);
  return value <= maxU64 ? value : null;
}

// A new publication must advance the host's checked u64 sequence.
function isNewerSession(id: unknown, previousId?: string): id is string {
  const value = positiveU64(id);
  const previous = previousId === undefined ? 0n : positiveU64(previousId);
  return value !== null && previous !== null && value > previous;
}

// Only recover_open may identify a published but unusable document.
export function stalePublicationId(error: DesktopFailure, previousId?: string) {
  if (error.kind !== "fileChanged" || !("closeId" in error)) return null;
  const id = error.closeId;
  return isNewerSession(id, previousId) ? id : null;
}

export type Peak = { start: number; page: number; count: string };
type SeriesCounts = { warn: string; error: string; patterns: string };
export type MinutePosition = { start: number; page: number };
export type MinuteLookup = {
  exact: MinutePosition | null;
  previous: MinutePosition | null;
  next: MinutePosition | null;
};
export type Summary = {
  id: string;
  name: string;
  profile: Profile;
  noHeaders: boolean;
  bytes: string;
  events: string;
  groups: number;
  grouping: {
    eligible: string;
    fallback: string;
    missingLogger: string;
    emptyLogger: string;
    invalidLogger: string;
    noFailureEvidence: string;
  };
  utc: boolean;
  missing: string;
  invalid: string;
  missingSeries: SeriesCounts;
  invalidSeries: SeriesCounts;
  errorPeak: Peak | null;
  warnPeak: Peak | null;
  patternPeak: Peak | null;
  globalMostFrequent: FrequentPattern | null;
};
export type Page<T> = { rows: T[]; total: number };
export type FrequentPattern = {
  index: number;
  page: number;
  count: string;
  tied: boolean;
};
export type Bucket = SeriesCounts & {
  start: number;
  previous: number | null;
  groups: number;
};
export type ExceptionClass = {
  name: string;
  page: number;
  endPage?: number;
  truncatedStart?: string;
};
export type ClassKind = "primary" | "cause";
type PreviewRange = { start: string; end: string; truncated: boolean };
export type PreviewCharacter = { offset: string; codePoint: number };
export type Group = {
  index: number;
  firstMinute: number | null;
  logger: string;
  loggerRange: PreviewRange | null;
  loggerInvalidByte?: string;
  loggerDirection?: PreviewCharacter;
  loggerSpecial?: PreviewCharacter;
  message: string;
  messageRange: PreviewRange | null;
  messageInvalidByte?: string;
  messageDirection?: PreviewCharacter;
  messageSpecial?: PreviewCharacter;
  exception: {
    primary: ExceptionClass | null;
    cause: ExceptionClass | null;
    partial: boolean;
  } | null;
  count: string;
  global: string;
};
export type ActivityMinute = {
  start: number;
  timelinePage: number;
  patternPage: number;
};
type NeighborMinute = ActivityMinute & { count: string };
export type PatternActivity = {
  activeMinutes: number;
  untimed: string;
  range: {
    first: ActivityMinute;
    firstCount: string;
    last: ActivityMinute;
    lastCount: string;
    peak: ActivityMinute;
    count: string;
  } | null;
};
export type Evidence = {
  start: string;
  continuesPreviousLine: boolean;
  continuesNextLine: boolean;
  startsWithSplitCrlf: boolean;
  endsWithSplitCrlf: boolean;
  sampleStart: string;
  sampleEnd: string;
  bytes: number[];
  selectedStart: number;
  selectedEnd: number;
  invalidUtf8: number | null;
  // Only sent for multiple invalid chunks. Bit j of word i marks byte 32*i+j.
  invalidUtf8Starts?: number[];
  directionControl: {
    index: number;
    codePoint: number;
    // Same bitmap layout, only for multiple direction controls.
    starts?: number[];
  } | null;
  sampleEndPage: number;
  sampleMinute: ActivityMinute | null;
  sampleMinuteCount: string | null;
  sampleTime: string | null;
  loggerSpan: { start: number; end: number } | null;
  messageSpan: { start: number; end: number } | null;
  classSpans: { kind: ClassKind; start: number; end: number }[];
  firstLine: string;
  lastLine: string;
  previous: boolean;
  next: boolean;
};

type Commands = {
  begin_open: [{ request: string }, void];
  open_progress: [{ request: string; includeName: boolean }, Progress | null];
  open_log: [{ request: string; profile: Profile }, Summary | null];
  recover_open: [
    { request: string; previousId: string | null },
    Summary | null,
  ];
  cancel_open: [{ request: string }, void];
  close_log: [{ id: string }, void];
  timeline_page: [{ id: string; page: number }, Page<Bucket>];
  locate_minute: [{ id: string; start: number }, MinuteLookup];
  pattern_page: [
    { id: string; bucket: number | null; page: number },
    Page<Group> & { mostFrequent: FrequentPattern | null },
  ];
  pattern_activity: [{ id: string; index: number }, PatternActivity];
  pattern_neighbors: [
    { id: string; index: number; bucket: number },
    {
      previous: NeighborMinute | null;
      next: NeighborMinute | null;
      count: string;
      globalPage: number;
    },
  ];
  source_page: [
    { id: string; index: number; sample: Sample; page: number },
    Evidence,
  ];
  source_at_byte: [
    { id: string; index: number; sample: Sample; offset: string },
    { page: number; evidence: Evidence },
  ];
};
type Bridge = {
  core: { invoke: <T>(name: string, args: object) => Promise<T> };
};
export function call<K extends keyof Commands>(
  name: K,
  args: Commands[K][0],
): Promise<Commands[K][1]> {
  const host = (window as Window & { __TAURI__?: Bridge }).__TAURI__;
  if (!host)
    return Promise.reject({
      kind: "other",
      message: "请从 FaultSift 桌面应用打开本地日志。",
    });
  return host.core.invoke<Commands[K][1]>(name, args);
}

export const patternPageSize = 20;
export const timelinePageSize = 16;
// ADR 0008 bounds both the list and the global identifiers in scoped rows.
const patternLimit = 16_384;
const timelineLimit = 100_000;

function boundedPage(
  data: Page<unknown>,
  page: number,
  size: number,
  limit: number,
) {
  if (!Array.isArray(data?.rows)) return false;
  const { total, rows } = data;
  return (
    Number.isInteger(total) &&
    total >= 0 &&
    total <= limit &&
    rows.length <= size &&
    page * size + rows.length <= total &&
    (rows.length === 0) === (total === 0)
  );
}

function groupIndex(index: number) {
  return Number.isInteger(index) && index >= 0 && index < patternLimit;
}

function usablePreview(
  row: Group,
  field: "logger" | "message",
  fileSize: bigint,
) {
  const text = row[field];
  const range = row[`${field}Range`];
  const invalidByte = row[`${field}InvalidByte`];
  let direction = row[`${field}Direction`];
  let special = row[`${field}Special`];
  const annotated =
    invalidByte !== undefined ||
    direction !== undefined ||
    special !== undefined;
  const limit = field === "logger" ? 96 : 192;
  // Even lossy UTF-8 produces at most one UTF-16 unit per original byte.
  if (
    typeof text !== "string" ||
    text.length > limit + (range?.truncated ? 1 : 0)
  )
    return false;
  if (range === null) return !annotated;
  const start = unsignedU64(range?.start);
  const end = unsignedU64(range?.end);
  if (start === null || end === null || start >= end || end > fileSize)
    return false;
  const truncated = end - start > BigInt(limit);
  if (range.truncated !== truncated || (truncated && !text.endsWith("…")))
    return false;
  if (!annotated) return true;

  // Check possible byte positions, never derive jump addresses from text.
  // Before the first invalid sequence every U+FFFD is literal. From that
  // sequence on, each U+FFFD may represent one to three original bytes.
  const invalid =
    invalidByte === undefined ? undefined : unsignedU64(invalidByte);
  if (invalid === null) return false;
  const stop = truncated ? start + BigInt(limit) : end;
  const prefix = truncated ? text.slice(0, -1) : text;
  let low = start,
    high = start;
  let damaged = false;
  for (const char of prefix) {
    const code = char.codePointAt(0)!;
    if (code >= 0xd800 && code <= 0xdfff) return false;
    if (invalid === low) {
      if (code !== 0xfffd) return false;
      damaged = true;
    }
    let target: PreviewCharacter | undefined;
    if (direction !== undefined && /\p{Bidi_Control}/u.test(char)) {
      target = direction;
      direction = undefined;
    } else if (special !== undefined && char.search(hiddenCharacters) >= 0) {
      target = special;
      special = undefined;
    }
    if (target !== undefined) {
      const at = unsignedU64(target?.offset);
      if (at === null || at < low || at > high || target.codePoint !== code)
        return false;
      low = high = at;
    }
    const width =
      code < 0x80 ? 1n : code < 0x800 ? 2n : code < 0x10000 ? 3n : 4n;
    low += damaged && code === 0xfffd ? 1n : width;
    high += width;
    if (low > stop) return false;
  }
  // The host backs up at most three bytes to avoid splitting a scalar.
  const minimum = truncated ? stop - 3n : end;
  return (
    high >= minimum &&
    (invalid === undefined || damaged) &&
    direction === undefined &&
    special === undefined
  );
}

function usableException(row: Group, fileSize: bigint) {
  const { exception, loggerRange, messageRange } = row;
  if (exception === null) return true;
  if (
    typeof exception?.partial !== "boolean" ||
    (!exception.partial && !exception.primary)
  )
    return false;

  const min = (a: bigint, b: bigint) => (a < b ? a : b);
  const max = (a: bigint, b: bigint) => (a > b ? a : b);
  const size = BigInt(sourcePageBytes);
  // Class pages are relative to a single first sample. Narrow the possible
  // start of that sample using both classes and any absolute header ranges.
  const header = loggerRange ?? messageRange;
  let earliest = 0n;
  let latest = header ? BigInt(header.start) : fileSize - 1n;
  // For a sample starting at A the next token can start no earlier than
  // max(absolute, A + relative). Keep both bounds through the cause.
  let absolute = BigInt(messageRange?.end ?? loggerRange?.end ?? "0");
  let relative = 0n;
  for (const token of [exception.primary, exception.cause]) {
    if (token === null) continue;
    if (typeof token?.name !== "string") return false;
    const { name, page, endPage, truncatedStart } = token;
    const truncated = truncatedStart !== undefined;
    if (
      truncated ? !/^[\w$.]{192}…$/.test(name) : !/^[\w$.]{1,192}$/.test(name)
    )
      return false;
    if (!Number.isSafeInteger(page) || page < 0) return false;
    if (endPage === undefined) {
      if (truncated) return false;
    } else if (
      !Number.isSafeInteger(endPage) ||
      (truncated ? endPage < page : endPage !== page + 1)
    )
      return false;

    // A cut inside an ASCII token never moves for UTF-8 alignment. A clipped
    // name represents at least 193 bytes, including a byte beyond the prefix.
    const width = BigInt(name.length);
    const first = BigInt(page) * size;
    const last = BigInt(endPage ?? page) * size;
    relative = max(relative, first);
    // A complete name has a fixed length and must reach its last page.
    if (!truncated) relative = max(relative, last + 1n - width);
    const latestStart = min(first + size - 1n, last + size - width);
    if (relative > latestStart) return false;
    if (truncated) {
      const start = unsignedU64(truncatedStart);
      if (start === null || start < absolute) return false;
      absolute = start;
      latest = min(latest, start - relative);
    }
    earliest = max(earliest, absolute - latestStart);
    absolute += width;
    relative = max(relative + width, last + 1n);
    latest = min(latest, fileSize - relative);
    if (absolute > fileSize || earliest > latest) return false;
  }
  return true;
}

function usableGroup(row: Group, fileSize: bigint) {
  const count = positiveU64(row?.count);
  const global = positiveU64(row?.global);
  return (
    count !== null &&
    global !== null &&
    count <= global &&
    groupIndex(row.index) &&
    usablePreview(row, "logger", fileSize) &&
    usablePreview(row, "message", fileSize) &&
    (!row.loggerRange ||
      !row.messageRange ||
      BigInt(row.loggerRange.end) <= BigInt(row.messageRange.start)) &&
    (row.firstMinute === null ||
      (Number.isSafeInteger(row.firstMinute) &&
        Number.isFinite(new Date(row.firstMinute * 1000).getTime()))) &&
    usableException(row, fileSize)
  );
}

function usableLeader(leader: FrequentPattern, total: number) {
  return (
    total >= 2 &&
    groupIndex(leader?.index) &&
    Number.isSafeInteger(leader.page) &&
    leader.page >= 0 &&
    leader.page * patternPageSize < total &&
    typeof leader.tied === "boolean" &&
    (positiveU64(leader.count) ?? 0n) >= 2n
  );
}

function usablePatterns(
  data: Commands["pattern_page"][1],
  { page, bucket }: Commands["pattern_page"][0],
  leader: FrequentPattern | null,
  retained: Group | null,
  fileSize: bigint,
) {
  if (!boundedPage(data, page, patternPageSize, patternLimit)) return false;
  const { rows, total } = data;
  const start = page * patternPageSize;
  const end = Math.min(total, start + patternPageSize);

  // Only the whole-file page uses global identifiers as row positions.
  // A minute contains a sparse subsequence of those identifiers.
  let previous = -1;
  let confirmed = retained === null;
  for (const row of rows) {
    if (!usableGroup(row, fileSize) || row.index <= previous) return false;
    if (bucket === null && (row.index < start || row.index >= end))
      return false;
    if (row.index === retained?.index) {
      // Only the scoped count may change between pages of the same session.
      if (
        row.global !== retained.global ||
        (bucket === null && row.count !== retained.global)
      )
        return false;
      confirmed = true;
    }
    previous = row.index;
  }
  if (!confirmed) return false;
  if (leader == null) return true;
  if (!usableLeader(leader, total)) return false;
  const row = rows.find((item) => item.index === leader.index);
  if (page !== leader.page) return !row;
  return (
    row?.count === leader.count &&
    (bucket !== null || row.global === leader.count)
  );
}

export async function readPatternPage(
  args: Commands["pattern_page"][0],
  doc: Summary,
  jump: { leader: FrequentPattern; total: number } | null,
  retained: Group | null,
) {
  const data = await call("pattern_page", args);
  const leader =
    args.bucket === null ? doc.globalMostFrequent : data?.mostFrequent;
  // The destination must still describe the action the user chose, even
  // when a retry returns a different but internally consistent minute page.
  if (
    !usablePatterns(data, args, leader, retained, BigInt(doc.bytes)) ||
    (jump &&
      (data.total !== jump.total ||
        leader?.index !== jump.leader.index ||
        leader.page !== jump.leader.page ||
        leader.count !== jump.leader.count ||
        leader.tied !== jump.leader.tied))
  )
    throw {
      kind: "retryable",
      message: "未能确认故障模式页内容，请重试。",
    } satisfies DesktopFailure;
  return data;
}

function unsignedU64(value: unknown) {
  return value === "0" ? 0n : positiveU64(value);
}

export const timelinePageFailure = {
  kind: "retryable",
  message: "未能确认时间线页内容，请重试。",
} satisfies DesktopFailure;

function minuteStart(value: number) {
  return (
    Number.isSafeInteger(value) &&
    value % 60 === 0 &&
    Number.isFinite(new Date(value * 1000).getTime())
  );
}

function usablePeak(peak: Peak | null) {
  return (
    peak === null ||
    (minuteStart(peak?.start) &&
      Number.isInteger(peak.page) &&
      peak.page >= 0 &&
      peak.page * timelinePageSize < timelineLimit &&
      positiveU64(peak.count) !== null)
  );
}

function usableSeries(series: SeriesCounts) {
  return (
    unsignedU64(series?.warn) !== null &&
    unsignedU64(series.error) !== null &&
    unsignedU64(series.patterns) !== null
  );
}

export function usableSummary(data: Summary, previousId?: string) {
  // App uses the presence of release to distinguish close-only sessions.
  if (!isNewerSession(data?.id, previousId) || "release" in data) return false;
  const { grouping, groups, globalMostFrequent: leader } = data;
  return (
    typeof data.name === "string" &&
    profiles.includes(data.profile) &&
    typeof data.noHeaders === "boolean" &&
    typeof data.utc === "boolean" &&
    Number.isInteger(groups) &&
    groups >= 0 &&
    groups <= patternLimit &&
    unsignedU64(data.bytes) !== null &&
    unsignedU64(data.events) !== null &&
    unsignedU64(grouping?.eligible) !== null &&
    unsignedU64(grouping.fallback) !== null &&
    unsignedU64(grouping.missingLogger) !== null &&
    unsignedU64(grouping.emptyLogger) !== null &&
    unsignedU64(grouping.invalidLogger) !== null &&
    unsignedU64(grouping.noFailureEvidence) !== null &&
    unsignedU64(data.missing) !== null &&
    unsignedU64(data.invalid) !== null &&
    usableSeries(data.missingSeries) &&
    usableSeries(data.invalidSeries) &&
    usablePeak(data.errorPeak) &&
    usablePeak(data.warnPeak) &&
    usablePeak(data.patternPeak) &&
    (leader === null ||
      (usableLeader(leader, groups) &&
        leader.index < groups &&
        leader.page === Math.floor(leader.index / patternPageSize)))
  );
}

function activityTarget(target: ActivityMinute, index: number) {
  // A minute's group list is a sorted subsequence of the whole file.
  return (
    minuteStart(target?.start) &&
    Number.isInteger(target.timelinePage) &&
    target.timelinePage >= 0 &&
    target.timelinePage * timelinePageSize < timelineLimit &&
    Number.isInteger(target.patternPage) &&
    target.patternPage >= 0 &&
    target.patternPage <= Math.floor(index / patternPageSize)
  );
}

type ActivityPosition = Pick<ActivityMinute, "start" | "timelinePage">;

function precedes(a: ActivityPosition, b: ActivityPosition) {
  const pages = b.timelinePage - a.timelinePage;
  // Each intervening page needs 16 distinct minutes. A pattern can skip
  // arbitrarily many of them, including whole pages.
  return (
    pages >= 0 &&
    (b.start - a.start) / 60 > Math.max(0, pages - 1) * timelinePageSize
  );
}

function usableActivity(data: PatternActivity, index: number) {
  const untimed = unsignedU64(data?.untimed);
  if (untimed === null) return false;
  const { activeMinutes, range } = data;
  if (activeMinutes === 0) return range === null && untimed > 0n;
  if (!Number.isInteger(activeMinutes) || activeMinutes < 1 || !range)
    return false;
  const { first, peak, last } = range;
  if (![first, peak, last].every((target) => activityTarget(target, index)))
    return false;
  const firstCount = positiveU64(range.firstCount);
  const peakCount = positiveU64(range.count);
  const lastCount = positiveU64(range.lastCount);
  if (firstCount === null || peakCount === null || lastCount === null)
    return false;

  function samePeak(target: ActivityMinute) {
    return (
      target.timelinePage === peak.timelinePage &&
      target.patternPage === peak.patternPage
    );
  }
  // The earliest minute wins a tie. A distinct last minute may tie.
  const atFirst = first.start === peak.start;
  const atLast = last.start === peak.start;
  if (
    atFirst
      ? !samePeak(first) || firstCount !== peakCount
      : !precedes(first, peak) || firstCount >= peakCount
  )
    return false;
  if (
    atLast
      ? !samePeak(last) || lastCount !== peakCount
      : !precedes(peak, last) || lastCount > peakCount
  )
    return false;

  const distinct = 1 + Number(!atFirst) + Number(!atLast);
  if (activeMinutes < distinct) return false;
  // Each remaining active minute contributes at least one occurrence.
  const minimum =
    untimed +
    peakCount +
    (atFirst ? 0n : firstCount) +
    (atLast ? 0n : lastCount) +
    BigInt(activeMinutes - distinct);
  if (minimum > maxU64) return false;
  if (distinct === 1) return activeMinutes === 1;
  if (!precedes(first, last)) return false;

  // Bound the occupied span both by elapsed minutes and by row positions.
  // The peak can further constrain either end when near it in time.
  const before = (peak.start - first.start) / 60;
  const after = (last.start - peak.start) / 60;
  const peakRow = peak.timelinePage * timelinePageSize;
  const earliest = Math.max(
    first.timelinePage * timelinePageSize,
    peakRow - before,
  );
  const latest =
    Math.min(last.timelinePage * timelinePageSize, peakRow + after) +
    timelinePageSize -
    1;
  return activeMinutes <= 1 + Math.min(before + after, latest - earliest);
}

export async function readPatternActivity(
  args: Commands["pattern_activity"][0],
) {
  const data = await call("pattern_activity", args);
  if (!usableActivity(data, args.index))
    throw {
      kind: "retryable",
      message: "未能确认模式活动，请重试。",
    } satisfies DesktopFailure;
  return data;
}

export async function readPatternNeighbors(
  args: Commands["pattern_neighbors"][0],
  timelinePage: number,
) {
  const data = await call("pattern_neighbors", args);
  const current = { start: args.bucket, timelinePage };
  function neighborCount(target: NeighborMinute | null, previous: boolean) {
    if (target === null) return 0n;
    if (!activityTarget(target, args.index)) return null;
    if (previous ? !precedes(target, current) : !precedes(current, target))
      return null;
    return positiveU64(target.count);
  }
  const count = positiveU64(data?.count);
  const previous = neighborCount(data?.previous, true);
  const next = neighborCount(data?.next, false);
  if (
    data?.globalPage !== Math.floor(args.index / patternPageSize) ||
    count === null ||
    previous === null ||
    next === null ||
    count + previous + next > maxU64 ||
    (data.previous && data.next && !precedes(data.previous, data.next))
  )
    throw {
      kind: "retryable",
      message: "未能确认相邻活跃分钟，请重试。",
    } satisfies DesktopFailure;
  return data;
}

function usableLookup(result: MinuteLookup, start: number, total: number) {
  if (!result) return false;
  const { exact, previous, next } = result;
  const lastPage = Math.floor((total - 1) / timelinePageSize);
  function valid(position: MinutePosition) {
    return (
      minuteStart(position?.start) &&
      Number.isInteger(position.page) &&
      position.page >= 0 &&
      position.page <= lastPage
    );
  }
  if (exact !== null)
    return (
      valid(exact) &&
      exact.start === start &&
      previous === null &&
      next === null
    );

  // The locator is available only on a nonempty timeline. Its immediate
  // neighbors can be far apart in time but at most one page apart.
  if (previous !== null && (!valid(previous) || previous.start >= start))
    return false;
  if (next !== null && (!valid(next) || next.start <= start)) return false;
  if (!previous) return next?.page === 0;
  if (!next) return previous.page === lastPage;
  if (next.page === previous.page)
    return next.page * timelinePageSize + 1 < total;
  return next.page === previous.page + 1;
}

export async function readMinuteLookup(
  args: Commands["locate_minute"][0],
  total: number,
) {
  const result = await call("locate_minute", args);
  if (!usableLookup(result, args.start, total))
    throw {
      kind: "retryable",
      message: "未能确认分钟定位结果，请重试。",
    } satisfies DesktopFailure;
  return result;
}

function usableBucket(row: Bucket, prior: number | null) {
  if (!minuteStart(row?.start) || (prior !== null && row.start <= prior))
    return false;
  // The first row can describe a gap from the preceding page.
  const { previous, groups } = row;
  if (
    previous != null &&
    (!minuteStart(previous) ||
      previous >= row.start ||
      (prior !== null && previous !== prior))
  )
    return false;
  const patterns = unsignedU64(row.patterns);
  return (
    unsignedU64(row.warn) !== null &&
    unsignedU64(row.error) !== null &&
    patterns !== null &&
    (row.warn !== "0" || row.error !== "0" || patterns > 0n) &&
    Number.isInteger(groups) &&
    groups >= 0 &&
    groups <= patternLimit &&
    groups <= patterns &&
    (groups === 0) === (patterns === 0n)
  );
}

function matchesPeak(
  { rows, total }: Page<Bucket>,
  page: number,
  series: keyof SeriesCounts,
  peak: Peak | null,
) {
  if (peak === null) return true;
  if (peak.page * timelinePageSize >= total) return false;

  // With a positive total the checked page has ordered, nonempty rows.
  if (page === peak.page) {
    const hit = rows.find((row) => row.start === peak.start);
    if (hit?.[series] !== peak.count) return false;
  } else if (page < peak.page) {
    if (rows[rows.length - 1].start >= peak.start) return false;
  } else {
    const { start, previous } = rows[0];
    if (start <= peak.start) return false;
    // The previous page's final row may itself be the peak.
    if (
      previous != null &&
      (previous < peak.start ||
        (previous === peak.start && page !== peak.page + 1))
    )
      return false;
  }

  // The host chooses the earliest minute among equal maxima.
  const maximum = BigInt(peak.count);
  return rows.every((row) => {
    const count = BigInt(row[series]);
    return row.start < peak.start ? count < maximum : count <= maximum;
  });
}

export async function readTimelinePage(doc: Summary, page: number) {
  const data = await call("timeline_page", { id: doc.id, page });
  if (!boundedPage(data, page, timelinePageSize, timelineLimit))
    throw timelinePageFailure;
  if (page === 0 && data.rows[0]?.previous != null) throw timelinePageFailure;
  let prior: number | null = null;
  for (const row of data.rows) {
    if (!usableBucket(row, prior)) throw timelinePageFailure;
    prior = row.start;
  }
  if (
    !matchesPeak(data, page, "warn", doc.warnPeak) ||
    !matchesPeak(data, page, "error", doc.errorPeak) ||
    !matchesPeak(data, page, "patterns", doc.patternPeak)
  )
    throw timelinePageFailure;
  return data;
}

// selectionContent slices the sample in this order. A span beyond the
// highlight would render context bytes twice. Only First owns these spans.
function usableSpans(data: Evidence, sample: Sample) {
  const { loggerSpan, messageSpan, classSpans } = data;
  if (!Array.isArray(classSpans) || classSpans.length > 2) return false;
  // The reader decodes each slice separately. A cut inside a scalar or
  // malformed chunk would shift later selections relative to the bytes.
  if (
    !isTextBoundary(data, data.selectedStart) ||
    !isTextBoundary(data, data.selectedEnd)
  )
    return false;
  if (sample === "last")
    return loggerSpan === null && messageSpan === null && !classSpans.length;

  let cursor = data.selectedStart;
  function accept(span: { start: number; end: number }) {
    if (
      !Number.isInteger(span?.start) ||
      !Number.isInteger(span.end) ||
      span.start < cursor ||
      span.start >= span.end ||
      span.end > data.selectedEnd ||
      !isTextBoundary(data, span.start) ||
      !isTextBoundary(data, span.end)
    )
      return false;
    cursor = span.end;
    return true;
  }
  if (loggerSpan !== null && !accept(loggerSpan)) return false;
  if (messageSpan !== null && !accept(messageSpan)) return false;
  // Either class may be on a different page.
  for (const [index, span] of classSpans.entries()) {
    if (!accept(span)) return false;
    if (span.kind === "primary" && index === 0) continue;
    if (span.kind === "cause" && index === classSpans.length - 1) continue;
    return false;
  }
  return true;
}

function usableSampleMinute(data: Evidence, index: number, utc: boolean) {
  const {
    sampleMinute: target,
    sampleMinuteCount: count,
    sampleTime: time,
  } = data;
  if (target === null) return count === null && time === null;
  if (
    !activityTarget(target, index) ||
    positiveU64(count) === null ||
    typeof time !== "string" ||
    time.length !== (utc ? 33 : 23) ||
    !/^:[0-5]\d\.\d{3}$/.test(time.slice(16, 23))
  )
    return false;

  // Compare the minute on the header's own clock. The adapter supplies
  // the display text. Never parse a log date in the machine's time zone.
  let local = target.start;
  if (utc) {
    const zone = /^ UTC([+-])([01]\d|2[0-3]):([0-5]\d)$/.exec(time.slice(23));
    if (!zone) return false;
    const minutes = Number(zone[2]) * 60 + Number(zone[3]);
    if (zone[1] === "-" && minutes === 0) return false;
    local += minutes * (zone[1] === "-" ? -60 : 60);
    if (!minuteStart(local)) return false;
  }
  return time.slice(0, 16) === stamp(local).slice(0, -3);
}

type SourceRequest = Omit<Commands["source_page"][0], "page">;

const sourcePageBytes = 8192;

function usableSampleCoordinates(data: Evidence, start: bigint, end: bigint) {
  const first = positiveU64(data.firstLine);
  const last = positiveU64(data.lastLine);
  const length = end - start;
  // Each preceding or included physical line takes at least one byte.
  // The nominal segment of the final byte is independent of UTF-8 alignment.
  return (
    first !== null &&
    last !== null &&
    first <= start + 1n &&
    first <= last &&
    last - first < length &&
    data.sampleEndPage === Number((length - 1n) / BigInt(sourcePageBytes))
  );
}

// Compare one bitmap word at a time, without expanding notices into a
// list. A sequence that crosses a word boundary belongs to its first byte.
function usableTextNotices(data: Evidence) {
  const { bytes, invalidUtf8, invalidUtf8Starts, directionControl } = data;
  const directions = directionControl?.starts;
  const words = Math.ceil(bytes.length / 32);
  for (const starts of [invalidUtf8Starts, directions]) {
    if (
      starts !== undefined &&
      (!Array.isArray(starts) || starts.length !== words)
    )
      return false;
  }

  let invalidCount = 0;
  let directionCount = 0;
  let i = 0;
  for (let word = 0; word < words; word++) {
    let invalidBits = 0;
    let directionBits = 0;
    const end = Math.min(bytes.length, (word + 1) * 32);
    while (i < end) {
      const start = i;
      const lead = bytes[i++];
      if (lead < 0x80) continue;

      // Match utf8_chunks: consume only the valid prefix of a broken
      // sequence. Restrict the first continuation to exclude overlong
      // encodings, surrogate code points and values above U+10FFFF.
      const width =
        lead < 0xc2 || lead > 0xf4 ? 0 : lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
      let scalar = lead & (0x7f >> width);
      let low = lead === 0xe0 ? 0xa0 : lead === 0xf0 ? 0x90 : 0x80;
      let high = lead === 0xed ? 0x9f : lead === 0xf4 ? 0x8f : 0xbf;
      while (i < start + width && i < bytes.length) {
        const next = bytes[i];
        if (next < low || next > high) break;
        scalar = (scalar << 6) | (next & 63);
        i++;
        low = 0x80;
        high = 0xbf;
      }

      if (i - start !== width) {
        if (invalidCount === 0 && start !== invalidUtf8) return false;
        invalidCount++;
        invalidBits |= 1 << start % 32;
      } else if (
        (lead === 0xd8 || lead === 0xe2) &&
        /\p{Bidi_Control}/u.test(String.fromCodePoint(scalar))
      ) {
        if (
          directionCount === 0 &&
          (directionControl?.index !== start ||
            directionControl.codePoint !== scalar)
        )
          return false;
        directionCount++;
        directionBits |= 1 << start % 32;
      }
    }
    // Unsigned equality also checks unused tail bits and bit 31.
    if (invalidUtf8Starts && invalidUtf8Starts[word] !== invalidBits >>> 0)
      return false;
    if (directions && directions[word] !== directionBits >>> 0) return false;
  }
  return (
    (invalidCount === 0) === (invalidUtf8 === null) &&
    (directionCount === 0) === (directionControl === null) &&
    invalidCount > 1 === (invalidUtf8Starts !== undefined) &&
    directionCount > 1 === (directions !== undefined)
  );
}

// Only the host can see the preceding byte and the byte after a final
// CR. Check what the adjusted page itself proves about those cuts.
function usablePageEdges(data: Evidence, previous: boolean, next: boolean) {
  const last = data.bytes[data.bytes.length - 1];
  return (
    data.previous === previous &&
    data.next === next &&
    typeof data.continuesPreviousLine === "boolean" &&
    (!data.continuesPreviousLine || previous) &&
    data.continuesNextLine === (next && last !== 10) &&
    typeof data.startsWithSplitCrlf === "boolean" &&
    (!data.startsWithSplitCrlf ||
      (data.continuesPreviousLine && data.bytes[0] === 10)) &&
    typeof data.endsWithSplitCrlf === "boolean" &&
    (!data.endsWithSplitCrlf || (data.continuesNextLine && last === 13))
  );
}

// The host chooses the signed page. UTF-8 alignment can shift the start
// back by up to three bytes, so check the returned interval directly.
function usablePage(
  data: Evidence,
  { index, sample }: SourceRequest,
  { bytes: size, utc }: Pick<Summary, "bytes" | "utc">,
  offset?: string,
) {
  const start = unsignedU64(data?.start);
  const limit = positiveU64(size);
  if (start === null || limit === null) return false;
  const { bytes } = data;
  if (
    !Array.isArray(bytes) ||
    !bytes.length ||
    bytes.length > sourcePageBytes + 3
  )
    return false;
  const end = start + BigInt(bytes.length);
  if (end > limit || !usablePageEdges(data, start > 0n, end < limit))
    return false;
  if (offset !== undefined) {
    const target = unsignedU64(offset);
    if (target === null || target < start || target >= end) return false;
  }
  // Clip both sample edges independently, including pages entirely
  // before or after the sample. Only a page-local distance fits Number.
  const clip = (edge: bigint) =>
    edge <= start ? 0 : edge >= end ? bytes.length : Number(edge - start);
  const first = unsignedU64(data.sampleStart);
  const after = unsignedU64(data.sampleEnd);
  if (
    first === null ||
    after === null ||
    first >= after ||
    after > limit ||
    data.selectedStart !== clip(first) ||
    data.selectedEnd !== clip(after) ||
    !usableSampleCoordinates(data, first, after) ||
    !usableSampleMinute(data, index, utc)
  )
    return false;
  for (const value of bytes) {
    if (!Number.isInteger(value) || value < 0 || value > 255) return false;
  }
  return usableTextNotices(data) && usableSpans(data, sample);
}

export async function readSource(
  args: SourceRequest,
  request: number | string,
  doc: Pick<Summary, "bytes" | "utc">,
) {
  if (typeof request === "number") {
    const evidence = await call("source_page", { ...args, page: request });
    if (!usablePage(evidence, args, doc))
      throw {
        kind: "retryable",
        message: "未能确认原文段内容，请重试。",
      } satisfies DesktopFailure;
    return { page: request, evidence };
  }
  const result = await call("source_at_byte", { ...args, offset: request });
  if (
    !Number.isSafeInteger(result?.page) ||
    !usablePage(result.evidence, args, doc, request)
  )
    throw {
      kind: "retryable",
      message: "未能确认目标字节所在的原文段，请重试。",
    } satisfies DesktopFailure;
  return result;
}
