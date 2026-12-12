mod support;
use faultsift_core::patterns::*;
use faultsift_file_access::{ByteLength, ByteOffset, ByteRange};
use std::io::Write;
use support::Fixture;

#[test]
fn goldens_survive_every_small_read_window() {
    let cases:&[(&[u8],&[u8])]=&[
        (b"can't process orderId=7 https://h?author=O'Reilly orderId=9",b"can't process orderId=<Order> https://h?author=O'Reilly orderId=<Order>"),
        (b"https://host/a?x=1;orderId=17 url=https://h?x=1,orderId=18 orderId=19",b"https://host/a?x=1;orderId=17 url=https://h?x=1,orderId=18 orderId=<Order>"),
        (br#"note:"unavailable, orderId=17 here" orderId=19"#,br#"note:"unavailable, orderId=17 here" orderId=<Order>"#),
        (b"peer 10.1.2.3:00443 peer 10.1.2.3:000443",b"peer <Ipv4>:00443 peer 10.1.2.3:000443"),
        (b"orderId=00017 status=404; order_id=17A",b"orderId=<Order> status=404; order_id=17A"),
        (b"order_id=550e8400-e29b-41d4-a716-446655440000",b"order_id=<Order>"),
        (b"parentOrderId=17 SQLState=08001 trace_id=007 requestId=x-Z.4 session_id=k",b"parentOrderId=17 SQLState=08001 trace_id=<Trace> requestId=<Request> session_id=<Session>"),
        (b"requestId= traceId=\"x orderId=18\" orderId=17/29 userId=8",b"requestId= traceId=\"x orderId=18\" orderId=17/29 userId=8"),
        (b"path=/v1/orders/0007/refund?k=8;orderId=8 /v2/orders/8/cancel /v2/orders/8/history /v1/orders/7",b"path=/v1/orders/<Order>/refund?k=8;orderId=8 /v2/orders/<Order>/cancel /v2/orders/8/history /v1/orders/<Order>"),
        (b"job 550e8400-e29b-41d4-a716-446655440001 00000000-0000-0000-0000-000000000000",b"job <Uuid> 00000000-0000-0000-0000-000000000000"),
        (b"errorCode=550e8400-e29b-41d4-a716-446655440001 550e8400-e29b-41d4-a716-446655440001A",b"errorCode=550e8400-e29b-41d4-a716-446655440001 550e8400-e29b-41d4-a716-446655440001A"),
        (b"connect\tto 10.1.2.3:90 remote [2001:db8::5]:443 connection from ::1",b"connect\tto <Ipv4>:90 remote [<Ipv6>]:443 connection from ::1"),
        (b"connect\nto 10.1.2.3 peer 10.1.2.300 peer 10.1.2.0/24 remote fe80::1%eth0 pc 0x00000000",b"connect\nto 10.1.2.3 peer 10.1.2.300 peer 10.1.2.0/24 remote fe80::1%eth0 pc 0x00000000"),
        (b"at address 0x00007FFA12345678 fault address 0x12345678G; requestId=abc",b"at address <HexAddress> fault address 0x12345678G; requestId=<Request>"),
        (b"retry 2024-02-29 10:30:12.123456789Z / 2026-12-12T10:20:31",b"retry <TimestampOffset> / <TimestampLocal>"),
        (b"2026-02-30T10:00:00Z 2026-12-12T10:00:00+08: 2026-12-12 0x80070005",b"2026-02-30T10:00:00Z 2026-12-12T10:00:00+08: 2026-12-12 0x80070005"),
        (b"orderId=17\0\xff8 requestId=abc",b"orderId=17\0\xff8 requestId=<Request>"),
    ];
    for &(input, want) in cases {
        let f = Fixture::bytes(input);
        let snap = f.snapshot();
        for chunk in 1..=input.len() + 1 {
            let mut src = PatternSource::new(&snap, chunk.try_into().unwrap(), &|| false).unwrap();
            let mut stream = MessagePieces::new(
                snap.generation(),
                ByteRange::new(ByteOffset::new(0), snap.len()).unwrap(),
            );
            let mut actual = Vec::new();
            let mut cursor = 0;
            while let Some(piece) = stream.next_piece(&mut src).unwrap() {
                let r = match piece {
                    Piece::Literal(r) => {
                        actual.extend_from_slice(
                            &input[r.offset().get() as usize..r.end().get() as usize],
                        );
                        r
                    }
                    Piece::Placeholder(k, r) => {
                        write!(actual, "<{k:?}>").unwrap();
                        r
                    }
                };
                assert_eq!(r.offset().get(), cursor);
                cursor = r.end().get();
            }
            assert_eq!(cursor, input.len() as u64);
            assert_eq!(actual, want, "chunk={chunk}, input={input:?}");
        }
    }
}
#[test]
fn stale_generation_stops_even_with_a_pending_cached_match() {
    let f = Fixture::bytes(b"orderId=123");
    let mut writer = std::fs::OpenOptions::new().append(true).open(&f.0).unwrap();
    let snap = f.snapshot();
    let whole = ByteRange::new(ByteOffset::new(0), snap.len()).unwrap();
    let mut src = PatternSource::new(&snap, 64.try_into().unwrap(), &|| false).unwrap();
    let mut pieces = MessagePieces::new(snap.generation(), whole);
    assert!(matches!(
        pieces.next_piece(&mut src),
        Ok(Some(Piece::Literal(_)))
    ));
    writer.write_all(b"x").unwrap();
    snap.validate().unwrap();
    assert!(matches!(
        pieces.next_piece(&mut src),
        Err(PatternError::Source(
            faultsift_file_access::FileAccessError::StaleSnapshot { .. }
        ))
    ));
}
#[test]
fn long_fields_commit_only_at_the_real_boundary() {
    for valid in [true, false] {
        let f = Fixture::write(|w| {
            w.write_all(b"orderId=").unwrap();
            for _ in 0..256 {
                w.write_all(&[b'7'; 4096]).unwrap();
            }
            if !valid {
                w.write_all(b"A").unwrap();
            }
        });
        let snap = f.snapshot();
        let whole = ByteRange::new(ByteOffset::new(0), snap.len()).unwrap();
        let mut src = PatternSource::new(&snap, 8192.try_into().unwrap(), &|| false).unwrap();
        let mut stream = MessagePieces::new(snap.generation(), whole);
        if valid {
            assert!(
                matches!(stream.next_piece(&mut src).unwrap(),Some(Piece::Literal(r)) if r.length()==ByteLength::new(8))
            );
            assert!(
                matches!(stream.next_piece(&mut src).unwrap(),Some(Piece::Placeholder(Placeholder::Order,r)) if r.end()==whole.end())
            );
        } else {
            assert_eq!(
                stream.next_piece(&mut src).unwrap(),
                Some(Piece::Literal(whole))
            );
        }
        assert_eq!(stream.next_piece(&mut src).unwrap(), None);
        let mut cross = MessagePieces::new(f.snapshot().generation(), whole);
        assert!(matches!(
            cross.next_piece(&mut src),
            Err(PatternError::WrongGeneration)
        ));
        let mut cancelled = PatternSource::new(&snap, 1.try_into().unwrap(), &|| true).unwrap();
        assert!(matches!(
            MessagePieces::new(snap.generation(), whole).next_piece(&mut cancelled),
            Err(PatternError::Cancelled)
        ));
    }
}
