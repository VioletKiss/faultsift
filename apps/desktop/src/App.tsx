import {
  type MouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  call,
  type DesktopFailure,
  desktopFailure,
  isDesktopFailure,
  type Profile,
  stalePublicationId,
  type Summary,
  usableSummary,
} from "./api";
import { Investigation, replacementReadout } from "./Investigation";
import { OpenProgress } from "./OpenProgress";
import { preventRepeatedEnter } from "./useNavigationInput";
import "./App.css";

const profileLabels: Record<Profile, string> = {
  springModern: "Spring Boot Modern",
  springClassic: "Spring Boot Classic",
  logback: "Logback",
  log4j2: "Log4j2",
};

// Static examples of FaultSift's supported layouts. Preserve the level padding.
const springSpacing =
  "WARN 前有两个空格。Logger 列用空格向右补齐至 40 个 ASCII 字节。";
const threadSpacing = "线程名在级别前，WARN 后有两个空格。";
const profileExamples: Record<Profile, { line: string; hint: string }> = {
  springModern: {
    line: "2026-09-03T10:15:20.123Z  WARN [ctx] 1 --- [app] [main] com.example.orders.PaymentTimeoutHandler : timeout",
    hint:
      "时间戳含 T 和时区标记，级别后有 [上下文]，进程号和 --- 后有 [应用] [线程]。" +
      springSpacing,
  },
  springClassic: {
    line: "2026-09-03 10:15:20.123  WARN 1 --- [main] com.example.orders.PaymentTimeoutHandler : timeout",
    hint:
      "日期和时间用空格隔开，不带时区。级别后是进程号，--- 后只有 [线程]。" +
      springSpacing,
  },
  logback: {
    line: "2026-09-03 10:15:20,123 [main] WARN  Pay - timeout",
    hint: "秒和毫秒之间用逗号，如 20,123。" + threadSpacing,
  },
  log4j2: {
    line: "2026-09-03 10:15:20.123 [main] WARN  Pay - timeout",
    hint: "秒和毫秒之间用小数点，如 20.123。" + threadSpacing,
  },
};

const releaseLabels = {
  retained: {
    title: "新日志未打开",
    message: "原文件可能仍被占用。可关闭原文件，或重新选择日志。",
    action: "关闭原文件",
  },
  unconfirmed: {
    title: "无法确认关闭结果",
    message:
      "文件可能仍被占用。请重试关闭，或重新选择日志。若仍失败，请重启应用。",
    action: "重试关闭",
  },
  changed: {
    title: "无法继续使用当前日志",
    message: "日志已变化或无法验证。请关闭失效文件，或重新选择日志。",
    action: "关闭失效文件",
  },
};
type Retired = { id: string; release: keyof typeof releaseLabels };
type Session = Summary | Retired | null;
type Confirmation = { request: string; previous: Retired | null };

async function closeSession(
  id: string,
): Promise<"closed" | "unknown" | DesktopFailure> {
  // Closing the same ID again is safe. If the first call took effect, the
  // host will reject the confirmation with sessionExpired.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply: unknown = await call("close_log", { id });
      if (reply === null || reply === undefined) return "closed";
    } catch (error) {
      if (!isDesktopFailure(error)) continue;
      if (error.kind === "sessionExpired") return "closed";
      // A refusal on confirmation cannot settle the original request.
      if (attempt === 0) return error;
    }
  }
  return "unknown";
}

function restoreOrigin(origin: HTMLElement | null, preventScroll?: boolean) {
  if (origin === document.activeElement) return;
  if (!(origin instanceof HTMLInputElement)) {
    origin?.focus({ preventScroll });
    return;
  }
  // Navigation fields select all on focus. Read the live range just before
  // returning so a newer edit made during the open also survives.
  const {
    selectionStart: start,
    selectionEnd: end,
    selectionDirection,
  } = origin;
  origin.focus({ preventScroll });
  if (document.activeElement === origin && start !== null && end !== null)
    origin.setSelectionRange(start, end, selectionDirection ?? undefined);
}

export default function App() {
  const [profile, setProfile] = useState<Profile>("springModern");
  const [session, setSession] = useState<Session>(null),
    [operation, setOperation] = useState<"open" | "confirm" | "close" | null>(
      null,
    ),
    [registered, setRegistered] = useState<{
      request: string;
      readout: ReturnType<typeof replacementReadout>;
    } | null>(null),
    [error, setError] = useState<{
      operation: "open" | "close" | "unconfirmed";
      message: string;
      retry?: Confirmation;
    } | null>(null);
  const doc = session && "release" in session ? null : session;
  const release =
    session && "release" in session ? releaseLabels[session.release] : null;
  const busy = operation !== null;
  const closingDocument = operation === "close" && doc !== null;
  const settling = operation === "confirm" || closingDocument;
  const active = useRef(false);
  const [owner] = useState(() => crypto.randomUUID());
  const attempt = useRef(0n);
  // Closing or retiring a session clears the reader, but the host's IDs
  // keep increasing. Only the live predecessor belongs in recover_open.
  const lastPublicationId = useRef<string | undefined>(undefined);
  const openButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const dismissButton = useRef<HTMLButtonElement>(null);
  const fileStatus = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const previousSession = useRef(session);
  const restored = useRef(false);
  const opening = useRef<{
    origin: HTMLElement | null;
    initial: Element | null;
    progressShown?: boolean;
    preserveScroll?: boolean;
    cancelReadout?: ReturnType<typeof replacementReadout>;
  } | null>(null);
  const fitOnCancelFailure = useCallback(() => {
    (opening.current?.cancelReadout ?? registered?.readout)?.fit();
  }, [registered]);
  useLayoutEffect(() => {
    const start = opening.current;
    const focused = document.activeElement;
    if (busy) {
      if (settling) {
        if (doc) fileStatus.current?.focus({ preventScroll: true });
        return;
      }
      if (registered && start) start.progressShown = true;
      if (
        registered &&
        start &&
        (focused === document.body || focused === start.initial)
      ) {
        const { readout } = registered;
        const button = cancelButton.current;
        const banner = button?.parentElement;
        readout?.fit();
        button?.focus({ preventScroll: doc !== null });
        return () => {
          const active = document.activeElement;
          start.preserveScroll = readout?.restore(
            active === document.body || !!banner?.contains(active),
          );
        };
      }
      return;
    }
    opening.current = null;
    if (previousSession.current !== session) {
      previousSession.current = session;
      if (error?.operation !== "unconfirmed")
        (doc ? title : session ? closeButton : openButton).current?.focus();
    } else if (start && doc && error?.operation === "open") {
      const dismiss = dismissButton.current;
      const alert = dismiss?.parentElement;
      // The user can resume editing while a replacement scans. Even a
      // momentary focus transfer would reselect the whole draft on return.
      if (
        start.progressShown &&
        alert &&
        focused instanceof HTMLInputElement &&
        focused.type === "text" &&
        !focused.readOnly &&
        !focused.disabled &&
        alert.parentElement?.contains(focused)
      ) {
        alert.dataset.editing = "";
        focused.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      } else dismiss?.focus();
    } else if (
      start &&
      !error &&
      (focused === document.body || focused === start.initial)
    ) {
      // The picker or worker was cancelled. The original control may have
      // disappeared while a page loaded or the old session became stale.
      restoreOrigin(start.origin, start.preserveScroll);
      if (document.activeElement === document.body) openButton.current?.focus();
      restored.current = document.activeElement !== focused;
    }
  }, [busy, settling, registered, doc, session, error]);
  const confirmOpen = useCallback(async (pending: Confirmation) => {
    setOperation("confirm");
    const { request, previous } = pending;
    let retry = false;
    try {
      const next = await call("recover_open", {
        request,
        previousId: previous?.id ?? null,
      });
      if (next === null) return "unchanged";
      if (usableSummary(next, lastPublicationId.current)) {
        lastPublicationId.current = next.id;
        setSession(next);
        return "opened";
      }
    } catch (error) {
      if (isDesktopFailure(error)) {
        const id = stalePublicationId(error, lastPublicationId.current);
        if (id) {
          lastPublicationId.current = id;
          setSession({ id, release: "changed" });
          return "changed";
        }
      } else retry = true;
    }
    setSession(null);
    setError({
      operation: "unconfirmed",
      message: retry
        ? "可重新确认，无需再次扫描。也可重新选择日志。若文件仍被占用，请重启应用。"
        : "请重新选择日志。若文件仍被占用，请重启应用。",
      retry: retry ? pending : undefined,
    });
    return "unknown";
  }, []);
  const retryConfirmation = async () => {
    const pending = error?.retry;
    if (!pending || active.current) return;
    active.current = true;
    setError(null);
    try {
      if ((await confirmOpen(pending)) === "unchanged") {
        // A matching predecessor ID is enough to close it. It does not
        // establish freshness or restore the retired reader.
        if (pending.previous) setSession(pending.previous);
        else
          setError({
            operation: "open",
            message: "这次没有打开日志，请重新选择日志。",
          });
      }
    } finally {
      active.current = false;
      setOperation(null);
    }
  };
  const open = useCallback(
    async (event?: MouseEvent<HTMLButtonElement>) => {
      if (active.current) return;
      // A rejected call may have registered with the host before its reply was lost.
      const request = `${owner}:${++attempt.current}`;
      const initial = document.activeElement;
      opening.current = {
        initial,
        origin:
          event?.currentTarget ??
          (initial instanceof HTMLElement ? initial : null),
      };
      active.current = true;
      setOperation("open");
      setError(null);
      let registeredWithHost = false;
      try {
        await call("begin_open", { request });
        setRegistered({
          request,
          readout: event ? undefined : replacementReadout(initial),
        });
        registeredWithHost = true;
        const next = await call("open_log", { request, profile });
        if (next === null) return;
        // An unusable reply can still follow a successful host publication.
        if (!usableSummary(next, lastPublicationId.current))
          throw new Error("Invalid open_log summary");
        lastPublicationId.current = next.id;
        setSession(next);
      } catch (e) {
        if (registeredWithHost && !isDesktopFailure(e)) {
          // The host may have replaced the document before losing the reply.
          const previous: Retired | null =
            session &&
            ("release" in session
              ? session
              : { id: session.id, release: "retained" });
          if ((await confirmOpen({ request, previous })) !== "unchanged")
            return;
        }
        setError({ operation: "open", message: desktopFailure(e).message });
      } finally {
        active.current = false;
        setOperation(null);
        setRegistered(null);
      }
    },
    [owner, profile, session, confirmOpen],
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.shiftKey ||
        e.ctrlKey === e.metaKey ||
        e.key.toLowerCase() !== "o"
      )
        return;
      e.preventDefault();
      if (!e.repeat) void open();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  const close = async () => {
    if (!session || active.current) return;
    active.current = true;
    setOperation("close");
    setError(null);
    try {
      const result = await closeSession(session.id);
      if (result === "closed") setSession(null);
      else if (result === "unknown" || !doc)
        setSession({ id: session.id, release: "unconfirmed" });
      else setError({ operation: "close", message: result.message });
    } finally {
      active.current = false;
      setOperation(null);
    }
  };
  const fileError = error
    ? (resume?: () => void) => (
        <div role="alert" className="banner error">
          <div>
            <strong>
              {error.operation === "close"
                ? "关闭文件失败"
                : error.operation === "unconfirmed"
                  ? "无法确认打开结果"
                  : doc
                    ? "打开日志失败，未切换文件"
                    : "打开日志失败"}
            </strong>
            <p>{error.message}</p>
          </div>
          <button
            ref={dismissButton}
            autoFocus={!doc || error.operation !== "open"}
            onKeyDown={preventRepeatedEnter}
            onClick={() => {
              setError(null);
              const trigger =
                error.operation === "close" ? closeButton : openButton;
              trigger.current?.focus();
            }}
          >
            关闭提示
          </button>
          {error.retry && (
            <button
              onKeyDown={preventRepeatedEnter}
              onClick={retryConfirmation}
            >
              重新确认
            </button>
          )}
          {error.operation === "open" && resume && (
            <button
              onKeyDown={preventRepeatedEnter}
              onClick={() => {
                resume();
                setError(null);
              }}
            >
              返回原文
            </button>
          )}
        </div>
      )
    : undefined;
  const profileExample = (
    <details className="profile-example">
      <summary onKeyDown={preventRepeatedEnter}>
        {doc && "下次打开 · "}
        {profileLabels[profile]} 格式示例
      </summary>
      <code>{profileExamples[profile].line}</code>
      <p>{profileExamples[profile].hint}</p>
    </details>
  );
  const controls = (
    <div className="open-controls">
      <label>
        {doc ? "下次打开的日志格式" : "日志格式"}
        <select
          value={profile}
          disabled={busy}
          onChange={(e) => setProfile(e.target.value as Profile)}
        >
          {Object.entries(profileLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button
        className="primary"
        ref={openButton}
        onKeyDown={preventRepeatedEnter}
        onClick={open}
        disabled={busy}
      >
        打开日志<span aria-hidden="true">↗</span>
      </button>
    </div>
  );
  return (
    <div
      className="app"
      onFocusCapture={(event) => {
        restored.current = false;
        // Keep the alert in place through a pointer press on either action.
        const alert = dismissButton.current?.parentElement;
        if (alert && !alert.contains(event.target))
          delete alert.dataset.editing;
        const start = opening.current;
        const cancel = cancelButton.current;
        if (!start || !cancel) return;
        // A direct handoff can follow a new jump in the retained log.
        // The original pair already owns its pre-scan restoration.
        if (!cancel.parentElement?.contains(event.target))
          start.cancelReadout = undefined;
        else if (
          document.activeElement === cancel &&
          event.relatedTarget instanceof HTMLPreElement &&
          !registered?.readout?.current()
        )
          start.cancelReadout = replacementReadout(
            event.relatedTarget,
            "cancel",
          );
      }}
      onKeyDownCapture={(event) => {
        // Ctrl+O can return to any button or form while Cancel's Enter
        // is still down. A new press or a focus change resumes normal paging.
        if (!restored.current || event.key !== "Enter") return;
        if (event.repeat) preventRepeatedEnter(event);
        else restored.current = false;
      }}
    >
      <header className="topbar">
        <div className="identity">
          <span className="brand-icon" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          FaultSift
        </div>
        {doc ? (
          <div className="actions">
            {controls}
            <button
              ref={closeButton}
              onKeyDown={preventRepeatedEnter}
              onClick={close}
              disabled={busy}
            >
              {operation === "close" ? "正在关闭…" : "关闭文件"}
            </button>
          </div>
        ) : (
          <span className="workspace-name">本地日志工作台</span>
        )}
      </header>
      {settling ? (
        <div className={doc ? "replacement-progress" : undefined}>
          <div
            ref={fileStatus}
            role="status"
            tabIndex={doc ? -1 : undefined}
            className="banner open-progress"
          >
            <strong>
              {closingDocument ? "正在关闭文件…" : "正在确认打开结果…"}
            </strong>
            {doc && !closingDocument && <span>确认期间已暂时隐藏原日志。</span>}
          </div>
        </div>
      ) : (
        registered && (
          <OpenProgress
            key={registered.request}
            request={registered.request}
            onCancelFailure={fitOnCancelFailure}
            replacing={doc !== null}
            cancelButton={cancelButton}
          />
        )
      )}
      {!doc && fileError?.()}
      {release && (
        <div role="alert" className="banner error">
          <div>
            <strong>{release.title}</strong>
            <p>{release.message}</p>
          </div>
          <button
            ref={closeButton}
            onKeyDown={preventRepeatedEnter}
            onClick={close}
            disabled={busy}
          >
            {operation === "close" ? "正在关闭…" : release.action}
          </button>
        </div>
      )}
      {doc ? (
        <Investigation
          doc={doc}
          key={doc.id}
          title={title}
          open={open}
          busy={busy}
          paused={settling}
          fileError={fileError}
          profileExample={profileExample}
          profileInfo={
            <p className="profile-info" aria-live="polite" aria-atomic="true">
              <span className="current-profile">
                当前格式 {profileLabels[doc.profile]}
              </span>
              {profile !== doc.profile && (
                <span className="next-profile">
                  下次打开 {profileLabels[profile]}
                </span>
              )}
            </p>
          }
        />
      ) : (
        <main className="landing">
          <section className="open-card">
            <div className="file-symbol" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
            <h1>打开日志</h1>
            <p>选择 Java 日志格式，在本机分析时间线、故障模式与原文。</p>
            {controls}
            <div className="open-help">
              {profileExample}
              <div className="shortcut">
                <kbd>Ctrl</kbd> + <kbd>O</kbd>
                <span>打开本地文件</span>
              </div>
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
