import type { Branch, Shipment, ShipmentTelemetry } from '../../../shared/types/shipment';
import { isOverdue } from '../components/StatusIndicator';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface SvgPoint {
  x: number;
  y: number;
}

export interface TruckMotionProfile {
  isMovingStatus: boolean;
  isDelayed: boolean;
  isDelivered: boolean;
  isCreated: boolean;
  phaseLabel: string;
}

export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

export function getShipmentMotionProfile(shipment: Shipment): TruckMotionProfile {
  const overdue = isOverdue(shipment);
  const delayed = shipment.status === 'Delayed' || overdue;

  if (shipment.status === 'Cancelled') {
    return {
      isMovingStatus: false,
      isDelayed: false,
      isDelivered: false,
      isCreated: false,
      phaseLabel: 'Dispatch cancelled',
    };
  }

  if (shipment.status === 'Delivered') {
    return {
      isMovingStatus: false,
      isDelayed: false,
      isDelivered: true,
      isCreated: false,
      phaseLabel: 'Delivered at destination dock',
    };
  }

  if (delayed) {
    return {
      isMovingStatus: true,
      isDelayed: true,
      isDelivered: false,
      isCreated: false,
      phaseLabel: 'Delayed · Corridor hold',
    };
  }

  switch (shipment.status) {
    case 'Created':
      return {
        isMovingStatus: false,
        isDelayed: false,
        isDelivered: false,
        isCreated: true,
        phaseLabel: 'Staged at origin bay',
      };
    case 'Dispatched':
      return {
        isMovingStatus: true,
        isDelayed: false,
        isDelivered: false,
        isCreated: false,
        phaseLabel: 'Dispatched from origin hub',
      };
    case 'In Transit':
      return {
        isMovingStatus: true,
        isDelayed: false,
        isDelivered: false,
        isCreated: false,
        phaseLabel: 'In transit on highway corridor',
      };
    case 'Out for Delivery':
      return {
        isMovingStatus: true,
        isDelayed: false,
        isDelivered: false,
        isCreated: false,
        phaseLabel: 'Out for local branch delivery',
      };
    default:
      return {
        isMovingStatus: true,
        isDelayed: false,
        isDelivered: false,
        isCreated: false,
        phaseLabel: 'Active transit',
      };
  }
}

export function getAuthoritativeProgress(shipment: Shipment): number {
  if (typeof shipment.telemetry?.progressPct === 'number') {
    return Math.max(0, Math.min(1, shipment.telemetry.progressPct / 100));
  }
  switch (shipment.status) {
    case 'Created':
    case 'Cancelled':
      return 0;
    case 'Dispatched':
      return 0.15;
    case 'In Transit':
      return 0.52;
    case 'Out for Delivery':
      return 0.91;
    case 'Delivered':
      return 1;
    case 'Delayed':
      return 0.48;
    default:
      return 0.5;
  }
}

export function getAuthoritativeTelemetry(
  shipment: Shipment,
  branchesByName: Record<string, Branch>,
): ShipmentTelemetry {
  if (shipment.telemetry) {
    return shipment.telemetry;
  }
  const from = branchesByName[shipment.sender];
  const to = branchesByName[shipment.receiver];
  const progress = getAuthoritativeProgress(shipment);
  const fLat = from?.coordinates.lat ?? 21.1458;
  const fLng = from?.coordinates.lng ?? 79.0882;
  const tLat = to?.coordinates.lat ?? fLat;
  const tLng = to?.coordinates.lng ?? fLng;

  return {
    lat: fLat + (tLat - fLat) * progress,
    lng: fLng + (tLng - fLng) * progress,
    progressPct: Math.round(progress * 100),
    speedKmh: shipment.status === 'Delivered' || shipment.status === 'Created' ? 0 : 58,
    headingDeg: Math.round((Math.atan2(-(tLat - fLat), tLng - fLng) * 180) / Math.PI),
    locationName: `${shipment.sender} → ${shipment.receiver}`,
    vehicleNumber: 'IN-DM-FLEET',
    driverName: 'Assigned Driver',
    source: 'corridor-schedule',
    updatedAt: shipment.updatedAt,
  };
}

export function samplePolylineAtProgress(
  path: LatLngPoint[],
  progress: number,
): {
  position: LatLngPoint;
  angleDeg: number;
  traveledPath: LatLngPoint[];
} {
  if (path.length === 0) {
    return {
      position: { lat: 21.1458, lng: 79.0882 },
      angleDeg: 0,
      traveledPath: [],
    };
  }
  if (path.length === 1) {
    return {
      position: path[0],
      angleDeg: 0,
      traveledPath: [path[0]],
    };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  const segLengths: number[] = [];
  let totalLength = 0;

  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i];
    const b = path[i + 1];
    const avgLatRad = (((a.lat + b.lat) / 2) * Math.PI) / 180;
    const dx = (b.lng - a.lng) * Math.cos(avgLatRad);
    const dy = b.lat - a.lat;
    const d = Math.hypot(dx, dy);
    segLengths.push(d);
    totalLength += d;
  }

  if (totalLength === 0) {
    return {
      position: path[0],
      angleDeg: 0,
      traveledPath: [path[0]],
    };
  }

  const targetDist = clamped * totalLength;
  let accumulated = 0;
  const traveledPath: LatLngPoint[] = [path[0]];

  for (let i = 0; i < segLengths.length; i += 1) {
    const segLen = segLengths[i];
    const a = path[i];
    const b = path[i + 1];

    if (accumulated + segLen >= targetDist || i === segLengths.length - 1) {
      const localT =
        segLen > 0 ? Math.max(0, Math.min(1, (targetDist - accumulated) / segLen)) : 0;
      const position: LatLngPoint = {
        lat: a.lat + (b.lat - a.lat) * localT,
        lng: a.lng + (b.lng - a.lng) * localT,
      };
      traveledPath.push(position);

      const avgLatRad = (((a.lat + b.lat) / 2) * Math.PI) / 180;
      const screenDx = (b.lng - a.lng) * Math.cos(avgLatRad);
      const screenDy = -(b.lat - a.lat);
      const angleDeg = (Math.atan2(screenDy, screenDx) * 180) / Math.PI;

      return { position, angleDeg, traveledPath };
    }

    accumulated += segLen;
    traveledPath.push(b);
  }

  return {
    position: path[path.length - 1],
    angleDeg: 0,
    traveledPath: path,
  };
}

export function sampleSvgSegment(
  from: SvgPoint,
  to: SvgPoint,
  progress: number,
  curveFactor = 0,
): {
  x: number;
  y: number;
  angleDeg: number;
  controlPoint: SvgPoint;
} {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  const cx = (from.x + to.x) / 2 + px * len * curveFactor;
  const cy = (from.y + to.y) / 2 + py * len * curveFactor;

  const t = Math.max(0, Math.min(1, progress));
  const inv = 1 - t;
  const x = inv * inv * from.x + 2 * inv * t * cx + t * t * to.x;
  const y = inv * inv * from.y + 2 * inv * t * cy + t * t * to.y;

  const tx = 2 * inv * (cx - from.x) + 2 * t * (to.x - cx);
  const ty = 2 * inv * (cy - from.y) + 2 * t * (to.y - cy);
  const angleDeg = (Math.atan2(ty, tx) * 180) / Math.PI;

  return { x, y, angleDeg, controlPoint: { x: cx, y: cy } };
}

export function getTruckTransformForAngle(angleDeg: number): string {
  const normalized = (((angleDeg + 180) % 360) + 360) % 360 - 180;
  const flipY = Math.abs(normalized) > 90;
  return flipY
    ? `rotate(${normalized.toFixed(1)}deg) scaleY(-1)`
    : `rotate(${normalized.toFixed(1)}deg)`;
}
