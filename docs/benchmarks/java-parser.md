# Java parser benchmark baseline (FS-013)

On this Windows host, four header-dense fixtures at a 64 KiB scan chunk processed 234–263 MiB/s, or 2.19–2.92 million finalized events/s. The Logback stack fixture processed 188 MiB/s and 740 thousand events/s. Each result includes the work of consuming finalized metadata. The paired cursor results below quantify a different consumer of the same physical input.

## Reproduce

From the repository root with the pinned stable Rust toolchain:

```sh
cargo bench -p faultsift-java-parser --bench java_parser
```

The harness uses the standard library, an optimized Cargo bench build and a fresh temporary file per case. `FS013_UNITS` optionally sets the workload size from 1 to 65,536 (decimal). The recorded run used the harness preset of 16,384. Inputs outside those bounds fail before opening a fixture. The largest override writes a 64 MiB payload in 1 KiB pieces, or 1,048,576 additional frame lines for the huge event. Only one fixture and snapshot are live at a time. Normal exit removes the temporary files.

Run `cargo test -p faultsift-java-parser --test benchmark_harness` for the bounded smoke tests and `cargo check -p faultsift-java-parser --benches` to compile the harness. CI runs the smoke tests and compile check on both Windows and Ubuntu. Local manual runs supply all timing data.

## Inputs and measurement

Harness revision `fs013-v1` uses seed `0x46533031335f4a50`. For each event a wrapping 64-bit linear congruential generator advances by multiplying by 6364136223846793005 and adding 1. Its 16-digit hex value goes into the request message. Every fourth physical line starting at index zero ends with CRLF, the rest with LF. Each profile uses its frozen header layout. Spring headers have a padded logger column, Logback and Log4j2 use the variable logger delimiter. The following distributions use Logback unless a profile is explicitly named:

| Family | Construction |
| --- | --- |
| Headers | One valid header per unit, independently for each profile. |
| Continuations | One header followed by 12 ordinary message lines per unit. |
| Stack | One header followed by a primary throwable, its frame, a cause and frame, a suppressed section and frame, and an omission marker per unit. |
| Malformed | Each header retains its topology and uses the invalid level `BROKE`. |
| Damaged | Each valid header is followed by four header-shaped lines missing the first timestamp byte. They are continuations. |
| HugeLine | One header with a message elongated by 1,024 bytes per unit. |
| HugeEvent | One header and one stack, extended by 16 primary frames per unit. |
| Fallback | One ordinary line per unit, forming a single headerless event. |
| Arbitrary | Each header contains invalid UTF-8 and NUL in its thread and message, followed by a continuation with arbitrary bytes. Eight extra message bytes derive from the generator, with CR/LF remapped to preserve framing. |

Before timing each configuration, the cursor checks line count, physical bytes, content bytes and a streaming FNV-1a digest over every content byte. A replay of the fixture writer into a sink supplies expected event boundaries without storing an event list. Each actual event is checked against its profile and generation, classification, byte/line ranges, header message coordinates, field errors and full exception summary. The smoke tests also compare fixture bytes across repeated generation, vary the seed and check workload counts across chunk splits.

For each of five paired samples the harness constructs a fresh consumer and pulls through EOF, alternating which consumer runs first. Both share the same open snapshot, bytes, backend and scan chunk. Each sample checks its result after the timer stops. The row reports each consumer's median wall time and MiB/s, plus physical lines/s and finalized events/s for the parser. The parser passes every event to `black_box` and consumes a coordinate digest and frame totals. The cursor visits borrowed content and calculates the same byte digest as the writer. The console reports both hashes. Row identity includes the version, profile, family, units, physical bytes, seed, chunk, actual backend/fallback reason, warm-cache label and sampling method.

The throughput numerator is the captured physical byte length scanned once through EOF, checked against the sum of disjoint event spans and cursor descriptors. Content bytes exclude terminators. Header message, block and frame evidence ranges can overlap event spans and never add to the numerator. The cursor's byte hash charges it for touching every opaque message byte. The parser can skip interpreting message tails after their framing is known. This distinction particularly affects HugeLine. These figures compare two complete consumption paths. FS-009's independent [Line Access baseline](line-access.md) remains the reference for lower-layer measurements.

## Recorded run

2026-12-12, Windows 11 build 26300, Intel Core i5-11400, 31.7 GiB visible RAM, local NTFS. Rust/Cargo 1.98.0, x86_64-pc-windows-msvc, LLVM 22.1.8. The FS-013 harness ran against the parser from `d0f05059422ee355bbfbba06c1123c8b85a72a27`. The snapshot diagnostic was `Mapped` with fallback reason `None` for every row. Fixture creation and validation primed the cache. OS cache eviction, CPU affinity, frequency and host load were uncontrolled. Five samples support local comparisons only.

Each pair below is **parser / cursor MiB/s**. Physical byte, line and event counts are per traversal. Main rows use 16,384 units.

| Profile or Logback family | Physical bytes | Lines | Events | 64 KiB | 1 MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| SpringBootModern headers | 2,068,480 | 16,384 | 16,384 | 263.23 / 562.76 | 245.76 / 536.60 |
| SpringBootClassic headers | 1,855,488 | 16,384 | 16,384 | 258.22 / 598.36 | 242.05 / 520.37 |
| LogbackDateThreadLevelLogger headers | 1,380,352 | 16,384 | 16,384 | 234.37 / 554.74 | 215.76 / 511.01 |
| Log4j2DateThreadLevelLogger headers | 1,380,352 | 16,384 | 16,384 | 234.69 / 583.75 | 226.77 / 501.56 |
| Continuations | 7,720,960 | 212,992 | 16,384 | 219.35 / 426.35 | 221.06 / 448.61 |
| Stack | 4,358,144 | 131,072 | 16,384 | 187.62 / 451.00 | 180.42 / 439.02 |
| Malformed | 1,380,352 | 16,384 | 16,384 | 238.79 / 525.64 | 230.44 / 451.43 |
| Damaged | 6,836,224 | 81,920 | 16,384 | 436.00 / 546.30 | 419.32 / 535.30 |
| HugeLine | 16,777,301 | 1 | 1 | 2,250.43 / 691.49 | 2,182.61 / 685.74 |
| HugeEvent | 8,454,410 | 262,152 | 1 | 247.20 / 431.43 | 246.49 / 420.94 |
| Fallback | 544,768 | 16,384 | 1 | 169.24 / 433.96 | 198.48 / 356.14 |
| Arbitrary | 1,875,968 | 32,768 | 16,384 | 228.79 / 511.44 | 216.67 / 499.61 |

For example, the 64 KiB Logback header case processed 1,359,872 content bytes and finalized 16,384 events in 5.617 ms, compared with 2.373 ms for the cursor. The observed parser/cursor elapsed ratio was 2.37. Both chunk sizes produced coordinate hash `f7430c619c80399e` and content hash `a08145b8d72f6057`. At 1 MiB the fallback case ran faster and the dense header cases ran slower. These observations establish neither a scan-chunk default nor a timing threshold.

## Scaling and memory

The same run repeated three Logback workloads at 4,096 units. Compare these with their 16,384-unit rows above:

| Family | Physical bytes | Lines | Events | Frames | 64 KiB parser / cursor MiB/s | 1 MiB parser / cursor MiB/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Headers | 345,088 | 4,096 | 4,096 | 0 | 244.07 / 598.58 | 213.20 / 426.57 |
| HugeLine | 4,194,389 | 1 | 1 | 0 | 2,374.78 / 720.48 | 2,091.00 / 654.01 |
| HugeEvent | 2,113,802 | 65,544 | 1 | 65,539 | 243.73 / 437.14 | 231 / 424 |

Across the two sizes the huge line grew from 4 to 16 MiB of additional payload. The huge event grew from 65,539 to 262,147 recognized frames. Both still finalized as one event. Dense event count grew fourfold with the same consumer retaining only its current result.

On this target, `size_of` gave 520 bytes for `JavaLogParser` (including a 104-byte `PhysicalLineCursor`), 336 for `JavaHeaderClassifier`, 384 for `HeaderMetadata`, 736 for `JavaLogEvent`, and 296 for its embedded `ExceptionSummary`. These sizes overlap. Parser working storage comprises one configured scan buffer plus fixed cursor, header lookahead, classification, current-event and exception state. The writer uses a bounded output buffer and emits the long line and stack incrementally. The verifier consumes one expected and one actual event at a time. None of these structures adds a retained entry per frame, line or event.

The whole benchmark process reported **22,663,168 bytes peak working set** via Windows `PeakWorkingSet64`, queried after all cases. This includes resident mapped pages, allocator/runtime state, fixture setup and verification. It is a process high-water observation across cases. The configured scan buffer and fixed metadata above describe the parser-owned logical bound. On Linux the harness prints `VmHWM` when available. Neither observation is an allocation profile.
