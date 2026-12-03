'use client';
import { useState } from 'react';
import { Check, CheckCircle2, Copy, Play, RotateCcw, Terminal, XCircle, Code2, ListChecks } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { CodeEditor } from './code-editor';
import { executeCode, runTestCases, type RunResult, type TestCase, type TestCaseResult } from './code-runner';
import { getLanguage, SUPPORTED_LANGUAGES } from './languages';

export function CodeStudio({
  code,
  onChange,
  language = 'python',
  onLanguageChange,
  starterCode,
  testCases = [],
  readOnly = false,
  className = '',
}: {
  code: string;
  onChange: (val: string) => void;
  language?: string;
  onLanguageChange?: (lang: string) => void;
  starterCode?: string;
  testCases?: TestCase[];
  readOnly?: boolean;
  className?: string;
}) {
  const [activeTab, setActiveTab] = useState<'output' | 'input' | 'tests'>('output');
  const [stdin, setStdin] = useState('');
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [testResults, setTestResults] = useState<TestCaseResult[] | null>(null);
  const [copied, setCopied] = useState(false);

  const langDef = getLanguage(language);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  const onReset = () => {
    if (!starterCode && !langDef.boilerplate) return;
    if (window.confirm('Reset code to initial template? Your current changes will be lost.')) {
      onChange(starterCode || langDef.boilerplate);
    }
  };

  const handleRun = async () => {
    setRunning(true);
    setActiveTab('output');
    try {
      const res = await executeCode(code, language, stdin);
      setRunResult(res);
    } catch (e: any) {
      setRunResult({ stdout: '', stderr: e.message || 'Execution failed', executionTimeMs: 0, error: e.message });
    } finally {
      setRunning(false);
    }
  };

  const handleRunTests = async () => {
    if (!testCases.length) return;
    setRunning(true);
    setActiveTab('tests');
    try {
      const res = await runTestCases(code, language, testCases);
      setTestResults(res);
    } catch (e: any) {
      // Fallback
    } finally {
      setRunning(false);
    }
  };

  const passedCount = testResults?.filter((t) => t.passed).length ?? 0;

  return (
    <div className={`flex flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-md ${className}`}>
      {/* Studio Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-brand-400 font-semibold text-xs tracking-wide">
            <Code2 className="h-4 w-4" aria-hidden />
            <span>EduOrbit Code Studio</span>
          </div>

          {onLanguageChange && !readOnly ? (
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              aria-label="Programming Language"
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 focus:border-brand-500 focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          ) : (
            <Badge tone="brand">{langDef.name}</Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(starterCode || langDef.boilerplate) && !readOnly && (
            <Button
              size="sm"
              variant="ghost"
              onClick={onReset}
              className="h-7 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              title="Reset code to original template"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              <span>Reset</span>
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

          {testCases.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              loading={running && activeTab === 'tests'}
              onClick={handleRunTests}
              className="h-7 text-xs border-indigo-700 bg-indigo-950/60 text-indigo-300 hover:bg-indigo-900/60"
            >
              <ListChecks className="h-3.5 w-3.5" aria-hidden />
              <span>Run Tests ({testCases.length})</span>
            </Button>
          )}

          <Button
            size="sm"
            loading={running && activeTab === 'output'}
            onClick={handleRun}
            className="h-7 text-xs bg-emerald-600 font-semibold text-white hover:bg-emerald-500"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
            <span>Run Code</span>
          </Button>
        </div>
      </div>

      {/* Code Editor */}
      <CodeEditor
        value={code}
        onChange={onChange}
        disabled={readOnly}
        minHeight="320px"
        maxHeight="520px"
        placeholder={`Write your ${langDef.name} code here...`}
      />

      {/* Terminal / Runner Panel */}
      <div className="border-t border-slate-800 bg-slate-900/70">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-1.5 text-xs">
          <div className="flex items-center gap-1 font-medium">
            <button
              onClick={() => setActiveTab('output')}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1 ${
                activeTab === 'output' ? 'bg-slate-800 text-slate-100 font-semibold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              Console Output
            </button>
            <button
              onClick={() => setActiveTab('input')}
              className={`rounded px-2.5 py-1 ${
                activeTab === 'input' ? 'bg-slate-800 text-slate-100 font-semibold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Custom Input (stdin)
            </button>
            {testCases.length > 0 && (
              <button
                onClick={() => setActiveTab('tests')}
                className={`flex items-center gap-1.5 rounded px-2.5 py-1 ${
                  activeTab === 'tests' ? 'bg-slate-800 text-slate-100 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Test Results
                {testResults && (
                  <span
                    className={`ml-1 rounded px-1.5 py-0.2 text-[10px] ${
                      passedCount === testCases.length
                        ? 'bg-emerald-900/80 text-emerald-300'
                        : 'bg-rose-900/80 text-rose-300'
                    }`}
                  >
                    {passedCount}/{testCases.length}
                  </span>
                )}
              </button>
            )}
          </div>

          {runResult && activeTab === 'output' && (
            <span className="font-mono text-[11px] text-slate-400">
              {runResult.executionTimeMs} ms
            </span>
          )}
        </div>

        {/* Tab Body */}
        <div className="p-3 text-xs font-mono">
          {activeTab === 'output' && (
            <div>
              {runResult ? (
                <>
                  {runResult.stdout && (
                    <pre className="whitespace-pre-wrap font-mono text-emerald-400">
                      {runResult.stdout}
                    </pre>
                  )}
                  {runResult.stderr && (
                    <pre className="mt-1 whitespace-pre-wrap font-mono text-rose-400">
                      {runResult.stderr}
                    </pre>
                  )}
                  {!runResult.stdout && !runResult.stderr && (
                    <span className="italic text-slate-500">Program finished with no output.</span>
                  )}
                </>
              ) : (
                <div className="py-2 text-slate-500 italic">
                  Click <span className="font-semibold text-slate-400">"Run Code"</span> to execute your solution in the browser.
                </div>
              )}
            </div>
          )}

          {activeTab === 'input' && (
            <div>
              <p className="mb-1 text-[11px] text-slate-400">
                Provide custom standard input (passed to <code className="text-slate-300">input()</code> or <code className="text-slate-300">readline()</code>):
              </p>
              <textarea
                value={stdin}
                onChange={(e) => setStdin(e.target.value)}
                placeholder="Enter input lines here..."
                rows={3}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-brand-500 focus:outline-none"
              />
            </div>
          )}

          {activeTab === 'tests' && (
            <div className="space-y-2">
              {!testResults ? (
                <div className="py-2 text-slate-500 italic">
                  Click <span className="font-semibold text-slate-400">"Run Tests"</span> to evaluate your code against the sample test cases.
                </div>
              ) : (
                testResults.map((tr) => (
                  <div
                    key={tr.index}
                    className={`rounded-lg border p-2.5 ${
                      tr.passed
                        ? 'border-emerald-800/80 bg-emerald-950/20'
                        : 'border-rose-800/80 bg-rose-950/20'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 font-semibold">
                        {tr.passed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-400" />
                        )}
                        <span className={tr.passed ? 'text-emerald-300' : 'text-rose-300'}>
                          Test Case #{tr.index} {tr.passed ? 'Passed' : 'Failed'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">{tr.executionTimeMs} ms</span>
                    </div>

                    <div className="mt-2 grid gap-2 sm:grid-cols-3 text-[11px]">
                      <div>
                        <span className="text-slate-400">Input:</span>
                        <pre className="mt-0.5 rounded bg-slate-950 p-1.5 text-slate-300">
                          {tr.input || '(none)'}
                        </pre>
                      </div>
                      <div>
                        <span className="text-slate-400">Expected:</span>
                        <pre className="mt-0.5 rounded bg-slate-950 p-1.5 text-emerald-400">
                          {tr.expected}
                        </pre>
                      </div>
                      <div>
                        <span className="text-slate-400">Actual Output:</span>
                        <pre
                          className={`mt-0.5 rounded bg-slate-950 p-1.5 ${
                            tr.passed ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {tr.actual || '(no output)'}
                        </pre>
                      </div>
                    </div>

                    {tr.error && (
                      <p className="mt-1.5 text-[11px] text-rose-400">
                        Error: {tr.error}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

