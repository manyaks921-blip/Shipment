import fs from 'node:fs';
import path from 'node:path';
import type {
  AnalyticsSummary,
  Branch,
  BranchAnalytics,
  BranchInventoryItem,
  BranchMessage,
  CorridorAnalytics,
  DataScienceInsights,
  NetworkTopologySnapshot,
  ProductAnalytics,
  ProofOfDelivery,
  Shipment,
  ShipmentRiskPrediction,
  ShipmentStatus,
  TrackingEvent,
  UserProfile,
  UserRole,
} from '../src/types/shipment.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

export interface DatabaseState {
  users: StoredUser[];
  branches: Branch[];
  shipments: Shipment[];
  trackingHistory: TrackingEvent[];
  branchMessages: BranchMessage[];
  branchInventory: BranchInventoryItem[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const SEED_BRANCHES: Branch[] = [
  {
    branchId: 'B001',
    branchName: 'Bengaluru',
    location: 'Karnataka',
    manager: 'Rajesh Sharma',
    coordinates: { x: 258, y: 252, lat: 12.9716, lng: 77.5946 },
  },
  {
    branchId: 'B002',
    branchName: 'Mumbai',
    location: 'Maharashtra',
    manager: 'Ananya Iyer',
    coordinates: { x: 212, y: 186, lat: 19.076, lng: 72.8777 },
  },
  {
    branchId: 'B003',
    branchName: 'Delhi NCR',
    location: 'Delhi',
    manager: 'Vikram Malhotra',
    coordinates: { x: 268, y: 86, lat: 28.6139, lng: 77.209 },
  },
  {
    branchId: 'B004',
    branchName: 'Hyderabad',
    location: 'Telangana',
    manager: 'Priya Nair',
    coordinates: { x: 285, y: 206, lat: 17.385, lng: 78.4867 },
  },
  {
    branchId: 'B005',
    branchName: 'Kolkata',
    location: 'West Bengal',
    manager: 'Arjun Deshmukh',
    coordinates: { x: 375, y: 152, lat: 22.5726, lng: 88.3639 },
  },
];

const SEED_SHIPMENTS: Shipment[] = [
  {
    shipmentId: 'DM2026001',
    sender: 'Bengaluru',
    receiver: 'Mumbai',
    product: 'A4 75 GSM Copier Paper (White)',
    quantity: 500,
    status: 'In Transit',
    shipmentDate: '2026-12-16',
    expectedDate: '2026-12-18',
    deliveredDate: null,
    createdBy: 'Bengaluru Dispatch',
    notes: 'Priority pallet allocation for Mumbai Corporate Quarter-End.',
    updatedAt: '2026-12-16T14:20:00.000Z',
  },
  {
    shipmentId: 'DM2026002',
    sender: 'Bengaluru',
    receiver: 'Hyderabad',
    product: 'Recycled Bond Paper (30% PCW)',
    quantity: 320,
    status: 'Delayed',
    shipmentDate: '2026-12-11',
    expectedDate: '2026-12-14',
    deliveredDate: null,
    createdBy: 'Bengaluru Dispatch',
    notes: 'NH-44 highway congestion near Kurnool toll plaza.',
    updatedAt: '2026-12-15T18:10:00.000Z',
  },
  {
    shipmentId: 'DM2026003',
    sender: 'Delhi NCR',
    receiver: 'Mumbai',
    product: 'Glossy Presentation Stock',
    quantity: 240,
    status: 'Out for Delivery',
    shipmentDate: '2026-12-15',
    expectedDate: '2026-12-17',
    deliveredDate: null,
    createdBy: 'Delhi NCR Warehouse',
    notes: 'Arrived at Bhiwandi hub; dispatched to Bandra Kurla Complex.',
    updatedAt: '2026-12-16T19:05:00.000Z',
  },
  {
    shipmentId: 'DM2026004',
    sender: 'Kolkata',
    receiver: 'Delhi NCR',
    product: 'Heavyweight Cardstock (250 GSM)',
    quantity: 180,
    status: 'Delivered',
    shipmentDate: '2026-12-10',
    expectedDate: '2026-12-13',
    deliveredDate: '2026-12-12',
    createdBy: 'Kolkata Operations',
    notes: 'Signed at Gurugram receiving bay 2.',
    updatedAt: '2026-12-12T16:45:00.000Z',
  },
  {
    shipmentId: 'DM2026005',
    sender: 'Hyderabad',
    receiver: 'Bengaluru',
    product: 'Letterhead Cotton Paper',
    quantity: 150,
    status: 'Delivered',
    shipmentDate: '2026-12-08',
    expectedDate: '2026-12-11',
    deliveredDate: '2026-12-11',
    createdBy: 'Hyderabad Branch',
    notes: 'Delivered on schedule to Whitefield logistics dock.',
    updatedAt: '2026-12-11T11:30:00.000Z',
  },
  {
    shipmentId: 'DM2026006',
    sender: 'Mumbai',
    receiver: 'Kolkata',
    product: 'Executive Envelopes & Stationery',
    quantity: 410,
    status: 'In Transit',
    shipmentDate: '2026-12-12',
    expectedDate: '2026-12-15',
    deliveredDate: null,
    createdBy: 'Mumbai Central Logistics',
    notes: 'Overdue relative to expected delivery window; awaiting Nagpur checkpoint scan.',
    updatedAt: '2026-12-14T21:15:00.000Z',
  },
  {
    shipmentId: 'DM2026007',
    sender: 'Bengaluru',
    receiver: 'Delhi NCR',
    product: 'Legal Size Multi-Purpose Reams',
    quantity: 620,
    status: 'Dispatched',
    shipmentDate: '2026-12-16',
    expectedDate: '2026-12-19',
    deliveredDate: null,
    createdBy: 'Bengaluru Dispatch',
    notes: 'Manifest verified; departed Peenya Industrial yard.',
    updatedAt: '2026-12-16T10:00:00.000Z',
  },
  {
    shipmentId: 'DM2026008',
    sender: 'Kolkata',
    receiver: 'Mumbai',
    product: 'Thermal & Plotter Rolls',
    quantity: 95,
    status: 'Created',
    shipmentDate: '2026-12-17',
    expectedDate: '2026-12-20',
    deliveredDate: null,
    createdBy: 'Kolkata Operations',
    notes: 'Scheduled for morning freight pickup from Salt Lake hub.',
    updatedAt: '2026-12-16T20:40:00.000Z',
  },
];

const SEED_TRACKING_HISTORY: TrackingEvent[] = [
  {
    trackingId: 'T001',
    shipmentId: 'DM2026001',
    status: 'Created',
    location: 'Bengaluru',
    note: 'Shipment manifest registered for 500 boxes.',
    updatedBy: 'Bengaluru Dispatch',
    updatedAt: '2026-12-16T08:15:00.000Z',
  },
  {
    trackingId: 'T002',
    shipmentId: 'DM2026001',
    status: 'Dispatched',
    location: 'Bengaluru',
    note: 'Loaded onto Freight Carrier #KA-14 and departed Peenya depot.',
    updatedBy: 'Bengaluru Dispatch',
    updatedAt: '2026-12-16T10:30:00.000Z',
  },
  {
    trackingId: 'T003',
    shipmentId: 'DM2026001',
    status: 'In Transit',
    location: 'NH-48 Pune Expressway Corridor',
    note: 'Cleared Satara toll checkpoint; en route to Mumbai.',
    updatedBy: 'Regional Carrier',
    updatedAt: '2026-12-16T14:20:00.000Z',
  },
  {
    trackingId: 'T004',
    shipmentId: 'DM2026002',
    status: 'Created',
    location: 'Bengaluru',
    note: 'Shipment registered for Hyderabad branch replenishment.',
    updatedBy: 'Bengaluru Dispatch',
    updatedAt: '2026-12-11T09:00:00.000Z',
  },
  {
    trackingId: 'T005',
    shipmentId: 'DM2026002',
    status: 'Dispatched',
    location: 'Bengaluru',
    note: 'Departed Bengaluru depot via NH-44.',
    updatedBy: 'Bengaluru Dispatch',
    updatedAt: '2026-12-11T12:10:00.000Z',
  },
  {
    trackingId: 'T006',
    shipmentId: 'DM2026002',
    status: 'Delayed',
    location: 'Kurnool Relay Hub',
    note: 'Route delayed due to highway maintenance diversion.',
    updatedBy: 'Regional Carrier',
    updatedAt: '2026-12-15T18:10:00.000Z',
  },
  {
    trackingId: 'T007',
    shipmentId: 'DM2026003',
    status: 'Created',
    location: 'Delhi NCR',
    note: 'Order packed and labeled at Gurugram facility.',
    updatedBy: 'Delhi NCR Warehouse',
    updatedAt: '2026-12-15T09:20:00.000Z',
  },
  {
    trackingId: 'T008',
    shipmentId: 'DM2026003',
    status: 'In Transit',
    location: 'NH-48 Vadodara Corridor',
    note: 'Crossed Gujarat distribution checkpoint.',
    updatedBy: 'Regional Carrier',
    updatedAt: '2026-12-16T13:00:00.000Z',
  },
  {
    trackingId: 'T009',
    shipmentId: 'DM2026003',
    status: 'Out for Delivery',
    location: 'Mumbai',
    note: 'Out for final delivery to Bandra Kurla Complex office.',
    updatedBy: 'Mumbai Local Courier',
    updatedAt: '2026-12-16T19:05:00.000Z',
  },
  {
    trackingId: 'T010',
    shipmentId: 'DM2026004',
    status: 'Created',
    location: 'Kolkata',
    note: 'Created cardstock pallet manifest.',
    updatedBy: 'Kolkata Operations',
    updatedAt: '2026-12-10T08:00:00.000Z',
  },
  {
    trackingId: 'T011',
    shipmentId: 'DM2026004',
    status: 'Delivered',
    location: 'Delhi NCR',
    note: 'Confirmed received at Gurugram loading bay.',
    updatedBy: 'Delhi NCR Receiving',
    updatedAt: '2026-12-12T16:45:00.000Z',
  },
  {
    trackingId: 'T012',
    shipmentId: 'DM2026005',
    status: 'Created',
    location: 'Hyderabad',
    note: 'Letterhead cotton stock prepared at HITEC City depot.',
    updatedBy: 'Hyderabad Branch',
    updatedAt: '2026-12-08T09:30:00.000Z',
  },
  {
    trackingId: 'T013',
    shipmentId: 'DM2026005',
    status: 'Delivered',
    location: 'Bengaluru',
    note: 'Received and logged by Bengaluru Whitefield warehouse.',
    updatedBy: 'Bengaluru Receiving',
    updatedAt: '2026-12-11T11:30:00.000Z',
  },
  {
    trackingId: 'T014',
    shipmentId: 'DM2026006',
    status: 'Created',
    location: 'Mumbai',
    note: 'Corporate stationery bundle scheduled.',
    updatedBy: 'Mumbai Central Logistics',
    updatedAt: '2026-12-12T08:40:00.000Z',
  },
  {
    trackingId: 'T015',
    shipmentId: 'DM2026006',
    status: 'In Transit',
    location: 'Nagpur Central Corridor',
    note: 'En route east toward Kolkata.',
    updatedBy: 'Regional Carrier',
    updatedAt: '2026-12-14T21:15:00.000Z',
  },
  {
    trackingId: 'T016',
    shipmentId: 'DM2026007',
    status: 'Created',
    location: 'Bengaluru',
    note: '620 boxes staged at bay 4.',
    updatedBy: 'Bengaluru Dispatch',
    updatedAt: '2026-12-16T07:50:00.000Z',
  },
  {
    trackingId: 'T017',
    shipmentId: 'DM2026007',
    status: 'Dispatched',
    location: 'Bengaluru',
    note: 'Departed Bengaluru yard.',
    updatedBy: 'Bengaluru Dispatch',
    updatedAt: '2026-12-16T10:00:00.000Z',
  },
  {
    trackingId: 'T018',
    shipmentId: 'DM2026008',
    status: 'Created',
    location: 'Kolkata',
    note: 'Awaiting carrier pickup.',
    updatedBy: 'Kolkata Operations',
    updatedAt: '2026-12-16T20:40:00.000Z',
  },
];

const SEED_BRANCH_MESSAGES: BranchMessage[] = [
  {
    messageId: 'M001',
    branchName: 'Bengaluru',
    shipmentId: 'DM2026002',
    severity: 'Delay Alert',
    message: 'Kurnool toll diversion on NH-44 is adding ~4 hours to Hyderabad paper runs today.',
    authorName: 'Rajesh Sharma',
    authorBranch: 'Bengaluru',
    createdAt: '2026-12-16T15:10:00.000Z',
  },
  {
    messageId: 'M002',
    branchName: 'Mumbai',
    shipmentId: 'DM2026003',
    severity: 'Priority',
    message: 'Bhiwandi staging dock 3 cleared for incoming Delhi NCR glossy presentation stock.',
    authorName: 'Ananya Iyer',
    authorBranch: 'Mumbai',
    createdAt: '2026-12-16T17:45:00.000Z',
  },
  {
    messageId: 'M003',
    branchName: 'Kolkata',
    severity: 'Info',
    message: 'Morning pickup slot confirmed at Salt Lake hub for outbound west corridor cartons.',
    authorName: 'Arjun Deshmukh',
    authorBranch: 'Kolkata',
    createdAt: '2026-12-16T19:30:00.000Z',
  },
];

const SEED_BRANCH_INVENTORY: BranchInventoryItem[] = [
  {
    inventoryId: 'INV001',
    branchName: 'Bengaluru',
    product: 'A4 75 GSM Copier Paper (White)',
    boxesInStock: 1450,
    reorderPoint: 400,
    updatedAt: '2026-12-16T08:00:00.000Z',
  },
  {
    inventoryId: 'INV002',
    branchName: 'Bengaluru',
    product: 'Legal Size Multi-Purpose Reams',
    boxesInStock: 880,
    reorderPoint: 300,
    updatedAt: '2026-12-16T08:00:00.000Z',
  },
  {
    inventoryId: 'INV003',
    branchName: 'Mumbai',
    product: 'A4 75 GSM Copier Paper (White)',
    boxesInStock: 290,
    reorderPoint: 450,
    updatedAt: '2026-12-16T09:15:00.000Z',
  },
  {
    inventoryId: 'INV004',
    branchName: 'Mumbai',
    product: 'Executive Envelopes & Stationery',
    boxesInStock: 640,
    reorderPoint: 250,
    updatedAt: '2026-12-16T09:15:00.000Z',
  },
  {
    inventoryId: 'INV005',
    branchName: 'Delhi NCR',
    product: 'Glossy Presentation Stock',
    boxesInStock: 210,
    reorderPoint: 300,
    updatedAt: '2026-12-16T10:30:00.000Z',
  },
  {
    inventoryId: 'INV006',
    branchName: 'Delhi NCR',
    product: 'Heavyweight Cardstock (250 GSM)',
    boxesInStock: 720,
    reorderPoint: 250,
    updatedAt: '2026-12-16T10:30:00.000Z',
  },
  {
    inventoryId: 'INV007',
    branchName: 'Hyderabad',
    product: 'Recycled Bond Paper (30% PCW)',
    boxesInStock: 185,
    reorderPoint: 320,
    updatedAt: '2026-12-16T11:00:00.000Z',
  },
  {
    inventoryId: 'INV008',
    branchName: 'Kolkata',
    product: 'Thermal & Plotter Rolls',
    boxesInStock: 510,
    reorderPoint: 200,
    updatedAt: '2026-12-16T11:30:00.000Z',
  },
];

function ensureStoreLoaded(): DatabaseState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial: DatabaseState = {
      users: [],
      branches: SEED_BRANCHES,
      shipments: SEED_SHIPMENTS,
      trackingHistory: SEED_TRACKING_HISTORY,
      branchMessages: SEED_BRANCH_MESSAGES,
      branchInventory: SEED_BRANCH_INVENTORY,
    };
    writeStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    const isLegacyUsSeed = parsed.branches?.some((b) => b.branchName === 'Scranton');
    const missingCoords = parsed.branches?.some(
      (b) => typeof b.coordinates?.lat !== 'number' || typeof b.coordinates?.lng !== 'number',
    );
    if (isLegacyUsSeed || missingCoords) {
      const migrated: DatabaseState = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        branches: SEED_BRANCHES,
        shipments:
          isLegacyUsSeed || !Array.isArray(parsed.shipments)
            ? SEED_SHIPMENTS
            : parsed.shipments,
        trackingHistory:
          isLegacyUsSeed || !Array.isArray(parsed.trackingHistory)
            ? SEED_TRACKING_HISTORY
            : parsed.trackingHistory,
        branchMessages:
          Array.isArray(parsed.branchMessages) && !isLegacyUsSeed
            ? parsed.branchMessages
            : SEED_BRANCH_MESSAGES,
        branchInventory:
          Array.isArray(parsed.branchInventory) && !isLegacyUsSeed
            ? parsed.branchInventory
            : SEED_BRANCH_INVENTORY,
      };
      writeStore(migrated);
      return migrated;
    }
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      branches:
        Array.isArray(parsed.branches) && parsed.branches.length > 0
          ? parsed.branches
          : SEED_BRANCHES,
      shipments: Array.isArray(parsed.shipments) ? parsed.shipments : SEED_SHIPMENTS,
      trackingHistory: Array.isArray(parsed.trackingHistory)
        ? parsed.trackingHistory
        : SEED_TRACKING_HISTORY,
      branchMessages:
        Array.isArray(parsed.branchMessages) && parsed.branchMessages.length > 0
          ? parsed.branchMessages
          : SEED_BRANCH_MESSAGES,
      branchInventory:
        Array.isArray(parsed.branchInventory) && parsed.branchInventory.length > 0
          ? parsed.branchInventory
          : SEED_BRANCH_INVENTORY,
    };
  } catch {
    const fallback: DatabaseState = {
      users: [],
      branches: SEED_BRANCHES,
      shipments: SEED_SHIPMENTS,
      trackingHistory: SEED_TRACKING_HISTORY,
      branchMessages: SEED_BRANCH_MESSAGES,
      branchInventory: SEED_BRANCH_INVENTORY,
    };
    writeStore(fallback);
    return fallback;
  }
}

let state: DatabaseState = ensureStoreLoaded();

function writeStore(nextState: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(nextState, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function getBranches(): Branch[] {
  return state.branches;
}

export function listBranchMessages(branchName?: string): BranchMessage[] {
  let list = [...(state.branchMessages || [])];
  if (branchName && branchName !== 'All') {
    list = list.filter((m) => m.branchName === branchName);
  }
  return list.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function createBranchMessage(input: {
  branchName: string;
  shipmentId?: string;
  severity: BranchMessage['severity'];
  message: string;
  authorName: string;
  authorBranch: string;
}): BranchMessage {
  const existing = state.branchMessages || [];
  const maxNum = existing.reduce((max, m) => {
    const match = /^M(\d+)$/i.exec(m.messageId);
    if (!match) return max;
    const val = Number.parseInt(match[1], 10);
    return Number.isFinite(val) && val > max ? val : max;
  }, 0);
  const created: BranchMessage = {
    messageId: `M${String(maxNum + 1).padStart(3, '0')}`,
    branchName: input.branchName,
    shipmentId: input.shipmentId?.trim() ? input.shipmentId.trim().toUpperCase() : undefined,
    severity: input.severity,
    message: input.message.trim(),
    authorName: input.authorName,
    authorBranch: input.authorBranch,
    createdAt: new Date().toISOString(),
  };
  state.branchMessages = [created, ...existing];
  writeStore(state);
  return created;
}

export function acknowledgeBranchMessage(
  messageId: string,
  operatorLabel: string,
): BranchMessage | null {
  const target = (state.branchMessages || []).find(
    (m) => m.messageId.toUpperCase() === messageId.trim().toUpperCase(),
  );
  if (!target) return null;
  target.acknowledgedBy = operatorLabel;
  target.acknowledgedAt = new Date().toISOString();
  writeStore(state);
  return target;
}

export function hasAnyAdmin(): boolean {
  return state.users.some((u) => u.role === 'Admin');
}

export function findUserByEmail(email: string): StoredUser | undefined {
  const normalized = email.trim().toLowerCase();
  return state.users.find((u) => u.email.toLowerCase() === normalized);
}

export function findUserById(userId: string): StoredUser | undefined {
  return state.users.find((u) => u.userId === userId);
}

export function createUser(input: {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  branch: string;
}): UserProfile {
  const nextIndex = state.users.length + 1;
  const userId = `U${String(nextIndex).padStart(3, '0')}`;
  const stored: StoredUser = {
    userId,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    passwordHash: input.passwordHash,
    role: input.role,
    branch: input.branch,
    createdAt: new Date().toISOString(),
  };
  state.users.push(stored);
  writeStore(state);
  const { passwordHash: _omit, ...profile } = stored;
  return profile;
}

export function sanitizeUser(user: StoredUser): UserProfile {
  const { passwordHash: _omit, ...profile } = user;
  return profile;
}

export function listShipments(filters?: {
  search?: string;
  sender?: string;
  receiver?: string;
  status?: string;
  date?: string;
}): Shipment[] {
  let result = [...state.shipments];
  if (filters?.sender && filters.sender !== 'All') {
    result = result.filter((s) => s.sender === filters.sender);
  }
  if (filters?.receiver && filters.receiver !== 'All') {
    result = result.filter((s) => s.receiver === filters.receiver);
  }
  if (filters?.status && filters.status !== 'All') {
    result = result.filter((s) => s.status === filters.status);
  }
  if (filters?.date) {
    result = result.filter((s) => s.shipmentDate === filters.date);
  }
  if (filters?.search) {
    const q = filters.search.trim().toLowerCase();
    const isExceptionQuery = ['failed', 'fail', 'overdue', 'exception', 'delay', 'delayed'].some(
      (kw) => q === kw || q.includes(kw),
    );
    result = result.filter(
      (s) =>
        s.shipmentId.toLowerCase().includes(q) ||
        s.sender.toLowerCase().includes(q) ||
        s.receiver.toLowerCase().includes(q) ||
        s.product.toLowerCase().includes(q) ||
        s.status.toLowerCase().includes(q) ||
        (s.notes || '').toLowerCase().includes(q) ||
        (isExceptionQuery &&
          (s.status === 'Delayed' || s.status === 'Cancelled' || isShipmentOverdue(s))),
    );
  }
  return result.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export function getShipmentById(shipmentId: string): Shipment | undefined {
  const normalized = shipmentId.trim().toUpperCase();
  return state.shipments.find((s) => s.shipmentId.toUpperCase() === normalized);
}

export function getShipmentHistory(shipmentId: string): TrackingEvent[] {
  const normalized = shipmentId.trim().toUpperCase();
  return state.trackingHistory
    .filter((t) => t.shipmentId.toUpperCase() === normalized)
    .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());
}

export function getRecentTrackingEvents(limit = 15): TrackingEvent[] {
  return [...state.trackingHistory]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, limit);
}

function nextShipmentId(): string {
  const maxNum = state.shipments.reduce((max, s) => {
    const match = /^DM2026(\d+)$/i.exec(s.shipmentId);
    if (!match) return max;
    const val = Number.parseInt(match[1], 10);
    return Number.isFinite(val) && val > max ? val : max;
  }, 0);
  return `DM2026${String(maxNum + 1).padStart(3, '0')}`;
}

function nextTrackingId(): string {
  const maxNum = state.trackingHistory.reduce((max, t) => {
    const match = /^T(\d+)$/i.exec(t.trackingId);
    if (!match) return max;
    const val = Number.parseInt(match[1], 10);
    return Number.isFinite(val) && val > max ? val : max;
  }, 0);
  return `T${String(maxNum + 1).padStart(3, '0')}`;
}

export function createShipment(input: {
  sender: string;
  receiver: string;
  product: string;
  quantity: number;
  shipmentDate: string;
  expectedDate: string;
  notes?: string;
  createdBy: string;
}): { shipment: Shipment; event: TrackingEvent } {
  const now = new Date().toISOString();
  const shipmentId = nextShipmentId();
  const shipment: Shipment = {
    shipmentId,
    sender: input.sender,
    receiver: input.receiver,
    product: input.product.trim(),
    quantity: input.quantity,
    status: 'Created',
    shipmentDate: input.shipmentDate,
    expectedDate: input.expectedDate,
    deliveredDate: null,
    createdBy: input.createdBy,
    notes: input.notes?.trim() || '',
    updatedAt: now,
  };
  const event: TrackingEvent = {
    trackingId: nextTrackingId(),
    shipmentId,
    status: 'Created',
    location: input.sender,
    note: `Shipment registered: ${input.quantity} boxes of ${input.product.trim()}.`,
    updatedBy: input.createdBy,
    updatedAt: now,
  };
  state.shipments.unshift(shipment);
  state.trackingHistory.push(event);
  writeStore(state);
  return { shipment, event };
}

export function createShipmentsBatch(
  inputs: Array<{
    sender: string;
    receiver: string;
    product: string;
    quantity: number;
    shipmentDate: string;
    expectedDate: string;
    notes?: string;
    createdBy: string;
  }>,
): { shipments: Shipment[]; events: TrackingEvent[] } {
  const now = new Date().toISOString();
  const createdShipments: Shipment[] = [];
  const createdEvents: TrackingEvent[] = [];

  for (const input of inputs) {
    const shipmentId = nextShipmentId();
    const shipment: Shipment = {
      shipmentId,
      sender: input.sender,
      receiver: input.receiver,
      product: input.product.trim(),
      quantity: input.quantity,
      status: 'Created',
      shipmentDate: input.shipmentDate,
      expectedDate: input.expectedDate,
      deliveredDate: null,
      createdBy: input.createdBy,
      notes: input.notes?.trim() || '',
      updatedAt: now,
    };
    const event: TrackingEvent = {
      trackingId: nextTrackingId(),
      shipmentId,
      status: 'Created',
      location: input.sender,
      note: `Batch manifest registered: ${input.quantity} boxes of ${input.product.trim()}.`,
      updatedBy: input.createdBy,
      updatedAt: now,
    };
    state.shipments.unshift(shipment);
    state.trackingHistory.push(event);
    createdShipments.push(shipment);
    createdEvents.push(event);
  }

  writeStore(state);
  return { shipments: createdShipments, events: createdEvents };
}

export function updateShipmentStatus(input: {
  shipmentId: string;
  status: ShipmentStatus;
  location: string;
  note?: string;
  updatedBy: string;
  proofOfDelivery?: {
    recipientName: string;
    receivingBay: string;
  };
}): { shipment: Shipment; event: TrackingEvent } | null {
  const shipment = getShipmentById(input.shipmentId);
  if (!shipment) return null;

  const previousStatus = shipment.status;
  const now = new Date().toISOString();
  shipment.status = input.status;
  shipment.updatedAt = now;
  if (input.status === 'Delivered' && !shipment.deliveredDate) {
    shipment.deliveredDate = now.slice(0, 10);
  }
  if (input.status === 'Delivered' && input.proofOfDelivery?.recipientName?.trim()) {
    const pod: ProofOfDelivery = {
      recipientName: input.proofOfDelivery.recipientName.trim(),
      receivingBay: input.proofOfDelivery.receivingBay.trim() || 'Main Receiving Dock',
      signedAt: now,
      signedBy: input.updatedBy,
    };
    shipment.proofOfDelivery = pod;
  }
  if (input.note && input.note.trim()) {
    shipment.notes = input.note.trim();
  }

  // Credit destination inventory when transitioning to Delivered for the first time
  if (input.status === 'Delivered' && previousStatus !== 'Delivered') {
    adjustBranchInventory({
      branchName: shipment.receiver,
      product: shipment.product,
      deltaBoxes: shipment.quantity,
    });
  }

  const podSuffix =
    input.status === 'Delivered' && shipment.proofOfDelivery
      ? ` Signed by ${shipment.proofOfDelivery.recipientName} (${shipment.proofOfDelivery.receivingBay}).`
      : '';

  const event: TrackingEvent = {
    trackingId: nextTrackingId(),
    shipmentId: shipment.shipmentId,
    status: input.status,
    location: input.location.trim() || shipment.receiver,
    note: `${input.note?.trim() || `Status updated to ${input.status}.`}${podSuffix}`.trim(),
    updatedBy: input.updatedBy,
    updatedAt: now,
  };

  state.trackingHistory.push(event);
  writeStore(state);
  return { shipment, event };
}

export function bulkUpdateShipmentsStatus(input: {
  shipmentIds: string[];
  status: ShipmentStatus;
  location: string;
  note?: string;
  updatedBy: string;
}): { shipments: Shipment[]; events: TrackingEvent[] } {
  const updatedShipments: Shipment[] = [];
  const createdEvents: TrackingEvent[] = [];
  const now = new Date().toISOString();

  for (const id of input.shipmentIds) {
    const shipment = getShipmentById(id);
    if (!shipment) continue;
    const previousStatus = shipment.status;
    shipment.status = input.status;
    shipment.updatedAt = now;
    if (input.status === 'Delivered' && !shipment.deliveredDate) {
      shipment.deliveredDate = now.slice(0, 10);
    }
    if (input.note && input.note.trim()) {
      shipment.notes = input.note.trim();
    }
    if (input.status === 'Delivered' && previousStatus !== 'Delivered') {
      adjustBranchInventory({
        branchName: shipment.receiver,
        product: shipment.product,
        deltaBoxes: shipment.quantity,
      });
    }
    const event: TrackingEvent = {
      trackingId: nextTrackingId(),
      shipmentId: shipment.shipmentId,
      status: input.status,
      location: input.location.trim() || shipment.receiver,
      note: input.note?.trim() || `Bulk status updated to ${input.status}.`,
      updatedBy: input.updatedBy,
      updatedAt: now,
    };
    state.trackingHistory.push(event);
    updatedShipments.push(shipment);
    createdEvents.push(event);
  }

  if (updatedShipments.length > 0) {
    writeStore(state);
  }
  return { shipments: updatedShipments, events: createdEvents };
}

export function rescheduleShipmentExpectedDate(input: {
  shipmentId: string;
  expectedDate: string;
  reason?: string;
  updatedBy: string;
}): { shipment: Shipment; event: TrackingEvent } | null {
  const shipment = getShipmentById(input.shipmentId);
  if (!shipment) return null;

  const previousDate = shipment.expectedDate;
  const now = new Date().toISOString();
  shipment.expectedDate = input.expectedDate;
  shipment.updatedAt = now;
  if (input.reason && input.reason.trim()) {
    shipment.notes = input.reason.trim();
  }

  const event: TrackingEvent = {
    trackingId: nextTrackingId(),
    shipmentId: shipment.shipmentId,
    status: shipment.status,
    location: shipment.receiver,
    note: `Expected delivery rescheduled from ${previousDate} to ${input.expectedDate}${
      input.reason?.trim() ? ` — ${input.reason.trim()}` : '.'
    }`,
    updatedBy: input.updatedBy,
    updatedAt: now,
  };
  state.trackingHistory.push(event);
  writeStore(state);
  return { shipment, event };
}

export function listBranchInventory(branchName?: string): BranchInventoryItem[] {
  let list = [...(state.branchInventory || [])];
  if (branchName && branchName !== 'All') {
    list = list.filter((i) => i.branchName === branchName);
  }
  return list.sort(
    (a, b) =>
      a.branchName.localeCompare(b.branchName) || a.product.localeCompare(b.product),
  );
}

export function adjustBranchInventory(input: {
  branchName: string;
  product: string;
  deltaBoxes: number;
  reorderPoint?: number;
}): BranchInventoryItem {
  const list = state.branchInventory || [];
  const existing = list.find(
    (item) =>
      item.branchName === input.branchName &&
      item.product.toLowerCase() === input.product.trim().toLowerCase(),
  );
  const now = new Date().toISOString();
  if (existing) {
    existing.boxesInStock = Math.max(0, existing.boxesInStock + input.deltaBoxes);
    if (typeof input.reorderPoint === 'number' && input.reorderPoint >= 0) {
      existing.reorderPoint = input.reorderPoint;
    }
    existing.updatedAt = now;
    writeStore(state);
    return existing;
  }

  const maxNum = list.reduce((max, item) => {
    const match = /^INV(\d+)$/i.exec(item.inventoryId);
    if (!match) return max;
    const val = Number.parseInt(match[1], 10);
    return Number.isFinite(val) && val > max ? val : max;
  }, 0);

  const created: BranchInventoryItem = {
    inventoryId: `INV${String(maxNum + 1).padStart(3, '0')}`,
    branchName: input.branchName,
    product: input.product.trim(),
    boxesInStock: Math.max(0, input.deltaBoxes),
    reorderPoint:
      typeof input.reorderPoint === 'number' && input.reorderPoint >= 0
        ? input.reorderPoint
        : 250,
    updatedAt: now,
  };
  state.branchInventory = [...list, created];
  writeStore(state);
  return created;
}

export function isShipmentOverdue(s: Shipment, referenceDate = new Date()): boolean {
  if (s.status === 'Delivered' || s.status === 'Cancelled') return false;
  const today = referenceDate.toISOString().slice(0, 10);
  return s.expectedDate < today;
}

export function computeAnalytics(): AnalyticsSummary {
  const shipments = state.shipments;
  const totalShipments = shipments.length;
  const delivered = shipments.filter((s) => s.status === 'Delivered');
  const inTransit = shipments.filter(
    (s) => s.status === 'In Transit' || s.status === 'Out for Delivery',
  );
  const pending = shipments.filter(
    (s) => s.status === 'Created' || s.status === 'Dispatched',
  );
  const delayed = shipments.filter((s) => s.status === 'Delayed');
  const cancelled = shipments.filter((s) => s.status === 'Cancelled');
  const overdueActive = shipments.filter((s) => isShipmentOverdue(s));

  const nonCancelled = shipments.filter((s) => s.status !== 'Cancelled');
  const deliverySuccessRate =
    nonCancelled.length > 0
      ? Math.round((delivered.length / nonCancelled.length) * 1000) / 10
      : 0;

  const deliveryDurations = delivered
    .map((s) => {
      const start = new Date(s.shipmentDate).getTime();
      const end = new Date(s.deliveredDate || s.updatedAt.slice(0, 10)).getTime();
      const diffDays = (end - start) / (1000 * 60 * 60 * 24);
      return Number.isFinite(diffDays) && diffDays >= 0 ? diffDays : 0;
    });

  const averageDeliveryDays =
    deliveryDurations.length > 0
      ? Math.round(
          (deliveryDurations.reduce((acc, v) => acc + v, 0) / deliveryDurations.length) *
            10,
        ) / 10
      : 0;

  const statuses: ShipmentStatus[] = [
    'Created',
    'Dispatched',
    'In Transit',
    'Out for Delivery',
    'Delivered',
    'Delayed',
    'Cancelled',
  ];

  const statusDistribution = statuses.map((status) => ({
    status,
    count: shipments.filter((s) => s.status === status).length,
  }));

  const branchBreakdown: BranchAnalytics[] = state.branches.map((branch) => {
    const sent = shipments.filter((s) => s.sender === branch.branchName);
    const received = shipments.filter((s) => s.receiver === branch.branchName);
    const related = shipments.filter(
      (s) => s.sender === branch.branchName || s.receiver === branch.branchName,
    );
    const delayedBranch = related.filter(
      (s) => s.status === 'Delayed' || isShipmentOverdue(s),
    );
    const deliveredBranch = related.filter((s) => s.status === 'Delivered');
    const boxes = related.reduce((sum, s) => sum + s.quantity, 0);
    const nonDelayed = related.length - delayedBranch.length;
    const onTimeRate =
      related.length > 0 ? Math.round((nonDelayed / related.length) * 100) : 100;

    return {
      branchName: branch.branchName,
      sentCount: sent.length,
      receivedCount: received.length,
      delayedCount: delayedBranch.length,
      deliveredCount: deliveredBranch.length,
      totalBoxesMoved: boxes,
      onTimeRate,
    };
  });

  const sortedByActivity = [...branchBreakdown].sort(
    (a, b) => b.sentCount + b.receivedCount - (a.sentCount + a.receivedCount),
  );

  const totalBoxesMoved = shipments.reduce((sum, s) => sum + s.quantity, 0);

  const corridorMap = new Map<string, Shipment[]>();
  for (const s of shipments) {
    const key = `${s.sender} → ${s.receiver}`;
    const list = corridorMap.get(key) || [];
    list.push(s);
    corridorMap.set(key, list);
  }

  const corridorBreakdown: CorridorAnalytics[] = Array.from(corridorMap.entries())
    .map(([corridor, list]) => {
      const delayedInCorridor = list.filter(
        (s) => s.status === 'Delayed' || isShipmentOverdue(s),
      );
      const deliveredInCorridor = list.filter((s) => s.status === 'Delivered');
      const durations = deliveredInCorridor.map((s) => {
        const start = new Date(s.shipmentDate).getTime();
        const end = new Date(s.deliveredDate || s.updatedAt.slice(0, 10)).getTime();
        const diff = (end - start) / (1000 * 60 * 60 * 24);
        return Number.isFinite(diff) && diff >= 0 ? diff : 0;
      });
      const averageDays =
        durations.length > 0
          ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10
          : 0;
      const nonDelayed = list.length - delayedInCorridor.length;
      const onTimeRate = list.length > 0 ? Math.round((nonDelayed / list.length) * 100) : 100;

      return {
        corridor,
        sender: list[0].sender,
        receiver: list[0].receiver,
        shipmentCount: list.length,
        totalBoxes: list.reduce((sum, s) => sum + s.quantity, 0),
        delayedCount: delayedInCorridor.length,
        deliveredCount: deliveredInCorridor.length,
        onTimeRate,
        averageDays,
      };
    })
    .sort((a, b) => b.shipmentCount - a.shipmentCount || b.totalBoxes - a.totalBoxes);

  const productMap = new Map<string, { shipmentCount: number; totalBoxes: number }>();
  for (const s of shipments) {
    const cur = productMap.get(s.product) || { shipmentCount: 0, totalBoxes: 0 };
    cur.shipmentCount += 1;
    cur.totalBoxes += s.quantity;
    productMap.set(s.product, cur);
  }

  const productBreakdown: ProductAnalytics[] = Array.from(productMap.entries())
    .map(([product, stats]) => ({
      product,
      shipmentCount: stats.shipmentCount,
      totalBoxes: stats.totalBoxes,
      sharePct:
        totalBoxesMoved > 0
          ? Math.round((stats.totalBoxes / totalBoxesMoved) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.totalBoxes - a.totalBoxes);

  return {
    totalShipments,
    totalBoxesMoved,
    deliveredCount: delivered.length,
    inTransitCount: inTransit.length,
    pendingCount: pending.length,
    delayedCount: delayed.length,
    cancelledCount: cancelled.length,
    overdueActiveCount: overdueActive.length,
    deliverySuccessRate,
    averageDeliveryDays,
    mostActiveBranch: sortedByActivity[0]?.branchName ?? 'Bengaluru',
    statusDistribution,
    branchBreakdown,
    corridorBreakdown,
    productBreakdown,
  };
}

export function computeDataScienceInsights(): DataScienceInsights {
  const shipments = state.shipments;
  const analytics = computeAnalytics();
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMs = new Date(todayStr).getTime();

  const quantities = shipments.map((s) => s.quantity);
  const meanShipmentBoxes =
    quantities.length > 0
      ? Math.round(quantities.reduce((a, b) => a + b, 0) / quantities.length)
      : 0;
  const variance =
    quantities.length > 1
      ? quantities.reduce((acc, q) => acc + (q - meanShipmentBoxes) ** 2, 0) /
        quantities.length
      : 0;
  const stdDevShipmentBoxes = Math.round(Math.sqrt(variance));

  const corridorDelayMap = new Map<string, number>();
  for (const c of analytics.corridorBreakdown) {
    corridorDelayMap.set(c.corridor, 100 - c.onTimeRate);
  }

  const active = shipments.filter(
    (s) => s.status !== 'Delivered' && s.status !== 'Cancelled',
  );

  const predictions: ShipmentRiskPrediction[] = active
    .map((s) => {
      const corridorKey = `${s.sender} → ${s.receiver}`;
      const corridorDelayPct = corridorDelayMap.get(corridorKey) ?? 0;
      const expectedMs = new Date(s.expectedDate).getTime();
      const shipMs = new Date(s.shipmentDate).getTime();
      const daysRemaining = Math.round((expectedMs - todayMs) / 86400000);
      const elapsedDays = Math.max(0, Math.round((todayMs - shipMs) / 86400000));
      const cargoZ =
        stdDevShipmentBoxes > 0
          ? Math.max(0, (s.quantity - meanShipmentBoxes) / stdDevShipmentBoxes)
          : 0;

      let score = 12;
      const reasons: string[] = [];

      if (s.status === 'Delayed') {
        score += 48;
        reasons.push('Active delay hold reported');
      }
      if (daysRemaining < 0) {
        const overdueBoost = Math.min(35, Math.abs(daysRemaining) * 12);
        score += overdueBoost;
        reasons.push(`${Math.abs(daysRemaining)}d past SLA window`);
      } else if (daysRemaining <= 1 && (s.status === 'Created' || s.status === 'Dispatched')) {
        score += 26;
        reasons.push('Still pre-transit near delivery cutoff');
      }
      if (corridorDelayPct > 0) {
        score += Math.round(corridorDelayPct * 0.25);
        reasons.push(`${corridorDelayPct}% historical lane delay rate`);
      }
      if (cargoZ > 0.75) {
        score += Math.min(12, Math.round(cargoZ * 8));
        reasons.push(`Heavy cargo load (+${cargoZ.toFixed(1)}σ above mean)`);
      }
      if (elapsedDays >= 2 && s.status === 'Created') {
        score += 15;
        reasons.push('Staged without dispatch for 2+ days');
      }

      const riskScore = Math.max(5, Math.min(99, Math.round(score)));
      const riskLevel: ShipmentRiskPrediction['riskLevel'] =
        riskScore >= 65 ? 'High' : riskScore >= 35 ? 'Moderate' : 'Low';
      const predictedDelayDays =
        riskScore >= 75 ? 2 : riskScore >= 50 ? 1 : 0;

      return {
        shipmentId: s.shipmentId,
        corridor: corridorKey,
        status: s.status,
        expectedDate: s.expectedDate,
        riskScore,
        riskLevel,
        predictedDelayDays,
        primaryFactor: reasons[0] || 'On-schedule corridor progression',
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore);

  const inventoryBurnForecast = (state.branchInventory || [])
    .map((item) => {
      const inboundBoxes = active
        .filter(
          (s) =>
            s.receiver === item.branchName &&
            s.product.toLowerCase() === item.product.toLowerCase(),
        )
        .reduce((sum, s) => sum + s.quantity, 0);
      const stockGapBoxes = item.reorderPoint - (item.boxesInStock + inboundBoxes);
      const urgency: 'Critical' | 'Watch' | 'Healthy' =
        item.boxesInStock <= item.reorderPoint && inboundBoxes === 0
          ? 'Critical'
          : item.boxesInStock <= item.reorderPoint
            ? 'Watch'
            : 'Healthy';
      return {
        branchName: item.branchName,
        product: item.product,
        boxesInStock: item.boxesInStock,
        reorderPoint: item.reorderPoint,
        inboundBoxes,
        stockGapBoxes: Math.max(0, stockGapBoxes),
        urgency,
      };
    })
    .sort((a, b) => {
      const rank = { Critical: 0, Watch: 1, Healthy: 2 };
      return rank[a.urgency] - rank[b.urgency] || b.stockGapBoxes - a.stockGapBoxes;
    });

  return {
    generatedAt: new Date().toISOString(),
    modelName: 'Corridor Delay Risk & Stock Coverage Model v1.0',
    activeShipmentCount: active.length,
    highRiskCount: predictions.filter((p) => p.riskLevel === 'High').length,
    meanShipmentBoxes,
    stdDevShipmentBoxes,
    predictions,
    inventoryBurnForecast,
  };
}

export function computeNetworkTopology(activeClients: number): NetworkTopologySnapshot {
  const active = state.shipments.filter(
    (s) => s.status !== 'Delivered' && s.status !== 'Cancelled',
  );
  const nodes = state.branches.map((b) => {
    const outboundActive = active.filter((s) => s.sender === b.branchName).length;
    const inboundActive = active.filter((s) => s.receiver === b.branchName).length;
    const delayedCount = active.filter(
      (s) =>
        (s.sender === b.branchName || s.receiver === b.branchName) &&
        (s.status === 'Delayed' || isShipmentOverdue(s)),
    ).length;
    return {
      branchId: b.branchId,
      branchName: b.branchName,
      x: b.coordinates.x,
      y: b.coordinates.y,
      outboundActive,
      inboundActive,
      delayedCount,
    };
  });

  const edgeMap = new Map<
    string,
    {
      corridor: string;
      from: string;
      to: string;
      activeShipments: number;
      delayedCount: number;
      totalBoxes: number;
    }
  >();

  for (const s of active) {
    const corridor = `${s.sender} → ${s.receiver}`;
    const current = edgeMap.get(corridor) || {
      corridor,
      from: s.sender,
      to: s.receiver,
      activeShipments: 0,
      delayedCount: 0,
      totalBoxes: 0,
    };
    current.activeShipments += 1;
    current.totalBoxes += s.quantity;
    if (s.status === 'Delayed' || isShipmentOverdue(s)) {
      current.delayedCount += 1;
    }
    edgeMap.set(corridor, current);
  }

  return {
    generatedAt: new Date().toISOString(),
    activeClients,
    nodes,
    edges: Array.from(edgeMap.values()),
  };
}

export function getStoreSizeKb(): number {
  try {
    const stats = fs.statSync(STORE_PATH);
    return Math.max(1, Math.round((stats.size / 1024) * 10) / 10);
  } catch {
    return 1;
  }
}

export function getCloudSnapshot() {
  return {
    exportedAt: new Date().toISOString(),
    application: 'The Shipment Tracker — Dunder Mifflin India',
    branches: state.branches,
    shipments: state.shipments,
    trackingHistory: state.trackingHistory,
    branchMessages: state.branchMessages,
    branchInventory: state.branchInventory,
    analytics: computeAnalytics(),
    dataScienceInsights: computeDataScienceInsights(),
  };
}
