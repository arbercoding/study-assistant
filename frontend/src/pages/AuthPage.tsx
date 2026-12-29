import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  FileText,
  Layers,
  MessageSquareText,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../components/Toast';

export function AuthPage() {
  const { login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notify } = useToast();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
        notify('Welcome back to StudyFlow AI!', 'success');
      } else {
        await register(fullName.trim(), email.trim(), password);
        notify('Account created! Welcome to StudyFlow AI.', 'success');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const features = [
    { icon: FileText, title: 'PDF, DOCX & PPTX Parsing', desc: 'Upload lectures and notes for instant text extraction & summaries.' },
    { icon: MessageSquareText, title: 'Grounded AI Tutor Chat', desc: 'Ask questions directly across your materials with page citations.' },
    { icon: BookOpenCheck, title: 'Quizzes & Explanations', desc: 'Generate difficulty-calibrated quizzes and track score trends.' },
    { icon: Layers, title: 'SM-2 Flashcard Decks', desc: 'Active-recall flashcards scheduled by spaced repetition.' },
    { icon: CalendarDays, title: 'Study Planner & Exams', desc: 'Plan milestones, countdown to exams, and run focus timers.' },
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row" style={{ backgroundColor: 'var(--bg-app)' }}>
      {/* Left narrative column */}
      <div
        className="lg:w-[54%] p-8 sm:p-12 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent)', color: '#052218' }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <span className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              StudyFlow <span style={{ color: 'var(--accent)' }}>AI</span>
            </span>
          </div>
          <button
            onClick={toggleTheme}
            className="btn-secondary py-2! px-2.5!"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="my-12 lg:my-0 max-w-xl">
          <h1
            className="text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold tracking-tight leading-[1.12]"
            style={{ color: 'var(--text-primary)' }}
          >
            Turn your lecture notes into mastery — faster.
          </h1>
          <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            An intelligent study workspace built for focused learning. Upload your course documents, chat with cited answers, drill quizzes and flashcards, and stay ahead of every exam.
          </p>

          <div className="mt-9 space-y-4">
            {features.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex items-start gap-3.5">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <div>
                  <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {title}
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Works immediately with built-in local RAG — or plug in Gemini / OpenAI API keys via environment variables.
        </p>
      </div>

      {/* Right auth form column */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md surface-card p-7 sm:p-9 animate-fade-in">
          <div className="flex p-1 rounded-xl mb-7" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
            <button
              id="tab-login"
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className="flex-1 py-2 text-sm font-semibold rounded-lg transition-all cursor-pointer"
              style={{
                backgroundColor: mode === 'login' ? 'var(--bg-surface)' : 'transparent',
                color: mode === 'login' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              Sign in
            </button>
            <button
              id="tab-register"
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className="flex-1 py-2 text-sm font-semibold rounded-lg transition-all cursor-pointer"
              style={{
                backgroundColor: mode === 'register' ? 'var(--bg-surface)' : 'transparent',
                color: mode === 'register' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              Create account
            </button>
          </div>

          <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {mode === 'login' ? 'Welcome back' : 'Start studying smarter'}
          </h2>
          <p className="text-sm mt-1 mb-6" style={{ color: 'var(--text-muted)' }}>
            {mode === 'login'
              ? 'Sign in to access your documents, quizzes, and exam schedule.'
              : 'Create your free personal study workspace in seconds.'}
          </p>

          {error && (
            <div
              className="mb-4 px-3.5 py-2.5 rounded-xl text-xs font-medium border"
              style={{
                backgroundColor: 'var(--rose-soft)',
                borderColor: 'rgba(251,113,133,0.3)',
                color: 'var(--rose)',
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="input-field"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@university.edu"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                className="input-field"
              />
            </div>

            <button
              id="auth-submit-btn"
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-2.5! mt-2"
            >
              <span>{submitting ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</span>
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
