import { useCallback, useEffect, useRef, useState } from 'react';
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
import type { Branch, Shipment } from '../types/shipment';
import { isOverdue } from './StatusIndicator';

const INDIA_CENTER = { lat: 21.1458, lng: 79.0882 };
const MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';

interface BranchNetworkMapProps {
  branches: Branch[];
  shipments: Shipment[];
  onSelectShipment: (shipmentId: string) => void;
  onSelectBranch: (branchName: string) => void;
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

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

function ActiveCorridorOverlay({
  branchesByName,
  activeShipments,
  focusedShipment,
  onSelectShipment,
  onRouteMetrics,
}: {
  branchesByName: Record<string, Branch>;
  activeShipments: Shipment[];
  focusedShipment: Shipment | null;
  onSelectShipment: (id: string) => void;
  onRouteMetrics: (info: { distanceKm: number; durationHours: number } | null) => void;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const routesLib = useMapsLibrary('routes');

  const basePolylinesRef = useRef<google.maps.Polyline[]>([]);
  const focusedPolylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const onSelectRef = useRef(onSelectShipment);
  const onMetricsRef = useRef(onRouteMetrics);
  onSelectRef.current = onSelectShipment;
  onMetricsRef.current = onRouteMetrics;

  // Render overview corridors for active shipments
  useEffect(() => {
    basePolylinesRef.current.forEach((p) => p.setMap(null));
    basePolylinesRef.current = [];
    if (!map || !mapsLib) return;

    const created: google.maps.Polyline[] = [];
    for (const s of activeShipments) {
      const from = branchesByName[s.sender];
      const to = branchesByName[s.receiver];
      if (!from || !to) continue;

      const delayed = s.status === 'Delayed' || isOverdue(s);
      const isFocused = focusedShipment?.shipmentId === s.shipmentId;
      const line = new mapsLib.Polyline({
        path: [
          { lat: from.coordinates.lat, lng: from.coordinates.lng },
          { lat: to.coordinates.lat, lng: to.coordinates.lng },
        ],
        geodesic: true,
        strokeColor: delayed ? '#dc2626' : '#285B48',
        strokeOpacity: isFocused ? 0.25 : 0.65,
        strokeWeight: isFocused ? 2 : delayed ? 3 : 2.2,
        map,
      });
      line.addListener('click', () => {
        onSelectRef.current(s.shipmentId);
      });
      created.push(line);
    }
    basePolylinesRef.current = created;

    return () => {
      created.forEach((p) => p.setMap(null));
    };
  }, [map, mapsLib, activeShipments, branchesByName, focusedShipment?.shipmentId]);

  const originLat = focusedShipment
    ? branchesByName[focusedShipment.sender]?.coordinates.lat
    : undefined;
  const originLng = focusedShipment
    ? branchesByName[focusedShipment.sender]?.coordinates.lng
    : undefined;
  const destLat = focusedShipment
    ? branchesByName[focusedShipment.receiver]?.coordinates.lat
    : undefined;
  const destLng = focusedShipment
    ? branchesByName[focusedShipment.receiver]?.coordinates.lng
    : undefined;
  const focusedDelayed = focusedShipment
    ? focusedShipment.status === 'Delayed' || isOverdue(focusedShipment)
    : false;

  // Compute real driving route for the selected corridor using Routes API
  useEffect(() => {
    if (
      !map ||
      !routesLib ||
      originLat === undefined ||
      originLng === undefined ||
      destLat === undefined ||
      destLng === undefined
    ) {
      focusedPolylinesRef.current.forEach((p) => p.setMap(null));
      focusedPolylinesRef.current = [];
      onMetricsRef.current(null);
      return;
    }

    const requestKey = `${originLat},${originLng}->${destLat},${destLng}`;
    if (lastFetchedKeyRef.current === requestKey) {
      focusedPolylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reuse = inFlightRef.current?.key === requestKey ? inFlightRef.current : null;
    let activePromise: ComputeRoutesPromise;

    if (reuse) {
      activePromise = reuse.promise;
    } else {
      focusedPolylinesRef.current.forEach((p) => p.setMap(null));
      focusedPolylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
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
        const polylines = route.createPolylines();
        polylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: focusedDelayed ? '#dc2626' : '#183D32',
            strokeOpacity: 0.95,
            strokeWeight: 4.5,
          });
          polyline.setMap(map);
        });
        focusedPolylinesRef.current = polylines;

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
        onMetricsRef.current(null);
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originLat, originLng, destLat, destLng, focusedDelayed]);

  useEffect(() => {
    return () => {
      focusedPolylinesRef.current.forEach((p) => p.setMap(null));
      focusedPolylinesRef.current = [];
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
  const [openBranchId, setOpenBranchId] = useState<string | null>(null);
  const [focusedShipmentId, setFocusedShipmentId] = useState<string>('DM2026001');
  const [routeMetrics, setRouteMetrics] = useState<{
    distanceKm: number;
    durationHours: number;
  } | null>(null);

  const branchesByName: Record<string, Branch> = {};
  for (const b of branches) {
    branchesByName[b.branchName] = b;
  }

  const activeShipments = shipments.filter(
    (s) => s.status !== 'Delivered' && s.status !== 'Cancelled',
  );
  const focusedShipment =
    activeShipments.find((s) => s.shipmentId === focusedShipmentId) ||
    activeShipments[0] ||
    null;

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
          <p className="text-xs text-[#5A655D] mt-0.5">
            Interactive Google Map of regional offices and active highway corridors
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

      {/* Active route switcher */}
      {activeShipments.length > 0 && (
        <div className="mt-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 p-1 bg-cream border border-border-beige/70 rounded-lg overflow-x-auto max-w-full">
            {activeShipments.slice(0, 5).map((s) => {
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
            <div className="flex items-center gap-3 text-xs text-[#5A655D]">
              <span>
                {focusedShipment.sender} → {focusedShipment.receiver}
              </span>
              {routeMetrics && (
                <span className="font-mono tabular-nums text-forest font-medium">
                  {routeMetrics.distanceKm.toLocaleString()} km · ~
                  {routeMetrics.durationHours}h drive
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelectShipment(focusedShipment.shipmentId)}
                className="font-medium text-deep-green hover:text-forest hover:underline whitespace-nowrap"
              >
                Inspect
              </button>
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
                onSelectShipment={onSelectShipment}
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
