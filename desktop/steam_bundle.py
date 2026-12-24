"""Create a deployable depot ZIP and a checksum manifest beside the depot."""
import argparse
from hashlib import sha256
from pathlib import Path
import re
import shutil
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def digest(file):
    with file.open('rb') as stream:
        return sha256_file(stream)


def sha256_file(stream):
    hash_ = sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b''):
        hash_.update(block)
    return hash_.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('depot', type=Path)
    parser.add_argument('version')
    args = parser.parse_args()
    depot = args.depot.resolve(strict=True)
    if not re.fullmatch(r'\d+\.\d+\.\d+', args.version) or depot.name != 'Jinyuan-win32-x64':
        parser.error('invalid depot name or version')
    out = depot.parent
    entries = sorted(depot.rglob('*'))
    if any(item.is_symlink() or item.name.lower() in
           {'steam_appid.txt', 'steam_appid.example.txt', '.git', 'node_modules', 'default_app.asar'}
           for item in entries):
        parser.error('developer-only file or symlink in depot')
    files = {item.relative_to(depot).as_posix(): item for item in entries if item.is_file()}
    if not {'Jinyuan.exe', 'resources/app.asar', 'LICENSE', 'LICENSES.chromium.html',
            'game-licenses/LICENSE-Jinyuan.txt', 'game-licenses/LICENSE-NotoSansSC.txt',
            'game-licenses/LICENSE-MaShanZheng.txt', 'game-licenses/LICENSE-LXGWWenKai.txt'} <= files.keys():
        parser.error('runtime or third-party notices missing')
    archive = out / f'Jinyuan-{args.version}-win-x64.zip'
    manifest = out / 'SHA256SUMS.txt'
    if archive.exists() or manifest.exists():
        parser.error('refusing to overwrite an existing archive or manifest')
    hashes = {name: digest(file) for name, file in files.items()}
    with ZipFile(archive, 'x', allowZip64=True) as zip_:
        for name, file in files.items():
            entry = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            entry.compress_type = ZIP_DEFLATED
            with file.open('rb') as stream, zip_.open(entry, 'w') as dest:
                shutil.copyfileobj(stream, dest)
    with ZipFile(archive) as zip_:
        for name, expected in hashes.items():
            with zip_.open(name) as stored:
                if sha256_file(stored) != expected:
                    raise ValueError(f'archive mismatch: {name}')
    standalone = out / '烬渊.html'
    with manifest.open('x', encoding='utf-8', newline='\n') as output:
        for asset in (archive, standalone):
            output.write(f'{digest(asset)}  {asset.name}\n')
        for name, checksum in hashes.items():
            output.write(f'{checksum}  {depot.name}/{name}\n')
    print(f'Depot ZIP verified: {len(files)} files, {archive.stat().st_size} bytes')


if __name__ == '__main__':
    main()
