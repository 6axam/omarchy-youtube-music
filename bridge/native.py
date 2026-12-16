#!/usr/bin/python
"""Relay Chrome's length-prefixed messages to the user-only player socket."""
import os
import select
import socket
import sys

if sys.argv[1:2] != ['chrome-extension://baadekfcmgbidmhodphdleidbkmpdekp/']:
    sys.exit(1)
runtime = os.environ.get('XDG_RUNTIME_DIR') or f'/run/user/{os.getuid()}'
with socket.socket(socket.AF_UNIX) as sock:
    sock.connect(os.path.join(runtime, 'omarchy-youtube-music.sock'))
    sock.sendall(b'{"command":"native"}\n')
    while True:
        ready, _, _ = select.select([0, sock], [], [])
        for source in ready:
            chunk = os.read(0, 65536) if source == 0 else sock.recv(65536)
            if not chunk:
                sys.exit(0)
            if source == 0:
                sock.sendall(chunk)
            else:
                sys.stdout.buffer.write(chunk)
                sys.stdout.buffer.flush()
