import type { Evidence } from "./api";

export function selectedSourceByte(source: HTMLPreElement, data: Evidence) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed)
    return null;
  // A Range starts in document order, even for a backward drag. Count actual
  // text nodes across annotations, independent of layout and line wrapping.
  const range = selection.getRangeAt(0);
  if (!source.contains(range.commonAncestorContainer) || !range.toString())
    return null;
  const prefix = document.createRange();
  prefix.selectNodeContents(source);
  prefix.setEnd(range.startContainer, range.startOffset);
  let units = prefix.toString().length;
  // Each invalid chunk renders as one replacement, even if its first byte
  // looks like a continuation or the lead of a supplementary character.
  const { bytes, invalidUtf8, invalidUtf8Starts } = data;
  for (let i = 0; i < bytes.length; i++) {
    const invalid =
      i === invalidUtf8 ||
      ((invalidUtf8Starts?.[i >>> 5] ?? 0) & (1 << (i & 31))) !== 0;
    if (!invalid && (bytes[i] & 0xc0) === 0x80) continue;
    units -= !invalid && bytes[i] >= 0xf0 ? 2 : 1;
    if (units < 0) return (BigInt(data.start) + BigInt(i)).toString();
  }
  return null;
}
