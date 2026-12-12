import React, { useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import type { TestSuiteResult, UserRole } from '../types.ts';

interface SandboxViewProps {
  role: UserRole;
  files: Array<{ name: string; size: number; content: string }>;
  logs: string[];
  testResult: TestSuiteResult | null;
  running: boolean;
  errorMsg: string | null;
  onRunTests: () => Promise<void>;
  onResetSandbox: () => Promise<void>;
}

export const SandboxView: React.FC<SandboxViewProps> = ({
  role,
  files,
  logs,
  testResult,
  running,
  errorMsg,
  onRunTests,
  onResetSandbox,
}) => {
  const [selectedFile, setSelectedFile] = useState<string>(files[0]?.name ?? 'collectionsService.mjs');
  const activeFile = files.find((f) => f.name === selectedFile) ?? files[0];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Collections &amp; Dialer Sandbox Environment</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Isolated target microservice (`server/sandbox/`) used by Meridian Agent for real log inspection, patch verification, and PR gating.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={onRunTests}
            className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running Tests...' : 'Run node --test Suite'}
          </button>
          <button
            type="button"
            disabled={running}
            onClick={onResetSandbox}
            title="Requires engineering_lead role"
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Buggy Baseline ({role === 'engineering_lead' ? 'Allowed' : 'Eng Lead Only'})
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-xs text-red-800">{errorMsg}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-2 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-1">
            {files.map((file) => (
              <button
                key={file.name}
                type="button"
                onClick={() => setSelectedFile(file.name)}
                className={`px-3 py-1.5 text-xs font-mono rounded transition-colors whitespace-nowrap ${
                  activeFile?.name === file.name
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {file.name}
              </button>
            ))}
          </div>

          <pre className="p-4 bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto max-h-[540px] leading-relaxed">
            {activeFile?.content ?? 'Select a file to inspect.'}
          </pre>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Live Test Suite Output</h3>
              {testResult && (
                <span
                  className={`text-xs font-mono tabular-nums font-semibold ${
                    testResult.passed ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {testResult.passed_count}/{testResult.total} Passing
                </span>
              )}
            </div>
            {testResult ? (
              <pre className="p-3 bg-slate-900 text-slate-100 rounded-md text-[11px] font-mono overflow-x-auto max-h-64">
                {testResult.output}
              </pre>
            ) : (
              <p className="text-xs text-slate-500">Click Run node --test Suite to inspect current assertions.</p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Application Runtime Logs (`app.log`)</h3>
            <div className="p-3 bg-slate-900 text-slate-200 rounded-md text-[11px] font-mono space-y-1.5 max-h-60 overflow-y-auto">
              {logs.map((line, i) => (
                <div key={i} className="leading-relaxed">
                  {line}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
