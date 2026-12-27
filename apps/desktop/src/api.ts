export type Profile = "springModern" | "springClassic" | "logback" | "log4j2";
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

export function positiveU64(input: unknown): bigint | null {
  if (typeof input !== "string" || !/^[1-9][0-9]{0,19}$/.test(input))
    return null;
  const value = BigInt(input);
  return value <= 0xffff_ffff_ffff_ffffn ? value : null;
}

// A recovered publication must advance the host's checked u64 sequence.
export function isNewerSession(id: unknown, previousId?: string): id is string {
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

function usableGroup(row: Group) {
  const count = positiveU64(row?.count);
  const global = positiveU64(row?.global);
  return (
    count !== null &&
    global !== null &&
    count <= global &&
    groupIndex(row.index) &&
    typeof row.logger === "string" &&
    typeof row.message === "string" &&
    (row.firstMinute === null ||
      (Number.isSafeInteger(row.firstMinute) &&
        Number.isFinite(new Date(row.firstMinute * 1000).getTime()))) &&
    (!row.exception?.primary ||
      typeof row.exception.primary.name === "string") &&
    (!row.exception?.cause || typeof row.exception.cause.name === "string")
  );
}

function usablePatterns(
  data: Commands["pattern_page"][1],
  { page, bucket }: Commands["pattern_page"][0],
  leader: FrequentPattern | null,
) {
  if (!boundedPage(data, page, patternPageSize, patternLimit)) return false;
  const { rows, total } = data;
  const start = page * patternPageSize;
  const end = Math.min(total, start + patternPageSize);

  // Only the whole-file page uses global identifiers as row positions.
  // A minute contains a sparse subsequence of those identifiers.
  let previous = -1;
  for (const row of rows) {
    if (!usableGroup(row) || row.index <= previous) return false;
    if (bucket === null && (row.index < start || row.index >= end))
      return false;
    previous = row.index;
  }
  if (leader == null) return true;
  if (
    total < 2 ||
    !groupIndex(leader.index) ||
    !Number.isSafeInteger(leader.page) ||
    leader.page < 0 ||
    leader.page * patternPageSize >= total ||
    typeof leader.tied !== "boolean" ||
    (positiveU64(leader.count) ?? 0n) < 2n
  )
    return false;
  const row = rows.find((item) => item.index === leader.index);
  if (page !== leader.page) return !row;
  return (
    row?.count === leader.count &&
    (bucket !== null || row.global === leader.count)
  );
}

export async function readPatternPage(
  args: Commands["pattern_page"][0],
  globalLeader: FrequentPattern | null,
  jump: { leader: FrequentPattern; total: number } | null,
) {
  const data = await call("pattern_page", args);
  const leader = args.bucket === null ? globalLeader : data?.mostFrequent;
  // The destination must still describe the action the user chose, even
  // when a retry returns a different but internally consistent minute page.
  if (
    !usablePatterns(data, args, leader) ||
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

export async function readTimelinePage(args: Commands["timeline_page"][0]) {
  const data = await call("timeline_page", args);
  if (!boundedPage(data, args.page, timelinePageSize, 100_000))
    throw timelinePageFailure;
  if (args.page === 0 && data.rows[0]?.previous != null)
    throw timelinePageFailure;
  let prior: number | null = null;
  for (const row of data.rows) {
    if (!usableBucket(row, prior)) throw timelinePageFailure;
    prior = row.start;
  }
  return data;
}

// The host chooses the signed page. UTF-8 alignment can shift the start
// back by up to three bytes, so check the returned interval directly.
function usablePage(data: Evidence, size: string, offset?: string) {
  const start = unsignedU64(data?.start);
  const limit = positiveU64(size);
  if (start === null || limit === null) return false;
  const { bytes, invalidUtf8 } = data;
  if (!Array.isArray(bytes) || !bytes.length || bytes.length > 8192 + 3)
    return false;
  const end = start + BigInt(bytes.length);
  if (end > limit) return false;
  if (offset !== undefined) {
    const target = unsignedU64(offset);
    if (target === null || target < start || target >= end) return false;
  }
  // Rendering also consumes both sample edges, at most two exception
  // spans (primary and cause), and the first invalid byte directly.
  const first = unsignedU64(data.sampleStart);
  const after = unsignedU64(data.sampleEnd);
  if (
    first === null ||
    after === null ||
    first >= after ||
    after > limit ||
    !Array.isArray(data.classSpans) ||
    data.classSpans.length > 2 ||
    data.classSpans.some((span) => !span) ||
    (invalidUtf8 !== null &&
      (!Number.isInteger(invalidUtf8) ||
        invalidUtf8 < 0 ||
        invalidUtf8 >= bytes.length))
  )
    return false;
  for (const value of bytes) {
    if (!Number.isInteger(value) || value < 0 || value > 255) return false;
  }
  return true;
}

export async function readSource(
  args: Omit<Commands["source_page"][0], "page">,
  request: number | string,
  size: string,
) {
  if (typeof request === "number") {
    const evidence = await call("source_page", { ...args, page: request });
    if (!usablePage(evidence, size))
      throw {
        kind: "retryable",
        message: "未能确认原文段内容，请重试。",
      } satisfies DesktopFailure;
    return { page: request, evidence };
  }
  const result = await call("source_at_byte", { ...args, offset: request });
  if (
    !Number.isSafeInteger(result?.page) ||
    !usablePage(result.evidence, size, request)
  )
    throw {
      kind: "retryable",
      message: "未能确认目标字节所在的原文段，请重试。",
    } satisfies DesktopFailure;
  return result;
}
