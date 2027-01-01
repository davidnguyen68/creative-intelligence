"""A ceiling on this process's memory, so a run stops itself before the Mac runs out."""

import ctypes
import os
import sys
import threading
import time

LIMIT_GB = 9.0


def limit_gb(environ=os.environ):
    limit = float(environ.get('VIDEO_MEMORY_LIMIT_GB') or LIMIT_GB)
    # NaN compares false with every reading, which would switch the guard off.
    if not 0 < limit < float('inf'):
        raise ValueError('VIDEO_MEMORY_LIMIT_GB must be a number of gigabytes above 0')
    return limit


def footprint():
    """Bytes macOS charges this process for, GPU buffers included (what Activity Monitor shows)."""
    # struct rusage_info_v0: a 16-byte uuid, then uint64 fields; the eighth is the footprint.
    info = (ctypes.c_uint64 * 32)()
    if ctypes.CDLL('/usr/lib/libproc.dylib').proc_pid_rusage(os.getpid(), 0, ctypes.byref(info)) != 0:
        raise OSError('cannot read this process\'s memory')
    return info[9]


def guard(gigabytes=None, every=0.25):
    """Exit with code 2, as any run that made nothing does, once the ceiling is passed. Returns a function giving the peak seen, in GB."""
    ceiling = (gigabytes or limit_gb()) * 1e9
    peak = [footprint()]

    def watch():
        while True:
            used = footprint()
            peak[0] = max(peak[0], used)
            if used > ceiling:
                print(f'Stopped: {used / 1e9:.1f} GB is over the {ceiling / 1e9:.1f} GB limit. '
                      'Close other apps and run it again.', file=sys.stderr, flush=True)
                os._exit(2)
            time.sleep(every)

    threading.Thread(target=watch, daemon=True).start()
    return lambda: max(peak[0], footprint()) / 1e9
