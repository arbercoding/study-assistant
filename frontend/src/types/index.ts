export type PageId =
  | 'dashboard'
  | 'documents'
  | 'chat'
  | 'quizzes'
  | 'flashcards'
  | 'planner'
  | 'analytics';

export interface User {
  id: number;
  email: string;
  full_name: string;
  study_goal_hours_per_week: number;
  preferred_theme: 'dark' | 'light';
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface StudyDocument {
  id: number;
  title: string;
  original_filename: string;
  file_type: string;
  file_size: number;
  subject: string;
  page_count: number;
  word_count: number;
  summary: string;
  key_takeaways: string[];
  topics: string[];
  status: string;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudyDocumentDetail extends StudyDocument {
  raw_text: string;
}

export interface Citation {
  document_id: number;
  document_title: string;
  page_label: string;
  excerpt: string;
  score: number;
}

export interface ChatMessage {
  id: number;
  session_id: number;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  provider: string;
  created_at: string;
}

export interface ChatSession {
  id: number;
  title: string;
  document_ids: number[];
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface ChatSessionDetail extends ChatSession {
  messages: ChatMessage[];
}

export interface ChatTurnResponse {
  user_message: ChatMessage;
  assistant_message: ChatMessage;
  session_title: string;
}

export interface QuizQuestion {
  id: number;
  order_index: number;
  question_text: string;
  options: string[];
  correct_index?: number | null;
  explanation?: string | null;
  source_label: string;
}

export interface QuizSummary {
  id: number;
  document_id: number | null;
  title: string;
  subject: string;
  difficulty: 'easy' | 'medium' | 'hard';
  question_count: number;
  attempt_count: number;
  best_score: number | null;
  last_score: number | null;
  created_at: string;
}

export interface QuizDetail {
  id: number;
  document_id: number | null;
  title: string;
  subject: string;
  difficulty: 'easy' | 'medium' | 'hard';
  created_at: string;
  questions: QuizQuestion[];
}

export interface QuizQuestionFeedback {
  question_id: number;
  question_text: string;
  options: string[];
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
  source_label: string;
}

export interface QuizAttempt {
  id: number;
  quiz_id: number;
  quiz_title: string;
  subject: string;
  score: number;
  total_questions: number;
  percentage: number;
  duration_seconds: number;
  created_at: string;
  feedback: QuizQuestionFeedback[];
}

export interface Flashcard {
  id: number;
  deck_id: number;
  front: string;
  back: string;
  hint: string;
  repetitions: number;
  interval_days: number;
  ease_factor: number;
  due_at: string;
  last_reviewed_at: string | null;
  mastery_level: number;
}

export interface FlashcardDeckSummary {
  id: number;
  document_id: number | null;
  title: string;
  description: string;
  subject: string;
  card_count: number;
  due_count: number;
  mastered_count: number;
  created_at: string;
}

export interface FlashcardDeckDetail extends FlashcardDeckSummary {
  cards: Flashcard[];
}

export interface StudyTask {
  id: number;
  title: string;
  description: string;
  subject: string;
  due_date: string | null;
  duration_minutes: number;
  priority: 'low' | 'medium' | 'high';
  completed: boolean;
  completed_at: string | null;
  created_at: string;
}

export interface ExamEvent {
  id: number;
  title: string;
  subject: string;
  exam_date: string;
  exam_time: string;
  location: string;
  notes: string;
  color: 'amber' | 'emerald' | 'sky' | 'rose';
  readiness: number;
  created_at: string;
}

export interface AnalyticsOverview {
  documents_count: number;
  total_words: number;
  quizzes_count: number;
  quiz_attempts_count: number;
  average_quiz_score: number;
  flashcards_total: number;
  flashcards_mastered: number;
  flashcards_due: number;
  tasks_total: number;
  tasks_completed: number;
  upcoming_exams_count: number;
  study_minutes_this_week: number;
  study_goal_minutes_per_week: number;
  streak_days: number;
  ai_provider: string;
  ai_model: string;
  daily_activity: { date: string; label: string; minutes: number; sessions: number }[];
  score_trend: { date: string; quiz_title: string; percentage: number; subject: string }[];
  subject_stats: {
    subject: string;
    documents: number;
    quiz_attempts: number;
    avg_score: number;
    study_minutes: number;
  }[];
  recent_attempts: {
    id: number;
    quiz_id: number;
    quiz_title: string;
    subject: string;
    score: number;
    total_questions: number;
    percentage: number;
    duration_seconds: number;
    created_at: string;
  }[];
}
