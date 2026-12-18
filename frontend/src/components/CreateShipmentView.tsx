import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  PackagePlus,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Branch, Shipment, TrackingEvent, UserProfile } from '../../../shared/types/shipment';

const PAPER_CATALOG = [
  'A4 75 GSM Copier Paper (White)',
  'Recycled Bond Paper (30% PCW)',
  'Heavyweight Cardstock (250 GSM)',
  'Glossy Presentation Stock',
  'Letterhead Cotton Paper',
  'Legal Size Multi-Purpose Reams',
];

export interface CreateShipmentPrefill {
  sender?: string;
  receiver?: string;
  product?: string;
  quantity?: number;
  expectedDate?: string;
  notes?: string;
}

interface CreateShipmentViewProps {
  branches: Branch[];
  currentUser: UserProfile | null;
  authToken: string | null;
  prefill?: CreateShipmentPrefill | null;
  onRequireLogin: () => void;
  onCreated: (shipment: Shipment, event: TrackingEvent) => void;
  onBatchCreated?: (shipments: Shipment[], events: TrackingEvent[]) => void;
  onTrackShipment: (shipmentId: string) => void;
}

interface ParsedBatchRow {
  rowNum: number;
  sender: string;
  receiver: string;
  product: string;
  quantity: number;
  shipmentDate: string;
  expectedDate: string;
  notes: string;
  error?: string;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function CreateShipmentView({
  branches,
  currentUser,
  authToken,
  prefill,
  onRequireLogin,
  onCreated,
  onBatchCreated,
  onTrackShipment,
}: CreateShipmentViewProps) {
  const today = new Date().toISOString().slice(0, 10);
  const defaultExpected = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const defaultLater = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

  const [entryMode, setEntryMode] = useState<'single' | 'batch'>('single');

  const [sender, setSender] = useState(
    currentUser?.branch || branches[0]?.branchName || 'Bengaluru',
  );
  const [receiver, setReceiver] = useState(
    branches.find((b) => b.branchName !== (currentUser?.branch || 'Bengaluru'))
      ?.branchName || 'Mumbai',
  );
  const [product, setProduct] = useState(PAPER_CATALOG[0]);
  const [quantity, setQuantity] = useState('500');
  const [shipmentDate, setShipmentDate] = useState(today);
  const [expectedDate, setExpectedDate] = useState(defaultExpected);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdShipment, setCreatedShipment] = useState<Shipment | null>(null);

  useEffect(() => {
    if (!prefill) return;
    setEntryMode('single');
    const nextReceiver = prefill.receiver || receiver;
    const nextSender =
      prefill.sender && prefill.sender !== nextReceiver
        ? prefill.sender
        : branches.find((b) => b.branchName !== nextReceiver)?.branchName || 'Bengaluru';
    setSender(nextSender);
    if (prefill.receiver) setReceiver(prefill.receiver);
    if (prefill.product) setProduct(prefill.product);
    if (typeof prefill.quantity === 'number' && prefill.quantity > 0) {
      setQuantity(String(prefill.quantity));
    }
    if (prefill.expectedDate) setExpectedDate(prefill.expectedDate);
    if (prefill.notes) setNotes(prefill.notes);
    setCreatedShipment(null);
    setError('');
  }, [prefill]);

  // Batch mode state
  const [csvText, setCsvText] = useState('');
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [batchError, setBatchError] = useState('');
  const [createdBatch, setCreatedBatch] = useState<Shipment[]>([]);

  const validBranchNames = useMemo(
    () => new Set(branches.map((b) => b.branchName)),
    [branches],
  );

  const parsedBatch = useMemo<ParsedBatchRow[]>(() => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return [];

    const firstCells = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
    const hasHeader =
      firstCells[0]?.includes('sender') || firstCells[1]?.includes('receiver');
    const dataLines = hasHeader ? lines.slice(1) : lines;

    return dataLines.map((line, index) => {
      const cells = splitCsvLine(line);
      const rowSender = cells[0] || '';
      const rowReceiver = cells[1] || '';
      const rowProduct = cells[2] || '';
      const rowQty = Number.parseInt(cells[3] || '', 10);
      const rowShipDate = cells[4] || today;
      const rowExpDate = cells[5] || defaultExpected;
      const rowNotes = cells[6] || '';

      let rowError: string | undefined;
      if (!validBranchNames.has(rowSender) || !validBranchNames.has(rowReceiver)) {
        rowError = 'Branch must match Bengaluru, Mumbai, Delhi NCR, Hyderabad, or Kolkata.';
      } else if (rowSender === rowReceiver) {
        rowError = 'Sender and receiver must differ.';
      } else if (rowProduct.length < 2) {
        rowError = 'Product description missing.';
      } else if (!Number.isInteger(rowQty) || rowQty < 1 || rowQty > 50000) {
        rowError = 'Quantity must be 1–50,000.';
      } else if (
        !/^\d{4}-\d{2}-\d{2}$/.test(rowShipDate) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(rowExpDate)
      ) {
        rowError = 'Dates must use YYYY-MM-DD.';
      } else if (rowExpDate < rowShipDate) {
        rowError = 'Expected date precedes dispatch date.';
      }

      return {
        rowNum: index + 1,
        sender: rowSender,
        receiver: rowReceiver,
        product: rowProduct,
        quantity: Number.isFinite(rowQty) ? rowQty : 0,
        shipmentDate: rowShipDate,
        expectedDate: rowExpDate,
        notes: rowNotes,
        error: rowError,
      };
    });
  }, [csvText, validBranchNames, today, defaultExpected]);

  const validBatchRows = parsedBatch.filter((r) => !r.error);
  const hasBatchErrors = parsedBatch.some((r) => Boolean(r.error));

  function loadSampleCsv() {
    setCsvText(
      [
        'Sender,Receiver,Product,Quantity,ShipmentDate,ExpectedDate,Notes',
        `Bengaluru,Mumbai,A4 75 GSM Copier Paper (White),420,${today},${defaultExpected},Quarter-end Mumbai allocation`,
        `Mumbai,Delhi NCR,Glossy Presentation Stock,180,${today},${defaultLater},Corporate executive briefing stock`,
        `Hyderabad,Kolkata,Recycled Bond Paper (30% PCW),260,${today},${defaultLater},Eco-certified regional replenishment`,
      ].join('\n'),
    );
    setBatchError('');
    setCreatedBatch([]);
  }

  function handleCsvFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setBatchError('');
        setCreatedBatch([]);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!authToken) {
      onRequireLogin();
      return;
    }
    setError('');
    setCreatedShipment(null);

    if (sender === receiver) {
      setError('Sender and receiver branches must be different.');
      return;
    }

    const parsedQty = Number.parseInt(quantity, 10);
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      setError('Quantity must be at least 1 box.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createShipment(
        {
          sender,
          receiver,
          product,
          quantity: parsedQty,
          shipmentDate,
          expectedDate,
          notes,
        },
        authToken,
      );
      setCreatedShipment(res.shipment);
      setNotes('');
      onCreated(res.shipment, res.event);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register shipment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBatchSubmit() {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    if (validBatchRows.length === 0 || hasBatchErrors) return;
    setBatchError('');
    setCreatedBatch([]);
    setBatchSubmitting(true);
    try {
      const res = await api.createShipmentsBatch(
        validBatchRows.map((r) => ({
          sender: r.sender,
          receiver: r.receiver,
          product: r.product,
          quantity: r.quantity,
          shipmentDate: r.shipmentDate,
          expectedDate: r.expectedDate,
          notes: r.notes,
        })),
        authToken,
      );
      setCreatedBatch(res.shipments);
      setCsvText('');
      if (onBatchCreated) {
        onBatchCreated(res.shipments, res.events);
      } else {
        res.shipments.forEach((s, idx) => {
          const ev = res.events[idx];
          if (ev) onCreated(s, ev);
        });
      }
    } catch (err) {
      setBatchError(
        err instanceof Error ? err.message : 'Batch manifest import failed.',
      );
    } finally {
      setBatchSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {!currentUser && (
        <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-forest">
              Branch Authentication Required
            </h3>
            <p className="text-xs text-[#5A655D] mt-0.5">
              Sign in with your branch account to register and dispatch new paper shipments.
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

      {createdShipment && entryMode === 'single' && (
        <div className="bg-muted-green/70 border border-sage rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="w-5 h-5 text-deep-green shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-sm font-semibold text-forest">
                Shipment {createdShipment.shipmentId} Registered
              </h3>
              <p className="text-xs text-charcoal mt-0.5">
                {createdShipment.sender} → {createdShipment.receiver} ·{' '}
                {createdShipment.quantity.toLocaleString()} boxes of {createdShipment.product}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onTrackShipment(createdShipment.shipmentId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-forest bg-white border border-border-beige rounded-lg hover:bg-cream whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Open Live Tracker</span>
            <ArrowRight className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
          </button>
        </div>
      )}

      {createdBatch.length > 0 && entryMode === 'batch' && (
        <div className="bg-muted-green/70 border border-sage rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="w-5 h-5 text-deep-green shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-sm font-semibold text-forest">
                {createdBatch.length} Batch Shipments Dispatched Live
              </h3>
              <p className="text-xs text-charcoal mt-0.5 font-mono">
                {createdBatch.map((s) => s.shipmentId).join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onTrackShipment(createdBatch[0].shipmentId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-forest bg-white border border-border-beige rounded-lg hover:bg-cream whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Inspect {createdBatch[0].shipmentId}</span>
            <ArrowRight className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Mode Switcher Bar */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-forest">
            {entryMode === 'single'
              ? 'Register Paper Shipment Manifest'
              : 'Batch CSV Dispatch Import'}
          </h2>
          <p className="text-xs text-[#5A655D] mt-0.5">
            {entryMode === 'single'
              ? 'Creates a unique DM2026 tracking ID and notifies connected branch offices in real time'
              : 'Register up to 25 inter-branch paper shipments at once from CSV manifests'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-cream border border-border-beige/70 rounded-lg self-start sm:self-auto">
          {(
            [
              { id: 'single', label: 'Single Manifest' },
              { id: 'batch', label: 'Batch CSV Import' },
            ] as const
          ).map((tab) => {
            const selected = entryMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEntryMode(tab.id)}
                className={`relative px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selected ? 'text-forest font-semibold' : 'text-[#5A655D] hover:text-forest'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="create-entry-mode-tab"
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

      {entryMode === 'single' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-border-beige rounded-xl shadow-xs p-6">
            {error && (
              <div
                role="alert"
                className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Sender Branch
                  </label>
                  <select
                    value={sender}
                    onChange={(e) => setSender(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  >
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchName}>
                        {b.branchName} ({b.location})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Receiver Branch
                  </label>
                  <select
                    value={receiver}
                    onChange={(e) => setReceiver(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  >
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchName}>
                        {b.branchName} ({b.location})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Paper Product Description
                  </label>
                  <input
                    type="text"
                    required
                    value={product}
                    onChange={(e) => setProduct(e.target.value)}
                    list="paper-catalog"
                    placeholder="e.g. A4 75 GSM Copier Paper"
                    className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  />
                  <datalist id="paper-catalog">
                    {PAPER_CATALOG.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Quantity (Boxes)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={50000}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Shipment Date
                  </label>
                  <input
                    type="date"
                    required
                    value={shipmentDate}
                    onChange={(e) => setShipmentDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Expected Delivery Date
                  </label>
                  <input
                    type="date"
                    required
                    value={expectedDate}
                    onChange={(e) => setExpectedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  Dispatch Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Pallet count, dock instructions, or priority handling notes..."
                  className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border-beige/70">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 shadow-xs transition-colors"
                >
                  <PackagePlus className="w-4 h-4 text-gold" aria-hidden="true" />
                  <span>{submitting ? 'Registering...' : 'Create Shipment'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Live Manifest Summary */}
          <aside className="lg:col-span-4 bg-white border border-border-beige rounded-xl shadow-xs p-6 space-y-5">
            <div className="pb-4 border-b border-border-beige/80">
              <h3 className="text-base font-semibold text-forest">Manifest Preview</h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Summary broadcast upon submission
              </p>
            </div>

            <dl className="space-y-4 text-xs">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#5A655D]">Corridor</dt>
                <dd className="font-medium text-forest text-right">
                  {sender} → {receiver}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#5A655D]">Paper Stock</dt>
                <dd className="font-medium text-charcoal text-right truncate max-w-[180px]">
                  {product || 'Unspecified'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#5A655D]">Quantity</dt>
                <dd className="font-mono tabular-nums font-semibold text-forest">
                  {(Number.parseInt(quantity, 10) || 0).toLocaleString()} boxes
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#5A655D]">Estimated Weight</dt>
                <dd className="font-mono tabular-nums text-charcoal">
                  ~{Math.round((Number.parseInt(quantity, 10) || 0) * 12.5).toLocaleString()} kg
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#5A655D]">Pallets & Vehicle Class</dt>
                <dd className="text-right font-medium text-forest">
                  {Math.max(1, Math.ceil((Number.parseInt(quantity, 10) || 0) / 40))} pallets ·{' '}
                  {(Number.parseInt(quantity, 10) || 0) <= 250
                    ? 'Light Van'
                    : (Number.parseInt(quantity, 10) || 0) <= 550
                      ? '14ft Canter'
                      : '20ft Container'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#5A655D]">Dispatch Date</dt>
                <dd className="font-mono tabular-nums text-charcoal">{shipmentDate}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#5A655D]">Expected Delivery</dt>
                <dd className="font-mono tabular-nums text-charcoal">{expectedDate}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-border-beige/70">
                <dt className="text-[#5A655D]">Initial Status</dt>
                <dd className="font-medium text-deep-green">Created</dd>
              </div>
            </dl>
          </aside>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white border border-border-beige rounded-xl shadow-xs p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#5A655D]">
                Columns:{' '}
                <span className="font-mono text-forest">
                  Sender, Receiver, Product, Quantity, ShipmentDate, ExpectedDate, Notes
                </span>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={loadSampleCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-forest bg-cream/80 border border-border-beige rounded-lg hover:bg-muted-green/40 transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                  <span>Load Sample 3-Row Manifest</span>
                </button>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-forest bg-white border border-border-beige rounded-lg hover:bg-muted-green/40 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                  <span>Upload .csv File</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={`Sender,Receiver,Product,Quantity,ShipmentDate,ExpectedDate,Notes\nBengaluru,Mumbai,A4 75 GSM Copier Paper (White),420,${today},${defaultExpected},Quarter-end allocation`}
              className="w-full px-3.5 py-2.5 text-xs font-mono text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
            />

            {batchError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
              >
                {batchError}
              </div>
            )}

            {parsedBatch.length > 0 && (
              <div className="border border-border-beige rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 bg-cream/70 border-b border-border-beige flex items-center justify-between text-xs">
                  <span className="font-semibold text-forest">
                    Parsed Manifest Preview ({parsedBatch.length} rows)
                  </span>
                  <span className="font-mono tabular-nums text-[#5A655D]">
                    {validBatchRows.length} valid ·{' '}
                    {parsedBatch.length - validBatchRows.length} issues
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border-beige text-[#5A655D] bg-white">
                        <th className="py-2.5 px-4">Row</th>
                        <th className="py-2.5 px-3">Corridor</th>
                        <th className="py-2.5 px-3">Paper Stock</th>
                        <th className="py-2.5 px-3 text-right">Boxes</th>
                        <th className="py-2.5 px-3">Schedule</th>
                        <th className="py-2.5 px-4">Validation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-beige/60">
                      {parsedBatch.map((row) => (
                        <tr key={row.rowNum} className="hover:bg-muted-green/25">
                          <td className="py-2.5 px-4 font-mono text-[#5A655D]">
                            0{row.rowNum}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-forest whitespace-nowrap">
                            {row.sender} → {row.receiver}
                          </td>
                          <td className="py-2.5 px-3 text-charcoal truncate max-w-[200px]">
                            {row.product}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-charcoal">
                            {row.quantity.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-[#5A655D] whitespace-nowrap">
                            {row.shipmentDate} → {row.expectedDate}
                          </td>
                          <td className="py-2.5 px-4">
                            {row.error ? (
                              <span className="text-red-700 font-medium">{row.error}</span>
                            ) : (
                              <span className="text-deep-green font-medium">Ready</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 pt-2 border-t border-border-beige/70">
              <span className="text-xs text-[#5A655D]">
                Each valid row receives an auto-incremented DM2026 ID and broadcasts live via Socket.IO
              </span>
              <button
                type="button"
                disabled={
                  batchSubmitting || validBatchRows.length === 0 || hasBatchErrors
                }
                onClick={handleBatchSubmit}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 shadow-xs transition-colors whitespace-nowrap shrink-0"
              >
                <PackagePlus className="w-4 h-4 text-gold" aria-hidden="true" />
                <span>
                  {batchSubmitting
                    ? 'Dispatching Batch...'
                    : `Dispatch ${validBatchRows.length} Shipments`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

