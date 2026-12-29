import { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Layers,
  Save,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import type { AnalyticsOverview } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { formatDateShort, formatDuration, formatMinutes } from '../lib/utils';

export function AnalyticsPage() {
  const { user, refreshUser } = useAuth();
  const { notify } = useToast();

  const [stats, setStats] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [goalHours, setGoalHours] = useState(user?.study_goal_hours_per_week || 12);
  const [savingGoal, setSavingGoal] = useState(false);

  const loadData = async () => {
    try {
      const data = await api.analyticsOverview();
      setStats(data);
      setGoalHours(Math.round(data.study_goal_minutes_per_week / 60));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load analytics.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveGoal = async () => {
    setSavingGoal(true);
    try {
      await api.updateMe({ study_goal_hours_per_week: goalHours });
      await refreshUser();
      await loadData();
      notify(`Weekly goal updated to ${goalHours}h.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update goal.', 'error');
    } finally {
      setSavingGoal(false);
    }
  };

  if (loading || !stats) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 surface-card" />
          ))}
        </div>
        <div className="h-72 surface-card" />
      </div>
    );
  }

  const taskPct = stats.tasks_total > 0 ? Math.round((stats.tasks_completed / stats.tasks_total) * 100) : 0;
  const flashPct = stats.flashcards_total > 0 ? Math.round((stats.flashcards_mastered / stats.flashcards_total) * 100) : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card p-5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Quiz Accuracy</span>
            <Award className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          </div>
          <div className="text-2xl font-bold font-mono mt-2" style={{ color: 'var(--text-primary)' }}>
            {stats.quiz_attempts_count ? `${stats.average_quiz_score}%` : '—'}
          </div>
          <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
            Across {stats.quiz_attempts_count} graded attempts
          </p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Flashcard Mastery</span>
            <Layers className="w-4 h-4" style={{ color: 'var(--sky)' }} />
          </div>
          <div className="text-2xl font-bold font-mono mt-2" style={{ color: 'var(--text-primary)' }}>
            {flashPct}%
          </div>
          <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
            {stats.flashcards_mastered} of {stats.flashcards_total} mastered
          </p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Task Completion</span>
            <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          </div>
          <div className="text-2xl font-bold font-mono mt-2" style={{ color: 'var(--text-primary)' }}>
            {taskPct}%
          </div>
          <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
            {stats.tasks_completed} of {stats.tasks_total} tasks finished
          </p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Current Streak</span>
            <Flame className="w-4 h-4" style={{ color: 'var(--amber)' }} />
          </div>
          <div className="text-2xl font-bold font-mono mt-2" style={{ color: 'var(--text-primary)' }}>
            {stats.streak_days}d
          </div>
          <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
            {formatMinutes(stats.study_minutes_this_week)} studied this week
          </p>
        </div>
      </section>

      {/* Weekly Goal Config */}
      <section className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Weekly Study Goal
            </div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Logged {formatMinutes(stats.study_minutes_this_week)} of {formatMinutes(stats.study_goal_minutes_per_week)} this week
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={80}
            value={goalHours}
            onChange={(e) => setGoalHours(Number(e.target.value))}
            className="input-field w-24! text-center font-mono"
          />
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            hrs/wk
          </span>
          <button onClick={handleSaveGoal} disabled={savingGoal} className="btn-secondary py-2!">
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
        </div>
      </section>

      {/* Charts */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="surface-card p-6">
          <h3 className="text-base font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
            Quiz Score Trend
          </h3>
          <p className="text-xs mb-5" style={{ color: 'var(--text-muted)' }}>
            Percentage accuracy across your recent attempts.
          </p>
          {stats.score_trend.length === 0 ? (
            <p className="text-xs py-16 text-center" style={{ color: 'var(--text-muted)' }}>
              Complete a quiz to visualize your score trajectory.
            </p>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.score_trend} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: '#8b95a5', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#8b95a5', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#141922',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      color: '#f3f4f6',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [`${String(value)}%`, 'Score']}
                  />
                  <Area type="monotone" dataKey="percentage" stroke="#10b981" strokeWidth={2.5} fill="url(#scoreGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="surface-card p-6">
          <h3 className="text-base font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
            Daily Study Minutes
          </h3>
          <p className="text-xs mb-5" style={{ color: 'var(--text-muted)' }}>
            Focus time, quizzes, flashcards, chat, and completed tasks.
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.daily_activity} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#8b95a5', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#8b95a5', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(245,158,11,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#141922',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    color: '#f3f4f6',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [`${String(value)} min`, 'Minutes']}
                />
                <Bar dataKey="minutes" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Subject Breakdown */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="surface-card p-6">
          <h3 className="text-base font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>
            Subject Breakdown
          </h3>
          {stats.subject_stats.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              No subject statistics yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs border-b" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                    <th className="pb-2.5 font-medium">Subject</th>
                    <th className="pb-2.5 font-medium">Docs</th>
                    <th className="pb-2.5 font-medium">Quizzes</th>
                    <th className="pb-2.5 font-medium">Avg Score</th>
                    <th className="pb-2.5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {stats.subject_stats.map((s) => (
                    <tr key={s.subject} style={{ color: 'var(--text-secondary)' }}>
                      <td className="py-3 font-medium" style={{ color: 'var(--text-primary)' }}>
                        {s.subject}
                      </td>
                      <td className="py-3 font-mono text-xs">{s.documents}</td>
                      <td className="py-3 font-mono text-xs">{s.quiz_attempts}</td>
                      <td className="py-3 font-mono text-xs">
                        {s.quiz_attempts > 0 ? (
                          <span style={{ color: s.avg_score >= 70 ? 'var(--accent)' : 'var(--amber)' }}>
                            {s.avg_score}%
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 font-mono text-xs text-right">{formatMinutes(s.study_minutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="surface-card p-6">
          <h3 className="text-base font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>
            Recent Quiz Results
          </h3>
          {stats.recent_attempts.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              No quiz attempts recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.recent_attempts.map((a) => (
                <div key={a.id} className="surface-subtle px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {a.quiz_title}
                    </div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {a.subject} · {formatDuration(a.duration_seconds)} · {formatDateShort(a.created_at)}
                    </div>
                  </div>
                  <div
                    className="text-sm font-bold font-mono shrink-0"
                    style={{ color: a.percentage >= 70 ? 'var(--accent)' : 'var(--amber)' }}
                  >
                    {a.percentage}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
