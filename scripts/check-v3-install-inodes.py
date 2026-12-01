"""Check the capacity for release copies on their actual destination filesystems."""
import os
from pathlib import Path
import sys


# Leave the same operating headroom required by the existing site preflight.
RESERVE = 1500


def tree_entries(root):
    # Count directory entries, including links, without following them.
    total = 1
    pending = [root]
    while pending:
        with os.scandir(pending.pop()) as directory:
            for entry in directory:
                total += 1
                if entry.is_dir(follow_symlinks=False):
                    pending.append(entry.path)
    return total


def check_copies(pairs):
    counts, mounts = {}, {}
    for destination, source in pairs:
        directory = Path(destination)
        while not directory.exists():
            if directory.parent == directory:
                raise ValueError('Missing destination filesystem')
            directory = directory.parent
        if not directory.is_dir() or Path(source).is_symlink() or not Path(source).is_dir():
            raise ValueError('Invalid copy directory')
        device = directory.stat().st_dev
        if source not in counts:
            counts[source] = tree_entries(source)
        if device not in mounts:
            mounts[device] = [directory, 0]
        mounts[device][1] += counts[source]

    for directory, entries in mounts.values():
        available = os.statvfs(directory).f_favail
        required = entries + RESERVE
        if available < required:
            raise ValueError(f'UNIFIED_INSUFFICIENT_CAPACITY path={directory} free_inodes={available} '
                             f'copy_entries={entries} required_inodes={required}')


if __name__ == '__main__':
    args = sys.argv[1:]
    if not args or len(args) % 2:
        sys.exit('Usage: check-v3-install-inodes.py DESTINATION SOURCE [DESTINATION SOURCE ...]')
    try:
        check_copies(zip(args[::2], args[1::2]))
    except (OSError, ValueError) as error:
        sys.exit(str(error))
