"""Optional UNIX socket adapter for Companion Avatar. No public network listener."""
import argparse
import os
import socketserver
import threading
from pathlib import Path
from june_face import MotionWorker


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(2)
        try:
            header = self.rfile.read(4)
            size = int.from_bytes(header, 'big')
            if len(header) != 4 or not 4800 <= size <= 576000 or size % 2:
                return
            pcm = self.rfile.read(size)
            if len(pcm) != size:
                return
            key = self.server.worker.submit(pcm)
            if not key:
                return
            length, packets = self.server.worker.open(key)
            try:
                for block in packets:
                    self.wfile.write(block)
                    length -= len(block)
                if length:
                    print('Motion incomplete', flush=True)
            finally:
                packets.close()
        except OSError:
            return


class Server(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True
    slots = threading.BoundedSemaphore(3)

    def process_request(self, request, address):
        if self.slots.acquire(False):
            super().process_request(request, address)
        else:
            self.shutdown_request(request)

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--socket', type=Path, required=True)
    args = parser.parse_args()
    os.umask(0o077)
    parent = args.socket.parent.stat()
    if not args.socket.is_absolute() or parent.st_uid != os.getuid() or parent.st_mode & 0o077:
        parser.error('Use an absolute socket path in a private directory owned by this user.')
    worker = MotionWorker(args.model)
    with Server(str(args.socket), Handler) as server:
        server.worker = worker
        print('Motion socket ready', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            worker.close()
            args.socket.unlink(missing_ok=True)
