import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Package,
  Truck,
} from 'lucide-react';
import type {
  AnalyticsSummary,
  Branch,
  BranchInventoryItem,
  Shipment,
  TrackingEvent,
  UserProfile,
} from '../../../shared/types/shipment';
import { BranchNetworkMap } from './BranchNetworkMap';
import {
  formatShortTimestamp,
  isOverdue,
  StatusIndicator,
} from './StatusIndicator';

interface DashboardViewProps {
  analytics: AnalyticsSummary | null;
  branches: Branch[];
  shipments: Shipment[];
  recentEvents: TrackingEvent[];
  inventory?: BranchInventoryItem[];
  currentUser?: UserProfile | null;
  loading: boolean;
  onTrackShipment: (shipmentId: string) => void;
  onFilterByBranch: (branchName: string) => void;
  onFilterByStatus?: (status: string, overdueOnly?: boolean) => void;
  onNavigateCreate: () => void;
}

export function DashboardView({
  analytics,
  branches,
  shipments,
  recentEvents,
  inventory = [],
  currentUser,
  loading,
  onTrackShipment,
  onFilterByBranch,
  onFilterByStatus,
  onNavigateCreate,
}: DashboardViewProps) {
  const [watchlistMode, setWatchlistMode] = useState<'flagged' | 'active' | 'mybranch' | 'all'>('flagged');

  const flaggedShipments = shipments.filter(
    (s) => s.status === 'Delayed' || isOverdue(s),
  );
  const activeTransitShipments = shipments.filter(
    (s) => s.status !== 'Delivered' && s.status !== 'Cancelled',
  );
  const myBranchShipments = currentUser
    ? shipments.filter(
        (s) => s.sender === currentUser.branch || s.receiver === currentUser.branch,
      )
    : [];
  const lowStockSkuCount = inventory.filter(
    (item) => item.boxesInStock <= item.reorderPoint,
  ).length;
  const watchlistRows =
    watchlistMode === 'flagged'
      ? flaggedShipments
      : watchlistMode === 'active'
        ? activeTransitShipments.slice(0, 6)
        : watchlistMode === 'mybranch' && currentUser
          ? myBranchShipments.slice(0, 6)
          : shipments.slice(0, 6);

  if (loading && !analytics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 bg-white border border-border-beige rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-white border border-border-beige rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-column Interactive KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => onFilterByStatus?.('All', false)}
          className="text-left bg-white border border-border-beige rounded-xl shadow-xs p-5 hover:border-sage transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A655D]">Total Shipments</span>
            <span className="w-8 h-8 rounded-lg bg-muted-green flex items-center justify-center shrink-0">
              <Package className="w-4 h-4 text-forest" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-bold text-forest tabular-nums font-mono tracking-tight">
            {analytics?.totalShipments ?? shipments.length}
          </div>
          <div className="mt-1 text-xs text-[#5A655D] tabular-nums">
            {analytics?.pendingCount ?? 0} pending dispatch
            {lowStockSkuCount > 0 ? ` · ${lowStockSkuCount} low-stock SKUs` : ''}
          </div>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => onFilterByStatus?.('In Transit', false)}
          className="text-left bg-white border border-border-beige rounded-xl shadow-xs p-5 hover:border-sage transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A655D]">In Transit</span>
            <span className="w-8 h-8 rounded-lg bg-gold/20 flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4 text-[#9A7222]" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-bold text-forest tabular-nums font-mono tracking-tight">
            {analytics?.inTransitCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#5A655D] tabular-nums">
            Active across {branches.length} branches
          </div>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => onFilterByStatus?.('Delivered', false)}
          className="text-left bg-white border border-border-beige rounded-xl shadow-xs p-5 hover:border-sage transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A655D]">Delivered</span>
            <span className="w-8 h-8 rounded-lg bg-muted-green flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-deep-green" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-bold text-forest tabular-nums font-mono tracking-tight">
            {analytics?.deliveredCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#5A655D] tabular-nums">
            {analytics?.deliverySuccessRate ?? 0}% completion rate
          </div>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => onFilterByStatus?.('All', true)}
          className="text-left bg-white border border-border-beige rounded-xl shadow-xs p-5 hover:border-red-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A655D]">Delayed & Overdue</span>
            <span className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-red-700" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-bold text-red-700 tabular-nums font-mono tracking-tight">
            {flaggedShipments.length}
          </div>
          <div className="mt-1 text-xs text-[#5A655D] tabular-nums">
            {analytics?.delayedCount ?? 0} marked delayed ·{' '}
            {analytics?.overdueActiveCount ?? 0} overdue
          </div>
        </motion.button>
      </div>

      {/* Main focal area: Network map + Live Socket.IO feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col">
          <BranchNetworkMap
            branches={branches}
            shipments={shipments}
            onSelectShipment={onTrackShipment}
            onSelectBranch={onFilterByBranch}
          />
        </div>

        <div className="lg:col-span-5 bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-border-beige/80">
            <div>
              <h3 className="text-base font-semibold text-forest">
                Real-Time Dispatch Stream
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Live status updates pushed across connected branches
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateCreate}
              className="text-xs font-medium text-deep-green hover:text-forest whitespace-nowrap shrink-0"
            >
              Register Shipment
            </button>
          </div>

          <div className="mt-3 divide-y divide-border-beige/60 overflow-y-auto max-h-[425px] pr-1">
            {recentEvents.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#5A655D]">
                No recent status events recorded yet.
              </p>
            ) : (
              <AnimatePresence initial={false}>
                {recentEvents.slice(0, 8).map((ev) => (
                  <motion.div
                    key={ev.trackingId}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="py-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onTrackShipment(ev.shipmentId)}
                          className="font-mono text-xs font-semibold text-deep-green hover:text-forest hover:underline"
                        >
                          {ev.shipmentId}
                        </button>
                        <span className="text-border-beige" aria-hidden="true">
                          ·
                        </span>
                        <StatusIndicator status={ev.status} />
                      </div>
                      <p className="text-xs text-charcoal/85 mt-1 truncate">
                        {ev.location} — {ev.note}
                      </p>
                    </div>
                    <span className="text-[11px] text-[#5A655D] font-mono tabular-nums whitespace-nowrap shrink-0">
                      {formatShortTimestamp(ev.updatedAt)}
                    </span>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>
        </div>
      </div>

      {/* Attention Watchlist + Recent Shipments */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-border-beige/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-forest">
              Priority Delay & Active Watchlist
            </h3>
            <p className="text-xs text-[#5A655D] mt-0.5">
              Shipments exceeding expected delivery or currently in transit
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-cream border border-border-beige/70 rounded-lg self-start sm:self-auto flex-wrap">
            {(
              [
                { id: 'flagged', label: `Flagged (${flaggedShipments.length})` },
                { id: 'active', label: `Active (${activeTransitShipments.length})` },
                ...(currentUser
                  ? [
                      {
                        id: 'mybranch' as const,
                        label: `My Branch (${myBranchShipments.length})`,
                      },
                    ]
                  : []),
                { id: 'all', label: 'Recent All' },
              ] as const
            ).map((tab) => {
              const selected = watchlistMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWatchlistMode(tab.id)}
                  className={`relative px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'text-forest font-semibold'
                      : 'text-[#5A655D] hover:text-forest'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="watchlist-filter-tab"
                      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                      className="absolute inset-0 bg-muted-green rounded-md shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-beige text-xs font-medium text-[#5A655D] bg-cream/70">
                <th className="py-3 px-5">Shipment ID</th>
                <th className="py-3 px-4">Route</th>
                <th className="py-3 px-4">Paper Stock</th>
                <th className="py-3 px-4 text-right">Boxes</th>
                <th className="py-3 px-4">Expected</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-beige/60 text-sm">
              {watchlistRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-8 text-center text-xs text-[#5A655D]"
                  >
                    No shipments currently match this watchlist view.
                  </td>
                </tr>
              ) : (
                watchlistRows.map((s) => {
                  const overdue = isOverdue(s);
                  return (
                    <tr
                      key={s.shipmentId}
                      className="hover:bg-muted-green/35 transition-colors duration-150"
                    >
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-forest whitespace-nowrap">
                      {s.shipmentId}
                    </td>
                    <td className="py-3 px-4 text-charcoal whitespace-nowrap">
                      <span>{s.sender}</span>
                      <span className="mx-1.5 text-sage" aria-hidden="true">
                        →
                      </span>
                      <span>{s.receiver}</span>
                    </td>
                    <td className="py-3 px-4 text-charcoal/85 max-w-xs truncate">
                      {s.product}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-charcoal whitespace-nowrap">
                      {s.quantity.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#5A655D] whitespace-nowrap">
                      {s.expectedDate}
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={s.status} overdue={overdue} />
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onTrackShipment(s.shipmentId)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-deep-green hover:text-forest whitespace-nowrap"
                      >
                        <span>Track</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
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
  );
}
