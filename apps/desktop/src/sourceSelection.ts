import type { Evidence } from "./api";

export type SourceRange = { start: string; end: string };

function invalidStart(data: Evidence, index: number) {
  return (
    index === data.invalidUtf8 ||
    ((data.invalidUtf8Starts?.[index >>> 5] ?? 0) & (1 << (index & 31))) !== 0
  );
}

export function byteUnit(data: Evidence, index: number) {
  const { bytes } = data;
  // Only the exact page edge needs the adapter's adjacent-byte probe.
  if (bytes[index] === 13) {
    const paired =
      index + 1 === bytes.length
        ? data.endsWithSplitCrlf
        : bytes[index + 1] === 10;
    return { line: paired ? "crlfStart" : "cr" } as const;
  }
  if (bytes[index] === 10) {
    const paired =
      index === 0 ? data.startsWithSplitCrlf : bytes[index - 1] === 13;
    return { line: paired ? "crlfEnd" : "lf" } as const;
  }
  if (bytes[index] < 0x80) return;
  // Stray continuation bytes start their own invalid chunks. Stop at
  // those boundaries even next to a valid scalar or another stray byte.
  const continues = (i: number) =>
    (bytes[i] & 0xc0) === 0x80 && !invalidStart(data, i);
  let start = index;
  while (start > 0 && index - start < 3 && continues(start)) start--;
  let end = index + 1;
  while (end < bytes.length && end - start < 4 && continues(end)) end++;
  const codePoint = invalidStart(data, start)
    ? null
    : new TextDecoder("utf-8", { ignoreBOM: true })
        .decode(Uint8Array.from(bytes.slice(start, end)))
        .codePointAt(0)!;
  return { codePoint, position: index - start + 1, length: end - start };
}

export function selectionOffsets(source: HTMLPreElement) {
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
  const backward =
    selection.anchorNode === range.endContainer &&
    selection.anchorOffset === range.endOffset;
  return { from, to: from + length, backward };
}

// Marker spans may split or replace the selected nodes. Map both positions
// back to the unchanged hex characters, including spaces and single digits.
export function restoreHexSelection(
  source: HTMLPreElement,
  offsets: NonNullable<ReturnType<typeof selectionOffsets>>,
) {
  const selection = window.getSelection();
  if (!selection) return;
  const { from, to, backward } = offsets;
  const nodes = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
  let start: [Node, number] | undefined;
  let index = 0;
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const next = index + node.nodeValue!.length;
    if (!start && from < next) start = [node, from - index];
    if (start && to <= next) {
      if (backward) selection.setBaseAndExtent(node, to - index, ...start);
      else selection.setBaseAndExtent(...start, node, to - index);
      return;
    }
    index = next;
  }
}

export function selectedSourceRange(
  source: HTMLPreElement,
  data: Evidence,
): SourceRange | null {
  const offsets = selectionOffsets(source);
  if (!offsets) return null;
  const { from, to } = offsets;
  // Each invalid chunk renders as one replacement, even if its first byte
  // looks like a continuation or the lead of a supplementary character.
  const { bytes } = data;
  let units = 0;
  let start = -1;
  let end = bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    const invalid = invalidStart(data, i);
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
