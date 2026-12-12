import React from 'react';
import { Play } from 'lucide-react';
import type { EvalRunRecord, UserRole } from '../types.ts';

interface EvaluationsViewProps {
  role: UserRole;
  runs: EvalRunRecord[];
  running: boolean;
  errorMsg: string | null;
  onRunEvals: () => Promise<void>;
}

export const EvaluationsView: React.FC<EvaluationsViewProps> = ({
  role,
  runs,
  running,
  errorMsg,
  onRunEvals,
}) => {
  const passedCount = runs.filter((r) => r.passed).length;
  const avgLatency = runs.length
    ? Math.round(runs.reduce((acc, r) => acc + r.latency_ms, 0) / runs.length)
    : 0;
  const avgScore = runs.length
    ? (runs.reduce((acc, r) => acc + r.score, 0) / runs.length).toFixed(2)
    : '0.00';

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">AI Evaluation &amp; Quality Benchmark</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Executes 5 mandatory evaluation scenarios against Gemini tool-calling + deterministic test assertions + LLM-as-Judge rubric scoring.
          </p>
        </div>

        <button
          type="button"
          disabled={running}
          onClick={onRunEvals}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" />
          {running
            ? 'Running 5-Scenario Eval Suite...'
            : `Run Evaluation Suite (${role === 'operations' ? 'PM / Eng Lead Only' : 'Authorized'})`}
        </button>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-xs text-red-800">{errorMsg}</div>
      )}

      {/* Compact Metric Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Runs Recorded</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">{runs.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Pass Rate</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {runs.length ? `${Math.round((passedCount / runs.length) * 100)}%` : '—'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Average Rubric Score</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">{avgScore}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Avg End-to-End Latency</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {avgLatency ? `${avgLatency}ms` : '—'}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        {runs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No evaluation runs recorded yet. Switch role to Engineering Lead or Product Manager and click Run Evaluation Suite.
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Scenario</th>
                <th className="py-3 px-4">Expected vs Actual</th>
                <th className="py-3 px-4">Tools Invoked</th>
                <th className="py-3 px-4 text-right">Score</th>
                <th className="py-3 px-4">Result</th>
                <th className="py-3 px-4 text-right">Latency</th>
                <th className="py-3 px-4">Judge Feedback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {runs.map((run) => (
                <tr key={run.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">{run.scenario_name}</td>
                  <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                    {run.expected_classification} → {run.actual_classification}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-600 max-w-xs truncate">
                    {run.tool_calls_used.join(', ') || 'none'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-900">{run.score.toFixed(2)}</td>
                  <td className={`py-3 px-4 font-semibold whitespace-nowrap ${run.passed ? 'text-emerald-700' : 'text-red-700'}`}>
                    {run.passed ? 'Passed' : 'Failed'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                    {run.latency_ms}ms
                  </td>
                  <td className="py-3 px-4 text-slate-700 max-w-md">{run.rubric_feedback}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
