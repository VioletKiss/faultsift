import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { call, desktopFailure, type Progress } from "./api";
import { progressFilename } from "./direction";
import { preventRepeatedEnter } from "./useNavigationInput";

const pollMs = 200;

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
  const [sample, setSample] = useState<Progress | null>(null);
  const [filename, setFilename] = useState("");
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const cancelPending = useRef(false);

  useLayoutEffect(() => {
    // The replacement button is already in view. Native focus scrolling
    // would move the retained evidence when cancellation fails.
    if (!error) return;
    const focused = document.activeElement;
    if (focused === cancelButton.current || focused === document.body)
      onCancelFailure?.();
    if (focused === document.body)
      cancelButton.current?.focus({ preventScroll: replacing });
  }, [error, cancelButton, replacing, onCancelFailure]);

  useEffect(() => {
    let disposed = false;
    let includeName = true;
    let timer: number;
    async function poll() {
      if (!cancelPending.current) {
        try {
          const next = await call("open_progress", { request, includeName });
          if (next && !disposed && !cancelPending.current) {
            if (includeName && next.name) {
              setFilename(progressFilename(next.name));
              includeName = false;
            }
            setSample(next);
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
      await call("cancel_open", { request });
    } catch (e) {
      cancelPending.current = false;
      setStopping(false);
      setError(desktopFailure(e).message);
    }
  }

  const scanned = BigInt(sample?.scanned ?? 0);
  const total = BigInt(sample?.total ?? 0);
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
      <div className="banner open-progress" role="status">
        <div className="scan">
          <div className="scan-label">
            <div className="scan-heading">
              <strong>
                {replacing && "新文件 · "}
                {phase}
              </strong>
              {filename && (
                <bdi className="pending-name" title={filename}>
                  {filename}
                </bdi>
              )}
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
          取消失败，可重试。{error}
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
