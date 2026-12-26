import { type KeyboardEvent, useLayoutEffect, useReducer, useRef } from "react";
import { viewportTop } from "./viewport";

// A read can finish and move focus to another control before Enter is released.
export function preventRepeatedEnter(event: KeyboardEvent) {
  if (event.key === "Enter" && event.repeat && !event.nativeEvent.isComposing)
    event.preventDefault();
}

export function revealNavigationFeedback(
  field: HTMLInputElement,
  feedback: HTMLElement,
) {
  if (document.activeElement !== field) return;
  const box = field.getBoundingClientRect();
  const message = feedback.getBoundingClientRect();
  if (!box.height || !message.height) return;

  // Feedback follows its input. Leave room for the focus
  // outline and prefer the field if the pair cannot fit below the banner.
  const top = viewportTop() + 4;
  const bottom = window.innerHeight - 4;
  const up = Math.floor(box.top - top);
  const edge =
    message.bottom - box.top <= bottom - top ? message.bottom : box.bottom;
  const down = Math.ceil(edge - bottom);
  if (up < 0) window.scrollBy(0, up);
  else if (down > 0 && down <= up) window.scrollBy(0, down);
}

// Single-line fields can remove or replace line breaks before onChange.
// Inspect only the incoming edit, while its original text is still available.
export function useNavigationInput(reject: () => void) {
  const input = useRef<HTMLInputElement>(null);
  // The same invalid draft may be submitted again after a manual scroll.
  // Measure only on an explicit attempt, once the linked alert has rendered.
  const [attempt, revealError] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const field = input.current;
    if (!attempt || !field) return;
    const id = field.getAttribute("aria-describedby");
    const alert = id && document.getElementById(id);
    if (alert && alert.getAttribute("role") === "alert")
      revealNavigationFeedback(field, alert);
  }, [attempt]);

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
        revealError();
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
  return { input, revealError };
}
