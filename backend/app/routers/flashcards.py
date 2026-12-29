from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Document, Flashcard, FlashcardDeck, StudyLog, User
from ..schemas import (
    FlashcardCreate,
    FlashcardDeckCreate,
    FlashcardDeckDetailOut,
    FlashcardDeckSummaryOut,
    FlashcardGenerateRequest,
    FlashcardOut,
    FlashcardReviewRequest,
    FlashcardUpdate,
)
from ..services.ai_engine import generate_flashcards

router = APIRouter(prefix="/api/flashcards", tags=["flashcards"])


def _deck_summary(deck: FlashcardDeck) -> FlashcardDeckSummaryOut:
    now = datetime.now(timezone.utc)
    cards = deck.cards
    due_count = 0
    mastered_count = 0
    for c in cards:
        due_at = c.due_at
        if due_at.tzinfo is None:
            due_at = due_at.replace(tzinfo=timezone.utc)
        if due_at <= now:
            due_count += 1
        if c.mastery_level >= 3:
            mastered_count += 1
    return FlashcardDeckSummaryOut(
        id=deck.id,
        document_id=deck.document_id,
        title=deck.title,
        description=deck.description,
        subject=deck.subject,
        card_count=len(cards),
        due_count=due_count,
        mastered_count=mastered_count,
        created_at=deck.created_at,
    )


def _apply_sm2(card: Flashcard, quality: int) -> None:
    """Update flashcard spaced-repetition state using SM-2 algorithm."""
    now = datetime.now(timezone.utc)
    if quality < 3:
        card.repetitions = 0
        card.interval_days = 1
        card.mastery_level = 1
        card.due_at = now + timedelta(minutes=10)
    else:
        if card.repetitions == 0:
            card.interval_days = 1
        elif card.repetitions == 1:
            card.interval_days = 4
        else:
            card.interval_days = max(1, round(card.interval_days * card.ease_factor))
        card.repetitions += 1
        card.ease_factor = max(
            1.3,
            round(card.ease_factor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)), 2),
        )
        if quality == 5 and card.repetitions >= 2:
            card.interval_days = round(card.interval_days * 1.25)
        card.due_at = now + timedelta(days=card.interval_days)
        if card.interval_days >= 6 or quality == 5 and card.repetitions >= 2:
            card.mastery_level = 3
        elif card.repetitions >= 1:
            card.mastery_level = 2
    card.last_reviewed_at = now


@router.get("/decks", response_model=list[FlashcardDeckSummaryOut])
def list_decks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    decks = (
        db.query(FlashcardDeck)
        .filter(FlashcardDeck.user_id == current_user.id)
        .order_by(FlashcardDeck.created_at.desc())
        .all()
    )
    return [_deck_summary(d) for d in decks]


@router.post("/decks", response_model=FlashcardDeckDetailOut, status_code=status.HTTP_201_CREATED)
def create_deck(
    payload: FlashcardDeckCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    deck = FlashcardDeck(
        user_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        subject=payload.subject.strip() or "General",
    )
    db.add(deck)
    db.commit()
    db.refresh(deck)
    summary = _deck_summary(deck)
    return FlashcardDeckDetailOut(**summary.model_dump(), cards=[])


@router.post("/generate", response_model=FlashcardDeckDetailOut, status_code=status.HTTP_201_CREATED)
def generate_deck(
    payload: FlashcardGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = (
        db.query(Document)
        .filter(Document.id == payload.document_id, Document.user_id == current_user.id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if not doc.raw_text.strip():
        raise HTTPException(status_code=400, detail="Document has no extracted text.")

    cards_data, _ = generate_flashcards(doc.title, doc.raw_text, num_cards=payload.num_cards)
    deck_title = (payload.title or "").strip() or f"{doc.title} Flashcards"
    deck = FlashcardDeck(
        user_id=current_user.id,
        document_id=doc.id,
        title=deck_title[:255],
        description=f"AI-generated active-recall cards from {doc.original_filename}",
        subject=doc.subject,
    )
    db.add(deck)
    db.flush()

    for c in cards_data:
        db.add(
            Flashcard(
                deck_id=deck.id,
                front=c["front"],
                back=c["back"],
                hint=c.get("hint", ""),
            )
        )
    db.commit()
    db.refresh(deck)
    summary = _deck_summary(deck)
    return FlashcardDeckDetailOut(
        **summary.model_dump(),
        cards=[FlashcardOut.model_validate(c) for c in deck.cards],
    )


@router.get("/decks/{deck_id}", response_model=FlashcardDeckDetailOut)
def get_deck(
    deck_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    deck = (
        db.query(FlashcardDeck)
        .filter(FlashcardDeck.id == deck_id, FlashcardDeck.user_id == current_user.id)
        .first()
    )
    if not deck:
        raise HTTPException(status_code=404, detail="Flashcard deck not found.")
    summary = _deck_summary(deck)
    return FlashcardDeckDetailOut(
        **summary.model_dump(),
        cards=[FlashcardOut.model_validate(c) for c in deck.cards],
    )


@router.delete("/decks/{deck_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_deck(
    deck_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    deck = (
        db.query(FlashcardDeck)
        .filter(FlashcardDeck.id == deck_id, FlashcardDeck.user_id == current_user.id)
        .first()
    )
    if not deck:
        raise HTTPException(status_code=404, detail="Flashcard deck not found.")
    db.delete(deck)
    db.commit()
    return None


@router.post("/decks/{deck_id}/cards", response_model=FlashcardOut, status_code=status.HTTP_201_CREATED)
def add_card(
    deck_id: int,
    payload: FlashcardCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    deck = (
        db.query(FlashcardDeck)
        .filter(FlashcardDeck.id == deck_id, FlashcardDeck.user_id == current_user.id)
        .first()
    )
    if not deck:
        raise HTTPException(status_code=404, detail="Flashcard deck not found.")
    card = Flashcard(
        deck_id=deck.id,
        front=payload.front.strip(),
        back=payload.back.strip(),
        hint=payload.hint.strip(),
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return FlashcardOut.model_validate(card)


@router.patch("/cards/{card_id}", response_model=FlashcardOut)
def update_card(
    card_id: int,
    payload: FlashcardUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    card = (
        db.query(Flashcard)
        .join(FlashcardDeck, Flashcard.deck_id == FlashcardDeck.id)
        .filter(Flashcard.id == card_id, FlashcardDeck.user_id == current_user.id)
        .first()
    )
    if not card:
        raise HTTPException(status_code=404, detail="Flashcard not found.")
    if payload.front is not None:
        card.front = payload.front.strip()
    if payload.back is not None:
        card.back = payload.back.strip()
    if payload.hint is not None:
        card.hint = payload.hint.strip()
    db.commit()
    db.refresh(card)
    return FlashcardOut.model_validate(card)


@router.delete("/cards/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_card(
    card_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    card = (
        db.query(Flashcard)
        .join(FlashcardDeck, Flashcard.deck_id == FlashcardDeck.id)
        .filter(Flashcard.id == card_id, FlashcardDeck.user_id == current_user.id)
        .first()
    )
    if not card:
        raise HTTPException(status_code=404, detail="Flashcard not found.")
    db.delete(card)
    db.commit()
    return None


@router.post("/cards/{card_id}/review", response_model=FlashcardOut)
def review_card(
    card_id: int,
    payload: FlashcardReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    card = (
        db.query(Flashcard)
        .join(FlashcardDeck, Flashcard.deck_id == FlashcardDeck.id)
        .filter(Flashcard.id == card_id, FlashcardDeck.user_id == current_user.id)
        .first()
    )
    if not card:
        raise HTTPException(status_code=404, detail="Flashcard not found.")

    _apply_sm2(card, payload.quality)
    db.add(
        StudyLog(
            user_id=current_user.id,
            activity_type="flashcard",
            subject=card.deck.subject if card.deck else "General",
            minutes=1,
            details=f"Reviewed card in {card.deck.title[:40] if card.deck else 'deck'}",
        )
    )
    db.commit()
    db.refresh(card)
    return FlashcardOut.model_validate(card)
