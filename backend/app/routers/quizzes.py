import json
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Document, Quiz, QuizAttempt, QuizQuestion, StudyLog, User
from ..schemas import (
    QuizAttemptOut,
    QuizDetailOut,
    QuizGenerateRequest,
    QuizQuestionFeedback,
    QuizQuestionOut,
    QuizSubmitRequest,
    QuizSummaryOut,
)
from ..services.ai_engine import generate_quiz_questions

router = APIRouter(prefix="/api/quizzes", tags=["quizzes"])


@router.get("", response_model=list[QuizSummaryOut])
def list_quizzes(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    quizzes = (
        db.query(Quiz)
        .filter(Quiz.user_id == current_user.id)
        .order_by(Quiz.created_at.desc())
        .all()
    )
    out = []
    for q in quizzes:
        attempts = q.attempts
        best = max((a.percentage for a in attempts), default=None)
        last = attempts[0].percentage if attempts else None
        out.append(
            QuizSummaryOut(
                id=q.id,
                document_id=q.document_id,
                title=q.title,
                subject=q.subject,
                difficulty=q.difficulty,
                question_count=len(q.questions),
                attempt_count=len(attempts),
                best_score=best,
                last_score=last,
                created_at=q.created_at,
            )
        )
    return out


@router.post("/generate", response_model=QuizDetailOut, status_code=status.HTTP_201_CREATED)
def create_generated_quiz(
    payload: QuizGenerateRequest,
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
        raise HTTPException(status_code=400, detail="This document has no extracted text to generate a quiz from.")

    questions_data, _ = generate_quiz_questions(
        title=doc.title,
        raw_text=doc.raw_text,
        num_questions=payload.num_questions,
        difficulty=payload.difficulty,
    )

    quiz_title = (payload.title or "").strip() or f"{doc.title} ({payload.difficulty.title()} Quiz)"
    quiz = Quiz(
        user_id=current_user.id,
        document_id=doc.id,
        title=quiz_title[:255],
        subject=doc.subject,
        difficulty=payload.difficulty,
    )
    db.add(quiz)
    db.flush()

    created_questions = []
    for idx, qd in enumerate(questions_data):
        qq = QuizQuestion(
            quiz_id=quiz.id,
            order_index=idx,
            question_text=qd["question_text"],
            options_json=json.dumps(qd["options"]),
            correct_index=qd["correct_index"],
            explanation=qd.get("explanation", ""),
            source_label=qd.get("source_label", ""),
        )
        db.add(qq)
        created_questions.append(qq)

    db.commit()
    db.refresh(quiz)
    return QuizDetailOut(
        id=quiz.id,
        document_id=quiz.document_id,
        title=quiz.title,
        subject=quiz.subject,
        difficulty=quiz.difficulty,
        created_at=quiz.created_at,
        questions=[
            QuizQuestionOut(
                id=qq.id,
                order_index=qq.order_index,
                question_text=qq.question_text,
                options=json.loads(qq.options_json),
                source_label=qq.source_label,
            )
            for qq in quiz.questions
        ],
    )


@router.get("/attempts", response_model=list[QuizAttemptOut])
def list_attempts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    attempts = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.user_id == current_user.id)
        .order_by(QuizAttempt.created_at.desc())
        .limit(50)
        .all()
    )
    out = []
    for a in attempts:
        out.append(
            QuizAttemptOut(
                id=a.id,
                quiz_id=a.quiz_id,
                quiz_title=a.quiz.title if a.quiz else "Deleted Quiz",
                subject=a.quiz.subject if a.quiz else "General",
                score=a.score,
                total_questions=a.total_questions,
                percentage=a.percentage,
                duration_seconds=a.duration_seconds,
                created_at=a.created_at,
                feedback=[],
            )
        )
    return out


@router.get("/{quiz_id}", response_model=QuizDetailOut)
def get_quiz(
    quiz_id: int,
    include_answers: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id, Quiz.user_id == current_user.id).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found.")
    return QuizDetailOut(
        id=quiz.id,
        document_id=quiz.document_id,
        title=quiz.title,
        subject=quiz.subject,
        difficulty=quiz.difficulty,
        created_at=quiz.created_at,
        questions=[
            QuizQuestionOut(
                id=qq.id,
                order_index=qq.order_index,
                question_text=qq.question_text,
                options=json.loads(qq.options_json),
                correct_index=qq.correct_index if include_answers else None,
                explanation=qq.explanation if include_answers else None,
                source_label=qq.source_label,
            )
            for qq in quiz.questions
        ],
    )


@router.post("/{quiz_id}/submit", response_model=QuizAttemptOut)
def submit_quiz(
    quiz_id: int,
    payload: QuizSubmitRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id, Quiz.user_id == current_user.id).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found.")

    score = 0
    feedback: list[QuizQuestionFeedback] = []
    for qq in quiz.questions:
        opts = json.loads(qq.options_json)
        selected = payload.answers.get(str(qq.id))
        is_correct = selected is not None and int(selected) == qq.correct_index
        if is_correct:
            score += 1
        feedback.append(
            QuizQuestionFeedback(
                question_id=qq.id,
                question_text=qq.question_text,
                options=opts,
                selected_index=int(selected) if selected is not None else None,
                correct_index=qq.correct_index,
                is_correct=is_correct,
                explanation=qq.explanation,
                source_label=qq.source_label,
            )
        )

    total = max(len(quiz.questions), 1)
    percentage = round((score / total) * 100.0, 1)

    attempt = QuizAttempt(
        quiz_id=quiz.id,
        user_id=current_user.id,
        score=score,
        total_questions=len(quiz.questions),
        percentage=percentage,
        answers_json=json.dumps(payload.answers),
        duration_seconds=payload.duration_seconds,
    )
    db.add(attempt)

    study_mins = max(5, round(payload.duration_seconds / 60))
    db.add(
        StudyLog(
            user_id=current_user.id,
            activity_type="quiz",
            subject=quiz.subject,
            minutes=study_mins,
            details=f"Scored {percentage:.0f}% on {quiz.title[:60]}",
        )
    )
    db.commit()
    db.refresh(attempt)

    return QuizAttemptOut(
        id=attempt.id,
        quiz_id=quiz.id,
        quiz_title=quiz.title,
        subject=quiz.subject,
        score=score,
        total_questions=len(quiz.questions),
        percentage=percentage,
        duration_seconds=attempt.duration_seconds,
        created_at=attempt.created_at,
        feedback=feedback,
    )


@router.delete("/{quiz_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_quiz(
    quiz_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id, Quiz.user_id == current_user.id).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found.")
    db.delete(quiz)
    db.commit()
    return None
