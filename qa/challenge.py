"""One fixed TCP Allocate challenge; no authentication, retry, or relay data."""
import argparse
import secrets
import socket
import struct
import time

HOST = '31.56.196.196'
PORT = 3478
MAGIC = 0x2112A442
MAX_BODY = 4096

class Invalid(Exception):
    pass

def require(condition):
    if not condition:
        raise Invalid()

def request(tx):
    require(len(tx) == 12)
    # RFC8656 requested UDP transport, reserved bytes zero. Sole attribute.
    return struct.pack('!HHI12sHH4s', 0x0003, 8, MAGIC, tx, 0x0019, 4, b'\x11\x00\x00\x00')

def header(raw, tx):
    require(len(raw) == 20)
    kind, length, magic, response_tx = struct.unpack('!HHI12s', raw)
    require(magic == MAGIC and response_tx == tx and kind in (0x0103, 0x0113))
    require(length <= MAX_BODY and length % 4 == 0)
    return kind, length

def classify(body):
    require(len(body) <= MAX_BODY and len(body) % 4 == 0)
    offset = 0
    code = None
    seen = set()
    while offset < len(body):
        require(len(body) - offset >= 4)
        kind, length = struct.unpack_from('!HH', body, offset)
        offset += 4
        padded = (length + 3) & ~3
        require(offset + padded <= len(body))
        if kind in (0x0009, 0x0014, 0x0015):
            require(kind not in seen)
            seen.add(kind)
            # Never decode, log, retain or echo realm/nonce or reason values.
            if kind == 0x0009:
                require(length >= 4)
                zero, cls, number = struct.unpack_from('!HBB', body, offset)
                require(zero == 0 and 3 <= cls <= 6 and number <= 99)
                code = cls * 100 + number
            else:
                require(length > 0)
        offset += padded
    require(code is not None)
    realm = 0x0014 in seen
    nonce = 0x0015 in seen
    return {'code': code, 'realm_present': realm, 'nonce_present': nonce,
            'challenge': code == 401 and realm and nonce}

def receive_exact(sock, n, deadline):
    buffer = bytearray()
    while len(buffer) < n:
        remain = deadline - time.monotonic()
        if remain <= 0:
            raise TimeoutError()
        sock.settimeout(remain)
        block = sock.recv(n - len(buffer))
        require(bool(block))
        buffer.extend(block)
    return bytes(buffer)

def external():
    tx = secrets.token_bytes(12)
    deadline = time.monotonic() + 8
    try:
        # Exactly one numeric IPv4 endpoint, one connection, one write.
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(max(0.001, deadline - time.monotonic()))
            sock.connect((HOST, PORT))
            sock.settimeout(max(0.001, deadline - time.monotonic()))
            sock.sendall(request(tx))
            kind, length = header(receive_exact(sock, 20, deadline), tx)
            if kind == 0x0103:
                # Close immediately and do not read relayed address or send further requests.
                result = None
            else:
                result = classify(receive_exact(sock, length, deadline))
        if result is None:
            print('TURN_CHALLENGE_UNEXPECTED_SUCCESS_STOP')
            return 3
        # Only bounded protocol number and presence booleans. No raw fields.
        print('TURN_CHALLENGE', 'code=' + str(result['code']),
              'realm_present=' + str(result['realm_present']).lower(),
              'nonce_present=' + str(result['nonce_present']).lower())
        return 0 if result['challenge'] else 2
    except (Invalid, TimeoutError, OSError):
        print('TURN_CHALLENGE_NO_VALID_RESPONSE_STOP')
        return 2

def selftest():
    def attr(kind, value):
        return struct.pack('!HH', kind, len(value)) + value + b'\0' * (-len(value) % 4)
    def error(code):
        return attr(9, struct.pack('!HBB', 0, code//100, code%100) + b'REASON_FIXTURE')
    tx = bytes(range(12))
    def packet(kind, length, magic=MAGIC, token=tx):
        return struct.pack('!HHI12s', kind, length, magic, token)
    def rejected(call):
        try: call()
        except Invalid: return
        raise AssertionError('invalid fixture accepted')
    req = request(tx)
    assert req == packet(3, 8) + b'\x00\x19\x00\x04\x11\x00\x00\x00'
    body = error(401) + attr(0x0014, b'REALM_FIXTURE') + attr(0x0015, b'NONCE_FIXTURE')
    assert header(packet(0x0113,len(body)), tx) == (0x0113,len(body))
    assert classify(body) == {'code':401,'realm_present':True,'nonce_present':True,'challenge':True}
    assert not classify(body.replace(b'\x04\x01',b'\x04\x26',1))['challenge']
    assert not classify(error(401) + attr(0x0014,b'fixture'))['challenge']
    assert header(packet(0x0103,8),tx) == (0x0103,8)
    for invalid in [packet(0x0101,len(body)),packet(0x0113,len(body),0),packet(0x0113,len(body),token=b'x'*12),packet(0x0113,1),packet(0x0113,8192)]: rejected(lambda:header(invalid,tx))
    for invalid in [body[:-1],error(401)+error(401),attr(0x0014,b''),attr(9,b'\0\0\x07\0'),attr(9,b'\0\0\x04\xff'),attr(0x0014,b'realm')]: rejected(lambda:classify(invalid))
    print('TURN_CHALLENGE_SYNTHETIC_PASS')
    return 0

if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument('--selftest', action='store_true')
    mode.add_argument('--external', action='store_true')
    args = cli.parse_args()
    raise SystemExit(selftest() if args.selftest else external())
