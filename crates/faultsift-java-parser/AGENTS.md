# Java Parser Instructions

- Follow ADR-0005 and the active FS-010–FS-013 contract. This crate interprets only the four frozen, explicitly selected Java profiles.
- Depend only on Line Access and File Access coordinate types. No core, desktop, async, generic parser, registry, or dynamic grammar dependency.
- Production code is safe Rust. The File Access platform FFI exceptions do not extend here.
- Consume borrowed `LineContentChunk` values and completed `LineDescriptor` coordinates. Do not scan, strip, or reinterpret physical LF/CRLF.
- Retain only fixed metadata and fixed token state, independent of field, line, event, and file length. Never collect a complete line, message, event, frame list, or cause tree.
- Preserve arbitrary evidence bytes by coordinates. Interpret only profile-defined semantic fields; never decode a whole line or create lossy text.
- Keep one shell extraction path followed by independent field validation. Framing damage is not a malformed header.
- Keep all coordinates bound to one snapshot generation and use checked arithmetic. A missing timezone never implies UTC or machine local time.
- FS-010 defines models and physical-header classification only; event assembly, cancellation, exception recognition, and benchmarks belong to later tasks.
