import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { QuizAttempt, QuizDetail, QuizSummary, StudyDocument } from '../types';
import { formatDateShort, formatDuration } from '../lib/utils';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { EmptyState } from '../components/EmptyState';
import { MarkdownView } from '../components/MarkdownView';

interface QuizzesPageProps {
  initialDocId?: number | null;
  onClearInitialDoc?: () => void;
}

export function QuizzesPage({ initialDocId, onClearInitialDoc }: QuizzesPageProps) {
  const { notify } = useToast();

  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [loading, setLoading] = useState(true);

  // Generator modal
  const [genOpen, setGenOpen] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<number | ''>('');
  const [quizTitle, setQuizTitle] = useState('');
  const [numQuestions, setNumQuestions] = useState(6);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [generating, setGenerating] = useState(false);

  // Active quiz session
  const [activeQuiz, setActiveQuiz] = useState<QuizDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [elapsed, setElapsed] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<QuizAttempt | null>(null);

  const loadData = async () => {
    try {
      const [qList, aList, dList] = await Promise.all([
        api.listQuizzes(),
        api.listQuizAttempts(),
        api.listDocuments(),
      ]);
      setQuizzes(qList);
      setAttempts(aList);
      setDocs(dList);
      if (initialDocId && dList.some((d) => d.id === initialDocId)) {
        setSelectedDocId(initialDocId);
        setGenOpen(true);
        onClearInitialDoc?.();
      } else if (!selectedDocId && dList.length > 0) {
        setSelectedDocId(dList[0].id);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load quizzes.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [initialDocId]);

  useEffect(() => {
    if (!activeQuiz || result) return;
    const timer = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [activeQuiz, result]);

  const handleGenerate = async () => {
    if (!selectedDocId) {
      notify('Please select a document first.', 'error');
      return;
    }
    setGenerating(true);
    try {
      const created = await api.generateQuiz({
        document_id: Number(selectedDocId),
        title: quizTitle.trim() || undefined,
        num_questions: numQuestions,
        difficulty,
      });
      notify(`Generated "${created.title}" with ${created.questions.length} questions!`, 'success');
      setGenOpen(false);
      setQuizTitle('');
      setActiveQuiz(created);
      setAnswers({});
      setElapsed(0);
      setResult(null);
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Quiz generation failed.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleStartQuiz = async (quizId: number) => {
    try {
      const detail = await api.getQuiz(quizId);
      setActiveQuiz(detail);
      setAnswers({});
      setElapsed(0);
      setResult(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open quiz.', 'error');
    }
  };

  const handleSubmit = async () => {
    if (!activeQuiz) return;
    setSubmitting(true);
    try {
      const attempt = await api.submitQuiz(activeQuiz.id, {
        answers,
        duration_seconds: elapsed,
      });
      setResult(attempt);
      notify(`Scored ${attempt.score}/${attempt.total_questions} (${attempt.percentage}%)`, 'success');
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to submit quiz.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteQuiz = async (id: number) => {
    try {
      await api.deleteQuiz(id);
      notify('Quiz deleted.', 'info');
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete quiz.', 'error');
    }
  };

  // --- Active Results View ---
  if (activeQuiz && result) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div className="surface-card p-6 sm:p-8 text-center">
          <div
            className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center mb-4"
            style={{
              backgroundColor: result.percentage >= 70 ? 'var(--accent-soft)' : 'var(--amber-soft)',
              color: result.percentage >= 70 ? 'var(--accent)' : 'var(--amber)',
            }}
          >
            <Trophy className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {result.percentage >= 85
              ? 'Outstanding mastery!'
              : result.percentage >= 65
                ? 'Solid progress!'
                : 'Good practice — review the gaps below'}
          </h2>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            {activeQuiz.title} · Completed in {formatDuration(result.duration_seconds)}
          </p>

          <div className="mt-6 flex items-center justify-center gap-8">
            <div>
              <div className="text-3xl font-bold font-mono" style={{ color: 'var(--accent)' }}>
                {result.percentage}%
              </div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Score
              </div>
            </div>
            <div className="h-10 w-px" style={{ backgroundColor: 'var(--border-subtle)' }} />
            <div>
              <div className="text-3xl font-bold font-mono" style={{ color: 'var(--text-primary)' }}>
                {result.score}/{result.total_questions}
              </div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Correct
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button onClick={() => setActiveQuiz(null)} className="btn-secondary">
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Quizzes</span>
            </button>
            <button
              onClick={() => {
                setAnswers({});
                setElapsed(0);
                setResult(null);
              }}
              className="btn-primary"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Retake Quiz</span>
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Detailed Review & Explanations
          </h3>
          {result.feedback.map((item, idx) => (
            <div key={item.question_id} className="surface-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {item.is_correct ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <h4 className="text-sm font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                    Q{idx + 1}. {item.question_text}
                  </h4>
                </div>
                {item.source_label && (
                  <span
                    className="text-[10px] font-mono px-2 py-0.5 rounded shrink-0"
                    style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--text-muted)' }}
                  >
                    {item.source_label}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-7">
                {item.options.map((opt, oIdx) => {
                  const isCorrect = oIdx === item.correct_index;
                  const isSelected = oIdx === item.selected_index;
                  return (
                    <div
                      key={oIdx}
                      className="px-3 py-2 rounded-lg text-xs border"
                      style={{
                        backgroundColor: isCorrect
                          ? 'var(--accent-soft)'
                          : isSelected && !isCorrect
                            ? 'var(--rose-soft)'
                            : 'var(--bg-surface-elevated)',
                        borderColor: isCorrect
                          ? 'rgba(16,185,129,0.4)'
                          : isSelected && !isCorrect
                            ? 'rgba(251,113,133,0.4)'
                            : 'transparent',
                        color: isCorrect
                          ? 'var(--accent-text)'
                          : isSelected && !isCorrect
                            ? 'var(--rose)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      {opt}
                    </div>
                  );
                })}
              </div>

              {item.explanation && (
                <div className="ml-7 px-3.5 py-2.5 rounded-lg" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
                  <MarkdownView content={item.explanation} className="text-xs" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- Active Quiz Runner ---
  if (activeQuiz) {
    const answeredCount = Object.keys(answers).length;
    const total = activeQuiz.questions.length;
    const pct = Math.round((answeredCount / Math.max(total, 1)) * 100);

    return (
      <div className="max-w-3xl mx-auto space-y-5 animate-fade-in">
        <div className="surface-card p-5 flex flex-wrap items-center justify-between gap-4 sticky top-[72px] z-10">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setActiveQuiz(null)} className="btn-ghost p-1.5!" aria-label="Exit quiz">
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                {activeQuiz.title}
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {answeredCount} of {total} answered · {activeQuiz.difficulty}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
              <Clock className="w-3.5 h-3.5" />
              {formatDuration(elapsed)}
            </div>
            <button
              id="submit-quiz-btn"
              onClick={handleSubmit}
              disabled={submitting || answeredCount === 0}
              className="btn-primary py-2!"
            >
              {submitting ? 'Grading...' : 'Submit Quiz'}
            </button>
          </div>
          <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
            />
          </div>
        </div>

        <div className="space-y-4">
          {activeQuiz.questions.map((q, idx) => (
            <div key={q.id} className="surface-card p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-sm sm:text-base font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                  <span className="font-mono mr-2" style={{ color: 'var(--accent)' }}>
                    {idx + 1}.
                  </span>
                  {q.question_text}
                </h3>
                {q.source_label && (
                  <span
                    className="text-[10px] font-mono px-2 py-0.5 rounded shrink-0"
                    style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--text-muted)' }}
                  >
                    {q.source_label}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {q.options.map((opt, oIdx) => {
                  const selected = answers[String(q.id)] === oIdx;
                  return (
                    <button
                      key={oIdx}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [String(q.id)]: oIdx }))}
                      className="w-full text-left px-4 py-3 rounded-xl border text-sm transition-all cursor-pointer flex items-center gap-3"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface-elevated)',
                        borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                        color: selected ? 'var(--accent-text)' : 'var(--text-primary)',
                      }}
                    >
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono font-bold shrink-0"
                        style={{
                          backgroundColor: selected ? 'var(--accent)' : 'var(--bg-surface)',
                          color: selected ? '#052218' : 'var(--text-muted)',
                        }}
                      >
                        {String.fromCharCode(65 + oIdx)}
                      </span>
                      <span className="flex-1">{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- Quiz Library View ---
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Generate custom multiple-choice quizzes directly from your uploaded documents.
        </p>
        <button id="open-gen-quiz-btn" onClick={() => setGenOpen(true)} className="btn-primary shrink-0">
          <Plus className="w-4 h-4" />
          <span>Generate AI Quiz</span>
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 surface-card" />
          ))}
        </div>
      ) : quizzes.length === 0 ? (
        <EmptyState
          icon={BookOpenCheck}
          title="No quizzes yet"
          description="Pick any uploaded document and StudyFlow will generate grounded multiple-choice questions with explanations."
          action={
            <button onClick={() => setGenOpen(true)} className="btn-primary">
              <Sparkles className="w-4 h-4" />
              <span>Generate your first quiz</span>
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {quizzes.map((q) => (
            <div key={q.id} className="surface-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-md"
                    style={{
                      backgroundColor:
                        q.difficulty === 'hard'
                          ? 'var(--rose-soft)'
                          : q.difficulty === 'easy'
                            ? 'var(--accent-soft)'
                            : 'var(--amber-soft)',
                      color:
                        q.difficulty === 'hard'
                          ? 'var(--rose)'
                          : q.difficulty === 'easy'
                            ? 'var(--accent-text)'
                            : 'var(--amber)',
                    }}
                  >
                    {q.difficulty}
                  </span>
                  <button
                    onClick={() => handleDeleteQuiz(q.id)}
                    className="btn-ghost p-1! text-rose-400 hover:bg-rose-500/10!"
                    aria-label={`Delete ${q.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <h3 className="text-base font-semibold mt-3 leading-snug" style={{ color: 'var(--text-primary)' }}>
                  {q.title}
                </h3>
                <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                  {q.subject} · {q.question_count} {q.question_count === 1 ? 'question' : 'questions'} · {q.attempt_count} {q.attempt_count === 1 ? 'attempt' : 'attempts'}
                </p>
              </div>

              <div className="pt-3 border-t flex items-center justify-between gap-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                  Best: <strong style={{ color: 'var(--accent)' }}>{q.best_score !== null ? `${q.best_score}%` : '—'}</strong>
                </div>
                <button onClick={() => handleStartQuiz(q.id)} className="btn-primary py-1.5! px-3.5! text-xs">
                  <Play className="w-3.5 h-3.5" />
                  <span>{q.attempt_count > 0 ? 'Retake' : 'Start Quiz'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {attempts.length > 0 && (
        <div className="surface-card p-6">
          <h3 className="text-base font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>
            Recent Attempt History
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs border-b" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                  <th className="pb-2.5 font-medium">Quiz</th>
                  <th className="pb-2.5 font-medium">Subject</th>
                  <th className="pb-2.5 font-medium">Score</th>
                  <th className="pb-2.5 font-medium">Duration</th>
                  <th className="pb-2.5 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {attempts.slice(0, 8).map((a) => (
                  <tr key={a.id} style={{ color: 'var(--text-secondary)' }}>
                    <td className="py-3 font-medium" style={{ color: 'var(--text-primary)' }}>
                      {a.quiz_title}
                    </td>
                    <td className="py-3 text-xs">{a.subject}</td>
                    <td className="py-3 font-mono text-xs font-semibold">
                      <span style={{ color: a.percentage >= 70 ? 'var(--accent)' : 'var(--amber)' }}>
                        {a.percentage}%
                      </span>{' '}
                      <span className="opacity-60">({a.score}/{a.total_questions})</span>
                    </td>
                    <td className="py-3 font-mono text-xs">{formatDuration(a.duration_seconds)}</td>
                    <td className="py-3 text-xs text-right">{formatDateShort(a.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={genOpen}
        onClose={() => !generating && setGenOpen(false)}
        title="Generate AI Quiz"
        subtitle="Questions are grounded directly in your selected study document."
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Source Document
            </label>
            <select
              id="quiz-doc-select"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(Number(e.target.value))}
              className="input-field"
            >
              {docs.length === 0 && <option value="">No documents uploaded yet</option>}
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.subject})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Quiz Title (optional)
            </label>
            <input
              type="text"
              value={quizTitle}
              onChange={(e) => setQuizTitle(e.target.value)}
              placeholder="e.g. Midterm Practice Test"
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Questions
              </label>
              <select
                value={numQuestions}
                onChange={(e) => setNumQuestions(Number(e.target.value))}
                className="input-field"
              >
                {[3, 5, 6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    {n} questions
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                className="input-field"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setGenOpen(false)} disabled={generating} className="btn-secondary">
              Cancel
            </button>
            <button
              id="generate-quiz-confirm-btn"
              onClick={handleGenerate}
              disabled={generating || !selectedDocId}
              className="btn-primary"
            >
              <Sparkles className="w-4 h-4" />
              <span>{generating ? 'Generating...' : 'Generate Quiz'}</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
