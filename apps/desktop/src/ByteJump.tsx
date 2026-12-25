import { useCallback, useId, useState } from "react";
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

export function ByteJump({
  size,
  target,
  locate,
}: {
  size: string;
  target: { address: string; value: number; selected: boolean } | null;
  locate: (offset: string) => void;
}) {
  const address = target?.address;
  const [draft, setDraft] = useState(address ?? "");
  const [invalid, setInvalid] = useState(false);
  const input = useNavigationInput(
    useCallback(() => {
      setDraft("");
      setInvalid(true);
    }, []),
  );
  const errorId = useId();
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
          setInvalid(true);
          input.current?.focus();
          input.current?.select();
          return;
        }
        setInvalid(false);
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
            setDraft(event.currentTarget.value);
            setInvalid(false);
          }}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              setDraft(address ?? "");
              setInvalid(false);
            }
          }}
        />
      </label>
      <button type="submit">定位字节</button>
      {target && (
        <span role="status">
          <span className="byte-address">
            字节 {target.address} · {target.selected ? "样本内" : "样本外"}
          </span>{" "}
          <ByteValue value={target.value} />
        </span>
      )}
      {invalid && (
        <span id={errorId} role="alert">
          请输入 0 到 {(BigInt(size) - 1n).toString()} 之间的整数，不含前导零
        </span>
      )}
    </form>
  );
}
