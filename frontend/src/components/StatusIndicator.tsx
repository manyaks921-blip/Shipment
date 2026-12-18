import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Package,
  Truck,
  XCircle,
} from 'lucide-react';
import type { Shipment, ShipmentStatus } from '../../../shared/types/shipment';

export function isOverdue(shipment: Shipment): boolean {
  if (shipment.status === 'Delivered' || shipment.status === 'Cancelled') {
    return false;
  }
  const today = new Date().toISOString().slice(0, 10);
  return shipment.expectedDate < today;
}

export function StatusIndicator({
  status,
  overdue = false,
}: {
  status: ShipmentStatus;
  overdue?: boolean;
}) {
  const effectiveDelayed = status === 'Delayed' || overdue;

  if (status === 'Delivered') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-deep-green whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Delivered</span>
      </span>
    );
  }
  if (status === 'Cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A655D] whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Cancelled</span>
      </span>
    );
  }
  if (effectiveDelayed) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status === 'Delayed' ? 'Delayed' : `${status} (Overdue)`}</span>
      </span>
    );
  }
  if (status === 'In Transit' || status === 'Out for Delivery') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A7222] whitespace-nowrap">
        <Truck className="w-3.5 h-3.5 shrink-0 text-gold" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (status === 'Dispatched') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-forest whitespace-nowrap">
        <Package className="w-3.5 h-3.5 shrink-0 text-deep-green" aria-hidden="true" />
        <span>Dispatched</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0 text-[#5A655D]" aria-hidden="true" />
      <span>Created</span>
    </span>
  );
}

export function formatShortTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
