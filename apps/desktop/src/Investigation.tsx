import { useCallback, useEffect, useState } from "react";
import {
  call,
  type Bucket,
  type Evidence,
  type Group,
  type Sample,
  type Summary,
} from "./api";

function useRead<T>(read: () => Promise<T>) {
  const [result, setResult] = useState<{
    read: typeof read;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    let current = true;
    read().then(
      (data) => {
        if (current) setResult({ read, data });
      },
      (reason) => {
        if (current) setResult({ read, error: String(reason) });
      },
    );
    return () => {
      current = false;
    };
  }, [read]);
  return result?.read === read ? result : undefined;
}
function Pager({
  page,
  total,
  size,
  change,
  label,
}: {
  page: number;
  total: number;
  size: number;
  change: (n: number) => void;
  label: string;
}) {
  return (
    <nav className="pager" aria-label={label + "分页"}>
      <span>
        {total === 0
          ? "0"
          : `${page * size + 1}–${Math.min(total, (page + 1) * size)}`}{" "}
        / {total}
      </span>
      <button
        aria-label={label + "上一页"}
        disabled={page === 0}
        onClick={() => change(page - 1)}
      >
        ‹
      </button>
      <button
        aria-label={label + "下一页"}
        disabled={(page + 1) * size >= total}
        onClick={() => change(page + 1)}
      >
        ›
      </button>
    </nav>
  );
}
const stamp = (seconds: number) =>
  new Date(seconds * 1000).toISOString().split(".")[0].replace("T", " ");
const number = (v: string) => BigInt(v).toLocaleString("zh-CN");
function LoadState({ error }: { error?: string }) {
  return (
    <p className="notice" role={error ? "alert" : "status"}>
      {error ?? "正在读取…"}
    </p>
  );
}
function TimelinePanel({
  doc,
  selected,
  select,
}: {
  doc: Summary;
  selected: number | null;
  select: (b: number | null) => void;
}) {
  const [page, setPage] = useState(0);
  const res = useRead(
    useCallback(
      () => call("timeline_page", { id: doc.id, page }),
      [doc.id, page],
    ),
  );
  const data = res?.data;
  const max = Math.max(
    1,
    ...(data?.rows ?? []).flatMap((b) => [
      Number(b.warn),
      Number(b.error),
      Number(b.patterns),
    ]),
  );
  const signal = (b: Bucket, k: "warn" | "error" | "patterns") => (
    <span className={"metric " + k}>
      <i style={{ width: `${(100 * Number(b[k])) / max}%` }} />
      {number(b[k])}
    </span>
  );
  return (
    <section className="panel timeline">
      <header>
        <div>
          <h2>事件时间线</h2>
          <p>每分钟 · {doc.utc ? "UTC" : "日志本地时间"}</p>
        </div>
        {selected !== null && (
          <button onClick={() => select(null)}>全部时间</button>
        )}
      </header>
      {data ? (
        <>
          <div className="bucket-grid column-labels">
            <span>时间桶</span>
            <span>WARN</span>
            <span>ERROR</span>
            <span>模式</span>
          </div>
          {data.rows.length === 0 && (
            <p className="notice">没有可定位到时间桶的事件。</p>
          )}
          <div className="rows">
            {data.rows.map((b) => (
              <button
                className="bucket-grid bucket"
                aria-pressed={b.start === selected}
                key={b.start}
                onClick={() => select(b.start === selected ? null : b.start)}
              >
                <time>{stamp(b.start).slice(0, -3)}</time>
                {signal(b, "warn")}
                {signal(b, "error")}
                {signal(b, "patterns")}
              </button>
            ))}
          </div>
          <Pager
            label="时间线"
            size={16}
            page={page}
            total={data.total}
            change={(p) => {
              setPage(p);
              select(null);
            }}
          />
        </>
      ) : (
        <LoadState error={res?.error} />
      )}
      <footer>
        缺失时间 {number(doc.missing)} <span>·</span> 无效时间{" "}
        {number(doc.invalid)}
      </footer>
    </section>
  );
}
function PatternPanel({
  doc,
  bucket,
  group,
  choose,
}: {
  doc: Summary;
  bucket: number | null;
  group: Group | null;
  choose: (g: Group | null) => void;
}) {
  const [page, setPage] = useState(0);
  const res = useRead(
    useCallback(
      () => call("pattern_page", { id: doc.id, bucket, page }),
      [doc.id, bucket, page],
    ),
  );
  const data = res?.data;
  return (
    <section className="panel patterns">
      <header>
        <div>
          <h2>故障模式</h2>
          <p>{bucket === null ? "整个文件" : stamp(bucket) + " 起的一分钟"}</p>
        </div>
      </header>
      {data ? (
        <>
          <div className="pattern-grid column-labels">
            <span>Logger / 代表消息</span>
            <span>{bucket === null ? "出现次数" : "桶内 / 全文件"}</span>
          </div>
          {data.rows.length === 0 && (
            <p className="notice">此范围没有符合条件的模式。</p>
          )}
          <div className="rows">
            {data.rows.map((g) => (
              <button
                key={g.index}
                aria-pressed={group?.index === g.index}
                className="pattern-grid pattern"
                onClick={() => choose(g)}
              >
                <span>
                  <strong>{g.logger}</strong>
                  <small>{g.message || "（空消息）"}</small>
                </span>
                <b>
                  {number(g.count)}
                  {bucket !== null && <small> / {number(g.global)}</small>}
                </b>
              </button>
            ))}
          </div>
          <Pager
            label="模式"
            size={20}
            total={data.total}
            page={page}
            change={(p) => {
              setPage(p);
              choose(null);
            }}
          />
        </>
      ) : (
        <LoadState error={res?.error} />
      )}
    </section>
  );
}
function bytesText(bytes: number[], hex: boolean) {
  return hex
    ? bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ")
    : new TextDecoder("utf-8", { ignoreBOM: true }).decode(
        Uint8Array.from(bytes),
      );
}
function Original({ data, hex }: { data: Evidence; hex: boolean }) {
  const { bytes, selectedStart: a, selectedEnd: b } = data;
  return (
    <pre className="source-text" tabIndex={0} aria-label="日志原文">
      {bytesText(bytes.slice(0, a), hex)}
      {hex && a > 0 && a < bytes.length ? " " : ""}
      <mark>{bytesText(bytes.slice(a, b), hex)}</mark>
      {hex && b > a && b < bytes.length ? " " : ""}
      {bytesText(bytes.slice(b), hex)}
    </pre>
  );
}
function SourcePanel({ doc, group }: { doc: Summary; group: Group }) {
  const [sample, setSample] = useState<Sample>("first"),
    [page, setPage] = useState(0),
    [hex, setHex] = useState(false);
  const res = useRead(
    useCallback(
      () =>
        call("source_page", { id: doc.id, index: group.index, sample, page }),
      [doc.id, group.index, sample, page],
    ),
  );
  const data = res?.data;
  return (
    <section className="panel evidence">
      <header>
        <div>
          <h2>原文上下文</h2>
          <p>{group.logger} · 全文件样本</p>
        </div>
        <div className="segmented" aria-label="全文件样本">
          {(["first", "last"] as const).map((s) => (
            <button
              key={s}
              aria-pressed={sample === s}
              disabled={s === "last" && group.global === "1"}
              onClick={() => {
                setSample(s);
                setPage(0);
              }}
            >
              {s === "first" ? "首个样本" : "末个样本"}
            </button>
          ))}
        </div>
      </header>
      {data ? (
        <>
          <div className="source-toolbar">
            <span>
              样本行 {data.firstLine}–{data.lastLine} · 字节 [{data.start},{" "}
              {(BigInt(data.start) + BigInt(data.bytes.length)).toString()})
            </span>
            <button aria-pressed={hex} onClick={() => setHex(!hex)}>
              十六进制
            </button>
          </div>
          <Original data={data} hex={hex} />
          <div className="source-nav">
            <button disabled={!data.previous} onClick={() => setPage(page - 1)}>
              ← 上一段
            </button>
            <button disabled={page === 0} onClick={() => setPage(0)}>
              回到样本
            </button>
            <button disabled={!data.next} onClick={() => setPage(page + 1)}>
              下一段 →
            </button>
          </div>
        </>
      ) : (
        <LoadState error={res?.error} />
      )}
    </section>
  );
}
export function Investigation({ doc }: { doc: Summary }) {
  const [bucket, setBucket] = useState<number | null>(null),
    [group, setGroup] = useState<Group | null>(null);
  return (
    <main className="workbench">
      <div className="file-heading">
        <div>
          <p className="file-kicker">当前日志</p>
          <h1>{doc.name}</h1>
        </div>
        <div className="file-meta">
          <span>
            <b>{number(doc.events)}</b> 逻辑事件
          </span>
          <span>
            <b>{doc.groups.toLocaleString("zh-CN")}</b> 个模式
          </span>
          <span>{number(doc.bytes)} 字节</span>
        </div>
      </div>
      <div className="columns">
        <TimelinePanel
          doc={doc}
          selected={bucket}
          select={(b) => {
            setBucket(b);
            setGroup(null);
          }}
        />
        <PatternPanel
          key={bucket ?? "all"}
          doc={doc}
          bucket={bucket}
          group={group}
          choose={setGroup}
        />
      </div>
      {group ? (
        <SourcePanel doc={doc} group={group} key={group.index} />
      ) : (
        <section className="panel no-source">
          <h2>原文上下文</h2>
          <p>选择一个故障模式以查看原始日志。</p>
        </section>
      )}
    </main>
  );
}
