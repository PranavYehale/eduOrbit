'use client';
import { useRef, useEffect, useState } from 'react';

export function CodeEditor({
  value,
  onChange,
  disabled = false,
  minHeight = '300px',
  maxHeight = '650px',
  placeholder = 'Write your code here...',
  className = '',
}: {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  minHeight?: string;
  maxHeight?: string;
  placeholder?: string;
  className?: string;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const [lineCount, setLineCount] = useState(1);

  useEffect(() => {
    const lines = (value || '').split('\n').length;
    setLineCount(Math.max(1, lines));
  }, [value]);

  const handleScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled) return;
    const target = e.currentTarget;
    const { selectionStart, selectionEnd } = target;

    // Handle Tab and Shift+Tab
    if (e.key === 'Tab') {
      e.preventDefault();
      const tabStr = '  ';

      if (!e.shiftKey) {
        // Simple insert 2 spaces
        const next = value.substring(0, selectionStart) + tabStr + value.substring(selectionEnd);
        onChange(next);
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = selectionStart + tabStr.length;
            textareaRef.current.selectionEnd = selectionStart + tabStr.length;
          }
        }, 0);
      } else {
        // Shift+Tab: unindent current line
        const before = value.substring(0, selectionStart);
        const lastNewline = before.lastIndexOf('\n');
        const lineStart = lastNewline === -1 ? 0 : lastNewline + 1;
        const lineText = value.substring(lineStart, selectionStart);

        if (lineText.startsWith('  ')) {
          const next = value.substring(0, lineStart) + value.substring(lineStart + 2);
          onChange(next);
          setTimeout(() => {
            if (textareaRef.current) {
              const newPos = Math.max(lineStart, selectionStart - 2);
              textareaRef.current.selectionStart = newPos;
              textareaRef.current.selectionEnd = newPos;
            }
          }, 0);
        }
      }
      return;
    }

    // Auto-indent on Enter
    if (e.key === 'Enter') {
      e.preventDefault();
      const before = value.substring(0, selectionStart);
      const after = value.substring(selectionEnd);
      const lastNewline = before.lastIndexOf('\n');
      const curLine = lastNewline === -1 ? before : before.substring(lastNewline + 1);

      // Find leading whitespace
      const match = curLine.match(/^(\s*)/);
      let indent = match ? match[1] : '';

      // If line ends with ':' or '{', increase indent
      if (curLine.trimEnd().endsWith(':') || curLine.trimEnd().endsWith('{')) {
        indent += '  ';
      }

      const next = before + '\n' + indent + after;
      onChange(next);
      setTimeout(() => {
        if (textareaRef.current) {
          const newPos = selectionStart + 1 + indent.length;
          textareaRef.current.selectionStart = newPos;
          textareaRef.current.selectionEnd = newPos;
        }
      }, 0);
      return;
    }

    // Auto-close brackets and quotes
    const pairs: Record<string, string> = {
      '(': ')',
      '[': ']',
      '{': '}',
      '"': '"',
      "'": "'",
      '`': '`',
    };

    if (pairs[e.key] && selectionStart === selectionEnd) {
      e.preventDefault();
      const closeChar = pairs[e.key];
      const next = value.substring(0, selectionStart) + e.key + closeChar + value.substring(selectionEnd);
      onChange(next);
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = selectionStart + 1;
          textareaRef.current.selectionEnd = selectionStart + 1;
        }
      }, 0);
      return;
    }

    // If typing closing bracket right before existing closing bracket, skip ahead
    if (['}', ']', ')', '"', "'", '`'].includes(e.key)) {
      if (value[selectionStart] === e.key) {
        e.preventDefault();
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = selectionStart + 1;
            textareaRef.current.selectionEnd = selectionStart + 1;
          }
        }, 0);
        return;
      }
    }
  };

  return (
    <div
      className={`relative flex overflow-hidden rounded-xl border border-slate-700 bg-slate-950 font-mono text-xs shadow-inner focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/25 ${className}`}
      style={{ minHeight, maxHeight }}
    >
      {/* Line numbers gutter */}
      <div
        ref={gutterRef}
        aria-hidden
        className="select-none overflow-hidden bg-slate-900/80 px-3 py-3.5 text-right font-mono text-slate-500 border-r border-slate-800"
      >
        {Array.from({ length: lineCount }).map((_, i) => (
          <div key={i} className="leading-6">
            {i + 1}
          </div>
        ))}
      </div>

      {/* Editor textarea */}
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onScroll={handleScroll}
        disabled={disabled}
        placeholder={placeholder}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        className="flex-1 resize-none bg-transparent p-3.5 font-mono text-xs leading-6 text-slate-100 placeholder:text-slate-600 focus:outline-none"
      />
    </div>
  );
}

