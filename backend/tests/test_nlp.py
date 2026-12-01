import pytest

from nlp.chunker import chunk_pages, split_sentences
from nlp.document_loader import ExtractionError, Page, extract_document_text
from nlp.engine import BookieNLPEngine
from nlp.retrieval import ChunkIndex, stem
from nlp.study import definition_term


def test_text_extraction_and_unsupported_format():
    assert "structured" in extract_document_text("a.txt", b"Natural language processing creates structured data from text.")
    with pytest.raises(ExtractionError):
        extract_document_text("a.exe", b"x")


def test_sentence_split_handles_abbrev_free_text():
    assert len(split_sentences("Cells divide. Mitosis has phases! Is it fast? Yes it is.")) == 4


def test_chunker_tracks_headings_and_pages():
    pages = [Page(1, "# Intro\n\n" + "Alpha beta gamma delta. " * 20), Page(2, "## Methods\n\n" + "Epsilon zeta eta theta. " * 20)]
    chunks = chunk_pages(pages)
    assert chunks[0].heading == "Intro" and chunks[0].page == 1
    assert chunks[-1].heading == "Methods" and chunks[-1].page == 2


def test_definition_parser_rejects_clauses():
    assert definition_term("A validation set is held back to tune hyperparameters and compare models.")[0] == "validation set"
    assert definition_term("Underfitting occurs when a model is too simple to capture the pattern.") is None


def test_stemmer_conflates_inflections():
    assert stem("regularisation") == stem("regularisations") or stem("models") == stem("model")


def test_retrieval_ranks_relevant_chunk_and_ignores_unrelated():
    chunks = [{"id": i, "doc_id": 1, "idx": i, "page": None, "heading": "", "text": t} for i, t in enumerate([
        "Mitochondria produce ATP through oxidative phosphorylation in eukaryotic cells.",
        "The French Revolution began in 1789 and transformed European politics.",
        "Gradient descent minimises a loss function by following its negative gradient.",
    ])]
    idx = ChunkIndex(chunks)
    assert idx.search("how do mitochondria make ATP")[0].idx == 0
    assert idx.search("What is gradient descent?")[0].idx == 2
    assert idx.search("quantum chromodynamics lattice") == []


def test_engine_analysis_and_concepts():
    e = BookieNLPEngine(prefer_model=False)
    r = e.analyze("Machine learning studies patterns in data. Machine learning models use data to make predictions.")
    assert r["statistics"]["sentences"] == 2 and r["keywords"]
    with pytest.raises(ValueError, match="20 characters"):
        e.analyze("short")
    c = e.extract_concepts(["Machine learning models learn from data.", "Data drives machine learning progress."])
    assert c["concepts"]


def test_eval_script_runs_on_squad_format():
    from eval.eval_retrieval import evaluate
    data = {"data": [{"title": "Bio", "paragraphs": [
        {"context": "Mitochondria produce ATP through oxidative phosphorylation in cells.",
         "qas": [{"question": "What do mitochondria produce?", "answers": [{"text": "ATP"}], "is_impossible": False},
                 {"question": "Who painted the Mona Lisa?", "answers": [], "is_impossible": True}]},
        {"context": "The French Revolution began in 1789 and reshaped European politics.", "qas": []}]}]}
    r = evaluate(data, articles=1, k=2)
    assert r["hit_at_k"] == 1.0 and r["abstention_rate"] == 1.0
