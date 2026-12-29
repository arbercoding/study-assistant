import type {
  AnalyticsOverview,
  AuthResponse,
  ChatSession,
  ChatSessionDetail,
  ChatTurnResponse,
  ExamEvent,
  Flashcard,
  FlashcardDeckDetail,
  FlashcardDeckSummary,
  QuizAttempt,
  QuizDetail,
  QuizSummary,
  StudyDocument,
  StudyDocumentDetail,
  StudyTask,
  User,
} from '../types';

const TOKEN_KEY = 'studyflow_token';
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 204) {
    return undefined as unknown as T;
  }

  let data: unknown = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    const text = await res.text();
    data = text ? { detail: text } : null;
  }

  if (!res.ok) {
    const detail =
      data && typeof data === 'object' && 'detail' in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed (${res.status})`;
    throw new ApiError(detail, res.status);
  }
  return data as T;
}

export const api = {
  health: () => request<{ status: string; ai_provider: string; ai_model: string }>('/api/health'),

  // Auth
  register: (payload: { full_name: string; email: string; password: string }) =>
    request<AuthResponse>('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request<User>('/api/auth/me'),
  updateMe: (payload: Partial<Pick<User, 'full_name' | 'study_goal_hours_per_week' | 'preferred_theme'>>) =>
    request<User>('/api/auth/me', { method: 'PATCH', body: JSON.stringify(payload) }),
  seedSample: () => request<{ message: string; already_loaded: boolean }>('/api/auth/seed-sample', { method: 'POST' }),

  // Documents
  listDocuments: (params?: { search?: string; subject?: string; file_type?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.subject && params.subject !== 'All') qs.set('subject', params.subject);
    if (params?.file_type && params.file_type !== 'all') qs.set('file_type', params.file_type);
    const query = qs.toString();
    return request<StudyDocument[]>(`/api/documents${query ? `?${query}` : ''}`);
  },
  uploadDocument: (file: File, title?: string, subject = 'General') => {
    const fd = new FormData();
    fd.append('file', file);
    if (title) fd.append('title', title);
    fd.append('subject', subject);
    return request<StudyDocumentDetail>('/api/documents/upload', { method: 'POST', body: fd });
  },
  getDocument: (id: number) => request<StudyDocumentDetail>(`/api/documents/${id}`),
  updateDocument: (id: number, payload: { title?: string; subject?: string }) =>
    request<StudyDocument>(`/api/documents/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  regenerateSummary: (id: number) =>
    request<StudyDocumentDetail>(`/api/documents/${id}/summarize`, { method: 'POST' }),
  deleteDocument: (id: number) => request<void>(`/api/documents/${id}`, { method: 'DELETE' }),

  // Chat
  listChatSessions: () => request<ChatSession[]>('/api/chat/sessions'),
  createChatSession: (payload: { title?: string; document_ids?: number[] }) =>
    request<ChatSessionDetail>('/api/chat/sessions', { method: 'POST', body: JSON.stringify(payload) }),
  getChatSession: (id: number) => request<ChatSessionDetail>(`/api/chat/sessions/${id}`),
  updateChatSession: (id: number, payload: { title?: string; document_ids?: number[] }) =>
    request<ChatSession>(`/api/chat/sessions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteChatSession: (id: number) => request<void>(`/api/chat/sessions/${id}`, { method: 'DELETE' }),
  sendChatMessage: (sessionId: number, payload: { content: string; document_ids?: number[] }) =>
    request<ChatTurnResponse>(`/api/chat/sessions/${sessionId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Quizzes
  listQuizzes: () => request<QuizSummary[]>('/api/quizzes'),
  generateQuiz: (payload: { document_id: number; title?: string; num_questions: number; difficulty: 'easy' | 'medium' | 'hard' }) =>
    request<QuizDetail>('/api/quizzes/generate', { method: 'POST', body: JSON.stringify(payload) }),
  getQuiz: (id: number) => request<QuizDetail>(`/api/quizzes/${id}`),
  submitQuiz: (id: number, payload: { answers: Record<string, number>; duration_seconds: number }) =>
    request<QuizAttempt>(`/api/quizzes/${id}/submit`, { method: 'POST', body: JSON.stringify(payload) }),
  listQuizAttempts: () => request<QuizAttempt[]>('/api/quizzes/attempts'),
  deleteQuiz: (id: number) => request<void>(`/api/quizzes/${id}`, { method: 'DELETE' }),

  // Flashcards
  listDecks: () => request<FlashcardDeckSummary[]>('/api/flashcards/decks'),
  createDeck: (payload: { title: string; description?: string; subject?: string }) =>
    request<FlashcardDeckDetail>('/api/flashcards/decks', { method: 'POST', body: JSON.stringify(payload) }),
  generateDeck: (payload: { document_id: number; title?: string; num_cards: number }) =>
    request<FlashcardDeckDetail>('/api/flashcards/generate', { method: 'POST', body: JSON.stringify(payload) }),
  getDeck: (id: number) => request<FlashcardDeckDetail>(`/api/flashcards/decks/${id}`),
  deleteDeck: (id: number) => request<void>(`/api/flashcards/decks/${id}`, { method: 'DELETE' }),
  addCard: (deckId: number, payload: { front: string; back: string; hint?: string }) =>
    request<Flashcard>(`/api/flashcards/decks/${deckId}/cards`, { method: 'POST', body: JSON.stringify(payload) }),
  deleteCard: (cardId: number) => request<void>(`/api/flashcards/cards/${cardId}`, { method: 'DELETE' }),
  reviewCard: (cardId: number, quality: number) =>
    request<Flashcard>(`/api/flashcards/cards/${cardId}/review`, { method: 'POST', body: JSON.stringify({ quality }) }),

  // Planner & Exams
  listTasks: () => request<StudyTask[]>('/api/planner/tasks'),
  createTask: (payload: {
    title: string;
    description?: string;
    subject?: string;
    due_date?: string | null;
    duration_minutes?: number;
    priority?: 'low' | 'medium' | 'high';
  }) => request<StudyTask>('/api/planner/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  updateTask: (id: number, payload: Partial<StudyTask>) =>
    request<StudyTask>(`/api/planner/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteTask: (id: number) => request<void>(`/api/planner/tasks/${id}`, { method: 'DELETE' }),

  listExams: () => request<ExamEvent[]>('/api/planner/exams'),
  createExam: (payload: {
    title: string;
    subject?: string;
    exam_date: string;
    exam_time?: string;
    location?: string;
    notes?: string;
    color?: 'amber' | 'emerald' | 'sky' | 'rose';
    readiness?: number;
  }) => request<ExamEvent>('/api/planner/exams', { method: 'POST', body: JSON.stringify(payload) }),
  updateExam: (id: number, payload: Partial<ExamEvent>) =>
    request<ExamEvent>(`/api/planner/exams/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteExam: (id: number) => request<void>(`/api/planner/exams/${id}`, { method: 'DELETE' }),
  generateExamPlan: (examId: number) =>
    request<StudyTask[]>(`/api/planner/exams/${examId}/generate-plan`, { method: 'POST' }),

  logFocusSession: (payload: { minutes: number; subject: string; details: string }) =>
    request<{ status: string; minutes: number }>('/api/planner/focus-log', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Analytics
  analyticsOverview: () => request<AnalyticsOverview>('/api/analytics/overview'),
};
