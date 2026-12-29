from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import ExamEvent, StudyLog, StudyTask, User
from ..schemas import (
    ExamEventCreate,
    ExamEventOut,
    ExamEventUpdate,
    FocusLogCreate,
    StudyTaskCreate,
    StudyTaskOut,
    StudyTaskUpdate,
)

router = APIRouter(prefix="/api/planner", tags=["planner"])


# ---------- Study Tasks ----------
@router.get("/tasks", response_model=list[StudyTaskOut])
def list_tasks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tasks = (
        db.query(StudyTask)
        .filter(StudyTask.user_id == current_user.id)
        .order_by(StudyTask.completed.asc(), StudyTask.due_date.asc().nulls_last(), StudyTask.created_at.desc())
        .all()
    )
    return [StudyTaskOut.model_validate(t) for t in tasks]


@router.post("/tasks", response_model=StudyTaskOut, status_code=status.HTTP_201_CREATED)
def create_task(
    payload: StudyTaskCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = StudyTask(
        user_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        subject=payload.subject.strip() or "General",
        due_date=payload.due_date,
        duration_minutes=payload.duration_minutes,
        priority=payload.priority,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return StudyTaskOut.model_validate(task)


@router.patch("/tasks/{task_id}", response_model=StudyTaskOut)
def update_task(
    task_id: int,
    payload: StudyTaskUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = db.query(StudyTask).filter(StudyTask.id == task_id, StudyTask.user_id == current_user.id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Study task not found.")

    was_completed = task.completed
    for field in ["title", "description", "subject", "due_date", "duration_minutes", "priority"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(task, field, val.strip() if isinstance(val, str) else val)

    if payload.completed is not None:
        task.completed = payload.completed
        task.completed_at = datetime.now(timezone.utc) if payload.completed else None
        if payload.completed and not was_completed:
            db.add(
                StudyLog(
                    user_id=current_user.id,
                    activity_type="task",
                    subject=task.subject,
                    minutes=task.duration_minutes,
                    details=f"Completed task: {task.title[:60]}",
                )
            )
    db.commit()
    db.refresh(task)
    return StudyTaskOut.model_validate(task)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = db.query(StudyTask).filter(StudyTask.id == task_id, StudyTask.user_id == current_user.id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Study task not found.")
    db.delete(task)
    db.commit()
    return None


# ---------- Exam Calendar Events ----------
@router.get("/exams", response_model=list[ExamEventOut])
def list_exams(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exams = (
        db.query(ExamEvent)
        .filter(ExamEvent.user_id == current_user.id)
        .order_by(ExamEvent.exam_date.asc(), ExamEvent.exam_time.asc())
        .all()
    )
    return [ExamEventOut.model_validate(e) for e in exams]


@router.post("/exams", response_model=ExamEventOut, status_code=status.HTTP_201_CREATED)
def create_exam(
    payload: ExamEventCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exam = ExamEvent(
        user_id=current_user.id,
        title=payload.title.strip(),
        subject=payload.subject.strip() or "General",
        exam_date=payload.exam_date,
        exam_time=payload.exam_time.strip() or "09:00",
        location=payload.location.strip(),
        notes=payload.notes.strip(),
        color=payload.color,
        readiness=payload.readiness,
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)
    return ExamEventOut.model_validate(exam)


@router.patch("/exams/{exam_id}", response_model=ExamEventOut)
def update_exam(
    exam_id: int,
    payload: ExamEventUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exam = db.query(ExamEvent).filter(ExamEvent.id == exam_id, ExamEvent.user_id == current_user.id).first()
    if not exam:
        raise HTTPException(status_code=404, detail="Exam event not found.")
    for field in ["title", "subject", "exam_date", "exam_time", "location", "notes", "color", "readiness"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(exam, field, val.strip() if isinstance(val, str) else val)
    db.commit()
    db.refresh(exam)
    return ExamEventOut.model_validate(exam)


@router.delete("/exams/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_exam(
    exam_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exam = db.query(ExamEvent).filter(ExamEvent.id == exam_id, ExamEvent.user_id == current_user.id).first()
    if not exam:
        raise HTTPException(status_code=404, detail="Exam event not found.")
    db.delete(exam)
    db.commit()
    return None


@router.post("/exams/{exam_id}/generate-plan", response_model=list[StudyTaskOut])
def generate_exam_study_plan(
    exam_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Auto-generate a structured revision plan leading up to the given exam."""
    exam = db.query(ExamEvent).filter(ExamEvent.id == exam_id, ExamEvent.user_id == current_user.id).first()
    if not exam:
        raise HTTPException(status_code=404, detail="Exam event not found.")

    today = datetime.now(timezone.utc).date()
    exam_date = datetime.strptime(exam.exam_date, "%Y-%m-%d").date()
    days_left = (exam_date - today).days

    if days_left <= 1:
        milestones = [
            (0, f"Final rapid review for {exam.title}", "Review key summaries, formulas, and weak flashcard items.", 60, "high"),
            (0, f"Timed mock quiz: {exam.subject}", "Simulate exam conditions and check explanations.", 45, "high"),
        ]
    else:
        step = max(1, days_left // 4)
        milestones = [
            (min(days_left - 1, 0), f"Audit syllabus & notes for {exam.title}", "Upload all lecture PDFs/slides and skim AI summaries.", 45, "medium"),
            (min(days_left - 1, step), f"Active recall flashcards: {exam.subject}", "Master core definitions and concepts with spaced repetition.", 40, "medium"),
            (min(days_left - 1, step * 2), f"Practice quiz & gap analysis: {exam.subject}", "Take an AI-generated quiz and revisit missed questions.", 50, "high"),
            (max(0, days_left - 1), f"Final exam readiness check: {exam.title}", "Light review of takeaways and sleep well before exam day.", 35, "high"),
        ]

    created = []
    for offset, title, desc, mins, prio in milestones:
        due = (today + timedelta(days=offset)).isoformat()
        t = StudyTask(
            user_id=current_user.id,
            title=title[:255],
            description=desc,
            subject=exam.subject,
            due_date=due,
            duration_minutes=mins,
            priority=prio,
        )
        db.add(t)
        created.append(t)

    db.commit()
    for t in created:
        db.refresh(t)
    return [StudyTaskOut.model_validate(t) for t in created]


# ---------- Focus Timer Log ----------
@router.post("/focus-log", status_code=status.HTTP_201_CREATED)
def log_focus_session(
    payload: FocusLogCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    log = StudyLog(
        user_id=current_user.id,
        activity_type="focus",
        subject=payload.subject.strip() or "General",
        minutes=payload.minutes,
        details=payload.details.strip()[:255],
    )
    db.add(log)
    db.commit()
    return {"status": "logged", "minutes": payload.minutes}
