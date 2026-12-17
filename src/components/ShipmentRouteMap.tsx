import { useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type { Branch, Shipment } from '../types/shipment';
import { isOverdue } from './StatusIndicator';

const MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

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

function CorridorRouteLayer({
  origin,
  destination,
  delayed,
  onMetrics,
}: {
  origin: google.maps.LatLngLiteral;
  destination: google.maps.LatLngLiteral;
  delayed: boolean;
  onMetrics: (info: { distanceKm: number; durationHours: number } | null) => void;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const mapsLib = useMapsLibrary('maps');
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const onMetricsRef = useRef(onMetrics);
  onMetricsRef.current = onMetrics;

  const oLat = origin.lat;
  const oLng = origin.lng;
  const dLat = destination.lat;
  const dLng = destination.lng;

  useEffect(() => {
    if (!map || !coreLib) return;

    const bounds = new coreLib.LatLngBounds();
    bounds.extend({ lat: oLat, lng: oLng });
    bounds.extend({ lat: dLat, lng: dLng });
    map.fitBounds(bounds, 56);
  }, [map, coreLib, oLat, oLng, dLat, dLng]);

  useEffect(() => {
    if (!map || !routesLib || !mapsLib) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${oLat},${oLng}->${dLat},${dLng}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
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
        lines.forEach((line: google.maps.Polyline) => {
          line.setOptions({
            strokeColor: delayed ? '#dc2626' : '#183D32',
            strokeOpacity: 0.92,
            strokeWeight: 4.5,
          });
          line.setMap(map);
        });
        polylinesRef.current = lines;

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
        // Fallback geodesic line so the shipment corridor remains visible
        const fallback = new mapsLib.Polyline({
          path: [
            { lat: oLat, lng: oLng },
            { lat: dLat, lng: dLng },
          ],
          geodesic: true,
          strokeColor: delayed ? '#dc2626' : '#285B48',
          strokeOpacity: 0.85,
          strokeWeight: 3,
          map,
        });
        polylinesRef.current = [fallback];
        onMetricsRef.current(null);
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, mapsLib, oLat, oLng, dLat, dLng, delayed]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function ShipmentRouteMap({
  shipment,
  branches,
}: {
  shipment: Shipment;
  branches: Branch[];
}) {
  const apiStatus = useApiLoadingStatus();
  const hasApiKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim());
  const [metrics, setMetrics] = useState<{
    distanceKm: number;
    durationHours: number;
  } | null>(null);

  const branchesByName: Record<string, Branch> = {};
  for (const b of branches) {
    branchesByName[b.branchName] = b;
  }

  const originBranch = branchesByName[shipment.sender];
  const destBranch = branchesByName[shipment.receiver];
  if (!originBranch || !destBranch) return null;

  const delayed = shipment.status === 'Delayed' || isOverdue(shipment);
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
          <p className="text-xs text-[#5A655D] mt-0.5">
            {shipment.sender} → {shipment.receiver}
          </p>
        </div>
        {metrics && (
          <div className="text-xs font-mono tabular-nums text-forest font-medium">
            {metrics.distanceKm.toLocaleString()} km · Est. {metrics.durationHours}h transit
          </div>
        )}
      </div>

      <div className="mt-4 rounded-lg overflow-hidden border border-border-beige bg-cream">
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
                origin={{
                  lat: originBranch.coordinates.lat,
                  lng: originBranch.coordinates.lng,
                }}
                destination={{
                  lat: destBranch.coordinates.lat,
                  lng: destBranch.coordinates.lng,
                }}
                delayed={delayed}
                onMetrics={setMetrics}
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
    </div>
  );
}
