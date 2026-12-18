import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation, Truck } from 'lucide-react';
import type { Branch, Shipment } from '../../../shared/types/shipment';
import { formatShortTimestamp, isOverdue } from './StatusIndicator';
import {
  createGoogleMapsTruckOverlay,
  type TruckOverlayHandle,
} from '../lib/googleTruckOverlay';
import {
  easeOutCubic,
  getAuthoritativeProgress,
  getAuthoritativeTelemetry,
  getShipmentMotionProfile,
  samplePolylineAtProgress,
  type LatLngPoint,
} from '../lib/truckMotion';

const INDIA_CENTER = { lat: 21.1458, lng: 79.0882 };
const MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';

interface CachedCorridorRoute {
  path: LatLngPoint[];
  distanceKm: number;
  durationHours: number;
}

const corridorRouteCache: Record<string, CachedCorridorRoute> = {};
const corridorInFlight: Record<string, Promise<CachedCorridorRoute | null>> = {};

interface BranchNetworkMapProps {
  branches: Branch[];
  shipments: Shipment[];
  onSelectShipment: (shipmentId: string) => void;
  onSelectBranch: (branchName: string) => void;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}

function useAdvancedMarkersAvailable(): boolean {
  const map = useMap();
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!map) {
      setAvailable(false);
      return;
    }

    const sync = () => {
      const caps = map.getMapCapabilities?.();
      setAvailable(Boolean(caps?.isAdvancedMarkersAvailable));
    };

    sync();
    const listener = map.addListener('mapcapabilities_changed', sync);
    return () => {
      listener.remove();
    };
  }, [map]);

  return available;
}

function BranchInfoContent({
  branch,
  activeOutbound,
  activeInbound,
  onSelectBranch,
}: {
  branch: Branch;
  activeOutbound: number;
  activeInbound: number;
  onSelectBranch: (branchName: string) => void;
}) {
  return (
    <div className="p-1 text-charcoal">
      <div className="text-sm font-semibold text-forest">{branch.branchName}</div>
      <div className="text-xs text-[#5A655D]">
        {branch.location} · Mgr: {branch.manager}
      </div>
      <div className="mt-2 text-xs text-charcoal font-mono tabular-nums">
        {activeOutbound} outbound · {activeInbound} inbound active
      </div>
      <button
        type="button"
        onClick={() => onSelectBranch(branch.branchName)}
        className="mt-2.5 px-2.5 py-1 text-xs font-medium text-white bg-deep-green rounded hover:bg-forest"
      >
        View Branch Shipments
      </button>
    </div>
  );
}

function BranchAdvancedMarker({
  branch,
  activeOutbound,
  activeInbound,
  isOpen,
  onOpen,
  onClose,
  onSelectBranch,
}: {
  branch: Branch;
  activeOutbound: number;
  activeInbound: number;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelectBranch: (branchName: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: branch.coordinates.lat, lng: branch.coordinates.lng }}
        title={`${branch.branchName} (${branch.location})`}
        onClick={onOpen}
      >
        <Pin
          background="#183D32"
          borderColor="#F5F1E8"
          glyphColor="#D6A84B"
          scale={1.05}
        />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={230}>
          <BranchInfoContent
            branch={branch}
            activeOutbound={activeOutbound}
            activeInbound={activeInbound}
            onSelectBranch={onSelectBranch}
          />
        </InfoWindow>
      )}
    </>
  );
}

function BranchVectorCircleMarker({
  branch,
  activeOutbound,
  activeInbound,
  isOpen,
  onOpen,
  onClose,
  onSelectBranch,
}: {
  branch: Branch;
  activeOutbound: number;
  activeInbound: number;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelectBranch: (branchName: string) => void;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const circleRef = useRef<google.maps.Circle | null>(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  const lat = branch.coordinates.lat;
  const lng = branch.coordinates.lng;

  useEffect(() => {
    if (!map || !mapsLib) return;

    const getRadius = () => {
      const z = map.getZoom() ?? 4.8;
      return Math.max(1500, Math.round(1023000 / Math.pow(2, z)));
    };

    const circle = new mapsLib.Circle({
      center: { lat, lng },
      radius: getRadius(),
      fillColor: '#183D32',
      fillOpacity: 0.92,
      strokeColor: '#D6A84B',
      strokeOpacity: 1,
      strokeWeight: 2.5,
      clickable: true,
      zIndex: 10,
      map,
    });
    circleRef.current = circle;

    const clickListener = circle.addListener('click', () => {
      onOpenRef.current();
    });
    const zoomListener = map.addListener('zoom_changed', () => {
      circle.setRadius(getRadius());
    });

    return () => {
      clickListener.remove();
      zoomListener.remove();
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, mapsLib, lat, lng]);

  if (!isOpen) return null;

  return (
    <InfoWindow
      position={{ lat, lng }}
      onCloseClick={onClose}
      maxWidth={230}
    >
      <BranchInfoContent
        branch={branch}
        activeOutbound={activeOutbound}
        activeInbound={activeInbound}
        onSelectBranch={onSelectBranch}
      />
    </InfoWindow>
  );
}

function BranchMarkersLayer({
  branches,
  activeShipments,
  openBranchId,
  setOpenBranchId,
  onSelectBranch,
}: {
  branches: Branch[];
  activeShipments: Shipment[];
  openBranchId: string | null;
  setOpenBranchId: (id: string | null) => void;
  onSelectBranch: (branchName: string) => void;
}) {
  const advancedMarkersAvailable = useAdvancedMarkersAvailable();

  return (
    <>
      {branches.map((branch) => {
        const activeOutbound = activeShipments.filter(
          (s) => s.sender === branch.branchName,
        ).length;
        const activeInbound = activeShipments.filter(
          (s) => s.receiver === branch.branchName,
        ).length;
        const isOpen = openBranchId === branch.branchId;

        if (advancedMarkersAvailable) {
          return (
            <BranchAdvancedMarker
              key={`am-${branch.branchId}`}
              branch={branch}
              activeOutbound={activeOutbound}
              activeInbound={activeInbound}
              isOpen={isOpen}
              onOpen={() => setOpenBranchId(branch.branchId)}
              onClose={() => setOpenBranchId(null)}
              onSelectBranch={onSelectBranch}
            />
          );
        }

        return (
          <BranchVectorCircleMarker
            key={`vec-${branch.branchId}`}
            branch={branch}
            activeOutbound={activeOutbound}
            activeInbound={activeInbound}
            isOpen={isOpen}
            onOpen={() => setOpenBranchId(branch.branchId)}
            onClose={() => setOpenBranchId(null)}
            onSelectBranch={onSelectBranch}
          />
        );
      })}
    </>
  );
}

interface TruckAnimState {
  currentProgress: number;
  startProgress: number;
  targetProgress: number;
  currentLat: number;
  currentLng: number;
  startLat: number;
  startLng: number;
  targetLat: number;
  targetLng: number;
  startTimeMs: number;
  durationMs: number;
}

function ActiveCorridorOverlay({
  branchesByName,
  activeShipments,
  focusedShipment,
  reducedMotion,
  onFocusShipment,
  onRouteMetrics,
}: {
  branchesByName: Record<string, Branch>;
  activeShipments: Shipment[];
  focusedShipment: Shipment | null;
  reducedMotion: boolean;
  onFocusShipment: (id: string) => void;
  onRouteMetrics: (info: { distanceKm: number; durationHours: number } | null) => void;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const routesLib = useMapsLibrary('routes');

  const corridorPolylinesRef = useRef<google.maps.Polyline[]>([]);
  const focusedTrailRef = useRef<google.maps.Polyline | null>(null);
  const truckOverlaysRef = useRef<Record<string, TruckOverlayHandle>>({});
  const animStateRef = useRef<Record<string, TruckAnimState>>({});
  const failedRouteKeysRef = useRef<Record<string, boolean>>({});
  const [routeCacheVersion, setRouteCacheVersion] = useState(0);

  const onFocusRef = useRef(onFocusShipment);
  const onMetricsRef = useRef(onRouteMetrics);
  onFocusRef.current = onFocusShipment;
  onMetricsRef.current = onRouteMetrics;

  const uniqueCorridorKeys = useMemo(() => {
    const keys: string[] = [];
    const seen: Record<string, boolean> = {};
    for (const s of activeShipments) {
      const from = branchesByName[s.sender];
      const to = branchesByName[s.receiver];
      if (!from || !to) continue;
      const key = `${from.coordinates.lat},${from.coordinates.lng}->${to.coordinates.lat},${to.coordinates.lng}`;
      if (!seen[key]) {
        seen[key] = true;
        keys.push(key);
      }
    }
    return keys.sort();
  }, [activeShipments, branchesByName]);

  const uniqueCorridorsSignature = uniqueCorridorKeys.join('|');

  // Compute real driving routes for each unique active corridor via Google Maps Routes API
  useEffect(() => {
    if (!map || !routesLib || uniqueCorridorKeys.length === 0) return;

    let cancelled = false;

    for (const key of uniqueCorridorKeys) {
      if (corridorRouteCache[key] || failedRouteKeysRef.current[key]) continue;

      const [originPart, destPart] = key.split('->');
      const [oLat, oLng] = originPart.split(',').map(Number);
      const [dLat, dLng] = destPart.split(',').map(Number);

      let promise = corridorInFlight[key];
      if (!promise) {
        promise = routesLib.Route.computeRoutes({
          origin: { lat: oLat, lng: oLng },
          destination: { lat: dLat, lng: dLng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis'],
        })
          .then(({ routes }) => {
            delete corridorInFlight[key];
            if (!routes || routes.length === 0) return null;
            const route = routes[0];
            const path: LatLngPoint[] = Array.isArray(route.path)
              ? route.path.map((pt) => {
                  const rawLat = (pt as unknown as { lat: number | (() => number) }).lat;
                  const rawLng = (pt as unknown as { lng: number | (() => number) }).lng;
                  return {
                    lat: typeof rawLat === 'function' ? rawLat.call(pt) : Number(rawLat),
                    lng: typeof rawLng === 'function' ? rawLng.call(pt) : Number(rawLng),
                  };
                })
              : [];
            if (path.length < 2) {
              const tempLines = route.createPolylines();
              for (const l of tempLines) {
                const pts = l.getPath().getArray();
                for (const p of pts) {
                  path.push({ lat: p.lat(), lng: p.lng() });
                }
              }
            }
            const distanceKm = route.distanceMeters
              ? Math.round(route.distanceMeters / 1000)
              : 0;
            const durationHours = route.durationMillis
              ? Math.round((route.durationMillis / 3600000) * 10) / 10
              : 0;
            const cached: CachedCorridorRoute = {
              path:
                path.length >= 2
                  ? path
                  : [
                      { lat: oLat, lng: oLng },
                      { lat: dLat, lng: dLng },
                    ],
              distanceKm,
              durationHours,
            };
            corridorRouteCache[key] = cached;
            return cached;
          })
          .catch((err: unknown) => {
            delete corridorInFlight[key];
            failedRouteKeysRef.current[key] = true;
            const msg = err instanceof Error ? err.message : String(err);
            if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            return null;
          });
        corridorInFlight[key] = promise;
      }

      promise.then((res) => {
        if (!cancelled && res) {
          setRouteCacheVersion((v) => v + 1);
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, uniqueCorridorsSignature, uniqueCorridorKeys]);

  // Update focused route distance & duration metrics
  useEffect(() => {
    if (!focusedShipment) {
      onMetricsRef.current(null);
      return;
    }
    const from = branchesByName[focusedShipment.sender];
    const to = branchesByName[focusedShipment.receiver];
    if (!from || !to) {
      onMetricsRef.current(null);
      return;
    }
    const key = `${from.coordinates.lat},${from.coordinates.lng}->${to.coordinates.lat},${to.coordinates.lng}`;
    const cached = corridorRouteCache[key];
    if (cached && cached.distanceKm > 0) {
      onMetricsRef.current({
        distanceKm: cached.distanceKm,
        durationHours: cached.durationHours,
      });
    } else {
      onMetricsRef.current(null);
    }
  }, [focusedShipment, branchesByName, routeCacheVersion]);

  const getPathForShipment = useCallback(
    (s: Shipment): LatLngPoint[] | null => {
      const from = branchesByName[s.sender];
      const to = branchesByName[s.receiver];
      if (!from || !to) return null;
      const key = `${from.coordinates.lat},${from.coordinates.lng}->${to.coordinates.lat},${to.coordinates.lng}`;
      if (corridorRouteCache[key]?.path?.length) {
        return corridorRouteCache[key].path;
      }
      return [
        { lat: from.coordinates.lat, lng: from.coordinates.lng },
        { lat: to.coordinates.lat, lng: to.coordinates.lng },
      ];
    },
    [branchesByName],
  );

  // Draw real highway polylines for active corridors
  useEffect(() => {
    corridorPolylinesRef.current.forEach((p) => p.setMap(null));
    corridorPolylinesRef.current = [];
    if (!map || !mapsLib) return;

    const created: google.maps.Polyline[] = [];
    for (const s of activeShipments) {
      const path = getPathForShipment(s);
      if (!path) continue;
      const delayed = s.status === 'Delayed' || isOverdue(s);
      const isFocused = focusedShipment?.shipmentId === s.shipmentId;
      const line = new mapsLib.Polyline({
        path,
        strokeColor: delayed ? '#DC2626' : isFocused ? '#183D32' : '#285B48',
        strokeOpacity: isFocused ? 0.55 : 0.42,
        strokeWeight: isFocused ? 4.5 : delayed ? 2.8 : 2.2,
        zIndex: isFocused ? 15 : 5,
        map,
      });
      line.addListener('click', () => {
        onFocusRef.current(s.shipmentId);
      });
      created.push(line);
    }
    corridorPolylinesRef.current = created;

    return () => {
      created.forEach((p) => p.setMap(null));
    };
  }, [map, mapsLib, activeShipments, getPathForShipment, focusedShipment?.shipmentId, routeCacheVersion]);

  // Create truck overlays once per active shipment set & update target positions smoothly when server telemetry changes
  useEffect(() => {
    if (!map || !mapsLib) return;

    if (!focusedTrailRef.current) {
      focusedTrailRef.current = new mapsLib.Polyline({
        path: [],
        strokeColor: '#D6A84B',
        strokeOpacity: 0.95,
        strokeWeight: 4,
        clickable: false,
        zIndex: 25,
        map,
      });
    }

    const activeIds: Record<string, boolean> = {};
    const nowMs = performance.now();

    for (const s of activeShipments) {
      activeIds[s.shipmentId] = true;
      const path = getPathForShipment(s);
      if (!path) continue;

      const delayed = s.status === 'Delayed' || isOverdue(s);
      const isFocused = focusedShipment?.shipmentId === s.shipmentId;
      const profile = getShipmentMotionProfile(s);
      const telemetry = getAuthoritativeTelemetry(s, branchesByName);
      const targetProgress = getAuthoritativeProgress(s);

      const prevAnim = animStateRef.current[s.shipmentId];
      const progressChanged =
        prevAnim && Math.abs(prevAnim.targetProgress - targetProgress) > 0.002;
      const coordsChanged =
        prevAnim &&
        (Math.abs(prevAnim.targetLat - telemetry.lat) > 0.00015 ||
          Math.abs(prevAnim.targetLng - telemetry.lng) > 0.00015);

      if (!prevAnim) {
        animStateRef.current[s.shipmentId] = {
          currentProgress: targetProgress,
          startProgress: targetProgress,
          targetProgress,
          currentLat: telemetry.lat,
          currentLng: telemetry.lng,
          startLat: telemetry.lat,
          startLng: telemetry.lng,
          targetLat: telemetry.lat,
          targetLng: telemetry.lng,
          startTimeMs: nowMs,
          durationMs: 0,
        };
      } else if (progressChanged || coordsChanged) {
        animStateRef.current[s.shipmentId] = {
          currentProgress: prevAnim.currentProgress,
          startProgress: prevAnim.currentProgress,
          targetProgress,
          currentLat: prevAnim.currentLat,
          currentLng: prevAnim.currentLng,
          startLat: prevAnim.currentLat,
          startLng: prevAnim.currentLng,
          targetLat: telemetry.lat,
          targetLng: telemetry.lng,
          startTimeMs: nowMs,
          durationMs: reducedMotion ? 0 : 1400,
        };
      }

      const anim = animStateRef.current[s.shipmentId];
      const sampled = samplePolylineAtProgress(path, anim.currentProgress);
      const pos =
        telemetry.source === 'gps-device'
          ? { lat: anim.currentLat, lng: anim.currentLng }
          : sampled.position;

      const existingOverlay = truckOverlaysRef.current[s.shipmentId];
      const tooltip = `${s.shipmentId} (${telemetry.vehicleNumber}) · ${s.sender} → ${s.receiver} · ${telemetry.progressPct}%`;

      if (existingOverlay) {
        existingOverlay.update({
          position: pos,
          angleDeg: sampled.angleDeg,
          delayed,
          focused: isFocused,
          isMoving: profile.isMovingStatus && telemetry.speedKmh > 0,
          showLabel: isFocused || delayed,
          tooltip,
        });
      } else {
        const handle = createGoogleMapsTruckOverlay(map, {
          shipmentId: s.shipmentId,
          position: pos,
          angleDeg: sampled.angleDeg,
          delayed,
          focused: isFocused,
          isMoving: profile.isMovingStatus && telemetry.speedKmh > 0,
          showLabel: isFocused || delayed,
          tooltip,
          onClick: () => onFocusRef.current(s.shipmentId),
        });
        if (handle) {
          truckOverlaysRef.current[s.shipmentId] = handle;
        }
      }
    }

    // Remove overlays for shipments no longer active
    for (const id of Object.keys(truckOverlaysRef.current)) {
      if (!activeIds[id]) {
        truckOverlaysRef.current[id].destroy();
        delete truckOverlaysRef.current[id];
        delete animStateRef.current[id];
      }
    }

    // Smooth ease-out transition ONLY while any truck is interpolating to a new real server coordinate
    let rafId = 0;
    const stepTransition = (frameNow: number) => {
      let anyAnimating = false;

      for (const s of activeShipments) {
        const anim = animStateRef.current[s.shipmentId];
        const handle = truckOverlaysRef.current[s.shipmentId];
        const path = getPathForShipment(s);
        if (!anim || !handle || !path) continue;

        const delayed = s.status === 'Delayed' || isOverdue(s);
        const isFocused = focusedShipment?.shipmentId === s.shipmentId;
        const profile = getShipmentMotionProfile(s);
        const telemetry = getAuthoritativeTelemetry(s, branchesByName);

        let p = anim.targetProgress;
        let lat = anim.targetLat;
        let lng = anim.targetLng;
        if (anim.durationMs > 0) {
          const elapsed = frameNow - anim.startTimeMs;
          const t = Math.min(1, elapsed / anim.durationMs);
          if (t < 1) {
            anyAnimating = true;
            const eased = easeOutCubic(t);
            p = anim.startProgress + (anim.targetProgress - anim.startProgress) * eased;
            lat = anim.startLat + (anim.targetLat - anim.startLat) * eased;
            lng = anim.startLng + (anim.targetLng - anim.startLng) * eased;
          } else {
            anim.durationMs = 0;
          }
        }
        anim.currentProgress = p;
        anim.currentLat = lat;
        anim.currentLng = lng;

        const sampled = samplePolylineAtProgress(path, p);
        const pos =
          telemetry.source === 'gps-device'
            ? { lat, lng }
            : sampled.position;

        handle.update({
          position: pos,
          angleDeg: sampled.angleDeg,
          delayed,
          focused: isFocused,
          isMoving: profile.isMovingStatus && telemetry.speedKmh > 0,
          showLabel: isFocused || delayed,
          tooltip: `${s.shipmentId} (${telemetry.vehicleNumber}) · ${s.sender} → ${s.receiver} · ${telemetry.progressPct}%`,
        });

        if (isFocused && focusedTrailRef.current) {
          focusedTrailRef.current.setOptions({
            strokeColor: delayed ? '#EF4444' : '#D6A84B',
          });
          focusedTrailRef.current.setPath(sampled.traveledPath);
        }
      }

      if (anyAnimating) {
        rafId = requestAnimationFrame(stepTransition);
      }
    };

    rafId = requestAnimationFrame(stepTransition);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [map, mapsLib, activeShipments, branchesByName, getPathForShipment, focusedShipment?.shipmentId, routeCacheVersion, reducedMotion]);

  useEffect(() => {
    return () => {
      Object.values(truckOverlaysRef.current).forEach((h) => h.destroy());
      truckOverlaysRef.current = {};
      if (focusedTrailRef.current) {
        focusedTrailRef.current.setMap(null);
        focusedTrailRef.current = null;
      }
      corridorPolylinesRef.current.forEach((p) => p.setMap(null));
      corridorPolylinesRef.current = [];
    };
  }, []);

  return null;
}

export function BranchNetworkMap({
  branches,
  shipments,
  onSelectShipment,
  onSelectBranch,
}: BranchNetworkMapProps) {
  const apiStatus = useApiLoadingStatus();
  const hasApiKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim());
  const reducedMotion = usePrefersReducedMotion();

  const [openBranchId, setOpenBranchId] = useState<string | null>(null);
  const [focusedShipmentId, setFocusedShipmentId] = useState<string>('DM2026001');
  const [routeMetrics, setRouteMetrics] = useState<{
    distanceKm: number;
    durationHours: number;
  } | null>(null);

  const branchesByName = useMemo(() => {
    const map: Record<string, Branch> = {};
    for (const b of branches) {
      map[b.branchName] = b;
    }
    return map;
  }, [branches]);

  const activeShipments = useMemo(
    () =>
      shipments.filter(
        (s) => s.status !== 'Delivered' && s.status !== 'Cancelled',
      ),
    [shipments],
  );

  const focusedShipment =
    activeShipments.find((s) => s.shipmentId === focusedShipmentId) ||
    activeShipments[0] ||
    null;

  const focusedTelemetry = focusedShipment
    ? getAuthoritativeTelemetry(focusedShipment, branchesByName)
    : null;

  const handleMetrics = useCallback(
    (info: { distanceKm: number; durationHours: number } | null) => {
      setRouteMetrics(info);
    },
    [],
  );

  const mapUnavailable =
    !hasApiKey ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5 flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-beige/80">
        <div>
          <h3 className="text-base font-semibold text-forest">
            India Live Freight Map
          </h3>
          <p className="text-xs text-[#5A655D] mt-0.5 tabular-nums">
            Real Google Maps highway corridors · {activeShipments.length} active shipments tracked
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-charcoal shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-deep-green inline-block" aria-hidden="true" />
            On Schedule
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-red-600 inline-block" aria-hidden="true" />
            Delayed / Overdue
          </span>
        </div>
      </div>

      {/* Active route switcher + real GPS telemetry bar */}
      {activeShipments.length > 0 && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-cream border border-border-beige/70 rounded-lg overflow-x-auto max-w-full">
              {activeShipments.slice(0, 8).map((s) => {
                const selected = focusedShipment?.shipmentId === s.shipmentId;
                return (
                  <button
                    key={s.shipmentId}
                    type="button"
                    onClick={() => setFocusedShipmentId(s.shipmentId)}
                    className={`relative px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      selected
                        ? 'text-forest font-semibold'
                        : 'text-[#5A655D] hover:text-forest'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="corridor-active-tab"
                        transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                        className="absolute inset-0 bg-muted-green rounded-md shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{s.shipmentId}</span>
                  </button>
                );
              })}
            </div>

            {focusedShipment && (
              <button
                type="button"
                onClick={() => onSelectShipment(focusedShipment.shipmentId)}
                className="text-xs font-medium text-deep-green hover:text-forest hover:underline whitespace-nowrap"
              >
                Track & Update GPS →
              </button>
            )}
          </div>

          {focusedShipment && focusedTelemetry && (
            <div className="flex items-center justify-between gap-3 flex-wrap text-xs bg-cream/70 border border-border-beige/70 rounded-lg px-3 py-2 text-[#5A655D]">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="inline-flex items-center gap-1.5 font-medium text-forest">
                  <Truck className="w-3.5 h-3.5 text-[#9A7222]" aria-hidden="true" />
                  <span>{focusedTelemetry.vehicleNumber}</span>
                </span>
                <span className="text-border-beige" aria-hidden="true">
                  ·
                </span>
                <span className="text-charcoal">{focusedTelemetry.driverName}</span>
                <span className="text-border-beige" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono tabular-nums text-forest">
                  {focusedTelemetry.lat.toFixed(4)}°N, {focusedTelemetry.lng.toFixed(4)}°E
                </span>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap font-mono tabular-nums">
                <span className="inline-flex items-center gap-1 text-forest font-medium">
                  <Navigation className="w-3 h-3 text-[#9A7222]" aria-hidden="true" />
                  {focusedTelemetry.speedKmh} km/h · {focusedTelemetry.progressPct}%
                </span>
                {routeMetrics && (
                  <span>
                    {routeMetrics.distanceKm.toLocaleString()} km (~{routeMetrics.durationHours}h)
                  </span>
                )}
                <span>Fix {formatShortTimestamp(focusedTelemetry.updatedAt)}</span>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 rounded-lg overflow-hidden border border-border-beige bg-cream relative">
        {mapUnavailable ? (
          <div className="h-[380px] flex flex-col items-center justify-center p-6 text-center bg-cream/60">
            <p className="text-sm font-medium text-forest">
              Google Map could not be initialized.
            </p>
            <p className="text-xs text-[#5A655D] mt-1 max-w-sm">
              Check your network connection or Google Maps API key configuration in Settings.
            </p>
          </div>
        ) : (
          <div style={{ width: '100%', height: '380px' }}>
            <GoogleMap
              mapId={MAP_ID}
              defaultCenter={INDIA_CENTER}
              defaultZoom={4.8}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
            >
              <ActiveCorridorOverlay
                branchesByName={branchesByName}
                activeShipments={activeShipments}
                focusedShipment={focusedShipment}
                reducedMotion={reducedMotion}
                onFocusShipment={setFocusedShipmentId}
                onRouteMetrics={handleMetrics}
              />

              <BranchMarkersLayer
                branches={branches}
                activeShipments={activeShipments}
                openBranchId={openBranchId}
                setOpenBranchId={setOpenBranchId}
                onSelectBranch={onSelectBranch}
              />
            </GoogleMap>
          </div>
        )}
      </div>
    </div>
  );
}
