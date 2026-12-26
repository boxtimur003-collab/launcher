"""One-shot exact endpoint reachability; no credentials, Allocate, or relay packets."""
import argparse
import http.client
import ipaddress
import json
import secrets
import socket
import ssl
import struct
import time

IP = "31.56.196.196"
PORT = 3478
HTTPS_HOST = "31-56-196-196.sslip.io"
COOKIE = 0x2112A442
TIMEOUT = 8.0
MAX_STUN = 2048
HEADER = struct.Struct("!HHI12s")


class InvalidReply(Exception):
    pass


def require(condition):
    if not condition:
        raise InvalidReply("Invalid bounded binding response")


def binding_request(transaction):
    require(len(transaction) == 12)
    return HEADER.pack(0x0001, 0, COOKIE, transaction)


def parse_binding(packet, transaction):
    require(20 <= len(packet) <= MAX_STUN)
    typ, length, cookie, received = HEADER.unpack_from(packet)
    require(typ == 0x0101 and cookie == COOKIE and received == transaction)
    require(length % 4 == 0 and length + 20 == len(packet))
    mapped = None
    cursor = 20
    while cursor < len(packet):
        require(cursor + 4 <= len(packet))
        attr, size = struct.unpack_from("!HH", packet, cursor)
        start = cursor + 4
        end = start + size
        cursor = start + ((size + 3) & ~3)
        require(end <= len(packet) and cursor <= len(packet))
        if attr != 0x0020:  # XOR-MAPPED-ADDRESS
            continue
        require(mapped is None and size in (8, 20))
        value = packet[start:end]
        family = value[1]
        require(value[0] == 0 and ((family == 1 and size == 8) or (family == 2 and size == 20)))
        mapped_port = struct.unpack_from("!H", value, 2)[0] ^ (COOKIE >> 16)
        mask = struct.pack("!I", COOKIE) + transaction
        raw_address = bytes(a ^ b for a, b in zip(value[4:], mask))
        address = ipaddress.ip_address(raw_address)
        require(mapped_port > 0 and not address.is_unspecified)
        mapped = "IPv4" if family == 1 else "IPv6"
    require(cursor == len(packet) and mapped is not None)
    # No runner public IP, mapped port, transaction or raw reply in logs.
    return {"bindingSuccess": True, "magicValidated": True, "transactionValidated": True,
            "mappedAddressValidated": True, "mappedFamily": mapped}


def remaining(deadline):
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise TimeoutError("Probe deadline")
    return seconds


def receive_exact(sock, size, deadline):
    require(0 <= size <= MAX_STUN)
    chunks = bytearray()
    while len(chunks) < size:
        sock.settimeout(remaining(deadline))
        part = sock.recv(size - len(chunks))
        require(bool(part))
        chunks.extend(part)
    return bytes(chunks)


def probe_udp():
    txn = secrets.token_bytes(12)
    req = binding_request(txn)
    deadline = time.monotonic() + TIMEOUT
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.settimeout(remaining(deadline))
        # Connected UDP filters replies from the single authorized peer.
        sock.connect((IP, PORT))
        require(sock.send(req) == len(req))
        sock.settimeout(remaining(deadline))
        reply = sock.recv(MAX_STUN + 1)
    return parse_binding(reply, txn)


def probe_tcp():
    txn = secrets.token_bytes(12)
    deadline = time.monotonic() + TIMEOUT
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(remaining(deadline))
        sock.connect((IP, PORT))
        sock.settimeout(remaining(deadline))
        sock.sendall(binding_request(txn))
        head = receive_exact(sock, 20, deadline)
        typ, length, cookie, received = HEADER.unpack(head)
        require(typ == 0x0101 and cookie == COOKIE and received == txn)
        require(length % 4 == 0 and length <= MAX_STUN - 20)
        body = receive_exact(sock, length, deadline)
    return parse_binding(head + body, txn)


def probe_https():
    # Verify the exact public hostname still points to the authorized IP,
    # then connect only there with normal trust store, hostname verification/SNI.
    addresses = {entry[4][0] for entry in socket.getaddrinfo(
        HTTPS_HOST, 443, socket.AF_INET, socket.SOCK_STREAM)}
    require(addresses == {IP})
    ctx = ssl.create_default_context()
    require(ctx.check_hostname and ctx.verify_mode == ssl.CERT_REQUIRED)
    deadline = time.monotonic() + TIMEOUT
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as raw:
        raw.settimeout(remaining(deadline))
        raw.connect((IP, 443))
        raw.settimeout(remaining(deadline))
        with ctx.wrap_socket(raw, server_hostname=HTTPS_HOST) as tls:
            tls.settimeout(remaining(deadline))
            request = (
                f"GET / HTTP/1.1\r\nHost: {HTTPS_HOST}\r\n"
                "User-Agent: Timor-connectivity-QA/1\r\n"
                "Accept: */*\r\nConnection: close\r\n\r\n"
            ).encode("ascii")
            tls.sendall(request)
            tls.settimeout(remaining(deadline))
            response = http.client.HTTPResponse(tls)
            try:
                response.begin()
                # No body, authorization header, redirects or credential use.
                return {"dnsMatches": True, "certificateVerified": True,
                        "tls": tls.version(), "httpStatus": response.status,
                        "expectedStatus401": response.status == 401}
            finally:
                response.close()


def classify(error):
    if isinstance(error, ssl.SSLCertVerificationError):
        return "TLS_CERTIFICATE_REJECTED"
    if isinstance(error, (TimeoutError, socket.timeout)):
        return "TIMEOUT"
    if isinstance(error, socket.gaierror):
        return "DNS_FAILURE"
    if isinstance(error, InvalidReply):
        return "INVALID_RESPONSE_OR_TARGET"
    if isinstance(error, (OSError, ssl.SSLError)):
        return "CONNECTION_OR_TLS_FAILURE"
    return "PROTOCOL_FAILURE"


def run_external():
    reports = []
    for label, fn in (("STUN_UDP", probe_udp), ("STUN_TCP", probe_tcp),
                      ("HTTPS", probe_https)):
        started = time.monotonic()
        try:
            result = fn()
            passed = result.get("bindingSuccess", False) if label.startswith("STUN") else result.get("expectedStatus401", False)
            report = {"probe": label, "passed": passed, **result}
        except Exception as error:
            report = {"probe": label, "passed": False, "errorKind": classify(error)}
        report["elapsedMs"] = round((time.monotonic() - started) * 1000)
        reports.append(report)
        print(json.dumps(report, sort_keys=True), flush=True)
    passed = all(report["passed"] for report in reports)
    print(json.dumps({"externalConnectivityPass": passed, "requests": "one each UDP/TCP STUN and HTTPS",
                      "turnAllocationTested": False, "relayTested": False, "callTested": False}), flush=True)
    return 0 if passed else 1


def selftest():
    txn = b"fixture-txn!"
    assert len(txn) == 12
    req = binding_request(txn)
    assert req == HEADER.pack(0x0001, 0, COOKIE, txn)
    address = ipaddress.ip_address("192.0.2.10").packed  # synthetic documentation address
    value = b"\x00\x01" + struct.pack("!H", 45678 ^ (COOKIE >> 16)) + bytes(
        a ^ b for a, b in zip(address, struct.pack("!I", COOKIE)))
    attr = struct.pack("!HH", 0x0020, len(value)) + value
    reply = HEADER.pack(0x0101, len(attr), COOKIE, txn) + attr
    assert parse_binding(reply, txn)["mappedFamily"] == "IPv4"
    ip6 = ipaddress.ip_address("2001:db8::1").packed
    val6 = b"\x00\x02" + struct.pack("!H", 45678 ^ (COOKIE >> 16)) + bytes(
        a ^ b for a, b in zip(ip6, struct.pack("!I", COOKIE) + txn))
    attr6 = struct.pack("!HH", 0x0020, len(val6)) + val6
    reply6 = HEADER.pack(0x0101, len(attr6), COOKIE, txn) + attr6
    assert parse_binding(reply6, txn)["mappedFamily"] == "IPv6"
    invalid = [
        reply[:-1], reply + b"x",
        HEADER.pack(0x0111, len(attr), COOKIE, txn) + attr,
        HEADER.pack(0x0101, len(attr), COOKIE ^ 1, txn) + attr,
        HEADER.pack(0x0101, len(attr), COOKIE, b"wrong-txn-12") + attr,
        HEADER.pack(0x0101, 0, COOKIE, txn),
        HEADER.pack(0x0101, 2 * len(attr), COOKIE, txn) + attr + attr,
        HEADER.pack(0x0101, len(attr), COOKIE, txn) + struct.pack("!HH", 0x0020, 1000) + value,
    ]
    for bad in invalid:
        try:
            parse_binding(bad, txn)
        except InvalidReply:
            continue
        raise AssertionError("Malformed reply accepted")
    print("SYNTHETIC_STUN_PARSER_PASS: IPv4/IPv6, type/cookie/transaction/length/attribute negatives; no network")
    return 0


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    mode = args.add_mutually_exclusive_group(required=True)
    mode.add_argument("--selftest", action="store_true")
    mode.add_argument("--external", action="store_true")
    parsed = args.parse_args()
    raise SystemExit(selftest() if parsed.selftest else run_external())
