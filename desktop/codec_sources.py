"""Package the exact FFmpeg inputs for the pinned Electron."""
import hashlib
import json
from pathlib import Path
import subprocess
import tarfile
import zipfile

HERE = Path(__file__).resolve().parent
LOCK = json.loads((HERE / "licenses/codecs.json").read_text())
CACHE = HERE / "build/codec-src"


def tree_hash(path):
    # Gitiles regenerates archive timestamps. Hash paths, modes, links and file bytes.
    digest = hashlib.sha256()
    with tarfile.open(path, "r|gz") as archive:
        for member in archive:
            digest.update(json.dumps([member.name, member.mode, member.linkname,
                                      member.type.hex(), member.size]).encode())
            if member.isfile():
                digest.update(hashlib.file_digest(archive.extractfile(member), "sha256").digest())
    return digest.hexdigest()


def fetch(bundle, name, url, expected):
    path = CACHE / name
    path.parent.mkdir(exist_ok=True, parents=True)
    if not path.exists():
        if name.startswith("patches/"):
            raw = subprocess.check_output(["gh", "api", "-H", "Accept: application/vnd.github.raw+json", url])
            path.write_bytes(raw)
        else:
            subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "180",
                        url, "-o", path], check=True)
    actual = tree_hash(path) if name.endswith(".tar.gz") else hashlib.sha256(path.read_bytes()).hexdigest()
    if actual != expected:
        raise ValueError(f"Source verification failed: {name}")
    bundle.write(path, name)


def verify_versions():
    package = json.loads((HERE / "package.json").read_text())
    if package["devDependencies"]["electron"] != LOCK["electron"]:
        raise ValueError("Electron 버전이 바뀌었습니다. FFmpeg 소스와 패치 목록을 갱신하세요.")
    return package["version"]


if __name__ == "__main__":
    version = verify_versions()
    output = HERE / f"dist/Forma-{version}-sources.zip"
    output.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(output, "w") as bundle:
        for name in ("codecs.json", "SOURCES.md"):
            bundle.write(HERE / "licenses" / name, name)
        for revision, expected in LOCK["sources"].items():
            name = revision + ".tar.gz"
            fetch(bundle, name, "https://chromium.googlesource.com/chromium/third_party/ffmpeg/+archive/" + name, expected)
        for name, expected in LOCK["patches"].items():
            path = "patches/" + name
            fetch(bundle, path, f"repos/electron/electron/contents/patches/ffmpeg/{name}?ref=v{LOCK['electron']}", expected)
    print(output.name)
