export const filenameWarning = "文件名含方向控制符";

export function unicodeLabel(codePoint: number) {
  return "U+" + codePoint.toString(16).toUpperCase().padStart(4, "0");
}

// Odd parts are individual direction controls. Never interpret a literal
// "U+..." in an otherwise ordinary name as a control.
export function directionParts(value: string) {
  return value.split(/(\p{Bidi_Control})/u);
}

export function progressFilename(name: string) {
  const parts = directionParts(name);
  if (parts.length === 1) return name;
  const label = parts
    .map((part, i) =>
      i % 2 ? `[${unicodeLabel(part.codePointAt(0)!)}]` : part,
    )
    .join("");
  return `${filenameWarning} · ${label}`;
}
