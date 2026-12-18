import type {
  BranchInventoryItem,
  BranchMessage,
  Shipment,
  ShipmentStatus,
  TrackingEvent,
  UserProfile,
} from '../shared/types/shipment.ts';

const DEFAULT_SUPABASE_URL = 'https://ngdjwhsqirzzlovxkmkb.supabase.co';
const DEFAULT_SHIPMENT_TABLE = 'Shipment';

function parseSafeSupabaseBaseUrl(): string {
  const raw = process.env.SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol !== 'https:' ||
      (!parsed.hostname.endsWith('.supabase.co') && !parsed.hostname.endsWith('.supabase.in'))
    ) {
      return DEFAULT_SUPABASE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SUPABASE_URL;
  }
}

export function getSupabaseConfig() {
  const baseUrl = parseSafeSupabaseBaseUrl();
  const shipmentTable =
    (process.env.SUPABASE_SHIPMENT_TABLE?.trim() || DEFAULT_SHIPMENT_TABLE).replace(
      /[^a-zA-Z0-9_]/g,
      '',
    ) || DEFAULT_SHIPMENT_TABLE;
  const apiKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    '';

  return {
    configured: Boolean(apiKey),
    baseUrl,
    host: new URL(baseUrl).hostname,
    shipmentTable,
    shipmentEndpoint: `${baseUrl}/rest/v1/${shipmentTable}`,
    apiKey,
  };
}

function buildHeaders(apiKey: string, extra?: Record<string, string>): Record<string, string> {
  const isJwt = apiKey.split('.').length === 3;
  return {
    apikey: apiKey,
    ...(isJwt ? { Authorization: `Bearer ${apiKey}` } : {}),
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...extra,
  };
}

async function supabaseFetch(
  table: string,
  pathSuffix: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
): Promise<{ ok: boolean; status: number; data: unknown; errorText: string }> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) {
    return { ok: false, status: 0, data: null, errorText: 'SUPABASE_SERVICE_ROLE_KEY not set' };
  }
  const safeTable = table.replace(/[^a-zA-Z0-9_]/g, '');
  const url = `${cfg.baseUrl}/rest/v1/${safeTable}${pathSuffix}`;
  try {
    const res = await fetch(url, {
      ...init,
      headers: buildHeaders(cfg.apiKey, init.headers),
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      errorText: res.ok ? '' : typeof parsed === 'string' ? parsed : JSON.stringify(parsed),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorText: err instanceof Error ? err.message : 'Network error calling Supabase',
    };
  }
}

function toSnakeShipment(s: Shipment): Record<string, unknown> {
  return {
    shipment_id: s.shipmentId,
    sender: s.sender,
    receiver: s.receiver,
    product: s.product,
    quantity: s.quantity,
    status: s.status,
    shipment_date: s.shipmentDate,
    expected_date: s.expectedDate,
    delivered_date: s.deliveredDate ?? null,
    created_by: s.createdBy,
    notes: s.notes ?? '',
    updated_at: s.updatedAt,
  };
}

function toCamelShipment(s: Shipment, includeOptional: boolean): Record<string, unknown> {
  const row: Record<string, unknown> = {
    shipmentId: s.shipmentId,
    sender: s.sender,
    receiver: s.receiver,
    product: s.product,
    quantity: s.quantity,
    status: s.status,
    shipmentDate: s.shipmentDate,
    expectedDate: s.expectedDate,
    deliveredDate: s.deliveredDate ?? null,
    createdBy: s.createdBy,
    notes: s.notes ?? '',
    updatedAt: s.updatedAt,
  };
  if (includeOptional && s.proofOfDelivery) {
    row.proofOfDelivery = s.proofOfDelivery;
  }
  if (includeOptional && s.telemetry) {
    row.telemetry = s.telemetry;
  }
  return row;
}

function normalizeShipmentRow(raw: Record<string, unknown>): Shipment | null {
  const shipmentId = String(raw.shipmentId ?? raw.shipment_id ?? '').trim();
  const sender = String(raw.sender ?? '').trim();
  const receiver = String(raw.receiver ?? '').trim();
  if (!shipmentId || !sender || !receiver) return null;

  return {
    shipmentId,
    sender,
    receiver,
    product: String(raw.product ?? 'Paper Stock'),
    quantity: Math.max(1, Number(raw.quantity ?? 1)),
    status: (raw.status as ShipmentStatus) || 'Created',
    shipmentDate: String(raw.shipmentDate ?? raw.shipment_date ?? new Date().toISOString().slice(0, 10)),
    expectedDate: String(raw.expectedDate ?? raw.expected_date ?? new Date().toISOString().slice(0, 10)),
    deliveredDate:
      raw.deliveredDate !== undefined
        ? (raw.deliveredDate as string | null)
        : raw.delivered_date !== undefined
          ? (raw.delivered_date as string | null)
          : null,
    createdBy: String(raw.createdBy ?? raw.created_by ?? 'Supabase Sync'),
    notes: raw.notes ? String(raw.notes) : '',
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? new Date().toISOString()),
    proofOfDelivery:
      (raw.proofOfDelivery as Shipment['proofOfDelivery']) ??
      (raw.proof_of_delivery as Shipment['proofOfDelivery']) ??
      undefined,
    telemetry:
      raw.telemetry && typeof raw.telemetry === 'object'
        ? (raw.telemetry as Shipment['telemetry'])
        : undefined,
  };
}

async function upsertRowAdaptive(
  table: string,
  idColumns: string[],
  idValue: string,
  payloadVariants: Array<Record<string, unknown>>,
): Promise<{ synced: boolean; missingTable?: boolean; error?: string }> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return { synced: false };

  for (let i = 0; i < payloadVariants.length; i += 1) {
    const body = payloadVariants[i];
    const idCol = idColumns[Math.min(i, idColumns.length - 1)];

    // 1) Try updating existing row first
    const patchRes = await supabaseFetch(
      table,
      `?${encodeURIComponent(idCol)}=eq.${encodeURIComponent(idValue)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(body),
      },
    );

    if (patchRes.ok) {
      if (Array.isArray(patchRes.data) && patchRes.data.length > 0) {
        return { synced: true };
      }
      // 2) Row didn't exist — insert it
      const postRes = await supabaseFetch(table, '', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(body),
      });
      if (postRes.ok) {
        return { synced: true };
      }
      if (postRes.status === 404 || postRes.errorText.includes('PGRST205')) {
        return { synced: false, missingTable: true, error: postRes.errorText };
      }
      if (postRes.status !== 400 && !postRes.errorText.includes('PGRST204')) {
        return { synced: false, error: postRes.errorText };
      }
    } else if (patchRes.status === 404 || patchRes.errorText.includes('PGRST205')) {
      return { synced: false, missingTable: true, error: patchRes.errorText };
    } else if (patchRes.status !== 400 && !patchRes.errorText.includes('PGRST204')) {
      return { synced: false, error: patchRes.errorText };
    }
  }

  return { synced: false, error: `Schema mismatch writing to Supabase table "${table}"` };
}

export async function syncShipmentToSupabase(shipment: Shipment): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return false;

  const variants: Array<Record<string, unknown>> = [
    toCamelShipment(shipment, true),
    toCamelShipment(shipment, false),
    toSnakeShipment(shipment),
  ];

  const result = await upsertRowAdaptive(
    cfg.shipmentTable,
    ['shipmentId', 'shipmentId', 'shipment_id'],
    shipment.shipmentId,
    variants,
  );
  if (!result.synced && result.error) {
    console.warn(`[Supabase] Shipment ${shipment.shipmentId} sync skipped: ${result.error}`);
  }
  return result.synced;
}

export async function syncTrackingEventToSupabase(event: TrackingEvent): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return false;

  const result = await upsertRowAdaptive(
    'TrackingEvent',
    ['trackingId', 'tracking_id'],
    event.trackingId,
    [
      { ...event },
      {
        tracking_id: event.trackingId,
        shipment_id: event.shipmentId,
        status: event.status,
        location: event.location,
        note: event.note,
        updated_by: event.updatedBy,
        updated_at: event.updatedAt,
      },
    ],
  );
  return result.synced;
}

export async function syncBranchMessageToSupabase(msg: BranchMessage): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return false;

  const result = await upsertRowAdaptive(
    'BranchMessage',
    ['messageId', 'message_id'],
    msg.messageId,
    [
      { ...msg },
      {
        message_id: msg.messageId,
        branch_name: msg.branchName,
        shipment_id: msg.shipmentId ?? null,
        severity: msg.severity,
        message: msg.message,
        author_name: msg.authorName,
        author_branch: msg.authorBranch,
        created_at: msg.createdAt,
        acknowledged_by: msg.acknowledgedBy ?? null,
        acknowledged_at: msg.acknowledgedAt ?? null,
      },
    ],
  );
  return result.synced;
}

export async function syncInventoryToSupabase(item: BranchInventoryItem): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return false;

  const result = await upsertRowAdaptive(
    'BranchInventory',
    ['inventoryId', 'inventory_id'],
    item.inventoryId,
    [
      { ...item },
      {
        inventory_id: item.inventoryId,
        branch_name: item.branchName,
        product: item.product,
        boxes_in_stock: item.boxesInStock,
        reorder_point: item.reorderPoint,
        updated_at: item.updatedAt,
      },
    ],
  );
  return result.synced;
}

export async function syncUserProfileToSupabase(user: UserProfile): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return false;

  const result = await upsertRowAdaptive(
    'AppUser',
    ['userId', 'user_id'],
    user.userId,
    [
      {
        userId: user.userId,
        name: user.name,
        email: user.email,
        role: user.role,
        branch: user.branch,
        createdAt: user.createdAt,
      },
      {
        user_id: user.userId,
        name: user.name,
        email: user.email,
        role: user.role,
        branch: user.branch,
        created_at: user.createdAt,
      },
    ],
  );
  return result.synced;
}

export async function fetchShipmentsFromSupabase(): Promise<Shipment[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return null;

  const res = await supabaseFetch(cfg.shipmentTable, '?select=*');
  if (!res.ok || !Array.isArray(res.data)) {
    if (res.errorText) {
      console.warn(`[Supabase] Initial read failed: ${res.errorText}`);
    }
    return null;
  }

  return res.data
    .map((row) =>
      row && typeof row === 'object' ? normalizeShipmentRow(row as Record<string, unknown>) : null,
    )
    .filter((item): item is Shipment => Boolean(item));
}

export async function fetchTrackingEventsFromSupabase(): Promise<TrackingEvent[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return null;

  const res = await supabaseFetch('TrackingEvent', '?select=*');
  if (!res.ok || !Array.isArray(res.data)) return null;

  return res.data
    .map((row): TrackingEvent | null => {
      if (!row || typeof row !== 'object') return null;
      const r = row as Record<string, unknown>;
      const trackingId = String(r.trackingId ?? r.tracking_id ?? '').trim();
      const shipmentId = String(r.shipmentId ?? r.shipment_id ?? '').trim();
      if (!trackingId || !shipmentId) return null;
      return {
        trackingId,
        shipmentId,
        status: (r.status as ShipmentStatus) || 'Created',
        location: String(r.location ?? ''),
        note: String(r.note ?? ''),
        updatedBy: String(r.updatedBy ?? r.updated_by ?? 'Supabase'),
        updatedAt: String(r.updatedAt ?? r.updated_at ?? new Date().toISOString()),
      };
    })
    .filter((item): item is TrackingEvent => Boolean(item));
}

export async function fetchBranchMessagesFromSupabase(): Promise<BranchMessage[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return null;

  const res = await supabaseFetch('BranchMessage', '?select=*');
  if (!res.ok || !Array.isArray(res.data)) return null;

  return res.data
    .map((row): BranchMessage | null => {
      if (!row || typeof row !== 'object') return null;
      const r = row as Record<string, unknown>;
      const messageId = String(r.messageId ?? r.message_id ?? '').trim();
      const branchName = String(r.branchName ?? r.branch_name ?? '').trim();
      if (!messageId || !branchName) return null;
      return {
        messageId,
        branchName,
        shipmentId:
          r.shipmentId || r.shipment_id ? String(r.shipmentId ?? r.shipment_id) : undefined,
        severity: (r.severity as BranchMessage['severity']) || 'Info',
        message: String(r.message ?? ''),
        authorName: String(r.authorName ?? r.author_name ?? 'Operator'),
        authorBranch: String(r.authorBranch ?? r.author_branch ?? branchName),
        createdAt: String(r.createdAt ?? r.created_at ?? new Date().toISOString()),
        acknowledgedBy:
          r.acknowledgedBy || r.acknowledged_by
            ? String(r.acknowledgedBy ?? r.acknowledged_by)
            : undefined,
        acknowledgedAt:
          r.acknowledgedAt || r.acknowledged_at
            ? String(r.acknowledgedAt ?? r.acknowledged_at)
            : undefined,
      };
    })
    .filter((item): item is BranchMessage => Boolean(item));
}

export async function fetchBranchInventoryFromSupabase(): Promise<BranchInventoryItem[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return null;

  const res = await supabaseFetch('BranchInventory', '?select=*');
  if (!res.ok || !Array.isArray(res.data)) return null;

  return res.data
    .map((row): BranchInventoryItem | null => {
      if (!row || typeof row !== 'object') return null;
      const r = row as Record<string, unknown>;
      const inventoryId = String(r.inventoryId ?? r.inventory_id ?? '').trim();
      const branchName = String(r.branchName ?? r.branch_name ?? '').trim();
      const product = String(r.product ?? '').trim();
      if (!inventoryId || !branchName || !product) return null;
      return {
        inventoryId,
        branchName,
        product,
        boxesInStock: Math.max(0, Number(r.boxesInStock ?? r.boxes_in_stock ?? 0)),
        reorderPoint: Math.max(0, Number(r.reorderPoint ?? r.reorder_point ?? 250)),
        updatedAt: String(r.updatedAt ?? r.updated_at ?? new Date().toISOString()),
      };
    })
    .filter((item): item is BranchInventoryItem => Boolean(item));
}

export async function probeSupabaseStatus(): Promise<{
  configured: boolean;
  tableReady: boolean;
  rowCount: number;
  status: number;
  state: 'connected' | 'missing_tables' | 'auth_failed' | 'unconfigured' | 'unreachable';
}> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      tableReady: false,
      rowCount: 0,
      status: 0,
      state: 'unconfigured',
    };
  }
  const res = await supabaseFetch(cfg.shipmentTable, '?select=*');
  if (res.ok && Array.isArray(res.data)) {
    return {
      configured: true,
      tableReady: true,
      rowCount: res.data.length,
      status: res.status,
      state: 'connected',
    };
  }
  console.warn(
    `[Supabase] Probe failed (status=${res.status}): ${res.errorText.slice(0, 300)}`,
  );
  if (res.status === 401 || res.status === 403) {
    return {
      configured: true,
      tableReady: false,
      rowCount: 0,
      status: res.status,
      state: 'auth_failed',
    };
  }
  if (res.status === 404 || res.errorText.includes('PGRST205')) {
    return {
      configured: true,
      tableReady: false,
      rowCount: 0,
      status: res.status,
      state: 'missing_tables',
    };
  }
  return {
    configured: true,
    tableReady: false,
    rowCount: 0,
    status: res.status,
    state: 'unreachable',
  };
}
