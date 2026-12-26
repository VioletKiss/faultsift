import { useCallback, useId, useState } from "react";
import { unicodeLabel } from "./direction";
import type { byteUnit, SourceRange } from "./sourceSelection";
import { useNavigationInput } from "./useNavigationInput";

const special: Partial<Record<number, string>> = {
  0: "NUL",
  9: "TAB（制表符）",
  10: "LF（换行）",
  13: "CR（回车）",
  27: "ESC（转义）",
  32: "空格",
  127: "DEL（删除）",
};

const lineLabels = {
  cr: "单独 CR · 行内内容",
  lf: "单独 LF · 行尾",
  crlfStart: "CRLF 行尾 · 第 1/2 字节",
  crlfEnd: "CRLF 行尾 · 第 2/2 字节",
};

function describeByte(value: number) {
  // A single high byte may be part of a valid character.
  if (value > 127) return "非 ASCII 字节";
  return (
    special[value] ??
    (value < 32 ? "ASCII 控制符" : `ASCII “${String.fromCharCode(value)}”`)
  );
}

export function ByteValue({ value }: { value: number }) {
  return (
    <span className="byte-value">
      0x{value.toString(16).padStart(2, "0")} · 十进制 {value} ·{" "}
      {describeByte(value)}
    </span>
  );
}

export type ByteMarker = {
  address: string;
  range?: SourceRange;
};
export type ByteTarget = {
  marker: ByteMarker;
  value: number;
  unit: ReturnType<typeof byteUnit>;
  selected: boolean;
  previous?: () => void;
  next?: () => void;
};

function selectionMembership(
  range: SourceRange,
  sampleStart: string,
  sampleEnd: string,
) {
  const start = BigInt(range.start);
  const end = BigInt(range.end);
  const first = BigInt(sampleStart);
  const limit = BigInt(sampleEnd);
  if (end <= first) return "选区全在样本前";
  if (start >= limit) return "选区全在样本后";
  const before = start < first ? first - start : 0n;
  const after = end > limit ? end - limit : 0n;
  if (!before && !after) return "选区全在样本内";
  const parts = ["选区跨界"];
  if (before) parts.push(`前文 ${before} 字节`);
  parts.push(`样本内 ${end - start - before - after} 字节`);
  if (after) parts.push(`后文 ${after} 字节`);
  return parts.join(" · ");
}

export function ByteJump({
  size,
  sampleStart,
  sampleEnd,
  textMode,
  target,
  locate,
}: {
  size: string;
  sampleStart: string;
  sampleEnd: string;
  textMode: boolean;
  target: ByteTarget | null;
  locate: (offset: string) => void;
}) {
  const marker = target?.marker;
  const address = marker?.address;
  const unit = target?.unit;
  const range = marker?.range;
  const last = range && String(BigInt(range.end) - 1n);
  // An edit belongs to one confirmed jump. Re-entering the reader retains
  // that marker, while an explicit repeat creates a new one at the same byte.
  const [edit, setEdit] = useState<{
    marker: ByteMarker | undefined;
    value: string;
    invalid: boolean;
  } | null>(null);
  const current = edit?.marker === marker ? edit : null;
  const draft = current?.value ?? address ?? "";
  const invalid = current?.invalid ?? false;
  const { input, revealError } = useNavigationInput(
    useCallback(() => {
      setEdit({ marker, value: "", invalid: true });
    }, [marker]),
  );
  const errorId = useId();
  function edge(label: string, offset: bigint, boundary: string) {
    const available = offset >= 0n && offset < BigInt(size);
    const value = offset.toString();
    return (
      <button
        type="button"
        title={available ? `定位到字节 ${value}` : boundary}
        disabled={!available}
        onClick={() => locate(value)}
      >
        {label}
      </button>
    );
  }
  return (
    <form
      className="byte-jump"
      onSubmit={(event) => {
        event.preventDefault();
        if (
          draft.length > 20 ||
          !/^(0|[1-9][0-9]*)$/.test(draft) ||
          BigInt(draft) >= BigInt(size)
        ) {
          setEdit({ marker, value: draft, invalid: true });
          input.current?.focus();
          input.current?.select();
          revealError();
          return;
        }
        setEdit(null);
        locate(draft);
      }}
    >
      <label>
        文件字节偏移
        <input
          ref={input}
          aria-label="文件字节偏移"
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          placeholder="从 0 开始"
          maxLength={21}
          value={draft}
          onChange={(event) => {
            setEdit({
              marker,
              value: event.currentTarget.value,
              invalid: false,
            });
          }}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              setEdit(null);
            }
          }}
        />
      </label>
      <button type="submit">定位字节</button>
      <span className="sample-edges">
        {edge("样本前一字节", BigInt(sampleStart) - 1n, "样本始于文件开头")}
        {edge("样本后一字节", BigInt(sampleEnd), "样本止于文件末尾")}
      </span>
      {textMode && (
        <span className="selection-hint" aria-hidden="true">
          选中原文后按 <kbd>Ctrl+Enter</kbd> 查看选区字节范围
        </span>
      )}
      {target && (
        <span className="byte-steps">
          <button
            type="button"
            aria-label="上一字节"
            title={
              target.previous
                ? "在原文中按左方向键查看上一字节"
                : "已到文件开头"
            }
            disabled={!target.previous}
            onClick={target.previous}
          >
            ← 上一字节
          </button>
          <button
            type="button"
            aria-label="下一字节"
            title={
              target.next ? "在原文中按右方向键查看下一字节" : "已到文件末尾"
            }
            disabled={!target.next}
            onClick={target.next}
          >
            下一字节 →
          </button>
        </span>
      )}
      {target && (
        <span role="status">
          <span className="byte-address">
            字节 {address} · {target.selected ? "样本内" : "样本外"}
          </span>{" "}
          <ByteValue value={target.value} />
          {unit?.line ? (
            <span className="byte-line">{lineLabels[unit.line]}</span>
          ) : (
            unit && (
              <span className="byte-unit">
                {unit.codePoint === null
                  ? "无效 UTF-8"
                  : unicodeLabel(unit.codePoint)}{" "}
                · 第 {unit.position}/{unit.length} 字节
              </span>
            )
          )}
          {range && (
            <>
              <span className="selection-range">
                原文选区 [{range.start}, {range.end}) ·{" "}
                {String(BigInt(range.end) - BigInt(range.start))} 字节
              </span>
              <span className="selection-membership">
                {selectionMembership(range, sampleStart, sampleEnd)}
              </span>
            </>
          )}
        </span>
      )}
      {range && last && range.start !== last && (
        <button
          type="button"
          onClick={() => locate(address === last ? range.start : last)}
        >
          {address === last ? "选区首字节" : "选区末字节"}
        </button>
      )}
      {invalid && (
        <span id={errorId} role="alert">
          请输入 0 到 {(BigInt(size) - 1n).toString()} 之间的整数，不含前导零
        </span>
      )}
    </form>
  );
}
