import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { ExamEvent, StudyTask } from '../types';
import { daysUntil, formatDateShort, formatDuration, todayIso } from '../lib/utils';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';

const COLOR_MAP: Record<string, string> = {
  amber: '#f59e0b',
  emerald: '#10b981',
  sky: '#38bdf8',
  rose: '#fb7185',
};

export function PlannerPage() {
  const { notify } = useToast();

  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [exams, setExams] = useState<ExamEvent[]>([]);
  const [taskFilter, setTaskFilter] = useState<'all' | 'open' | 'done'>('all');

  // Calendar navigation
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Modals
  const [taskModal, setTaskModal] = useState(false);
  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tSubject, setTSubject] = useState('General');
  const [tDue, setTDue] = useState(todayIso());
  const [tDuration, setTDuration] = useState(45);
  const [tPriority, setTPriority] = useState<'low' | 'medium' | 'high'>('medium');

  const [examModal, setExamModal] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [eSubject, setESubject] = useState('General');
  const [eDate, setEDate] = useState(todayIso());
  const [eTime, setETime] = useState('09:00');
  const [eLocation, setELocation] = useState('');
  const [eColor, setEColor] = useState<'amber' | 'emerald' | 'sky' | 'rose'>('amber');

  // Pomodoro Focus Timer
  const [timerPreset, setTimerPreset] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const loadData = async () => {
    try {
      const [t, e] = await Promise.all([api.listTasks(), api.listExams()]);
      setTasks(t);
      setExams(e);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load planner.', 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          api
            .logFocusSession({ minutes: timerPreset, subject: 'Focus', details: `${timerPreset}m Pomodoro session` })
            .then(() => notify(`Focus session complete! Logged ${timerPreset} minutes.`, 'success'))
            .catch(() => {});
          return timerPreset * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning, timerPreset]);

  const handleAddTask = async () => {
    if (!tTitle.trim()) return;
    try {
      await api.createTask({
        title: tTitle.trim(),
        description: tDesc.trim(),
        subject: tSubject.trim() || 'General',
        due_date: tDue || null,
        duration_minutes: tDuration,
        priority: tPriority,
      });
      notify('Study task added!', 'success');
      setTaskModal(false);
      setTTitle('');
      setTDesc('');
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create task.', 'error');
    }
  };

  const handleToggleTask = async (task: StudyTask) => {
    try {
      await api.updateTask(task.id, { completed: !task.completed });
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleDeleteTask = async (id: number) => {
    try {
      await api.deleteTask(id);
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleAddExam = async () => {
    if (!eTitle.trim() || !eDate) return;
    try {
      await api.createExam({
        title: eTitle.trim(),
        subject: eSubject.trim() || 'General',
        exam_date: eDate,
        exam_time: eTime,
        location: eLocation.trim(),
        color: eColor,
      });
      notify('Exam added to calendar!', 'success');
      setExamModal(false);
      setETitle('');
      setELocation('');
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not add exam.', 'error');
    }
  };

  const handleDeleteExam = async (id: number) => {
    try {
      await api.deleteExam(id);
      notify('Exam removed.', 'info');
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove exam.', 'error');
    }
  };

  const handleAutoPlan = async (examId: number) => {
    try {
      const created = await api.generateExamPlan(examId);
      notify(`Created ${created.length} revision milestones for your exam!`, 'success');
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to generate plan.', 'error');
    }
  };

  const handleReadiness = async (exam: ExamEvent, readiness: number) => {
    setExams((prev) => prev.map((e) => (e.id === exam.id ? { ...e, readiness } : e)));
    try {
      await api.updateExam(exam.id, { readiness });
    } catch {
      // silent fallback
    }
  };

  // Filtered tasks
  const filteredTasks = tasks.filter((t) =>
    taskFilter === 'open' ? !t.completed : taskFilter === 'done' ? t.completed : true,
  );

  // Calendar grid generation
  const calendarDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { day: number | null; iso: string | null }[] = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, iso: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [calMonth]);

  const examsByDate = useMemo(() => {
    const map: Record<string, ExamEvent[]> = {};
    exams.forEach((e) => {
      (map[e.exam_date] ||= []).push(e);
    });
    return map;
  }, [exams]);

  const today = todayIso();

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Row: Tasks & Calendar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Study Tasks */}
        <section className="xl:col-span-5 surface-card p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Study Tasks
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {tasks.filter((t) => t.completed).length} of {tasks.length} completed
              </p>
            </div>
            <button id="add-task-btn" onClick={() => setTaskModal(true)} className="btn-primary py-1.5! px-3! text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Task</span>
            </button>
          </div>

          <div className="flex gap-1 p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
            {(['all', 'open', 'done'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setTaskFilter(f)}
                className="flex-1 py-1.5 text-xs font-semibold rounded-lg capitalize cursor-pointer"
                style={{
                  backgroundColor: taskFilter === f ? 'var(--bg-surface)' : 'transparent',
                  color: taskFilter === f ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {filteredTasks.length === 0 ? (
              <p className="text-xs text-center py-8" style={{ color: 'var(--text-muted)' }}>
                No tasks in this view. Add a study task or auto-generate a plan from an exam!
              </p>
            ) : (
              filteredTasks.map((task) => (
                <div key={task.id} className="surface-subtle p-3.5 flex items-start gap-3">
                  <button
                    onClick={() => handleToggleTask(task)}
                    className="mt-0.5 shrink-0 cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                    aria-label="Toggle task complete"
                  >
                    {task.completed ? <CheckCircle2 className="w-4.5 h-4.5" /> : <Circle className="w-4.5 h-4.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-medium ${task.completed ? 'line-through opacity-55' : ''}`}
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {task.title}
                    </div>
                    {task.description && (
                      <p className="text-xs mt-0.5 opacity-75" style={{ color: 'var(--text-secondary)' }}>
                        {task.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      <span
                        className="px-1.5 py-0.5 rounded capitalize font-medium"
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
                      <span>{task.subject}</span>
                      <span>· {task.duration_minutes}m</span>
                      {task.due_date && <span>· {formatDateShort(task.due_date)}</span>}
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteTask(task.id)}
                    className="btn-ghost p-1! text-rose-400 shrink-0"
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Exam Calendar */}
        <section className="xl:col-span-7 surface-card p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4.5 h-4.5" style={{ color: 'var(--amber)' }} />
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                {calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}
                className="btn-secondary py-1.5! px-2!"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCalMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
                className="btn-secondary py-1.5! px-2.5! text-xs"
              >
                Today
              </button>
              <button
                onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}
                className="btn-secondary py-1.5! px-2!"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button id="add-exam-btn" onClick={() => setExamModal(true)} className="btn-primary py-1.5! px-3! text-xs ml-1">
                <Plus className="w-3.5 h-3.5" />
                <span>Add Exam</span>
              </button>
            </div>
          </div>

          {/* Month Grid */}
          <div>
            <div className="grid grid-cols-7 text-center text-[11px] font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell.day || !cell.iso) {
                  return <div key={`empty-${idx}`} className="h-14 rounded-lg" />;
                }
                const dayExams = examsByDate[cell.iso] || [];
                const isToday = cell.iso === today;
                return (
                  <div
                    key={cell.iso}
                    className="h-14 rounded-xl p-1.5 flex flex-col justify-between border transition-colors"
                    style={{
                      backgroundColor: isToday ? 'var(--accent-soft)' : 'var(--bg-surface-elevated)',
                      borderColor: isToday ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <span
                      className="text-xs font-mono font-semibold"
                      style={{ color: isToday ? 'var(--accent-text)' : 'var(--text-secondary)' }}
                    >
                      {cell.day}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {dayExams.map((ex) => (
                        <span
                          key={ex.id}
                          title={`${ex.title} (${ex.exam_time})`}
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: COLOR_MAP[ex.color] || COLOR_MAP.amber }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Row: Upcoming Exams list + Pomodoro Focus Timer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-8 surface-card p-6">
          <h3 className="text-base font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>
            Scheduled Exams & Readiness
          </h3>
          {exams.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              No exams scheduled. Add your upcoming exams to track readiness and auto-generate revision plans.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {exams.map((ex) => {
                const days = daysUntil(ex.exam_date);
                return (
                  <div key={ex.id} className="surface-subtle p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: COLOR_MAP[ex.color] || COLOR_MAP.amber }}
                          />
                          <h4 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                            {ex.title}
                          </h4>
                        </div>
                        <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                          {ex.subject} · {formatDateShort(ex.exam_date)} at {ex.exam_time}
                          {ex.location ? ` · ${ex.location}` : ''}
                        </p>
                      </div>
                      <span
                        className="text-xs font-mono font-bold px-2 py-0.5 rounded shrink-0"
                        style={{
                          backgroundColor: days <= 5 && days >= 0 ? 'var(--amber-soft)' : 'var(--bg-surface)',
                          color: days <= 5 && days >= 0 ? 'var(--amber)' : 'var(--text-secondary)',
                        }}
                      >
                        {days < 0 ? 'Past' : days === 0 ? 'Today' : `${days}d left`}
                      </span>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                        <span>Readiness</span>
                        <span className="font-mono">{ex.readiness}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={ex.readiness}
                        onChange={(e) => handleReadiness(ex, Number(e.target.value))}
                        className="w-full accent-emerald-500 cursor-pointer"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        onClick={() => handleAutoPlan(ex.id)}
                        className="btn-secondary py-1.5! px-2.5! text-xs"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>Auto-plan</span>
                      </button>
                      <button
                        onClick={() => handleDeleteExam(ex.id)}
                        className="btn-ghost p-1.5! text-rose-400"
                        aria-label={`Delete ${ex.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Focus Timer */}
        <section className="xl:col-span-4 surface-card p-6 flex flex-col items-center justify-between text-center">
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            <Timer className="w-4.5 h-4.5" style={{ color: 'var(--accent)' }} />
            <span>Pomodoro Focus Timer</span>
          </div>

          <div className="my-5">
            <div className="text-5xl font-bold font-mono tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {formatDuration(secondsLeft)}
            </div>
            <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
              Completed sessions automatically log to your stats.
            </p>
          </div>

          <div className="flex gap-1.5 mb-4">
            {[15, 25, 45].map((m) => (
              <button
                key={m}
                onClick={() => {
                  setTimerRunning(false);
                  setTimerPreset(m);
                  setSecondsLeft(m * 60);
                }}
                className="px-3 py-1 rounded-lg text-xs font-mono cursor-pointer"
                style={{
                  backgroundColor: timerPreset === m ? 'var(--accent-soft)' : 'var(--bg-surface-elevated)',
                  color: timerPreset === m ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {m}m
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 w-full">
            <button onClick={() => setTimerRunning((r) => !r)} className="btn-primary flex-1">
              {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{timerRunning ? 'Pause' : 'Start Focus'}</span>
            </button>
            <button
              onClick={() => {
                setTimerRunning(false);
                setSecondsLeft(timerPreset * 60);
              }}
              className="btn-secondary p-2.5!"
              aria-label="Reset timer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </section>
      </div>

      {/* Add Task Modal */}
      <Modal open={taskModal} onClose={() => setTaskModal(false)} title="Add Study Task">
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Task Title
            </label>
            <input
              type="text"
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              className="input-field"
              placeholder="e.g. Complete Chapter 5 exercises"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={tDesc}
              onChange={(e) => setTDesc(e.target.value)}
              className="input-field"
              placeholder="Any specific sections or problems"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Subject
              </label>
              <input type="text" value={tSubject} onChange={(e) => setTSubject(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Due Date
              </label>
              <input type="date" value={tDue} onChange={(e) => setTDue(e.target.value)} className="input-field" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Duration (min)
              </label>
              <input
                type="number"
                min={5}
                max={480}
                value={tDuration}
                onChange={(e) => setTDuration(Number(e.target.value))}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Priority
              </label>
              <select
                value={tPriority}
                onChange={(e) => setTPriority(e.target.value as 'low' | 'medium' | 'high')}
                className="input-field"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setTaskModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button onClick={handleAddTask} disabled={!tTitle.trim()} className="btn-primary">
              Add Task
            </button>
          </div>
        </div>
      </Modal>

      {/* Add Exam Modal */}
      <Modal open={examModal} onClose={() => setExamModal(false)} title="Add Exam to Calendar">
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Exam Title
            </label>
            <input
              type="text"
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              className="input-field"
              placeholder="e.g. Organic Chemistry Midterm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Subject
              </label>
              <input type="text" value={eSubject} onChange={(e) => setESubject(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Location (optional)
              </label>
              <input
                type="text"
                value={eLocation}
                onChange={(e) => setELocation(e.target.value)}
                className="input-field"
                placeholder="Hall B-204"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Date
              </label>
              <input type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Time
              </label>
              <input type="time" value={eTime} onChange={(e) => setETime(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Color Tag
              </label>
              <select
                value={eColor}
                onChange={(e) => setEColor(e.target.value as 'amber' | 'emerald' | 'sky' | 'rose')}
                className="input-field"
              >
                <option value="amber">Amber</option>
                <option value="emerald">Emerald</option>
                <option value="sky">Sky</option>
                <option value="rose">Rose</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setExamModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button onClick={handleAddExam} disabled={!eTitle.trim() || !eDate} className="btn-primary">
              Add Exam
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
