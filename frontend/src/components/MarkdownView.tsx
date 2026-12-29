import { Fragment } from 'react';

interface MarkdownViewProps {
  content: string;
  className?: string;
}

function renderInline(text: string) {
  // Parse **bold**, *italic*, `code`, and [Source N] badges safely without dangerouslySetInnerHTML
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[Source\s+\d+\])/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold" style={{ color: 'var(--text-primary)' }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded text-[0.82em] font-mono"
          style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--accent-text)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic opacity-90">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (/^\[Source\s+\d+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="inline-flex items-center px-1.5 py-0.2 mx-0.5 rounded text-[11px] font-medium font-mono align-middle"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
        >
          {part.slice(1, -1)}
        </span>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function MarkdownView({ content, className = '' }: MarkdownViewProps) {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`ul-${keyBase}`} className="list-disc pl-5 space-y-1.5 my-2">
          {listItems.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }
    if (line.startsWith('### ')) {
      flushList(idx);
      elements.push(
        <h4 key={idx} className="text-sm font-semibold mt-3 mb-1" style={{ color: 'var(--text-primary)' }}>
          {renderInline(line.slice(4))}
        </h4>
      );
      return;
    }
    if (line.startsWith('## ')) {
      flushList(idx);
      elements.push(
        <h3 key={idx} className="text-base font-semibold mt-3 mb-1.5" style={{ color: 'var(--text-primary)' }}>
          {renderInline(line.slice(3))}
        </h3>
      );
      return;
    }
    if (/^[-*•]\s+/.test(line)) {
      listItems.push(line.replace(/^[-*•]\s+/, ''));
      return;
    }
    if (/^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^\d+\.\s+/, ''));
      return;
    }
    flushList(idx);
    elements.push(
      <p key={idx} className="leading-relaxed my-1.5">
        {renderInline(line)}
      </p>
    );
  });
  flushList(lines.length);

  return (
    <div className={`text-sm ${className}`} style={{ color: 'var(--text-secondary)' }}>
      {elements}
    </div>
  );
}
