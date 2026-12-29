import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Layers,
  MessageSquareText,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import type { AnalyticsOverview, ExamEvent, PageId, StudyDocument, StudyTask } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { daysUntil, formatDateShort, formatMinutes, getGreeting } from '../lib/utils';

interface DashboardPageProps {
  onNavigate: (page: PageId) => void;
  onQuickChat: (docId: number) => void;
  onStatsLoaded?: (stats: AnalyticsOverview) => void;
}

export function DashboardPage({ onNavigate, onQuickChat, onStatsLoaded }: DashboardPageProps) {
  const { user } = useAuth();
  const { notify } = useToast();

  const [stats, setStats] = useState<AnalyticsOverview | null>(null);
  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [exams, setExams] = useState<ExamEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadData = async () => {
    try {
      const [s, d, t, e] = await Promise.all([
        api.analyticsOverview(),
        api.listDocuments(),
        api.listTasks(),
        api.listExams(),
      ]);
      setStats(s);
      setDocs(d.slice(0, 4));
      setTasks(t.filter((item) => !item.completed).slice(0, 5));
      setExams(e.slice(0, 4));
      onStatsLoaded?.(s);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load dashboard data.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleTask = async (task: StudyTask) => {
    try {
      await api.updateTask(task.id, { completed: !task.completed });
      notify('Task marked complete!', 'success');
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update task.', 'error');
    }
  };

  const handleSeedSample = async () => {
    setSeeding(true);
    try {
      const res = await api.seedSample();
      notify(res.message, 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load sample kit.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 surface-card" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 surface-card" />
          ))}
        </div>
        <div className="h-72 surface-card" />
      </div>
    );
  }

  const weeklyPct = stats
    ? Math.min(100, Math.round((stats.study_minutes_this_week / Math.max(stats.study_goal_minutes_per_week, 1)) * 100))
    : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Greeting Header Banner */}
      <section className="surface-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {getGreeting(user?.full_name || 'Student')}
          </h2>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            {stats && stats.documents_count > 0
              ? `You have ${stats.flashcards_due} ${stats.flashcards_due === 1 ? 'flashcard' : 'flashcards'} due, ${tasks.length} open ${tasks.length === 1 ? 'task' : 'tasks'}, and ${stats.upcoming_exams_count} upcoming ${stats.upcoming_exams_count === 1 ? 'exam' : 'exams'}.`
              : 'Upload your first lecture PDF, DOCX, or PowerPoint file to unlock summaries, chat, quizzes, and flashcards.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {stats && stats.documents_count === 0 && (
            <button
              id="seed-sample-btn"
              onClick={handleSeedSample}
              disabled={seeding}
              className="btn-secondary"
            >
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>{seeding ? 'Loading...' : 'Load Sample Study Kit'}</span>
            </button>
          )}
          <button onClick={() => onNavigate('documents')} className="btn-primary">
            <Upload className="w-4 h-4" />
            <span>Upload Notes</span>
          </button>
        </div>
      </section>

      {/* KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Weekly Study Time
            </span>
            <Clock className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          </div>
          <div className="text-2xl font-bold mt-2 font-mono" style={{ color: 'var(--text-primary)' }}>
            {formatMinutes(stats?.study_minutes_this_week || 0)}
          </div>
          <div className="mt-3">
            <div className="flex justify-between text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
              <span>{weeklyPct}% of weekly goal</span>
              <span>{formatMinutes(stats?.study_goal_minutes_per_week || 720)}</span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${weeklyPct}%`, backgroundColor: 'var(--accent)' }}
              />
            </div>
          </div>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Average Quiz Score
            </span>
            <BookOpenCheck className="w-4 h-4" style={{ color: 'var(--sky)' }} />
          </div>
          <div className="text-2xl font-bold mt-2 font-mono" style={{ color: 'var(--text-primary)' }}>
            {stats?.quiz_attempts_count ? `${stats.average_quiz_score}%` : '—'}
          </div>
          <p className="text-xs mt-2.5" style={{ color: 'var(--text-muted)' }}>
            {stats?.quiz_attempts_count || 0} completed {(stats?.quiz_attempts_count || 0) === 1 ? 'attempt' : 'attempts'} across {stats?.quizzes_count || 0} {(stats?.quizzes_count || 0) === 1 ? 'quiz' : 'quizzes'}
          </p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Flashcards Mastered
            </span>
            <Layers className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          </div>
          <div className="text-2xl font-bold mt-2 font-mono" style={{ color: 'var(--text-primary)' }}>
            {stats?.flashcards_mastered || 0}
            <span className="text-sm font-normal opacity-60"> / {stats?.flashcards_total || 0}</span>
          </div>
          <p className="text-xs mt-2.5" style={{ color: 'var(--text-muted)' }}>
            {stats?.flashcards_due || 0} {(stats?.flashcards_due || 0) === 1 ? 'card' : 'cards'} due for review now
          </p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Study Streak
            </span>
            <Flame className="w-4 h-4" style={{ color: 'var(--amber)' }} />
          </div>
          <div className="text-2xl font-bold mt-2 font-mono" style={{ color: 'var(--text-primary)' }}>
            {stats?.streak_days || 0} {stats?.streak_days === 1 ? 'day' : 'days'}
          </div>
          <p className="text-xs mt-2.5" style={{ color: 'var(--text-muted)' }}>
            {stats?.documents_count || 0} {(stats?.documents_count || 0) === 1 ? 'document' : 'documents'} uploaded ({(stats?.total_words || 0).toLocaleString()} words)
          </p>
        </div>
      </section>

      {/* Main grid: chart + exams */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 surface-card p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Study Activity (Last 7 Days)
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Minutes logged from tasks, quizzes, flashcards, chat, and focus sessions.
              </p>
            </div>
            <button onClick={() => onNavigate('analytics')} className="btn-ghost text-xs">
              Full stats <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats?.daily_activity || []} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#8b95a5', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#8b95a5', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(16,185,129,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#141922',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    color: '#f3f4f6',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [`${String(value)} min`, 'Study Time']}
                />
                <Bar dataKey="minutes" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Upcoming Exams
            </h3>
            <button onClick={() => onNavigate('planner')} className="btn-ghost text-xs">
              Calendar <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {exams.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
              <CalendarClock className="w-8 h-8 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No exams scheduled yet. Add one in the Study Planner.
              </p>
            </div>
          ) : (
            <div className="space-y-3 flex-1">
              {exams.map((exam) => {
                const days = daysUntil(exam.exam_date);
                const urgent = days >= 0 && days <= 4;
                return (
                  <div key={exam.id} className="surface-subtle p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {exam.title}
                      </div>
                      <div className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                        {exam.subject} · {formatDateShort(exam.exam_date)} at {exam.exam_time}
                      </div>
                    </div>
                    <span
                      className="text-xs font-mono font-semibold px-2.5 py-1 rounded-lg shrink-0"
                      style={{
                        backgroundColor: urgent ? 'var(--amber-soft)' : 'var(--bg-surface)',
                        color: urgent ? 'var(--amber)' : 'var(--text-secondary)',
                      }}
                    >
                      {days < 0 ? 'Past' : days === 0 ? 'Today' : `${days}d`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Bottom grid: tasks + recent docs */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Active Study Tasks
            </h3>
            <button onClick={() => onNavigate('planner')} className="btn-ghost text-xs">
              View planner <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {tasks.length === 0 ? (
            <p className="text-sm py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              All caught up! Add new study tasks in the planner.
            </p>
          ) : (
            <div className="space-y-2.5">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="surface-subtle px-3.5 py-3 flex items-start gap-3 transition-colors"
                >
                  <button
                    onClick={() => handleToggleTask(task)}
                    className="mt-0.5 cursor-pointer shrink-0"
                    style={{ color: 'var(--accent)' }}
                    aria-label={`Complete ${task.title}`}
                  >
                    {task.completed ? <CheckCircle2 className="w-4.5 h-4.5" /> : <Circle className="w-4.5 h-4.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {task.title}
                    </div>
                    <div className="text-xs mt-0.5 flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                      <span>{task.subject}</span>
                      <span>·</span>
                      <span>{task.duration_minutes}m</span>
                      {task.due_date && (
                        <>
                          <span>·</span>
                          <span>Due {formatDateShort(task.due_date)}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span
                    className="text-[11px] font-medium px-2 py-0.5 rounded-md capitalize shrink-0"
                    style={{
                      backgroundColor:
                        task.priority === 'high'
                          ? 'var(--rose-soft)'
                          : task.priority === 'medium'
                            ? 'var(--amber-soft)'
                            : 'var(--accent-soft)',
                      color:
                        task.priority === 'high'
                          ? 'var(--rose)'
                          : task.priority === 'medium'
                            ? 'var(--amber)'
                            : 'var(--accent-text)',
                    }}
                  >
                    {task.priority}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Recent Documents
            </h3>
            <button onClick={() => onNavigate('documents')} className="btn-ghost text-xs">
              Library <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {docs.length === 0 ? (
            <p className="text-sm py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              No documents yet. Upload PDF, DOCX, or PPTX files to get started.
            </p>
          ) : (
            <div className="space-y-2.5">
              {docs.map((doc) => (
                <div key={doc.id} className="surface-subtle px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 uppercase text-[10px] font-bold font-mono"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                    >
                      {doc.file_type}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                        {doc.title}
                      </div>
                      <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                        {doc.subject} · {doc.page_count} {doc.file_type === 'pptx' ? 'slides' : 'pages'} · {doc.word_count.toLocaleString()} words
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => onQuickChat(doc.id)}
                    className="btn-ghost py-1.5! px-2.5! text-xs shrink-0"
                    title="Chat with this document"
                  >
                    <MessageSquareText className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Ask AI</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
