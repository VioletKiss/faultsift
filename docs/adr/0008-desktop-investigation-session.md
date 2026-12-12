# ADR-0008: Desktop investigation sessions

- Status: Accepted
- Related task: FS-040
- Decision authority: desktop workflow and paging choices delegated by the product owner.

## Decision

The Windows and Ubuntu desktop shell opens one local regular file through the system picker. The user selects one of the four M3 profiles. Rust builds the M5 timeline and exact M4 groups on a blocking worker. The window stays interactive during analysis and offers cancellation. A failed or cancelled replacement preserves the previous ready result. Only one replacement can build at a time.

React receives a session ID, filename, size, time axis and small totals. Rust retains the snapshot and ready timeline. Each query identifies its session. File-backed queries check freshness around reads, and React discards responses for an obsolete selection. Closing releases the ready result. Whole-file counts and byte coordinates travel as decimal strings to preserve integer precision.

Use 60-second occupied buckets in time order. Each timeline request returns up to 16 rows. Each pattern request returns up to 20 rows in group order, for all time or one exact selected bucket. Rows carry a bounded original logger/message preview, exact count in scope and global count. First/last navigation identifies the group's global samples, even when a bucket is selected. Untimed events remain visible in file-wide results and diagnostics.

The original-source reader starts at the exact sample byte offset and can navigate in both directions through the same file. It reads nominal 8 KiB pages relative to that offset and highlights the intersecting event bytes. Align boundaries across valid UTF-8 characters. Offer a byte-exact hex view for arbitrary evidence. The existing byte and line coordinates avoid a second pass for a full line index.

## Alternatives and consequences

Returning complete log text, pattern lists or all buckets to the webview scales with file size. Fetching one bounded page per interaction limits IPC, React state and DOM size. Bucket filtering uses the existing sorted pattern activity slice. Exact per-bucket sample coordinates would require additional storage in M5. Global sample labels preserve the evidence actually available.

Use explicit desktop resource choices, with 64 KiB scan/read windows, 16,384 patterns within a 32 MiB pattern table, 100,000 occupied buckets and 500,000 occupied bucket/group pairs. Crossing a limit fails the build with an actionable error. The core keeps its existing configurable API. Desktop context reads and previews remain independent of complete line/event lengths.
