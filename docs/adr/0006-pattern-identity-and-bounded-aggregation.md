# ADR-0006: Pattern identity and bounded aggregation

- Status: Accepted
- Date: 2026-12-12
- Decision: agreed in the M4 design discussion, with implementation details delegated by the product owner.
- Related tasks: FS-020, FS-021, FS-022

## Context and alternatives

FaultSift groups similar failures at the same logger within one Java profile and snapshot. Blind replacement of numbers hides status codes. Online clustering makes identity depend on input order. Digest-only aggregation can silently merge unrelated evidence. Exact unlimited in-memory grouping cannot meet the huge-file resource contract.

## Decision

Core owns a deterministic byte grammar. Preserve unknown numbers, arbitrary bytes, key spelling and all separators. Normalize only standalone, case-sensitive assignments. Trace/request/session IDs accept the camelCase and snake_case names and an ASCII alphanumeric initial followed by alphanumerics or `_-.`. Order IDs accept `orderId` and `order_id` with decimal digits or a complete UUID. Unknown assignments and protected status, errorCode, SQLState and version fields remain opaque. Quotes and escaped contents are opaque. Recognize only independent paths or `path=`, with /v1 or /v2, /orders/, an order ID and optionally /refund or /cancel. Preserve query bytes. No URL decoding.

In free text replace whole non-nil 8-4-4-4-12 UUIDs, valid Gregorian timestamps (T or space, optional 1–9 fractional digits, optional Z or signed HH:mm, local and offset tokens distinct). Replace valid IP addresses only after connect to, connection from, peer or remote; retain port, brackets, zones, networks, unspecified and loopback evidence (zones/networks remain entirely literal). Replace nonzero 8/16-digit 0x addresses only after at address, fault address or pc. Context spans horizontal ASCII spaces/tabs within one physical line. Malformed candidates stay wholly literal. Token decisions carry source ranges and are independent of buffer splits. Unlimited candidates may be replayed from the same generation with bounded scratch.

Version 1 keys begin with FSPT and byte 1. Tags 1–5 denote logger, header message, evidence, primary class and deepest primary cause in order. Byte fields use presence 0/1; in present fields zero escapes as 00 FF, placeholders as 00 01 id, and 00 00 ends the field. Placeholder IDs 1–10 are order, trace, request, session, UUID, IPv4, IPv6, local timestamp, offset timestamp and hex address. Evidence is one byte (0 none, 1 recognized, 2 partial). Only message content is normalized. Partial retains known class fields. SHA-256 locates candidates; compare complete canonical streams against first-event references in the same generation, irrespective of chunk boundaries. Offsets, profile metadata, level, timestamps and stack frames are not encoded.

Exclude fallback first, then missing/empty/invalid logger, then events lacking both reliable WARN/ERROR/FATAL and an identified primary class. Count exclusions by reason. Each eligible finalized event increments exactly one checked count. First/last refer to physical order with original timestamp semantics and exact source coordinates. First doubles as the fixed representative. One occurrence has a single distinct sample.

Build synchronously in private storage, publish only after normal EOF and freshness check. Explicit pattern-count and table-byte budgets bound reserved table and index capacity; scratch buffers and constant object overhead are separate. Fixed reservations avoid a transient second table. Existing groups update at capacity. An unmatched candidate requiring unavailable capacity returns a typed budget error with the limiting resource and input coordinates. Source, cancellation, arithmetic and allocation errors terminate the build without an aggregate. No persistence or approximation.

An explicit decimal port has one through five ASCII digits and fits in u16. All original port bytes remain in the key.

## Consequences and validation

Exact comparison can reread long messages. Reproducible goldens, large streamed fields, injected digest collisions, high-cardinality and highly repetitive cases exercise correctness and resource bounds. Samples remain coordinates in one generation. Time buckets and UI remain M5/M6. See ADR-0003 through ADR-0005 for source lifecycle and Java event semantics.
