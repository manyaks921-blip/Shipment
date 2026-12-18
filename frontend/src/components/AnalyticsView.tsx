import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Award, BrainCircuit, Clock, Cloud, Download, RefreshCw, TrendingUp } from 'lucide-react';
import { api } from '../lib/api';
import type {
  AnalyticsSummary,
  Branch,
  CloudRuntimeInfo,
  DataScienceInsights,
} from '../../../shared/types/shipment';
import { InteractivePieChart, type PieSlice } from './InteractivePieChart';

interface AnalyticsViewProps {
  analytics: AnalyticsSummary | null;
  branches: Branch[];
  authToken?: string | null;
  onRequireLogin?: () => void;
  onFilterByBranch: (branchName: string) => void;
  onFilterByStatus?: (status: string, overdueOnly?: boolean) => void;
  onFilterByProduct?: (product: string) => void;
  onTrackShipment?: (shipmentId: string) => void;
}

export function AnalyticsView({
  analytics,
  branches,
  authToken,
  onRequireLogin,
  onFilterByBranch,
  onFilterByStatus,
  onFilterByProduct,
  onTrackShipment,
}: AnalyticsViewProps) {
  const [insights, setInsights] = useState<DataScienceInsights | null>(null);
  const [cloudInfo, setCloudInfo] = useState<CloudRuntimeInfo | null>(null);
  const [telemetryError, setTelemetryError] = useState('');
  const [pieMode, setPieMode] = useState<'status' | 'branch' | 'sku'>('status');
  const [syncingSupabase, setSyncingSupabase] = useState(false);
  const [supabaseSyncMsg, setSupabaseSyncMsg] = useState('');

  async function loadExtendedTelemetry() {
    setTelemetryError('');
    try {
      const [insightsRes, cloudRes] = await Promise.all([
        api.getDataScienceInsights(),
        api.getCloudInfo(),
      ]);
      setInsights(insightsRes.insights);
      setCloudInfo(cloudRes.info);
    } catch (err) {
      setTelemetryError(
        err instanceof Error ? err.message : 'Unable to fetch predictive telemetry.',
      );
    }
  }

  useEffect(() => {
    loadExtendedTelemetry();
  }, [analytics]);
  if (!analytics) {
    return (
      <div className="bg-white border border-border-beige rounded-xl p-8 text-center text-sm text-[#5A655D]">
        Loading supply chain telemetry...
      </div>
    );
  }

  const branchManagers = new Map(branches.map((b) => [b.branchName, b.manager]));
  const maxVolume = Math.max(
    1,
    ...analytics.branchBreakdown.map((b) => Math.max(b.sentCount, b.receivedCount, 1)),
  );
  const corridors = analytics.corridorBreakdown || [];
  const products = analytics.productBreakdown || [];

  const PALETTE = ['#183D32', '#285B48', '#D6A84B', '#4A7C64', '#A8BDAA', '#8C6D2E'];

  const statusPieSlices: PieSlice[] = analytics.statusDistribution.map((item) => ({
    id: item.status,
    label: item.status,
    value: item.count,
    color:
      item.status === 'Delivered'
        ? '#285B48'
        : item.status === 'Delayed'
          ? '#DC2626'
          : item.status === 'Cancelled'
            ? '#7A857D'
            : item.status === 'In Transit'
              ? '#D6A84B'
              : item.status === 'Out for Delivery'
                ? '#E0B96A'
                : item.status === 'Dispatched'
                  ? '#183D32'
                  : '#A8BDAA',
  }));

  const branchPieSlices: PieSlice[] = analytics.branchBreakdown.map((b, i) => ({
    id: b.branchName,
    label: b.branchName,
    value: b.totalBoxesMoved,
    color: PALETTE[i % PALETTE.length],
  }));

  const skuPieSlices: PieSlice[] = products.map((p, i) => ({
    id: p.product,
    label: p.product,
    value: p.totalBoxes,
    color: PALETTE[i % PALETTE.length],
  }));

  function exportAnalyticsCsv() {
    const lines = [
      'Section,Name,Shipments,BoxesMoved,Delayed,OnTimeRatePct',
      ...analytics!.branchBreakdown.map(
        (b) =>
          `Branch,${b.branchName},${b.sentCount + b.receivedCount},${b.totalBoxesMoved},${b.delayedCount},${b.onTimeRate}`,
      ),
      ...corridors.map(
        (c) =>
          `Corridor,"${c.sender} -> ${c.receiver}",${c.shipmentCount},${c.totalBoxes},${c.delayedCount},${c.onTimeRate}`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dunder-mifflin-network-analytics.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleSyncSupabase() {
    if (!authToken) {
      onRequireLogin?.();
      return;
    }
    setSyncingSupabase(true);
    setSupabaseSyncMsg('');
    try {
      const res = await api.syncSupabase(authToken);
      setSupabaseSyncMsg(
        `Synced ${res.syncedShipments} shipments, ${res.syncedEvents} events, ${res.syncedMessages} messages, and ${res.syncedInventory} inventory records to Supabase.`,
      );
    } catch (err) {
      setSupabaseSyncMsg(
        err instanceof Error ? err.message : 'Unable to sync records to Supabase.',
      );
    } finally {
      setSyncingSupabase(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-[#5A655D] font-mono tabular-nums">
          {(analytics.totalBoxesMoved ?? 0).toLocaleString()} total paper boxes tracked across{' '}
          {corridors.length} active freight corridors
        </div>
        <button
          type="button"
          onClick={exportAnalyticsCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-forest bg-white border border-border-beige rounded-lg hover:bg-muted-green/40 whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
          <span>Export Analytics CSV</span>
        </button>
      </div>
      {/* Data Science Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A655D]">Delivery Success Rate</span>
            <span className="w-8 h-8 rounded-lg bg-muted-green flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-deep-green" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-bold text-forest font-mono tabular-nums tracking-tight">
            {analytics.deliverySuccessRate}%
          </div>
          <div className="mt-1 text-xs text-[#5A655D]">
            {analytics.deliveredCount} of{' '}
            {analytics.totalShipments - analytics.cancelledCount} non-cancelled orders
          </div>
        </div>

        <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A655D]">Avg Delivery Cycle</span>
            <span className="w-8 h-8 rounded-lg bg-gold/20 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-[#9A7222]" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-bold text-forest font-mono tabular-nums tracking-tight">
            {analytics.averageDeliveryDays} days
          </div>
          <div className="mt-1 text-xs text-[#5A655D]">
            Measured across completed deliveries
          </div>
        </div>

        <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A655D]">Most Active Branch</span>
            <span className="w-8 h-8 rounded-lg bg-muted-green flex items-center justify-center shrink-0">
              <Award className="w-4 h-4 text-forest" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-bold text-forest tracking-tight">
            {analytics.mostActiveBranch}
          </div>
          <div className="mt-1 text-xs text-[#5A655D]">
            Highest combined outbound & inbound volume
          </div>
        </div>

        <button
          type="button"
          onClick={() => onFilterByStatus?.('All', true)}
          className="text-left bg-white border border-border-beige rounded-xl shadow-xs p-5 hover:border-red-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#5A655D]">Delay Exposure</span>
            <span className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4 text-red-700" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-bold text-red-700 font-mono tabular-nums tracking-tight">
            {analytics.delayedCount + analytics.overdueActiveCount}
          </div>
          <div className="mt-1 text-xs text-[#5A655D]">
            {analytics.delayedCount} flagged delayed · {analytics.overdueActiveCount} past due
          </div>
        </button>
      </div>

      {telemetryError && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-4 text-xs text-red-800"
        >
          <span>{telemetryError}</span>
          <button
            type="button"
            onClick={loadExtendedTelemetry}
            className="px-3 py-1.5 bg-white border border-red-300 rounded-lg font-medium hover:bg-red-100/50 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Branch Sent vs Received vs Delayed Bar Chart */}
        <div className="lg:col-span-7 bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-beige/80">
            <div>
              <h3 className="text-base font-semibold text-forest">
                Branch Volume & Delay Pattern
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Outbound dispatches, inbound receipts, and delayed exposure per office
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-charcoal shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-deep-green rounded-xs inline-block" />
                Sent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-sage rounded-xs inline-block" />
                Received
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-red-600 rounded-xs inline-block" />
                Delayed
              </span>
            </div>
          </div>

          <div className="mt-5 flex-1 flex items-end justify-between gap-4 pt-6 pb-2 px-2 border-b border-border-beige min-h-60">
            {analytics.branchBreakdown.map((b) => {
              const sentH = Math.round((b.sentCount / maxVolume) * 160);
              const recvH = Math.round((b.receivedCount / maxVolume) * 160);
              const delayH = Math.round((b.delayedCount / maxVolume) * 160);
              return (
                <button
                  key={b.branchName}
                  type="button"
                  onClick={() => onFilterByBranch(b.branchName)}
                  className="flex-1 flex flex-col items-center gap-2 group cursor-pointer rounded-lg p-1 hover:bg-muted-green/25 transition-colors"
                >
                  <div className="flex items-end gap-1.5 h-44">
                    <motion.div
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      title={`${b.branchName} Sent: ${b.sentCount}`}
                      style={{ height: `${Math.max(4, sentH)}px` }}
                      className="w-4 sm:w-5 bg-deep-green rounded-t-sm origin-bottom transition-opacity group-hover:opacity-90"
                    />
                    <motion.div
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.22, delay: 0.03, ease: [0.16, 1, 0.3, 1] }}
                      title={`${b.branchName} Received: ${b.receivedCount}`}
                      style={{ height: `${Math.max(4, recvH)}px` }}
                      className="w-4 sm:w-5 bg-sage rounded-t-sm origin-bottom transition-opacity group-hover:opacity-90"
                    />
                    <motion.div
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.22, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                      title={`${b.branchName} Delayed/Overdue: ${b.delayedCount}`}
                      style={{ height: `${b.delayedCount > 0 ? Math.max(6, delayH) : 2}px` }}
                      className={`w-4 sm:w-5 rounded-t-sm origin-bottom ${
                        b.delayedCount > 0 ? 'bg-red-600' : 'bg-border-beige'
                      }`}
                    />
                  </div>
                  <div className="text-center">
                    <div className="text-xs font-medium text-forest group-hover:underline">
                      {b.branchName}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#5A655D]">
                      {b.sentCount}/{b.receivedCount}/{b.delayedCount}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Pie Chart Distribution */}
        <div className="lg:col-span-5 bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col">
          <div className="pb-4 border-b border-border-beige/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-forest">
                Shipment Distribution Pie Chart
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Hover or click any slice to drill into matching consignments
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-cream border border-border-beige/70 rounded-lg self-start sm:self-auto shrink-0">
              {(
                [
                  { id: 'status', label: 'Status' },
                  { id: 'branch', label: 'Branches' },
                  { id: 'sku', label: 'SKUs' },
                ] as const
              ).map((tab) => {
                const active = pieMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPieMode(tab.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-muted-green text-forest font-semibold shadow-xs'
                        : 'text-[#5A655D] hover:text-forest'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex-1 flex flex-col justify-center">
            {pieMode === 'status' && (
              <InteractivePieChart
                slices={statusPieSlices}
                totalLabel="shipments"
                onSliceClick={(status) => onFilterByStatus?.(status)}
              />
            )}
            {pieMode === 'branch' && (
              <InteractivePieChart
                slices={branchPieSlices}
                totalLabel="boxes"
                onSliceClick={(branchName) => onFilterByBranch(branchName)}
              />
            )}
            {pieMode === 'sku' && (
              <InteractivePieChart
                slices={skuPieSlices}
                totalLabel="boxes"
                onSliceClick={(product) => onFilterByProduct?.(product)}
              />
            )}
          </div>
        </div>
      </div>

      {/* Branch Performance Ledger */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-border-beige/80">
          <h3 className="text-base font-semibold text-forest">
            Branch Logistics Ledger
          </h3>
          <p className="text-xs text-[#5A655D] mt-0.5">
            Select any branch to inspect its shipments in the management table
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-beige text-xs font-medium text-[#5A655D] bg-cream/70">
                <th className="py-3 px-5">Branch</th>
                <th className="py-3 px-4">Branch Manager</th>
                <th className="py-3 px-4 text-right">Sent</th>
                <th className="py-3 px-4 text-right">Received</th>
                <th className="py-3 px-4 text-right">Boxes Moved</th>
                <th className="py-3 px-4 text-right">Delayed / Overdue</th>
                <th className="py-3 px-5 text-right">On-Time Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-beige/60 text-sm">
              {analytics.branchBreakdown.map((b) => (
                <tr
                  key={b.branchName}
                  onClick={() => onFilterByBranch(b.branchName)}
                  className="hover:bg-muted-green/35 cursor-pointer transition-colors duration-150"
                >
                  <td className="py-3 px-5 font-medium text-deep-green">
                    {b.branchName}
                  </td>
                  <td className="py-3 px-4 text-charcoal/85">
                    {branchManagers.get(b.branchName) || '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-charcoal">
                    {b.sentCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-charcoal">
                    {b.receivedCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-charcoal">
                    {b.totalBoxesMoved.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                    {b.delayedCount}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums font-medium text-forest">
                    {b.onTimeRate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Checkpoint 2: Corridor SLA Matrix + Paper Stock Mix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-border-beige rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-border-beige/80">
            <h3 className="text-base font-semibold text-forest">
              Inter-Branch Corridor SLA Performance
            </h3>
            <p className="text-xs text-[#5A655D] mt-0.5">
              Route-level transit cycle, delay exposure, and SLA adherence across active India lanes
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-beige text-xs font-medium text-[#5A655D] bg-cream/70">
                  <th className="py-3 px-5">Corridor</th>
                  <th className="py-3 px-4 text-right">Runs</th>
                  <th className="py-3 px-4 text-right">Boxes</th>
                  <th className="py-3 px-4 text-right">Avg Cycle</th>
                  <th className="py-3 px-4 text-right">Delayed</th>
                  <th className="py-3 px-5 text-right">On-Time SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-beige/60 text-xs">
                {corridors.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#5A655D]">
                      No corridor telemetry recorded yet.
                    </td>
                  </tr>
                ) : (
                  corridors.map((c) => (
                    <tr
                      key={c.corridor}
                      onClick={() => onFilterByBranch(c.sender)}
                      className="hover:bg-muted-green/35 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-5 font-medium text-forest whitespace-nowrap">
                        {c.corridor}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-charcoal">
                        {c.shipmentCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-charcoal">
                        {c.totalBoxes.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5A655D]">
                        {c.averageDays > 0 ? `${c.averageDays}d` : 'In progress'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums ${
                          c.delayedCount > 0 ? 'text-red-700 font-semibold' : 'text-[#5A655D]'
                        }`}
                      >
                        {c.delayedCount}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-forest">
                        {c.onTimeRate}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-border-beige rounded-xl shadow-xs p-5">
          <div className="pb-4 border-b border-border-beige/80">
            <h3 className="text-base font-semibold text-forest">
              Paper Stock Volume Mix
            </h3>
            <p className="text-xs text-[#5A655D] mt-0.5">
              Share of total dispatched boxes by Dunder Mifflin SKU
            </p>
          </div>
          <div className="mt-4 space-y-3.5">
            {products.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#5A655D]">
                No product shipments recorded yet.
              </p>
            ) : (
              products.map((item) => (
                <button
                  key={item.product}
                  type="button"
                  onClick={() => onFilterByProduct?.(item.product)}
                  className="w-full text-left group cursor-pointer rounded-md p-1 -m-1 hover:bg-muted-green/25 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3 text-xs mb-1">
                    <span className="font-medium text-charcoal truncate group-hover:text-forest group-hover:underline">
                      {item.product}
                    </span>
                    <span className="font-mono tabular-nums text-[#5A655D] whitespace-nowrap">
                      {item.totalBoxes.toLocaleString()} ({item.sharePct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-cream rounded-full overflow-hidden border border-border-beige/40">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      style={{ width: `${Math.max(6, Math.round(item.sharePct))}%` }}
                      className="h-full bg-deep-green rounded-full origin-left"
                    />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Data Science: Predictive Delay Risk & Stock Coverage Model */}
      {insights && (
        <div className="bg-white border border-border-beige rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-border-beige/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg bg-muted-green flex items-center justify-center shrink-0 mt-0.5">
                <BrainCircuit className="w-4 h-4 text-forest" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-semibold text-forest">
                  Data Science: Predictive Delay Risk & Inventory Burn Model
                </h3>
                <p className="text-xs text-[#5A655D] mt-0.5">
                  {insights.modelName} · Mean load {insights.meanShipmentBoxes.toLocaleString()}{' '}
                  boxes (σ = {insights.stdDevShipmentBoxes.toLocaleString()}) ·{' '}
                  {insights.highRiskCount} high-risk active shipments
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-border-beige/70">
            <div className="lg:col-span-7 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-beige text-xs font-medium text-[#5A655D] bg-cream/70">
                    <th className="py-3 px-5">Shipment</th>
                    <th className="py-3 px-4">Corridor</th>
                    <th className="py-3 px-4 text-right">Risk Score</th>
                    <th className="py-3 px-4 text-right">Est. Slip</th>
                    <th className="py-3 px-5">Primary Statistical Driver</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-beige/60 text-xs">
                  {insights.predictions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#5A655D]">
                        No active shipments currently open for delay scoring.
                      </td>
                    </tr>
                  ) : (
                    insights.predictions.map((pred) => (
                      <tr key={pred.shipmentId} className="hover:bg-muted-green/25">
                        <td className="py-3 px-5 font-mono font-semibold text-forest whitespace-nowrap">
                          {onTrackShipment ? (
                            <button
                              type="button"
                              onClick={() => onTrackShipment(pred.shipmentId)}
                              className="hover:underline"
                            >
                              {pred.shipmentId}
                            </button>
                          ) : (
                            pred.shipmentId
                          )}
                        </td>
                        <td className="py-3 px-4 text-charcoal whitespace-nowrap">
                          {pred.corridor}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            pred.riskLevel === 'High'
                              ? 'text-red-700'
                              : pred.riskLevel === 'Moderate'
                                ? 'text-[#9A7222]'
                                : 'text-deep-green'
                          }`}
                        >
                          {pred.riskScore}/100 ({pred.riskLevel})
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5A655D] whitespace-nowrap">
                          {pred.predictedDelayDays > 0 ? `+${pred.predictedDelayDays}d` : 'On time'}
                        </td>
                        <td className="py-3 px-5 text-charcoal/85">{pred.primaryFactor}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-5 p-5 space-y-3">
              <div className="text-xs font-semibold text-forest">
                Net Stock Coverage vs Inbound Freight
              </div>
              <div className="divide-y divide-border-beige/60">
                {insights.inventoryBurnForecast.slice(0, 6).map((row) => (
                  <div
                    key={`${row.branchName}-${row.product}`}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-forest truncate">
                        {row.branchName} · {row.product}
                      </div>
                      <div className="text-[11px] text-[#5A655D] font-mono tabular-nums">
                        {row.boxesInStock} on hand + {row.inboundBoxes} inbound (min{' '}
                        {row.reorderPoint})
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold whitespace-nowrap ${
                        row.urgency === 'Critical'
                          ? 'text-red-700'
                          : row.urgency === 'Watch'
                            ? 'text-[#9A7222]'
                            : 'text-deep-green'
                      }`}
                    >
                      {row.urgency}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cloud Runtime & Portable State Snapshot */}
      {cloudInfo && (
        <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-lg bg-muted-green flex items-center justify-center shrink-0 mt-0.5">
              <Cloud className="w-4 h-4 text-forest" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-forest">
                Cloud Runtime & Portable State Snapshot
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                {cloudInfo.environment} · Node {cloudInfo.nodeVersion} · Persistent store{' '}
                {cloudInfo.storeSizeKb} KB ({cloudInfo.totalRecords.shipments} shipments,{' '}
                {cloudInfo.totalRecords.inventoryItems} SKUs, {cloudInfo.totalRecords.events} events)
              </p>
              <div className="mt-2 flex items-center gap-4 flex-wrap text-xs text-charcoal">
                <span>
                  Gemini API:{' '}
                  <strong className="text-forest">
                    {cloudInfo.services.geminiConfigured ? 'Configured' : 'Unavailable'}
                  </strong>
                </span>
                <span>
                  Google Maps:{' '}
                  <strong className="text-forest">
                    {cloudInfo.services.mapsKeyConfigured ? 'Configured' : 'Unavailable'}
                  </strong>
                </span>
                <span>
                  Supabase:{' '}
                  <strong className="text-forest">
                    {!cloudInfo.services.supabaseConfigured
                      ? 'Key Required in Secrets'
                      : cloudInfo.services.supabaseState === 'connected'
                        ? `Connected (${cloudInfo.services.supabaseRowCount ?? 0} shipments)`
                        : cloudInfo.services.supabaseState === 'auth_failed'
                          ? 'Check Service Role Key (403)'
                          : cloudInfo.services.supabaseState === 'missing_tables'
                            ? 'Run Schema SQL in Supabase'
                            : 'Configured'}
                  </strong>
                </span>
                <span>
                  Realtime Layer:{' '}
                  <strong className="text-forest">{cloudInfo.services.socketTransport}</strong>
                </span>
              </div>
              {supabaseSyncMsg && (
                <p className="mt-2 text-xs text-deep-green font-medium">{supabaseSyncMsg}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start lg:self-auto">
            {cloudInfo.services.supabaseConfigured && (
              <button
                type="button"
                disabled={syncingSupabase}
                onClick={handleSyncSupabase}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-forest bg-cream border border-border-beige rounded-lg hover:bg-muted-green/40 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-deep-green ${syncingSupabase ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{syncingSupabase ? 'Syncing...' : 'Sync All to Supabase'}</span>
              </button>
            )}
            <a
              href="/api/cloud/snapshot"
              download="dunder-mifflin-cloud-snapshot.json"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest shadow-xs transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
              <span>Download Cloud Snapshot (.json)</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
