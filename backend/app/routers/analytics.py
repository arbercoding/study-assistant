from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..config import settings
from ..database import get_db
from ..models import (
    Document,
    ExamEvent,
    Flashcard,
    FlashcardDeck,
    Quiz,
    QuizAttempt,
    StudyLog,
    StudyTask,
    User,
)
from ..schemas import AnalyticsOverviewOut, DailyActivityPoint, ScoreTrendPoint, SubjectStat

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/overview", response_model=AnalyticsOverviewOut)
def get_analytics_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    today = now.date()

    docs = db.query(Document).filter(Document.user_id == current_user.id).all()
    quizzes = db.query(Quiz).filter(Quiz.user_id == current_user.id).all()
    attempts = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.user_id == current_user.id)
        .order_by(QuizAttempt.created_at.asc())
        .all()
    )
    decks = db.query(FlashcardDeck).filter(FlashcardDeck.user_id == current_user.id).all()
    cards = [c for d in decks for c in d.cards]
    tasks = db.query(StudyTask).filter(StudyTask.user_id == current_user.id).all()
    exams = db.query(ExamEvent).filter(ExamEvent.user_id == current_user.id).all()
    logs = db.query(StudyLog).filter(StudyLog.user_id == current_user.id).all()

    total_words = sum(d.word_count for d in docs)
    avg_score = round(sum(a.percentage for a in attempts) / len(attempts), 1) if attempts else 0.0

    flashcards_mastered = sum(1 for c in cards if c.mastery_level >= 3)
    flashcards_due = 0
    for c in cards:
        due = c.due_at if c.due_at.tzinfo else c.due_at.replace(tzinfo=timezone.utc)
        if due <= now:
            flashcards_due += 1

    tasks_completed = sum(1 for t in tasks if t.completed)
    upcoming_exams = sum(1 for e in exams if e.exam_date >= today.isoformat())

    # Daily activity for last 7 days
    day_minutes: dict[str, int] = defaultdict(int)
    day_sessions: dict[str, int] = defaultdict(int)
    active_dates: set[str] = set()
    for log in logs:
        dt = log.created_at if log.created_at.tzinfo else log.created_at.replace(tzinfo=timezone.utc)
        d_str = dt.date().isoformat()
        day_minutes[d_str] += log.minutes
        day_sessions[d_str] += 1
        active_dates.add(d_str)

    daily_activity: list[DailyActivityPoint] = []
    study_minutes_week = 0
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        d_str = d.isoformat()
        mins = day_minutes.get(d_str, 0)
        study_minutes_week += mins
        daily_activity.append(
            DailyActivityPoint(
                date=d_str,
                label=d.strftime("%a"),
                minutes=mins,
                sessions=day_sessions.get(d_str, 0),
            )
        )

    # Calculate consecutive study streak ending today or yesterday
    streak = 0
    check_day = today if today.isoformat() in active_dates else (today - timedelta(days=1))
    while check_day.isoformat() in active_dates:
        streak += 1
        check_day -= timedelta(days=1)

    # Score trend (last 12 attempts)
    score_trend: list[ScoreTrendPoint] = []
    for a in attempts[-12:]:
        dt = a.created_at if a.created_at.tzinfo else a.created_at.replace(tzinfo=timezone.utc)
        score_trend.append(
            ScoreTrendPoint(
                date=dt.strftime("%b %d"),
                quiz_title=a.quiz.title if a.quiz else "Quiz",
                percentage=a.percentage,
                subject=a.quiz.subject if a.quiz else "General",
            )
        )

    # Subject aggregation
    subj_docs: dict[str, int] = defaultdict(int)
    subj_scores: dict[str, list[float]] = defaultdict(list)
    subj_minutes: dict[str, int] = defaultdict(int)
    subjects: set[str] = set()

    for d in docs:
        subj_docs[d.subject] += 1
        subjects.add(d.subject)
    for a in attempts:
        subj = a.quiz.subject if a.quiz else "General"
        subj_scores[subj].append(a.percentage)
        subjects.add(subj)
    for log in logs:
        subj_minutes[log.subject] += log.minutes
        subjects.add(log.subject)

    subject_stats = [
        SubjectStat(
            subject=s,
            documents=subj_docs[s],
            quiz_attempts=len(subj_scores[s]),
            avg_score=round(sum(subj_scores[s]) / len(subj_scores[s]), 1) if subj_scores[s] else 0.0,
            study_minutes=subj_minutes[s],
        )
        for s in sorted(subjects)
    ]

    recent_attempts = [
        {
            "id": a.id,
            "quiz_id": a.quiz_id,
            "quiz_title": a.quiz.title if a.quiz else "Deleted Quiz",
            "subject": a.quiz.subject if a.quiz else "General",
            "score": a.score,
            "total_questions": a.total_questions,
            "percentage": a.percentage,
            "duration_seconds": a.duration_seconds,
            "created_at": a.created_at.isoformat(),
        }
        for a in reversed(attempts[-8:])
    ]

    return AnalyticsOverviewOut(
        documents_count=len(docs),
        total_words=total_words,
        quizzes_count=len(quizzes),
        quiz_attempts_count=len(attempts),
        average_quiz_score=avg_score,
        flashcards_total=len(cards),
        flashcards_mastered=flashcards_mastered,
        flashcards_due=flashcards_due,
        tasks_total=len(tasks),
        tasks_completed=tasks_completed,
        upcoming_exams_count=upcoming_exams,
        study_minutes_this_week=study_minutes_week,
        study_goal_minutes_per_week=int(current_user.study_goal_hours_per_week * 60),
        streak_days=streak,
        ai_provider=settings.active_ai_provider,
        ai_model=settings.active_ai_model,
        daily_activity=daily_activity,
        score_trend=score_trend,
        subject_stats=subject_stats,
        recent_attempts=recent_attempts,
    )
