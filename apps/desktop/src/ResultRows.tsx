import { type KeyboardEvent, type ReactElement, useState } from "react";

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
    destination.scrollIntoView?.({ block: "nearest", inline: "nearest" });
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
  if (!rows.length) return null;
  const stop = focused ?? Math.max(0, rows.findIndex(selected));
  return (
    <div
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
