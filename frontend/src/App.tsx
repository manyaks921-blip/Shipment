import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bot,
  Building2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  PackageCheck,
  PackagePlus,
  Search,
  TableProperties,
  X,
} from 'lucide-react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { io, type Socket } from 'socket.io-client';
import { AiOperationsView } from './components/AiOperationsView';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthView } from './components/AuthView';
import { BranchCommsView } from './components/BranchCommsView';
import {
  CreateShipmentView,
  type CreateShipmentPrefill,
} from './components/CreateShipmentView';
import { DashboardView } from './components/DashboardView';
import { ShipmentsView } from './components/ShipmentsView';
import { isOverdue } from './components/StatusIndicator';
import { TrackShipmentView } from './components/TrackShipmentView';
import { api } from './lib/api';
import type {
  AiComposedManifest,
  AnalyticsSummary,
  Branch,
  BranchInventoryItem,
  BranchMessage,
  Shipment,
  ShipmentTelemetry,
  TrackingEvent,
  UserProfile,
} from '../../shared/types/shipment';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';

type PageView =
  | 'dashboard'
  | 'track'
  | 'shipments'
  | 'create'
  | 'branches'
  | 'analytics'
  | 'ai'
  | 'auth';

const PAGE_LABELS: Record<PageView, string> = {
  dashboard: 'Dashboard',
  track: 'Track Shipment',
  shipments: 'All Shipments',
  create: 'Create Shipment',
  branches: 'Branches & Comms',
  analytics: 'Analytics',
  ai: 'AI Operations',
  auth: 'Employee Access',
};

interface LiveToast {
  id: string;
  shipmentId?: string;
  message: string;
}

interface NavSnapshot {
  page: PageView;
  selectedShipmentId: string;
  branchFilter: string;
  statusFilter: string;
  overdueOnlyFilter: boolean;
  searchFilter: string;
}

export default function App() {
  const [activePage, setActivePage] = useState<PageView>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // In-memory auth session (never persisted in localStorage/sessionStorage)
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  // Core data state
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchMessages, setBranchMessages] = useState<BranchMessage[]>([]);
  const [branchInventory, setBranchInventory] = useState<BranchInventoryItem[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [recentEvents, setRecentEvents] = useState<TrackingEvent[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Navigation context
  const [selectedShipmentId, setSelectedShipmentId] = useState('DM2026001');
  const [branchFilter, setBranchFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [overdueOnlyFilter, setOverdueOnlyFilter] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [createPrefill, setCreatePrefill] = useState<CreateShipmentPrefill | null>(null);
  const [navHistory, setNavHistory] = useState<NavSnapshot[]>([]);
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalSearchFocused, setGlobalSearchFocused] = useState(false);

  // Real-time Socket.IO state
  const socketRef = useRef<Socket | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [socketTransport, setSocketTransport] = useState('websocket');
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [toast, setToast] = useState<LiveToast | null>(null);

  useEffect(() => {
    const handleQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    };
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [
        branchesRes,
        messagesRes,
        inventoryRes,
        shipmentsRes,
        eventsRes,
        analyticsRes,
      ] = await Promise.all([
        api.getBranches(),
        api.getBranchMessages(),
        api.getBranchInventory(),
        api.getShipments(),
        api.getRecentEvents(),
        api.getAnalytics(),
      ]);
      setBranches(branchesRes.branches);
      setBranchMessages(messagesRes.messages);
      setBranchInventory(inventoryRes.inventory);
      setShipments(shipmentsRes.shipments);
      setRecentEvents(eventsRes.events);
      setAnalytics(analyticsRes.analytics);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to connect to shipment server.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // Real-time Socket.IO subscription with idempotent state reconciliation
  useEffect(() => {
    const socket = io({
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketConnected(true);
      const transportName = socket.io?.engine?.transport?.name;
      if (transportName) setSocketTransport(transportName);
      loadInitialData();
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('shipment:created', (incoming: Shipment) => {
      setShipments((prev) => {
        if (prev.some((s) => s.shipmentId === incoming.shipmentId)) {
          return prev;
        }
        return [incoming, ...prev];
      });
      setToast({
        id: `${incoming.shipmentId}-${Date.now()}`,
        shipmentId: incoming.shipmentId,
        message: `New shipment ${incoming.shipmentId}: ${incoming.sender} → ${incoming.receiver}`,
      });
    });

    socket.on('shipment:updated', (updated: Shipment) => {
      setShipments((prev) => {
        const exists = prev.some((s) => s.shipmentId === updated.shipmentId);
        if (!exists) return [updated, ...prev];
        return prev.map((s) => (s.shipmentId === updated.shipmentId ? updated : s));
      });
      setToast({
        id: `${updated.shipmentId}-${updated.updatedAt}`,
        shipmentId: updated.shipmentId,
        message: `${updated.shipmentId} updated to ${updated.status}`,
      });
    });

    socket.on(
      'shipment:telemetry',
      (payload: {
        shipmentId: string;
        telemetry: ShipmentTelemetry;
        updatedAt: string;
      }) => {
        if (!payload?.shipmentId || !payload?.telemetry) return;
        setShipments((prev) =>
          prev.map((s) =>
            s.shipmentId === payload.shipmentId
              ? { ...s, telemetry: payload.telemetry, updatedAt: payload.updatedAt }
              : s,
          ),
        );
      },
    );

    socket.on('tracking:event', (ev: TrackingEvent) => {
      setRecentEvents((prev) => {
        if (prev.some((existing) => existing.trackingId === ev.trackingId)) {
          return prev;
        }
        return [ev, ...prev].slice(0, 15);
      });
    });

    socket.on('analytics:updated', (nextAnalytics: AnalyticsSummary) => {
      setAnalytics(nextAnalytics);
    });

    socket.on('branch:message', (incomingMsg: BranchMessage) => {
      setBranchMessages((prev) => {
        if (prev.some((m) => m.messageId === incomingMsg.messageId)) return prev;
        return [incomingMsg, ...prev];
      });
      setToast({
        id: `${incomingMsg.messageId}-${Date.now()}`,
        shipmentId: incomingMsg.shipmentId,
        message: `${incomingMsg.branchName} (${incomingMsg.severity}): ${incomingMsg.message}`,
      });
    });

    socket.on('branch:message:updated', (updatedMsg: BranchMessage) => {
      setBranchMessages((prev) =>
        prev.map((m) => (m.messageId === updatedMsg.messageId ? updatedMsg : m)),
      );
    });

    socket.on('inventory:updated', (nextInventory: BranchInventoryItem[]) => {
      if (Array.isArray(nextInventory)) {
        setBranchInventory(nextInventory);
      }
    });

    socket.on('presence:count', (count: number) => {
      if (typeof count === 'number' && count >= 1) {
        setOnlineCount(count);
      }
    });

    return () => {
      socketRef.current = null;
      socket.disconnect();
    };
  }, [loadInitialData]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function pushCurrentSnapshot(nextPage: PageView, nextShipmentId?: string) {
    if (
      activePage === nextPage &&
      (!nextShipmentId || nextShipmentId === selectedShipmentId)
    ) {
      return;
    }
    const snapshot: NavSnapshot = {
      page: activePage,
      selectedShipmentId,
      branchFilter,
      statusFilter,
      overdueOnlyFilter,
      searchFilter,
    };
    setNavHistory((prev) => [...prev.slice(-19), snapshot]);
  }

  function navigateTo(page: PageView, options?: { recordHistory?: boolean }) {
    if (options?.recordHistory !== false) {
      pushCurrentSnapshot(page);
    }
    setActivePage(page);
    setMobileNavOpen(false);
  }

  function handleGoBack() {
    if (navHistory.length === 0) return;
    const previous = navHistory[navHistory.length - 1];
    setNavHistory((prev) => prev.slice(0, -1));
    setActivePage(previous.page);
    setSelectedShipmentId(previous.selectedShipmentId);
    setBranchFilter(previous.branchFilter);
    setStatusFilter(previous.statusFilter);
    setOverdueOnlyFilter(previous.overdueOnlyFilter);
    setSearchFilter(previous.searchFilter);
    setMobileNavOpen(false);
  }

  function handleTrackShipment(shipmentId: string) {
    pushCurrentSnapshot('track', shipmentId);
    setSelectedShipmentId(shipmentId);
    navigateTo('track', { recordHistory: false });
  }

  function handleFilterByBranch(branchName: string) {
    pushCurrentSnapshot('shipments');
    setBranchFilter(branchName);
    setStatusFilter('All');
    setOverdueOnlyFilter(false);
    setSearchFilter('');
    navigateTo('shipments', { recordHistory: false });
  }

  function handleFilterByStatus(status: string, overdueOnly = false) {
    pushCurrentSnapshot('shipments');
    setBranchFilter('All');
    setStatusFilter(status);
    setOverdueOnlyFilter(overdueOnly);
    setSearchFilter('');
    navigateTo('shipments', { recordHistory: false });
  }

  function handleFilterByProduct(product: string) {
    pushCurrentSnapshot('shipments');
    setBranchFilter('All');
    setStatusFilter('All');
    setOverdueOnlyFilter(false);
    setSearchFilter(product);
    navigateTo('shipments', { recordHistory: false });
  }

  function handleLocalCreated(shipment: Shipment, event: TrackingEvent) {
    setShipments((prev) => {
      if (prev.some((s) => s.shipmentId === shipment.shipmentId)) return prev;
      return [shipment, ...prev];
    });
    setRecentEvents((prev) => {
      if (prev.some((e) => e.trackingId === event.trackingId)) return prev;
      return [event, ...prev].slice(0, 15);
    });
    api.getAnalytics().then((r) => setAnalytics(r.analytics)).catch(() => {});
  }

  function handleLocalBatchCreated(createdShipments: Shipment[], createdEvents: TrackingEvent[]) {
    setShipments((prev) => {
      const existingIds = new Set(prev.map((s) => s.shipmentId));
      const fresh = createdShipments.filter((s) => !existingIds.has(s.shipmentId));
      return [...fresh.reverse(), ...prev];
    });
    setRecentEvents((prev) => {
      const existingIds = new Set(prev.map((e) => e.trackingId));
      const fresh = createdEvents.filter((e) => !existingIds.has(e.trackingId));
      return [...fresh.reverse(), ...prev].slice(0, 15);
    });
    api.getAnalytics().then((r) => setAnalytics(r.analytics)).catch(() => {});
  }

  function handleLocalUpdated(shipment: Shipment, event: TrackingEvent) {
    setShipments((prev) =>
      prev.map((s) => (s.shipmentId === shipment.shipmentId ? shipment : s)),
    );
    setRecentEvents((prev) => {
      if (prev.some((e) => e.trackingId === event.trackingId)) return prev;
      return [event, ...prev].slice(0, 15);
    });
    api.getAnalytics().then((r) => setAnalytics(r.analytics)).catch(() => {});
    if (shipment.status === 'Delivered') {
      api.getBranchInventory().then((r) => setBranchInventory(r.inventory)).catch(() => {});
    }
  }

  function handleLocalBulkUpdated(
    updatedShipments: Shipment[],
    createdEvents: TrackingEvent[],
  ) {
    const updatedMap = new Map(updatedShipments.map((s) => [s.shipmentId, s]));
    setShipments((prev) =>
      prev.map((s) => updatedMap.get(s.shipmentId) ?? s),
    );
    setRecentEvents((prev) => {
      const existingIds = new Set(prev.map((e) => e.trackingId));
      const fresh = createdEvents.filter((e) => !existingIds.has(e.trackingId));
      return [...fresh.reverse(), ...prev].slice(0, 15);
    });
    api.getAnalytics().then((r) => setAnalytics(r.analytics)).catch(() => {});
    if (updatedShipments.some((s) => s.status === 'Delivered')) {
      api.getBranchInventory().then((r) => setBranchInventory(r.inventory)).catch(() => {});
    }
  }

  function handleLocalBranchMessage(msg: BranchMessage) {
    setBranchMessages((prev) => {
      if (prev.some((m) => m.messageId === msg.messageId)) return prev;
      return [msg, ...prev];
    });
  }

  function handleLocalBranchMessageUpdated(msg: BranchMessage) {
    setBranchMessages((prev) =>
      prev.map((m) => (m.messageId === msg.messageId ? msg : m)),
    );
  }

  function handleRequestReplenishment(branchName: string, product: string) {
    setCreatePrefill({
      sender: branchName === 'Bengaluru' ? 'Mumbai' : 'Bengaluru',
      receiver: branchName,
      product,
      quantity: 350,
      notes: `Low-stock replenishment transfer for ${branchName} warehouse.`,
    });
    navigateTo('create');
  }

  function handleApplyComposedManifest(manifest: AiComposedManifest) {
    setCreatePrefill({
      sender: manifest.sender,
      receiver: manifest.receiver,
      product: manifest.product,
      quantity: manifest.quantity,
      expectedDate: manifest.expectedDate,
      notes: manifest.notes,
    });
    navigateTo('create');
  }

  function measureSocketPing(): Promise<{ rttMs: number; activeClients: number }> {
    return new Promise((resolve, reject) => {
      const sock = socketRef.current;
      if (!sock || !sock.connected) {
        reject(new Error('Socket disconnected'));
        return;
      }
      const start = performance.now();
      sock.emit(
        'ping:check',
        (payload?: { serverTime: string; activeClients: number }) => {
          const rttMs = Math.max(1, Math.round(performance.now() - start));
          resolve({
            rttMs,
            activeClients: payload?.activeClients ?? onlineCount,
          });
        },
      );
    });
  }

  function handleAuthenticated(user: UserProfile, token: string) {
    setCurrentUser(user);
    setAuthToken(token);
    navigateTo('dashboard');
  }

  function handleSignOut() {
    setCurrentUser(null);
    setAuthToken(null);
  }

  const navItems: Array<{
    id: PageView;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'track', label: 'Track Shipment', icon: Search },
    { id: 'shipments', label: 'All Shipments', icon: TableProperties },
    { id: 'create', label: 'Create Shipment', icon: PackagePlus },
    { id: 'branches', label: 'Branches & Comms', icon: Building2 },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'ai', label: 'AI Operations', icon: Bot },
  ];

  const cleanGlobalQuery = globalQuery.trim().toLowerCase();
  const isGlobalExceptionQuery =
    cleanGlobalQuery.length > 0 &&
    ['failed', 'fail', 'overdue', 'exception', 'delay', 'delayed'].some(
      (kw) => cleanGlobalQuery === kw || cleanGlobalQuery.includes(kw),
    );
  const matchingShipments = cleanGlobalQuery
    ? shipments
        .filter(
          (s) =>
            s.shipmentId.toLowerCase().includes(cleanGlobalQuery) ||
            s.sender.toLowerCase().includes(cleanGlobalQuery) ||
            s.receiver.toLowerCase().includes(cleanGlobalQuery) ||
            s.product.toLowerCase().includes(cleanGlobalQuery) ||
            s.status.toLowerCase().includes(cleanGlobalQuery) ||
            (s.notes || '').toLowerCase().includes(cleanGlobalQuery) ||
            (isGlobalExceptionQuery &&
              (s.status === 'Delayed' || s.status === 'Cancelled' || isOverdue(s))),
        )
        .slice(0, 5)
    : [];
  const matchingBranches = cleanGlobalQuery
    ? branches.filter(
        (b) =>
          b.branchName.toLowerCase().includes(cleanGlobalQuery) ||
          b.location.toLowerCase().includes(cleanGlobalQuery),
      )
    : [];

  return (
    <MotionConfig reducedMotion="user">
      <APIProvider
        apiKey={MAPS_API_KEY}
        language="en"
        region="IN"
        libraries={['marker', 'routes']}
      >
      <div className="min-h-screen bg-cream text-charcoal flex flex-col">
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        <div className="flex-1 flex min-w-0">
          {/* Mobile Sidebar Backdrop */}
          {mobileNavOpen && (
            <div
              className="fixed inset-0 bg-forest/55 backdrop-blur-[1px] z-30 lg:hidden"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
          )}

          {/* Sidebar Navigation */}
          <aside
            className={`fixed inset-y-0 left-0 z-40 w-64 bg-forest text-cream flex flex-col border-r border-deep-green/50 transition-transform duration-150 lg:static lg:translate-x-0 ${
              mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-deep-green/60">
              <button
                type="button"
                onClick={() => navigateTo('dashboard')}
                className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
              >
                <span className="w-8 h-8 rounded-lg bg-deep-green border border-gold/40 flex items-center justify-center shrink-0">
                  <PackageCheck className="w-4 h-4 text-gold" aria-hidden="true" />
                </span>
                <span className="font-display text-[15px] font-semibold tracking-tight text-white">
                  The Shipment Tracker
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="lg:hidden p-1.5 rounded-md text-sage hover:text-white hover:bg-deep-green/60"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'shipments') {
                        setBranchFilter('All');
                        setStatusFilter('All');
                        setOverdueOnlyFilter(false);
                        setSearchFilter('');
                      }
                      navigateTo(item.id);
                    }}
                    className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                      isActive
                        ? 'text-white'
                        : 'text-muted-green/90 hover:text-white hover:bg-deep-green/50'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-active-bg"
                        transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                        className="absolute inset-0 bg-deep-green border border-gold/25 rounded-lg shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={`relative z-10 w-4 h-4 shrink-0 ${
                        isActive ? 'text-gold' : 'text-sage'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Connection + Account Footer */}
            <div className="p-4 border-t border-deep-green/60 space-y-3 bg-[#133128]">
              <div className="flex items-center justify-between text-xs text-sage">
                <span className="inline-flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      socketConnected ? 'bg-gold' : 'bg-amber-300'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-muted-green">{socketConnected ? 'Live Sync' : 'Connecting'}</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-sage">
                  {onlineCount} active
                </span>
              </div>

              {currentUser ? (
                <div className="pt-3 border-t border-deep-green/60">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-deep-green border border-gold/40 text-gold text-xs font-semibold flex items-center justify-center shrink-0">
                      {currentUser.name
                        .split(' ')
                        .map((part) => part[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">
                        {currentUser.name}
                      </div>
                      <div className="text-[11px] text-sage truncate mt-0.5">
                        {currentUser.role} · {currentUser.branch}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-cream bg-deep-green/60 border border-sage/20 rounded-lg hover:bg-deep-green transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateTo('auth')}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-deep-green border border-gold/30 rounded-lg hover:bg-[#316E57] transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                  <span>Employee Sign In</span>
                </button>
              )}
            </div>
          </aside>

          {/* Main Content Area */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Top Bar Contract: Breadcrumb on Left, Single Primary Action on Right */}
            <header className="h-16 bg-white/95 backdrop-blur-xs border-b border-border-beige px-4 sm:px-6 flex items-center justify-between gap-8 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  className="lg:hidden p-2 -ml-2 rounded-md text-forest hover:bg-muted-green/50"
                  aria-label="Open navigation menu"
                >
                  <Menu className="w-5 h-5" />
                </button>
                {navHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={handleGoBack}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-forest bg-cream/80 border border-border-beige rounded-lg hover:bg-muted-green/50 transition-colors shrink-0"
                    aria-label="Go back to previous view"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                    <span>Back</span>
                  </button>
                )}
                <div className="flex items-center gap-2 text-sm min-w-0 truncate">
                  <span className="text-[#5A655D] whitespace-nowrap">
                    Dunder Mifflin India
                  </span>
                  <span className="text-border-beige" aria-hidden="true">
                    /
                  </span>
                  <h1 className="font-semibold text-forest truncate">
                    {PAGE_LABELS[activePage]}
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="relative hidden md:block w-64">
                  <Search
                    className="w-3.5 h-3.5 text-[#5A655D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={globalQuery}
                    onFocus={() => setGlobalSearchFocused(true)}
                    onBlur={() => window.setTimeout(() => setGlobalSearchFocused(false), 150)}
                    onChange={(e) => setGlobalQuery(e.target.value)}
                    placeholder="Jump to ID, branch, or SKU..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs text-charcoal bg-cream/65 border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green focus:bg-white transition-colors"
                  />
                  {globalSearchFocused && cleanGlobalQuery.length > 0 && (
                    <div className="absolute right-0 mt-1.5 w-80 bg-white border border-border-beige rounded-xl shadow-lg z-50 overflow-hidden">
                      {matchingShipments.length === 0 && matchingBranches.length === 0 ? (
                        <div className="p-3 text-xs text-[#5A655D]">
                          No shipments or branches match "{globalQuery}".
                        </div>
                      ) : (
                        <div className="divide-y divide-border-beige/60 max-h-72 overflow-y-auto">
                          {isGlobalExceptionQuery && (
                            <button
                              type="button"
                              onMouseDown={() => {
                                handleFilterByStatus('All', true);
                                setGlobalQuery('');
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs bg-red-50/70 hover:bg-red-50 text-red-700 font-medium flex items-center justify-between"
                            >
                              <span>Filter Delayed & Overdue Shipments</span>
                              <span className="font-mono text-[11px]">View All</span>
                            </button>
                          )}
                          {matchingBranches.map((b) => (
                            <button
                              key={b.branchId}
                              type="button"
                              onMouseDown={() => {
                                handleFilterByBranch(b.branchName);
                                setGlobalQuery('');
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs hover:bg-muted-green/40 flex items-center justify-between"
                            >
                              <span className="font-semibold text-forest">{b.branchName} Office</span>
                              <span className="text-[#5A655D]">{b.location}</span>
                            </button>
                          ))}
                          {matchingShipments.map((s) => (
                            <button
                              key={s.shipmentId}
                              type="button"
                              onMouseDown={() => {
                                handleTrackShipment(s.shipmentId);
                                setGlobalQuery('');
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs hover:bg-muted-green/40"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-semibold text-forest">
                                  {s.shipmentId}
                                </span>
                                <span className="text-[11px] text-deep-green">{s.status}</span>
                              </div>
                              <div className="text-[11px] text-[#5A655D] truncate mt-0.5">
                                {s.sender} → {s.receiver} · {s.product}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {activePage !== 'create' ? (
                  <button
                    type="button"
                    onClick={() => navigateTo('create')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-deep-green rounded-lg hover:bg-forest shadow-xs transition-colors whitespace-nowrap shrink-0"
                  >
                    <PackagePlus className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                    <span>New Shipment</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigateTo('track')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-forest bg-white border border-border-beige rounded-lg hover:bg-muted-green/40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Search className="w-3.5 h-3.5 text-deep-green" aria-hidden="true" />
                    <span>Track Shipment</span>
                  </button>
                )}
              </div>
            </header>

            {/* Viewport Container */}
            <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-7xl w-full mx-auto">
              {loadError && (
                <div
                  role="alert"
                  className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-4 text-xs text-red-800"
                >
                  <span>{loadError}</span>
                  <button
                    type="button"
                    onClick={loadInitialData}
                    className="px-3 py-1.5 bg-white border border-red-300 rounded-lg font-medium hover:bg-red-100/50 whitespace-nowrap"
                  >
                    Retry
                  </button>
                </div>
              )}

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activePage}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activePage === 'dashboard' && (
                    <DashboardView
                      analytics={analytics}
                      branches={branches}
                      shipments={shipments}
                      recentEvents={recentEvents}
                      inventory={branchInventory}
                      currentUser={currentUser}
                      loading={loading}
                      onTrackShipment={handleTrackShipment}
                      onFilterByBranch={handleFilterByBranch}
                      onFilterByStatus={handleFilterByStatus}
                      onNavigateCreate={() => navigateTo('create')}
                    />
                  )}

                  {activePage === 'track' && (
                    <TrackShipmentView
                      selectedId={selectedShipmentId}
                      shipments={shipments}
                      branches={branches}
                      currentUser={currentUser}
                      authToken={authToken}
                      onSelectId={setSelectedShipmentId}
                      onRequireLogin={() => navigateTo('auth')}
                      onUpdated={handleLocalUpdated}
                    />
                  )}

                  {activePage === 'shipments' && (
                    <ShipmentsView
                      shipments={shipments}
                      branches={branches}
                      initialBranchFilter={branchFilter}
                      initialStatusFilter={statusFilter}
                      initialOverdueOnly={overdueOnlyFilter}
                      initialSearch={searchFilter}
                      currentUser={currentUser}
                      authToken={authToken}
                      onRequireLogin={() => navigateTo('auth')}
                      onBulkUpdated={handleLocalBulkUpdated}
                      onTrackShipment={handleTrackShipment}
                      onNavigateCreate={() => navigateTo('create')}
                    />
                  )}

                  {activePage === 'create' && (
                    <CreateShipmentView
                      branches={branches}
                      currentUser={currentUser}
                      authToken={authToken}
                      prefill={createPrefill}
                      onRequireLogin={() => navigateTo('auth')}
                      onCreated={handleLocalCreated}
                      onBatchCreated={handleLocalBatchCreated}
                      onTrackShipment={handleTrackShipment}
                    />
                  )}

                  {activePage === 'branches' && (
                    <BranchCommsView
                      branches={branches}
                      shipments={shipments}
                      messages={branchMessages}
                      inventory={branchInventory}
                      socketConnected={socketConnected}
                      onlineCount={onlineCount}
                      socketTransport={socketTransport}
                      currentUser={currentUser}
                      authToken={authToken}
                      onRequireLogin={() => navigateTo('auth')}
                      onFilterByBranch={handleFilterByBranch}
                      onTrackShipment={handleTrackShipment}
                      onMessagePosted={handleLocalBranchMessage}
                      onMessageUpdated={handleLocalBranchMessageUpdated}
                      onInventoryUpdated={setBranchInventory}
                      onRequestReplenishment={handleRequestReplenishment}
                      onMeasurePing={measureSocketPing}
                    />
                  )}

                  {activePage === 'analytics' && (
                    <AnalyticsView
                      analytics={analytics}
                      branches={branches}
                      authToken={authToken}
                      onRequireLogin={() => navigateTo('auth')}
                      onFilterByBranch={handleFilterByBranch}
                      onFilterByStatus={handleFilterByStatus}
                      onFilterByProduct={handleFilterByProduct}
                      onTrackShipment={handleTrackShipment}
                    />
                  )}

                  {activePage === 'ai' && (
                    <AiOperationsView
                      currentUser={currentUser}
                      authToken={authToken}
                      onRequireLogin={() => navigateTo('auth')}
                      onTrackShipment={handleTrackShipment}
                      onBranchMessagePosted={handleLocalBranchMessage}
                      onApplyComposedManifest={handleApplyComposedManifest}
                    />
                  )}

                  {activePage === 'auth' && (
                    <AuthView
                      branches={branches}
                      onAuthenticated={handleAuthenticated}
                      onCancel={() => navigateTo('dashboard')}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>

          {/* Real-Time Socket.IO Notification Toast */}
          <AnimatePresence>
            {toast && (
              <motion.div
                key={toast.id}
                role="status"
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="fixed bottom-5 right-5 z-50 max-w-sm bg-forest text-cream border border-deep-green rounded-xl p-4 shadow-xl flex items-start justify-between gap-3"
              >
                <div className="text-xs leading-relaxed">
                  <div className="font-semibold text-gold">Live Dispatch Broadcast</div>
                  <div className="mt-0.5 text-cream">{toast.message}</div>
                  {toast.shipmentId && (
                    <button
                      type="button"
                      onClick={() => {
                        handleTrackShipment(toast.shipmentId!);
                        setToast(null);
                      }}
                      className="mt-2 text-gold font-medium hover:underline"
                    >
                      Inspect {toast.shipmentId}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="text-sage hover:text-white p-0.5 rounded"
                  aria-label="Dismiss notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </APIProvider>
    </MotionConfig>
  );
}
