export const directionFlags = {
  logger: "Logger 含方向控制符",
  message: "消息含方向控制符",
  detail: "预览中的方向控制符已用 U+ 码位标出",
  filename: "文件名含方向控制符",
};

export function unicodeLabel(codePoint: number) {
  return "U+" + codePoint.toString(16).toUpperCase().padStart(4, "0");
}

// Match is_preview_special in document.rs. Space and Tab have separate run labels.
export const hiddenCharacters =
  /(?![ \t])[\p{Cc}\p{White_Space}\u00ad\u200b\u2060-\u2064\ufeff]/gu;

// Preserve ordinary word separators. Inside mixed runs, label every part
// so a space between two tabs cannot disappear in the rendered preview.
function markCharacters(value: string, truncated: boolean) {
  // Only the ellipsis added by the adapter lies outside the preview bytes.
  const end = truncated ? value.length - 1 : value.length;
  const spaced = value.replace(/〔|[ \t]+/g, (run, index: number) => {
    // Escape literal opening brackets only in annotated fields.
    if (run === "〔") return "〔〔";
    if (run === " " && index > 0 && index + 1 < end) return run;
    return run.replace(/ +|\t+/g, (part) => {
      const label = part[0] === " " ? "空格" : "Tab";
      return part.length === 1 ? `〔${label}〕` : `〔${label}×${part.length}〕`;
    });
  });
  return spaced.replace(
    hiddenCharacters,
    (char) => `〔${unicodeLabel(char.codePointAt(0)!)}〕`,
  );
}

// Odd parts are individual direction controls. A reader may insert a
// separator on either side, so also mark spaces at those boundaries.
export function displayParts(
  value: string,
  field: keyof typeof directionFlags,
  truncated = false,
) {
  const parts = value.split(/(\p{Bidi_Control})/u);
  const last = parts.length - 1;
  const hidden = value.search(hiddenCharacters) >= 0;
  const marked =
    hidden ||
    parts.some(
      (part, i) =>
        /^ | {2}|\t| $/.test(part) ||
        (truncated && i === last && part.endsWith(" …")),
    );
  // A literal badge can precede an actual direction control, which also
  // ends the first text fragment in the accessible name.
  const literal =
    /^(空白标记|特殊字符|字面文本)( |$)/.test(parts[0]) ||
    value.startsWith(directionFlags[field] + " ");
  const badge = hidden
    ? "特殊字符"
    : marked
      ? "空白标记"
      : literal
        ? "字面文本"
        : "";
  if (!marked && !last) return { parts, badge };

  // A filename with direction controls uses [U+...] even when flattened
  // into a tooltip or accessible name. Double literal [ only in that case.
  const bracketCodes = field === "filename" && last > 0;
  const annotated = parts.map((part, i) => {
    if (i % 2) {
      const code = unicodeLabel(part.codePointAt(0)!);
      return bracketCodes ? `[${code}]` : code;
    }
    const text = marked ? markCharacters(part, truncated && i === last) : part;
    return bracketCodes ? text.replace(/\[/g, "[[") : text;
  });
  return { parts: annotated, badge };
}

export function progressFilename(name: string) {
  const { parts, badge } = displayParts(name, "filename");
  const warning = parts.length > 1 ? directionFlags.filename + " · " : "";
  return warning + (badge ? badge + " " : "") + parts.join("");
}
