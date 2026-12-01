"""Check the capacity for release copies on their actual destination filesystems."""
import filecmp
from functools import lru_cache
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys


# Leave the same operating headroom required by the existing site preflight.
RESERVE = 1500
# A dashboard-only resume keeps its verification scratch on the build filesystem.
# The destination needs its own headroom plus one inode for the release manifest.
RESUMED_SITE_RESERVE = 1024 + 1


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
        check_entries(directory, entries)


def check_entries(directory, entries, reserve=RESERVE):
    available = os.statvfs(directory).f_favail
    required = entries + reserve
    if available < required:
        raise ValueError(f'UNIFIED_INSUFFICIENT_CAPACITY path={directory} free_inodes={available} '
                         f'copy_entries={entries} required_inodes={required}')


def plan_dependency_links(source, roots, device):
    owner = os.geteuid()

    @lru_cache(maxsize=None)
    def trusted_directory(directory, root):
        try:
            info = directory.lstat()
        except (FileNotFoundError, NotADirectoryError):
            return False
        return (stat.S_ISDIR(info.st_mode) and info.st_uid == owner and not info.st_mode & 0o022
                and (directory == root or trusted_directory(directory.parent, root)))

    links = {}
    for directory, _, filenames in os.walk(source):
        for filename in filenames:
            original = Path(directory) / filename
            info = original.lstat()
            if not stat.S_ISREG(info.st_mode) or info.st_uid != owner or info.st_mode & 0o022:
                continue
            relative = original.relative_to(source)
            for root in roots:
                candidate = root / relative
                try:
                    available = candidate.lstat()
                except (FileNotFoundError, NotADirectoryError):
                    continue
                if (stat.S_ISREG(available.st_mode) and available.st_dev == device
                        and available.st_uid == info.st_uid and available.st_gid == info.st_gid
                        and available.st_mode == info.st_mode and available.st_size == info.st_size
                        and trusted_directory(candidate.parent, root)
                        and (candidate == original or filecmp.cmp(original, candidate, shallow=False))):
                    links[original] = candidate
                    break
    return links


def copy_linked_tree(source, target, links, *, dirs_exist_ok=False):
    def copy_file(src, dst):
        existing = links.get(Path(src))
        if existing is not None:
            os.link(existing, dst, follow_symlinks=False)
            return dst
        shutil.copyfile(src, dst)
        if os.geteuid() == 0:
            info = os.stat(src, follow_symlinks=False)
            os.chown(dst, info.st_uid, info.st_gid)
        shutil.copystat(src, dst)
        return dst

    shutil.copytree(source, target, symlinks=True, copy_function=copy_file, dirs_exist_ok=dirs_exist_ok)
    if os.geteuid() == 0:
        for directory, folders, filenames in os.walk(source):
            root = Path(directory)
            for path in (root, *(root / name for name in folders + filenames if (root / name).is_symlink())):
                info = path.lstat()
                copied = target / path.relative_to(source)
                owner = copied.lstat()
                if (owner.st_uid, owner.st_gid) != (info.st_uid, info.st_gid):
                    os.chown(copied, info.st_uid, info.st_gid, follow_symlinks=False)
                    if stat.S_ISDIR(info.st_mode):
                        os.chmod(copied, stat.S_IMODE(info.st_mode))


def copy_release(destination, source, candidates, *, dependencies_only=False, reserve=RESERVE):
    source, destination = Path(source), Path(destination)
    link_source = source / 'node_modules' if dependencies_only else source
    if (source.is_symlink() or not source.is_dir() or link_source.is_symlink()
            or not link_source.is_dir() or destination.is_symlink()
            or (destination.exists() and (not destination.is_dir() or any(destination.iterdir())))):
        raise ValueError('Unsafe release copy paths')
    roots = [path.resolve() for path in map(Path, candidates) if path.is_dir() and not path.is_symlink()]
    directory = destination if destination.exists() else destination.parent
    links = plan_dependency_links(link_source, roots, directory.stat().st_dev)
    # Count only entries that allocate new inodes. Never change a shared file
    # after staging it. Both source releases remain independently usable.
    check_entries(directory, tree_entries(source) - len(links) - int(destination.exists()), reserve)
    if dependencies_only:
        destination.mkdir(exist_ok=True)
        entries = [str(entry) for entry in source.iterdir() if entry != link_source]
        if entries:
            subprocess.run(['cp', '-a', '--', *entries, str(destination)], check=True)
        copy_linked_tree(link_source, destination / 'node_modules', links)
        shutil.copystat(source, destination, follow_symlinks=False)
    else:
        copy_linked_tree(source, destination, links, dirs_exist_ok=destination.exists())
    print(f'UNIFIED_SHARED_RUNTIME_FILES={len(links)}')


def copy_with_shared_dependencies(destination, source, candidates):
    copy_release(destination, source, candidates, dependencies_only=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    try:
        if len(args) >= 3 and args[0] in ('--copy-shared-dependencies', '--copy-shared-tree', '--copy-resumed-site'):
            copy_release(args[1], args[2], args[3:], dependencies_only=args[0] == '--copy-shared-dependencies',
                         reserve=RESUMED_SITE_RESERVE if args[0] == '--copy-resumed-site' else RESERVE)
        elif not args or len(args) % 2:
            sys.exit('Usage: check-v3-install-inodes.py DESTINATION SOURCE [DESTINATION SOURCE ...]')
        else:
            check_copies(zip(args[::2], args[1::2]))
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
