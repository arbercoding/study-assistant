import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { ChatSession, ChatSessionDetail, StudyDocument } from '../types';
import { useToast } from '../components/Toast';
import { MarkdownView } from '../components/MarkdownView';

interface ChatPageProps {
  initialDocId?: number | null;
  onClearInitialDoc?: () => void;
}

const STARTER_PROMPTS = [
  'Summarize the key concepts and definitions from my uploaded notes.',
  'What are the most important exam topics I should focus on?',
  'Explain the core mechanism step by step using examples from the document.',
  'Give me 3 potential short-answer exam questions with model answers.',
];

export function ChatPage({ initialDocId, onClearInitialDoc }: ChatPageProps) {
  const { notify } = useToast();
  const bottomRef = useRef<HTMLDivElement>(null);

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSessionDetail | null>(null);
  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [scopedDocIds, setScopedDocIds] = useState<number[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [expandedCitations, setExpandedCitations] = useState<Record<number, boolean>>({});

  const loadInitial = async () => {
    try {
      const [sessList, docList] = await Promise.all([api.listChatSessions(), api.listDocuments()]);
      setSessions(sessList);
      setDocs(docList);

      if (initialDocId) {
        const doc = docList.find((d) => d.id === initialDocId);
        const created = await api.createChatSession({
          title: doc ? `Study: ${doc.title.slice(0, 40)}` : 'New Study Chat',
          document_ids: [initialDocId],
        });
        setSessions((prev) => [created, ...prev]);
        setActiveSession(created);
        setScopedDocIds([initialDocId]);
        onClearInitialDoc?.();
      } else if (sessList.length > 0) {
        const detail = await api.getChatSession(sessList[0].id);
        setActiveSession(detail);
        setScopedDocIds(detail.document_ids);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load chat workspace.', 'error');
    }
  };

  useEffect(() => {
    loadInitial();
  }, [initialDocId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, sending]);

  const handleNewSession = async () => {
    try {
      const created = await api.createChatSession({
        title: 'New Study Chat',
        document_ids: scopedDocIds,
      });
      setSessions((prev) => [created, ...prev]);
      setActiveSession(created);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create chat.', 'error');
    }
  };

  const handleSelectSession = async (id: number) => {
    try {
      const detail = await api.getChatSession(id);
      setActiveSession(detail);
      setScopedDocIds(detail.document_ids);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load chat session.', 'error');
    }
  };

  const handleDeleteSession = async (id: number) => {
    try {
      await api.deleteChatSession(id);
      const remaining = sessions.filter((s) => s.id !== id);
      setSessions(remaining);
      if (activeSession?.id === id) {
        if (remaining.length > 0) {
          const detail = await api.getChatSession(remaining[0].id);
          setActiveSession(detail);
          setScopedDocIds(detail.document_ids);
        } else {
          setActiveSession(null);
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete session.', 'error');
    }
  };

  const toggleDocScope = (docId: number) => {
    setScopedDocIds((prev) => (prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]));
  };

  const sendText = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    setInput('');
    try {
      let target = activeSession;
      if (!target) {
        target = await api.createChatSession({
          title: clean.slice(0, 48),
          document_ids: scopedDocIds,
        });
        setSessions((prev) => [target!, ...prev]);
        setActiveSession(target);
      }
      const turn = await api.sendChatMessage(target.id, {
        content: clean,
        document_ids: scopedDocIds,
      });
      setActiveSession((prev) =>
        prev
          ? {
              ...prev,
              title: turn.session_title,
              document_ids: scopedDocIds,
              messages: [...prev.messages, turn.user_message, turn.assistant_message],
            }
          : null,
      );
      setSessions((prev) =>
        prev.map((s) =>
          s.id === target!.id ? { ...s, title: turn.session_title, message_count: s.message_count + 2 } : s,
        ),
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to send message.', 'error');
      setInput(clean);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendText(input);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4 min-h-[calc(100vh-145px)] animate-fade-in">
      {/* Sessions Sidebar */}
      <aside className="surface-card p-3.5 flex flex-col gap-3 max-h-[calc(100vh-145px)]">
        <button id="new-chat-btn" onClick={handleNewSession} className="btn-primary w-full">
          <MessageSquarePlus className="w-4 h-4" />
          <span>New chat</span>
        </button>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {sessions.length === 0 ? (
            <p className="text-xs text-center py-6" style={{ color: 'var(--text-muted)' }}>
              No conversations yet. Start asking questions!
            </p>
          ) : (
            sessions.map((s) => {
              const active = activeSession?.id === s.id;
              return (
                <div
                  key={s.id}
                  onClick={() => handleSelectSession(s.id)}
                  className="group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{s.title}</div>
                    <div className="text-[11px] opacity-70">{s.message_count} messages</div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSession(s.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 hover:text-rose-400 p-1 cursor-pointer transition-opacity"
                    aria-label="Delete chat session"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Panel */}
      <section className="surface-card flex flex-col overflow-hidden max-h-[calc(100vh-145px)]">
        {/* Document scope bar */}
        <div
          className="px-4 py-3 border-b flex items-center gap-2 overflow-x-auto"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="text-[11px] font-semibold uppercase tracking-wide shrink-0 mr-1" style={{ color: 'var(--text-muted)' }}>
            Sources:
          </span>
          <button
            onClick={() => setScopedDocIds([])}
            className="px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 cursor-pointer transition-colors"
            style={{
              backgroundColor: scopedDocIds.length === 0 ? 'var(--accent-soft)' : 'var(--bg-surface-elevated)',
              color: scopedDocIds.length === 0 ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            All documents ({docs.length})
          </button>
          {docs.map((doc) => {
            const selected = scopedDocIds.includes(doc.id);
            return (
              <button
                key={doc.id}
                onClick={() => toggleDocScope(doc.id)}
                className="px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors max-w-[200px]"
                style={{
                  backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface-elevated)',
                  color: selected ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <FileText className="w-3 h-3 shrink-0" />
                <span className="truncate">{doc.title}</span>
              </button>
            );
          })}
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {!activeSession || activeSession.messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-8">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Sparkles className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                Ask anything about your study materials
              </h2>
              <p className="text-sm mt-1.5" style={{ color: 'var(--text-muted)' }}>
                StudyFlow retrieves the most relevant pages or slides from your selected documents and answers with inline citations.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-6 w-full">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => sendText(prompt)}
                    className="surface-subtle p-3 text-left text-xs hover:border-[var(--accent)] transition-colors cursor-pointer leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeSession.messages.map((msg) => {
              const isUser = msg.role === 'user';
              const showCites = expandedCitations[msg.id] ?? true;
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'} animate-fade-in`}
                >
                  <div
                    className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                      isUser ? '' : 'border'
                    }`}
                    style={{
                      backgroundColor: isUser ? 'var(--accent)' : 'var(--bg-surface-elevated)',
                      color: isUser ? '#052218' : 'var(--text-primary)',
                      borderColor: isUser ? 'transparent' : 'var(--border-subtle)',
                    }}
                  >
                    {isUser ? (
                      <p className="text-sm font-medium whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <div>
                        <MarkdownView content={msg.content} />
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                            <button
                              onClick={() =>
                                setExpandedCitations((prev) => ({ ...prev, [msg.id]: !showCites }))
                              }
                              className="flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
                              style={{ color: 'var(--accent-text)' }}
                            >
                              <span>Sources cited ({msg.citations.length})</span>
                              {showCites ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                            {showCites && (
                              <div className="mt-2 space-y-1.5">
                                {msg.citations.map((c, idx) => (
                                  <div
                                    key={idx}
                                    className="px-3 py-2 rounded-lg text-[11px]"
                                    style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                                  >
                                    <div className="font-semibold flex items-center justify-between gap-2" style={{ color: 'var(--text-primary)' }}>
                                      <span>
                                        Source {idx + 1}: {c.document_title}
                                      </span>
                                      <span className="font-mono text-[10px]" style={{ color: 'var(--accent-text)' }}>
                                        {c.page_label}
                                      </span>
                                    </div>
                                    <p className="mt-1 line-clamp-2 opacity-85">{c.excerpt}</p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                        <div className="mt-2 text-[10px] font-mono uppercase opacity-50">
                          via {msg.provider}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {sending && (
            <div className="flex justify-start">
              <div className="surface-subtle px-4 py-3 text-xs flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--accent)' }} />
                Searching documents and drafting answer...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input bar */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t flex items-center gap-2.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <input
            id="chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              docs.length > 0
                ? 'Ask a question based on your uploaded documents...'
                : 'Upload a document first, or ask a study question...'
            }
            disabled={sending}
            className="input-field flex-1"
          />
          <button
            id="chat-send-btn"
            type="submit"
            disabled={sending || !input.trim()}
            className="btn-primary py-2.5! px-4!"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>
    </div>
  );
}
