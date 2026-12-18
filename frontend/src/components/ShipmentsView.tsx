import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Building2,
  CheckSquare,
  Download,
  Plus,
  Search,
  Send,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  SHIPMENT_STATUSES,
  type Branch,
  type Shipment,
  type ShipmentStatus,
  type TrackingEvent,
  type UserProfile,
} from '../../../shared/types/shipment';
import { isOverdue, StatusIndicator } from './StatusIndicator';

interface ShipmentsViewProps {
  shipments: Shipment[];
  branches: Branch[];
  initialBranchFilter?: string;
  initialStatusFilter?: string;
  initialOverdueOnly?: boolean;
  initialSearch?: string;
  currentUser?: UserProfile | null;
  authToken?: string | null;
  onRequireLogin?: () => void;
  onBulkUpdated?: (shipments: Shipment[], events: TrackingEvent[]) => void;
  onTrackShipment: (shipmentId: string) => void;
  onNavigateCreate: () => void;
}

type SortKey = 'shipmentId' | 'quantity' | 'shipmentDate' | 'expectedDate' | 'status';

export function ShipmentsView({
  shipments,
  branches,
  initialBranchFilter = 'All',
  initialStatusFilter = 'All',
  initialOverdueOnly = false,
  initialSearch = '',
  currentUser = null,
  authToken = null,
  onRequireLogin,
  onBulkUpdated,
  onTrackShipment,
  onNavigateCreate,
}: ShipmentsViewProps) {
  const [search, setSearch] = useState(initialSearch);
  const [senderFilter, setSenderFilter] = useState(initialBranchFilter);
  const [receiverFilter, setReceiverFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [dateFilter, setDateFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(initialOverdueOnly);
  const [myBranchOnly, setMyBranchOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('shipmentDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    setSenderFilter(initialBranchFilter);
  }, [initialBranchFilter]);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    setOverdueOnly(initialOverdueOnly);
  }, [initialOverdueOnly]);

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  // Bulk selection & update state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ShipmentStatus>('In Transit');
  const [bulkLocation, setBulkLocation] = useState(
    currentUser?.branch || 'Regional Transit Corridor',
  );
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState('');
  const [bulkError, setBulkError] = useState('');

  const overdueCount = useMemo(
    () => shipments.filter((s) => s.status === 'Delayed' || isOverdue(s)).length,
    [shipments],
  );

  const filtered = useMemo(() => {
    const list = shipments.filter((s) => {
      if (senderFilter !== 'All' && s.sender !== senderFilter) return false;
      if (receiverFilter !== 'All' && s.receiver !== receiverFilter) return false;
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (dateFilter && s.shipmentDate !== dateFilter) return false;
      if (overdueOnly && s.status !== 'Delayed' && !isOverdue(s)) return false;
      if (
        myBranchOnly &&
        currentUser &&
        s.sender !== currentUser.branch &&
        s.receiver !== currentUser.branch
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const isExceptionQuery = ['failed', 'fail', 'overdue', 'exception', 'delay', 'delayed'].some(
          (kw) => q === kw || q.includes(kw),
        );
        const match =
          s.shipmentId.toLowerCase().includes(q) ||
          s.sender.toLowerCase().includes(q) ||
          s.receiver.toLowerCase().includes(q) ||
          s.product.toLowerCase().includes(q) ||
          s.status.toLowerCase().includes(q) ||
          (s.notes || '').toLowerCase().includes(q) ||
          (isExceptionQuery &&
            (s.status === 'Delayed' || s.status === 'Cancelled' || isOverdue(s)));
        if (!match) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'quantity') {
        cmp = a.quantity - b.quantity;
      } else {
        cmp = String(a[sortKey]).localeCompare(String(b[sortKey]));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    shipments,
    senderFilter,
    receiverFilter,
    statusFilter,
    dateFilter,
    overdueOnly,
    myBranchOnly,
    currentUser,
    search,
    sortKey,
    sortDir,
  ]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((s) => selectedIds.includes(s.shipmentId));

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'quantity' ? 'desc' : 'asc');
    }
  }

  function toggleRowSelection(shipmentId: string) {
    setSelectedIds((prev) =>
      prev.includes(shipmentId)
        ? prev.filter((id) => id !== shipmentId)
        : prev.length < 25
          ? [...prev, shipmentId]
          : prev,
    );
  }

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      const filteredSet = new Set(filtered.map((s) => s.shipmentId));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds(filtered.slice(0, 25).map((s) => s.shipmentId));
    }
  }

  async function handleBulkStatusSubmit() {
    if (!authToken) {
      onRequireLogin?.();
      return;
    }
    if (selectedIds.length === 0) return;
    setBulkUpdating(true);
    setBulkError('');
    setBulkFeedback('');
    try {
      const res = await api.bulkUpdateShipmentsStatus(
        {
          shipmentIds: selectedIds,
          status: bulkStatus,
          location: bulkLocation.trim() || 'Regional Transit Corridor',
          note: `Batch checkpoint updated to ${bulkStatus}.`,
        },
        authToken,
      );
      onBulkUpdated?.(res.shipments, res.events);
      setBulkFeedback(
        `Updated ${res.shipments.length} shipments to ${bulkStatus} and broadcast live.`,
      );
      setSelectedIds([]);
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : 'Bulk status update failed.',
      );
    } finally {
      setBulkUpdating(false);
    }
  }

  function clearFilters() {
    setSearch('');
    setSenderFilter('All');
    setReceiverFilter('All');
    setStatusFilter('All');
    setDateFilter('');
    setOverdueOnly(false);
    setMyBranchOnly(false);
  }

  function exportCsv() {
    const header = [
      'Shipment ID',
      'Sender Branch',
      'Receiver Branch',
      'Product',
      'Quantity (Boxes)',
      'Status',
      'Shipment Date',
      'Expected Delivery',
    ];
    const rows = filtered.map((s) => [
      s.shipmentId,
      s.sender,
      s.receiver,
      `"${s.product.replace(/"/g, '""')}"`,
      String(s.quantity),
      s.status,
      s.shipmentDate,
      s.expectedDate,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dunder-mifflin-shipments.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Filter Controls */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-[#5A655D] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, product, or branch..."
              className="w-full pl-10 pr-3 py-2 text-sm text-charcoal bg-white border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green transition-colors"
            />
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <select
              aria-label="Filter by sender branch"
              value={senderFilter}
              onChange={(e) => setSenderFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-border-beige rounded-lg bg-white text-charcoal focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
            >
              <option value="All">Sender: All</option>
              {branches.map((b) => (
                <option key={b.branchId} value={b.branchName}>
                  From: {b.branchName}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by receiver branch"
              value={receiverFilter}
              onChange={(e) => setReceiverFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-border-beige rounded-lg bg-white text-charcoal focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
            >
              <option value="All">Receiver: All</option>
              {branches.map((b) => (
                <option key={b.branchId} value={b.branchName}>
                  To: {b.branchName}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Filter by shipment date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-border-beige rounded-lg bg-white text-charcoal font-mono focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
            />

            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-forest bg-white border border-border-beige rounded-lg hover:bg-muted-green/40 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Segmented status filter bar */}
        <div className="flex items-center justify-between gap-4 flex-wrap pt-3 border-t border-border-beige/70">
          <div className="flex items-center gap-1 p-1 bg-cream border border-border-beige/70 rounded-lg overflow-x-auto max-w-full">
            {['All', ...SHIPMENT_STATUSES].map((st) => {
              const selected = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`relative px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'text-forest font-semibold'
                      : 'text-[#5A655D] hover:text-forest'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="shipments-status-tab"
                      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                      className="absolute inset-0 bg-muted-green rounded-md shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{st}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {currentUser && (
              <button
                type="button"
                onClick={() => setMyBranchOnly((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  myBranchOnly
                    ? 'bg-muted-green text-forest border-sage'
                    : 'bg-white text-charcoal border-border-beige hover:bg-cream'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                <span>My Branch ({currentUser.branch})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setOverdueOnly((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                overdueOnly
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-white text-charcoal border-border-beige hover:bg-cream'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delayed / Overdue ({overdueCount})</span>
            </button>

            <span className="text-xs text-[#5A655D] tabular-nums">
              Showing {filtered.length} of {shipments.length}
            </span>
          </div>
        </div>
      </div>

      {/* Contextual Bulk Fleet Action Bar */}
      {(selectedIds.length > 0 || bulkFeedback || bulkError) && (
        <div className="bg-white border border-sage rounded-xl shadow-xs p-4 space-y-3">
          {bulkError && (
            <div
              role="alert"
              className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
            >
              {bulkError}
            </div>
          )}
          {bulkFeedback && (
            <div className="p-2.5 bg-muted-green/70 border border-sage rounded-lg text-xs text-forest">
              {bulkFeedback}
            </div>
          )}
          {selectedIds.length > 0 && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-forest">
                <CheckSquare className="w-4 h-4 text-deep-green" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  {selectedIds.length} shipment{selectedIds.length === 1 ? '' : 's'} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="ml-2 text-[#5A655D] font-normal hover:text-forest hover:underline"
                >
                  Clear
                </button>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <select
                  aria-label="Bulk target status"
                  value={bulkStatus}
                  onChange={(e) => setBulkStatus(e.target.value as ShipmentStatus)}
                  className="px-3 py-1.5 text-xs border border-border-beige rounded-lg bg-white text-charcoal focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                >
                  {SHIPMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label="Bulk checkpoint location"
                  value={bulkLocation}
                  onChange={(e) => setBulkLocation(e.target.value)}
                  placeholder="Checkpoint location..."
                  className="px-3 py-1.5 text-xs border border-border-beige rounded-lg bg-white text-charcoal focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                />
                <button
                  type="button"
                  disabled={bulkUpdating}
                  onClick={handleBulkStatusSubmit}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                  <span>
                    {bulkUpdating
                      ? 'Updating...'
                      : authToken
                        ? `Update ${selectedIds.length} Live`
                        : 'Sign In to Update'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Shipments Data Table */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-forest">
              No shipments match your current filters.
            </p>
            <p className="text-xs text-[#5A655D] mt-1">
              Adjust your search criteria or register a new inter-branch paper shipment.
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 text-xs font-medium text-forest border border-border-beige rounded-lg hover:bg-muted-green/40 transition-colors"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={onNavigateCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                <span>Create Shipment</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-beige text-xs font-medium text-[#5A655D] bg-cream/70">
                  <th className="py-3 pl-5 pr-2 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible shipments"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      className="rounded border-border-beige accent-deep-green cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('shipmentId')}
                      className="inline-flex items-center gap-1 hover:text-forest"
                    >
                      <span>Shipment ID</span>
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Sender</th>
                  <th className="py-3 px-4">Receiver</th>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('quantity')}
                      className="inline-flex items-center gap-1 hover:text-forest ml-auto"
                    >
                      <span>Quantity</span>
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('shipmentDate')}
                      className="inline-flex items-center gap-1 hover:text-forest"
                    >
                      <span>Dispatch Date</span>
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('expectedDate')}
                      className="inline-flex items-center gap-1 hover:text-forest"
                    >
                      <span>Expected</span>
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-forest"
                    >
                      <span>Status</span>
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-5 text-right">Track</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-beige/60 text-sm">
                {filtered.map((s) => {
                  const checked = selectedIds.includes(s.shipmentId);
                  return (
                    <tr
                      key={s.shipmentId}
                      className={`transition-colors duration-150 ${
                        checked ? 'bg-muted-green/40' : 'hover:bg-muted-green/35'
                      }`}
                    >
                      <td className="py-3 pl-5 pr-2">
                        <input
                          type="checkbox"
                          aria-label={`Select ${s.shipmentId}`}
                          checked={checked}
                          onChange={() => toggleRowSelection(s.shipmentId)}
                          className="rounded border-border-beige accent-deep-green cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-forest whitespace-nowrap">
                        {s.shipmentId}
                      </td>
                      <td className="py-3 px-4 text-charcoal whitespace-nowrap">
                        {s.sender}
                      </td>
                      <td className="py-3 px-4 text-charcoal whitespace-nowrap">
                        {s.receiver}
                      </td>
                      <td className="py-3 px-4 text-charcoal/85 max-w-xs truncate">
                        {s.product}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-charcoal whitespace-nowrap">
                        {s.quantity.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#5A655D] whitespace-nowrap">
                        {s.shipmentDate}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#5A655D] whitespace-nowrap">
                        {s.expectedDate}
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={s.status} overdue={isOverdue(s)} />
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onTrackShipment(s.shipmentId)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-deep-green hover:text-forest whitespace-nowrap"
                        >
                          <span>Inspect</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

