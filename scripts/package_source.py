"""Build the self-hostable PhotoShift download using the Python standard library."""
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DOWNLOAD = ROOT / "docs" / "photoshift-source.zip"
FILES = (
    "README.md", "LICENSE", "serve.py",
    "scripts/package_source.py", "scripts/build_models.py", "scripts/verify_models.mjs",
    "scripts/check-chemistry.mjs", "scripts/chem_reference.py", "scripts/browser-smoke.mjs",
    "docs/index.html", "docs/styles.css", "docs/app.js", "docs/icons.js", "docs/language.js",
    "docs/favicon.svg", "docs/engine/chem.js", "docs/engine/model.js", "docs/engine/evidence.js",
    "docs/engine/published-pairs.json", "docs/measurement-template.csv", ".github/ISSUE_TEMPLATE/measurement.yml",
    "docs/engine/fixed20.json", "docs/engine/structure2d.json",
    "docs/vendor/package.json", "docs/vendor/RDKit_minimal.js", "docs/vendor/RDKit_minimal.wasm",
    "docs/vendor/RDKit-LICENSE.txt", "docs/vendor/RDKit-SOURCE.txt",
    "docs/vendor/DM-Sans.ttf", "docs/vendor/DM-Sans-LICENSE.txt",
)


def build_source_archive():
    # Fixed timestamps and a file allowlist keep downloads reproducible and restricted to release files.
    with NamedTemporaryFile(dir=DOWNLOAD.parent, suffix=".tmp", delete=False) as tmp:
        staged = Path(tmp.name)
    try:
        with ZipFile(staged, "w", compression=ZIP_DEFLATED) as archive:
            for name in sorted(FILES):
                entry = ZipInfo("PhotoShift/" + name, date_time=(2026, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, (ROOT / name).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=7)
        staged.replace(DOWNLOAD)
    finally:
        staged.unlink(missing_ok=True)
    return DOWNLOAD


if __name__ == "__main__":
    print(build_source_archive())

