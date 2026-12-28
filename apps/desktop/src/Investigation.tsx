import {
  Component,
  Fragment,
  type KeyboardEvent,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  desktopFailure,
  patternPageSize,
  readPatternActivity,
  readPatternNeighbors,
  readPatternPage,
  readSource,
  readTimelinePage,
  timelinePageFailure,
  timelinePageSize,
  type ActivityMinute,
  type Bucket,
  type ClassKind,
  type DesktopFailure,
  type Evidence,
  type FrequentPattern,
  type Group,
  type Peak,
  type PreviewCharacter,
  type Sample,
  type Summary,
} from "./api";
import { MinuteLocator } from "./MinuteLocator";
import {
  ByteJump,
  type ByteMarker,
  type ByteTarget,
  ByteValue,
} from "./ByteJump";
import { ResultRows } from "./ResultRows";
import {
  followVisibleOnResize,
  inViewport,
  rowInView,
  viewportTop,
} from "./viewport";
import { preventRepeatedEnter, useNavigationInput } from "./useNavigationInput";
import { stamp } from "./minute";
import {
  displayParts,
  directionFlags,
  hiddenCharacters,
  unicodeLabel,
} from "./direction";
import {
  byteUnit,
  restoreHexSelection,
  selectedSourceRange,
  selectionOffsets,
} from "./sourceSelection";

type Invalidate = (failure: DesktopFailure) => void;
type Locate = (minute: ActivityMinute) => void;
type StepControl = RefObject<HTMLButtonElement | null>;
type MinuteOrigin = "reader" | StepControl;
type TimelinePosition = {
  page: number;
  bucket: number | null;
  origin?: MinuteOrigin;
  pendingHeight?: number;
};
type FrequencyJump = {
  position: TimelinePosition;
  leader: FrequentPattern;
  total: number;
  leftHeading?: boolean;
};
type ScopeLink = {
  control: Ref<HTMLButtonElement>;
  key: "ArrowRight" | "ArrowLeft";
  follow: () => void;
};

function handleScopeKey(
  event: KeyboardEvent<HTMLButtonElement>,
  link?: ScopeLink,
  entry?: RefObject<HTMLButtonElement | null>,
) {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing
  )
    return;
  // A link or retry can move focus before keyup. Its repeats must
  // not click the destination row or the opposite link.
  preventRepeatedEnter(event);
  if (!link || (event.key !== "ArrowLeft" && event.key !== "ArrowRight"))
    return;
  if (event.key !== link.key && !entry) return;
  event.preventDefault();
  if (event.repeat) return;
  if (event.key === link.key) link.follow();
  else if (entry) focusAndReveal(entry.current);
}

function ScopeButton({
  link,
  entry,
  children,
}: {
  link: ScopeLink;
  entry?: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const help = entry
    ? "按左方向键前往所选分钟，按右方向键前往故障模式"
    : link.key === "ArrowLeft"
      ? "按左方向键返回时间线"
      : "按右方向键查看故障模式";
  return (
    <button
      className="scope-link"
      ref={link.control}
      title={help}
      aria-description={help}
      aria-keyshortcuts={entry ? "ArrowLeft ArrowRight" : link.key}
      onKeyDown={(event) => handleScopeKey(event, link, entry)}
      onClick={link.follow}
    >
      {children}
    </button>
  );
}

function followScope(
  row: HTMLButtonElement | null,
  fallback: HTMLButtonElement | null,
) {
  // Leave room for loading and retry feedback below the return action.
  // Only another explicit key can enter a list that arrives later.
  if (row) focusAndReveal(row);
  else focusAndReveal(fallback, "center");
}

function useRead<T>(read: () => Promise<T>, invalidate: Invalidate) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    read: typeof read;
    attempt: number;
    data?: T;
    error?: DesktopFailure;
  }>();
  useEffect(() => {
    let current = true;
    read().then(
      (data) => {
        if (current) setResult({ read, attempt, data });
      },
      (reason) => {
        if (!current) return;
        const error = desktopFailure(reason);
        if (error.kind === "fileChanged" || error.kind === "sessionExpired") {
          invalidate(error);
        } else {
          setResult({ read, attempt, error });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [read, attempt, invalidate]);
  const visible =
    result?.read === read && result.attempt === attempt ? result : undefined;
  return {
    data: visible?.data,
    error: visible?.error,
    rejectData: (error: DesktopFailure) => setResult({ read, attempt, error }),
    retry: () => setAttempt(attempt + 1),
  };
}
function useActivityRead<T>(read: () => Promise<T>, invalidate: Invalidate) {
  const { data, error, retry } = useRead(read, invalidate);
  const region = useRef<HTMLElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const panel = region.current;
    if (!panel) return;
    if (error && panel.contains(document.activeElement)) {
      focusReadRetry(retryButton.current, panel);
    } else if (document.activeElement === panel) {
      // Both pending and ready layouts can differ from the outgoing alert.
      panel.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [data, error]);
  return {
    data,
    error,
    region,
    recovery: {
      error,
      retryButton,
      retry() {
        // Keep Enter off the restored minute actions while Retry unmounts.
        region.current?.focus({ preventScroll: true });
        retry();
      },
    },
  };
}
function PageJump({
  page,
  pages,
  label,
  change,
  segment = false,
}: {
  page: number;
  pages: number;
  label: string;
  change: (page: number) => void;
  segment?: boolean;
}) {
  // A context page lies outside the sample and has no segment number.
  const current = page >= 0 && page < pages ? String(page + 1) : "";
  const unit = segment ? "段号" : "页码";
  const [draft, setDraft] = useState(current);
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  const { input, revealError } = useNavigationInput(
    useCallback(() => {
      setDraft("");
      setInvalid(true);
    }, []),
  );
  function reset() {
    setDraft(current);
    setInvalid(false);
  }
  return (
    <>
      <form
        className="page-jump"
        onSubmit={(event) => {
          event.preventDefault();
          const target = Number(draft);
          if (!/^[1-9][0-9]*$/.test(draft) || target > pages) {
            setInvalid(true);
            input.current?.focus();
            input.current?.select();
            revealError();
            return;
          }
          reset();
          if (target === page + 1) return;
          // The pager unmounts during a read. Keep keyboard focus in this
          // panel without taking it back when the response eventually arrives.
          if (!segment) {
            event.currentTarget
              .closest("section")
              ?.querySelector("h2")
              ?.focus();
          }
          change(target - 1);
        }}
      >
        {segment && label}
        <input
          ref={input}
          style={{ width: Math.max(6.5, String(pages).length + 2) + "ch" }}
          aria-label={label + unit}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          inputMode="numeric"
          autoComplete="off"
          maxLength={String(pages).length + 1}
          value={draft}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setInvalid(false);
          }}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              reset();
            }
          }}
        />
        / {pages} {segment ? "段" : "页"}
        <button type="submit" aria-label={"跳转" + label + unit}>
          跳转
        </button>
      </form>
      {invalid && (
        <p id={errorId} role="alert">
          请输入 1 到 {pages} 之间的整数{unit}
        </p>
      )}
    </>
  );
}
function usePageTurn(
  heading: RefObject<HTMLHeadingElement | null>,
  page: number,
  bucket: number | null,
  result: { data?: unknown; error?: DesktopFailure; retry: () => void },
  restoreEntry = false,
  frequency?: RefObject<FrequencyJump | null>,
) {
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const recoveredArrow = useRef<HTMLButtonElement | null>(null);
  const range = useRef<HTMLSpanElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const waiting = useRef<HTMLDivElement>(null);
  const pending = useRef<
    | (TimelinePosition & {
        destination: -1 | 1 | "entry" | "minute" | "frequent" | "jump";
        pointerHeight?: number;
        leftHeading?: boolean;
        headingVisible?: boolean;
        keyboardRetry?: boolean;
      })
    | null
  >(null);
  const { data, error } = result;
  useLayoutEffect(() => {
    const focused =
      !pending.current?.leftHeading &&
      document.activeElement === heading.current;
    if (restoreEntry && focused && !data && !error) {
      pending.current ??= { page, bucket, destination: "entry" };
    }
    const target = pending.current;
    if (!target) return;
    const current = target.page === page && target.bucket === bucket;
    const jump = frequency?.current;
    if (current && !data && !error) {
      // A visible pager can start with its heading offscreen. Only compare
      // explicit turns and retries, not implicit entry or minute navigation.
      if (
        target.destination !== "minute" &&
        (target.destination !== "entry" || target.keyboardRetry !== undefined)
      )
        target.headingVisible ??= inViewport(heading.current);
      const space = waiting.current;
      if (!space || target.pointerHeight === undefined) return;
      // Keep the notice in the space vacated by the list or failure.
      // A superseding read can reuse this node without settling first.
      space.classList.add("page-wait");
      space.style.minHeight = target.pointerHeight + "px";
      return () => {
        space.classList.remove("page-wait");
        space.style.minHeight = "";
      };
    }
    const panel = heading.current?.closest("section");
    if (panel) panel.style.minHeight = "";
    if (
      !current ||
      (target.destination === "minute" && !inViewport(heading.current))
    ) {
      pending.current = null;
      return;
    }
    const scrolledAway = target.headingVisible && !inViewport(heading.current);
    if (jump && scrolledAway) {
      // The leader is selected in a later render. Retire both focus
      // transfers without cancelling that selection or a fresh retry.
      jump.leftHeading = true;
      pending.current = null;
      return;
    }
    if (error?.kind === "retryable") {
      // A direct jump owns only the first failure. An explicit retry
      // chooses the list entry or the pending highest-frequency row.
      if (target.destination === "jump") pending.current = null;
      if (focused && !scrolledAway) focusReadRetry(retryButton.current);
      return;
    }
    pending.current = null;
    if (!data || !focused || scrolledAway) return;
    // A numeric jump stays on the heading. The frequency action selects
    // its own row once the page arrives.
    if (target.destination === "jump" || target.destination === "frequent")
      return;
    if (target.destination === "entry" || target.destination === "minute") {
      // ResultRows has exactly one tab stop, preferring the selected row.
      const entry = panel?.querySelector<HTMLButtonElement>(
        '.rows button[tabindex="0"]',
      );
      focusAndReveal(entry ?? range.current);
      return;
    }
    const button = target.destination === 1 ? next.current : previous.current;
    // Holding Enter at the edge must not turn the page in reverse.
    focusAndReveal(button?.disabled ? range.current : button);
    if (target.keyboardRetry && button && document.activeElement === button) {
      recoveredArrow.current = button;
      return clearRecovery;
    }
  }, [heading, page, bucket, data, error, restoreEntry, frequency]);
  function clearRecovery() {
    recoveredArrow.current = null;
  }
  function handleRetryKey(event: KeyboardEvent) {
    // Only the Enter that started Retry can skip the recovered page.
    // A fresh press should still allow continuous paging.
    if (event.target !== recoveredArrow.current || event.key !== "Enter")
      return;
    if (event.type === "keyup" || !event.repeat) clearRecovery();
    else preventRepeatedEnter(event);
  }
  function focusWhileLoading(keyboard: boolean) {
    // A visible pager or retry button can have its heading above the window.
    // Reveal keyboard focus without pulling the control away from a pointer.
    if (keyboard) focusAndReveal(heading.current);
    else heading.current?.focus({ preventScroll: true });
  }
  return {
    previous,
    next,
    range,
    retryButton,
    waiting,
    clearRecovery,
    handleRetryKey,
    leaveHeading() {
      // Re-entering a heading is a new action, even during the same read.
      const target = pending.current;
      if (!target) return;
      if (target.destination === "entry" || target.destination === "minute") {
        pending.current = null;
      } else {
        // Keep the turn for height cleanup and directional recovery on retry.
        target.leftHeading = true;
      }
    },
    locateMinute(page: number, bucket: number) {
      pending.current = { page, bucket, destination: "minute" };
      focusAndReveal(heading.current);
    },
    jump(page: number, bucket: number | null) {
      pending.current = { page, bucket, destination: "jump" };
    },
    start(
      direction: -1 | 1,
      destinationBucket: number | null,
      keyboard: boolean,
    ) {
      // Avoid pushing the next panel off screen when the rows return.
      const panel = heading.current?.closest("section");
      if (panel)
        panel.style.minHeight = panel.getBoundingClientRect().height + "px";
      pending.current = {
        page: page + direction,
        bucket: destinationBucket,
        destination: direction,
        pointerHeight: keyboard ? undefined : 0,
      };
      focusWhileLoading(keyboard);
    },
    retry(destination: "entry" | "frequent" | "minute", keyboard: boolean) {
      pending.current ??= { page, bucket, destination };
      pending.current.leftHeading = false;
      pending.current.headingVisible = undefined;
      pending.current.keyboardRetry = keyboard;
      pending.current.pointerHeight = keyboard
        ? undefined
        : retryButton.current?.parentElement?.getBoundingClientRect().height;
      focusWhileLoading(keyboard);
      result.retry();
    },
  };
}
function Pager({
  page,
  total,
  size,
  change,
  label,
  turn,
  destinationBucket,
}: {
  page: number;
  total: number;
  size: number;
  change: (n: number) => void;
  label: string;
  turn: ReturnType<typeof usePageTurn>;
  destinationBucket: number | null;
}) {
  const pages = Math.ceil(total / size);
  function step(direction: -1 | 1, keyboard: boolean) {
    turn.start(direction, destinationBucket, keyboard);
    change(page + direction);
  }
  return (
    <nav
      className="pager"
      aria-label={label + "分页"}
      onBlur={turn.clearRecovery}
      onKeyDown={turn.handleRetryKey}
      onKeyUp={turn.handleRetryKey}
    >
      <span ref={turn.range} tabIndex={-1}>
        {total === 0
          ? "0"
          : `${page * size + 1}–${Math.min(total, (page + 1) * size)}`}{" "}
        / {total}
      </span>
      {pages > 1 && (
        <PageJump
          page={page}
          pages={pages}
          label={label}
          change={(destination) => {
            turn.jump(destination, destinationBucket);
            change(destination);
          }}
        />
      )}
      <button
        ref={turn.previous}
        aria-label={label + "上一页"}
        disabled={page === 0}
        onClick={(event) => step(-1, event.detail === 0)}
      >
        ‹
      </button>
      <button
        ref={turn.next}
        aria-label={label + "下一页"}
        disabled={(page + 1) * size >= total}
        onClick={(event) => step(1, event.detail === 0)}
      >
        ›
      </button>
    </nav>
  );
}
const number = (v: string) => BigInt(v).toLocaleString("zh-CN");
function metricCount(value: string) {
  const formatted = number(value);
  if (!formatted.includes(",")) return formatted;
  return formatted.split(/(?<=,)/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}

function LoadState({
  label,
  error,
  retry,
  retryButton,
  waiting,
}: {
  label: string;
  error?: DesktopFailure;
  retry: MouseEventHandler<HTMLButtonElement>;
  retryButton?: Ref<HTMLButtonElement>;
  waiting?: Ref<HTMLDivElement>;
}) {
  if (!error) {
    const status = (
      <p className="notice" role="status">
        正在读取{label}…
      </p>
    );
    return waiting ? <div ref={waiting}>{status}</div> : status;
  }
  return (
    <div className="notice read-failure" role="alert">
      <div>
        <strong>{label}读取失败</strong>
        <p>{error.message}</p>
      </div>
      {error.kind === "retryable" && (
        <button
          ref={retryButton}
          aria-label={`重试读取${label}`}
          onKeyDown={preventRepeatedEnter}
          onClick={retry}
        >
          重试
        </button>
      )}
    </div>
  );
}
// These are minute starts on the same UTC or civil axis, not event times.
function minuteDistance(current: number, target: number) {
  const distance = Math.abs(target - current) / 60;
  const days = Math.floor(distance / 1440);
  const hours = Math.floor((distance % 1440) / 60);
  const minutes = distance % 60;
  return [
    days && `${days.toLocaleString("zh-CN")} 天`,
    hours && `${hours} 小时`,
    minutes && `${minutes} 分钟`,
  ]
    .filter(Boolean)
    .join(" ");
}
function minuteSpacing(current: number, target: number) {
  return `${target < current ? "早" : "晚"} ${minuteDistance(current, target)}`;
}

function bucketGap({ start, previous }: Bucket, utc: boolean) {
  if (previous == null || start - previous <= 60) return;
  const distance = minuteDistance(previous, start);
  const time = stamp(previous).slice(0, -3);
  return {
    distance,
    description: `上一时间桶 ${time} ${utc ? "UTC" : "日志本地时间"}，起点相隔 ${distance}`,
  };
}
function revealStepControl(control: StepControl) {
  const button = control.current;
  if (!button || document.activeElement !== button) return false;
  const box = button.getBoundingClientRect();
  const top = viewportTop();
  if (box.bottom <= top || box.top >= window.innerHeight) return false;
  // A wrapped hint can extend the button or its focus outline past the
  // viewport. Leave it alone if the user has scrolled away completely.
  if (box.top - 5 < top || box.bottom + 5 > window.innerHeight)
    button.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  return true;
}

function Neighbors({
  id,
  index,
  bucket,
  timelinePage,
  utc,
  selectedMinute,
  invalidate,
  step,
  showGlobal,
}: {
  id: string;
  index: number;
  bucket: number;
  timelinePage: number;
  utc: boolean;
  selectedMinute: RefObject<HTMLButtonElement | null>;
  invalidate: Invalidate;
  step: (target: ActivityMinute, control: StepControl) => void;
  showGlobal: (page: number) => void;
}) {
  const description = useId();
  const { data, error, region, recovery } = useActivityRead(
    useCallback(
      () => readPatternNeighbors({ id, index, bucket }, timelinePage),
      [id, index, bucket, timelinePage],
    ),
    invalidate,
  );
  // Either the timeline or the hints may settle last. Both use the same
  // control until blur permanently relinquishes this step's window scroll.
  const stepping = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!data) return;
    // Check the row after the activity controls settle. If the page
    // arrives later, TimelinePanel handles the initial reveal.
    const row = selectedMinute.current;
    const list = row?.parentElement;
    const focused = document.activeElement === row;
    if (!focused && !revealStepControl(stepping)) return;
    if (!row || !list) return;
    const target = row.getBoundingClientRect();
    if (
      target.bottom <= window.innerHeight ||
      (focused && target.top >= window.innerHeight)
    )
      return;
    // Leave manual scrolling inside the list alone.
    const bounds = list.getBoundingClientRect();
    if (target.top < bounds.top - 1 || target.bottom > bounds.bottom + 1)
      return;
    row.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [data, selectedMinute]);
  function direction(key: "previous" | "next") {
    const previous = key === "previous";
    const label = previous ? "上一活跃分钟" : "下一活跃分钟";
    const target = data?.[key];
    const time = target
      ? `${stamp(target.start).slice(0, -3)} ${utc ? "UTC" : "日志本地时间"}`
      : undefined;
    const hint = target
      ? minuteSpacing(bucket, target.start)
      : previous
        ? "已是最早"
        : "已是最晚";
    const hintId = description + key;
    return (
      <button
        aria-label={label}
        aria-disabled={!target}
        aria-describedby={
          target ? `${hintId} ${hintId}-count ${hintId}-time` : hintId
        }
        title={time}
        onBlur={() => {
          stepping.current = null;
        }}
        onClick={(event) => {
          if (!target) return;
          stepping.current = event.currentTarget;
          step(target, stepping);
        }}
      >
        {label}
        <small>
          <span id={hintId}>{data && hint}</span>
          {target && <b id={hintId + "-count"}>{number(target.count)} 次</b>}
        </small>
        {time && (
          <span hidden id={hintId + "-time"}>
            {time}
          </span>
        )}
      </button>
    );
  }
  return (
    <nav
      className={error ? undefined : "neighbors"}
      aria-label="所选模式的活跃分钟"
      ref={region}
      tabIndex={-1}
    >
      {/* Keep the focused step mounted through the error commit so the
          layout effect can tell whether focus still belongs here. */}
      <div hidden={!!error}>
        <p aria-live="polite" aria-atomic="true">
          此模式 · <time>{stamp(bucket).slice(0, -3)}</time> ·{" "}
          {data ? <b>{number(data.count)} 次</b> : "读取中…"}
        </p>
        <div>
          {direction("previous")}
          {direction("next")}
          <button
            disabled={!data}
            title="在全文件中定位此模式，保留当前样本和原文位置"
            onClick={() => data && showGlobal(data.globalPage)}
          >
            回到全文件
          </button>
        </div>
      </div>
      {error && <LoadState label="相邻活跃分钟" {...recovery} />}
    </nav>
  );
}

function alignRowInList(row: HTMLButtonElement | null) {
  const list = row?.parentElement;
  if (!row || !list) return;
  if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
  else if (
    row.offsetTop + row.offsetHeight >
    list.scrollTop + list.clientHeight
  )
    list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  return list;
}

type PointerPeak = { button: HTMLButtonElement; visibleBefore?: boolean };
type TimelinePeaksProps = {
  pointer: RefObject<PointerPeak | null>;
  ready: boolean;
  children: ReactNode;
};

// Inserting the rows can anchor the window to the patterns below and
// move the clicked peak out of view before the timeline's layout effect.
class TimelinePeaks extends Component<
  TimelinePeaksProps,
  unknown,
  boolean | null
> {
  getSnapshotBeforeUpdate(previous: TimelinePeaksProps) {
    const peak = this.props.pointer.current;
    if (
      previous.ready ||
      !this.props.ready ||
      !peak ||
      peak.button !== document.activeElement
    )
      return null;
    return inViewport(peak.button);
  }

  componentDidUpdate(
    _previous: TimelinePeaksProps,
    _state: unknown,
    visible: boolean | null,
  ) {
    const peak = this.props.pointer.current;
    if (peak) peak.visibleBefore = visible ?? undefined;
  }

  render() {
    return (
      <div className="peaks" role="group" aria-label="全文件分钟峰值">
        {this.props.children}
      </div>
    );
  }
}

// Only scroll the window while focus remains at the jump target or the
// controls that initiated the step.
function revealRow(
  row: HTMLButtonElement | null,
  origin?: MinuteOrigin,
  pointerPeak?: PointerPeak | null,
) {
  const list = alignRowInList(row);
  if (!row || !list) return;
  const panel = list.closest(".panel");
  if (origin === "reader") {
    // The heading and row can be more than a window apart. Scroll only
    // as far as needed to keep the scoped pattern alongside the minute.
    if (inViewport(panel?.querySelector("h2:focus"))) focusAndReveal(row);
  } else if (
    origin
      ? revealStepControl(origin)
      : pointerPeak &&
        pointerPeak.button === document.activeElement &&
        (pointerPeak.visibleBefore ?? inViewport(pointerPeak.button))
  ) {
    row.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }
}
function UntimedDetails({ doc }: { doc: Summary }) {
  const rows = [
    { label: "缺失时间", events: doc.missing, series: doc.missingSeries },
    { label: "无效时间", events: doc.invalid, series: doc.invalidSeries },
  ].filter(({ events }) => events !== "0");
  if (!rows.length) return null;
  const affected = rows.some(
    ({ series }) =>
      series.warn !== "0" || series.error !== "0" || series.patterns !== "0",
  );
  return (
    <details className="untimed" open={affected}>
      <summary>全文件未计入时间线的事件</summary>
      <table aria-label="按时间问题统计的事件次数">
        <thead>
          <tr>
            <th scope="col">原因</th>
            <th scope="col">WARN</th>
            <th scope="col">ERROR</th>
            <th scope="col">模式次数</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, series }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{number(series.warn)}</td>
              <td>{number(series.error)}</td>
              <td>{number(series.patterns)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        同一事件可同时计入日志级别和模式次数。这些事件不参与分钟峰值计算，已匹配的模式仍计入全文件统计。
      </p>
    </details>
  );
}

function timelineMaximum(doc: Summary, rows: Bucket[], pageOnly: boolean) {
  let max = 0n;
  if (!pageOnly) {
    for (const peak of [doc.warnPeak, doc.errorPeak, doc.patternPeak]) {
      const count = BigInt(peak?.count ?? "0");
      if (count > max) max = count;
    }
  }
  for (const row of rows) {
    for (const value of [row.warn, row.error, row.patterns]) {
      const count = BigInt(value);
      if (count > max) max = count;
    }
  }
  return max;
}

function minuteLayout(button: HTMLButtonElement) {
  const main = button.closest("main");
  const locator = main?.querySelector<HTMLFormElement>(".minute-locator");
  // Reserve only the visible part of a scrolled document. A shorter
  // loading state or an empty result would otherwise clamp scrollY.
  const height =
    main && window.scrollY > 0
      ? window.innerHeight - main.getBoundingClientRect().top
      : undefined;
  const locatorHeight =
    locator && (locator.style.minHeight || locator.querySelector("[role]"))
      ? locator.getBoundingClientRect().height
      : undefined;
  return height || locatorHeight ? { height, locatorHeight } : undefined;
}

function TimelinePanel({
  doc,
  invalidate,
  locatorHeight,
  position,
  heading,
  selectedRow,
  patterns,
  navigation,
  select,
}: {
  doc: Summary;
  invalidate: Invalidate;
  position: TimelinePosition;
  heading: RefObject<HTMLHeadingElement | null>;
  selectedRow: RefObject<HTMLButtonElement | null>;
  patterns: ScopeLink;
  navigation: ReactNode;
  locatorHeight?: number;
  select: (
    b: number | null,
    page?: number,
    pointer?: HTMLButtonElement,
  ) => void;
}) {
  const { page, bucket: selected } = position;
  const [pageScale, setPageScale] = useState(false);
  const res = useRead(
    useCallback(() => readTimelinePage(doc, page), [doc, page]),
    invalidate,
  );
  const data = res.data;
  // The selected minute can change while the same page is loading or
  // already visible. Check the current target without reissuing the read.
  const missingMinute = useMemo(
    () =>
      selected !== null &&
      data &&
      !data.rows.some((row) => row.start === selected),
    [data, selected],
  );
  // Discard this attempt before commit. Clearing the filter must not
  // uncover the rejected rows, even if the next target is present.
  if (missingMinute) res.rejectData(timelinePageFailure);
  const turn = usePageTurn(heading, page, selected, res);
  // A scope change can clear locator feedback above the list. The
  // activated button stays focused even when it is no longer selected.
  const activated = useRef<HTMLButtonElement | null>(null);
  // Merely tabbing to a peak during a pending read never owns its reveal.
  const pointerPeak = useRef<PointerPeak | null>(null);
  // Each reader jump has its own position, even when another jump to
  // the same minute shares the in-flight read.
  const leftReaderJump = useRef<TimelinePosition | null>(null);
  useLayoutEffect(() => {
    if (leftReaderJump.current === position)
      alignRowInList(selectedRow.current);
    else revealRow(selectedRow.current, position.origin, pointerPeak.current);
    const button = activated.current;
    activated.current = null;
    if (button && button === document.activeElement && !rowInView(button))
      button.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [position, data, selectedRow]);
  function locateMinute(start: number, targetPage: number, reveal = true) {
    if (start === selected) {
      if (!reveal) return;
      // Another peak can point at this same minute while the page is
      // still loading. Reclaim the destination without clearing evidence.
      if (data) focusAndReveal(selectedRow.current);
      else if (res.error)
        focusReadRetry(turn.retryButton.current, heading.current);
      else turn.locateMinute(page, start);
      return;
    }
    // A new scope replaces the locator. Park focus before it unmounts,
    // without handing it on to the row when the user scrolled away.
    if (reveal) turn.locateMinute(targetPage, start);
    else heading.current?.focus({ preventScroll: true });
    select(start, targetPage);
  }
  const peakButton = (
    series: "error" | "warn" | "pattern",
    peak: Peak | null,
  ) => {
    if (!peak) return null;
    const label =
      series === "pattern" ? "模式次数峰值" : `${series.toUpperCase()} 峰值`;
    const time = stamp(peak.start).slice(0, -3);
    const count = number(peak.count);
    return (
      <button
        className={`peak-${series}`}
        aria-label={`定位 ${label}，${count} 次，${time} ${doc.utc ? "UTC" : "日志本地时间"}`}
        title={
          series === "pattern"
            ? "定位到全文件中故障模式匹配次数最多的一分钟，并列时取最早一分钟"
            : "定位到全文件中该级别事件最多的一分钟，并列时取最早一分钟"
        }
        onBlur={() => {
          pointerPeak.current = null;
        }}
        onClick={(event) => {
          const focused = document.activeElement === event.currentTarget;
          if (event.detail === 0 && focused) {
            locateMinute(peak.start, peak.page);
            return;
          }
          pointerPeak.current = focused
            ? { button: event.currentTarget }
            : null;
          if (selected === peak.start)
            revealRow(selectedRow.current, undefined, pointerPeak.current);
          else select(peak.start, peak.page);
        }}
      >
        <span>{label}</span>
        <strong>{count}</strong>
        <time>{time}</time>
      </button>
    );
  };
  const hasPeaks = !!(doc.errorPeak || doc.warnPeak || doc.patternPeak);
  const max = timelineMaximum(doc, data?.rows ?? [], pageScale);
  const signal = (b: Bucket, k: "warn" | "error" | "patterns") => (
    <span className={"metric " + k}>
      <i
        style={{ width: `${max ? 100 * (Number(b[k]) / Number(max)) : 0}%` }}
      />
      {metricCount(b[k])}
    </span>
  );
  return (
    <section
      className="panel timeline"
      style={{
        minHeight: data || res.error ? undefined : position.pendingHeight,
      }}
    >
      <header>
        <div>
          <h2
            tabIndex={-1}
            ref={heading}
            onBlur={() => {
              turn.leaveHeading();
              if (!data && position.origin === "reader")
                leftReaderJump.current = position;
            }}
          >
            事件时间线
          </h2>
          <p>每分钟 · {doc.utc ? "UTC" : "日志本地时间"}</p>
        </div>
        {selected !== null && (
          <div className="scope-actions">
            <ScopeButton link={patterns} entry={data ? selectedRow : undefined}>
              查看模式 <span aria-hidden="true">→</span>
            </ScopeButton>
            <button
              title="清除分钟筛选和模式选择"
              onClick={(event) => {
                if (document.activeElement === event.currentTarget)
                  focusAndReveal(heading.current);
                select(null);
              }}
            >
              全部时间
            </button>
          </div>
        )}
      </header>
      {/* A peak guarantees a nonempty timeline. Keep its button under the
          pointer while the page arrives, without keeping an old lookup. */}
      {(data ? data.total > 0 : hasPeaks) && (
        <MinuteLocator
          key={data ? `${page}/${selected}` : "waiting"}
          reservedHeight={locatorHeight}
          id={doc.id}
          total={data?.total}
          utc={doc.utc}
          selected={data ? selected : null}
          invalidate={invalidate}
          locate={(target, reveal) =>
            locateMinute(target.start, target.page, reveal)
          }
        />
      )}
      {hasPeaks && (
        <TimelinePeaks pointer={pointerPeak} ready={!!data}>
          {peakButton("error", doc.errorPeak)}
          {peakButton("warn", doc.warnPeak)}
          {peakButton("pattern", doc.patternPeak)}
        </TimelinePeaks>
      )}
      {data ? (
        <>
          {data.total > timelinePageSize && (
            <div className="timeline-scale">
              <span aria-live="polite" aria-atomic="true">
                {pageScale ? "当前页" : "全文件"} · 满格{" "}
                {max.toLocaleString("zh-CN")} 次
              </span>
              <label title="仅按当前页的最大次数绘制三列柱条，不改变全文件峰值">
                <input
                  type="checkbox"
                  checked={pageScale}
                  onChange={(event) =>
                    setPageScale(event.currentTarget.checked)
                  }
                />
                按本页缩放
              </label>
            </div>
          )}
          <div className="bucket-grid column-labels">
            <span>时间桶</span>
            <span>WARN</span>
            <span>ERROR</span>
            <span title="匹配故障模式的事件次数，可与 WARN 和 ERROR 重叠">
              模式次数
            </span>
            <span title="这一分钟内出现的不同故障模式数">模式种数</span>
          </div>
          {data.rows.length === 0 && (
            <p className="notice">
              没有带有效时间的 WARN、ERROR 或故障模式事件。
            </p>
          )}
          <ResultRows
            label="时间线分钟"
            rows={data.rows}
            selected={(b) => b.start === selected}
          >
            {(b, focus) => {
              const time = stamp(b.start).slice(0, -3);
              const gap = bucketGap(b, doc.utc);
              const groups = b.groups.toLocaleString("zh-CN");
              return (
                <button
                  {...focus}
                  className="bucket-grid bucket"
                  title={gap?.description}
                  aria-label={`${time}，WARN ${number(b.warn)} 次，ERROR ${number(b.error)} 次，模式匹配 ${number(b.patterns)} 次，共 ${groups} 种`}
                  ref={b.start === selected ? selectedRow : undefined}
                  aria-pressed={b.start === selected}
                  aria-keyshortcuts={
                    b.start === selected ? "ArrowRight" : undefined
                  }
                  onKeyDown={(event) => {
                    handleScopeKey(
                      event,
                      b.start === selected ? patterns : undefined,
                    );
                  }}
                  key={b.start}
                  onClick={(event) => {
                    const button = event.currentTarget;
                    if (
                      event.detail === 0 &&
                      button === document.activeElement &&
                      rowInView(button)
                    )
                      activated.current = button;
                    select(
                      b.start === selected ? null : b.start,
                      page,
                      event.detail > 0 ? button : undefined,
                    );
                  }}
                >
                  {gap && (
                    <small className="minute-gap">
                      距上一时间桶 {gap.distance}
                    </small>
                  )}
                  <time>{time}</time>
                  {signal(b, "warn")}
                  {signal(b, "error")}
                  {signal(b, "patterns")}
                  <span className="distinct-groups">{groups}</span>
                </button>
              );
            }}
          </ResultRows>
          <Pager
            key={selected ?? "all"}
            label="时间线"
            size={timelinePageSize}
            page={page}
            total={data.total}
            turn={turn}
            destinationBucket={null}
            change={(p) => select(null, p)}
          />
        </>
      ) : (
        <LoadState
          label="时间线"
          error={res.error}
          retry={(event) => {
            const keyboard = event.detail === 0;
            turn.retry(
              keyboard && selected !== null ? "minute" : "entry",
              keyboard,
            );
          }}
          retryButton={turn.retryButton}
          waiting={turn.waiting}
        />
      )}
      {/* Keep the same minute under the pointer when the hint appears. */}
      {selected !== null &&
        (navigation ||
          data?.rows.some((b) => b.start === selected && b.groups > 0)) && (
          <div className="minute-navigation">
            {navigation || (
              <p className="minute-hint">
                已选 {stamp(selected).slice(0, -3)}
                <br />
                在所选分钟行按右方向键前往故障模式区，在模式行按左方向键返回。
                <br />
                选择下方的故障模式，查看本分钟的出现次数。若有其他活跃分钟，可在这里跳转。
              </p>
            )}
          </div>
        )}
      <footer>
        缺失时间 {number(doc.missing)} <span>·</span> 无效时间{" "}
        {number(doc.invalid)}
      </footer>
      <UntimedDetails doc={doc} />
    </section>
  );
}
function exceptionName(exception: Group["exception"]) {
  return (exception?.cause ?? exception?.primary)?.name;
}

function classHints(previews: (string | undefined)[]) {
  // Only compare distinct, complete names on this page. An ellipsis marks
  // a preview prefix, which may end in the middle of a package component.
  const names = new Map<string, string[]>();
  for (const name of previews) {
    if (!name || name.endsWith("…") || names.has(name)) continue;
    const parts = name.split(".");
    if (parts.every(Boolean)) names.set(name, parts.reverse());
  }
  const hints = new Map<string, string>();
  for (const [name, parts] of names) {
    // Keep one component beyond the longest shared suffix, or the whole
    // name if another class ends with all of its components.
    let depth = 1;
    for (const peer of names.values()) {
      if (peer === parts) continue;
      let common = 0;
      while (common < parts.length && parts[common] === peer[common]) common++;
      depth = Math.max(depth, common + 1);
    }
    hints.set(name, parts.slice(0, depth).reverse().join("."));
  }
  return hints;
}

function exceptionHints(rows: Group[]) {
  const leading = classHints(rows.map((row) => exceptionName(row.exception)));
  const primary = new Map<Group, string>();
  // Compare only what is available in the list. Matching previews never
  // imply the same pattern, and every action still uses the original row.
  for (const row of rows) {
    const cause = row.exception?.cause;
    if (!cause || !row.exception?.primary || primary.has(row)) continue;
    const peers = rows.filter(
      (peer) =>
        peer.logger === row.logger &&
        peer.message === row.message &&
        exceptionName(peer.exception) === cause.name,
    );
    if (peers.length < 2) continue;
    // A direct exception has no wrapper, even if its name matches the cause.
    const wrappers = peers.map(({ exception }) =>
      exception?.cause ? exception.primary?.name : undefined,
    );
    if (new Set(wrappers).size < 2) continue;
    const labels = classHints(wrappers);
    peers.forEach((peer, index) => {
      const name = wrappers[index];
      if (name) primary.set(peer, labels.get(name) ?? name);
    });
  }
  return { leading, primary };
}

const exceptionCue = "异常预览";
const classTruncationCue = "首个样本类名预览已截断";

function ExceptionHint({
  row,
  hints,
}: {
  row: Group;
  hints: ReturnType<typeof exceptionHints>;
}) {
  const { exception } = row;
  if (!exception) return null;
  const name = exceptionName(exception);
  const hint = name && (hints.leading.get(name) ?? name);
  const primary = hints.primary.get(row);
  const primaryStart = exception.primary?.truncatedStart;
  const causeStart = exception.cause?.truncatedStart;
  return (
    <>
      <span className="visually-hidden">{exceptionCue}</span>
      <small className="exception-hint" title={name}>
        {exception.partial && (hint ? "部分识别 · " : "部分识别")}
        {primary && "主链最深原因 "}
        {hint}
      </small>
      {primary && (
        <small className="exception-primary" title={exception.primary?.name}>
          主异常 {primary}
        </small>
      )}
      {(primaryStart || causeStart) && (
        <small className="class-origin">
          {classTruncationCue}
          {primaryStart && ` · 主异常起始字节 ${primaryStart}`}
          {causeStart && ` · 主链最深原因起始字节 ${causeStart}`}
        </small>
      )}
    </>
  );
}
function focusAndReveal(
  element: HTMLElement | null,
  block: ScrollLogicalPosition = "nearest",
) {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView?.({ block, inline: "nearest" });
}
function focusReadRetry(
  button: HTMLButtonElement | null,
  fallback: HTMLElement | null = null,
) {
  if (!button) return focusAndReveal(fallback);
  const failure = button.closest(".read-failure");
  // The centered button can be visible while a wrapped reason is clipped.
  if (
    !failure ||
    failure.getBoundingClientRect().height > window.innerHeight - viewportTop()
  ) {
    focusAndReveal(button, "center");
    return;
  }
  button.focus({ preventScroll: true });
  failure.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}
function GroupingDetails({ doc }: { doc: Summary }) {
  const { grouping } = doc;
  const reasons = [
    ["未识别日志头", grouping.fallback],
    ["缺少 Logger 字段", grouping.missingLogger],
    ["Logger 为空", grouping.emptyLogger],
    ["Logger 无效", grouping.invalidLogger],
    ["未识别到故障信号", grouping.noFailureEvidence],
  ].filter(([, count]) => count !== "0");
  return (
    <details className="grouping" open={doc.groups === 0}>
      <summary>
        全文件分组明细 · 已归组 {number(grouping.eligible)} /{" "}
        {number(doc.events)} 个事件
      </summary>
      <p>
        归组需要有效的 Logger 和故障信号。故障信号包括 WARN、ERROR、FATAL
        级别或已识别的 Java 主异常。
      </p>
      {reasons.length > 0 ? (
        <>
          <p>未归组原因（每个事件只计一次）</p>
          <dl>
            {reasons.map(([label, count]) => (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd>{number(count)}</dd>
              </Fragment>
            ))}
          </dl>
        </>
      ) : (
        <p>全部逻辑事件均已归组。</p>
      )}
    </details>
  );
}
const emptyMessage = "（空消息） · 0 字节";
const messageCue = "消息预览";
const otherMinuteCue = "预览来自其他分钟";
const untimedCue = "预览无有效时间";
const invalidByteCue = "首个无效字节";
const loggerTruncationCue = "Logger 已截断";
const messageTruncationCue = "首个样本消息预览已截断";
const previewCues = [
  otherMinuteCue,
  untimedCue,
  invalidByteCue,
  exceptionCue,
  loggerTruncationCue,
  messageTruncationCue,
  classTruncationCue,
];

// A literal U+ label can match any displayed control, including a different
// one from the first. Look only at the original preview before annotation.
function hasDirectionLabel(text: string) {
  for (const [, code] of text.matchAll(/U\+([0-9A-F]{4})(?![0-9A-F])/g)) {
    if (/\p{Bidi_Control}/u.test(String.fromCodePoint(parseInt(code, 16))))
      return true;
  }
  return false;
}

// The accessible name flattens the fields and notices. Identify literal
// cues after the numeric count, where neither field can imitate the suffix.
function PreviewOrigin({ group }: { group: Group }) {
  const logger = group.logger.match(hiddenCharacters)?.length;
  const message = group.message.match(hiddenCharacters)?.length;
  const cues = group.logger.split(messageCue).length - 1;
  const fields = [];
  if (logger) fields.push(`Logger 预览含 ${logger} 个特殊字符`);
  if (message) fields.push(`消息预览含 ${message} 个特殊字符`);
  if (cues) fields.push(`Logger 预览含 ${cues} 处“${messageCue}”字样`);
  const previews = [
    ["Logger 预览", group.logger, group.loggerDirection],
    ["消息预览", group.message, group.messageDirection],
  ] as const;
  for (const [label, text] of previews) {
    for (const cue of previewCues) {
      const count = text.split(cue).length - 1;
      if (count) fields.push(`${label}含 ${count} 处“${cue}”字样`);
    }
  }
  for (const [label, text, direction] of previews) {
    if (direction && hasDirectionLabel(text))
      fields.push(
        `${label}含方向控制符的字面写法，首个方向控制符 ${unicodeLabel(direction.codePoint)} 在字节 ${direction.offset}`,
      );
  }
  if (!fields.length) return null;
  return <span className="visually-hidden">{fields.join("，")}</span>;
}

// Never infer a file offset from the length of a displayed preview.
function PreviewText({
  value,
  field,
  truncated = false,
}: {
  truncated?: boolean;
  value: string;
  field: keyof typeof directionFlags;
}) {
  if (field === "message" && !value) return emptyMessage;
  const { parts, badge } = displayParts(value, field, truncated);
  const literalPreview =
    (field !== "filename" && value === emptyMessage) ||
    (field === "detail" && value.startsWith(directionFlags.message + " "));
  const marker = badge || (literalPreview ? "字面文本" : "");
  if (parts.length === 1 && !marker)
    return field === "detail" ? <code dir="auto">{value}</code> : value;
  const annotated = parts.map((part, index) =>
    index % 2 ? (
      <bdi className="direction-code" key={index} dir="ltr">
        {part}
      </bdi>
    ) : (
      part
    ),
  );
  return (
    <>
      {parts.length > 1 && (
        <>
          <span
            className="direction-flag"
            title={
              field === "filename"
                ? "方向控制符用 [U+码位] 标出，原有的左括号 [ 显示为 [["
                : undefined
            }
          >
            {directionFlags[field]}
          </span>{" "}
        </>
      )}
      {marker && (
        <>
          <span
            className="space-flag"
            title={
              badge === "特殊字符"
                ? "特殊字符用〔U+码位〕标出，空格和 Tab 也用〔〕标出，原有的左括号〔显示为〔〔"
                : badge === "空白标记"
                  ? "空格和 Tab 用〔〕标出，原有的左括号〔显示为〔〔"
                  : undefined
            }
          >
            {marker}
          </span>{" "}
        </>
      )}
      {field === "detail" ? (
        <code dir="auto">{annotated}</code>
      ) : (
        <bdi>{annotated}</bdi>
      )}
    </>
  );
}
const previewLabels = {
  logger: "首个样本 Logger 预览",
  message: "首个样本消息预览",
};
function PreviewEncoding({
  group,
  field,
  locate,
}: {
  group: Group;
  field: HeaderField;
  locate?: (offset: string) => void;
}) {
  const logger = field === "logger";
  const offset = logger ? group.loggerInvalidByte : group.messageInvalidByte;
  if (offset === undefined) return null;
  const label = previewLabels[field];
  return (
    <>
      <small className={`${field}-invalid`}>
        {label}含无效 UTF-8 · {invalidByteCue} {offset}
      </small>
      {locate && (
        <button
          aria-label={`定位无效字节 · ${label}`}
          title={`在十六进制中查看字节 ${offset}`}
          onKeyDown={preventRepeatedEnter}
          onClick={() => locate(offset)}
        >
          定位无效字节
        </button>
      )}
    </>
  );
}
function PatternPanel({
  doc,
  invalidate,
  position,
  heading,
  page,
  setPage,
  group,
  choose,
  selectedRow,
  firstRow,
  minute,
  viewSource,
}: {
  doc: Summary;
  invalidate: Invalidate;
  position: TimelinePosition;
  heading: RefObject<HTMLHeadingElement | null>;
  page: number;
  setPage: (page: number) => void;
  group: Group | null;
  choose: (g: Group | null) => void;
  selectedRow: RefObject<HTMLButtonElement | null>;
  firstRow: RefObject<HTMLButtonElement | null>;
  minute: ScopeLink;
  viewSource: (g: Group) => void;
}) {
  const { bucket } = position;
  const pending = useRef<FrequencyJump | null>(null);
  // Capture the selection for each actual read. Selecting a row on an
  // already loaded page must neither refetch it nor revive a rejected page.
  const retained = useRef(group);
  useLayoutEffect(() => {
    retained.current = group;
  }, [group]);
  const res = useRead(
    useCallback(
      () =>
        readPatternPage(
          { id: doc.id, bucket, page },
          doc,
          pending.current,
          retained.current,
        ),
      [doc, bucket, page],
    ),
    invalidate,
  );
  const data = res.data;
  const hints = useMemo(() => exceptionHints(data?.rows ?? []), [data]);
  // 回到全文件 preserves the group. Ordinary page and scope changes clear it.
  const restoreEntry = bucket === null && group !== null;
  const turn = usePageTurn(heading, page, bucket, res, restoreEntry, pending);
  const frequent =
    data && (bucket === null ? doc.globalMostFrequent : data.mostFrequent);
  const scope = bucket === null ? "全文件" : "本分钟";
  function scopedEntry() {
    if (!data?.rows.length) return;
    if (!group) return firstRow;
    if (data.rows.some((row) => row.index === group.index)) return selectedRow;
  }
  useLayoutEffect(() => {
    // Only an active page turn can reveal a returning selection in the
    // window. Escape can refocus this heading after the reader moved on.
    alignRowInList(selectedRow.current);
  }, [position, data, selectedRow]);
  useLayoutEffect(() => {
    const target = pending.current;
    if (!target) return;
    // A minute can be revisited while an earlier request is in flight.
    if (target.position !== position || target.leader.page !== page) {
      pending.current = null;
      return;
    }
    if (!data) return;
    if (!group) {
      const row = data.rows.find((g) => g.index === target.leader.index);
      if (row) {
        choose(row);
        return;
      }
    }
    pending.current = null;
    if (
      group?.index === target.leader.index &&
      document.activeElement === heading.current
    ) {
      if (target.leftHeading) alignRowInList(selectedRow.current);
      else focusAndReveal(selectedRow.current);
    }
  }, [position, page, data, group, choose, heading, selectedRow]);
  function locateFrequent() {
    if (!frequent || !data) return;
    const { index, page: destination } = frequent;
    if (group?.index === index && page === destination) {
      focusAndReveal(selectedRow.current);
      return;
    }
    heading.current?.focus({ preventScroll: true });
    if (page !== destination) turn.jump(destination, bucket);
    pending.current = { position, leader: frequent, total: data.total };
    choose(
      page === destination
        ? (data.rows.find((g) => g.index === index) ?? null)
        : null,
    );
    setPage(destination);
  }
  return (
    <section className="panel patterns">
      <header>
        <div>
          <h2
            tabIndex={-1}
            ref={heading}
            onBlur={() => {
              turn.leaveHeading();
              // The leader selection outlives the page turn that fetched it.
              if (pending.current) pending.current.leftHeading = true;
            }}
          >
            故障模式
          </h2>
          <p>{bucket === null ? "整个文件" : stamp(bucket) + " 起的一分钟"}</p>
        </div>
        {bucket !== null && (
          <ScopeButton link={minute} entry={scopedEntry()}>
            <span aria-hidden="true">←</span> 返回分钟
          </ScopeButton>
        )}
        {frequent && (
          <button
            className="frequent-pattern"
            onClick={locateFrequent}
            title={
              frequent.tied
                ? `${scope}有多个模式并列出现最多，按列表顺序定位第一个`
                : `定位${scope}出现次数最多的故障模式`
            }
          >
            定位{bucket === null && "全文件"}
            {frequent.tied && "并列"}最高频 · {number(frequent.count)} 次
          </button>
        )}
      </header>
      {data ? (
        <>
          <div className="pattern-grid column-labels">
            <span>Logger / 全文件首个样本消息</span>
            <span>{bucket === null ? "出现次数" : "桶内 / 全文件"}</span>
          </div>
          {data.rows.length === 0 && (
            <p className="notice">此范围没有符合条件的模式。</p>
          )}
          <ResultRows
            label="故障模式列表"
            rows={data.rows}
            selected={(g) => g.index === group?.index}
          >
            {(g, focus) => (
              <button
                {...focus}
                key={g.index}
                ref={
                  group?.index === g.index
                    ? selectedRow
                    : !group && g === data.rows[0]
                      ? firstRow
                      : undefined
                }
                aria-pressed={group?.index === g.index}
                aria-keyshortcuts={
                  bucket === null ? "Control+Enter" : "Control+Enter ArrowLeft"
                }
                className="pattern-grid pattern"
                onClick={() => choose(g)}
                onDoubleClick={() => viewSource(g)}
                onKeyDown={(event) => {
                  handleScopeKey(event, bucket !== null ? minute : undefined);
                  if (
                    event.key !== "Enter" ||
                    !event.ctrlKey ||
                    event.altKey ||
                    event.metaKey ||
                    event.shiftKey ||
                    event.defaultPrevented ||
                    event.nativeEvent.isComposing
                  )
                    return;
                  event.preventDefault();
                  if (!event.repeat) viewSource(g);
                }}
              >
                <span>
                  <strong>
                    <PreviewText
                      field="logger"
                      value={g.logger}
                      truncated={g.loggerRange?.truncated}
                    />
                  </strong>
                  <span className="visually-hidden">{messageCue}</span>
                  <small>
                    <PreviewText
                      field="message"
                      value={g.message}
                      truncated={g.messageRange?.truncated}
                    />
                  </small>
                  {bucket !== null && g.firstMinute !== bucket && (
                    <small className="preview-minute">
                      {g.firstMinute === null
                        ? untimedCue
                        : `${otherMinuteCue} · ${stamp(g.firstMinute).slice(0, -3)} ${doc.utc ? "UTC" : "日志本地时间"}`}
                    </small>
                  )}
                  {g.loggerRange?.truncated && (
                    <small className="logger-origin">
                      {loggerTruncationCue} · 起始字节 {g.loggerRange.start}
                    </small>
                  )}
                  {g.messageRange?.truncated && (
                    <small className="message-origin">
                      {messageTruncationCue} · 起始字节 {g.messageRange.start}
                    </small>
                  )}
                  <PreviewEncoding group={g} field="logger" />
                  <PreviewEncoding group={g} field="message" />
                  <ExceptionHint row={g} hints={hints} />
                </span>
                <b>
                  {number(g.count)}
                  {bucket !== null && <small> / {number(g.global)}</small>}
                </b>
                <PreviewOrigin group={g} />
              </button>
            )}
          </ResultRows>
          <Pager
            label="模式"
            size={patternPageSize}
            total={data.total}
            page={page}
            turn={turn}
            destinationBucket={bucket}
            change={(p) => {
              setPage(p);
              choose(null);
            }}
          />
          {data.rows.length > 0 && (
            <footer>
              <span>双击模式或按 Ctrl+Enter</span>
              <button
                disabled={!group}
                onClick={() => group && viewSource(group)}
              >
                查看所选原文
              </button>
            </footer>
          )}
        </>
      ) : (
        <LoadState
          label="故障模式"
          error={res.error}
          retryButton={turn.retryButton}
          waiting={turn.waiting}
          retry={(event) => {
            if (pending.current) pending.current.leftHeading = false;
            turn.retry(
              pending.current ? "frequent" : "entry",
              event.detail === 0,
            );
          }}
        />
      )}
      <GroupingDetails doc={doc} />
    </section>
  );
}
function bytesText(bytes: number[]) {
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(
    Uint8Array.from(bytes),
  );
}
function revealTextByte(
  source: HTMLPreElement,
  bytes: number[],
  index: number,
) {
  // The prefix ends with the target scalar or a replacement for an incomplete
  // sequence at that same position. DOM Range offsets count UTF-16 units.
  const prefix = bytesText(bytes.slice(0, index + 1));
  const last = prefix.charCodeAt(prefix.length - 1);
  let offset = prefix.length - (last >= 0xdc00 && last <= 0xdfff ? 2 : 1);
  // WebView2 can give the CR of an empty line the previous line's box.
  // Measure the LF of a local pair without changing the selected byte.
  if (last === 0x0d && bytes[index + 1] === 0x0a) offset++;
  const nodes = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const text = node.nodeValue!;
    if (offset >= text.length) {
      offset -= text.length;
      continue;
    }
    const range = document.createRange();
    range.setStart(node, offset);
    range.setEnd(node, offset + (text.codePointAt(offset)! > 0xffff ? 2 : 1));
    const rect = range.getBoundingClientRect?.();
    if (!rect?.height) return;
    const pane = source.getBoundingClientRect();
    source.scrollTop += rect.top - pane.top - 32;
    // The mode button can be at the bottom of the window. Reveal just the
    // decoded line, without moving focus or scrolling past the toolbar.
    if (pane.bottom > window.innerHeight) {
      const overflow =
        range.getBoundingClientRect().bottom - window.innerHeight;
      if (overflow > 0) window.scrollBy(0, Math.ceil(overflow) + 12);
    }
    return;
  }
}
function pageSlice(
  data: Evidence,
  start: number,
  end: number,
  hexPage: string | null,
  target: number | null,
) {
  if (end <= start) return "";
  // Splitting a malformed sequence in text mode could change how it decodes.
  if (hexPage === null) return bytesText(data.bytes.slice(start, end));
  // Two digits per byte and just the spaces inside this slice.
  const text = hexPage.slice(start * 3, end * 3 - 1);
  const markers = [data.invalidUtf8, target]
    .filter(
      (index): index is number =>
        index != null && index >= start && index < end,
    )
    .sort((a, b) => a - b);
  if (!markers.length) return text;
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const index of new Set(markers)) {
    const at = (index - start) * 3;
    parts.push(
      text.slice(cursor, at),
      <span
        key={index}
        data-invalid-byte={index === data.invalidUtf8 ? "" : undefined}
        data-byte-target={index === target ? "" : undefined}
      >
        {text.slice(at, at + 2)}
      </span>,
    );
    cursor = at + 2;
  }
  return (
    <Fragment key={start}>
      {parts}
      {text.slice(cursor)}
    </Fragment>
  );
}
function selectionContent(
  data: Evidence,
  hexPage: string | null,
  target: number | null,
) {
  const parts: ReactNode[] = [];
  let cursor = data.selectedStart;
  function append(end: number, kind?: ClassKind | HeaderField) {
    if (end <= cursor) return;
    if (hexPage !== null && cursor > data.selectedStart) parts.push(" ");
    const text = pageSlice(data, cursor, end, hexPage, target);
    parts.push(
      kind ? (
        <span
          key={kind}
          data-class={kind === "primary" || kind === "cause" ? kind : undefined}
          data-logger={kind === "logger" ? "" : undefined}
          data-message={kind === "message" ? "" : undefined}
        >
          {text}
        </span>
      ) : (
        text
      ),
    );
    cursor = end;
  }
  // The adapter supplies ordered, disjoint byte ranges clipped to this
  // selection. Decode each portion only after slicing on byte boundaries.
  if (data.loggerSpan) {
    append(data.loggerSpan.start);
    append(data.loggerSpan.end, "logger");
  }
  if (data.messageSpan) {
    append(data.messageSpan.start);
    append(data.messageSpan.end, "message");
  }
  for (const span of data.classSpans) {
    append(span.start);
    append(span.end, span.kind);
  }
  append(data.selectedEnd);
  return parts;
}
function lineContinuation(data: Evidence) {
  return [
    data.startsWithSplitCrlf
      ? "首行接续上一段（首字节 LF 与上段 CR 组成 CRLF）"
      : data.continuesPreviousLine && "首行接续上一段",
    data.endsWithSplitCrlf
      ? "末行延续到下一段（末字节 CR 与下段 LF 组成 CRLF）"
      : data.continuesNextLine && "末行延续到下一段",
  ]
    .filter(Boolean)
    .join(" · ");
}
function SourceRanges({ data }: { data: Evidence }) {
  const pageEnd = BigInt(data.start) + BigInt(data.bytes.length);
  const selected = data.selectedEnd - data.selectedStart;
  const continuation = lineContinuation(data);
  return (
    <div className="source-ranges" role="group" aria-label="原文字节范围">
      <div>
        <span className="sample-range">
          样本行 {data.firstLine}–{data.lastLine} · 字节 [{data.sampleStart},{" "}
          {data.sampleEnd})
        </span>
        <small>字节偏移从 0 开始，不含右端</small>
      </div>
      <div>
        <span className="page-range">
          本段字节 [{data.start}, {pageEnd.toString()})
        </span>
        <span className="byte-counts">
          样本 {selected} 字节 · 上下文 {data.bytes.length - selected} 字节
        </span>
        {continuation && (
          <small className="line-continuation">{continuation}</small>
        )}
      </div>
    </div>
  );
}
const selectionHint =
  "选中原文后，点击十六进制或按 Ctrl+Enter 定位选区首字节并查看字节范围";
type OriginalProps = {
  data: Evidence;
  hex: boolean;
  source: RefObject<HTMLPreElement | null>;
  target: number | null;
  located: ByteTarget | null;
  locateSelection: () => boolean;
};

// Read the live selection just before React repartitions the page. A layout
// effect alone would see the shortened range left by the removed text nodes.
type SelectionSnapshot = ReturnType<typeof selectionOffsets>;
class Original extends Component<OriginalProps, unknown, SelectionSnapshot> {
  getSnapshotBeforeUpdate(previous: OriginalProps) {
    const { data, hex, source, target } = this.props;
    if (
      !hex ||
      !previous.hex ||
      previous.data !== data ||
      previous.target === target ||
      !source.current
    )
      return null;
    return selectionOffsets(source.current);
  }

  componentDidUpdate(
    _previous: OriginalProps,
    _state: unknown,
    snapshot: SelectionSnapshot,
  ) {
    const pane = this.props.source.current;
    if (pane && snapshot) restoreHexSelection(pane, snapshot);
  }

  render() {
    return <OriginalPage {...this.props} />;
  }
}

function OriginalPage({
  data,
  hex,
  source,
  target,
  located,
  locateSelection,
}: OriginalProps) {
  const { bytes, selectedStart: a, selectedEnd: b } = data;
  // Moving a marker changes the spans, not the immutable page bytes.
  const hexPage = useMemo(
    () =>
      hex ? bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ") : null,
    [bytes, hex],
  );
  return (
    <pre
      ref={source}
      className="source-text"
      // With pre-wrap, trailing spaces can hang beyond even the scrollable area.
      style={{ whiteSpace: hex ? "pre-wrap" : "break-spaces" }}
      tabIndex={0}
      aria-label="日志原文"
      aria-description={
        [lineContinuation(data), !hex && selectionHint]
          .filter(Boolean)
          .join("。") || undefined
      }
      aria-keyshortcuts={located ? "ArrowLeft ArrowRight" : undefined}
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.altKey ||
          event.metaKey ||
          event.shiftKey
        )
          return;
        if (event.ctrlKey) {
          if (
            event.key === "Enter" &&
            !event.repeat &&
            event.currentTarget === document.activeElement &&
            locateSelection()
          )
            event.preventDefault();
          return;
        }
        if (
          !located ||
          (event.key !== "ArrowLeft" && event.key !== "ArrowRight") ||
          window.getSelection()?.isCollapsed === false
        )
          return;
        event.preventDefault();
        if (event.repeat) return;
        if (event.key === "ArrowLeft") located.previous?.();
        else located.next?.();
      }}
    >
      {pageSlice(data, 0, a, hexPage, target)}
      {hex && a > 0 && a < bytes.length ? " " : ""}
      <mark>{selectionContent(data, hexPage, target)}</mark>
      {hex && b > a && b < bytes.length ? " " : ""}
      {pageSlice(data, b, bytes.length, hexPage, target)}
    </pre>
  );
}
type ByteAnchor = { marker: Element; top: number };
type InspectedEdge = { token: Element; end: boolean; release: () => void };
type ActivityAnchor = ByteAnchor | { edge: InspectedEdge; top: number };
function visibleByte(source: HTMLPreElement | null): ByteAnchor | null {
  if (!source || document.activeElement !== source) return null;
  return byteInView(source);
}
function byteInView(source: HTMLPreElement): ByteAnchor | null {
  const marker = source.querySelector("[data-byte-target]");
  if (!marker) return null;
  const pane = source.getBoundingClientRect();
  const box = marker.getBoundingClientRect();
  // Include the marker's two-pixel outline at both edges.
  if (
    !box.height ||
    box.top - 2 < Math.max(pane.top, viewportTop()) ||
    box.bottom + 2 > Math.min(pane.bottom, window.innerHeight)
  )
    return null;
  return { marker, top: box.top };
}

type ActivityRegionProps = {
  region: Ref<HTMLElement>;
  source: RefObject<HTMLPreElement | null>;
  inspected: RefObject<InspectedEdge | null>;
  state: "pending" | "error" | "ready";
  children: ReactNode;
};

// Measure immediately before the loading notice changes. An earlier measurement
// could undo a manual scroll, and a layout effect alone sees only the new bounds.
class ActivityRegion extends Component<
  ActivityRegionProps,
  unknown,
  ActivityAnchor | null
> {
  getSnapshotBeforeUpdate(previous: ActivityRegionProps) {
    if (previous.state !== "pending" || this.props.state === "pending")
      return null;
    const source = this.props.source.current;
    const edge = this.props.inspected.current;
    if (!edge) return visibleByte(source);
    if (
      !source ||
      document.activeElement !== source ||
      window.getSelection()?.isCollapsed === false
    )
      return null;
    const box = visibleEdge(source, edge);
    return box ? { edge, top: box.top } : null;
  }

  componentDidUpdate(
    _previous: ActivityRegionProps,
    _state: unknown,
    anchor: ActivityAnchor | null,
  ) {
    if (!anchor) return;
    const source = this.props.source.current;
    if (!source || document.activeElement !== source) return;
    let top: number;
    if ("edge" in anchor) {
      if (
        this.props.inspected.current !== anchor.edge ||
        !source.contains(anchor.edge.token)
      )
        return;
      // The activity update may already have pushed the fragment out of view.
      const box = edgeFragment(anchor.edge);
      if (!box?.height) return;
      top = box.top;
    } else {
      if (source.querySelector("[data-byte-target]") !== anchor.marker) return;
      top = anchor.marker.getBoundingClientRect().top;
    }
    const shift = Math.round(top - anchor.top);
    if (shift) window.scrollBy(0, shift);
  }

  render() {
    const { state, region, children } = this.props;
    const ready = state === "ready";
    return (
      <aside
        ref={region}
        tabIndex={-1}
        data-pattern-activity=""
        className={ready ? "activity" : undefined}
        aria-label={ready ? "模式活动" : "模式活动状态"}
      >
        {children}
      </aside>
    );
  }
}

function Activity({
  doc,
  index,
  invalidate,
  locate,
  source,
  inspected,
}: {
  doc: Summary;
  index: number;
  invalidate: Invalidate;
  locate: Locate;
  source: RefObject<HTMLPreElement | null>;
  inspected: RefObject<InspectedEdge | null>;
}) {
  const { data, error, region, recovery } = useActivityRead(
    useCallback(
      () => readPatternActivity({ id: doc.id, index }),
      [doc.id, index],
    ),
    invalidate,
  );
  if (!data)
    return (
      <ActivityRegion
        region={region}
        source={source}
        inspected={inspected}
        state={error ? "error" : "pending"}
      >
        <LoadState label="模式活动" {...recovery} />
      </ActivityRegion>
    );
  const { range } = data;
  const zone = doc.utc ? "UTC" : "日志本地时间";
  let peakLabel = "峰值";
  if (range && range.first.start !== range.last.start) {
    if (range.peak.start === range.first.start) peakLabel = "最早 · 峰值";
    if (range.peak.start === range.last.start) peakLabel = "最晚 · 峰值";
  }
  function action(label: string, target: ActivityMinute, count: string) {
    const time = stamp(target.start).slice(0, -3);
    const occurrences = `${number(count)} 次`;
    return (
      <button
        aria-label={`定位此模式${label}，${time} ${zone}，${occurrences}`}
        title="在时间线中查看这一分钟，保留全文件样本"
        onClick={() => locate(target)}
      >
        {label} <time>{time}</time> · <b>{occurrences}</b>
      </button>
    );
  }
  return (
    <ActivityRegion
      region={region}
      source={source}
      inspected={inspected}
      state="ready"
    >
      <div>
        <strong>此模式 · 全文件 · {zone}</strong>
        {range ? (
          <span>活跃 {data.activeMinutes.toLocaleString("zh-CN")} 分钟</span>
        ) : (
          <span>没有可定位的分钟</span>
        )}
        {data.untimed !== "0" && (
          <span>无有效时间 {number(data.untimed)} 次</span>
        )}
      </div>
      {range && (
        <div>
          {range.first.start !== range.peak.start &&
            action("最早", range.first, range.firstCount)}
          {action(peakLabel, range.peak, range.count)}
          {range.last.start !== range.peak.start &&
            action("最晚", range.last, range.lastCount)}
        </div>
      )}
    </ActivityRegion>
  );
}
type HeaderField = "logger" | "message";
type HeaderEdge = `${HeaderField}${"Start" | "End"}`;
type ClassEdge = ClassKind | `${ClassKind}End`;
type SourceTarget =
  | ClassEdge
  | HeaderEdge
  | "tail"
  | "segment"
  | "invalid"
  | "byte";
function containsByte(data: Evidence, offset: string) {
  const relative = BigInt(offset) - BigInt(data.start);
  return relative >= 0n && relative < BigInt(data.bytes.length);
}
function byteStatus(source: HTMLPreElement) {
  return source.parentElement?.querySelector('.byte-jump [role="status"]');
}
function reserveByteStatus(
  source: HTMLPreElement,
  status: Element,
  top: number,
) {
  const space =
    top +
    source.getBoundingClientRect().top -
    status.getBoundingClientRect().top;
  source.style.setProperty("--byte-status-space", `${Math.ceil(space)}px`);
}
function revealSource(
  source: HTMLPreElement | null,
  target: SourceTarget,
  focus: boolean,
) {
  if (!source) return;
  const status = focus && target === "byte" ? byteStatus(source) : null;
  const top = status ? viewportTop() : 0;
  if (status) {
    // At the last byte there is no inner scroll left to make room for
    // the readout. Size the pane before positioning the marker.
    reserveByteStatus(source, status, top);
  }
  let mark: Element | null = null;
  if (target === "segment") {
    source.scrollTop = 0;
  } else {
    const selectors = {
      tail: "mark",
      invalid: "[data-invalid-byte]",
      byte: "[data-byte-target]",
      loggerStart: "mark [data-logger]",
      loggerEnd: "mark [data-logger]",
      messageStart: "mark [data-message]",
      messageEnd: "mark [data-message]",
      primary: 'mark [data-class="primary"]',
      primaryEnd: 'mark [data-class="primary"]',
      cause: 'mark [data-class="cause"]',
      causeEnd: 'mark [data-class="cause"]',
    };
    mark = source.querySelector(selectors[target]);
    if (!mark) return;
    const token = mark.getBoundingClientRect();
    const viewport = source.getBoundingClientRect();
    source.scrollTop +=
      target === "tail" || target.endsWith("End")
        ? token.bottom - viewport.bottom + 8
        : token.top - viewport.top - 32;
  }
  if (focus) {
    source.focus({ preventScroll: true });
    source.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (status) revealByteStatus(source, status, top);
  }
  return mark;
}
function edgeFragment({ token, end }: InspectedEdge) {
  // A wrapped class or header can be taller than the reader. Only the
  // fragment at the requested edge has to fit.
  const fragments = token.getClientRects();
  return fragments[end ? fragments.length - 1 : 0];
}
function visibleEdge(pane: HTMLPreElement, inspected: InspectedEdge) {
  const edge = edgeFragment(inspected);
  if (!edge?.height) return null;
  const box = pane.getBoundingClientRect();
  if (
    edge.top < Math.max(box.top, viewportTop()) ||
    edge.bottom > Math.min(box.bottom, window.innerHeight)
  )
    return null;
  return edge;
}
function revealByteStatus(
  source: HTMLPreElement,
  status: Element,
  top: number,
) {
  // If even the minimum pane is too tall, keep the marker in view.
  const clipped = Math.ceil(top - status.getBoundingClientRect().top);
  if (clipped <= 0) return true;
  const marker = source.querySelector("[data-byte-target]");
  if (
    !marker ||
    marker.getBoundingClientRect().bottom + clipped + 4 > window.innerHeight
  )
    return false;
  window.scrollBy(0, -clipped);
  return true;
}

// Snapshot the pair before the sticky banner takes focus. Native scroll
// anchoring can change scrollY without moving the readout on screen.
export function replacementReadout(
  source: Element | null,
  transfer: "register" | "cancel" = "register",
) {
  if (!(source instanceof HTMLPreElement)) return;
  // On a direct transfer to Cancel the pane has just lost focus.
  const anchor =
    transfer === "cancel" ? byteInView(source) : visibleByte(source);
  const status = byteStatus(source);
  if (!anchor || !status || window.getSelection()?.isCollapsed === false)
    return;
  const { marker } = anchor;
  const position = () => ({
    y: status.getBoundingClientRect().top,
    scroll: source.scrollTop,
    space: source.style.getPropertyValue("--byte-status-space"),
  });
  const original = position();
  if (original.y < viewportTop()) return;
  const { innerWidth, innerHeight } = window;
  let last = original;
  const current = () =>
    status.isConnected &&
    source.contains(marker) &&
    source.style.getPropertyValue("--byte-status-space") === last.space;
  const unchanged = () =>
    window.innerWidth === innerWidth &&
    window.innerHeight === innerHeight &&
    window.getSelection()?.isCollapsed !== false &&
    source.scrollTop === last.scroll &&
    Math.abs(status.getBoundingClientRect().top - last.y) <= 1;

  return {
    current,
    fit() {
      if (!current() || !unchanged()) return;
      if (
        transfer === "register" &&
        last === original &&
        document.activeElement !== source
      )
        return;
      const top = viewportTop();
      if (!revealByteStatus(source, status, top)) {
        // At the end of the page make room without jumping or focusing
        // the reader. Move only the portion clipped by the shorter pane.
        reserveByteStatus(source, status, top);
        const shift = Math.ceil(top - status.getBoundingClientRect().top);
        const pane = source.getBoundingClientRect();
        const byte = marker.getBoundingClientRect();
        const excess = Math.ceil(
          byte.bottom + 4 - Math.min(pane.bottom, innerHeight - shift),
        );
        if (byte.top - excess - 2 < pane.top) {
          // A very tall readout would push the byte above the pane.
          source.style.setProperty("--byte-status-space", last.space);
          return;
        }
        if (excess > 0) source.scrollTop += excess;
        revealByteStatus(source, status, top);
      }
      last = position();
    },
    restore(ownsFocus: boolean) {
      if (last === original || !current()) return;
      const resume = ownsFocus && unchanged();
      if (last.space !== original.space)
        source.style.setProperty("--byte-status-space", original.space);
      if (resume) {
        source.scrollTop = original.scroll;
        const delta = Math.round(
          status.getBoundingClientRect().top - original.y,
        );
        if (delta) window.scrollBy(0, delta);
      }
      // Native focus scrolling would undo either the restoration above
      // or the user's deliberate scroll while Cancel had focus.
      return ownsFocus;
    },
  };
}

function followByteOnResize(pane: HTMLPreElement) {
  const status = byteStatus(pane);
  const reveal = () => revealSource(pane, "byte", true);
  return followVisibleOnResize(
    pane,
    pane,
    () => !!visibleByte(pane),
    reveal,
    status
      ? {
          // The readout always precedes the pane. When the marker fits,
          // only the upper edge of the readout can be clipped.
          inView: () => status.getBoundingClientRect().top >= viewportTop(),
          reveal: () => {
            // Keep the inner scroll unless the last row needs a shorter pane.
            if (!revealByteStatus(pane, status, viewportTop())) reveal();
          },
        }
      : undefined,
  );
}
function SampleMinute({
  target,
  count,
  sampleTime,
  bucket,
  utc,
  locate,
}: {
  target: ActivityMinute | null;
  count: string | null;
  sampleTime: string | null;
  bucket: number | null;
  utc: boolean;
  locate: Locate;
}) {
  const destination = useId();
  const comparison = useId();
  const zone = utc ? "UTC" : "日志本地时间";
  const outside = bucket !== null && target?.start !== bucket;
  return (
    <div className="sample-minute" role="group" aria-label="全文件样本时间">
      {target ? (
        <>
          {sampleTime && (
            <span>
              样本时间 <span className="sample-clock">{sampleTime}</span>
              {!utc && " 日志本地时间"}
            </span>
          )}
          <span id={destination}>
            样本分钟 <time>{stamp(target.start).slice(0, -3)}</time> · {zone}
            {count && (
              <>
                {" "}
                · <b>此模式 {number(count)} 次</b>
              </>
            )}
          </span>
          {outside ? (
            <span className="sample-spacing" id={comparison}>
              <strong className="outside">不在当前分钟</strong>（
              <time>{stamp(bucket).slice(0, -3)}</time> {zone}）· 样本分钟
              {minuteSpacing(bucket, target.start)}
            </span>
          ) : (
            bucket !== null && <strong id={comparison}>属于当前分钟</strong>
          )}
          <button
            aria-describedby={
              bucket === null ? destination : `${destination} ${comparison}`
            }
            onClick={() => locate(target)}
          >
            定位样本分钟
          </button>
        </>
      ) : (
        <span>样本无有效时间，无法定位分钟</span>
      )}
    </div>
  );
}
function HeaderDetail({
  field,
  group,
  jump,
}: {
  field: HeaderField;
  group: Group;
  jump: (target: HeaderEdge | "byte", offset: string) => void;
}) {
  const logger = field === "logger";
  const range = logger ? group.loggerRange : group.messageRange;
  if (logger && !range) return null;
  const direction = logger ? group.loggerDirection : group.messageDirection;
  const special = logger ? group.loggerSpecial : group.messageSpecial;
  const label = logger ? "首个样本 Logger" : "首个样本消息";
  const locate = logger ? "定位首个样本 Logger " : "定位首个样本消息";
  const action = logger ? "Logger " : "消息";
  function inspect(name: string, character?: PreviewCharacter) {
    if (!character) return null;
    const { offset, codePoint } = character;
    const code = unicodeLabel(codePoint);
    return (
      <button
        aria-label={`${name} · ${previewLabels[field]} · ${code}`}
        title={`在十六进制中查看字节 ${offset}`}
        onKeyDown={preventRepeatedEnter}
        onClick={() => jump("byte", offset)}
      >
        {name} {code}
      </button>
    );
  }
  return (
    <div className={`${field}-detail`} role="group" aria-label={label}>
      {range ? (
        <>
          <strong>首个样本 · {logger ? "Logger" : "消息预览"}</strong>
          <span>
            字节 [{range.start}, {range.end})
          </span>
          {range.truncated && (
            <span>{logger ? "Logger 预览已截断" : "预览已截断"}</span>
          )}
          <button
            aria-label={`${locate}开头`}
            onClick={() => jump(`${field}Start`, range.start)}
          >
            {action}开头
          </button>
          <button
            aria-label={`${locate}末尾`}
            onClick={() =>
              jump(`${field}End`, (BigInt(range.end) - 1n).toString())
            }
          >
            {action}末尾
          </button>
          <PreviewEncoding
            group={group}
            field={field}
            locate={(offset) => jump("byte", offset)}
          />
          {inspect("定位方向控制符", direction)}
          {inspect("定位特殊字符", special)}
          {!logger && (
            <PreviewText
              field="detail"
              value={group.message}
              truncated={range.truncated}
            />
          )}
        </>
      ) : (
        <span>首个样本 · 空消息</span>
      )}
    </div>
  );
}
function ExceptionDetail({
  exception,
  jump,
}: {
  exception: Group["exception"];
  jump: (kind: ClassEdge, page: number) => void;
}) {
  if (!exception) return null;
  function link(kind: ClassKind, label: string) {
    const target = exception?.[kind];
    if (!target) return null;
    const start = (
      <button onClick={() => jump(kind, target.page)}>
        首个样本 · {label} <code>{target.name}</code>
      </button>
    );
    const { endPage } = target;
    if (endPage === undefined) return start;
    return (
      <div className="class-edges">
        {start}
        <button
          aria-label={`定位首个样本${label}类名末尾`}
          onClick={() => jump(`${kind}End`, endPage)}
        >
          {label}类名末尾
        </button>
      </div>
    );
  }
  return (
    <aside className="exception-detail" aria-label="模式异常信息">
      {exception.partial && <strong>异常链部分识别</strong>}
      {link("primary", "主异常")}
      {link("cause", "主链最深原因")}
    </aside>
  );
}
function NoticeSteps({
  kind,
  data,
  target,
  locate,
}: {
  kind: "invalid" | "direction";
  data: Evidence;
  target: number | null;
  locate: (offset: string) => void;
}) {
  const direction = kind === "direction";
  const first = direction ? data.directionControl?.index : data.invalidUtf8;
  const starts = direction
    ? data.directionControl?.starts
    : data.invalidUtf8Starts;
  if (!starts || first == null) return null;
  const from = target ?? first;
  let previous: number | undefined;
  let next: number | undefined;
  let count = 0;
  let ordinal = 0;
  // Read the page bitmap directly, without a list or marker per sequence.
  for (const [i, word] of starts.entries()) {
    if (!word) continue;
    for (let bit = 0; bit < 32; bit++) {
      if (!(word & (1 << bit))) continue;
      const index = i * 32 + bit;
      count++;
      if (index < from) previous = index;
      else if (index === from) ordinal = count;
      else next ??= index;
    }
  }
  const address = (index: number) =>
    (BigInt(data.start) + BigInt(index)).toString();
  function code(index: number) {
    if (!direction) return "";
    // Only decode at a Rust-verified control start. All such scalars use
    // two or three bytes, regardless of malformed bytes on either side.
    const scalar = bytesText(data.bytes.slice(index, index + 3)).codePointAt(
      0,
    )!;
    return " · " + unicodeLabel(scalar);
  }
  function step(label: string, index?: number) {
    return (
      <button
        aria-label={label + (direction ? "方向控制符" : "无效 UTF-8")}
        title={
          index !== undefined
            ? `定位到字节 ${address(index)}${code(index)}`
            : undefined
        }
        disabled={index === undefined}
        onClick={() => index !== undefined && locate(address(index))}
      >
        {label}
      </button>
    );
  }
  return (
    <div
      className={kind + "-steps"}
      role="group"
      aria-label={direction ? "本段方向控制符" : "本段无效 UTF-8 序列"}
    >
      <span aria-live="polite" aria-atomic="true">
        本段共 {count.toLocaleString("zh-CN")} 处 ·{" "}
        {target === null
          ? "从首处起"
          : ordinal
            ? `已定位第 ${ordinal.toLocaleString("zh-CN")} 处${code(target)}`
            : `从字节 ${address(target)} 起`}
      </span>
      {step("上一处", previous)}
      {step("下一处", next)}
    </div>
  );
}

function DirectionNotice({
  data,
  target,
  locate,
}: {
  data: Evidence;
  target: number | null;
  locate: (offset: string) => void;
}) {
  if (!data.directionControl) return null;
  const { index, codePoint } = data.directionControl;
  const offset = (BigInt(data.start) + BigInt(index)).toString();
  const code = unicodeLabel(codePoint);
  return (
    <div className="direction-notice" role="note" aria-label="原文方向提示">
      <span>
        本段首个方向控制符 <code>{code}</code> · 字节 {offset} ·{" "}
        {index >= data.selectedStart && index < data.selectedEnd
          ? "样本内"
          : "样本外"}
      </span>
      <span>文字显示顺序可能与存储顺序不同。</span>
      <button onClick={() => locate(offset)}>定位方向控制符</button>
      <NoticeSteps
        kind="direction"
        data={data}
        target={target}
        locate={locate}
      />
    </div>
  );
}
function SampleHome({
  source,
  page,
  marked,
  onReturn,
}: {
  source: RefObject<HTMLPreElement | null>;
  page: number | null;
  marked: boolean;
  onReturn: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [scrolled, setScrolled] = useState(false);
  // Only this control needs to render when the first line leaves the pane.
  // Read its initial position after Previous and jump layout effects run.
  useEffect(() => {
    const pane = source.current;
    if (page !== 0 || !pane) {
      setScrolled(false);
      return;
    }
    const update = () => setScrolled(pane.scrollTop > 0);
    update();
    pane.addEventListener("scroll", update);
    return () => pane.removeEventListener("scroll", update);
  }, [page, source]);
  useLayoutEffect(() => {
    // Removing the byte status can move the pager above the viewport.
    if (!marked && document.activeElement === button.current)
      button.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [marked]);
  const available = page !== null && (page !== 0 || marked || scrolled);
  return (
    <button
      ref={button}
      className="sample-home"
      aria-disabled={!available}
      title={page === 0 && !available ? "已在样本开头" : undefined}
      onClick={() => {
        if (!available) return;
        if (page === 0 && source.current) {
          source.current.scrollTop = 0;
          setScrolled(false);
        }
        onReturn();
      }}
    >
      回到样本
    </button>
  );
}
function controlSize(control: Element | null) {
  if (!control) return;
  const { width, height } = control.getBoundingClientRect();
  return { width, height };
}
function pagerSpace(nav: HTMLElement) {
  return {
    height: nav.getBoundingClientRect().height,
    segment: controlSize(nav.querySelector(".page-jump")),
    tail: controlSize(nav.querySelector(".sample-home + button")),
  };
}
type SourcePosition = {
  request: number | string;
  alignEnd?: boolean;
  reserved?: ReturnType<typeof pagerSpace>;
};
function SourcePanel({
  doc,
  busy,
  group,
  bucket,
  heading,
  returnToPattern,
  invalidate,
  locate,
}: {
  doc: Summary;
  busy: boolean;
  group: Group;
  bucket: number | null;
  heading: RefObject<HTMLHeadingElement | null>;
  returnToPattern: () => void;
  invalidate: Invalidate;
  locate: Locate;
}) {
  const [sample, setSample] = useState<Sample>("first");
  // A page number is sample-relative. An absolute offset always travels as a
  // decimal string. Moving the marker within this page must not change the read.
  const [{ request, alignEnd, reserved }, navigate] = useState<SourcePosition>({
    request: 0,
  });
  const [marker, setMarker] = useState<ByteMarker | null>(null);
  const address = marker?.address ?? null;
  const [hex, setHex] = useState(false);
  const source = useRef<HTMLPreElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const waitingScroll = useRef<number | null>(null);
  const navigation = useRef<HTMLElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const pending = useRef<{
    target: SourceTarget | "retry";
    ownsFocus: boolean;
  } | null>(null);
  const textByte = useRef<{ page: Evidence; index: number } | null>(null);
  const inspected = useRef<InspectedEdge | null>(null);
  const res = useRead(
    useCallback(
      () =>
        readSource({ id: doc.id, index: group.index, sample }, request, {
          bytes: doc.bytes,
          utc: doc.utc,
        }),
      [doc.id, doc.bytes, doc.utc, group.index, sample, request],
    ),
    invalidate,
  );
  const data = res.data?.evidence;
  const page = res.data?.page ?? (typeof request === "number" ? request : 0);
  const targetByte =
    data && address !== null
      ? Number(BigInt(address) - BigInt(data.start))
      : null;
  useLayoutEffect(() => {
    // A jump during replacement can outlive the banner whose height it
    // reserved. Refit the current readout without replaying the jump.
    const pane = source.current;
    if (busy || !pane?.style.getPropertyValue("--byte-status-space")) return;
    const status = byteStatus(pane);
    if (status) reserveByteStatus(pane, status, viewportTop());
  }, [busy]);
  useLayoutEffect(() => {
    if (address === null)
      source.current?.style.removeProperty("--byte-status-space");
    const target = textByte.current;
    textByte.current = null;
    if (!hex && target && target.page === data && source.current)
      revealTextByte(source.current, data.bytes, target.index);
  }, [data, hex, address]);
  useLayoutEffect(() => {
    if (!data && !res.error) {
      waitingScroll.current = window.scrollY;
      return;
    }
    const initial = waitingScroll.current;
    waitingScroll.current = null;
    if (reader.current) reader.current.style.minHeight = "";
    // Previous should show the lines immediately before the page we left.
    if (data && source.current)
      source.current.scrollTop = alignEnd ? source.current.scrollHeight : 0;
    // The heading can be far above a visible pager. Only retire the reveal
    // after scrolling back past the entire panel. Keep the jump for retry.
    if (initial !== null && window.scrollY < initial) {
      const panel = reader.current?.closest("section");
      if (panel && panel.getBoundingClientRect().top >= window.innerHeight) {
        if (pending.current) pending.current.ownsFocus = false;
        return;
      }
    }
    const active = document.activeElement;
    if (active && navigation.current?.contains(active)) {
      active.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [data, res.error, alignEnd, request, sample]);
  // A jump owns the edge only while this view keeps uninterrupted focus.
  // Re-entering the reader later is ordinary browsing.
  useLayoutEffect(
    () => () => inspected.current?.release(),
    [data, hex, marker],
  );
  const revealJump = useCallback((target: SourceTarget, focus: boolean) => {
    inspected.current?.release();
    const pane = source.current;
    const token = revealSource(pane, target, focus);
    if (
      !focus ||
      !pane ||
      document.activeElement !== pane ||
      !token?.matches("[data-class], [data-logger], [data-message]")
    )
      return;
    const release = () => {
      stop();
      pane.removeEventListener("blur", release);
      inspected.current = null;
    };
    const edge = { token, end: target.endsWith("End"), release };
    const stop = followVisibleOnResize(
      pane,
      pane,
      () => !!visibleEdge(pane, edge),
      () => revealSource(pane, target, true),
    );
    pane.addEventListener("blur", release);
    inspected.current = edge;
  }, []);
  useLayoutEffect(() => {
    if (!pending.current) return;
    const { target, ownsFocus } = pending.current;
    const focused = ownsFocus && document.activeElement === heading.current;
    if (!data) {
      if (res.error && focused) focusReadRetry(retryButton.current);
      return;
    }
    pending.current = null;
    if (target === "retry") {
      if (focused) focusAndReveal(source.current);
    } else {
      revealJump(target, focused);
    }
  }, [data, res.error, hex, heading, marker, revealJump]);
  useLayoutEffect(() => {
    const pane = source.current;
    if (data && address !== null && pane) return followByteOnResize(pane);
  }, [data, address]);
  function changeMode(nextHex: boolean) {
    if (hex === nextHex) return;
    // Across annotations a native selection can survive a format change,
    // select unrelated content and block Escape or the first byte step.
    const selection = window.getSelection();
    if (
      selection?.rangeCount === 1 &&
      !selection.isCollapsed &&
      source.current?.contains(selection.getRangeAt(0).commonAncestorContainer)
    )
      selection.removeAllRanges();
    setHex(nextHex);
  }
  function startJump(target: SourceTarget) {
    if (target === "byte" || target === "invalid") changeMode(true);
    heading.current?.focus({ preventScroll: true });
    pending.current = { target, ownsFocus: true };
  }
  function locateByte(offset: string, range = marker?.range) {
    if (!data) return;
    startJump("byte");
    if (
      range &&
      (BigInt(offset) < BigInt(range.start) ||
        BigInt(offset) >= BigInt(range.end))
    )
      range = undefined;
    setMarker({ address: offset, range });
    if (!containsByte(data, offset)) navigate({ request: offset });
  }
  function adjacentByte(delta: bigint) {
    if (address === null) return;
    const offset = BigInt(address) + delta;
    if (offset >= 0n && offset < BigInt(doc.bytes))
      return () => locateByte(offset.toString());
  }
  function locateSelection() {
    if (hex || !data || !source.current) return false;
    const range = selectedSourceRange(source.current, data);
    if (!range) return false;
    locateByte(range.start, range);
    return true;
  }
  function toggleMode() {
    if (locateSelection()) return;
    if (hex && targetByte !== null && data)
      textByte.current = { page: data, index: targetByte };
    setMarker(null);
    changeMode(!hex);
  }
  const located =
    data && marker && targetByte !== null
      ? {
          marker,
          value: data.bytes[targetByte],
          unit: byteUnit(data, targetByte),
          selected:
            targetByte >= data.selectedStart && targetByte < data.selectedEnd,
          previous: adjacentByte(-1n),
          next: adjacentByte(1n),
        }
      : null;
  function revealLocal(target: Exclude<SourceTarget, "byte">) {
    const switchMode = target === "invalid" && !hex;
    if (!marker && !switchMode) {
      revealJump(target, true);
      return;
    }
    // Removing a marker can grow the pane. Position the destination
    // after layout, just as when changing mode or fetching a page.
    startJump(target);
    setMarker(null);
  }
  function jump(
    ...[target, destination]:
      | [ClassEdge | "tail" | "segment", number]
      | [HeaderEdge | "byte", string]
  ) {
    // Only the first sample owns the representative's header and class ranges.
    const nextSample =
      target === "tail" || target === "segment" ? sample : "first";
    const samePage =
      sample === nextSample &&
      (data && typeof destination === "string"
        ? containsByte(data, destination)
        : (res.data?.page ?? request) === destination);
    if (samePage && data) {
      if (target === "byte") return locateByte(destination);
      return revealLocal(target);
    }
    if (samePage && res.error && res.error.kind !== "retryable") return;
    startJump(target);
    setMarker(target === "byte" ? { address: destination } : null);
    if (samePage && res.error) res.retry();
    setSample(nextSample);
    navigate({ request: destination });
  }
  function turnPage(destination: SourcePosition) {
    const panel = reader.current;
    // Preserve wrapping and spacing without leaving the old segment form
    // or tail button mounted while a page request is in flight.
    const nav = navigation.current;
    const reserved = nav ? pagerSpace(nav) : undefined;
    if (panel)
      panel.style.minHeight = panel.getBoundingClientRect().height + "px";
    setMarker(null);
    navigate({ ...destination, reserved });
  }
  function pageButton(
    label: string,
    destination: SourcePosition,
    available: boolean,
    boundary: string,
  ) {
    // Keep the focused button mounted and focusable even when we reach
    // a boundary. The guard also covers activation during an in-flight read.
    return (
      <button
        aria-disabled={!available}
        title={data && !available ? boundary : undefined}
        onClick={() => {
          if (available) turnPage(destination);
        }}
      >
        {label}
      </button>
    );
  }
  function handleReturn(event: KeyboardEvent<HTMLElement>) {
    // Escape in an input belongs to its draft. Leave native selections
    // alone so inspecting or copying text never moves focus to the list.
    const target = document.activeElement;
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.repeat ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      target !== event.target ||
      (target !== heading.current &&
        target !== source.current &&
        !target.matches("button, [data-pattern-activity]")) ||
      window.getSelection()?.isCollapsed === false
    )
      return;
    event.preventDefault();
    returnToPattern();
  }
  const canRetry = res.error?.kind === "retryable";
  const loading = !data && !res.error;
  // Long previews and exception details can push the read notice below the
  // viewport. Keep its state visible at the existing keyboard entry point.
  function shortcutLabel() {
    if (loading) return "正在读取";
    if (canRetry) return "跳到重试";
    if (!data) return "读取失败";
    return located ? "跳到标记" : "跳到原文";
  }
  const space = loading ? reserved : undefined;
  const pageClass = data && !hex ? "text-page" : undefined;
  return (
    <section className="panel evidence" onKeyDown={handleReturn}>
      <header>
        <div>
          <div className="reader-title">
            <h2
              ref={heading}
              tabIndex={-1}
              onBlur={() => {
                // Re-entering this heading is a new action. Keep the exact
                // destination, but don't let the earlier read move focus.
                if (pending.current) pending.current.ownsFocus = false;
              }}
            >
              原文上下文
            </h2>
            <button
              aria-keyshortcuts="Escape"
              title="在原文面板按 Esc 返回所选模式"
              onClick={returnToPattern}
            >
              返回所选模式 <kbd aria-hidden="true">Esc</kbd>
            </button>
            <button
              disabled={!data && !canRetry}
              onKeyDown={preventRepeatedEnter}
              onClick={() => {
                if (located) revealSource(source.current, "byte", true);
                else if (canRetry) focusReadRetry(retryButton.current);
                else focusAndReveal(source.current);
              }}
            >
              {shortcutLabel()}
            </button>
          </div>
          <p>
            <PreviewText
              field="logger"
              value={group.logger}
              truncated={group.loggerRange?.truncated}
            />{" "}
            · 全文件样本
          </p>
        </div>
        <div className="segmented" aria-label="全文件样本">
          {(["first", "last"] as const).map((s) => (
            <button
              key={s}
              aria-pressed={sample === s}
              disabled={s === "last" && group.global === "1"}
              title={
                s === sample && res.error && request !== 0
                  ? "改为读取当前样本的首段"
                  : undefined
              }
              onKeyDown={preventRepeatedEnter}
              onClick={() => {
                // Preserve the read and its exact destination. After a failed
                // jump or page turn the pager is disabled, so allow a return.
                if (s === sample && (!res.error || request === 0)) return;
                pending.current = null;
                setMarker(null);
                setSample(s);
                navigate({ request: 0 });
              }}
            >
              {s === "first" ? "首个样本" : "末个样本"}
            </button>
          ))}
        </div>
      </header>
      <HeaderDetail field="logger" group={group} jump={jump} />
      <HeaderDetail field="message" group={group} jump={jump} />
      <ExceptionDetail exception={group.exception} jump={jump} />
      <Activity
        doc={doc}
        index={group.index}
        invalidate={invalidate}
        locate={locate}
        source={source}
        inspected={inspected}
      />
      <div ref={reader} className={loading ? "source-loading" : pageClass}>
        {data ? (
          <>
            <SampleMinute
              target={data.sampleMinute}
              count={data.sampleMinuteCount}
              sampleTime={data.sampleTime}
              bucket={bucket}
              utc={doc.utc}
              locate={locate}
            />
            <div className="source-toolbar">
              <SourceRanges data={data} />
              {(data.sampleEndPage > 0 || page !== 0) && (
                <b>
                  {page < 0
                    ? "样本之前"
                    : page > data.sampleEndPage
                      ? "样本之后"
                      : `样本第 ${page + 1} / ${data.sampleEndPage + 1} 段`}
                </b>
              )}
              <button
                aria-pressed={hex}
                aria-keyshortcuts={hex ? undefined : "Control+Enter"}
                title={hex ? "返回文本" : selectionHint}
                onKeyDown={preventRepeatedEnter}
                onClick={toggleMode}
              >
                十六进制
              </button>
            </div>
            <ByteJump
              key={address ?? ""}
              size={doc.bytes}
              sampleStart={data.sampleStart}
              sampleEnd={data.sampleEnd}
              textMode={!hex}
              target={located}
              locate={locateByte}
            />
            {data.invalidUtf8 != null && (
              <div
                className="encoding-notice"
                role="note"
                aria-label="原文编码提示"
              >
                <span>
                  本段首处无效 UTF-8 · 字节{" "}
                  {(BigInt(data.start) + BigInt(data.invalidUtf8)).toString()} ·{" "}
                  {data.invalidUtf8 >= data.selectedStart &&
                  data.invalidUtf8 < data.selectedEnd
                    ? "样本内"
                    : "样本外"}
                </span>
                <ByteValue value={data.bytes[data.invalidUtf8]} />
                <button onClick={() => revealLocal("invalid")}>
                  定位原始字节
                </button>
                <NoticeSteps
                  kind="invalid"
                  data={data}
                  target={targetByte}
                  locate={locateByte}
                />
              </div>
            )}
            <DirectionNotice
              data={data}
              target={targetByte}
              locate={locateByte}
            />
            <Original
              data={data}
              hex={hex}
              source={source}
              target={targetByte}
              located={located}
              locateSelection={locateSelection}
            />
          </>
        ) : (
          <LoadState
            label="原文"
            error={res.error}
            retryButton={retryButton}
            retry={() => {
              // A retried jump still owns its exact byte or token destination.
              pending.current = {
                target: pending.current?.target ?? "retry",
                ownsFocus: true,
              };
              focusAndReveal(heading.current);
              if (reserved) navigate({ request, alignEnd });
              res.retry();
            }}
          />
        )}
      </div>
      <nav
        className="source-nav"
        aria-label="原文分页"
        aria-busy={loading}
        style={{ minHeight: space?.height }}
        ref={navigation}
      >
        {pageButton(
          "← 上一段",
          { request: page - 1, alignEnd: true },
          !!data?.previous,
          "已到文件开头",
        )}
        {space?.segment && <span aria-hidden="true" style={space.segment} />}
        {data && data.sampleEndPage > 0 && (
          <PageJump
            segment
            label="样本"
            page={page}
            pages={data.sampleEndPage + 1}
            change={(destination) => jump("segment", destination)}
          />
        )}
        <div>
          <SampleHome
            source={source}
            page={data ? page : null}
            marked={!!located}
            onReturn={() => {
              // A byte lookup may already have loaded page zero. Keep its
              // absolute request key so a local return never rereads it.
              if (page === 0) setMarker(null);
              else turnPage({ request: 0 });
            }}
          />
          {space?.tail && <span aria-hidden="true" style={space.tail} />}
          {data && data.sampleEndPage > 0 && (
            <button
              title="查看当前样本最后一段的结尾"
              onClick={() => jump("tail", data.sampleEndPage)}
            >
              样本末尾
            </button>
          )}
        </div>
        {pageButton(
          "下一段 →",
          { request: page + 1 },
          !!data?.next,
          "已到文件末尾",
        )}
      </nav>
    </section>
  );
}
export function Investigation({
  doc,
  open,
  busy,
  paused,
  fileError,
  title: titleRef,
  profileInfo,
  profileExample,
}: {
  doc: Summary;
  open: MouseEventHandler<HTMLButtonElement>;
  title: RefObject<HTMLHeadingElement | null>;
  busy: boolean;
  paused: boolean;
  fileError?: (resume?: () => void) => ReactNode;
  profileInfo: ReactNode;
  profileExample: ReactNode;
}) {
  // App keys this subtree by session ID. A failed replacement keeps this
  // investigation, while a successful one starts with no retired state.
  const [invalid, setInvalid] = useState<DesktopFailure | null>(null);
  const recoveryShown = useRef(false);
  useEffect(() => {
    // Retiring the reader can remove its focused control. A dismissal can
    // commit in the same render, so let App's layout effect restore focus
    // first. Only handle the transition into recovery once per session.
    if (!invalid || recoveryShown.current) return;
    recoveryShown.current = true;
    if (!busy && document.activeElement === document.body)
      focusAndReveal(titleRef.current);
  }, [invalid, busy, titleRef]);
  const heading = useRef<HTMLHeadingElement>(null);
  const selectedMinute = useRef<HTMLButtonElement>(null);
  const patternHeading = useRef<HTMLHeadingElement>(null);
  const selectedPattern = useRef<HTMLButtonElement>(null);
  const firstPattern = useRef<HTMLButtonElement>(null);
  const toPatterns = useRef<HTMLButtonElement>(null);
  const toMinute = useRef<HTMLButtonElement>(null);
  const readerHeading = useRef<HTMLHeadingElement>(null);
  const requestedPattern = useRef<number | null>(null);
  const [layout, setLayout] = useState<ReturnType<typeof minuteLayout>>();
  useEffect(() => {
    if (!layout) return;
    const release = () => setLayout(undefined);
    window.addEventListener("resize", release);
    return () => window.removeEventListener("resize", release);
  }, [layout]);
  const [position, setPosition] = useState<TimelinePosition>({
      page: 0,
      bucket: null,
    }),
    [patternPage, setPatternPage] = useState(0),
    [group, setGroup] = useState<Group | null>(null);
  function viewSource(row: Group) {
    if (group?.index === row.index) {
      focusAndReveal(readerHeading.current, "start");
      return;
    }
    requestedPattern.current = row.index;
    setGroup(row);
  }
  useLayoutEffect(() => {
    // Wait for the heading to mount or the file alert to leave the layout.
    // Neither path depends on completion of a source read.
    if (requestedPattern.current === group?.index)
      focusAndReveal(readerHeading.current, "start");
    requestedPattern.current = null;
  }, [group, fileError]);
  function step(
    { start, timelinePage, patternPage }: ActivityMinute,
    origin: MinuteOrigin,
  ) {
    // Keep the step controls and the reader in place during a page turn.
    const pendingHeight =
      timelinePage !== position.page
        ? heading.current?.closest("section")?.getBoundingClientRect().height
        : undefined;
    setLayout(undefined);
    setPosition({ bucket: start, page: timelinePage, origin, pendingHeight });
    setPatternPage(patternPage);
  }
  if (invalid || doc.bytes === "0") {
    const title = !invalid
      ? "日志文件为空"
      : invalid.kind === "sessionExpired"
        ? "文件会话已失效"
        : "无法继续使用当前日志";
    return (
      <main className="workbench" inert={paused}>
        {fileError?.()}
        <section className={`panel recovery${invalid ? " invalid" : ""}`}>
          <div role={invalid ? "alert" : "status"}>
            <p className="file-kicker">
              <PreviewText field="filename" value={doc.name} />
            </p>
            <h1 ref={titleRef} tabIndex={-1}>
              {title}
            </h1>
            <p>
              {invalid?.message ??
                "文件大小为 0 字节。请选择包含日志内容的文件。"}
            </p>
          </div>
          {profileInfo}
          <button
            className="primary"
            disabled={busy}
            onKeyDown={preventRepeatedEnter}
            onClick={open}
          >
            重新选择文件
          </button>
        </section>
      </main>
    );
  }
  return (
    <main
      className="workbench"
      inert={paused}
      style={{ minHeight: layout?.height }}
    >
      {fileError?.(
        group
          ? () => {
              requestedPattern.current = group.index;
            }
          : undefined,
      )}
      <div className="file-heading">
        <div>
          {profileInfo}
          <h1 ref={titleRef} tabIndex={-1}>
            <PreviewText field="filename" value={doc.name} />
          </h1>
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
      {doc.noHeaders && (
        <div className="format-hint">
          <p role="note">
            未识别到日志头。请核对上方的日志格式，选择匹配的格式后重新打开文件。
          </p>
          {profileExample}
        </div>
      )}
      <div className="columns">
        <TimelinePanel
          doc={doc}
          locatorHeight={layout?.locatorHeight}
          invalidate={setInvalid}
          heading={heading}
          selectedRow={selectedMinute}
          patterns={{
            control: toPatterns,
            key: "ArrowRight",
            follow: () =>
              followScope(
                selectedPattern.current ?? firstPattern.current,
                toMinute.current,
              ),
          }}
          position={position}
          navigation={
            group &&
            position.bucket !== null && (
              <Neighbors
                id={doc.id}
                utc={doc.utc}
                index={group.index}
                bucket={position.bucket}
                timelinePage={position.page}
                selectedMinute={selectedMinute}
                invalidate={setInvalid}
                step={step}
                showGlobal={(page) => {
                  patternHeading.current?.focus();
                  setLayout(undefined);
                  setPosition({ bucket: null, page: position.page });
                  setPatternPage(page);
                }}
              />
            )
          }
          select={(bucket, page = position.page, pointer) => {
            setLayout(pointer && minuteLayout(pointer));
            setPosition({ bucket, page });
            if (bucket !== position.bucket) setPatternPage(0);
            setGroup(null);
          }}
        />
        <PatternPanel
          heading={patternHeading}
          selectedRow={selectedPattern}
          firstRow={firstPattern}
          minute={{
            control: toMinute,
            key: "ArrowLeft",
            follow: () =>
              followScope(selectedMinute.current, toPatterns.current),
          }}
          viewSource={viewSource}
          doc={doc}
          invalidate={setInvalid}
          position={position}
          page={patternPage}
          setPage={setPatternPage}
          group={group}
          choose={setGroup}
        />
      </div>
      {group ? (
        <SourcePanel
          doc={doc}
          busy={busy}
          heading={readerHeading}
          returnToPattern={() =>
            focusAndReveal(selectedPattern.current ?? patternHeading.current)
          }
          group={group}
          bucket={position.bucket}
          key={group.index}
          invalidate={setInvalid}
          locate={(target) => {
            heading.current?.focus();
            step(target, "reader");
          }}
        />
      ) : (
        <section className="panel no-source">
          <h2>原文上下文</h2>
          <p>
            {doc.groups
              ? "选择一个故障模式以查看原始日志。"
              : "当前日志没有可查看的故障模式样本。"}
          </p>
        </section>
      )}
    </main>
  );
}
