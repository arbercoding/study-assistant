import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/Toast';
import { Layout } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { ChatPage } from './pages/ChatPage';
import { QuizzesPage } from './pages/QuizzesPage';
import { FlashcardsPage } from './pages/FlashcardsPage';
import { PlannerPage } from './pages/PlannerPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { api } from './lib/api';
import type { PageId } from './types';

function AppShell() {
  const { user, loading } = useAuth();
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [aiProvider, setAiProvider] = useState('local');

  const [chatDocId, setChatDocId] = useState<number | null>(null);
  const [quizDocId, setQuizDocId] = useState<number | null>(null);
  const [flashcardDocId, setFlashcardDocId] = useState<number | null>(null);

  useEffect(() => {
    api
      .health()
      .then((h) => setAiProvider(h.ai_provider))
      .catch(() => {});
  }, []);

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-muted)' }}
      >
        <div className="flex items-center gap-3 text-sm">
          <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ backgroundColor: 'var(--accent)' }} />
          Loading StudyFlow AI...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const goChatWithDoc = (docId: number) => {
    setChatDocId(docId);
    setActivePage('chat');
  };

  const goQuizForDoc = (docId: number) => {
    setQuizDocId(docId);
    setActivePage('quizzes');
  };

  const goFlashcardsForDoc = (docId: number) => {
    setFlashcardDocId(docId);
    setActivePage('flashcards');
  };

  return (
    <Layout activePage={activePage} onNavigate={setActivePage} aiProvider={aiProvider}>
      {activePage === 'dashboard' && (
        <DashboardPage
          onNavigate={setActivePage}
          onQuickChat={goChatWithDoc}
          onStatsLoaded={(s) => setAiProvider(s.ai_provider)}
        />
      )}
      {activePage === 'documents' && (
        <DocumentsPage
          onChatWithDoc={goChatWithDoc}
          onGenerateQuizForDoc={goQuizForDoc}
          onGenerateFlashcardsForDoc={goFlashcardsForDoc}
        />
      )}
      {activePage === 'chat' && (
        <ChatPage initialDocId={chatDocId} onClearInitialDoc={() => setChatDocId(null)} />
      )}
      {activePage === 'quizzes' && (
        <QuizzesPage initialDocId={quizDocId} onClearInitialDoc={() => setQuizDocId(null)} />
      )}
      {activePage === 'flashcards' && (
        <FlashcardsPage
          initialDocId={flashcardDocId}
          onClearInitialDoc={() => setFlashcardDocId(null)}
        />
      )}
      {activePage === 'planner' && <PlannerPage />}
      {activePage === 'analytics' && <AnalyticsPage />}
    </Layout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
