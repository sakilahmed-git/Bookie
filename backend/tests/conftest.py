import os
import sys
import tempfile
from pathlib import Path

_tmp = tempfile.mkdtemp(prefix="bookie-test-")
os.environ["BOOKIE_DATA_DIR"] = _tmp
os.environ["BOOKIE_LLM_API_KEY"] = ""
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

SAMPLES = Path(__file__).resolve().parents[2] / "samples"


@pytest.fixture(scope="session")
def client():
    import main
    with TestClient(main.app) as c:
        yield c


@pytest.fixture(scope="session")
def doc_id(client):
    r = client.post("/api/documents", files={"file": ("ml.md", (SAMPLES / "intro_to_machine_learning.md").read_bytes())})
    assert r.status_code == 201
    return r.json()["id"]
