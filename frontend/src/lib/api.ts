import type {
  AiComposedManifest,
  AiMitigationPlan,
  AiOperationsReport,
  AnalyticsSummary,
  Branch,
  BranchInventoryItem,
  BranchMessage,
  CloudRuntimeInfo,
  DataScienceInsights,
  NetworkTopologySnapshot,
  Shipment,
  ShipmentStatus,
  TrackingEvent,
  UserProfile,
  UserRole,
} from '../../../shared/types/shipment';

async function request<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  authStatus: () => request<{ hasAdmin: boolean }>('/api/auth/status'),
  login: (email: string, password: string) =>
    request<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: {
    name: string;
    email: string;
    password: string;
    branch: string;
    role: UserRole;
  }) =>
    request<{ user: UserProfile; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getBranches: () => request<{ branches: Branch[] }>('/api/branches'),
  getBranchMessages: (branch?: string) => {
    const suffix =
      branch && branch !== 'All' ? `?branch=${encodeURIComponent(branch)}` : '';
    return request<{ messages: BranchMessage[] }>(`/api/branches/messages${suffix}`);
  },
  postBranchMessage: (
    payload: {
      branchName: string;
      shipmentId?: string;
      severity: BranchMessage['severity'];
      message: string;
    },
    token: string,
  ) =>
    request<{ message: BranchMessage }>(
      '/api/branches/messages',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),
  acknowledgeBranchMessage: (messageId: string, token: string) =>
    request<{ message: BranchMessage }>(
      `/api/branches/messages/${encodeURIComponent(messageId)}/ack`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
      token,
    ),
  getBranchInventory: (branch?: string) => {
    const suffix =
      branch && branch !== 'All' ? `?branch=${encodeURIComponent(branch)}` : '';
    return request<{ inventory: BranchInventoryItem[] }>(
      `/api/branches/inventory${suffix}`,
    );
  },
  adjustBranchInventory: (
    payload: {
      branchName: string;
      product: string;
      deltaBoxes: number;
      reorderPoint?: number;
    },
    token: string,
  ) =>
    request<{ item: BranchInventoryItem }>(
      '/api/branches/inventory/adjust',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),
  getShipments: (params?: {
    search?: string;
    sender?: string;
    receiver?: string;
    status?: string;
    date?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.sender && params.sender !== 'All') qs.set('sender', params.sender);
    if (params?.receiver && params.receiver !== 'All') qs.set('receiver', params.receiver);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.date) qs.set('date', params.date);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ shipments: Shipment[] }>(`/api/shipments${suffix}`);
  },
  getShipmentDetail: (id: string) =>
    request<{ shipment: Shipment; history: TrackingEvent[] }>(
      `/api/shipments/${encodeURIComponent(id)}`,
    ),
  getRecentEvents: () => request<{ events: TrackingEvent[] }>('/api/events/recent'),
  createShipment: (
    payload: {
      sender: string;
      receiver: string;
      product: string;
      quantity: number;
      shipmentDate: string;
      expectedDate: string;
      notes?: string;
    },
    token: string,
  ) =>
    request<{ shipment: Shipment; event: TrackingEvent }>(
      '/api/shipments',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),
  createShipmentsBatch: (
    shipments: Array<{
      sender: string;
      receiver: string;
      product: string;
      quantity: number;
      shipmentDate: string;
      expectedDate: string;
      notes?: string;
    }>,
    token: string,
  ) =>
    request<{ shipments: Shipment[]; events: TrackingEvent[] }>(
      '/api/shipments/batch',
      {
        method: 'POST',
        body: JSON.stringify({ shipments }),
      },
      token,
    ),
  bulkUpdateShipmentsStatus: (
    payload: {
      shipmentIds: string[];
      status: ShipmentStatus;
      location: string;
      note?: string;
    },
    token: string,
  ) =>
    request<{ shipments: Shipment[]; events: TrackingEvent[] }>(
      '/api/shipments/bulk-status',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    ),
  updateShipmentStatus: (
    id: string,
    payload: {
      status: ShipmentStatus;
      location: string;
      note?: string;
      recipientName?: string;
      receivingBay?: string;
    },
    token: string,
  ) =>
    request<{ shipment: Shipment; event: TrackingEvent }>(
      `/api/shipments/${encodeURIComponent(id)}/status`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    ),
  rescheduleShipment: (
    id: string,
    payload: { expectedDate: string; reason?: string },
    token: string,
  ) =>
    request<{ shipment: Shipment; event: TrackingEvent }>(
      `/api/shipments/${encodeURIComponent(id)}/schedule`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      token,
    ),
  updateShipmentTelemetry: (
    id: string,
    payload: {
      lat: number;
      lng: number;
      progressPct?: number;
      speedKmh?: number;
      headingDeg?: number;
      locationName?: string;
      source?: 'gps-device' | 'highway-checkpoint' | 'status-milestone' | 'corridor-schedule';
      note?: string;
      logEvent?: boolean;
    },
    token: string,
  ) =>
    request<{ shipment: Shipment; event?: TrackingEvent }>(
      `/api/shipments/${encodeURIComponent(id)}/telemetry`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),
  getAnalytics: () => request<{ analytics: AnalyticsSummary }>('/api/analytics'),
  getDataScienceInsights: () =>
    request<{ insights: DataScienceInsights }>('/api/datascience/insights'),
  getNetworkTopology: () =>
    request<{ topology: NetworkTopologySnapshot }>('/api/network/topology'),
  getCloudInfo: () => request<{ info: CloudRuntimeInfo }>('/api/cloud/info'),
  syncSupabase: (token: string) =>
    request<{
      configured: boolean;
      endpoint: string;
      syncedShipments: number;
      syncedEvents: number;
      syncedMessages: number;
      syncedInventory: number;
      syncedUsers: number;
    }>('/api/cloud/supabase-sync', { method: 'POST', body: JSON.stringify({}) }, token),
  runAiAudit: (token: string) =>
    request<{ report: AiOperationsReport }>(
      '/api/ai/audit',
      { method: 'POST', body: JSON.stringify({}) },
      token,
    ),
  askAi: (question: string, token: string) =>
    request<{ answer: string }>(
      '/api/ai/ask',
      { method: 'POST', body: JSON.stringify({ question }) },
      token,
    ),
  generateMitigationPlan: (shipmentId: string, token: string) =>
    request<{ plan: AiMitigationPlan }>(
      '/api/ai/mitigate',
      { method: 'POST', body: JSON.stringify({ shipmentId }) },
      token,
    ),
  composeManifest: (prompt: string, token: string) =>
    request<{ manifest: AiComposedManifest }>(
      '/api/ai/compose-manifest',
      { method: 'POST', body: JSON.stringify({ prompt }) },
      token,
    ),
};
