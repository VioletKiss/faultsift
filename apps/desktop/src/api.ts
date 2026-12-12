export type Profile = "springModern" | "springClassic" | "logback" | "log4j2";
export type Sample = "first" | "last";
export type Progress = { scanned: string; total: string };
export type Summary = {
  id: string;
  name: string;
  bytes: string;
  events: string;
  groups: number;
  utc: boolean;
  missing: string;
  invalid: string;
};
export type Page<T> = { rows: T[]; total: number };
export type Bucket = {
  start: number;
  warn: string;
  error: string;
  patterns: string;
};
export type Group = {
  index: number;
  logger: string;
  message: string;
  count: string;
  global: string;
};
export type Evidence = {
  start: string;
  bytes: number[];
  selectedStart: number;
  selectedEnd: number;
  firstLine: string;
  lastLine: string;
  previous: boolean;
  next: boolean;
};

type Commands = {
  begin_open: [{ request: string }, void];
  open_progress: [{ request: string }, Progress | null];
  open_log: [{ request: string; profile: Profile }, Summary | null];
  cancel_open: [{ request: string }, void];
  close_log: [{ id: string }, void];
  timeline_page: [{ id: string; page: number }, Page<Bucket>];
  pattern_page: [
    { id: string; bucket: number | null; page: number },
    Page<Group>,
  ];
  source_page: [
    { id: string; index: number; sample: Sample; page: number },
    Evidence,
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
    return Promise.reject(new Error("请从 FaultSift 桌面应用打开本地日志。"));
  return host.core.invoke<Commands[K][1]>(name, args);
}
