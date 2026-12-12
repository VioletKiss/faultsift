# ADR-0007: Sparse timeline buckets for one snapshot

- Status: Accepted
- Related task: FS-030
- Decision authority: FS-030 design choices delegated by the product owner.

## Context and alternatives

Investigators need to locate an interval, see which failure patterns occurred there and open their evidence. FS-022 retains first and last samples. Interpolating between them would invent activity and miss intermediate events. A second parser pass would repeat work and require another exact group lookup. Dense buckets or a matrix of groups by time can exhaust memory on widely separated timestamps.

## Decision

Core consumes each finalized Java event once, in file order. FS-022 supplies the index of its exactly verified group, if eligible, in the accompanying PatternSet. The result belongs to one snapshot generation and one frozen Java profile. Group indices are local to this result. Existing pattern-only callers retain their API and resource contract.

Each reliable WARN increments WARN once and each reliable ERROR increments ERROR once. A matched group increments both the total pattern occurrences and that group's occurrences once. These series overlap. FATAL and lower levels with reliable primary exception evidence contribute according to FS-022 eligibility. FATAL is a separate parser level. A bad logger can prevent a pattern contribution while preserving a reliable severity. Frames and causes belong to their logical event.

The caller supplies a positive whole-second width. Bucket starts are aligned to a 1970-01-01 midnight origin using mathematical floor, with half-open intervals. Spring Boot Modern timestamps with offsets use absolute UTC seconds. The other frozen profiles use a separately labelled Gregorian local civil axis, with no timezone conversion. Fractions before a boundary belong to the preceding interval. Out-of-order or repeated clock readings update their original bucket.

Fallback has no header time. A located timestamp with failed semantic validation is invalid. Count these separately, each with a logical-event count and WARN, ERROR and pattern contributions. Preserve FS-022 evidence for untimed occurrences. Timed events with no contribution consume no bucket. Gaps remain implicit zeros.

A single parser scan feeds private sparse tables for active buckets and occupied (bucket, group) pairs. Both have caller-supplied cardinality limits in addition to FS-022 budgets. A hit at capacity still updates. A new key over its limit identifies the resource and the offending event coordinates. Allocation, arithmetic, parser, source and cancellation errors discard the combined build. Sort the ready rows by time and group, check cancellation, then explicitly validate the snapshot immediately before publication.

## Consequences and validation

A time-window query borrows only rows of buckets intersecting the requested half-open interval. Within a bucket groups are in first-occurrence index order. Output and working storage scale with the configured limits and parser/read scratch. Selecting another width requires another build. FS-040 owns presentation. Validate occurrence conservation, offset equivalence, civil and pre-epoch boundaries, sparse reverse-order input, both budgets, failure atomicity and exact group identity.
