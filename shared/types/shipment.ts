export const SHIPMENT_STATUSES = [
  'Created',
  'Dispatched',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Delayed',
  'Cancelled',
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const USER_ROLES = ['Admin', 'Employee'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface Branch {
  branchId: string;
  branchName: string;
  location: string;
  manager: string;
  coordinates: {
    x: number;
    y: number;
    lat: number;
    lng: number;
  };
}

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  branch: string;
  createdAt: string;
}

export interface ProofOfDelivery {
  recipientName: string;
  receivingBay: string;
  signedAt: string;
  signedBy: string;
}

export interface ShipmentTelemetry {
  lat: number;
  lng: number;
  progressPct: number;
  speedKmh: number;
  headingDeg: number;
  locationName: string;
  vehicleNumber: string;
  driverName: string;
  source: 'gps-device' | 'highway-checkpoint' | 'status-milestone' | 'corridor-schedule';
  updatedAt: string;
}

export interface Shipment {
  shipmentId: string;
  sender: string;
  receiver: string;
  product: string;
  quantity: number;
  status: ShipmentStatus;
  shipmentDate: string;
  expectedDate: string;
  deliveredDate?: string | null;
  createdBy: string;
  notes?: string;
  updatedAt: string;
  proofOfDelivery?: ProofOfDelivery;
  telemetry?: ShipmentTelemetry;
}

export interface BranchInventoryItem {
  inventoryId: string;
  branchName: string;
  product: string;
  boxesInStock: number;
  reorderPoint: number;
  updatedAt: string;
}

export interface TrackingEvent {
  trackingId: string;
  shipmentId: string;
  status: ShipmentStatus;
  location: string;
  note: string;
  updatedBy: string;
  updatedAt: string;
}

export interface BranchAnalytics {
  branchName: string;
  sentCount: number;
  receivedCount: number;
  delayedCount: number;
  deliveredCount: number;
  totalBoxesMoved: number;
  onTimeRate: number;
}

export interface CorridorAnalytics {
  corridor: string;
  sender: string;
  receiver: string;
  shipmentCount: number;
  totalBoxes: number;
  delayedCount: number;
  deliveredCount: number;
  onTimeRate: number;
  averageDays: number;
}

export interface ProductAnalytics {
  product: string;
  shipmentCount: number;
  totalBoxes: number;
  sharePct: number;
}

export interface AnalyticsSummary {
  totalShipments: number;
  totalBoxesMoved: number;
  deliveredCount: number;
  inTransitCount: number;
  pendingCount: number;
  delayedCount: number;
  cancelledCount: number;
  overdueActiveCount: number;
  deliverySuccessRate: number;
  averageDeliveryDays: number;
  mostActiveBranch: string;
  statusDistribution: Array<{ status: ShipmentStatus; count: number }>;
  branchBreakdown: BranchAnalytics[];
  corridorBreakdown: CorridorAnalytics[];
  productBreakdown: ProductAnalytics[];
}

export interface AiTriageFlag {
  shipmentId: string;
  severity: 'High' | 'Medium' | 'Low';
  route: string;
  reason: string;
  recommendedAction: string;
}

export interface AiOperationsReport {
  generatedAt: string;
  executiveSummary: string;
  bottleneckBranch: string;
  flaggedShipments: AiTriageFlag[];
  recommendations: string[];
}

export interface AiMitigationPlan {
  shipmentId: string;
  rootCause: string;
  recoverySteps: string[];
  recommendedNotice: string;
  targetBranch: string;
}

export interface BranchMessage {
  messageId: string;
  branchName: string;
  shipmentId?: string;
  severity: 'Info' | 'Priority' | 'Delay Alert';
  message: string;
  authorName: string;
  authorBranch: string;
  createdAt: string;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
}

export interface ShipmentRiskPrediction {
  shipmentId: string;
  corridor: string;
  status: ShipmentStatus;
  expectedDate: string;
  riskScore: number;
  riskLevel: 'High' | 'Moderate' | 'Low';
  predictedDelayDays: number;
  primaryFactor: string;
}

export interface DataScienceInsights {
  generatedAt: string;
  modelName: string;
  activeShipmentCount: number;
  highRiskCount: number;
  meanShipmentBoxes: number;
  stdDevShipmentBoxes: number;
  predictions: ShipmentRiskPrediction[];
  inventoryBurnForecast: Array<{
    branchName: string;
    product: string;
    boxesInStock: number;
    reorderPoint: number;
    inboundBoxes: number;
    stockGapBoxes: number;
    urgency: 'Critical' | 'Watch' | 'Healthy';
  }>;
}

export interface AiComposedManifest {
  sender: string;
  receiver: string;
  product: string;
  quantity: number;
  expectedDate: string;
  notes: string;
  rationale: string;
}

export interface CloudRuntimeInfo {
  environment: string;
  nodeVersion: string;
  storeSizeKb: number;
  totalRecords: {
    branches: number;
    shipments: number;
    events: number;
    messages: number;
    inventoryItems: number;
  };
  services: {
    geminiConfigured: boolean;
    mapsKeyConfigured: boolean;
    supabaseConfigured: boolean;
    supabaseEndpoint: string;
    supabaseTableReady?: boolean;
    supabaseRowCount?: number;
    supabaseStatusCode?: number;
    supabaseState?: 'connected' | 'missing_tables' | 'auth_failed' | 'unconfigured' | 'unreachable';
    socketTransport: string;
  };
  snapshotTimestamp: string;
}

export interface NetworkTopologySnapshot {
  generatedAt: string;
  activeClients: number;
  nodes: Array<{
    branchId: string;
    branchName: string;
    x: number;
    y: number;
    outboundActive: number;
    inboundActive: number;
    delayedCount: number;
  }>;
  edges: Array<{
    corridor: string;
    from: string;
    to: string;
    activeShipments: number;
    delayedCount: number;
    totalBoxes: number;
  }>;
}
