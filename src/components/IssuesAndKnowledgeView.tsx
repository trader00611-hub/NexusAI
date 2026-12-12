import React, { useState } from 'react';
import type { AuditLogRecord, IssueRecord, KnowledgeDoc } from '../types.ts';

interface IssuesAndKnowledgeViewProps {
  issues: IssueRecord[];
  knowledgeDocs: KnowledgeDoc[];
  auditLogs: AuditLogRecord[];
  onOpenIssue: (id: string) => void;
  onAddKnowledge: (payload: {
    doc_type: KnowledgeDoc['doc_type'];
    title: string;
    content: string;
    tags: string;
  }) => Promise<void>;
}

export const IssuesAndKnowledgeView: React.FC<IssuesAndKnowledgeViewProps> = ({
  issues,
  knowledgeDocs,
  auditLogs,
  onOpenIssue,
  onAddKnowledge,
}) => {
  const [subTab, setSubTab] = useState<'issues' | 'knowledge' | 'audit'>('issues');
  const [search, setSearch] = useState('');
  const [docType, setDocType] = useState<KnowledgeDoc['doc_type']>('business_rule');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [kbError, setKbError] = useState<string | null>(null);

  const filteredIssues = issues.filter((i) =>
    `${i.id} ${i.title} ${i.classification} ${i.status}`.toLowerCase().includes(search.toLowerCase())
  );

  const filteredDocs = knowledgeDocs.filter((d) =>
    `${d.title} ${d.content} ${d.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase())
  );

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setKbError(null);
    try {
      await onAddKnowledge({ doc_type: docType, title, content, tags });
      setTitle('');
      setContent('');
      setTags('');
    } catch (err: unknown) {
      setKbError(err instanceof Error ? err.message : 'Failed to save knowledge document.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {[
            { key: 'issues', label: `All Issues (${issues.length})` },
            { key: 'knowledge', label: `Knowledge Memory (${knowledgeDocs.length})` },
            { key: 'audit', label: `Audit Logs (${auditLogs.length})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key as typeof subTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === tab.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search issues or knowledge docs..."
          className="w-72 px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        />
      </div>

      {subTab === 'issues' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Title</th>
                <th className="py-3 px-4">Classification</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Confidence</th>
                <th className="py-3 px-4">Reporter</th>
                <th className="py-3 px-4 text-right">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredIssues.map((issue) => (
                <tr
                  key={issue.id}
                  onClick={() => onOpenIssue(issue.id)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">{issue.id}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 max-w-md truncate">{issue.title}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-700 capitalize whitespace-nowrap">
                    {issue.classification.replace(/_/g, ' ')}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700 capitalize whitespace-nowrap">
                    {issue.status.replace(/_/g, ' ')}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-right text-slate-700">
                    {Math.round(issue.classification_confidence * 100)}%
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">{issue.reporter_name}</td>
                  <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-right text-slate-500 whitespace-nowrap">
                    {new Date(issue.updated_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'knowledge' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 space-y-3">
            {filteredDocs.map((doc) => (
              <div key={doc.id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono tabular-nums">{doc.id} · {doc.doc_type.replace(/_/g, ' ')}</span>
                  <span>{doc.tags.join(' · ')}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{doc.title}</h3>
                <p className="text-xs text-slate-700 leading-relaxed">{doc.content}</p>
              </div>
            ))}
          </div>

          <form onSubmit={handleSaveDoc} className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Add Business Rule or Feedback</h3>
            {kbError && <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2 rounded">{kbError}</p>}
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as KnowledgeDoc['doc_type'])}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="business_rule">Business Rule / Compliance</option>
              <option value="feedback_correction">Human Feedback Correction</option>
              <option value="resolved_bug">Resolved Bug Postmortem</option>
              <option value="product_doc">Product Architecture Doc</option>
              <option value="historical_prd">Historical PRD</option>
            </select>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Document title"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <textarea
              required
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Policy details, edge case rules, or agent correction..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="Comma-separated tags (e.g. dialer, compliance)"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="w-full px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              Save to Knowledge Base
            </button>
          </form>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Issue</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">{log.issue_id ?? 'system'}</td>
                  <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">
                    {log.actor_name} · {log.actor_role}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">{log.action}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 max-w-md truncate">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
