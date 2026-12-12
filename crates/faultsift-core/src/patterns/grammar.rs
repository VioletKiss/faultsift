use super::Placeholder;
use std::net::IpAddr;

pub(super) fn uuid(b: &[u8]) -> bool {
    b.len() == 36
        && b.iter().enumerate().all(|(i, c)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                *c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}
fn digits(b: &[u8]) -> Option<u32> {
    b.iter().try_fold(0, |n, c| {
        c.is_ascii_digit().then(|| n * 10 + u32::from(*c - b'0'))
    })
}
pub(super) fn date(b: &[u8]) -> bool {
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let (Some(y), Some(m), Some(d)) = (digits(&b[..4]), digits(&b[5..7]), digits(&b[8..])) else {
        return false;
    };
    let max = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => 28 + u32::from(y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)),
        _ => 0,
    };
    d > 0 && d <= max
}
pub(super) fn timestamp(b: &[u8]) -> Option<Placeholder> {
    if b.len() < 19
        || !date(&b[..10])
        || !matches!(b[10], b' ' | b'T')
        || b[13] != b':'
        || b[16] != b':'
        || digits(&b[11..13])? > 23
        || digits(&b[14..16])? > 59
        || digits(&b[17..19])? > 59
    {
        return None;
    }
    let mut tail = &b[19..];
    if let Some(frac) = tail.strip_prefix(b".") {
        let n = frac.iter().take_while(|c| c.is_ascii_digit()).count();
        if !(1..=9).contains(&n) {
            return None;
        }
        tail = &frac[n..];
    }
    match tail {
        [] => Some(Placeholder::TimestampLocal),
        b"Z" => Some(Placeholder::TimestampOffset),
        [b'+' | b'-', a, b, b':', c, d] if digits(&[*a, *b])? <= 23 && digits(&[*c, *d])? <= 59 => {
            Some(Placeholder::TimestampOffset)
        }
        _ => None,
    }
}
pub(super) fn hex_address(b: &[u8]) -> bool {
    let Some(d) = b.strip_prefix(b"0x").or_else(|| b.strip_prefix(b"0X")) else {
        return false;
    };
    matches!(d.len(), 8 | 16) && d.iter().all(u8::is_ascii_hexdigit) && d.iter().any(|&x| x != b'0')
}
fn port(s: &str) -> bool {
    (1..=5).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit()) && s.parse::<u16>().is_ok()
}
pub(super) fn ip(b: &[u8]) -> Option<(usize, usize, Placeholder)> {
    let s = std::str::from_utf8(b).ok()?;
    let (start, addr) = if let Some(rest) = s.strip_prefix('[') {
        let (host, tail) = rest.split_once(']')?;
        if !host.contains(':') || !(tail.is_empty() || tail.strip_prefix(':').is_some_and(port)) {
            return None;
        }
        (1, host)
    } else if let Some((host, p)) = s
        .split_once(':')
        .filter(|(h, p)| h.contains('.') && !p.contains(':'))
    {
        if !port(p) {
            return None;
        }
        (0, host)
    } else {
        (0, s)
    };
    let addr_kind = addr.parse::<IpAddr>().ok()?;
    if addr_kind.is_loopback() || addr_kind.is_unspecified() {
        return None;
    }
    Some((
        start,
        start + addr.len(),
        if addr_kind.is_ipv4() {
            Placeholder::Ipv4
        } else {
            Placeholder::Ipv6
        },
    ))
}
