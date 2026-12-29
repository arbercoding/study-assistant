import json
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..config import settings
from ..database import get_db
from ..models import Document, DocumentChunk, StudyLog, User
from ..schemas import DocumentDetailOut, DocumentOut, DocumentUpdate
from ..services.ai_engine import summarize_document
from ..services.parser import ALLOWED_EXTENSIONS, parse_uploaded_document

router = APIRouter(prefix="/api/documents", tags=["documents"])


def _serialize_doc(doc: Document, include_raw: bool = False):
    try:
        takeaways = json.loads(doc.key_takeaways_json or "[]")
    except json.JSONDecodeError:
        takeaways = []
    try:
        topics = json.loads(doc.topics_json or "[]")
    except json.JSONDecodeError:
        topics = []

    base = dict(
        id=doc.id,
        title=doc.title,
        original_filename=doc.original_filename,
        file_type=doc.file_type,
        file_size=doc.file_size,
        subject=doc.subject,
        page_count=doc.page_count,
        word_count=doc.word_count,
        summary=doc.summary,
        key_takeaways=takeaways,
        topics=topics,
        status=doc.status,
        error_message=doc.error_message,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )
    if include_raw:
        return DocumentDetailOut(**base, raw_text=doc.raw_text)
    return DocumentOut(**base)


@router.get("", response_model=list[DocumentOut])
def list_documents(
    search: Optional[str] = Query(None),
    subject: Optional[str] = Query(None),
    file_type: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Document).filter(Document.user_id == current_user.id)
    if subject and subject.lower() != "all":
        q = q.filter(Document.subject == subject)
    if file_type and file_type.lower() != "all":
        q = q.filter(Document.file_type == file_type.lower())
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            (Document.title.ilike(term))
            | (Document.original_filename.ilike(term))
            | (Document.subject.ilike(term))
            | (Document.summary.ilike(term))
        )
    docs = q.order_by(Document.created_at.desc()).all()
    return [_serialize_doc(d) for d in docs]


@router.post("/upload", response_model=DocumentDetailOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    subject: str = Form("General"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    filename = Path(file.filename or "document").name
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Please upload a PDF (.pdf), Word (.docx), or PowerPoint (.pptx) file.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > settings.MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB.",
        )

    stored_name = f"{uuid.uuid4().hex}{ext}"
    user_dir = settings.UPLOAD_DIR / f"user_{current_user.id}"
    user_dir.mkdir(parents=True, exist_ok=True)
    dest_path = (user_dir / stored_name).resolve()
    # Prevent path traversal
    if not str(dest_path).startswith(str(user_dir.resolve())):
        raise HTTPException(status_code=400, detail="Invalid upload path.")

    dest_path.write_bytes(content)

    doc_title = (title or "").strip() or Path(filename).stem.replace("_", " ").replace("-", " ").strip()
    clean_subject = (subject or "General").strip() or "General"

    try:
        parsed = parse_uploaded_document(dest_path, ext.lstrip("."))
    except Exception as exc:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=422,
            detail=f"Could not extract text from {filename}: {str(exc)}",
        )

    raw_text = parsed["raw_text"]
    summary_data = summarize_document(doc_title, raw_text)

    doc = Document(
        user_id=current_user.id,
        title=doc_title[:255],
        original_filename=filename[:255],
        stored_filename=f"user_{current_user.id}/{stored_name}",
        file_type=ext.lstrip("."),
        file_size=len(content),
        subject=clean_subject[:100],
        page_count=parsed["page_count"],
        word_count=parsed["word_count"],
        raw_text=raw_text,
        summary=summary_data["summary"],
        key_takeaways_json=json.dumps(summary_data["key_takeaways"]),
        topics_json=json.dumps(summary_data["topics"]),
        status="ready",
    )
    db.add(doc)
    db.flush()

    for idx, (label, chunk_text) in enumerate(parsed["chunks"]):
        db.add(
            DocumentChunk(
                document_id=doc.id,
                chunk_index=idx,
                page_label=label,
                content=chunk_text,
            )
        )

    db.add(
        StudyLog(
            user_id=current_user.id,
            activity_type="upload",
            subject=clean_subject[:100],
            minutes=5,
            details=f"Uploaded {doc_title[:80]}",
        )
    )

    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc, include_raw=True)


@router.get("/{doc_id}", response_model=DocumentDetailOut)
def get_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    return _serialize_doc(doc, include_raw=True)


@router.patch("/{doc_id}", response_model=DocumentOut)
def update_document(
    doc_id: int,
    payload: DocumentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if payload.title is not None:
        doc.title = payload.title.strip()
    if payload.subject is not None:
        doc.subject = payload.subject.strip()
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@router.post("/{doc_id}/summarize", response_model=DocumentDetailOut)
def regenerate_summary(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    summary_data = summarize_document(doc.title, doc.raw_text)
    doc.summary = summary_data["summary"]
    doc.key_takeaways_json = json.dumps(summary_data["key_takeaways"])
    doc.topics_json = json.dumps(summary_data["topics"])
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc, include_raw=True)


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    stored_path = (settings.UPLOAD_DIR / doc.stored_filename).resolve()
    if str(stored_path).startswith(str(settings.UPLOAD_DIR.resolve())) and stored_path.exists():
        try:
            stored_path.unlink()
        except OSError:
            pass
    db.delete(doc)
    db.commit()
    return None
