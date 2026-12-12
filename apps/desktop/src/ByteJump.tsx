import { useCallback, useId, useState } from "react";
import { useNavigationInput } from "./useNavigationInput";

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
