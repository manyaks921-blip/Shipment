import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  FileText,
  Megaphone,
  PackagePlus,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  AiComposedManifest,
  AiMitigationPlan,
  AiOperationsReport,
  BranchMessage,
  UserProfile,
} from '../../../shared/types/shipment';

interface AiOperationsViewProps {
  currentUser: UserProfile | null;
  authToken: string | null;
  onRequireLogin: () => void;
  onTrackShipment: (shipmentId: string) => void;
  onBranchMessagePosted?: (message: BranchMessage) => void;
  onApplyComposedManifest?: (manifest: AiComposedManifest) => void;
}

const SUGGESTED_PROMPTS = [
  'Which active shipments are past their expected delivery date?',
  'Summarize Bengaluru outbound shipment bottlenecks right now.',
  'Draft a concise daily supply chain briefing for branch managers.',
];

const COMPOSER_EXAMPLES = [
  'Restock Mumbai branch with 300 boxes of A4 copier paper from Bengaluru within 2 days.',
  'Send 220 boxes of Recycled Bond Paper from Bengaluru to Hyderabad to cover low stock.',
];

export function AiOperationsView({
  currentUser,
  authToken,
  onRequireLogin,
  onTrackShipment,
  onBranchMessagePosted,
  onApplyComposedManifest,
}: AiOperationsViewProps) {
  const [report, setReport] = useState<AiOperationsReport | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [auditError, setAuditError] = useState('');

  const [mitigatingId, setMitigatingId] = useState<string | null>(null);
  const [mitigationPlan, setMitigationPlan] = useState<AiMitigationPlan | null>(null);
  const [mitigationError, setMitigationError] = useState('');
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [dispatchedNoticeIds, setDispatchedNoticeIds] = useState<Record<string, boolean>>({});

  const [composePrompt, setComposePrompt] = useState('');
  const [composing, setComposing] = useState(false);
  const [composeError, setComposeError] = useState('');
  const [composedManifest, setComposedManifest] = useState<AiComposedManifest | null>(null);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');
  const [qaHistory, setQaHistory] = useState<Array<{ q: string; a: string }>>([]);

  async function handleRunAudit() {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    setAuditing(true);
    setAuditError('');
    try {
      const res = await api.runAiAudit(authToken);
      setReport(res.report);
    } catch (err) {
      setAuditError(
        err instanceof Error ? err.message : 'Unable to generate AI operations audit.',
      );
    } finally {
      setAuditing(false);
    }
  }

  async function handleGeneratePlan(shipmentId: string) {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    setMitigatingId(shipmentId);
    setMitigationError('');
    try {
      const res = await api.generateMitigationPlan(shipmentId, authToken);
      setMitigationPlan(res.plan);
    } catch (err) {
      setMitigationError(
        err instanceof Error ? err.message : 'Unable to generate recovery plan.',
      );
    } finally {
      setMitigatingId(null);
    }
  }

  async function handleDispatchBranchAlert(
    shipmentId: string,
    targetBranch: string,
    severity: BranchMessage['severity'],
    message: string,
  ) {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    setDispatchingId(shipmentId);
    setMitigationError('');
    try {
      const res = await api.postBranchMessage(
        {
          branchName: targetBranch,
          shipmentId,
          severity,
          message: message.slice(0, 350),
        },
        authToken,
      );
      onBranchMessagePosted?.(res.message);
      setDispatchedNoticeIds((prev) => ({ ...prev, [shipmentId]: true }));
    } catch (err) {
      setMitigationError(
        err instanceof Error ? err.message : 'Failed to dispatch branch alert.',
      );
    } finally {
      setDispatchingId(null);
    }
  }

  async function submitQuestion(qText: string) {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    const clean = qText.trim();
    if (!clean) return;
    setAsking(true);
    setAskError('');
    try {
      const res = await api.askAi(clean, authToken);
      setQaHistory((prev) => [{ q: clean, a: res.answer }, ...prev]);
      setQuestion('');
    } catch (err) {
      setAskError(
        err instanceof Error ? err.message : 'Operations assistant query failed.',
      );
    } finally {
      setAsking(false);
    }
  }

  function handleAskSubmit(e: FormEvent) {
    e.preventDefault();
    submitQuestion(question);
  }

  async function submitCompose(promptText: string) {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    const clean = promptText.trim();
    if (!clean) return;
    setComposing(true);
    setComposeError('');
    try {
      const res = await api.composeManifest(clean, authToken);
      setComposedManifest(res.manifest);
    } catch (err) {
      setComposeError(
        err instanceof Error ? err.message : 'Unable to generate dispatch manifest.',
      );
    } finally {
      setComposing(false);
    }
  }

  return (
    <div className="space-y-6">
      {!currentUser && (
        <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-forest">
              Sign In to Run Agentic AI Diagnostics
            </h3>
            <p className="text-xs text-[#5A655D] mt-0.5">
              Automated delay audits, corridor recovery plans, and live briefings require an
              authenticated branch session.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequireLogin}
            className="px-4 py-2 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest whitespace-nowrap shrink-0 shadow-xs transition-colors"
          >
            Sign In / Register
          </button>
        </div>
      )}

      {/* Automated Supply Chain Audit */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border-beige/80">
          <div>
            <h2 className="text-lg font-semibold text-forest">
              Automated Delay & Bottleneck Audit
            </h2>
            <p className="text-xs text-[#5A655D] mt-0.5">
              Scans live inter-branch shipments, generates corridor recovery plans, and dispatches
              live alerts to branch hubs
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunAudit}
            disabled={auditing}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 whitespace-nowrap shrink-0 shadow-xs transition-colors"
          >
            <FileText className="w-4 h-4 text-gold" aria-hidden="true" />
            <span>{auditing ? 'Analyzing Network...' : 'Run Daily Shipment Audit'}</span>
          </button>
        </div>

        {auditError && (
          <div
            role="alert"
            className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
          >
            {auditError}
          </div>
        )}

        {mitigationError && (
          <div
            role="alert"
            className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
          >
            {mitigationError}
          </div>
        )}

        {!report && !auditing && (
          <div className="mt-5 p-8 bg-cream/65 border border-border-beige rounded-lg text-center">
            <p className="text-sm font-medium text-forest">
              No audit generated for this session yet.
            </p>
            <p className="text-xs text-[#5A655D] mt-1">
              Click "Run Daily Shipment Audit" to inspect overdue shipments, generate recovery
              steps, and escalate alerts to branch offices.
            </p>
          </div>
        )}

        {auditing && (
          <div className="mt-5 space-y-3">
            <div className="h-16 bg-cream rounded-lg animate-pulse" />
            <div className="h-32 bg-cream rounded-lg animate-pulse" />
          </div>
        )}

        {report && !auditing && (
          <div className="mt-5 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 p-4 bg-cream/65 border border-border-beige rounded-lg">
                <div className="text-xs font-medium text-[#5A655D]">Executive Summary</div>
                <p className="mt-1.5 text-sm text-charcoal leading-relaxed">
                  {report.executiveSummary}
                </p>
              </div>
              <div className="p-4 bg-cream/65 border border-border-beige rounded-lg">
                <div className="text-xs font-medium text-[#5A655D]">Primary Bottleneck</div>
                <div className="mt-1.5 text-lg font-semibold text-forest">
                  {report.bottleneckBranch}
                </div>
                <div className="mt-1 text-xs text-[#5A655D] font-mono tabular-nums">
                  {report.flaggedShipments.length} flagged shipments
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-forest mb-3">
                Flagged Shipments Requiring Attention
              </h3>
              {report.flaggedShipments.length === 0 ? (
                <p className="text-xs text-[#5A655D]">
                  No delayed or overdue shipments detected.
                </p>
              ) : (
                <div className="overflow-x-auto border border-border-beige rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border-beige text-xs font-medium text-[#5A655D] bg-cream/70">
                        <th className="py-3 px-4">Shipment ID</th>
                        <th className="py-3 px-4">Severity</th>
                        <th className="py-3 px-4">Route</th>
                        <th className="py-3 px-4">Finding</th>
                        <th className="py-3 px-4">Recommended Action</th>
                        <th className="py-3 px-4 text-right">Agent Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-beige/60 text-xs">
                      {report.flaggedShipments.map((flag) => {
                        const routeOrigin = flag.route.split(/->|→/)[0]?.trim();
                        const targetBranch =
                          routeOrigin &&
                          ['Bengaluru', 'Mumbai', 'Delhi NCR', 'Hyderabad', 'Kolkata'].includes(
                            routeOrigin,
                          )
                            ? routeOrigin
                            : report.bottleneckBranch;
                        const alerted = dispatchedNoticeIds[flag.shipmentId];
                        return (
                          <tr
                            key={flag.shipmentId}
                            className="hover:bg-muted-green/35 transition-colors"
                          >
                            <td className="py-3 px-4 font-mono font-semibold text-forest whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onTrackShipment(flag.shipmentId)}
                                className="hover:underline"
                              >
                                {flag.shipmentId}
                              </button>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  flag.severity === 'High'
                                    ? 'text-red-700'
                                    : flag.severity === 'Medium'
                                      ? 'text-[#9A7222]'
                                      : 'text-charcoal'
                                }`}
                              >
                                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{flag.severity}</span>
                              </span>
                            </td>
                            <td className="py-3 px-4 text-charcoal whitespace-nowrap">
                              {flag.route}
                            </td>
                            <td className="py-3 px-4 text-charcoal/85">{flag.reason}</td>
                            <td className="py-3 px-4 text-forest font-medium">
                              {flag.recommendedAction}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={mitigatingId === flag.shipmentId}
                                  onClick={() => handleGeneratePlan(flag.shipmentId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-forest bg-cream border border-border-beige rounded-md hover:bg-muted-green/50 disabled:opacity-60 whitespace-nowrap transition-colors"
                                >
                                  <ShieldAlert
                                    className="w-3 h-3 text-deep-green"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {mitigatingId === flag.shipmentId
                                      ? 'Drafting...'
                                      : 'Recovery Plan'}
                                  </span>
                                </button>
                                {alerted ? (
                                  <span className="inline-flex items-center gap-1 text-deep-green font-medium whitespace-nowrap">
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Alert Sent</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={dispatchingId === flag.shipmentId}
                                    onClick={() =>
                                      handleDispatchBranchAlert(
                                        flag.shipmentId,
                                        targetBranch,
                                        flag.severity === 'High' ? 'Delay Alert' : 'Priority',
                                        `[AI Audit] ${flag.shipmentId} (${flag.route}): ${flag.recommendedAction}`,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-deep-green rounded-md hover:bg-forest disabled:opacity-60 whitespace-nowrap transition-colors"
                                  >
                                    <Megaphone
                                      className="w-3 h-3 text-gold"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      {dispatchingId === flag.shipmentId
                                        ? 'Sending...'
                                        : 'Alert Branch'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {mitigationPlan && (
              <div className="p-5 bg-cream/65 border border-sage rounded-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-deep-green font-semibold">
                      Corridor Recovery Plan · {mitigationPlan.shipmentId}
                    </div>
                    <h4 className="text-sm font-semibold text-forest mt-0.5">
                      Root Cause: {mitigationPlan.rootCause}
                    </h4>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTrackShipment(mitigationPlan.shipmentId)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-forest bg-white border border-border-beige rounded-lg hover:bg-muted-green/40 transition-colors"
                    >
                      <span>Open Tracker</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={
                        dispatchingId === mitigationPlan.shipmentId ||
                        dispatchedNoticeIds[mitigationPlan.shipmentId]
                      }
                      onClick={() =>
                        handleDispatchBranchAlert(
                          mitigationPlan.shipmentId,
                          mitigationPlan.targetBranch,
                          'Delay Alert',
                          mitigationPlan.recommendedNotice,
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 transition-colors"
                    >
                      <Megaphone className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                      <span>
                        {dispatchedNoticeIds[mitigationPlan.shipmentId]
                          ? `Broadcasted to ${mitigationPlan.targetBranch}`
                          : `Broadcast Notice to ${mitigationPlan.targetBranch}`}
                      </span>
                    </button>
                  </div>
                </div>

                <ol className="space-y-2 text-xs text-charcoal">
                  {mitigationPlan.recoverySteps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono font-semibold text-deep-green">
                        0{idx + 1}.
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>

                <div className="p-3 bg-white border border-border-beige rounded-lg text-xs text-charcoal">
                  <span className="font-medium text-forest">Prepared Branch Notice: </span>
                  {mitigationPlan.recommendedNotice}
                </div>
              </div>
            )}

            {report.recommendations.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-forest mb-2">
                  Recommended Actions
                </h3>
                <ul className="space-y-2 text-sm text-charcoal">
                  {report.recommendations.map((rec, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs text-deep-green font-semibold mt-0.5">
                        0{i + 1}.
                      </span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Interactive Operations Q&A */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs p-6">
        <div className="pb-4 border-b border-border-beige/80">
          <h3 className="text-base font-semibold text-forest">
            Supply Chain Operations Assistant
          </h3>
          <p className="text-xs text-[#5A655D] mt-0.5">
            Ask questions against live shipment records, expected dates, and branch throughput
          </p>
        </div>

        <form onSubmit={handleAskSubmit} className="mt-4 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about delayed orders, branch load, or daily report summaries..."
            className="flex-1 px-3.5 py-2.5 text-sm text-charcoal bg-white border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green transition-colors"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-forest rounded-lg hover:bg-deep-green disabled:opacity-60 whitespace-nowrap shrink-0 shadow-xs transition-colors"
          >
            <Send className="w-4 h-4 text-gold" aria-hidden="true" />
            <span>{asking ? 'Querying...' : 'Ask Assistant'}</span>
          </button>
        </form>

        <div className="mt-3.5 flex items-center gap-4 flex-wrap">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => submitQuestion(prompt)}
              disabled={asking}
              className="text-xs text-deep-green hover:text-forest hover:underline text-left"
            >
              {prompt}
            </button>
          ))}
        </div>

        {askError && (
          <div
            role="alert"
            className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
          >
            {askError}
          </div>
        )}

        {qaHistory.length > 0 && (
          <div className="mt-5 space-y-4 divide-y divide-border-beige/70">
            {qaHistory.map((item, idx) => (
              <div key={idx} className={idx > 0 ? 'pt-4' : ''}>
                <div className="text-xs font-semibold text-forest">{item.q}</div>
                <div className="mt-2 flex items-start gap-2.5 text-sm text-charcoal leading-relaxed whitespace-pre-line">
                  <Bot className="w-4 h-4 text-deep-green shrink-0 mt-1" aria-hidden="true" />
                  <div>{item.a}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Generative AI Dispatch Manifest Composer */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs p-6">
        <div className="pb-4 border-b border-border-beige/80 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-forest">
              Generative AI Dispatch Manifest Composer
            </h3>
            <p className="text-xs text-[#5A655D] mt-0.5">
              Describe a paper replenishment or transfer in plain English to synthesize a validated manifest
            </p>
          </div>
          <span className="w-8 h-8 rounded-lg bg-gold/20 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#9A7222]" aria-hidden="true" />
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitCompose(composePrompt);
          }}
          className="mt-4 flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={composePrompt}
            onChange={(e) => setComposePrompt(e.target.value)}
            placeholder="e.g. Urgent restock of 300 boxes of A4 copier paper from Bengaluru to Mumbai..."
            className="flex-1 px-3.5 py-2.5 text-sm text-charcoal bg-white border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
          />
          <button
            type="submit"
            disabled={composing || !composePrompt.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 whitespace-nowrap shrink-0 shadow-xs transition-colors"
          >
            <Sparkles className="w-4 h-4 text-gold" aria-hidden="true" />
            <span>{composing ? 'Generating...' : 'Generate Manifest'}</span>
          </button>
        </form>

        <div className="mt-3 flex items-center gap-4 flex-wrap">
          {COMPOSER_EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              disabled={composing}
              onClick={() => {
                setComposePrompt(example);
                submitCompose(example);
              }}
              className="text-xs text-deep-green hover:text-forest hover:underline text-left"
            >
              {example}
            </button>
          ))}
        </div>

        {composeError && (
          <div
            role="alert"
            className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
          >
            {composeError}
          </div>
        )}

        {composedManifest && (
          <div className="mt-5 p-4 bg-cream/65 border border-sage rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono font-semibold text-deep-green">
                  GENERATED MANIFEST · {composedManifest.sender} → {composedManifest.receiver}
                </div>
                <p className="text-xs text-charcoal mt-0.5">{composedManifest.rationale}</p>
              </div>
              {onApplyComposedManifest && (
                <button
                  type="button"
                  onClick={() => onApplyComposedManifest(composedManifest)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest whitespace-nowrap shrink-0 transition-colors"
                >
                  <PackagePlus className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                  <span>Open in Create Shipment</span>
                </button>
              )}
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-border-beige/70">
              <div>
                <dt className="text-[#5A655D]">Paper Stock</dt>
                <dd className="font-medium text-forest mt-0.5">{composedManifest.product}</dd>
              </div>
              <div>
                <dt className="text-[#5A655D]">Quantity</dt>
                <dd className="font-mono tabular-nums font-semibold text-forest mt-0.5">
                  {composedManifest.quantity.toLocaleString()} boxes
                </dd>
              </div>
              <div>
                <dt className="text-[#5A655D]">Expected Delivery</dt>
                <dd className="font-mono tabular-nums text-charcoal mt-0.5">
                  {composedManifest.expectedDate}
                </dd>
              </div>
              <div>
                <dt className="text-[#5A655D]">Notes</dt>
                <dd className="text-charcoal mt-0.5 truncate">
                  {composedManifest.notes || 'Standard dispatch'}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}

