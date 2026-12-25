import type { Evidence } from "./api";

export type SourceRange = { start: string; end: string };

export function selectedSourceRange(
  source: HTMLPreElement,
  data: Evidence,
): SourceRange | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed)
    return null;
  // A Range starts in document order, even for a backward drag. Count actual
  // text nodes across annotations, independent of layout and line wrapping.
  const range = selection.getRangeAt(0);
  if (!source.contains(range.commonAncestorContainer)) return null;
  const length = range.toString().length;
  if (!length) return null;
  const prefix = document.createRange();
  prefix.selectNodeContents(source);
  prefix.setEnd(range.startContainer, range.startOffset);
  const from = prefix.toString().length;
  const to = from + length;
  // Each invalid chunk renders as one replacement, even if its first byte
  // looks like a continuation or the lead of a supplementary character.
  const { bytes, invalidUtf8, invalidUtf8Starts } = data;
  let units = 0;
  let start = -1;
  let end = bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    const invalid =
      i === invalidUtf8 ||
      ((invalidUtf8Starts?.[i >>> 5] ?? 0) & (1 << (i & 31))) !== 0;
    if (!invalid && (bytes[i] & 0xc0) === 0x80) continue;
    // Stop at the next character start, after any continuation bytes.
    // Either half of a surrogate pair includes the entire scalar.
    if (units >= to) {
      end = i;
      break;
    }
    units += !invalid && bytes[i] >= 0xf0 ? 2 : 1;
    if (start < 0 && units > from) start = i;
  }
  if (start < 0 || units < to) return null;
  const base = BigInt(data.start);
  return {
    start: String(base + BigInt(start)),
    end: String(base + BigInt(end)),
  };
}
