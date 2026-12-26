import {
  type KeyboardEvent,
  type ReactElement,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { followVisibleOnResize, viewportTop } from "./viewport";

function rowInView(row: HTMLButtonElement, list: HTMLElement) {
  const box = row.getBoundingClientRect();
  const pane = list.getBoundingClientRect();
  // The outline is inset. Allow for rounding at native scroll boundaries.
  return (
    box.height > 0 &&
    box.top >= Math.max(pane.top, viewportTop()) - 0.5 &&
    box.bottom <= Math.min(pane.bottom, window.innerHeight) + 0.5
  );
}

function reveal(row: HTMLButtonElement) {
  row.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const row = event.target;
  if (
    !(row instanceof HTMLButtonElement) ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return;

  let destination: Element | null;
  switch (event.key) {
    case "ArrowUp":
      destination = row.previousElementSibling;
      break;
    case "ArrowDown":
      destination = row.nextElementSibling;
      break;
    case "Home":
      destination = event.currentTarget.firstElementChild;
      break;
    case "End":
      destination = event.currentTarget.lastElementChild;
      break;
    default:
      return;
  }
  event.preventDefault();
  if (destination instanceof HTMLButtonElement) {
    destination.focus({ preventScroll: true });
    reveal(destination);
  }
}

type RowFocus = { tabIndex: number; onFocus: () => void };

export function ResultRows<T>({
  label,
  rows,
  selected,
  children,
}: {
  label: string;
  rows: T[];
  selected: (row: T) => boolean;
  children: (row: T, focus: RowFocus) => ReactElement;
}) {
  // A page is unmounted during a read. Within a page, focus moves without
  // changing selection. On re-entry, return to the investigation's selection.
  const [focused, setFocused] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pane = list.current;
    const row = document.activeElement;
    if (
      focused === null ||
      !pane ||
      !(row instanceof HTMLButtonElement) ||
      row.parentElement !== pane
    )
      return;
    return followVisibleOnResize(
      row,
      pane,
      () => rowInView(row, pane),
      () => reveal(row),
    );
  }, [focused]);
  if (!rows.length) return null;
  const stop = focused ?? Math.max(0, rows.findIndex(selected));
  return (
    <div
      ref={list}
      className="rows"
      role="toolbar"
      aria-label={label}
      aria-orientation="vertical"
      aria-description="上下方向键移动，Home 和 End 到本页首尾，回车或空格选择"
      onKeyDown={moveFocus}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(null);
      }}
    >
      {rows.map((row, index) =>
        children(row, {
          tabIndex: index === stop ? 0 : -1,
          onFocus: () => setFocused(index),
        }),
      )}
    </div>
  );
}
