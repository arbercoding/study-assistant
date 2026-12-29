from datetime import datetime
from typing import Any, Optional
from pydantic import BaseModel, Field


# ---------- Auth ----------
class UserRegister(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)


class UserLogin(BaseModel):
    email: str
    password: str


class UserUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    study_goal_hours_per_week: Optional[float] = Field(None, ge=1, le=100)
    preferred_theme: Optional[str] = Field(None, pattern="^(dark|light)$")


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    study_goal_hours_per_week: float
    preferred_theme: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Documents ----------
class DocumentOut(BaseModel):
    id: int
    title: str
    original_filename: str
    file_type: str
    file_size: int
    subject: str
    page_count: int
    word_count: int
    summary: str
    key_takeaways: list[str]
    topics: list[str]
    status: str
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class DocumentDetailOut(DocumentOut):
    raw_text: str


class DocumentUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    subject: Optional[str] = Field(None, min_length=1, max_length=100)


# ---------- Chat ----------
class Citation(BaseModel):
    document_id: int
    document_title: str
    page_label: str
    excerpt: str
    score: float = 0.0


class ChatSessionCreate(BaseModel):
    title: Optional[str] = "New Study Chat"
    document_ids: list[int] = Field(default_factory=list)


class ChatSessionUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    document_ids: Optional[list[int]] = None


class ChatMessageOut(BaseModel):
    id: int
    session_id: int
    role: str
    content: str
    citations: list[Citation] = Field(default_factory=list)
    provider: str
    created_at: datetime


class ChatSessionOut(BaseModel):
    id: int
    title: str
    document_ids: list[int]
    message_count: int = 0
    created_at: datetime
    updated_at: datetime


class ChatSessionDetailOut(ChatSessionOut):
    messages: list[ChatMessageOut] = Field(default_factory=list)


class ChatMessageCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)
    document_ids: Optional[list[int]] = None


class ChatTurnOut(BaseModel):
    user_message: ChatMessageOut
    assistant_message: ChatMessageOut
    session_title: str


# ---------- Quizzes ----------
class QuizGenerateRequest(BaseModel):
    document_id: int
    title: Optional[str] = None
    num_questions: int = Field(default=6, ge=3, le=15)
    difficulty: str = Field(default="medium", pattern="^(easy|medium|hard)$")


class QuizQuestionOut(BaseModel):
    id: int
    order_index: int
    question_text: str
    options: list[str]
    correct_index: Optional[int] = None
    explanation: Optional[str] = None
    source_label: str = ""


class QuizSummaryOut(BaseModel):
    id: int
    document_id: Optional[int]
    title: str
    subject: str
    difficulty: str
    question_count: int
    attempt_count: int
    best_score: Optional[float] = None
    last_score: Optional[float] = None
    created_at: datetime


class QuizDetailOut(BaseModel):
    id: int
    document_id: Optional[int]
    title: str
    subject: str
    difficulty: str
    created_at: datetime
    questions: list[QuizQuestionOut]


class QuizSubmitRequest(BaseModel):
    answers: dict[str, int]  # question_id (str) -> selected option index
    duration_seconds: int = Field(default=0, ge=0)


class QuizQuestionFeedback(BaseModel):
    question_id: int
    question_text: str
    options: list[str]
    selected_index: Optional[int]
    correct_index: int
    is_correct: bool
    explanation: str
    source_label: str


class QuizAttemptOut(BaseModel):
    id: int
    quiz_id: int
    quiz_title: str
    subject: str
    score: int
    total_questions: int
    percentage: float
    duration_seconds: int
    created_at: datetime
    feedback: list[QuizQuestionFeedback] = Field(default_factory=list)


# ---------- Flashcards ----------
class FlashcardGenerateRequest(BaseModel):
    document_id: int
    title: Optional[str] = None
    num_cards: int = Field(default=8, ge=3, le=24)


class FlashcardDeckCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    subject: str = "General"


class FlashcardCreate(BaseModel):
    front: str = Field(..., min_length=1, max_length=2000)
    back: str = Field(..., min_length=1, max_length=4000)
    hint: str = ""


class FlashcardUpdate(BaseModel):
    front: Optional[str] = Field(None, min_length=1, max_length=2000)
    back: Optional[str] = Field(None, min_length=1, max_length=4000)
    hint: Optional[str] = None


class FlashcardReviewRequest(BaseModel):
    quality: int = Field(..., ge=0, le=5)  # 0=again, 3=hard, 4=good, 5=easy


class FlashcardOut(BaseModel):
    id: int
    deck_id: int
    front: str
    back: str
    hint: str
    repetitions: int
    interval_days: int
    ease_factor: float
    due_at: datetime
    last_reviewed_at: Optional[datetime]
    mastery_level: int

    model_config = {"from_attributes": True}


class FlashcardDeckSummaryOut(BaseModel):
    id: int
    document_id: Optional[int]
    title: str
    description: str
    subject: str
    card_count: int
    due_count: int
    mastered_count: int
    created_at: datetime


class FlashcardDeckDetailOut(FlashcardDeckSummaryOut):
    cards: list[FlashcardOut]


# ---------- Planner & Exams ----------
class StudyTaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    subject: str = "General"
    due_date: Optional[str] = None
    duration_minutes: int = Field(default=45, ge=5, le=600)
    priority: str = Field(default="medium", pattern="^(low|medium|high)$")


class StudyTaskUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None
    subject: Optional[str] = None
    due_date: Optional[str] = None
    duration_minutes: Optional[int] = Field(None, ge=5, le=600)
    priority: Optional[str] = Field(None, pattern="^(low|medium|high)$")
    completed: Optional[bool] = None


class StudyTaskOut(BaseModel):
    id: int
    title: str
    description: str
    subject: str
    due_date: Optional[str]
    duration_minutes: int
    priority: str
    completed: bool
    completed_at: Optional[datetime]
    created_at: datetime

    model_config = {"from_attributes": True}


class ExamEventCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    subject: str = "General"
    exam_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    exam_time: str = "09:00"
    location: str = ""
    notes: str = ""
    color: str = Field(default="amber", pattern="^(amber|emerald|sky|rose)$")
    readiness: int = Field(default=0, ge=0, le=100)


class ExamEventUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    subject: Optional[str] = None
    exam_date: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    exam_time: Optional[str] = None
    location: Optional[str] = None
    notes: Optional[str] = None
    color: Optional[str] = Field(None, pattern="^(amber|emerald|sky|rose)$")
    readiness: Optional[int] = Field(None, ge=0, le=100)


class ExamEventOut(BaseModel):
    id: int
    title: str
    subject: str
    exam_date: str
    exam_time: str
    location: str
    notes: str
    color: str
    readiness: int
    created_at: datetime

    model_config = {"from_attributes": True}


class FocusLogCreate(BaseModel):
    minutes: int = Field(..., ge=1, le=240)
    subject: str = "General"
    details: str = "Focus session completed"


# ---------- Analytics ----------
class DailyActivityPoint(BaseModel):
    date: str
    label: str
    minutes: int
    sessions: int


class SubjectStat(BaseModel):
    subject: str
    documents: int
    quiz_attempts: int
    avg_score: float
    study_minutes: int


class ScoreTrendPoint(BaseModel):
    date: str
    quiz_title: str
    percentage: float
    subject: str


class AnalyticsOverviewOut(BaseModel):
    documents_count: int
    total_words: int
    quizzes_count: int
    quiz_attempts_count: int
    average_quiz_score: float
    flashcards_total: int
    flashcards_mastered: int
    flashcards_due: int
    tasks_total: int
    tasks_completed: int
    upcoming_exams_count: int
    study_minutes_this_week: int
    study_goal_minutes_per_week: int
    streak_days: int
    ai_provider: str
    ai_model: str
    daily_activity: list[DailyActivityPoint]
    score_trend: list[ScoreTrendPoint]
    subject_stats: list[SubjectStat]
    recent_attempts: list[dict[str, Any]]
