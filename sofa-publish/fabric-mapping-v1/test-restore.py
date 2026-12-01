#!/usr/bin/env python3
"""Verify frozen baseline staging and the final visitor interface preserve other files."""
from pathlib import Path
import hashlib
import importlib.util
import json
import tempfile

package = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("mapping_restore", package / "restore.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
baseline = (package / "baseline/fabric-mapping.html").read_bytes()
consumer = (package / "files/fabric-mapping.html").read_bytes()
old_data = module.read_payload(baseline.decode("utf-8"))
new_data = module.read_payload(consumer.decode("utf-8"))
assert old_data == new_data
baseline_record = json.loads((package / "baseline-manifest.json").read_text())["files"][0]
with tempfile.TemporaryDirectory(prefix="somass-interface-staging-") as temp:
    site = Path(temp) / "site"
    sofa = site / "sofa"
    sofa.mkdir(parents=True)
    (sofa / "material-gallery.html").write_text("Preserved SO-MASS gallery")
    (sofa / "PACKAGE-MEMBERS.json").write_text('{"schemaVersion":1,"members":[]}')
    for material in old_data["materials"]:
        references = [material["swatch"], material["actual"]]
        references += [view[key] for view in material["views"] for key in ("src", "thumb")]
        for reference in references:
            if reference.startswith("assets/"):
                target = sofa / reference
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(b"Preserved source media")
    before = {p.relative_to(sofa).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
              for p in sofa.rglob("*") if p.is_file()}
    module.restore(package, site, baseline=True)
    staged = (sofa / "fabric-mapping.html").read_bytes()
    assert staged == baseline
    assert len(staged) == baseline_record["bytes"]
    assert hashlib.sha256(staged).hexdigest() == baseline_record["sha256"]
    module.restore(package, site)
    assert (sofa / "fabric-mapping.html").read_bytes() == consumer
    for name, digest in before.items():
        assert hashlib.sha256((sofa / name).read_bytes()).hexdigest() == digest, name
print(json.dumps({"pass": True, "approvedBaselineExact": True,
                  "visitorInterfaceAppliedLast": True, "catalogueDataUnchanged": True,
                  "otherFilesPreserved": len(before)}))

