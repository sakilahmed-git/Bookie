import io
from tests.conftest import SAMPLES


def _upload(client, name, data):
    return client.post("/api/documents", files={"file": (name, data)})


def test_upload_markdown_is_processed_and_listed(client, doc_id):
    d = client.get(f"/api/documents/{doc_id}").json()
    assert d["status"] == "ready" and d["words"] > 300 and d["chunk_count"] >= 3
    assert "training set" in [c["term"].lower() for c in d["concepts"]]
    assert "Training and Generalisation" in d["headings"]


def test_pdf_and_docx_extraction_keep_structure(client):
    pdf = _upload(client, "ml.pdf", (SAMPLES / "intro_to_machine_learning.pdf").read_bytes()).json()
    docx = _upload(client, "ml.docx", (SAMPLES / "intro_to_machine_learning.docx").read_bytes()).json()
    p, d = client.get(f"/api/documents/{pdf['id']}").json(), client.get(f"/api/documents/{docx['id']}").json()
    assert p["status"] == "ready" and p["pages"] == 4
    assert d["status"] == "ready" and "Neural Networks" in d["headings"]
    chunks = client.get(f"/api/documents/{pdf['id']}/chunks").json()["chunks"]
    assert any(c["page"] == 3 for c in chunks)  # page numbers survive for citations


def test_duplicate_upload_is_detected(client, doc_id):
    r = _upload(client, "again.md", (SAMPLES / "intro_to_machine_learning.md").read_bytes()).json()
    assert r["duplicate"] is True and r["id"] == doc_id


def test_rejects_bad_files(client):
    assert _upload(client, "x.exe", b"MZ....").status_code == 415
    assert _upload(client, "empty.txt", b"").status_code == 400
    fake = _upload(client, "fake.pdf", b"this is not a pdf at all, just text content here")
    assert fake.status_code == 201
    got = client.get(f"/api/documents/{fake.json()['id']}").json()
    assert got["status"] == "failed" and "not a valid PDF" in got["error"]
    badzip = _upload(client, "bad.docx", b"PK-not-really-a-zip-file-just-bytes")
    assert client.get(f"/api/documents/{badzip.json()['id']}").json()["status"] == "failed"


def test_upload_size_limit(client, monkeypatch):
    import config
    monkeypatch.setattr(config, "MAX_UPLOAD_BYTES", 1024)
    assert _upload(client, "big.txt", b"a" * 5000).status_code == 413


def test_organise_search_and_delete(client):
    text = b"Photosynthesis converts light energy into chemical energy inside the chloroplasts of plant cells. " * 6
    import config
    before = len(list(config.UPLOAD_DIR.iterdir()))
    doc = _upload(client, "bio notes.txt", text).json()
    assert len(list(config.UPLOAD_DIR.iterdir())) == before + 1
    r = client.patch(f"/api/documents/{doc['id']}", json={"title": "Biology", "tags": ["bio", "exam"], "folder": "Science", "favorite": True})
    assert r.json()["tags"] == ["bio", "exam"] and r.json()["favorite"] is True
    assert client.get("/api/documents", params={"folder": "Science"}).json()["total"] == 1
    assert client.get("/api/documents", params={"q": "Biology"}).json()["total"] == 1
    hits = client.get("/api/search", params={"q": "chloroplasts photosynthesis"}).json()["results"]
    assert hits and hits[0]["doc_title"] == "Biology"
    assert client.delete(f"/api/documents/{doc['id']}").json()["deleted"]
    assert client.get(f"/api/documents/{doc['id']}").status_code == 404
    assert len(list(config.UPLOAD_DIR.iterdir())) == before  # stored file removed from disk


def test_original_file_download_is_served_safely(client, doc_id):
    r = client.get(f"/api/documents/{doc_id}/file")
    assert r.status_code == 200 and r.headers["x-content-type-options"] == "nosniff"
    assert client.get("/api/documents/9999/file").status_code == 404


def test_long_document_is_chunked_and_searchable(client):
    para = "The mitochondrion is the organelle that produces most of the cell's ATP through oxidative phosphorylation. "
    other = "Quantum entanglement links the states of two particles regardless of the distance between them. "
    body = ("\n\n".join([f"## Section {i}\n\n" + (para if i % 2 else other) * 8 for i in range(60)])).encode()
    d = _upload(client, "long.md", body).json()
    info = client.get(f"/api/documents/{d['id']}").json()
    assert info["status"] == "ready" and info["chunk_count"] >= 60
    res = client.get(f"/api/documents/{d['id']}/search", params={"q": "oxidative phosphorylation ATP"}).json()["results"]
    assert res and "ATP" in res[0]["text"]
