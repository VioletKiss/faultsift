use super::{PatternError, PatternSource, Result, grammar, range};
use faultsift_file_access::{ByteRange, SnapshotGeneration};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum Placeholder {
    Order = 1,
    Trace = 2,
    Request = 3,
    Session = 4,
    Uuid = 5,
    Ipv4 = 6,
    Ipv6 = 7,
    TimestampLocal = 8,
    TimestampOffset = 9,
    HexAddress = 10,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Piece {
    Literal(ByteRange),
    Placeholder(Placeholder, ByteRange),
}
type Match = (u64, u64, Placeholder);

#[derive(Clone, Copy, Default)]
enum Context {
    #[default]
    None,
    Connect,
    Connection,
    At,
    Fault,
    Network,
    Address,
}

/// Pulls source-coordinate pieces for a single physical message field.
/// A failed stream is terminal. Start a separate stream for each field.
pub struct MessagePieces {
    generation: SnapshotGeneration,
    field: ByteRange,
    scan: u64,
    emitted: u64,
    pending: Option<Match>,
    context: Context,
    failed: bool,
}
impl MessagePieces {
    pub fn new(generation: SnapshotGeneration, field: ByteRange) -> Self {
        Self {
            generation,
            field,
            scan: field.offset().get(),
            emitted: field.offset().get(),
            pending: None,
            context: Context::None,
            failed: false,
        }
    }
    pub fn next_piece(&mut self, source: &mut PatternSource<'_>) -> Result<Option<Piece>> {
        if self.failed {
            return Err(PatternError::InvalidRange);
        }
        let result = self.pull(source);
        self.failed = result.is_err();
        result
    }
    fn pull(&mut self, s: &mut PatternSource<'_>) -> Result<Option<Piece>> {
        s.validate(self.generation, self.field)?;
        let end = self.field.end().get();
        while self.pending.is_none() && self.scan < end {
            let p = self.scan;
            let b = s.byte(p)?;
            if separator(b) {
                if !matches!(b, b' ' | b'\t') {
                    self.context = Context::None;
                }
                self.scan += 1;
                continue;
            }
            let mut stop = atom_end(s, p, end)?;
            let mut tmp = [0; 80]; // Largest fixed-form IP, timestamp, UUID or phrase word fits.
            let word = s.small(p, stop, &mut tmp)?.unwrap_or_default();
            let mut found = None;
            if grammar::date(word) && stop < end && s.byte(stop)? == b' ' {
                let clock = stop + 1;
                if clock < end && s.byte(clock)?.is_ascii_digit() {
                    let last = atom_end(s, clock, end)?;
                    let mut ts = [0; 40];
                    if let Some(kind) = s.small(p, last, &mut ts)?.and_then(grammar::timestamp) {
                        found = Some((p, last, kind));
                        stop = last;
                    }
                }
            }
            if found.is_none() {
                found = match self.context {
                    Context::Network => {
                        grammar::ip(word).map(|(a, b, k)| (p + a as u64, p + b as u64, k))
                    }
                    Context::Address if grammar::hex_address(word) => {
                        Some((p, stop, Placeholder::HexAddress))
                    }
                    _ => None,
                };
            }
            if found.is_none() {
                found = classify(s, p, stop, word)?;
            }
            self.context = match (self.context, word) {
                (Context::Connect, b"to")
                | (Context::Connection, b"from")
                | (_, b"peer" | b"remote") => Context::Network,
                (Context::At | Context::Fault, b"address") | (_, b"pc") => Context::Address,
                (_, b"connect") => Context::Connect,
                (_, b"connection") => Context::Connection,
                (_, b"at") => Context::At,
                (_, b"fault") => Context::Fault,
                _ => Context::None,
            };
            self.pending = found;
            self.scan = stop;
        }
        if let Some((start, stop, kind)) = self.pending {
            if self.emitted < start {
                let lit = range(self.emitted, start)?;
                self.emitted = start;
                return Ok(Some(Piece::Literal(lit)));
            }
            self.pending = None;
            self.emitted = stop;
            return Ok(Some(Piece::Placeholder(kind, range(start, stop)?)));
        }
        if self.emitted < end {
            let lit = range(self.emitted, end)?;
            self.emitted = end;
            return Ok(Some(Piece::Literal(lit)));
        }
        Ok(None)
    }
}
fn separator(b: u8) -> bool {
    matches!(
        b,
        b' ' | b'\t' | b'\n' | b';' | b',' | b'(' | b')' | b'{' | b'}'
    )
}

// Quoted assignments (including escapes) and path queries are opaque. In
// particular, spaces in a quoted value cannot expose a second assignment.
fn atom_end(s: &mut PatternSource<'_>, start: u64, end: u64) -> Result<u64> {
    let mut quote = None;
    let mut query = false;
    let mut path = s.byte(start)? == b'/';
    let mut p = start;
    while p < end {
        let b = s.byte(p)?;
        if b == b'\n' {
            break;
        }
        if let Some(q) = quote {
            if b == b'\\' && p + 1 < end && s.byte(p + 1)? != b'\n' {
                p += 2;
                continue;
            }
            if b == q {
                quote = None;
            }
        } else if !query
            && (b == b'"'
                || (b == b'\'' && (p == start || !s.byte(p - 1)?.is_ascii_alphanumeric())))
        {
            quote = Some(b);
        } else if (b == b':' && s.matches(p, end, b"://")?)
            || (b == b'=' && s.matches(p, end, b"=/")?)
        {
            path = true;
        } else if path && b == b'?' {
            query = true;
        } else if separator(b) && (!query || matches!(b, b' ' | b'\t')) {
            break;
        }
        p += 1;
    }
    Ok(p)
}

fn classify(s: &mut PatternSource<'_>, p: u64, end: u64, word: &[u8]) -> Result<Option<Match>> {
    if s.byte(p)? == b'/' {
        return path_order(s, p, end);
    }
    if s.matches(p, end, b"path=/")? {
        return path_order(s, p + 5, end);
    }
    // All assignment names are bounded. Skip other keyed atoms as a unit.
    for (name, kind) in [
        (&b"orderId="[..], Placeholder::Order),
        (b"order_id=", Placeholder::Order),
        (b"traceId=", Placeholder::Trace),
        (b"trace_id=", Placeholder::Trace),
        (b"requestId=", Placeholder::Request),
        (b"request_id=", Placeholder::Request),
        (b"sessionId=", Placeholder::Session),
        (b"session_id=", Placeholder::Session),
    ] {
        if !s.matches(p, end, name)? {
            continue;
        }
        let start = p + name.len() as u64;
        let valid = if kind == Placeholder::Order {
            order(s, start, end)?
        } else {
            if start == end || !s.byte(start)?.is_ascii_alphanumeric() {
                return Ok(None);
            }
            for i in start + 1..end {
                let b = s.byte(i)?;
                if !b.is_ascii_alphanumeric() && !matches!(b, b'_' | b'-' | b'.') {
                    return Ok(None);
                }
            }
            true
        };
        return Ok(valid.then_some((start, end, kind)));
    }
    if grammar::uuid(word) && word.iter().any(|&b| !matches!(b, b'0' | b'-')) {
        return Ok(Some((p, end, Placeholder::Uuid)));
    }
    Ok(grammar::timestamp(word).map(|kind| (p, end, kind)))
}

fn order(s: &mut PatternSource<'_>, a: u64, b: u64) -> Result<bool> {
    if a == b {
        return Ok(false);
    }
    if b - a == 36 && grammar::uuid(s.small(a, b, &mut [0; 36])?.unwrap_or_default()) {
        return Ok(true);
    }
    for i in a..b {
        if !s.byte(i)?.is_ascii_digit() {
            return Ok(false);
        }
    }
    Ok(true)
}

fn path_order(s: &mut PatternSource<'_>, p: u64, end: u64) -> Result<Option<Match>> {
    if !s.matches(p, end, b"/v1/orders/")? && !s.matches(p, end, b"/v2/orders/")? {
        return Ok(None);
    }
    let a = p + 11;
    let mut b = a;
    while b < end && !matches!(s.byte(b)?, b'/' | b'?') {
        b += 1;
    }
    let mut path_end = b;
    while path_end < end && s.byte(path_end)? != b'?' {
        path_end += 1;
    }
    let suffix_ok = path_end == b
        || (path_end - b == 7
            && (s.matches(b, path_end, b"/refund")? || s.matches(b, path_end, b"/cancel")?));
    Ok((suffix_ok && order(s, a, b)?).then_some((a, b, Placeholder::Order)))
}
