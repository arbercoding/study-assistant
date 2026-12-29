import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  BookOpenCheck,
  FileText,
  Layers,
  MessageSquareText,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import type { StudyDocument, StudyDocumentDetail } from '../types';
import { formatDateShort, formatFileSize } from '../lib/utils';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { EmptyState } from '../components/EmptyState';

interface DocumentsPageProps {
  onChatWithDoc: (docId: number) => void;
  onGenerateQuizForDoc: (docId: number) => void;
  onGenerateFlashcardsForDoc: (docId: number) => void;
}

const FILE_BADGE_COLORS: Record<string, { bg: string; fg: string }> = {
  pdf: { bg: 'var(--rose-soft)', fg: 'var(--rose)' },
  docx: { bg: 'var(--sky-soft)', fg: 'var(--sky)' },
  pptx: { bg: 'var(--amber-soft)', fg: 'var(--amber)' },
};

export function DocumentsPage({
  onChatWithDoc,
  onGenerateQuizForDoc,
  onGenerateFlashcardsForDoc,
}: DocumentsPageProps) {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [docs, setDocs] = useState<StudyDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [fileFilter, setFileFilter] = useState<'all' | 'pdf' | 'docx' | 'pptx'>('all');

  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadSubject, setUploadSubject] = useState('General');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);

  const [detailDoc, setDetailDoc] = useState<StudyDocumentDetail | null>(null);
  const [detailTab, setDetailTab] = useState<'summary' | 'takeaways' | 'text'>('summary');
  const [resummarizing, setResummarizing] = useState(false);

  const loadDocs = async () => {
    try {
      const data = await api.listDocuments({
        search: search.trim() || undefined,
        file_type: fileFilter,
      });
      setDocs(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load documents.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocs();
  }, [fileFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadDocs();
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const validateAndStageFile = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['pdf', 'docx', 'pptx'].includes(ext)) {
      notify('Please upload a PDF (.pdf), Word (.docx), or PowerPoint (.pptx) file.', 'error');
      return;
    }
    setSelectedFile(file);
    setUploadTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
    setUploadModalOpen(true);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) validateAndStageFile(f);
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile) return;
    setUploading(true);
    try {
      const created = await api.uploadDocument(
        selectedFile,
        uploadTitle.trim() || undefined,
        uploadSubject.trim() || 'General',
      );
      notify(`Uploaded & summarized "${created.title}"!`, 'success');
      setUploadModalOpen(false);
      setSelectedFile(null);
      setUploadTitle('');
      await loadDocs();
      setDetailDoc(created);
      setDetailTab('summary');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const openDetail = async (id: number) => {
    try {
      const full = await api.getDocument(id);
      setDetailDoc(full);
      setDetailTab('summary');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open document.', 'error');
    }
  };

  const handleResummarize = async () => {
    if (!detailDoc) return;
    setResummarizing(true);
    try {
      const updated = await api.regenerateSummary(detailDoc.id);
      setDetailDoc(updated);
      notify('Summary regenerated!', 'success');
      loadDocs();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to regenerate summary.', 'error');
    } finally {
      setResummarizing(false);
    }
  };

  const handleDelete = async (doc: StudyDocument) => {
    try {
      await api.deleteDocument(doc.id);
      notify(`Deleted "${doc.title}".`, 'info');
      if (detailDoc?.id === doc.id) setDetailDoc(null);
      loadDocs();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete document.', 'error');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Drag-and-drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className="surface-card p-6 sm:p-8 border-2 border-dashed transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-between gap-4"
        style={{
          borderColor: dragActive ? 'var(--accent)' : 'var(--border-strong)',
          backgroundColor: dragActive ? 'var(--accent-soft)' : 'var(--bg-surface)',
        }}
      >
        <input
          ref={fileInputRef}
          id="doc-file-input"
          type="file"
          accept=".pdf,.docx,.pptx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) validateAndStageFile(f);
            e.target.value = '';
          }}
        />
        <div className="flex items-center gap-4 text-center sm:text-left flex-col sm:flex-row">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Upload className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Drop your PDF, Word (.docx), or PowerPoint (.pptx) file here
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Automatic text extraction, chunking for cited AI chat, executive summary, and topic tagging (max 25 MB).
            </p>
          </div>
        </div>
        <button type="button" className="btn-primary shrink-0">
          Choose file
        </button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents, subjects, summaries..."
            className="input-field pl-9!"
          />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {(['all', 'pdf', 'docx', 'pptx'] as const).map((ft) => (
            <button
              key={ft}
              onClick={() => setFileFilter(ft)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium uppercase cursor-pointer transition-colors"
              style={{
                backgroundColor: fileFilter === ft ? 'var(--accent-soft)' : 'var(--bg-surface)',
                color: fileFilter === ft ? 'var(--accent-text)' : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {ft === 'all' ? 'All Files' : ft}
            </button>
          ))}
        </div>
      </div>

      {/* Document Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-52 surface-card" />
          ))}
        </div>
      ) : docs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents found"
          description="Upload lecture slides, textbook chapters, or study guides to get instant summaries, grounded AI chat, quizzes, and flashcards."
          action={
            <button onClick={() => fileInputRef.current?.click()} className="btn-primary">
              <Upload className="w-4 h-4" />
              <span>Upload your first document</span>
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {docs.map((doc) => {
            const badge = FILE_BADGE_COLORS[doc.file_type] || FILE_BADGE_COLORS.pdf;
            return (
              <article
                key={doc.id}
                className="surface-card p-5 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="px-2 py-1 rounded-lg text-[10px] font-bold uppercase font-mono shrink-0"
                        style={{ backgroundColor: badge.bg, color: badge.fg }}
                      >
                        {doc.file_type}
                      </span>
                      <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                        {doc.subject}
                      </span>
                    </div>
                    <button
                      onClick={() => handleDelete(doc)}
                      className="btn-ghost p-1! text-rose-400 hover:bg-rose-500/10!"
                      title="Delete document"
                      aria-label={`Delete ${doc.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    onClick={() => openDetail(doc.id)}
                    className="text-left w-full mt-3 cursor-pointer group"
                  >
                    <h3
                      className="text-base font-semibold leading-snug line-clamp-2 group-hover:underline"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {doc.title}
                    </h3>
                    <p className="text-xs mt-2 line-clamp-3 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {doc.summary || 'No summary generated yet.'}
                    </p>
                  </button>

                  {doc.topics.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {doc.topics.slice(0, 3).map((topic) => (
                        <span
                          key={topic}
                          className="text-[11px] px-2 py-0.5 rounded-md"
                          style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--text-muted)' }}
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t space-y-3" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span>
                      {doc.page_count} {doc.file_type === 'pptx' ? 'slides' : 'pages'} · {formatFileSize(doc.file_size)}
                    </span>
                    <span>{formatDateShort(doc.created_at)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button onClick={() => onChatWithDoc(doc.id)} className="btn-secondary py-1.5! px-2! text-xs">
                      <MessageSquareText className="w-3.5 h-3.5" />
                      <span>Chat</span>
                    </button>
                    <button onClick={() => onGenerateQuizForDoc(doc.id)} className="btn-secondary py-1.5! px-2! text-xs">
                      <BookOpenCheck className="w-3.5 h-3.5" />
                      <span>Quiz</span>
                    </button>
                    <button
                      onClick={() => onGenerateFlashcardsForDoc(doc.id)}
                      className="btn-secondary py-1.5! px-2! text-xs"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Cards</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Upload Confirmation Modal */}
      <Modal
        open={uploadModalOpen}
        onClose={() => !uploading && setUploadModalOpen(false)}
        title="Upload & Summarize Document"
        subtitle={selectedFile ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})` : undefined}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Document Title
            </label>
            <input
              id="upload-title-input"
              type="text"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              className="input-field"
              placeholder="e.g. Microeconomics Lecture 4"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Subject / Course
            </label>
            <input
              id="upload-subject-input"
              type="text"
              value={uploadSubject}
              onChange={(e) => setUploadSubject(e.target.value)}
              className="input-field"
              placeholder="e.g. Economics, Biology, Machine Learning"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setUploadModalOpen(false)} disabled={uploading} className="btn-secondary">
              Cancel
            </button>
            <button id="upload-confirm-btn" onClick={handleUploadSubmit} disabled={uploading} className="btn-primary">
              <Sparkles className="w-4 h-4" />
              <span>{uploading ? 'Parsing & Summarizing...' : 'Upload & Summarize'}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Document Detail Modal */}
      <Modal
        open={Boolean(detailDoc)}
        onClose={() => setDetailDoc(null)}
        title={detailDoc?.title || ''}
        subtitle={
          detailDoc
            ? `${detailDoc.subject} · ${detailDoc.original_filename} · ${detailDoc.word_count.toLocaleString()} words`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {detailDoc && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
                {([
                  ['summary', 'AI Summary'],
                  ['takeaways', `Takeaways (${detailDoc.key_takeaways.length})`],
                  ['text', 'Extracted Text'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setDetailTab(key)}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                    style={{
                      backgroundColor: detailTab === key ? 'var(--bg-surface)' : 'transparent',
                      color: detailTab === key ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button onClick={handleResummarize} disabled={resummarizing} className="btn-secondary text-xs py-1.5!">
                <RefreshCw className={`w-3.5 h-3.5 ${resummarizing ? 'animate-spin' : ''}`} />
                <span>Re-summarize</span>
              </button>
            </div>

            {detailTab === 'summary' && (
              <div className="space-y-4">
                <div className="surface-subtle p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--accent)' }}>
                    Executive Summary
                  </h4>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color: 'var(--text-primary)' }}>
                    {detailDoc.summary}
                  </p>
                </div>
                {detailDoc.topics.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>
                      Extracted Topics
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {detailDoc.topics.map((t) => (
                        <span
                          key={t}
                          className="text-xs px-2.5 py-1 rounded-lg font-medium"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'takeaways' && (
              <ul className="space-y-2.5">
                {detailDoc.key_takeaways.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    No takeaways extracted yet.
                  </p>
                ) : (
                  detailDoc.key_takeaways.map((pt, i) => (
                    <li key={i} className="surface-subtle p-3.5 flex items-start gap-3 text-sm">
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                      >
                        {i + 1}
                      </span>
                      <span style={{ color: 'var(--text-primary)' }} className="leading-relaxed">
                        {pt}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            )}

            {detailTab === 'text' && (
              <pre
                className="surface-subtle p-4 text-xs font-mono whitespace-pre-wrap max-h-96 overflow-y-auto leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {detailDoc.raw_text || 'No text extracted.'}
              </pre>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                onClick={() => {
                  const id = detailDoc.id;
                  setDetailDoc(null);
                  onGenerateFlashcardsForDoc(id);
                }}
                className="btn-secondary"
              >
                <Layers className="w-4 h-4" />
                <span>Create Flashcards</span>
              </button>
              <button
                onClick={() => {
                  const id = detailDoc.id;
                  setDetailDoc(null);
                  onGenerateQuizForDoc(id);
                }}
                className="btn-secondary"
              >
                <BookOpenCheck className="w-4 h-4" />
                <span>Generate Quiz</span>
              </button>
              <button
                onClick={() => {
                  const id = detailDoc.id;
                  setDetailDoc(null);
                  onChatWithDoc(id);
                }}
                className="btn-primary"
              >
                <MessageSquareText className="w-4 h-4" />
                <span>Ask AI Tutor</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
