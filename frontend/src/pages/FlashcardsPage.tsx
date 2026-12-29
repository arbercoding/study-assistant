import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  HelpCircle,
  Layers,
  Play,
  Plus,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { FlashcardDeckDetail, FlashcardDeckSummary, StudyDocument } from '../types';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { EmptyState } from '../components/EmptyState';

interface FlashcardsPageProps {
  initialDocId?: number | null;
  onClearInitialDoc?: () => void;
}

const MASTERY_LABELS = ['New', 'Learning', 'Familiar', 'Mastered'];

export function FlashcardsPage({ initialDocId, onClearInitialDoc }: FlashcardsPageProps) {
  const { notify } = useToast();

  const [decks, setDecks] = useState<FlashcardDeckSummary[]>([]);
  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [loading, setLoading] = useState(true);

  const [genOpen, setGenOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<number | ''>('');
  const [deckTitle, setDeckTitle] = useState('');
  const [deckSubject, setDeckSubject] = useState('General');
  const [numCards, setNumCards] = useState(8);
  const [working, setWorking] = useState(false);

  const [activeDeck, setActiveDeck] = useState<FlashcardDeckDetail | null>(null);
  const [studyMode, setStudyMode] = useState(false);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const [addCardOpen, setAddCardOpen] = useState(false);
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');
  const [newHint, setNewHint] = useState('');

  const loadDecks = async () => {
    try {
      const [dList, docList] = await Promise.all([api.listDecks(), api.listDocuments()]);
      setDecks(dList);
      setDocs(docList);
      if (initialDocId && docList.some((d) => d.id === initialDocId)) {
        setSelectedDocId(initialDocId);
        setGenOpen(true);
        onClearInitialDoc?.();
      } else if (!selectedDocId && docList.length > 0) {
        setSelectedDocId(docList[0].id);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load flashcards.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDecks();
  }, [initialDocId]);

  useEffect(() => {
    if (!studyMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studyMode]);

  const handleGenerateDeck = async () => {
    if (!selectedDocId) return;
    setWorking(true);
    try {
      const created = await api.generateDeck({
        document_id: Number(selectedDocId),
        title: deckTitle.trim() || undefined,
        num_cards: numCards,
      });
      notify(`Created deck with ${created.cards.length} flashcards!`, 'success');
      setGenOpen(false);
      setDeckTitle('');
      setActiveDeck(created);
      setStudyMode(true);
      setCardIdx(0);
      setFlipped(false);
      setShowHint(false);
      loadDecks();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Generation failed.', 'error');
    } finally {
      setWorking(false);
    }
  };

  const handleCreateManualDeck = async () => {
    if (!deckTitle.trim()) return;
    setWorking(true);
    try {
      const created = await api.createDeck({
        title: deckTitle.trim(),
        subject: deckSubject.trim() || 'General',
      });
      notify('Deck created!', 'success');
      setCreateOpen(false);
      setDeckTitle('');
      setActiveDeck(created);
      setStudyMode(false);
      loadDecks();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create deck.', 'error');
    } finally {
      setWorking(false);
    }
  };

  const openDeck = async (id: number, startStudy = false) => {
    try {
      const detail = await api.getDeck(id);
      setActiveDeck(detail);
      setStudyMode(startStudy && detail.cards.length > 0);
      setCardIdx(0);
      setFlipped(false);
      setShowHint(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open deck.', 'error');
    }
  };

  const handleRate = async (quality: number) => {
    if (!activeDeck) return;
    const card = activeDeck.cards[cardIdx];
    if (!card) return;
    try {
      const updated = await api.reviewCard(card.id, quality);
      const updatedCards = activeDeck.cards.map((c) => (c.id === updated.id ? updated : c));
      setActiveDeck({ ...activeDeck, cards: updatedCards });
      setFlipped(false);
      setShowHint(false);
      if (cardIdx + 1 < updatedCards.length) {
        setCardIdx(cardIdx + 1);
      } else {
        notify('Session complete! Great active recall practice.', 'success');
        setStudyMode(false);
        loadDecks();
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to record review.', 'error');
    }
  };

  const handleAddCard = async () => {
    if (!activeDeck || !newFront.trim() || !newBack.trim()) return;
    try {
      const card = await api.addCard(activeDeck.id, {
        front: newFront.trim(),
        back: newBack.trim(),
        hint: newHint.trim(),
      });
      setActiveDeck({
        ...activeDeck,
        cards: [...activeDeck.cards, card],
        card_count: activeDeck.card_count + 1,
      });
      setNewFront('');
      setNewBack('');
      setNewHint('');
      setAddCardOpen(false);
      notify('Flashcard added!', 'success');
      loadDecks();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add card.', 'error');
    }
  };

  const handleDeleteCard = async (cardId: number) => {
    if (!activeDeck) return;
    try {
      await api.deleteCard(cardId);
      setActiveDeck({
        ...activeDeck,
        cards: activeDeck.cards.filter((c) => c.id !== cardId),
        card_count: Math.max(0, activeDeck.card_count - 1),
      });
      loadDecks();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete card.', 'error');
    }
  };

  const handleDeleteDeck = async (id: number) => {
    try {
      await api.deleteDeck(id);
      if (activeDeck?.id === id) {
        setActiveDeck(null);
        setStudyMode(false);
      }
      notify('Deck deleted.', 'info');
      loadDecks();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete deck.', 'error');
    }
  };

  // --- Interactive Study Session ---
  if (activeDeck && studyMode && activeDeck.cards[cardIdx]) {
    const card = activeDeck.cards[cardIdx];
    const progressPct = Math.round(((cardIdx + 1) / activeDeck.cards.length) * 100);

    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => {
              setStudyMode(false);
              loadDecks();
            }}
            className="btn-ghost"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Exit Study Mode</span>
          </button>
          <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
            Card {cardIdx + 1} / {activeDeck.cards.length}
          </span>
        </div>

        <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
          />
        </div>

        {/* 3D Flip Card */}
        <div className="flashcard-perspective">
          <div
            id="flashcard-flip-surface"
            onClick={() => setFlipped((f) => !f)}
            className={`flashcard-inner cursor-pointer ${flipped ? 'is-flipped' : ''}`}
          >
            {/* Front */}
            <div className="flashcard-face surface-card p-8">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                  Question
                </span>
                <span
                  className="px-2 py-0.5 rounded-md font-medium"
                  style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--text-muted)' }}
                >
                  {MASTERY_LABELS[card.mastery_level] || 'New'}
                </span>
              </div>
              <div className="text-xl sm:text-2xl font-semibold text-center leading-snug my-8" style={{ color: 'var(--text-primary)' }}>
                {card.front}
              </div>
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                {card.hint ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowHint((h) => !h);
                    }}
                    className="flex items-center gap-1 hover:underline cursor-pointer"
                    style={{ color: 'var(--amber)' }}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>{showHint ? card.hint : 'Show hint'}</span>
                  </button>
                ) : (
                  <span />
                )}
                <span className="flex items-center gap-1.5">
                  <RotateCw className="w-3.5 h-3.5" />
                  Tap or press Space to flip
                </span>
              </div>
            </div>

            {/* Back */}
            <div
              className="flashcard-face flashcard-back surface-card p-8"
              style={{ borderColor: 'rgba(16,185,129,0.35)' }}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                  Answer
                </span>
                <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                  Ease {card.ease_factor.toFixed(1)}
                </span>
              </div>
              <div className="text-base sm:text-lg leading-relaxed text-center my-8" style={{ color: 'var(--text-primary)' }}>
                {card.back}
              </div>
              <div className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>
                Rate how well you recalled this card below
              </div>
            </div>
          </div>
        </div>

        {/* SM-2 Rating Buttons */}
        <div className="grid grid-cols-4 gap-2.5">
          {[
            { q: 1, label: 'Again', sub: '10m', color: 'var(--rose)', bg: 'var(--rose-soft)' },
            { q: 3, label: 'Hard', sub: '1d', color: 'var(--amber)', bg: 'var(--amber-soft)' },
            { q: 4, label: 'Good', sub: card.repetitions === 0 ? '1d' : '4d+', color: 'var(--accent-text)', bg: 'var(--accent-soft)' },
            { q: 5, label: 'Easy', sub: '6d+', color: 'var(--sky)', bg: 'var(--sky-soft)' },
          ].map((btn) => (
            <button
              key={btn.label}
              onClick={() => handleRate(btn.q)}
              className="py-3 px-2 rounded-xl text-center cursor-pointer transition-transform hover:-translate-y-0.5 border border-transparent hover:border-[var(--border-strong)]"
              style={{ backgroundColor: btn.bg, color: btn.color }}
            >
              <div className="text-sm font-bold">{btn.label}</div>
              <div className="text-[11px] opacity-80 font-mono mt-0.5">{btn.sub}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // --- Deck Detail View ---
  if (activeDeck) {
    return (
      <div className="space-y-5 animate-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setActiveDeck(null)} className="btn-ghost p-1.5!">
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
            <div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                {activeDeck.title}
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {activeDeck.subject} · {activeDeck.cards.length} cards
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setAddCardOpen(true)} className="btn-secondary">
              <Plus className="w-4 h-4" />
              <span>Add Card</span>
            </button>
            <button
              onClick={() => {
                setCardIdx(0);
                setFlipped(false);
                setStudyMode(true);
              }}
              disabled={activeDeck.cards.length === 0}
              className="btn-primary"
            >
              <Play className="w-4 h-4" />
              <span>Study Deck</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {activeDeck.cards.map((c) => (
            <div key={c.id} className="surface-card p-5 space-y-2.5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded"
                    style={{
                      backgroundColor: c.mastery_level >= 3 ? 'var(--accent-soft)' : 'var(--bg-surface-elevated)',
                      color: c.mastery_level >= 3 ? 'var(--accent-text)' : 'var(--text-muted)',
                    }}
                  >
                    {MASTERY_LABELS[c.mastery_level] || 'New'}
                  </span>
                  <button
                    onClick={() => handleDeleteCard(c.id)}
                    className="btn-ghost p-1! text-rose-400"
                    aria-label="Delete card"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {c.front}
                </div>
                <p className="text-xs mt-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {c.back}
                </p>
              </div>
              {c.hint && (
                <div className="text-[11px] pt-2 border-t" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                  Hint: {c.hint}
                </div>
              )}
            </div>
          ))}
        </div>

        <Modal open={addCardOpen} onClose={() => setAddCardOpen(false)} title="Add Flashcard">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Front (Question or Term)
              </label>
              <textarea
                rows={2}
                value={newFront}
                onChange={(e) => setNewFront(e.target.value)}
                className="input-field"
                placeholder="e.g. What is Gradient Descent?"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Back (Answer)
              </label>
              <textarea
                rows={3}
                value={newBack}
                onChange={(e) => setNewBack(e.target.value)}
                className="input-field"
                placeholder="An iterative optimization algorithm..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Hint (optional)
              </label>
              <input
                type="text"
                value={newHint}
                onChange={(e) => setNewHint(e.target.value)}
                className="input-field"
                placeholder="Memory clue"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setAddCardOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button onClick={handleAddCard} className="btn-primary">
                Add Card
              </button>
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  // --- Decks List View ---
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Active-recall flashcard decks powered by the SM-2 spaced repetition algorithm.
        </p>
        <div className="flex items-center gap-2">
          <button onClick={() => setCreateOpen(true)} className="btn-secondary">
            <Plus className="w-4 h-4" />
            <span>New Deck</span>
          </button>
          <button id="open-gen-deck-btn" onClick={() => setGenOpen(true)} className="btn-primary">
            <Sparkles className="w-4 h-4" />
            <span>Generate with AI</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 surface-card" />
          ))}
        </div>
      ) : decks.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No flashcard decks yet"
          description="Generate a deck automatically from any uploaded document or create one manually."
          action={
            <button onClick={() => setGenOpen(true)} className="btn-primary">
              <Sparkles className="w-4 h-4" />
              <span>Generate AI Flashcards</span>
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {decks.map((d) => {
            const masteryPct = d.card_count > 0 ? Math.round((d.mastered_count / d.card_count) * 100) : 0;
            return (
              <div key={d.id} className="surface-card p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="text-[11px] font-medium px-2 py-0.5 rounded-md"
                      style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--text-secondary)' }}
                    >
                      {d.subject}
                    </span>
                    <button
                      onClick={() => handleDeleteDeck(d.id)}
                      className="btn-ghost p-1! text-rose-400"
                      aria-label={`Delete ${d.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button onClick={() => openDeck(d.id, false)} className="text-left w-full mt-3 cursor-pointer">
                    <h3 className="text-base font-semibold hover:underline" style={{ color: 'var(--text-primary)' }}>
                      {d.title}
                    </h3>
                    <p className="text-xs mt-1 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                      {d.description || `${d.card_count} flashcards`}
                    </p>
                  </button>
                  <div className="mt-4">
                    <div className="flex justify-between text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                      <span>Mastery {masteryPct}%</span>
                      <span>
                        {d.due_count} due · {d.card_count} total
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${masteryPct}%`, backgroundColor: 'var(--accent)' }}
                      />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button onClick={() => openDeck(d.id, false)} className="btn-secondary flex-1 py-1.5! text-xs">
                    Manage
                  </button>
                  <button
                    onClick={() => openDeck(d.id, true)}
                    disabled={d.card_count === 0}
                    className="btn-primary flex-1 py-1.5! text-xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Study</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={genOpen} onClose={() => !working && setGenOpen(false)} title="Generate AI Flashcard Deck">
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Source Document
            </label>
            <select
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Deck Title (optional)
              </label>
              <input
                type="text"
                value={deckTitle}
                onChange={(e) => setDeckTitle(e.target.value)}
                className="input-field"
                placeholder="Auto-named from doc"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Number of Cards
              </label>
              <select
                value={numCards}
                onChange={(e) => setNumCards(Number(e.target.value))}
                className="input-field"
              >
                {[5, 8, 10, 12, 16, 20].map((n) => (
                  <option key={n} value={n}>
                    {n} cards
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setGenOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button onClick={handleGenerateDeck} disabled={working || !selectedDocId} className="btn-primary">
              <Sparkles className="w-4 h-4" />
              <span>{working ? 'Generating...' : 'Generate Deck'}</span>
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Manual Deck">
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Deck Title
            </label>
            <input
              type="text"
              value={deckTitle}
              onChange={(e) => setDeckTitle(e.target.value)}
              className="input-field"
              placeholder="e.g. Organic Chemistry Reactions"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Subject
            </label>
            <input
              type="text"
              value={deckSubject}
              onChange={(e) => setDeckSubject(e.target.value)}
              className="input-field"
              placeholder="Chemistry"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setCreateOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button onClick={handleCreateManualDeck} disabled={working || !deckTitle.trim()} className="btn-primary">
              Create Deck
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
