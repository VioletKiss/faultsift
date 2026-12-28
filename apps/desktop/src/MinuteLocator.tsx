import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import {
  desktopFailure,
  readMinuteLookup,
  type DesktopFailure,
  type MinuteLookup,
  type MinutePosition,
} from "./api";
import { parseMinute, stamp } from "./minute";
import {
  preventRepeatedEnter,
  revealNavigationFeedback,
  useNavigationInput,
} from "./useNavigationInput";
import { inViewport } from "./viewport";

type Feedback =
  | { kind: "invalid" | "loading" }
  | { kind: "gap"; options: MinuteLookup }
  | { kind: "failed"; error: DesktopFailure };

export function MinuteLocator({
  id,
  total,
  utc,
  selected,
  reservedHeight,
  locate,
  invalidate,
}: {
  id: string;
  total: number | undefined;
  utc: boolean;
  selected: number | null;
  reservedHeight?: number;
  locate: (target: MinutePosition, reveal: boolean) => void;
  invalidate: (error: DesktopFailure) => void;
}) {
  const axis = utc ? "UTC" : "日志本地时间";
  const initial = selected === null ? "" : stamp(selected).slice(0, -3);
  const [draft, setDraft] = useState(initial);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [blurHeight, setBlurHeight] = useState<number>();
  useLayoutEffect(() => {
    if (blurHeight === undefined) return;
    const release = () => setBlurHeight(undefined);
    window.addEventListener("resize", release);
    return () => window.removeEventListener("resize", release);
  }, [blurHeight]);
  const pending = useRef<object | null>(null);
  const { input, revealError } = useNavigationInput(
    useCallback(() => {
      pending.current = null;
      setDraft("");
      setFeedback({ kind: "invalid" });
    }, []),
  );
  const errorId = useId();
  const response = useRef<HTMLDivElement>(null);
  const lookupScroll = useRef(0);
  useLayoutEffect(() => {
    // A lookup may reveal its loading state first. Respect scrolling
    // since that adjustment when the taller result arrives.
    if (
      !input.current ||
      !response.current ||
      window.scrollY !== lookupScroll.current
    )
      return;
    revealNavigationFeedback(input.current, response.current);
    lookupScroll.current = window.scrollY;
  }, [feedback, input]);

  // The parent remounts this form whenever the timeline scope changes.
  useLayoutEffect(
    () => () => {
      pending.current = null;
    },
    [],
  );

  function reset(value: string) {
    pending.current = null;
    setFeedback(null);
    setDraft(value);
  }

  function navigate(target: MinutePosition, reveal = true) {
    reset(stamp(target.start).slice(0, -3));
    locate(target, reveal);
  }

  async function submit() {
    if (total === undefined || pending.current) return;
    input.current?.focus({ preventScroll: true });
    const start = parseMinute(draft);
    if (start === null) {
      setFeedback({ kind: "invalid" });
      input.current?.select();
      revealError();
      return;
    }
    const ticket = {};
    pending.current = ticket;
    lookupScroll.current = window.scrollY;
    setFeedback({ kind: "loading" });
    try {
      const result = await readMinuteLookup({ id, start }, total);
      if (pending.current !== ticket) return;
      pending.current = null;
      if (result.exact) {
        // The loading notice can move the window too. Compare against
        // its settled position and allow even a partially visible field.
        const reveal =
          window.scrollY === lookupScroll.current || inViewport(input.current);
        navigate(result.exact, reveal);
      } else setFeedback({ kind: "gap", options: result });
    } catch (reason) {
      if (pending.current !== ticket) return;
      pending.current = null;
      const error = desktopFailure(reason);
      if (error.kind === "fileChanged" || error.kind === "sessionExpired")
        invalidate(error);
      else setFeedback({ kind: "failed", error });
    }
  }

  function option(label: string, target: MinutePosition | null) {
    if (!target) return null;
    return (
      <button type="button" onClick={() => navigate(target)}>
        {label} <time>{stamp(target.start).slice(0, -3)}</time>
      </button>
    );
  }

  return (
    <form
      className="minute-locator"
      style={{ minHeight: blurHeight ?? reservedHeight }}
      onFocus={() => setBlurHeight(undefined)}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onBlur={(event) => {
        if (
          pending.current &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          // Pressing even a non-focusable label can blur the input before
          // click. Keep the workbench still while retiring the lookup.
          if (
            event.relatedTarget?.classList.contains("bucket") ||
            event.currentTarget.closest("main")?.matches(":active")
          )
            setBlurHeight(event.currentTarget.getBoundingClientRect().height);
          reset(draft);
        }
      }}
      onKeyDown={(event) => {
        preventRepeatedEnter(event);
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          reset(initial);
          input.current?.focus();
          input.current?.select();
        }
      }}
    >
      <span>{axis}</span>
      <input
        ref={input}
        disabled={total === undefined}
        aria-label={`定位分钟（${axis}）`}
        aria-invalid={feedback?.kind === "invalid"}
        aria-describedby={feedback?.kind === "invalid" ? errorId : undefined}
        placeholder="YYYY-MM-DD HH:mm"
        autoComplete="off"
        spellCheck={false}
        maxLength={24}
        value={draft}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => reset(event.currentTarget.value)}
      />
      <button
        type="submit"
        disabled={total === undefined}
        aria-disabled={total === undefined || feedback?.kind === "loading"}
      >
        定位
      </button>
      {feedback?.kind === "invalid" && (
        <p role="alert" id={errorId}>
          请输入有效的分钟，格式为 YYYY-MM-DD HH:mm
        </p>
      )}
      {feedback?.kind === "loading" && (
        <div ref={response} role="status">
          正在定位分钟…
        </div>
      )}
      {feedback?.kind === "failed" && (
        <div ref={response} role="alert">
          {feedback.error.message}
          {feedback.error.kind === "retryable" && (
            <button type="button" onClick={() => void submit()}>
              重试定位分钟
            </button>
          )}
        </div>
      )}
      {feedback?.kind === "gap" && (
        <div className="minute-options" ref={response}>
          <p role="status">该分钟没有时间线记录</p>
          {option("前一个", feedback.options.previous)}
          {option("后一个", feedback.options.next)}
        </div>
      )}
    </form>
  );
}
