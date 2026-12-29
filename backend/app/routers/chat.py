import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import ChatMessage, ChatSession, Document, StudyLog, User
from ..schemas import (
    ChatMessageCreate,
    ChatMessageOut,
    ChatSessionCreate,
    ChatSessionDetailOut,
    ChatSessionOut,
    ChatSessionUpdate,
    ChatTurnOut,
    Citation,
)
from ..services.ai_engine import answer_question
from ..services.rag import retrieve_relevant_chunks

router = APIRouter(prefix="/api/chat", tags=["chat"])


def _serialize_message(msg: ChatMessage) -> ChatMessageOut:
    try:
        raw_cites = json.loads(msg.citations_json or "[]")
        citations = [Citation(**c) for c in raw_cites]
    except Exception:
        citations = []
    return ChatMessageOut(
        id=msg.id,
        session_id=msg.session_id,
        role=msg.role,
        content=msg.content,
        citations=citations,
        provider=msg.provider,
        created_at=msg.created_at,
    )


def _serialize_session(session: ChatSession, include_messages: bool = False):
    try:
        doc_ids = json.loads(session.document_ids_json or "[]")
    except json.JSONDecodeError:
        doc_ids = []
    base = dict(
        id=session.id,
        title=session.title,
        document_ids=doc_ids,
        message_count=len(session.messages),
        created_at=session.created_at,
        updated_at=session.updated_at,
    )
    if include_messages:
        return ChatSessionDetailOut(
            **base,
            messages=[_serialize_message(m) for m in session.messages],
        )
    return ChatSessionOut(**base)


@router.get("/sessions", response_model=list[ChatSessionOut])
def list_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sessions = (
        db.query(ChatSession)
        .filter(ChatSession.user_id == current_user.id)
        .order_by(ChatSession.updated_at.desc())
        .all()
    )
    return [_serialize_session(s) for s in sessions]


@router.post("/sessions", response_model=ChatSessionDetailOut, status_code=status.HTTP_201_CREATED)
def create_session(
    payload: ChatSessionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    valid_ids: list[int] = []
    if payload.document_ids:
        owned = (
            db.query(Document.id)
            .filter(Document.user_id == current_user.id, Document.id.in_(payload.document_ids))
            .all()
        )
        valid_ids = [r[0] for r in owned]

    session = ChatSession(
        user_id=current_user.id,
        title=(payload.title or "New Study Chat").strip()[:255],
        document_ids_json=json.dumps(valid_ids),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return _serialize_session(session, include_messages=True)


@router.get("/sessions/{session_id}", response_model=ChatSessionDetailOut)
def get_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    return _serialize_session(session, include_messages=True)


@router.patch("/sessions/{session_id}", response_model=ChatSessionOut)
def update_session(
    session_id: int,
    payload: ChatSessionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    if payload.title is not None:
        session.title = payload.title.strip()
    if payload.document_ids is not None:
        owned = (
            db.query(Document.id)
            .filter(Document.user_id == current_user.id, Document.id.in_(payload.document_ids))
            .all()
        )
        session.document_ids_json = json.dumps([r[0] for r in owned])
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(session)
    return _serialize_session(session)


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    db.delete(session)
    db.commit()
    return None


@router.post("/sessions/{session_id}/messages", response_model=ChatTurnOut)
def send_message(
    session_id: int,
    payload: ChatMessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")

    if payload.document_ids is not None:
        owned = (
            db.query(Document.id)
            .filter(Document.user_id == current_user.id, Document.id.in_(payload.document_ids))
            .all()
        )
        doc_ids = [r[0] for r in owned]
        session.document_ids_json = json.dumps(doc_ids)
    else:
        try:
            doc_ids = json.loads(session.document_ids_json or "[]")
        except json.JSONDecodeError:
            doc_ids = []

    question = payload.content.strip()
    is_first_message = len(session.messages) == 0

    user_msg = ChatMessage(
        session_id=session.id,
        role="user",
        content=question,
        citations_json="[]",
        provider="user",
    )
    db.add(user_msg)
    db.flush()

    history = [{"role": m.role, "content": m.content} for m in session.messages if m.id != user_msg.id]
    chunks = retrieve_relevant_chunks(
        db=db,
        user_id=current_user.id,
        query=question,
        document_ids=doc_ids if doc_ids else None,
        top_k=5,
    )
    result = answer_question(question, chunks, history=history)

    assistant_msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=result["answer"],
        citations_json=json.dumps(result["citations"]),
        provider=result["provider"],
    )
    db.add(assistant_msg)

    if is_first_message and session.title == "New Study Chat":
        session.title = question[:56] + ("..." if len(question) > 56 else "")
    session.updated_at = datetime.now(timezone.utc)

    subj = chunks[0]["subject"] if chunks else "General"
    db.add(
        StudyLog(
            user_id=current_user.id,
            activity_type="chat",
            subject=subj,
            minutes=3,
            details=f"Asked AI tutor: {question[:60]}",
        )
    )

    db.commit()
    db.refresh(user_msg)
    db.refresh(assistant_msg)
    return ChatTurnOut(
        user_message=_serialize_message(user_msg),
        assistant_message=_serialize_message(assistant_msg),
        session_title=session.title,
    )
