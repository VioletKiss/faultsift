import { useEffect, useId, useRef, useState } from "react";

export function ByteJump({
  size,
  address,
  selected,
  locate,
}: {
  size: string;
  address: string | null;
  selected: boolean;
  locate: (offset: string) => void;
}) {
  const [draft, setDraft] = useState(address ?? "");
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  // Single-line controls can remove line breaks before onChange. Reject the
  // original insertion and clear the draft so Enter cannot submit an old value.
  function rejectLines(text: string | null, event: { preventDefault(): void }) {
    if (text && /[\r\n]/.test(text)) {
      event.preventDefault();
      setDraft("");
      setInvalid(true);
    }
  }
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    const check = (event: InputEvent) => rejectLines(event.data, event);
    field.addEventListener("beforeinput", check);
    return () => field.removeEventListener("beforeinput", check);
  }, []);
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
          onPaste={(event) =>
            rejectLines(event.clipboardData.getData("text/plain"), event)
          }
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
      {address !== null && (
        <span role="status">
          字节 {address} · {selected ? "样本内" : "样本外"}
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
