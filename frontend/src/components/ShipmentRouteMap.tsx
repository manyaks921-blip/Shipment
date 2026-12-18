import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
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

const MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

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

function RouteEndpointsLayer({
  originBranch,
  destBranch,
  delayed,
}: {
  originBranch: Branch;
  destBranch: Branch;
  delayed: boolean;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const advancedMarkersAvailable = useAdvancedMarkersAvailable();

  const oLat = originBranch.coordinates.lat;
  const oLng = originBranch.coordinates.lng;
  const dLat = destBranch.coordinates.lat;
  const dLng = destBranch.coordinates.lng;

  useEffect(() => {
    if (advancedMarkersAvailable || !map || !mapsLib) return;

    const getRadius = () => {
      const z = map.getZoom() ?? 5;
      return Math.max(1500, Math.round(1023000 / Math.pow(2, z)));
    };

    const originCircle = new mapsLib.Circle({
      center: { lat: oLat, lng: oLng },
      radius: getRadius(),
      fillColor: '#183D32',
      fillOpacity: 0.94,
      strokeColor: '#D6A84B',
      strokeOpacity: 1,
      strokeWeight: 2.5,
      zIndex: 10,
      map,
    });

    const destCircle = new mapsLib.Circle({
      center: { lat: dLat, lng: dLng },
      radius: getRadius(),
      fillColor: delayed ? '#dc2626' : '#285B48',
      fillOpacity: 0.94,
      strokeColor: '#F5F1E8',
      strokeOpacity: 1,
      strokeWeight: 2.5,
      zIndex: 10,
      map,
    });

    const zoomListener = map.addListener('zoom_changed', () => {
      const r = getRadius();
      originCircle.setRadius(r);
      destCircle.setRadius(r);
    });

    return () => {
      zoomListener.remove();
      originCircle.setMap(null);
      destCircle.setMap(null);
    };
  }, [advancedMarkersAvailable, map, mapsLib, oLat, oLng, dLat, dLng, delayed]);

  if (!advancedMarkersAvailable) return null;

  return (
    <>
      <AdvancedMarker
        position={{ lat: oLat, lng: oLng }}
        title={`Origin: ${originBranch.branchName}`}
      >
        <Pin background="#183D32" borderColor="#F5F1E8" glyphColor="#D6A84B" />
      </AdvancedMarker>
      <AdvancedMarker
        position={{ lat: dLat, lng: dLng }}
        title={`Destination: ${destBranch.branchName}`}
      >
        <Pin
          background={delayed ? '#dc2626' : '#285B48'}
          borderColor="#F5F1E8"
          glyphColor="#ffffff"
        />
      </AdvancedMarker>
    </>
  );
}

function findClosestPointOnPath(
  clickLatLng: LatLngPoint,
  path: LatLngPoint[],
): { lat: number; lng: number; progressPct: number } {
  if (path.length === 0) {
    return { lat: clickLatLng.lat, lng: clickLatLng.lng, progressPct: 50 };
  }
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < path.length; i += 1) {
    const d = Math.hypot(path[i].lat - clickLatLng.lat, path[i].lng - clickLatLng.lng);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  const progressPct =
    path.length > 1 ? Math.round((bestIdx / (path.length - 1)) * 100) : 50;
  return {
    lat: path[bestIdx].lat,
    lng: path[bestIdx].lng,
    progressPct,
  };
}

function CorridorRouteLayer({
  shipment,
  branchesByName,
  origin,
  destination,
  delayed,
  reducedMotion,
  onMetrics,
  onRoutePointSelected,
}: {
  shipment: Shipment;
  branchesByName: Record<string, Branch>;
  origin: google.maps.LatLngLiteral;
  destination: google.maps.LatLngLiteral;
  delayed: boolean;
  reducedMotion: boolean;
  onMetrics: (info: { distanceKm: number; durationHours: number } | null) => void;
  onRoutePointSelected?: (pt: { lat: number; lng: number; progressPct: number }) => void;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const mapsLib = useMapsLibrary('maps');
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const trailPolylineRef = useRef<google.maps.Polyline | null>(null);
  const drivingPathRef = useRef<LatLngPoint[] | null>(null);
  const truckHandleRef = useRef<TruckOverlayHandle | null>(null);
  const animRef = useRef<{
    shipmentId: string;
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
  } | null>(null);

  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const [routeReadyTick, setRouteReadyTick] = useState(0);

  const onMetricsRef = useRef(onMetrics);
  const onPointRef = useRef(onRoutePointSelected);
  onMetricsRef.current = onMetrics;
  onPointRef.current = onRoutePointSelected;

  const oLat = origin.lat;
  const oLng = origin.lng;
  const dLat = destination.lat;
  const dLng = destination.lng;

  const fallbackPath = useMemo<LatLngPoint[]>(
    () => [
      { lat: oLat, lng: oLng },
      { lat: dLat, lng: dLng },
    ],
    [oLat, oLng, dLat, dLng],
  );

  useEffect(() => {
    if (!map || !coreLib) return;

    const bounds = new coreLib.LatLngBounds();
    bounds.extend({ lat: oLat, lng: oLng });
    bounds.extend({ lat: dLat, lng: dLng });
    map.fitBounds(bounds, 56);
  }, [map, coreLib, oLat, oLng, dLat, dLng]);

  // Compute real Google Maps driving route
  useEffect(() => {
    drivingPathRef.current = null;
    if (!map || !routesLib || !mapsLib) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const attachPolylineClick = (line: google.maps.Polyline) => {
      line.addListener('click', (e: google.maps.MapMouseEvent) => {
        if (!e.latLng || !onPointRef.current) return;
        const activePath = drivingPathRef.current || fallbackPath;
        const snapped = findClosestPointOnPath(
          { lat: e.latLng.lat(), lng: e.latLng.lng() },
          activePath,
        );
        onPointRef.current(snapped);
      });
    };

    const requestKey = `${oLat},${oLng}->${dLat},${dLng}`;
    if (lastFetchedKeyRef.current === requestKey && polylinesRef.current.length > 0) {
      polylinesRef.current.forEach((p) => {
        p.setOptions({
          strokeColor: delayed ? '#dc2626' : '#183D32',
        });
        if (p.getMap() !== map) p.setMap(map);
      });
      const pts = polylinesRef.current[0]?.getPath()?.getArray();
      if (pts && pts.length > 1) {
        drivingPathRef.current = pts.map((pt) => ({ lat: pt.lat(), lng: pt.lng() }));
        setRouteReadyTick((v) => v + 1);
      }
      return;
    }

    let cancelled = false;
    const reuse = inFlightRef.current?.key === requestKey ? inFlightRef.current : null;
    let activePromise: ComputeRoutesPromise;

    if (reuse) {
      activePromise = reuse.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: oLat, lng: oLng },
        destination: { lat: dLat, lng: dLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        if (!routes || routes.length === 0) return;
        const route = routes[0];
        const lines = route.createPolylines();
        const combinedPath: LatLngPoint[] = [];

        lines.forEach((line: google.maps.Polyline) => {
          line.setOptions({
            strokeColor: delayed ? '#dc2626' : '#183D32',
            strokeOpacity: 0.45,
            strokeWeight: 4.5,
            clickable: true,
          });
          line.setMap(map);
          attachPolylineClick(line);
          const pts = line.getPath().getArray();
          for (const pt of pts) {
            combinedPath.push({ lat: pt.lat(), lng: pt.lng() });
          }
        });
        polylinesRef.current = lines;
        if (combinedPath.length > 1) {
          drivingPathRef.current = combinedPath;
          setRouteReadyTick((v) => v + 1);
        }

        if (route.viewport) {
          map.fitBounds(route.viewport, 48);
        }

        const distanceKm = route.distanceMeters
          ? Math.round(route.distanceMeters / 1000)
          : 0;
        const durationHours = route.durationMillis
          ? Math.round((route.durationMillis / 3600000) * 10) / 10
          : 0;
        onMetricsRef.current(
          distanceKm > 0 ? { distanceKm, durationHours } : null,
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const fallback = new mapsLib.Polyline({
          path: fallbackPath,
          strokeColor: delayed ? '#dc2626' : '#285B48',
          strokeOpacity: 0.5,
          strokeWeight: 3.5,
          clickable: true,
          map,
        });
        attachPolylineClick(fallback);
        polylinesRef.current = [fallback];
        onMetricsRef.current(null);
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, mapsLib, oLat, oLng, dLat, dLng, delayed, fallbackPath]);

  // Update truck marker & traveled trail smoothly when real telemetry changes
  useEffect(() => {
    if (!map || !mapsLib) return;

    if (!trailPolylineRef.current) {
      trailPolylineRef.current = new mapsLib.Polyline({
        path: [],
        strokeColor: delayed ? '#EF4444' : '#D6A84B',
        strokeOpacity: 0.95,
        strokeWeight: 4.5,
        clickable: false,
        zIndex: 25,
        map,
      });
    }

    const activePath = drivingPathRef.current || fallbackPath;
    const telemetry = getAuthoritativeTelemetry(shipment, branchesByName);
    const targetProgress = getAuthoritativeProgress(shipment);
    const profile = getShipmentMotionProfile(shipment);
    const nowMs = performance.now();

    const prev = animRef.current;
    const sameShipment = prev && prev.shipmentId === shipment.shipmentId;
    const progressChanged = sameShipment && Math.abs(prev.targetProgress - targetProgress) > 0.002;
    const coordsChanged =
      sameShipment &&
      (Math.abs(prev.targetLat - telemetry.lat) > 0.00015 ||
        Math.abs(prev.targetLng - telemetry.lng) > 0.00015);

    if (!sameShipment) {
      animRef.current = {
        shipmentId: shipment.shipmentId,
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
      animRef.current = {
        shipmentId: shipment.shipmentId,
        currentProgress: prev.currentProgress,
        startProgress: prev.currentProgress,
        targetProgress,
        currentLat: prev.currentLat,
        currentLng: prev.currentLng,
        startLat: prev.currentLat,
        startLng: prev.currentLng,
        targetLat: telemetry.lat,
        targetLng: telemetry.lng,
        startTimeMs: nowMs,
        durationMs: reducedMotion ? 0 : 1400,
      };
    }

    if (!truckHandleRef.current && animRef.current) {
      const initialSample = samplePolylineAtProgress(activePath, animRef.current.currentProgress);
      const initialPos =
        telemetry.source === 'gps-device'
          ? { lat: animRef.current.currentLat, lng: animRef.current.currentLng }
          : initialSample.position;

      truckHandleRef.current = createGoogleMapsTruckOverlay(map, {
        shipmentId: shipment.shipmentId,
        position: initialPos,
        angleDeg: initialSample.angleDeg,
        delayed,
        focused: true,
        isMoving: profile.isMovingStatus && telemetry.speedKmh > 0,
        showLabel: true,
        tooltip: `${shipment.shipmentId} (${telemetry.vehicleNumber}) · ${telemetry.locationName}`,
      });
    }

    let rafId = 0;
    const step = (frameNow: number) => {
      const anim = animRef.current;
      const handle = truckHandleRef.current;
      if (!anim || !handle) return;

      let p = anim.targetProgress;
      let lat = anim.targetLat;
      let lng = anim.targetLng;
      let stillMoving = false;
      if (anim.durationMs > 0) {
        const t = Math.min(1, (frameNow - anim.startTimeMs) / anim.durationMs);
        if (t < 1) {
          stillMoving = true;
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

      const sampled = samplePolylineAtProgress(activePath, p);
      const pos =
        telemetry.source === 'gps-device'
          ? { lat, lng }
          : sampled.position;

      handle.update({
        position: pos,
        angleDeg: sampled.angleDeg,
        delayed,
        focused: true,
        isMoving: profile.isMovingStatus && telemetry.speedKmh > 0,
        showLabel: true,
        tooltip: `${shipment.shipmentId} (${telemetry.vehicleNumber}) · ${telemetry.locationName}`,
      });

      if (trailPolylineRef.current) {
        trailPolylineRef.current.setOptions({
          strokeColor: delayed ? '#EF4444' : '#D6A84B',
        });
        trailPolylineRef.current.setPath(sampled.traveledPath);
      }

      if (stillMoving) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [map, mapsLib, shipment, branchesByName, delayed, fallbackPath, routeReadyTick, reducedMotion]);

  useEffect(() => {
    return () => {
      truckHandleRef.current?.destroy();
      truckHandleRef.current = null;
      if (trailPolylineRef.current) {
        trailPolylineRef.current.setMap(null);
        trailPolylineRef.current = null;
      }
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function ShipmentRouteMap({
  shipment,
  branches,
  onRoutePointSelected,
}: {
  shipment: Shipment;
  branches: Branch[];
  onRoutePointSelected?: (pt: { lat: number; lng: number; progressPct: number }) => void;
}) {
  const apiStatus = useApiLoadingStatus();
  const hasApiKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim());
  const reducedMotion = usePrefersReducedMotion();

  const [metrics, setMetrics] = useState<{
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

  const originBranch = branchesByName[shipment.sender];
  const destBranch = branchesByName[shipment.receiver];
  if (!originBranch || !destBranch) return null;

  const delayed = shipment.status === 'Delayed' || isOverdue(shipment);
  const profile = getShipmentMotionProfile(shipment);
  const telemetry = getAuthoritativeTelemetry(shipment, branchesByName);
  const progressPct = Math.round(getAuthoritativeProgress(shipment) * 100);
  const mapUnavailable =
    !hasApiKey ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div className="bg-white border border-border-beige rounded-xl shadow-xs p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-border-beige/80">
        <div>
          <h3 className="text-base font-semibold text-forest">
            Live Corridor Route Map
          </h3>
          <p className="text-xs text-[#5A655D] mt-0.5 flex items-center gap-2 flex-wrap">
            <span>
              {shipment.sender} → {shipment.receiver}
            </span>
            <span className="text-border-beige" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-forest font-medium font-mono tabular-nums">
              <Truck className="w-3.5 h-3.5 text-[#9A7222]" aria-hidden="true" />
              <span>
                {telemetry.vehicleNumber} · {profile.phaseLabel} · {progressPct}%
              </span>
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap text-xs font-mono tabular-nums text-[#5A655D]">
          <span className="inline-flex items-center gap-1 text-forest font-medium">
            <Navigation className="w-3 h-3 text-[#9A7222]" aria-hidden="true" />
            {telemetry.lat.toFixed(4)}°N, {telemetry.lng.toFixed(4)}°E · {telemetry.speedKmh} km/h
          </span>
          {metrics && (
            <span className="text-forest font-medium">
              {metrics.distanceKm.toLocaleString()} km · Est. {metrics.durationHours}h
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-[#5A655D] flex-wrap">
        <span>
          Driver: <strong className="text-charcoal">{telemetry.driverName}</strong> · Current fix:{' '}
          <strong className="text-charcoal">{telemetry.locationName}</strong>
        </span>
        <span className="font-mono tabular-nums">
          Telemetry updated {formatShortTimestamp(telemetry.updatedAt)}
        </span>
      </div>

      {/* Corridor progress bar */}
      <div className="mt-2 h-1.5 w-full bg-cream border border-border-beige/60 rounded-full overflow-hidden">
        <div
          className={`h-full transition-[width] duration-500 ${
            delayed ? 'bg-red-600' : 'bg-deep-green'
          }`}
          style={{ width: `${Math.max(2, Math.min(100, progressPct))}%` }}
        />
      </div>

      <div className="mt-3 rounded-lg overflow-hidden border border-border-beige bg-cream">
        {mapUnavailable ? (
          <div className="h-[280px] flex items-center justify-center p-6 text-xs text-[#5A655D] bg-cream/60">
            Map preview unavailable. Check Google Maps API key configuration.
          </div>
        ) : (
          <div style={{ width: '100%', height: '280px' }}>
            <GoogleMap
              mapId={MAP_ID}
              defaultCenter={{
                lat: (originBranch.coordinates.lat + destBranch.coordinates.lat) / 2,
                lng: (originBranch.coordinates.lng + destBranch.coordinates.lng) / 2,
              }}
              defaultZoom={5}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
            >
              <CorridorRouteLayer
                shipment={shipment}
                branchesByName={branchesByName}
                origin={{
                  lat: originBranch.coordinates.lat,
                  lng: originBranch.coordinates.lng,
                }}
                destination={{
                  lat: destBranch.coordinates.lat,
                  lng: destBranch.coordinates.lng,
                }}
                delayed={delayed}
                reducedMotion={reducedMotion}
                onMetrics={setMetrics}
                onRoutePointSelected={onRoutePointSelected}
              />
              <RouteEndpointsLayer
                originBranch={originBranch}
                destBranch={destBranch}
                delayed={delayed}
              />
            </GoogleMap>
          </div>
        )}
      </div>
      {onRoutePointSelected && !mapUnavailable && (
        <p className="mt-2 text-[11px] text-[#5A655D]">
          Tip: Click anywhere along the highway route line to prefill a real corridor GPS checkpoint below.
        </p>
      )}
    </div>
  );
}
