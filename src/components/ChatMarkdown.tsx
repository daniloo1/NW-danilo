import React from 'react';

/**
 * Lightweight, zero-dependency Markdown renderer tailored for AI Portfolio Coach responses.
 * Renders headings (###), bold (**text**), inline code (`code`), bullet/numbered lists, and horizontal rules (---).
 */
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-100 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function ChatMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? 'ol' : 'ul';
    blocks.push(
      <Tag
        key={`list-${keyPrefix}`}
        className={`space-y-1 pl-4 ${isOrdered ? 'list-decimal' : 'list-disc'} marker:text-zinc-500`}
      >
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed text-zinc-200">
            {renderInline(item.text)}
          </li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();

    if (!line) {
      flushList(i);
      return;
    }

    if (/^[-*_]{3,}$/.test(line)) {
      flushList(i);
      blocks.push(<hr key={`hr-${i}`} className="border-white/[0.08] my-2" />);
      return;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushList(i);
      blocks.push(
        <div key={`h-${i}`} className="font-semibold text-white text-xs sm:text-sm pt-1.5">
          {renderInline(headingMatch[2])}
        </div>,
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList(i);
      listItems.push({ ordered: false, text: bulletMatch[1] });
      return;
    }

    const numMatch = line.match(/^\d+\.\s+(.+)$/);
    if (numMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList(i);
      listItems.push({ ordered: true, text: numMatch[1] });
      return;
    }

    flushList(i);
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed text-zinc-200">
        {renderInline(line)}
      </p>,
    );
  });

  flushList(lines.length);

  return <div className="space-y-2">{blocks}</div>;
}
