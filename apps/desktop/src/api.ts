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
type FrequentPattern = {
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

function byteOffset(value: unknown) {
  return value === "0" ? 0n : positiveU64(value);
}

// The host chooses the signed page. UTF-8 alignment can shift the start
// back by up to three bytes, so check the returned interval directly.
function usablePage(data: Evidence, size: string, offset?: string) {
  const start = byteOffset(data?.start);
  const limit = positiveU64(size);
  if (start === null || limit === null) return false;
  const { bytes, invalidUtf8 } = data;
  if (!Array.isArray(bytes) || !bytes.length || bytes.length > 8192 + 3)
    return false;
  const end = start + BigInt(bytes.length);
  if (end > limit) return false;
  if (offset !== undefined) {
    const target = byteOffset(offset);
    if (target === null || target < start || target >= end) return false;
  }
  // Rendering also consumes both sample edges, at most two exception
  // spans (primary and cause), and the first invalid byte directly.
  const first = byteOffset(data.sampleStart);
  const after = byteOffset(data.sampleEnd);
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
