import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Megaphone,
  Minus,
  Network,
  PackagePlus,
  Plus,
  Send,
  Warehouse,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  Branch,
  BranchInventoryItem,
  BranchMessage,
  NetworkTopologySnapshot,
  Shipment,
  UserProfile,
} from '../../../shared/types/shipment';
import { formatShortTimestamp, isOverdue } from './StatusIndicator';
import { AnimatedSvgTruck } from './AnimatedSvgTruck';
import {
  getAuthoritativeProgress,
  getShipmentMotionProfile,
  sampleSvgSegment,
} from '../lib/truckMotion';

interface BranchCommsViewProps {
  branches: Branch[];
  shipments: Shipment[];
  messages: BranchMessage[];
  inventory: BranchInventoryItem[];
  socketConnected: boolean;
  onlineCount: number;
  socketTransport: string;
  currentUser: UserProfile | null;
  authToken: string | null;
  onRequireLogin: () => void;
  onFilterByBranch: (branchName: string) => void;
  onTrackShipment: (shipmentId: string) => void;
  onMessagePosted: (message: BranchMessage) => void;
  onMessageUpdated?: (message: BranchMessage) => void;
  onInventoryUpdated?: (inventory: BranchInventoryItem[]) => void;
  onRequestReplenishment?: (branchName: string, product: string) => void;
  onMeasurePing?: () => Promise<{ rttMs: number; activeClients: number }>;
}

const SEVERITIES: BranchMessage['severity'][] = ['Info', 'Priority', 'Delay Alert'];

export function BranchCommsView({
  branches,
  shipments,
  messages,
  inventory,
  socketConnected,
  onlineCount,
  socketTransport,
  currentUser,
  authToken,
  onRequireLogin,
  onFilterByBranch,
  onTrackShipment,
  onMessagePosted,
  onMessageUpdated,
  onInventoryUpdated,
  onRequestReplenishment,
  onMeasurePing,
}: BranchCommsViewProps) {
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('All');
  const [branchName, setBranchName] = useState<string>(
    currentUser?.branch || branches[0]?.branchName || 'Bengaluru',
  );
  const [shipmentId, setShipmentId] = useState<string>('');
  const [severity, setSeverity] = useState<BranchMessage['severity']>('Info');
  const [messageText, setMessageText] = useState<string>('');
  const [posting, setPosting] = useState(false);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [adjustingInvId, setAdjustingInvId] = useState<string | null>(null);
  const [invError, setInvError] = useState('');
  const [topology, setTopology] = useState<NetworkTopologySnapshot | null>(null);
  const [pingResult, setPingResult] = useState<{
    rttMs: number;
    activeClients: number;
    checkedAt: string;
  } | null>(null);
  const [pinging, setPinging] = useState(false);
  const [error, setError] = useState('');

  const [topologyError, setTopologyError] = useState('');

  async function refreshTopology() {
    setTopologyError('');
    try {
      const res = await api.getNetworkTopology();
      setTopology(res.topology);
    } catch (err) {
      setTopologyError(
        err instanceof Error ? err.message : 'Unable to fetch mesh network topology.',
      );
    }
  }

  useEffect(() => {
    refreshTopology();
  }, [shipments, onlineCount]);

  const filteredMessages =
    selectedBranchFilter === 'All'
      ? messages
      : messages.filter((m) => m.branchName === selectedBranchFilter);

  const filteredInventory =
    selectedBranchFilter === 'All'
      ? inventory
      : inventory.filter((item) => item.branchName === selectedBranchFilter);

  const lowStockCount = inventory.filter(
    (item) => item.boxesInStock <= item.reorderPoint,
  ).length;

  async function handlePost(e: FormEvent) {
    e.preventDefault();
    if (!authToken) {
      onRequireLogin();
      return;
    }
    setError('');
    setPosting(true);
    try {
      const res = await api.postBranchMessage(
        {
          branchName,
          shipmentId: shipmentId.trim() || undefined,
          severity,
          message: messageText,
        },
        authToken,
      );
      onMessagePosted(res.message);
      setMessageText('');
      setShipmentId('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to publish branch notice.',
      );
    } finally {
      setPosting(false);
    }
  }

  async function handleAcknowledge(messageId: string) {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    setAcknowledgingId(messageId);
    try {
      const res = await api.acknowledgeBranchMessage(messageId, authToken);
      onMessageUpdated?.(res.message);
    } catch {
      // ignore transient error
    } finally {
      setAcknowledgingId(null);
    }
  }

  async function handleAdjustStock(item: BranchInventoryItem, deltaBoxes: number) {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    setAdjustingInvId(item.inventoryId);
    setInvError('');
    try {
      const res = await api.adjustBranchInventory(
        {
          branchName: item.branchName,
          product: item.product,
          deltaBoxes,
        },
        authToken,
      );
      const nextList = inventory.map((entry) =>
        entry.inventoryId === res.item.inventoryId ? res.item : entry,
      );
      onInventoryUpdated?.(nextList);
    } catch (err) {
      setInvError(err instanceof Error ? err.message : 'Unable to adjust stock level.');
    } finally {
      setAdjustingInvId(null);
    }
  }

  async function handlePingCheck() {
    if (!onMeasurePing) return;
    setPinging(true);
    try {
      const res = await onMeasurePing();
      setPingResult({
        rttMs: res.rttMs,
        activeClients: res.activeClients,
        checkedAt: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      });
    } catch {
      // ignore ping error
    } finally {
      setPinging(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Regional Hub Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        {branches.map((branch) => {
          const outbound = shipments.filter(
            (s) =>
              s.sender === branch.branchName &&
              s.status !== 'Delivered' &&
              s.status !== 'Cancelled',
          );
          const inbound = shipments.filter(
            (s) =>
              s.receiver === branch.branchName &&
              s.status !== 'Delivered' &&
              s.status !== 'Cancelled',
          );
          const flagged = shipments.filter(
            (s) =>
              (s.sender === branch.branchName || s.receiver === branch.branchName) &&
              (s.status === 'Delayed' || isOverdue(s)),
          );
          const totalBoxes = shipments
            .filter(
              (s) =>
                s.sender === branch.branchName || s.receiver === branch.branchName,
            )
            .reduce((acc, s) => acc + s.quantity, 0);

          return (
            <div
              key={branch.branchId}
              className="bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-forest">
                      {branch.branchName}
                    </h3>
                    <p className="text-xs text-[#5A655D] mt-0.5">
                      {branch.location} · {branch.branchId}
                    </p>
                  </div>
                  <span className="w-8 h-8 rounded-lg bg-muted-green flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4 text-forest" aria-hidden="true" />
                  </span>
                </div>

                <div className="mt-3 text-xs text-charcoal">
                  Manager: <span className="font-medium text-forest">{branch.manager}</span>
                </div>

                <dl className="mt-4 pt-3 border-t border-border-beige/70 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="text-[#5A655D]">Active Outbound</dt>
                    <dd className="font-mono tabular-nums font-semibold text-forest">
                      {outbound.length}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#5A655D]">Active Inbound</dt>
                    <dd className="font-mono tabular-nums font-semibold text-forest">
                      {inbound.length}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#5A655D]">Total Volume</dt>
                    <dd className="font-mono tabular-nums text-charcoal">
                      {totalBoxes.toLocaleString()} boxes
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#5A655D]">Flagged Delays</dt>
                    <dd
                      className={`font-mono tabular-nums font-medium ${
                        flagged.length > 0 ? 'text-red-700' : 'text-deep-green'
                      }`}
                    >
                      {flagged.length}
                    </dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={() => onFilterByBranch(branch.branchName)}
                className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-deep-green bg-cream/80 border border-border-beige rounded-lg hover:bg-muted-green/50 hover:text-forest transition-colors"
              >
                <span>Open Branch Manifests</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Two-Column Inter-Branch Communication Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Broadcast Form */}
        <div className="lg:col-span-5 bg-white border border-border-beige rounded-xl shadow-xs p-5">
          <div className="pb-4 border-b border-border-beige/80 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-forest">
                Broadcast Branch Dispatch Notice
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Share dock availability, carrier diversions, or handoff notes across hubs
              </p>
            </div>
            <span className="w-8 h-8 rounded-lg bg-gold/20 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4 text-[#9A7222]" aria-hidden="true" />
            </span>
          </div>

          {!currentUser || !authToken ? (
            <div className="mt-4 p-4 bg-cream/70 border border-border-beige rounded-lg">
              <p className="text-xs text-charcoal leading-relaxed">
                Sign in with a branch employee account to post live operational notices to the
                regional dispatch board.
              </p>
              <button
                type="button"
                onClick={onRequireLogin}
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest transition-colors"
              >
                Sign In to Broadcast
              </button>
            </div>
          ) : (
            <form onSubmit={handlePost} className="mt-4 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
                >
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Target Branch
                  </label>
                  <select
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  >
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchName}>
                        {b.branchName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Notice Level
                  </label>
                  <select
                    value={severity}
                    onChange={(e) =>
                      setSeverity(e.target.value as BranchMessage['severity'])
                    }
                    className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  >
                    {SEVERITIES.map((sev) => (
                      <option key={sev} value={sev}>
                        {sev}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  Linked Shipment ID (Optional)
                </label>
                <input
                  type="text"
                  value={shipmentId}
                  onChange={(e) => setShipmentId(e.target.value)}
                  list="comms-shipment-ids"
                  placeholder="e.g. DM2026001"
                  className="w-full px-3 py-2 text-sm font-mono text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                />
                <datalist id="comms-shipment-ids">
                  {shipments.map((s) => (
                    <option key={s.shipmentId} value={s.shipmentId}>
                      {s.sender} → {s.receiver} ({s.status})
                    </option>
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  Operational Message
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={4}
                  maxLength={360}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Enter dock clearance, carrier route advisory, or receiver instructions..."
                  className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                />
              </div>

              <button
                type="submit"
                disabled={posting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 shadow-xs transition-colors"
              >
                <Send className="w-4 h-4 text-gold" aria-hidden="true" />
                <span>{posting ? 'Broadcasting...' : 'Publish Branch Notice'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Live Inter-Branch Bulletin Board */}
        <div className="lg:col-span-7 bg-white border border-border-beige rounded-xl shadow-xs p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-beige/80">
            <div>
              <h3 className="text-base font-semibold text-forest">
                Inter-Branch Operational Feed
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Synchronized notices shared across all Indian office branches
              </p>
            </div>
            <span className="text-xs text-[#5A655D] tabular-nums whitespace-nowrap">
              {filteredMessages.length} notices
            </span>
          </div>

          <div className="mt-4 flex items-center gap-1 p-1 bg-cream border border-border-beige/70 rounded-lg overflow-x-auto max-w-full">
            {['All', ...branches.map((b) => b.branchName)].map((name) => {
              const selected = selectedBranchFilter === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSelectedBranchFilter(name)}
                  className={`relative px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'text-forest font-semibold'
                      : 'text-[#5A655D] hover:text-forest'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="comms-branch-tab"
                      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                      className="absolute inset-0 bg-muted-green rounded-md shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{name}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 divide-y divide-border-beige/70">
            {filteredMessages.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#5A655D]">
                No operational notices logged for this branch yet.
              </p>
            ) : (
              <AnimatePresence initial={false}>
                {filteredMessages.map((msg) => (
                  <motion.article
                    key={msg.messageId}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="py-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2 text-xs flex-wrap">
                        <span className="font-semibold text-forest">{msg.branchName}</span>
                        <span className="text-border-beige" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            msg.severity === 'Delay Alert'
                              ? 'text-red-700'
                              : msg.severity === 'Priority'
                                ? 'text-[#9A7222]'
                                : 'text-deep-green'
                          }`}
                        >
                          {msg.severity === 'Delay Alert' && (
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{msg.severity}</span>
                        </span>
                        {msg.shipmentId && (
                          <>
                            <span className="text-border-beige" aria-hidden="true">
                              ·
                            </span>
                            <button
                              type="button"
                              onClick={() => onTrackShipment(msg.shipmentId!)}
                              className="font-mono font-semibold text-deep-green hover:text-forest hover:underline"
                            >
                              {msg.shipmentId}
                            </button>
                          </>
                        )}
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[#5A655D] whitespace-nowrap">
                        {formatShortTimestamp(msg.createdAt)}
                      </span>
                    </div>

                    <p className="text-sm text-charcoal leading-relaxed">
                      {msg.message}
                    </p>

                    <div className="flex items-center justify-between gap-3 flex-wrap pt-1 text-xs">
                      <span className="text-[#5A655D]">
                        Posted by {msg.authorName} · {msg.authorBranch} Office
                      </span>
                      {msg.acknowledgedBy ? (
                        <span className="inline-flex items-center gap-1.5 text-deep-green font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            Acknowledged by {msg.acknowledgedBy}
                            {msg.acknowledgedAt
                              ? ` · ${formatShortTimestamp(msg.acknowledgedAt)}`
                              : ''}
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={acknowledgingId === msg.messageId}
                          onClick={() => handleAcknowledge(msg.messageId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-forest bg-cream/80 border border-border-beige rounded-md hover:bg-muted-green/50 disabled:opacity-60 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                          <span>
                            {acknowledgingId === msg.messageId
                              ? 'Confirming...'
                              : 'Acknowledge Receipt'}
                          </span>
                        </button>
                      )}
                    </div>
                  </motion.article>
                ))}
              </AnimatePresence>
            )}
          </div>
        </div>
      </div>

      {/* Computer Networks: Live Mesh Topology & Socket.IO Diagnostics + Branch Paper Inventory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-border-beige rounded-xl shadow-xs p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-border-beige/80">
            <div>
              <h3 className="text-base font-semibold text-forest">
                Inter-Branch Freight & Mesh Network
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Live corridor topology and WebSocket round-trip diagnostics
              </p>
            </div>
            <span className="w-8 h-8 rounded-lg bg-muted-green flex items-center justify-center shrink-0">
              <Network className="w-4 h-4 text-forest" aria-hidden="true" />
            </span>
          </div>

          {topologyError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-3 text-xs text-red-700"
            >
              <span>{topologyError}</span>
              <button
                type="button"
                onClick={refreshTopology}
                className="px-2.5 py-1 bg-white border border-red-200 rounded font-medium hover:bg-red-100/50 whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          <div className="bg-cream/65 border border-border-beige rounded-lg p-3">
            <svg
              viewBox="160 55 265 230"
              className="w-full h-52"
              role="img"
              aria-label="Dunder Mifflin India 5-hub freight network mesh"
            >
              {(topology?.edges || []).map((edge) => {
                const fromNode = topology?.nodes.find((n) => n.branchName === edge.from);
                const toNode = topology?.nodes.find((n) => n.branchName === edge.to);
                if (!fromNode || !toNode) return null;
                const isDelayed = edge.delayedCount > 0;
                return (
                  <line
                    key={edge.corridor}
                    x1={fromNode.x}
                    y1={fromNode.y}
                    x2={toNode.x}
                    y2={toNode.y}
                    stroke={isDelayed ? '#DC2626' : '#285B48'}
                    strokeWidth={Math.min(4, 1.5 + edge.activeShipments * 0.7)}
                    strokeDasharray={isDelayed ? '4 3' : undefined}
                    strokeOpacity={0.8}
                    onClick={() => onFilterByBranch(edge.from)}
                    className="cursor-pointer"
                  >
                    <title>
                      {edge.corridor}: {edge.activeShipments} active ({edge.totalBoxes} boxes)
                    </title>
                  </line>
                );
              })}

              {(topology?.nodes || []).map((node) => {
                const activeSelected = selectedBranchFilter === node.branchName;
                return (
                  <g
                    key={node.branchId}
                    onClick={() =>
                      setSelectedBranchFilter(
                        activeSelected ? 'All' : node.branchName,
                      )
                    }
                    className="cursor-pointer"
                  >
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={activeSelected ? 11 : 8}
                      fill={node.delayedCount > 0 ? '#DC2626' : '#183D32'}
                      stroke={activeSelected ? '#D6A84B' : '#FFFFFF'}
                      strokeWidth={2.5}
                    />
                    <text
                      x={node.x}
                      y={node.y - 13}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="600"
                      fill="#183D32"
                    >
                      {node.branchName}
                    </text>
                    <text
                      x={node.x}
                      y={node.y + 18}
                      textAnchor="middle"
                      fontSize="7.5"
                      fill="#5A655D"
                    >
                      {node.outboundActive} out · {node.inboundActive} in
                    </text>
                  </g>
                );
              })}

              {shipments
                .filter(
                  (s) => s.status !== 'Delivered' && s.status !== 'Cancelled',
                )
                .map((s) => {
                  const fromNode = topology?.nodes.find(
                    (n) => n.branchName === s.sender,
                  );
                  const toNode = topology?.nodes.find(
                    (n) => n.branchName === s.receiver,
                  );
                  if (!fromNode || !toNode) return null;
                  const delayed = s.status === 'Delayed' || isOverdue(s);
                  const profile = getShipmentMotionProfile(s);
                  const progress = getAuthoritativeProgress(s);
                  const pos = sampleSvgSegment(
                    { x: fromNode.x, y: fromNode.y },
                    { x: toNode.x, y: toNode.y },
                    progress,
                    s.sender < s.receiver ? 0.05 : -0.05,
                  );
                  return (
                    <AnimatedSvgTruck
                      key={`mesh-truck-${s.shipmentId}`}
                      x={pos.x}
                      y={pos.y}
                      angleDeg={pos.angleDeg}
                      delayed={delayed}
                      isMoving={profile.isMovingStatus}
                      scale={0.58}
                      tooltip={`${s.shipmentId}: ${s.sender} → ${s.receiver} (${Math.round(progress * 100)}%)`}
                      onClick={() => onTrackShipment(s.shipmentId)}
                    />
                  );
                })}
            </svg>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs bg-cream/65 border border-border-beige rounded-lg px-3 py-2">
            {selectedBranchFilter !== 'All' ? (
              <>
                <span className="text-forest font-medium">
                  Focused Hub: <strong>{selectedBranchFilter}</strong>
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onFilterByBranch(selectedBranchFilter)}
                    className="text-deep-green font-medium hover:underline"
                  >
                    View Shipments
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBranchFilter('All')}
                    className="text-[#5A655D] hover:text-forest"
                  >
                    Reset
                  </button>
                </div>
              </>
            ) : (
              <span className="text-[#5A655D]">
                Click any hub node to filter notices & stock, or click a corridor line to inspect shipments.
              </span>
            )}
          </div>

          <dl className="grid grid-cols-3 gap-3 text-xs pt-1">
            <div className="p-2.5 bg-cream/65 border border-border-beige rounded-lg">
              <dt className="text-[#5A655D]">Link State</dt>
              <dd className="font-semibold text-forest mt-0.5">
                {socketConnected ? 'Connected' : 'Reconnecting'}
              </dd>
            </div>
            <div className="p-2.5 bg-cream/65 border border-border-beige rounded-lg">
              <dt className="text-[#5A655D]">Transport</dt>
              <dd className="font-mono font-semibold text-forest mt-0.5 truncate">
                {socketTransport}
              </dd>
            </div>
            <div className="p-2.5 bg-cream/65 border border-border-beige rounded-lg">
              <dt className="text-[#5A655D]">Active Peers</dt>
              <dd className="font-mono tabular-nums font-semibold text-forest mt-0.5">
                {onlineCount}
              </dd>
            </div>
          </dl>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="text-xs text-[#5A655D] font-mono tabular-nums">
              {pingResult
                ? `Measured RTT: ${pingResult.rttMs} ms (${pingResult.checkedAt})`
                : 'Run live WebSocket echo check'}
            </div>
            {onMeasurePing && (
              <button
                type="button"
                disabled={!socketConnected || pinging}
                onClick={handlePingCheck}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-55 transition-colors whitespace-nowrap shrink-0"
              >
                <Activity className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                <span>{pinging ? 'Measuring...' : 'Measure Socket RTT'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Branch Paper Inventory & Reorder Monitor */}
        <div className="lg:col-span-7 bg-white border border-border-beige rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-border-beige/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg bg-gold/20 flex items-center justify-center shrink-0 mt-0.5">
                <Warehouse className="w-4 h-4 text-[#9A7222]" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-semibold text-forest">
                  Branch Paper Inventory & Reorder Monitor
                </h3>
                <p className="text-xs text-[#5A655D] mt-0.5">
                  Auto-credits on Delivered sign-off · {lowStockCount} SKUs below reorder point
                </p>
              </div>
            </div>
          </div>

          {invError && (
            <div className="mx-5 mt-4 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {invError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-beige text-xs font-medium text-[#5A655D] bg-cream/70">
                  <th className="py-3 px-5">Branch</th>
                  <th className="py-3 px-4">Paper Stock SKU</th>
                  <th className="py-3 px-4 text-right">In Stock</th>
                  <th className="py-3 px-4 text-right">Reorder At</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-beige/60 text-xs">
                {filteredInventory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#5A655D]">
                      No warehouse stock items tracked for this filter.
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map((item) => {
                    const isLow = item.boxesInStock <= item.reorderPoint;
                    return (
                      <tr
                        key={item.inventoryId}
                        className="hover:bg-muted-green/25 transition-colors"
                      >
                        <td className="py-3 px-5 font-medium text-forest whitespace-nowrap">
                          {item.branchName}
                        </td>
                        <td className="py-3 px-4 text-charcoal">
                          <div>{item.product}</div>
                          {isLow && (
                            <span className="text-[11px] font-medium text-red-700">
                              Low Stock — Reorder Recommended
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            isLow ? 'text-red-700' : 'text-forest'
                          }`}
                        >
                          {item.boxesInStock.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5A655D] whitespace-nowrap">
                          {item.reorderPoint.toLocaleString()}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={adjustingInvId === item.inventoryId}
                              onClick={() => handleAdjustStock(item, -100)}
                              title="Deduct 100 boxes"
                              className="p-1.5 text-forest bg-cream border border-border-beige rounded-md hover:bg-muted-green/50 disabled:opacity-50"
                            >
                              <Minus className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={adjustingInvId === item.inventoryId}
                              onClick={() => handleAdjustStock(item, 100)}
                              title="Add 100 boxes"
                              className="p-1.5 text-forest bg-cream border border-border-beige rounded-md hover:bg-muted-green/50 disabled:opacity-50"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                            </button>
                            {isLow && onRequestReplenishment && (
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestReplenishment(item.branchName, item.product)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-deep-green rounded-md hover:bg-forest whitespace-nowrap transition-colors"
                              >
                                <PackagePlus className="w-3 h-3 text-gold" aria-hidden="true" />
                                <span>Replenish</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
