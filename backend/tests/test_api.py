import io
import os
import sys
import tempfile
from pathlib import Path

import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient
from pptx import Presentation

# Use an isolated temporary SQLite DB for tests
_tmp_dir = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmp_dir.name) / 'test_studyflow.db'}"
os.environ["UPLOAD_DIR"] = str(Path(_tmp_dir.name) / "uploads")
os.environ["AI_PROVIDER"] = "local"

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.database import Base, engine
from app.main import app


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c


def _make_pdf_bytes(text: str) -> bytes:
    """Create a valid minimal single-page PDF with selectable text."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    # Wrap long lines for readability
    words = escaped.split()
    lines = []
    cur = []
    for w in words:
        cur.append(w)
        if len(" ".join(cur)) > 72:
            lines.append(" ".join(cur))
            cur = []
    if cur:
        lines.append(" ".join(cur))

    content_lines = ["BT", "/F1 11 Tf", "50 750 Td", "14 TL"]
    for i, ln in enumerate(lines):
        if i == 0:
            content_lines.append(f"({ln}) Tj")
        else:
            content_lines.append(f"T* ({ln}) Tj")
    content_lines.append("ET")
    stream = "\n".join(content_lines).encode("latin-1", errors="ignore")

    objs = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("ascii") + stream + b"\nendstream\nendobj\n",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(out.tell())
        out.write(obj)
    xref_pos = out.tell()
    out.write(f"xref\n0 {len(objs) + 1}\n".encode("ascii"))
    out.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.write(f"{off:010d} 00000 n \n".encode("ascii"))
    out.write(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))
    return out.getvalue()


def _make_docx_bytes() -> bytes:
    doc = DocxDocument()
    doc.add_heading("Cell Biology Study Guide", level=1)
    doc.add_paragraph(
        "Mitochondria is the powerhouse organelle responsible for generating adenosine triphosphate (ATP) "
        "through cellular respiration. Cellular respiration converts glucose and oxygen into usable chemical energy."
    )
    doc.add_paragraph(
        "Osmosis refers to the passive diffusion of water molecules across a selectively permeable membrane "
        "from an area of lower solute concentration to higher solute concentration."
    )
    doc.add_paragraph(
        "Ribosomes are molecular machines that synthesize proteins by translating messenger RNA sequences into amino acid chains."
    )
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_pptx_bytes() -> bytes:
    prs = Presentation()
    s1 = prs.slides.add_slide(prs.slide_layouts[1])
    s1.shapes.title.text = "HTTP & REST Architecture"
    s1.placeholders[1].text = (
        "REST is an architectural style that uses stateless HTTP requests to manipulate resources. "
        "Idempotency means repeating the same PUT or DELETE request yields the exact same server state."
    )
    s2 = prs.slides.add_slide(prs.slide_layouts[1])
    s2.shapes.title.text = "Authentication & Security"
    s2.placeholders[1].text = (
        "JWT refers to JSON Web Token, a signed compact format used to transmit claims securely between parties. "
        "Password hashing with bcrypt protects user credentials against rainbow table and brute-force attacks."
    )
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_full_end_to_end_flow(client):
    # 1. Auth: unauthorized access rejected
    assert client.get("/api/documents").status_code == 401

    # Register User A
    reg_a = client.post(
        "/api/auth/register",
        json={"full_name": "Ada Lovelace", "email": "ada@example.com", "password": "strongpassword123"},
    )
    assert reg_a.status_code == 201
    token_a = reg_a.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # Duplicate email rejected
    assert (
        client.post(
            "/api/auth/register",
            json={"full_name": "Ada Duplicate", "email": "ada@example.com", "password": "password123"},
        ).status_code
        == 409
    )

    # Wrong password rejected
    assert (
        client.post("/api/auth/login", json={"email": "ada@example.com", "password": "wrongpassword"}).status_code
        == 401
    )

    # Profile update
    prof = client.patch("/api/auth/me", json={"study_goal_hours_per_week": 15}, headers=headers_a)
    assert prof.status_code == 200
    assert prof.json()["study_goal_hours_per_week"] == 15

    # 2. Upload PDF, DOCX, PPTX
    pdf_bytes = _make_pdf_bytes(
        "Photosynthesis is the biological process by which green plants convert light energy into chemical energy. "
        "Chlorophyll is the green pigment that absorbs sunlight inside chloroplasts. "
        "Carbon fixation occurs during the Calvin cycle to produce glucose."
    )
    r_pdf = client.post(
        "/api/documents/upload",
        files={"file": ("photosynthesis.pdf", pdf_bytes, "application/pdf")},
        data={"title": "Photosynthesis Lecture", "subject": "Biology"},
        headers=headers_a,
    )
    assert r_pdf.status_code == 201, r_pdf.text
    pdf_doc = r_pdf.json()
    assert pdf_doc["file_type"] == "pdf"
    assert "Photosynthesis" in pdf_doc["raw_text"]
    assert len(pdf_doc["summary"]) > 10

    r_docx = client.post(
        "/api/documents/upload",
        files={"file": ("cell_bio.docx", _make_docx_bytes(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        data={"title": "Cell Biology Guide", "subject": "Biology"},
        headers=headers_a,
    )
    assert r_docx.status_code == 201, r_docx.text
    docx_doc = r_docx.json()
    assert docx_doc["file_type"] == "docx"
    assert "Mitochondria" in docx_doc["raw_text"]

    r_pptx = client.post(
        "/api/documents/upload",
        files={"file": ("rest_slides.pptx", _make_pptx_bytes(), "application/vnd.openxmlformats-officedocument.presentationml.presentation")},
        data={"title": "REST API Slides", "subject": "Computer Science"},
        headers=headers_a,
    )
    assert r_pptx.status_code == 201, r_pptx.text
    pptx_doc = r_pptx.json()
    assert pptx_doc["file_type"] == "pptx"
    assert "Idempotency" in pptx_doc["raw_text"]
    assert pptx_doc["page_count"] == 2

    # Unsupported extension rejected
    r_bad = client.post(
        "/api/documents/upload",
        files={"file": ("notes.exe", b"nope", "application/octet-stream")},
        headers=headers_a,
    )
    assert r_bad.status_code == 400

    # Re-summarize works
    r_resum = client.post(f"/api/documents/{docx_doc['id']}/summarize", headers=headers_a)
    assert r_resum.status_code == 200
    assert r_resum.json()["summary"]

    # 3. Grounded AI Chat with Citations
    s_resp = client.post(
        "/api/chat/sessions",
        json={"title": "Bio Review", "document_ids": [docx_doc["id"], pdf_doc["id"]]},
        headers=headers_a,
    )
    assert s_resp.status_code == 201
    sid = s_resp.json()["id"]

    msg_resp = client.post(
        f"/api/chat/sessions/{sid}/messages",
        json={"content": "What is osmosis and how do mitochondria produce ATP?"},
        headers=headers_a,
    )
    assert msg_resp.status_code == 200
    turn = msg_resp.json()
    assert turn["assistant_message"]["role"] == "assistant"
    assert len(turn["assistant_message"]["citations"]) >= 1
    assert "osmosis" in turn["assistant_message"]["content"].lower() or "mitochondria" in turn["assistant_message"]["content"].lower()

    # 4. Quiz Generation, Taking & Grading
    q_resp = client.post(
        "/api/quizzes/generate",
        json={"document_id": docx_doc["id"], "num_questions": 3, "difficulty": "medium"},
        headers=headers_a,
    )
    assert q_resp.status_code == 201
    quiz = q_resp.json()
    assert len(quiz["questions"]) >= 1
    # Ensure answers are hidden when taking quiz
    assert quiz["questions"][0]["correct_index"] is None

    answers = {str(q["id"]): 0 for q in quiz["questions"]}
    sub_resp = client.post(
        f"/api/quizzes/{quiz['id']}/submit",
        json={"answers": answers, "duration_seconds": 90},
        headers=headers_a,
    )
    assert sub_resp.status_code == 200
    attempt = sub_resp.json()
    assert attempt["total_questions"] == len(quiz["questions"])
    assert len(attempt["feedback"]) == len(quiz["questions"])

    # 5. Flashcards & SM-2 Review
    fc_resp = client.post(
        "/api/flashcards/generate",
        json={"document_id": pptx_doc["id"], "num_cards": 4},
        headers=headers_a,
    )
    assert fc_resp.status_code == 201
    deck = fc_resp.json()
    assert len(deck["cards"]) >= 1
    first_card_id = deck["cards"][0]["id"]

    rev_resp = client.post(f"/api/flashcards/cards/{first_card_id}/review", json={"quality": 5}, headers=headers_a)
    assert rev_resp.status_code == 200
    assert rev_resp.json()["repetitions"] == 1
    assert rev_resp.json()["interval_days"] >= 1

    # Add manual card
    add_c = client.post(
        f"/api/flashcards/decks/{deck['id']}/cards",
        json={"front": "What does HTTP 201 mean?", "back": "Created — new resource stored successfully."},
        headers=headers_a,
    )
    assert add_c.status_code == 201

    # 6. Planner Tasks, Exams, Auto Revision Plan, Focus Timer
    t_resp = client.post(
        "/api/planner/tasks",
        json={"title": "Review ATP synthesis", "subject": "Biology", "duration_minutes": 40, "priority": "high"},
        headers=headers_a,
    )
    assert t_resp.status_code == 201
    tid = t_resp.json()["id"]
    t_done = client.patch(f"/api/planner/tasks/{tid}", json={"completed": True}, headers=headers_a)
    assert t_done.status_code == 200
    assert t_done.json()["completed"] is True

    e_resp = client.post(
        "/api/planner/exams",
        json={"title": "Biology Final", "subject": "Biology", "exam_date": "2026-12-30", "exam_time": "10:00", "color": "emerald"},
        headers=headers_a,
    )
    assert e_resp.status_code == 201
    eid = e_resp.json()["id"]

    plan_resp = client.post(f"/api/planner/exams/{eid}/generate-plan", headers=headers_a)
    assert plan_resp.status_code == 200
    assert len(plan_resp.json()) >= 2

    focus_resp = client.post(
        "/api/planner/focus-log",
        json={"minutes": 25, "subject": "Biology", "details": "Pomodoro completed"},
        headers=headers_a,
    )
    assert focus_resp.status_code == 201

    # 7. Analytics Overview
    an = client.get("/api/analytics/overview", headers=headers_a)
    assert an.status_code == 200
    stats = an.json()
    assert stats["documents_count"] == 3
    assert stats["quizzes_count"] == 1
    assert stats["quiz_attempts_count"] == 1
    assert stats["flashcards_total"] >= 2
    assert stats["tasks_completed"] == 1
    assert stats["study_minutes_this_week"] >= 65
    assert stats["streak_days"] >= 1

    # 8. Strict User Isolation check (User B cannot access User A's resources)
    reg_b = client.post(
        "/api/auth/register",
        json={"full_name": "Alan Turing", "email": "alan@example.com", "password": "strongpassword456"},
    )
    assert reg_b.status_code == 201
    headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}
    assert client.get(f"/api/documents/{pdf_doc['id']}", headers=headers_b).status_code == 404
    assert client.get(f"/api/chat/sessions/{sid}", headers=headers_b).status_code == 404
    assert client.get(f"/api/quizzes/{quiz['id']}", headers=headers_b).status_code == 404
    assert client.get(f"/api/flashcards/decks/{deck['id']}", headers=headers_b).status_code == 404
    assert client.delete(f"/api/planner/exams/{eid}", headers=headers_b).status_code == 404

    # 9. Sample kit seed endpoint works for User B
    seed = client.post("/api/auth/seed-sample", headers=headers_b)
    assert seed.status_code == 200
    assert seed.json()["already_loaded"] is False
    docs_b = client.get("/api/documents", headers=headers_b).json()
    assert len(docs_b) == 1
