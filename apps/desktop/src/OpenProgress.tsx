import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { call, desktopFailure, positiveU64, type Progress } from "./api";
import { progressFilename } from "./direction";
import { preventRepeatedEnter } from "./useNavigationInput";

const pollMs = 200;

type Reading = { scanned: bigint; total: bigint; filename: string };

function byteCount(value: unknown) {
  return value === "0" ? 0n : positiveU64(value);
}

function readProgress(
  previous: Reading | null,
  next: Progress,
): Reading | null {
  const scanned = byteCount(next.scanned);
  const total = byteCount(next.total);
  // A single worker advances through one snapshot of fixed length.
  if (
    scanned === null ||
    total === null ||
    scanned > total ||
    (previous && (total !== previous.total || scanned < previous.scanned))
  )
    return previous;

  const filename =
    previous?.filename ||
    (typeof next.name === "string" ? progressFilename(next.name) : "");
  if (previous?.scanned === scanned && previous.filename === filename)
    return previous;
  return { scanned, total, filename };
}

function localKey(event: KeyboardEvent) {
  return (
    !event.defaultPrevented &&
    !event.nativeEvent.isComposing &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey
  );
}

function PendingName({ name }: { name: string }) {
  const label = useRef<HTMLElement>(null);
  const [clipped, setClipped] = useState(false);

  // The available width changes with the phase and exact byte counts.
  // Observe the label itself so unchanged samples do not force layout.
  useLayoutEffect(() => {
    const el = label.current!;
    const measure = () => setClipped(el.scrollWidth > el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [name]);

  return (
    <bdi
      ref={label}
      className="pending-name"
      title={name}
      tabIndex={clipped ? 0 : -1}
      role={clipped ? "group" : undefined}
      aria-label={clipped ? name : undefined}
      aria-keyshortcuts={clipped ? "ArrowLeft ArrowRight Home End" : undefined}
      onBlur={(event) => {
        event.currentTarget.scrollLeft = 0;
      }}
      onKeyDown={(event) => {
        if (!clipped || event.shiftKey || !localKey(event)) return;
        const el = event.currentTarget;
        switch (event.key) {
          case "Home":
            el.scrollLeft = 0;
            break;
          case "End":
            el.scrollLeft =
              getComputedStyle(el).direction === "rtl"
                ? -el.scrollWidth
                : el.scrollWidth;
            break;
          case "ArrowLeft":
          case "ArrowRight":
            el.scrollLeft +=
              (event.key === "ArrowLeft" ? -1 : 1) *
              Math.ceil(el.clientWidth / 2);
            break;
          default:
            return;
        }
        event.preventDefault();
      }}
    >
      {name}
    </bdi>
  );
}

// A keyed instance lives exactly as long as its registered open request.
export function OpenProgress({
  request,
  onCancelFailure,
  replacing,
  cancelButton,
}: {
  request: string;
  onCancelFailure?: () => void;
  replacing: boolean;
  cancelButton: RefObject<HTMLButtonElement | null>;
}) {
  const [sample, setSample] = useState<Reading | null>(null);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const cancelPending = useRef(false);

  useLayoutEffect(() => {
    // The replacement button is already in view. Native focus scrolling
    // would move the retained evidence when cancellation fails.
    if (!error) return;
    const focused = document.activeElement;
    if (
      focused === document.body ||
      cancelButton.current?.parentElement?.contains(focused)
    )
      onCancelFailure?.();
    if (focused === document.body)
      cancelButton.current?.focus({ preventScroll: replacing });
  }, [error, cancelButton, replacing, onCancelFailure]);

  useEffect(() => {
    let disposed = false;
    let current: Reading | null = null;
    let timer: number;
    async function poll() {
      if (!cancelPending.current) {
        try {
          const next = await call("open_progress", {
            request,
            includeName: !current?.filename,
          });
          if (next && !disposed && !cancelPending.current) {
            const reading = readProgress(current, next);
            if (reading !== current) {
              current = reading;
              setSample(reading);
            }
          }
        } catch {
          // Sampling is best effort. Only open_log can settle the request.
        }
      }
      if (!disposed) timer = window.setTimeout(poll, pollMs);
    }
    timer = window.setTimeout(poll, pollMs);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [request]);

  async function cancel() {
    if (cancelPending.current) return;
    cancelPending.current = true;
    setStopping(true);
    setError("");
    try {
      const reply: unknown = await call("cancel_open", { request });
      // Only unit acknowledges the request. The worker still owns the
      // outcome even if the bridge returns an unexpected payload.
      if (reply === null || reply === undefined) return;
      setError("未能确认取消请求，可重试。");
    } catch (e) {
      setError(`取消失败，可重试。${desktopFailure(e).message}`);
    }
    cancelPending.current = false;
    setStopping(false);
  }

  // Native Tab can scroll the document behind a sticky banner. Only
  // handle movement between its two controls, never Tab out of it.
  function tabWithinBanner(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || !localKey(event)) return;
    const label =
      event.currentTarget.querySelector<HTMLElement>(".pending-name");
    const button = cancelButton.current;
    if (!label || !button || button.disabled) return;
    if (event.shiftKey) {
      if (event.target !== button || label.tabIndex < 0) return;
    } else if (event.target !== label) return;
    event.preventDefault();
    (event.shiftKey ? label : button).focus({ preventScroll: true });
  }

  const { scanned = 0n, total = 0n, filename } = sample ?? {};
  const percent = total ? Number((scanned * 1000n) / total) / 10 : null;
  const phase = stopping
    ? "正在取消，等待分析停止…"
    : !sample
      ? "正在准备打开日志…"
      : scanned === total
        ? "正在整理分析结果…"
        : "正在扫描日志";
  const feedback = (
    <>
      <div
        className="banner open-progress"
        role="status"
        onKeyDown={replacing ? tabWithinBanner : undefined}
      >
        <div className="scan">
          <div className="scan-label">
            <div className="scan-heading">
              <strong>
                {replacing && "新文件 · "}
                {phase}
              </strong>
              {filename && <PendingName name={filename} />}
            </div>
            {sample && (
              <span aria-live="off">
                已扫描 {scanned.toLocaleString("zh-CN")} /{" "}
                {total.toLocaleString("zh-CN")} 字节
                {percent !== null && <b>{percent.toFixed(1)}%</b>}
              </span>
            )}
          </div>
          {percent !== null && (
            <progress aria-label="日志扫描进度" value={percent} max={100} />
          )}
        </div>
        <button
          ref={cancelButton}
          disabled={stopping}
          onKeyDown={preventRepeatedEnter}
          onClick={cancel}
        >
          {stopping ? "取消中…" : "取消"}
        </button>
      </div>
      {error && (
        <p role="alert" className="banner error">
          {error}
        </p>
      )}
    </>
  );
  return replacing ? (
    <div className="replacement-progress">{feedback}</div>
  ) : (
    feedback
  );
}
