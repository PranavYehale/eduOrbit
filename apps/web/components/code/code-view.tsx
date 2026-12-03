'use client';
import { useState } from 'react';
import { Check, Copy, Play, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { executeCode, type RunResult } from './code-runner';
import { getLanguage } from './languages';

export function CodeView({
  code,
  language = 'python',
  title,
  showRun = false,
  className,
}: {
  code: string;
  language?: string;
  title?: string;
  showRun?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);

  const langDef = getLanguage(language);
  const lines = (code || '').split('\n');

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const onRun = async () => {
    setRunning(true);
    try {
      const res = await executeCode(code, language);
      setResult(res);
    } catch (e: any) {
      setResult({ stdout: '', stderr: e.message, executionTimeMs: 0, error: e.message });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className={`overflow-hidden rounded-xl border border-slate-700 bg-slate-950 text-slate-100 shadow-sm ${className ?? ''}`}>
      <div className="flex flex-wrap items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 py-2 text-xs">
        <div className="flex items-center gap-2">
          <Terminal className="h-3.5 w-3.5 text-brand-400" aria-hidden />
          <span className="font-semibold text-slate-200">{title ?? `${langDef.name} (${lines.length} lines)`}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-400">.{langDef.extension}</span>
        </div>
        <div className="flex items-center gap-2">
          {showRun && (
            <Button
              size="sm"
              variant="ghost"
              loading={running}
              onClick={onRun}
              className="h-7 text-xs text-emerald-400 hover:bg-emerald-950/40 hover:text-emerald-300"
            >
              <Play className="h-3.5 w-3.5" aria-hidden />
              Run in browser
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={onCopy}
            className="h-7 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden />
                <span>Copy</span>
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto p-4 text-xs font-mono leading-relaxed">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-slate-900/50">
                <td className="w-10 select-none pr-4 text-right text-slate-600 font-mono text-[11px]">{idx + 1}</td>
                <td className="whitespace-pre font-mono text-slate-200">{highlightLine(line, langDef.id)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {result && (
        <div className="border-t border-slate-800 bg-slate-900/60 p-3 text-xs font-mono">
          <div className="mb-1 flex items-center justify-between text-slate-400">
            <span>Execution Output</span>
            <span>{result.executionTimeMs} ms</span>
          </div>
          {result.stdout && <pre className="whitespace-pre-wrap text-emerald-400">{result.stdout}</pre>}
          {result.stderr && <pre className="mt-1 whitespace-pre-wrap text-rose-400">{result.stderr}</pre>}
        </div>
      )}
    </div>
  );
}

function highlightLine(line: string, lang: string): React.ReactNode {
  if (!line) return ' ';

  // Handle comments
  if (line.trim().startsWith('#') || line.trim().startsWith('//') || line.trim().startsWith('--')) {
    return <span className="text-slate-500 italic">{line}</span>;
  }

  // Tokenize keywords, strings, numbers, functions
  const parts: React.ReactNode[] = [];
  const regex =
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^\`]*`|\b(?:def|return|function|const|let|var|if|else|for|while|import|from|class|public|private|static|void|int|float|bool|true|false|None|null|undefined|print|console|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|GROUP|ORDER|BY|LIMIT)\b|\b\d+(?:\.\d+)?\b)/g;

  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) {
      parts.push(<span key={match.index} className="text-emerald-300">{token}</span>);
    } else if (/^\d+(?:\.\d+)?$/.test(token)) {
      parts.push(<span key={match.index} className="text-amber-300">{token}</span>);
    } else {
      parts.push(<span key={match.index} className="text-purple-300 font-semibold">{token}</span>);
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < line.length) {
    parts.push(line.slice(lastIdx));
  }

  return parts.length ? parts : line;
}

