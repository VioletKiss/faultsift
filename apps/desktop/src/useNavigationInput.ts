import { type KeyboardEvent, useLayoutEffect, useRef } from "react";

// A read can finish and move focus to another control before Enter is released.
export function preventRepeatedEnter(event: KeyboardEvent) {
  if (event.key === "Enter" && event.repeat && !event.nativeEvent.isComposing)
    event.preventDefault();
}

// Single-line fields can remove or replace line breaks before onChange.
// Inspect only the incoming edit, while its original text is still available.
export function useNavigationInput(reject: () => void) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    // The browser can drop a whole surrogate pair when only one code unit
    // fits, leaving a valid destination. Count the edit before truncation.
    const check = (event: Event, text: string | null | undefined) => {
      if (!text) return;
      const { maxLength, selectionStart, selectionEnd } = field;
      const selected = (selectionEnd ?? 0) - (selectionStart ?? 0);
      if (
        (event.cancelable &&
          maxLength >= 0 &&
          field.value.length - selected + text.length > maxLength) ||
        /[\r\n]/.test(text)
      ) {
        event.preventDefault();
        reject();
      }
    };
    const insert = (event: InputEvent) => check(event, event.data);
    const paste = (event: ClipboardEvent) =>
      check(event, event.clipboardData?.getData("text/plain"));
    field.addEventListener("beforeinput", insert);
    field.addEventListener("paste", paste);
    return () => {
      field.removeEventListener("beforeinput", insert);
      field.removeEventListener("paste", paste);
    };
  }, [reject]);
  return input;
}
