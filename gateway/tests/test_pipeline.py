import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.main import split_chunks

def test_chunks_cover_text():
    text = "alpha " * 500
    chunks = split_chunks(text, size=200, overlap=20)
    assert len(chunks) > 1
    assert all(chunks)

def test_empty_document_rejected_by_chunker():
    assert split_chunks("   ") == []
