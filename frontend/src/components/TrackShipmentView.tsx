import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  MapPin,
  Navigation,
  Search,
  Send,
  X,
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
import { ShipmentRouteMap } from './ShipmentRouteMap';
import {
  formatShortTimestamp,
  isOverdue,
  StatusIndicator,
} from './StatusIndicator';

const MILESTONE_STEPS: ShipmentStatus[] = [
  'Created',
  'Dispatched',
  'In Transit',
  'Out for Delivery',
  'Delivered',
];

interface TrackShipmentViewProps {
  selectedId: string;
  shipments: Shipment[];
  branches: Branch[];
  currentUser: UserProfile | null;
  authToken: string | null;
  onSelectId: (id: string) => void;
  onRequireLogin: () => void;
  onUpdated: (shipment: Shipment, event: TrackingEvent) => void;
}

export function TrackShipmentView({
  selectedId,
  shipments,
  branches,
  currentUser,
  authToken,
  onSelectId,
  onRequireLogin,
  onUpdated,
}: TrackShipmentViewProps) {
  const [query, setQuery] = useState(selectedId || 'DM2026001');
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [history, setHistory] = useState<TrackingEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Status update form state
  const [nextStatus, setNextStatus] = useState<ShipmentStatus>('In Transit');
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [receivingBay, setReceivingBay] = useState('');
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState('');
  const [updateMessage, setUpdateMessage] = useState('');

  // ETA reschedule state
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduling, setRescheduling] = useState(false);

  const [waybillOpen, setWaybillOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Live GPS & highway checkpoint telemetry state
  const [gpsLat, setGpsLat] = useState('');
  const [gpsLng, setGpsLng] = useState('');
  const [gpsProgressPct, setGpsProgressPct] = useState<number | undefined>(undefined);
  const [gpsSpeedKmh, setGpsSpeedKmh] = useState('60');
  const [gpsLocation, setGpsLocation] = useState('');
  const [gpsSending, setGpsSending] = useState(false);
  const [gpsWatching, setGpsWatching] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [gpsMessage, setGpsMessage] = useState('');

  function escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getVehicleClass(boxes: number): string {
    if (boxes <= 250) return 'Light Commercial Van';
    if (boxes <= 550) return '14ft Eicher Canter';
    return '20ft Freight Container';
  }

  async function fetchTracking(targetId: string) {
    const clean = targetId.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getShipmentDetail(clean);
      setShipment(res.shipment);
      setHistory(res.history);
      setNextStatus(suggestNextStatus(res.shipment.status));
      setLocation(res.shipment.receiver);
      setRescheduleDate(res.shipment.expectedDate);
      if (res.shipment.telemetry) {
        setGpsLat(res.shipment.telemetry.lat.toFixed(5));
        setGpsLng(res.shipment.telemetry.lng.toFixed(5));
        setGpsProgressPct(res.shipment.telemetry.progressPct);
        setGpsSpeedKmh(String(res.shipment.telemetry.speedKmh));
        setGpsLocation(res.shipment.telemetry.locationName);
      }
      setRescheduleOpen(false);
      onSelectId(res.shipment.shipmentId);
    } catch (err) {
      setShipment(null);
      setHistory([]);
      setError(err instanceof Error ? err.message : 'Shipment lookup failed.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const target = selectedId || 'DM2026001';
    setQuery(target);
    setGpsWatching(false);
    fetchTracking(target);
  }, [selectedId]);

  // Keep current tracked shipment synced when live Socket.IO updates arrive in parent state
  useEffect(() => {
    if (!shipment) return;
    const liveMatch = shipments.find((s) => s.shipmentId === shipment.shipmentId);
    if (liveMatch && liveMatch.updatedAt !== shipment.updatedAt) {
      setShipment(liveMatch);
      if (liveMatch.telemetry) {
        setGpsLat(liveMatch.telemetry.lat.toFixed(5));
        setGpsLng(liveMatch.telemetry.lng.toFixed(5));
        setGpsProgressPct(liveMatch.telemetry.progressPct);
        setGpsSpeedKmh(String(liveMatch.telemetry.speedKmh));
        setGpsLocation(liveMatch.telemetry.locationName);
      }
      api
        .getShipmentDetail(shipment.shipmentId)
        .then((res) => setHistory(res.history))
        .catch(() => {});
    }
  }, [shipments]);

  function suggestNextStatus(current: ShipmentStatus): ShipmentStatus {
    const idx = MILESTONE_STEPS.indexOf(current);
    if (idx >= 0 && idx < MILESTONE_STEPS.length - 1) {
      return MILESTONE_STEPS[idx + 1];
    }
    return current;
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    fetchTracking(query);
  }

  async function handleStatusSubmit(e: FormEvent) {
    e.preventDefault();
    if (!shipment || !authToken) return;
    setUpdating(true);
    setUpdateError('');
    setUpdateMessage('');
    try {
      const res = await api.updateShipmentStatus(
        shipment.shipmentId,
        {
          status: nextStatus,
          location: location.trim() || shipment.receiver,
          note: note.trim(),
          recipientName: nextStatus === 'Delivered' ? recipientName.trim() : undefined,
          receivingBay: nextStatus === 'Delivered' ? receivingBay.trim() : undefined,
        },
        authToken,
      );
      setShipment(res.shipment);
      setHistory((prev) => [...prev, res.event]);
      setNote('');
      setRecipientName('');
      setReceivingBay('');
      setUpdateMessage(`Status updated to ${res.shipment.status} and broadcast live.`);
      onUpdated(res.shipment, res.event);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setUpdating(false);
    }
  }

  async function handleRescheduleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!shipment || !authToken || !rescheduleDate) return;
    setRescheduling(true);
    setUpdateError('');
    setUpdateMessage('');
    try {
      const res = await api.rescheduleShipment(
        shipment.shipmentId,
        {
          expectedDate: rescheduleDate,
          reason: rescheduleReason.trim(),
        },
        authToken,
      );
      setShipment(res.shipment);
      setHistory((prev) => [...prev, res.event]);
      setRescheduleOpen(false);
      setRescheduleReason('');
      setUpdateMessage(`Expected delivery rescheduled to ${res.shipment.expectedDate}.`);
      onUpdated(res.shipment, res.event);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Failed to reschedule expected delivery.');
    } finally {
      setRescheduling(false);
    }
  }

  async function pushQuickStatus(targetStatus: ShipmentStatus, defaultNote: string) {
    if (!shipment || !authToken) return;
    setUpdating(true);
    setUpdateError('');
    setUpdateMessage('');
    const checkpointLocation =
      targetStatus === 'Delivered' || targetStatus === 'Out for Delivery'
        ? shipment.receiver
        : targetStatus === 'Dispatched'
          ? shipment.sender
          : location.trim() || `${shipment.sender}–${shipment.receiver} Corridor`;
    try {
      const res = await api.updateShipmentStatus(
        shipment.shipmentId,
        {
          status: targetStatus,
          location: checkpointLocation,
          note: note.trim() || defaultNote,
        },
        authToken,
      );
      setShipment(res.shipment);
      setHistory((prev) => [...prev, res.event]);
      setNextStatus(suggestNextStatus(res.shipment.status));
      setNote('');
      setUpdateMessage(`Status updated to ${res.shipment.status} and broadcast live.`);
      onUpdated(res.shipment, res.event);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setUpdating(false);
    }
  }

  async function submitGpsTelemetry(payload: {
    lat: number;
    lng: number;
    progressPct?: number;
    speedKmh?: number;
    locationName?: string;
    source: 'gps-device' | 'highway-checkpoint';
    logEvent?: boolean;
  }) {
    if (!shipment || !authToken) return;
    setGpsSending(true);
    setGpsError('');
    setGpsMessage('');
    try {
      const res = await api.updateShipmentTelemetry(
        shipment.shipmentId,
        payload,
        authToken,
      );
      setShipment(res.shipment);
      if (res.event) {
        setHistory((prev) => [...prev, res.event!]);
        onUpdated(res.shipment, res.event);
      }
      setGpsMessage(
        `GPS position updated (${payload.lat.toFixed(4)}°N, ${payload.lng.toFixed(4)}°E) and broadcast live.`,
      );
    } catch (err) {
      setGpsError(
        err instanceof Error ? err.message : 'Failed to broadcast GPS telemetry.',
      );
    } finally {
      setGpsSending(false);
    }
  }

  function handleDeviceGpsPing() {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('Browser Geolocation is not supported on this device.');
      return;
    }
    setGpsSending(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const speedKmh =
          typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
            ? Math.round(pos.coords.speed * 3.6)
            : Number(gpsSpeedKmh) || 58;
        setGpsLat(lat.toFixed(5));
        setGpsLng(lng.toFixed(5));
        setGpsProgressPct(undefined);
        void submitGpsTelemetry({
          lat,
          lng,
          speedKmh,
          locationName: gpsLocation.trim() || `Device GPS (${lat.toFixed(3)}°N, ${lng.toFixed(3)}°E)`,
          source: 'gps-device',
          logEvent: true,
        });
      },
      (geoErr) => {
        setGpsSending(false);
        setGpsError(geoErr.message || 'Unable to read device GPS location.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
    );
  }

  useEffect(() => {
    if (!gpsWatching || !shipment || !authToken || !navigator.geolocation) return;
    let lastSentAt = 0;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentAt < 4000) return;
        lastSentAt = now;
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const speedKmh =
          typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
            ? Math.round(pos.coords.speed * 3.6)
            : 55;
        setGpsLat(lat.toFixed(5));
        setGpsLng(lng.toFixed(5));
        void submitGpsTelemetry({
          lat,
          lng,
          speedKmh,
          locationName: `Live GPS Stream (${lat.toFixed(3)}°N, ${lng.toFixed(3)}°E)`,
          source: 'gps-device',
          logEvent: false,
        });
      },
      (err) => {
        setGpsError(err.message || 'Live GPS stream interrupted.');
        setGpsWatching(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000 },
    );
    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [gpsWatching, shipment?.shipmentId, authToken]);

  function handleCheckpointGpsSubmit(e: FormEvent) {
    e.preventDefault();
    if (!authToken) {
      onRequireLogin();
      return;
    }
    const lat = Number(gpsLat);
    const lng = Number(gpsLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setGpsError('Enter valid numeric latitude and longitude coordinates.');
      return;
    }
    void submitGpsTelemetry({
      lat,
      lng,
      progressPct: gpsProgressPct,
      speedKmh: Number(gpsSpeedKmh) || 58,
      locationName: gpsLocation.trim() || `${shipment?.sender} → ${shipment?.receiver} Highway`,
      source: 'highway-checkpoint',
      logEvent: true,
    });
  }

  function handleCopySummary() {
    if (!shipment) return;
    const summary = `${shipment.shipmentId} | ${shipment.sender} -> ${shipment.receiver} | ${shipment.quantity} boxes (${shipment.product}) | Status: ${shipment.status} | Expected: ${shipment.expectedDate}`;
    navigator.clipboard?.writeText(summary).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 2000);
  }

  function downloadWaybillHtml() {
    if (!shipment) return;
    const senderBranch = branches.find((b) => b.branchName === shipment.sender);
    const receiverBranch = branches.find((b) => b.branchName === shipment.receiver);
    const weightKg = Math.round(shipment.quantity * 12.5);
    const pallets = Math.max(1, Math.ceil(shipment.quantity / 40));
    const vehicleClass = getVehicleClass(shipment.quantity);
    const rows = history
      .map(
        (h) =>
          `<tr><td>${escapeHtml(formatShortTimestamp(h.updatedAt))}</td><td>${escapeHtml(h.status)}</td><td>${escapeHtml(h.location)}</td><td>${escapeHtml(h.note)} (${escapeHtml(h.updatedBy)})</td></tr>`,
      )
      .join('');
    const podHtml = shipment.proofOfDelivery
      ? `<div style="margin-top:16px;padding:14px 16px;background:#DCE8DF;border:1px solid #A8BDAA;border-radius:8px;font-size:13px;"><strong>Proof of Delivery Signed:</strong> ${escapeHtml(shipment.proofOfDelivery.recipientName)} · Bay: ${escapeHtml(shipment.proofOfDelivery.receivingBay)} · Logged ${escapeHtml(formatShortTimestamp(shipment.proofOfDelivery.signedAt))}</div>`
      : '';
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Waybill ${escapeHtml(shipment.shipmentId)}</title><style>body{font-family:system-ui,sans-serif;background:#F5F1E8;color:#292D28;padding:32px;max-width:820px;margin:auto}header{background:#183D32;color:#fff;padding:24px;border-radius:10px}h1{margin:0;font-size:20px}table{width:100%;border-collapse:collapse;background:#fff;margin-top:20px;border:1px solid #E5DFD2}th,td{padding:10px 12px;border-bottom:1px solid #E5DFD2;text-align:left;font-size:13px}th{background:#F5F1E8;color:#183D32}.meta{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:20px;background:#fff;padding:20px;border:1px solid #E5DFD2;border-radius:10px}</style></head><body><header><h1>Dunder Mifflin India — Consignment Waybill</h1><p style="margin:6px 0 0;color:#D6A84B;font-family:monospace">${escapeHtml(shipment.shipmentId)} · Seal: ${escapeHtml(verificationSeal)} · Status: ${escapeHtml(shipment.status)}</p></header><section class="meta"><div><strong>Sender Branch</strong><p>${escapeHtml(shipment.sender)} (${escapeHtml(senderBranch?.location || 'India')})<br/>Mgr: ${escapeHtml(senderBranch?.manager || 'Dispatch')}</p></div><div><strong>Receiver Branch</strong><p>${escapeHtml(shipment.receiver)} (${escapeHtml(receiverBranch?.location || 'India')})<br/>Mgr: ${escapeHtml(receiverBranch?.manager || 'Receiving')}</p></div><div><strong>Paper Stock & Freight Load</strong><p>${escapeHtml(shipment.product)}<br/>${shipment.quantity.toLocaleString()} boxes (~${weightKg.toLocaleString()} kg · ${pallets} pallets · ${escapeHtml(vehicleClass)})</p></div><div><strong>Dispatch & Schedule</strong><p>Dispatched: ${escapeHtml(shipment.shipmentDate)}<br/>Expected Delivery: ${escapeHtml(shipment.expectedDate)}</p></div></section>${podHtml}<table><thead><tr><th>Timestamp</th><th>Status</th><th>Location</th><th>Checkpoint Log</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `waybill-${shipment.shipmentId}.html`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const currentStepIndex = shipment ? MILESTONE_STEPS.indexOf(shipment.status) : -1;
  const overdue = shipment ? isOverdue(shipment) : false;
  const nextMilestone =
    currentStepIndex >= 0 && currentStepIndex < MILESTONE_STEPS.length - 1
      ? MILESTONE_STEPS[currentStepIndex + 1]
      : null;

  const verificationSeal = shipment
    ? `DM-SEAL-${shipment.shipmentId.slice(-3)}-${String(
        (shipment.quantity * 37 + shipment.sender.charCodeAt(0) * 19 + history.length * 13) %
          9000 +
          1000,
      )}`
    : '';

  const daysUntilExpected = shipment
    ? Math.round(
        (new Date(shipment.expectedDate).getTime() -
          new Date(new Date().toISOString().slice(0, 10)).getTime()) /
          86400000,
      )
    : 0;

  return (
    <div className="space-y-6">
      {/* Search bar */}
      <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#5A655D] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter Shipment Tracking ID (e.g. DM2026001)"
              className="w-full pl-10 pr-4 py-2.5 text-sm font-mono text-charcoal bg-white border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 text-sm font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 whitespace-nowrap shrink-0 shadow-xs transition-colors"
          >
            {loading ? 'Searching...' : 'Track Shipment'}
          </button>
        </form>

        <div className="mt-3.5 flex items-center gap-3 flex-wrap text-xs text-[#5A655D]">
          <span>Quick lookup:</span>
          {shipments.slice(0, 5).map((s, idx) => (
            <span key={s.shipmentId} className="inline-flex items-center gap-3">
              {idx > 0 && (
                <span className="text-border-beige" aria-hidden="true">
                  ·
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setQuery(s.shipmentId);
                  fetchTracking(s.shipmentId);
                }}
                className={`font-mono hover:underline ${
                  shipment?.shipmentId === s.shipmentId
                    ? 'text-deep-green font-semibold'
                    : 'text-charcoal'
                }`}
              >
                {s.shipmentId}
              </button>
            </span>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-white border border-red-200 rounded-xl shadow-xs p-5 space-y-3 text-sm text-red-700"
        >
          <div className="flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => fetchTracking(query)}
              className="px-3 py-1.5 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100/70 whitespace-nowrap"
            >
              Retry Lookup
            </button>
          </div>
          {(() => {
            const q = query.trim().toLowerCase();
            const isExc = ['failed', 'fail', 'overdue', 'exception', 'delay', 'delayed'].some(
              (kw) => q === kw || q.includes(kw),
            );
            const fallbackMatches = shipments
              .filter(
                (s) =>
                  s.shipmentId.toLowerCase().includes(q) ||
                  s.sender.toLowerCase().includes(q) ||
                  s.receiver.toLowerCase().includes(q) ||
                  s.status.toLowerCase().includes(q) ||
                  (isExc &&
                    (s.status === 'Delayed' || s.status === 'Cancelled' || isOverdue(s))),
              )
              .slice(0, 5);
            if (fallbackMatches.length === 0) return null;
            return (
              <div className="pt-2 border-t border-red-100 text-xs text-charcoal flex items-center gap-2 flex-wrap">
                <span className="text-[#5A655D]">Matching shipments:</span>
                {fallbackMatches.map((m) => (
                  <button
                    key={m.shipmentId}
                    type="button"
                    onClick={() => {
                      setQuery(m.shipmentId);
                      fetchTracking(m.shipmentId);
                    }}
                    className="px-2.5 py-1 font-mono font-semibold text-forest bg-cream border border-border-beige rounded-md hover:bg-muted-green/50"
                  >
                    {m.shipmentId} ({m.status})
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {shipment && (
        <>
          {/* Shipment Header + Stepper */}
          <div className="bg-white border border-border-beige rounded-xl shadow-xs p-6">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-border-beige/80">
              <div>
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="text-xl font-semibold text-forest font-mono">
                    {shipment.shipmentId}
                  </h2>
                  <span className="text-border-beige" aria-hidden="true">
                    ·
                  </span>
                  <StatusIndicator status={shipment.status} overdue={overdue} />
                </div>
                <p className="text-sm text-charcoal mt-1.5">
                  <span className="font-medium">{shipment.sender}</span>
                  <span className="mx-2 text-sage" aria-hidden="true">
                    →
                  </span>
                  <span className="font-medium">{shipment.receiver}</span>
                  <span className="mx-2 text-border-beige" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums">
                    {shipment.quantity.toLocaleString()} boxes
                  </span>
                  <span className="mx-2 text-border-beige" aria-hidden="true">
                    ·
                  </span>
                  <span>{shipment.product}</span>
                  <span className="mx-2 text-border-beige" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-[#5A655D]">
                    ~{Math.round(shipment.quantity * 12.5).toLocaleString()} kg ·{' '}
                    {Math.max(1, Math.ceil(shipment.quantity / 40))} pallets
                  </span>
                </p>
                {shipment.proofOfDelivery && (
                  <div className="mt-2.5 inline-flex items-center gap-2 text-xs text-deep-green bg-muted-green/55 border border-sage px-3 py-1.5 rounded-lg">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Signed by <strong className="text-forest">{shipment.proofOfDelivery.recipientName}</strong> at{' '}
                      {shipment.proofOfDelivery.receivingBay} (
                      {formatShortTimestamp(shipment.proofOfDelivery.signedAt)})
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:items-end gap-3 shrink-0">
                <div className="flex items-center gap-6 text-xs text-[#5A655D]">
                  <div>
                    <div>Shipment Date</div>
                    <div className="font-mono text-sm text-forest mt-0.5 tabular-nums">
                      {shipment.shipmentDate}
                    </div>
                  </div>
                  <div>
                    <div>Expected Delivery</div>
                    <div
                      className={`font-mono text-sm mt-0.5 tabular-nums ${
                        overdue ? 'text-red-700 font-semibold' : 'text-forest'
                      }`}
                    >
                      {shipment.expectedDate}
                    </div>
                  </div>
                  <div>
                    <div>SLA Window</div>
                    <div
                      className={`font-mono text-sm mt-0.5 tabular-nums ${
                        shipment.status === 'Delivered'
                          ? 'text-deep-green font-medium'
                          : overdue
                            ? 'text-red-700 font-semibold'
                            : 'text-forest'
                      }`}
                    >
                      {shipment.status === 'Delivered'
                        ? 'Completed'
                        : daysUntilExpected < 0
                          ? `${Math.abs(daysUntilExpected)}d overdue`
                          : daysUntilExpected === 0
                            ? 'Due today'
                            : `${daysUntilExpected}d remaining`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {currentUser &&
                    shipment.status !== 'Delivered' &&
                    shipment.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => setRescheduleOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-forest bg-cream/80 border border-border-beige rounded-lg hover:bg-muted-green/45 transition-colors whitespace-nowrap"
                      >
                        <CalendarClock className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                        <span>{rescheduleOpen ? 'Cancel Reschedule' : 'Reschedule ETA'}</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-forest bg-cream/80 border border-border-beige rounded-lg hover:bg-muted-green/45 transition-colors whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                    <span>{copiedId ? 'Copied Summary' : 'Copy Summary'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaybillOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-forest rounded-lg hover:bg-deep-green transition-colors whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                    <span>Waybill Manifest</span>
                  </button>
                </div>
              </div>
            </div>

            {rescheduleOpen && currentUser && authToken && (
              <form
                onSubmit={handleRescheduleSubmit}
                className="mt-5 p-4 bg-cream/70 border border-border-beige rounded-lg flex flex-col sm:flex-row sm:items-end gap-3"
              >
                <div>
                  <label className="block text-xs font-medium text-forest mb-1">
                    New Expected Delivery Date
                  </label>
                  <input
                    type="date"
                    required
                    min={shipment.shipmentDate}
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                    className="px-3 py-1.5 text-xs font-mono text-charcoal bg-white border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-medium text-forest mb-1">
                    Schedule Revision Reason (Optional)
                  </label>
                  <input
                    type="text"
                    value={rescheduleReason}
                    onChange={(e) => setRescheduleReason(e.target.value)}
                    placeholder="e.g. Toll corridor re-routing or customer dock request"
                    className="w-full px-3 py-1.5 text-xs text-charcoal bg-white border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  />
                </div>
                <button
                  type="submit"
                  disabled={rescheduling}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 whitespace-nowrap transition-colors"
                >
                  {rescheduling ? 'Saving...' : 'Save Revised ETA'}
                </button>
              </form>
            )}

            {(shipment.status === 'Delayed' || overdue) && (
              <div className="mt-5 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span className="font-semibold">Schedule Exception: </span>
                  {shipment.status === 'Delayed'
                    ? 'Carrier reported a transit delay on this corridor.'
                    : `Expected delivery date (${shipment.expectedDate}) has passed while shipment remains ${shipment.status}.`}
                  {shipment.notes ? ` Note: ${shipment.notes}` : ''}
                </div>
              </div>
            )}

            {/* Interactive Milestone Stepper */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-5 gap-3">
              {MILESTONE_STEPS.map((step, index) => {
                const isCompleted =
                  shipment.status === 'Delivered' ||
                  (currentStepIndex >= 0 && index < currentStepIndex);
                const isCurrent =
                  shipment.status !== 'Delivered' && index === currentStepIndex;
                const isSelectedTarget = nextStatus === step && Boolean(currentUser);

                return (
                  <motion.button
                    key={step}
                    type="button"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -1 }}
                    transition={{ duration: 0.16, delay: index * 0.03, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => {
                      if (!currentUser || !authToken) {
                        onRequireLogin();
                        return;
                      }
                      setNextStatus(step);
                      if (step === 'Created' || step === 'Dispatched') {
                        setLocation(shipment.sender);
                      } else if (step === 'Out for Delivery' || step === 'Delivered') {
                        setLocation(shipment.receiver);
                      }
                    }}
                    className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelectedTarget
                        ? 'border-forest ring-2 ring-deep-green/20 bg-muted-green/45'
                        : isCurrent
                          ? 'border-gold bg-gold/12 hover:border-forest/50'
                          : isCompleted
                            ? 'border-sage bg-muted-green/55 hover:border-deep-green'
                            : 'border-border-beige bg-cream/60 hover:border-sage'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span
                        className={`w-6 h-6 rounded-md font-mono text-[11px] flex items-center justify-center ${
                          isCurrent
                            ? 'bg-forest text-gold'
                            : isCompleted
                              ? 'bg-deep-green text-white'
                              : 'bg-border-beige/80 text-[#5A655D]'
                        }`}
                      >
                        {isCompleted ? (
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          `0${index + 1}`
                        )}
                      </span>
                      <span
                        className={`text-[11px] ${
                          isCurrent
                            ? 'text-[#9A7222] font-semibold'
                            : isCompleted
                              ? 'text-deep-green font-medium'
                              : 'text-[#5A655D]'
                        }`}
                      >
                        {isCompleted
                          ? 'Completed'
                          : isCurrent
                            ? 'Current'
                            : 'Pending'}
                      </span>
                    </div>
                    <div className="mt-2.5 text-sm font-medium text-forest">{step}</div>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Interactive Corridor Route Map */}
          <div className="space-y-2.5">
            <ShipmentRouteMap
              shipment={shipment}
              branches={branches}
              onRoutePointSelected={(pt) => {
                setGpsLat(pt.lat.toFixed(5));
                setGpsLng(pt.lng.toFixed(5));
                setGpsProgressPct(pt.progressPct);
                setGpsLocation(
                  `${shipment.sender} → ${shipment.receiver} Highway (${pt.progressPct}%)`,
                );
                setGpsError('');
                setGpsMessage(
                  `Selected highway waypoint at ${pt.progressPct}% (${pt.lat.toFixed(4)}°N, ${pt.lng.toFixed(4)}°E).`,
                );
              }}
            />

            <div className="bg-white border border-border-beige rounded-xl shadow-xs px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#5A655D]">
                {gpsMessage ? (
                  <span className="text-forest font-medium">{gpsMessage}</span>
                ) : gpsError ? (
                  <span className="text-red-700 font-medium">{gpsError}</span>
                ) : (
                  <span>
                    Trucks move strictly on real GPS pings or checkpoint broadcasts (no simulated loop). Click the highway line above or ping your device GPS.
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {!currentUser || !authToken ? (
                  <button
                    type="button"
                    onClick={onRequireLogin}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest transition-colors whitespace-nowrap"
                  >
                    <Navigation className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                    <span>Sign In to Broadcast GPS</span>
                  </button>
                ) : (
                  <>
                    {gpsProgressPct !== undefined && gpsLat && gpsLng && (
                      <button
                        type="button"
                        disabled={gpsSending}
                        onClick={() => {
                          const lat = Number(gpsLat);
                          const lng = Number(gpsLng);
                          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
                          void submitGpsTelemetry({
                            lat,
                            lng,
                            progressPct: gpsProgressPct,
                            speedKmh: Number(gpsSpeedKmh) || 60,
                            locationName:
                              gpsLocation.trim() ||
                              `${shipment.sender} → ${shipment.receiver} Highway (${gpsProgressPct}%)`,
                            source: 'highway-checkpoint',
                            logEvent: true,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-forest rounded-lg hover:bg-deep-green disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        <MapPin className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                        <span>
                          {gpsSending
                            ? 'Moving Truck...'
                            : `Move Truck to ${gpsProgressPct}% Waypoint`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={gpsSending}
                      onClick={handleDeviceGpsPing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-forest bg-muted-green/70 border border-sage rounded-lg hover:bg-muted-green disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      <Navigation className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                      <span>Check In My Device GPS</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Two-column: Live Status Updater + Tracking History */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-border-beige rounded-xl shadow-xs p-5">
              <h3 className="text-base font-semibold text-forest">
                Update Transit Checkpoint
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Changes broadcast instantly to all connected branch dashboards
              </p>

              {!currentUser || !authToken ? (
                <div className="mt-4 p-4 bg-cream/70 border border-border-beige rounded-lg">
                  <p className="text-xs text-charcoal leading-relaxed">
                    Sign in with a branch employee or administrator account to dispatch or confirm
                    delivery for <span className="font-mono font-semibold text-forest">{shipment.shipmentId}</span>.
                  </p>
                  <button
                    type="button"
                    onClick={onRequireLogin}
                    className="mt-3 px-4 py-2 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest transition-colors"
                  >
                    Sign In to Update Status
                  </button>
                </div>
              ) : (
                <form onSubmit={handleStatusSubmit} className="mt-4 space-y-3.5">
                  {updateError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                      {updateError}
                    </div>
                  )}
                  {updateMessage && (
                    <div className="p-2.5 bg-muted-green/70 border border-sage rounded-lg text-xs text-forest">
                      {updateMessage}
                    </div>
                  )}

                  {(nextMilestone ||
                    (shipment.status !== 'Delivered' && shipment.status !== 'Cancelled')) && (
                    <div className="pb-3 border-b border-border-beige/70 space-y-2">
                      <div className="text-[11px] font-medium text-[#5A655D]">
                        One-Click Milestone Actions
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {nextMilestone && (
                          <button
                            type="button"
                            disabled={updating}
                            onClick={() =>
                              pushQuickStatus(
                                nextMilestone,
                                `Milestone advanced to ${nextMilestone}.`,
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-forest bg-muted-green/70 border border-sage rounded-lg hover:bg-muted-green disabled:opacity-60 transition-colors"
                          >
                            <span>Advance to {nextMilestone}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                          </button>
                        )}
                        {shipment.status === 'Delayed' && (
                          <button
                            type="button"
                            disabled={updating}
                            onClick={() =>
                              pushQuickStatus(
                                'In Transit',
                                'Corridor delay cleared; shipment resumed active transit.',
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-forest bg-muted-green/70 border border-sage rounded-lg hover:bg-muted-green disabled:opacity-60 transition-colors"
                          >
                            <span>Clear Delay & Resume Transit</span>
                            <ArrowRight className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                          </button>
                        )}
                        {shipment.status !== 'Delayed' &&
                          shipment.status !== 'Delivered' &&
                          shipment.status !== 'Cancelled' && (
                            <button
                              type="button"
                              disabled={updating}
                              onClick={() =>
                                pushQuickStatus(
                                  'Delayed',
                                  'Transit delay flagged by branch operator.',
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100/70 disabled:opacity-60 transition-colors"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Flag Delay</span>
                            </button>
                          )}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-charcoal mb-1">
                      New Status
                    </label>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as ShipmentStatus)}
                      className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                    >
                      {SHIPMENT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-charcoal mb-1">
                      Checkpoint Branch or Corridor
                    </label>
                    <div className="relative">
                      <MapPin
                        className="w-4 h-4 text-[#5A655D] absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        required
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        list="branch-locations"
                        placeholder="e.g. Mumbai or NH-48 Expressway"
                        className="w-full pl-9 pr-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                      />
                      <datalist id="branch-locations">
                        {branches.map((b) => (
                          <option key={b.branchId} value={b.branchName} />
                        ))}
                        <option value="Regional Transit Corridor" />
                      </datalist>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-charcoal mb-1">
                      Operator Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Manifest checked or receiver signature..."
                      className="w-full px-3 py-2 text-sm text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                    />
                  </div>

                  {nextStatus === 'Delivered' && (
                    <div className="p-3.5 bg-muted-green/40 border border-sage rounded-lg space-y-2.5">
                      <div className="text-xs font-semibold text-forest">
                        Proof of Delivery Sign-Off (Credits {shipment.receiver} Stock)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">
                            Recipient Name
                          </label>
                          <input
                            type="text"
                            value={recipientName}
                            onChange={(e) => setRecipientName(e.target.value)}
                            placeholder="e.g. Ananya Iyer"
                            className="w-full px-2.5 py-1.5 text-xs text-charcoal bg-white border border-border-beige rounded-md focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">
                            Receiving Bay
                          </label>
                          <input
                            type="text"
                            value={receivingBay}
                            onChange={(e) => setReceivingBay(e.target.value)}
                            placeholder="e.g. Bay 3 · Main Dock"
                            className="w-full px-2.5 py-1.5 text-xs text-charcoal bg-white border border-border-beige rounded-md focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={updating}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 shadow-xs transition-colors"
                  >
                    <Send className="w-4 h-4 text-gold" aria-hidden="true" />
                    <span>{updating ? 'Broadcasting...' : 'Push Real-Time Update'}</span>
                  </button>
                </form>
              )}

              {/* Real Vehicle GPS & Highway Checkpoint Controls */}
              <div className="mt-6 pt-5 border-t border-border-beige/80">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-forest">
                      Live Vehicle GPS Telemetry
                    </h4>
                    <p className="text-[11px] text-[#5A655D] mt-0.5">
                      Broadcast device GPS or highway route coordinates to all connected maps
                    </p>
                  </div>
                  <Navigation className="w-4 h-4 text-[#9A7222] shrink-0" aria-hidden="true" />
                </div>

                {currentUser && authToken ? (
                  <div className="mt-3 space-y-3">
                    {gpsError && (
                      <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                        {gpsError}
                      </div>
                    )}
                    {gpsMessage && (
                      <div className="p-2.5 bg-muted-green/70 border border-sage rounded-lg text-xs text-forest">
                        {gpsMessage}
                      </div>
                    )}

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        disabled={gpsSending}
                        onClick={handleDeviceGpsPing}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-forest bg-muted-green/70 border border-sage rounded-lg hover:bg-muted-green disabled:opacity-60 transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                        <span>Check In My Device GPS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setGpsWatching((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          gpsWatching
                            ? 'bg-forest text-white border-forest'
                            : 'bg-cream text-forest border-border-beige hover:bg-muted-green/50'
                        }`}
                      >
                        <span>{gpsWatching ? 'Stop Live GPS Stream' : 'Start Live GPS Stream'}</span>
                      </button>
                    </div>

                    <form onSubmit={handleCheckpointGpsSubmit} className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">
                            Lat
                          </label>
                          <input
                            type="number"
                            step="any"
                            required
                            value={gpsLat}
                            onChange={(e) => {
                              setGpsLat(e.target.value);
                              setGpsProgressPct(undefined);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs font-mono text-charcoal border border-border-beige rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">
                            Lng
                          </label>
                          <input
                            type="number"
                            step="any"
                            required
                            value={gpsLng}
                            onChange={(e) => {
                              setGpsLng(e.target.value);
                              setGpsProgressPct(undefined);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs font-mono text-charcoal border border-border-beige rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">
                            Speed (km/h)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={140}
                            value={gpsSpeedKmh}
                            onChange={(e) => setGpsSpeedKmh(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono text-charcoal border border-border-beige rounded-md"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-charcoal mb-1">
                          Highway Checkpoint Label
                        </label>
                        <input
                          type="text"
                          value={gpsLocation}
                          onChange={(e) => setGpsLocation(e.target.value)}
                          placeholder="e.g. NH-48 Hubballi Toll Plaza"
                          className="w-full px-2.5 py-1.5 text-xs text-charcoal border border-border-beige rounded-md"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={gpsSending}
                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-forest rounded-lg hover:bg-deep-green disabled:opacity-60 transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                        <span>{gpsSending ? 'Broadcasting GPS...' : 'Broadcast GPS Position'}</span>
                      </button>
                    </form>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-[#5A655D]">
                    Sign in to stream live device GPS or log highway waypoint coordinates.
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-border-beige rounded-xl shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-border-beige/80">
                <h3 className="text-base font-semibold text-forest">
                  Shipment Audit History
                </h3>
                <p className="text-xs text-[#5A655D] mt-0.5">
                  Chronological log of all branch handoffs and status events
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border-beige text-xs font-medium text-[#5A655D] bg-cream/70">
                      <th className="py-3 px-5">Timestamp</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Location</th>
                      <th className="py-3 px-5">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-beige/60 text-xs">
                    {history.map((h) => (
                      <tr key={h.trackingId} className="hover:bg-muted-green/35 transition-colors">
                        <td className="py-3 px-5 font-mono tabular-nums text-[#5A655D] whitespace-nowrap">
                          {formatShortTimestamp(h.updatedAt)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={h.status} />
                        </td>
                        <td className="py-3 px-4 font-medium text-forest whitespace-nowrap">
                          {h.location}
                        </td>
                        <td className="py-3 px-5 text-charcoal">
                          <div>{h.note}</div>
                          <div className="text-[11px] text-[#5A655D] mt-0.5">
                            Logged by {h.updatedBy}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Printable / Downloadable Waybill Preview Modal */}
          <AnimatePresence>
            {waybillOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="fixed inset-0 z-50 bg-forest/55 backdrop-blur-[1px] flex items-center justify-center p-4"
                onClick={() => setWaybillOpen(false)}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.97, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97, y: 8 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white border border-border-beige rounded-xl shadow-xl max-w-2xl w-full overflow-hidden"
                >
                  <div className="bg-forest text-white px-6 py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-mono text-gold">
                        DUNDER MIFFLIN INDIA · CONSIGNMENT WAYBILL · {verificationSeal}
                      </div>
                      <h3 className="text-lg font-semibold text-white mt-0.5 font-mono">
                        {shipment.shipmentId}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWaybillOpen(false)}
                      className="p-1.5 rounded-lg text-sage hover:text-white hover:bg-deep-green"
                      aria-label="Close waybill preview"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="p-4 bg-cream/65 border border-border-beige rounded-lg">
                        <div className="text-[#5A655D]">Origin Branch</div>
                        <div className="text-sm font-semibold text-forest mt-1">
                          {shipment.sender}
                        </div>
                        <div className="text-charcoal mt-0.5">
                          Manager:{' '}
                          {branches.find((b) => b.branchName === shipment.sender)?.manager ||
                            'Branch Dispatch'}
                        </div>
                      </div>
                      <div className="p-4 bg-cream/65 border border-border-beige rounded-lg">
                        <div className="text-[#5A655D]">Destination Branch</div>
                        <div className="text-sm font-semibold text-forest mt-1">
                          {shipment.receiver}
                        </div>
                        <div className="text-charcoal mt-0.5">
                          Manager:{' '}
                          {branches.find((b) => b.branchName === shipment.receiver)
                            ?.manager || 'Branch Receiving'}
                        </div>
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs border-y border-border-beige py-4">
                      <div>
                        <dt className="text-[#5A655D]">Paper Stock</dt>
                        <dd className="font-medium text-forest mt-1">{shipment.product}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5A655D]">Boxes & Load</dt>
                        <dd className="font-mono tabular-nums font-medium text-forest mt-1">
                          {shipment.quantity.toLocaleString()} (~
                          {Math.round(shipment.quantity * 12.5).toLocaleString()} kg)
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5A655D]">Pallets & Fleet Class</dt>
                        <dd className="font-medium text-charcoal mt-1">
                          {Math.max(1, Math.ceil(shipment.quantity / 40))} pallets ·{' '}
                          {getVehicleClass(shipment.quantity)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5A655D]">Dispatch Date</dt>
                        <dd className="font-mono tabular-nums text-charcoal mt-1">
                          {shipment.shipmentDate}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5A655D]">Expected Delivery</dt>
                        <dd className="font-mono tabular-nums text-charcoal mt-1">
                          {shipment.expectedDate}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5A655D]">Consignment Barcode</dt>
                        <dd className="mt-1">
                          <svg
                            viewBox="0 0 180 28"
                            className="w-40 h-7 bg-white border border-border-beige rounded px-1.5 py-0.5"
                            role="img"
                            aria-label={`Consignment barcode for ${shipment.shipmentId}`}
                          >
                            {`${shipment.shipmentId}-${verificationSeal}`
                              .split('')
                              .map((ch, idx) => {
                                const code = ch.charCodeAt(0);
                                const x = 4 + idx * 7.2;
                                const w = (code % 3) + 1.4;
                                return (
                                  <rect
                                    key={idx}
                                    x={x}
                                    y={3}
                                    width={w}
                                    height={22}
                                    fill={idx % 7 === 0 ? '#D6A84B' : '#183D32'}
                                  />
                                );
                              })}
                          </svg>
                        </dd>
                      </div>
                    </dl>

                    {shipment.proofOfDelivery && (
                      <div className="p-3.5 bg-muted-green/55 border border-sage rounded-lg text-xs text-forest flex items-center justify-between gap-3 flex-wrap">
                        <span>
                          <strong>Proof of Delivery:</strong> Signed by{' '}
                          {shipment.proofOfDelivery.recipientName} (
                          {shipment.proofOfDelivery.receivingBay})
                        </span>
                        <span className="font-mono tabular-nums text-[#5A655D]">
                          {formatShortTimestamp(shipment.proofOfDelivery.signedAt)}
                        </span>
                      </div>
                    )}

                    <div>
                      <div className="text-xs font-semibold text-forest mb-2">
                        Verified Checkpoint Chain ({history.length})
                      </div>
                      <div className="divide-y divide-border-beige/60 border border-border-beige rounded-lg">
                        {history.map((h) => (
                          <div
                            key={h.trackingId}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-forest">{h.status}</span>
                              <span className="mx-1.5 text-sage">·</span>
                              <span className="text-charcoal">{h.location}</span>
                            </div>
                            <span className="font-mono tabular-nums text-[#5A655D] whitespace-nowrap">
                              {formatShortTimestamp(h.updatedAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="px-6 py-4 bg-cream/70 border-t border-border-beige flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setWaybillOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-forest bg-white border border-border-beige rounded-lg hover:bg-muted-green/40 transition-colors"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={downloadWaybillHtml}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest shadow-xs transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                      <span>Download Printable Waybill</span>
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}
