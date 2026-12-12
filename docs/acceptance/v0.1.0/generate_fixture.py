"""Write a deterministic Spring Boot Modern acceptance fixture and its independent oracle."""

import argparse
import hashlib
import json
from pathlib import Path


MIB = 1024 * 1024
ROW_BYTES = 2048
BURST_PERIOD = 128
PRIMARY = "orders.Primary"
SECONDARY = "orders.Secondary"
PAYMENTS = "payments.Worker"


def header(clock, level, logger, message):
    return (
        f"1970-01-01T{clock}Z {level:>5} [ctx] 1 --- [app] [main] "
        f"{logger:<40} : {message}"
    ).encode("ascii")


def stack(depth):
    lines = [
        b"java.lang.IllegalStateException: retry exhausted",
        b"\tat payments.Dispatcher.run(Dispatcher.java:38)",
        b"Caused by: java.net.SocketTimeoutException: upstream timed out",
    ]
    for index in range(depth):
        lines.append(f"\tat payments.Gateway.read(Gateway.java:{index + 1})".encode("ascii"))
    return lines


class Fixture:
    def __init__(self, output):
        self.output = output
        self.digest = hashlib.sha256()
        self.lines = 0
        self.events = 0
        self.groups = {}

    def write(self, data):
        self.output.write(data)
        self.digest.update(data)

    def filler(self, clock, row_count, burst_event=None):
        prefix = header(clock, "INFO", "health.Probe", "dependency check ok ")
        payload = b"service=warehouse route=heartbeat status=healthy " * 48
        line = prefix + payload[:ROW_BYTES - len(prefix) - 1] + b"\n"
        assert len(line) == ROW_BYTES
        unit = line
        unit_rows = 1
        if burst_event is not None:
            level, order_id = burst_event
            fault = header(clock, level, PRIMARY, f"dispatch failed orderId={order_id}") + b"\n"
            # Extend only the adjacent INFO message so the fault still normalizes to the
            # existing pattern and later markers keep their base fixture byte positions.
            extra = ROW_BYTES - len(fault)
            extended = line[:-1] + b"x" * extra + b"\n"
            unit = line * (BURST_PERIOD - 2) + fault + extended
            unit_rows = BURST_PERIOD
        per_batch = MIB // len(unit)
        batch = unit * per_batch
        units, tail_rows = divmod(row_count, unit_rows)
        batches, rest = divmod(units, per_batch)
        for _ in range(batches):
            self.write(batch)
        self.write(unit * rest)
        self.write(line * tail_rows)
        self.lines += row_count
        self.events += row_count

    def marker(self, clock, level, logger, message, continuation=(), final_lf=True):
        lines = [header(clock, level, logger, message), *continuation]
        data = b"\n".join(lines) + (b"\n" if final_lf else b"")
        start = self.output.tell()
        sample = {
            "firstLine": self.lines + 1,
            "lastLine": self.lines + len(lines),
            "start": start,
            "end": start + len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "message": message,
        }
        self.write(data)
        self.lines += len(lines)
        self.events += 1
        group = self.groups.setdefault(logger, {"logger": logger, "first": sample, "count": 0})
        group["last"] = sample
        group["count"] += 1


def generate(directory, filler_mib, burst=False):
    directory.mkdir(parents=True, exist_ok=True)
    desktop = directory / "rc-desktop.log"
    sentinel = directory / "rc-sentinel.log"
    oracle = directory / "oracle.json"
    for path in (desktop, sentinel, oracle):
        if path.exists():
            raise FileExistsError(f"Choose a new output directory; {path} already exists.")

    row_count = filler_mib * MIB // ROW_BYTES
    early_rows = row_count // 2
    later_rows = row_count - early_rows
    extra_warns = early_rows // BURST_PERIOD if burst else 0
    extra_errors = later_rows // BURST_PERIOD if burst else 0
    with desktop.open("xb") as output:
        fixture = Fixture(output)
        fixture.marker("00:00:59.999", "WARN", PRIMARY, "dispatch failed orderId=101")
        fixture.marker("00:00:59.999", "ERROR", SECONDARY, "dispatch failed orderId=101")
        fixture.filler("00:00:59.999", early_rows, ("WARN", 41001) if burst else None)
        fixture.marker("00:01:00.000", "ERROR", PRIMARY, "dispatch failed orderId=202")
        fixture.marker("00:01:00.025", "INFO", PAYMENTS, "payment failed orderId=451", stack(1))
        fixture.filler("00:01:00.500", later_rows, ("ERROR", 62002) if burst else None)
        fixture.marker("00:03:00.000", "WARN", PRIMARY, "dispatch failed orderId=303")
        fixture.marker("00:03:00.100", "ERROR", SECONDARY, "dispatch failed orderId=303")
        fixture.marker(
            "00:03:00.200", "ERROR", PAYMENTS, "payment failed orderId=452",
            stack(280), final_lf=False,
        )
        fixture.groups[PRIMARY]["count"] += extra_warns + extra_errors
        result = {
            "profile": "springModern",
            "bytes": output.tell(),
            "sha256": fixture.digest.hexdigest(),
            "events": fixture.events,
            "lines": fixture.lines,
            "fillerRows": row_count,
            "fillerRowBytes": ROW_BYTES,
            # Expectations come from seven markers and one eligible event per
            # complete burst period. Ordinary heartbeat rows do not contribute.
            "buckets": [
                {"start": 0, "warn": 1 + extra_warns, "error": 1, "patterns": 2 + extra_warns,
                 "counts": {PRIMARY: 1 + extra_warns, SECONDARY: 1}},
                {"start": 60, "warn": 0, "error": 1 + extra_errors, "patterns": 2 + extra_errors,
                 "counts": {PRIMARY: 1 + extra_errors, PAYMENTS: 1}},
                {"start": 180, "warn": 1, "error": 2, "patterns": 3,
                 "counts": {PRIMARY: 1, SECONDARY: 1, PAYMENTS: 1}},
            ],
            "groups": list(fixture.groups.values()),
        }
        if burst:
            result["averageFillerRowBytes"] = result.pop("fillerRowBytes")
            result["burstPeriodRows"] = BURST_PERIOD
    with sentinel.open("xb") as output:
        output.write(header("00:05:00.000", "WARN", "sentinel.Ready", "retained session") + b"\n")
    with oracle.open("x", encoding="utf-8", newline="\n") as output:
        json.dump(result, output, indent=2)
        output.write("\n")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Output directory for the two logs and oracle")
    parser.add_argument("--filler-mib", type=int, default=4096, help="MiB of bulk records")
    parser.add_argument("--burst", action="store_true", help="Replace one INFO per 128 bulk rows with WARN/ERROR")
    args = parser.parse_args()
    if args.filler_mib < 1:
        parser.error("--filler-mib must be positive")
    generated = generate(args.directory, args.filler_mib, args.burst)
    print(f'{generated["bytes"]:,} bytes; {generated["events"]:,} events; SHA-256 {generated["sha256"]}')
