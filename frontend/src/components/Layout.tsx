import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { PageId } from '../types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { cn } from '../lib/utils';

interface LayoutProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  aiProvider: string;
  children: ReactNode;
}

const NAV_ITEMS: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'chat', label: 'AI Tutor Chat', icon: MessageSquareText },
  { id: 'quizzes', label: 'Quizzes', icon: BookOpenCheck },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'planner', label: 'Study Planner', icon: CalendarDays },
  { id: 'analytics', label: 'Progress & Stats', icon: BarChart3 },
];

const PAGE_TITLES: Record<PageId, { title: string; subtitle: string }> = {
  dashboard: { title: 'Dashboard', subtitle: 'Your study overview, streaks, and upcoming deadlines.' },
  documents: { title: 'Documents', subtitle: 'Upload PDF, DOCX, or PowerPoint files for AI summaries & RAG.' },
  chat: { title: 'AI Tutor Chat', subtitle: 'Ask grounded questions directly across your uploaded materials.' },
  quizzes: { title: 'Quizzes', subtitle: 'Generate active-recall quizzes and review detailed explanations.' },
  flashcards: { title: 'Flashcards', subtitle: 'Master key concepts using SM-2 spaced repetition.' },
  planner: { title: 'Study Planner & Exams', subtitle: 'Organize tasks, track exams, and run focused study sessions.' },
  analytics: { title: 'Progress & Statistics', subtitle: 'Analyze quiz performance, weekly study hours, and mastery.' },
};

export function Layout({ activePage, onNavigate, aiProvider, children }: LayoutProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const initials = (user?.full_name || 'S')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const providerLabel =
    aiProvider === 'gemini' ? 'Gemini AI' : aiProvider === 'openai' ? 'OpenAI' : 'Local RAG';

  const handleNav = (id: PageId) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 py-5 flex items-center justify-between">
        <button
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 cursor-pointer text-left"
        >
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent)', color: '#052218' }}
          >
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              StudyFlow <span style={{ color: 'var(--accent)' }}>AI</span>
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Study Workspace
            </div>
          </div>
        </button>
        {mobileOpen && (
          <button
            className="lg:hidden btn-ghost p-1.5!"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activePage === id;
          return (
            <button
              key={id}
              id={`nav-${id}`}
              onClick={() => handleNav(id)}
              className={cn(
                'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer',
              )}
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="w-4.5 h-4.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* AI Engine badge */}
      <div className="px-4 py-3">
        <div className="surface-subtle px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: aiProvider === 'local' ? 'var(--amber)' : 'var(--accent)' }}
            />
            <span className="text-xs font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
              Engine: {providerLabel}
            </span>
          </div>
        </div>
      </div>

      {/* User profile */}
      <div className="p-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
            style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--text-primary)' }}
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
              {user?.full_name}
            </div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {user?.email}
            </div>
          </div>
          <button
            id="logout-btn"
            onClick={logout}
            className="btn-ghost p-1.5!"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--bg-app)' }}>
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex w-64 shrink-0 flex-col border-r sticky top-0 h-screen"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="fixed inset-0 bg-black/55 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside
            className="relative w-68 max-w-[82vw] h-full border-r z-10 flex flex-col"
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header
          className="sticky top-0 z-20 px-4 sm:px-7 py-3.5 border-b flex items-center justify-between gap-4 backdrop-blur-md"
          style={{
            backgroundColor: theme === 'dark' ? 'rgba(12, 15, 20, 0.85)' : 'rgba(247, 246, 242, 0.88)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="lg:hidden btn-ghost p-1.5!"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1
                className="text-lg sm:text-xl font-bold tracking-tight truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {PAGE_TITLES[activePage].title}
              </h1>
              <p className="hidden sm:block text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {PAGE_TITLES[activePage].subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="theme-toggle-btn"
              onClick={toggleTheme}
              className="btn-secondary py-2! px-2.5!"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              <span className="hidden sm:inline text-xs">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-7 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
