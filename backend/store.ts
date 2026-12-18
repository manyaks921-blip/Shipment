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
  ShipmentTelemetry,
  TrackingEvent,
  UserProfile,
  UserRole,
} from '../shared/types/shipment.ts';
import {
  fetchBranchInventoryFromSupabase,
  fetchBranchMessagesFromSupabase,
  fetchShipmentsFromSupabase,
  fetchTrackingEventsFromSupabase,
  getSupabaseConfig,
  syncBranchMessageToSupabase,
  syncInventoryToSupabase,
  syncShipmentToSupabase,
  syncTrackingEventToSupabase,
  syncUserProfileToSupabase,
} from './supabase.ts';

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
  {
    shipmentId: 'DM2026009',
    sender: 'Mumbai',
    receiver: 'Bengaluru',
    product: 'A4 75 GSM Copier Paper (White)',
    quantity: 450,
    status: 'Delivered',
    shipmentDate: '2026-12-09',
    expectedDate: '2026-12-12',
    deliveredDate: '2026-12-12',
    createdBy: 'Mumbai Central Logistics',
    notes: 'Delivered to Whitefield hub ahead of weekend cutoff.',
    updatedAt: '2026-12-12T15:20:00.000Z',
    proofOfDelivery: {
      recipientName: 'Karthik Rao',
      receivingBay: 'Whitefield Dock 2',
      signedAt: '2026-12-12T15:20:00.000Z',
      signedBy: 'Rajesh Sharma (Bengaluru)',
    },
  },
  {
    shipmentId: 'DM2026010',
    sender: 'Delhi NCR',
    receiver: 'Hyderabad',
    product: 'Heavyweight Cardstock (250 GSM)',
    quantity: 300,
    status: 'In Transit',
    shipmentDate: '2026-12-16',
    expectedDate: '2026-12-19',
    deliveredDate: null,
    createdBy: 'Delhi NCR Warehouse',
    notes: 'Nagpur relay checkpoint cleared; expected tomorrow evening.',
    updatedAt: '2026-12-17T16:40:00.000Z',
  },
  {
    shipmentId: 'DM2026011',
    sender: 'Hyderabad',
    receiver: 'Mumbai',
    product: 'Executive Envelopes & Stationery',
    quantity: 280,
    status: 'Delivered',
    shipmentDate: '2026-12-11',
    expectedDate: '2026-12-14',
    deliveredDate: '2026-12-13',
    createdBy: 'Hyderabad Branch',
    notes: 'Early arrival logged at Bhiwandi receiving bay 1.',
    updatedAt: '2026-12-13T17:10:00.000Z',
    proofOfDelivery: {
      recipientName: 'Neha Kulkarni',
      receivingBay: 'Bhiwandi Bay 1',
      signedAt: '2026-12-13T17:10:00.000Z',
      signedBy: 'Ananya Iyer (Mumbai)',
    },
  },
  {
    shipmentId: 'DM2026012',
    sender: 'Delhi NCR',
    receiver: 'Kolkata',
    product: 'A4 75 GSM Copier Paper (White)',
    quantity: 750,
    status: 'Delayed',
    shipmentDate: '2026-12-12',
    expectedDate: '2026-12-16',
    deliveredDate: null,
    createdBy: 'Delhi NCR Warehouse',
    notes: 'Dense winter fog along Kanpur-Varanasi freight corridor.',
    updatedAt: '2026-12-17T08:15:00.000Z',
  },
  {
    shipmentId: 'DM2026013',
    sender: 'Mumbai',
    receiver: 'Delhi NCR',
    product: 'Glossy Presentation Stock',
    quantity: 360,
    status: 'Out for Delivery',
    shipmentDate: '2026-12-15',
    expectedDate: '2026-12-18',
    deliveredDate: null,
    createdBy: 'Mumbai Central Logistics',
    notes: 'Out on local van #DL-08 for Connaught Place corporate drop.',
    updatedAt: '2026-12-18T04:50:00.000Z',
  },
  {
    shipmentId: 'DM2026014',
    sender: 'Hyderabad',
    receiver: 'Kolkata',
    product: 'Legal Size Multi-Purpose Reams',
    quantity: 190,
    status: 'Cancelled',
    shipmentDate: '2026-12-13',
    expectedDate: '2026-12-17',
    deliveredDate: null,
    createdBy: 'Hyderabad Branch',
    notes: 'Order cancelled by regional procurement; stock reallocated locally.',
    updatedAt: '2026-12-14T10:25:00.000Z',
  },
  {
    shipmentId: 'DM2026015',
    sender: 'Kolkata',
    receiver: 'Bengaluru',
    product: 'Recycled Bond Paper (30% PCW)',
    quantity: 420,
    status: 'Dispatched',
    shipmentDate: '2026-12-17',
    expectedDate: '2026-12-21',
    deliveredDate: null,
    createdBy: 'Kolkata Operations',
    notes: 'Loaded on East Coast express carrier via Bhubaneswar corridor.',
    updatedAt: '2026-12-17T14:00:00.000Z',
  },
  {
    shipmentId: 'DM2026016',
    sender: 'Bengaluru',
    receiver: 'Kolkata',
    product: 'Letterhead Cotton Paper',
    quantity: 210,
    status: 'Delivered',
    shipmentDate: '2026-12-07',
    expectedDate: '2026-12-11',
    deliveredDate: '2026-12-10',
    createdBy: 'Bengaluru Dispatch',
    notes: 'Signed and verified at Salt Lake receiving dock.',
    updatedAt: '2026-12-10T14:05:00.000Z',
    proofOfDelivery: {
      recipientName: 'Saurav Chatterjee',
      receivingBay: 'Salt Lake Dock A',
      signedAt: '2026-12-10T14:05:00.000Z',
      signedBy: 'Arjun Deshmukh (Kolkata)',
    },
  },
  {
    shipmentId: 'DM2026017',
    sender: 'Mumbai',
    receiver: 'Hyderabad',
    product: 'Thermal & Plotter Rolls',
    quantity: 140,
    status: 'Created',
    shipmentDate: '2026-12-18',
    expectedDate: '2026-12-21',
    deliveredDate: null,
    createdBy: 'Mumbai Central Logistics',
    notes: 'Staged at Bhiwandi bay 5 for evening Pune-Hyderabad shuttle.',
    updatedAt: '2026-12-18T05:10:00.000Z',
  },
  {
    shipmentId: 'DM2026018',
    sender: 'Delhi NCR',
    receiver: 'Bengaluru',
    product: 'A4 75 GSM Copier Paper (White)',
    quantity: 540,
    status: 'In Transit',
    shipmentDate: '2026-12-14',
    expectedDate: '2026-12-17',
    deliveredDate: null,
    createdBy: 'Delhi NCR Warehouse',
    notes: 'Overdue relative to expected window; clearing Pune ring-road transfer.',
    updatedAt: '2026-12-17T22:15:00.000Z',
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
  {
    trackingId: 'T019',
    shipmentId: 'DM2026009',
    status: 'Created',
    location: 'Mumbai',
    note: 'Manifest registered for 450 boxes of A4 copier paper.',
    updatedBy: 'Mumbai Central Logistics',
    updatedAt: '2026-12-09T07:45:00.000Z',
  },
  {
    trackingId: 'T020',
    shipmentId: 'DM2026009',
    status: 'Delivered',
    location: 'Bengaluru',
    note: 'Signed by Karthik Rao (Whitefield Dock 2).',
    updatedBy: 'Rajesh Sharma (Bengaluru)',
    updatedAt: '2026-12-12T15:20:00.000Z',
  },
  {
    trackingId: 'T021',
    shipmentId: 'DM2026010',
    status: 'Created',
    location: 'Delhi NCR',
    note: '300 boxes of heavyweight cardstock palletized.',
    updatedBy: 'Delhi NCR Warehouse',
    updatedAt: '2026-12-16T08:30:00.000Z',
  },
  {
    trackingId: 'T022',
    shipmentId: 'DM2026010',
    status: 'In Transit',
    location: 'Nagpur Relay Hub',
    note: 'Cleared central corridor inspection; en route to Hyderabad.',
    updatedBy: 'Regional Carrier',
    updatedAt: '2026-12-17T16:40:00.000Z',
  },
  {
    trackingId: 'T023',
    shipmentId: 'DM2026011',
    status: 'Created',
    location: 'Hyderabad',
    note: 'Executive envelopes staged at HITEC City.',
    updatedBy: 'Hyderabad Branch',
    updatedAt: '2026-12-11T09:10:00.000Z',
  },
  {
    trackingId: 'T024',
    shipmentId: 'DM2026011',
    status: 'Delivered',
    location: 'Mumbai',
    note: 'Signed by Neha Kulkarni (Bhiwandi Bay 1).',
    updatedBy: 'Ananya Iyer (Mumbai)',
    updatedAt: '2026-12-13T17:10:00.000Z',
  },
  {
    trackingId: 'T025',
    shipmentId: 'DM2026012',
    status: 'Created',
    location: 'Delhi NCR',
    note: 'Bulk 750-box A4 allocation registered.',
    updatedBy: 'Delhi NCR Warehouse',
    updatedAt: '2026-12-12T06:50:00.000Z',
  },
  {
    trackingId: 'T026',
    shipmentId: 'DM2026012',
    status: 'Dispatched',
    location: 'Delhi NCR',
    note: 'Departed Gurugram hub via NH-19.',
    updatedBy: 'Delhi NCR Warehouse',
    updatedAt: '2026-12-12T11:20:00.000Z',
  },
  {
    trackingId: 'T027',
    shipmentId: 'DM2026012',
    status: 'Delayed',
    location: 'Varanasi Freight Yard',
    note: 'Visibility hold due to dense morning fog along NH-19.',
    updatedBy: 'Regional Carrier',
    updatedAt: '2026-12-17T08:15:00.000Z',
  },
  {
    trackingId: 'T028',
    shipmentId: 'DM2026013',
    status: 'Created',
    location: 'Mumbai',
    note: 'Glossy presentation stock packed for Delhi NCR.',
    updatedBy: 'Mumbai Central Logistics',
    updatedAt: '2026-12-15T07:30:00.000Z',
  },
  {
    trackingId: 'T029',
    shipmentId: 'DM2026013',
    status: 'Out for Delivery',
    location: 'Delhi NCR',
    note: 'Dispatched on local van #DL-08 toward Connaught Place.',
    updatedBy: 'Delhi Local Courier',
    updatedAt: '2026-12-18T04:50:00.000Z',
  },
  {
    trackingId: 'T030',
    shipmentId: 'DM2026014',
    status: 'Created',
    location: 'Hyderabad',
    note: 'Legal size reams queued for East corridor.',
    updatedBy: 'Hyderabad Branch',
    updatedAt: '2026-12-13T10:00:00.000Z',
  },
  {
    trackingId: 'T031',
    shipmentId: 'DM2026014',
    status: 'Cancelled',
    location: 'Hyderabad',
    note: 'Order cancelled prior to linehaul loading.',
    updatedBy: 'Priya Nair (Hyderabad)',
    updatedAt: '2026-12-14T10:25:00.000Z',
  },
  {
    trackingId: 'T032',
    shipmentId: 'DM2026015',
    status: 'Created',
    location: 'Kolkata',
    note: '420 boxes of recycled bond paper staged.',
    updatedBy: 'Kolkata Operations',
    updatedAt: '2026-12-17T08:00:00.000Z',
  },
  {
    trackingId: 'T033',
    shipmentId: 'DM2026015',
    status: 'Dispatched',
    location: 'Kolkata',
    note: 'Departed Salt Lake depot on NH-16 corridor.',
    updatedBy: 'Kolkata Operations',
    updatedAt: '2026-12-17T14:00:00.000Z',
  },
  {
    trackingId: 'T034',
    shipmentId: 'DM2026016',
    status: 'Created',
    location: 'Bengaluru',
    note: 'Cotton letterhead consignment prepared.',
    updatedBy: 'Bengaluru Dispatch',
    updatedAt: '2026-12-07T08:15:00.000Z',
  },
  {
    trackingId: 'T035',
    shipmentId: 'DM2026016',
    status: 'Delivered',
    location: 'Kolkata',
    note: 'Signed by Saurav Chatterjee (Salt Lake Dock A).',
    updatedBy: 'Arjun Deshmukh (Kolkata)',
    updatedAt: '2026-12-10T14:05:00.000Z',
  },
  {
    trackingId: 'T036',
    shipmentId: 'DM2026017',
    status: 'Created',
    location: 'Mumbai',
    note: '140 thermal & plotter rolls staged at bay 5.',
    updatedBy: 'Mumbai Central Logistics',
    updatedAt: '2026-12-18T05:10:00.000Z',
  },
  {
    trackingId: 'T037',
    shipmentId: 'DM2026018',
    status: 'Created',
    location: 'Delhi NCR',
    note: '540 boxes A4 paper manifested for Bengaluru.',
    updatedBy: 'Delhi NCR Warehouse',
    updatedAt: '2026-12-14T09:00:00.000Z',
  },
  {
    trackingId: 'T038',
    shipmentId: 'DM2026018',
    status: 'In Transit',
    location: 'Pune Ring-Road Hub',
    note: 'Transferring south toward Bengaluru Whitefield.',
    updatedBy: 'Regional Carrier',
    updatedAt: '2026-12-17T22:15:00.000Z',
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
  {
    messageId: 'M004',
    branchName: 'Delhi NCR',
    shipmentId: 'DM2026012',
    severity: 'Delay Alert',
    message: 'Winter fog advisory on NH-19 near Varanasi; Kolkata-bound 750-box load held safely.',
    authorName: 'Vikram Malhotra',
    authorBranch: 'Delhi NCR',
    createdAt: '2026-12-17T08:30:00.000Z',
  },
  {
    messageId: 'M005',
    branchName: 'Hyderabad',
    shipmentId: 'DM2026010',
    severity: 'Priority',
    message: 'HITEC City bay 2 reserved for arriving Delhi NCR cardstock shipment.',
    authorName: 'Priya Nair',
    authorBranch: 'Hyderabad',
    createdAt: '2026-12-17T18:05:00.000Z',
  },
  {
    messageId: 'M006',
    branchName: 'Bengaluru',
    shipmentId: 'DM2026018',
    severity: 'Delay Alert',
    message: 'Inbound DM2026018 crossed expected SLA date; Whitefield night crew alerted.',
    authorName: 'Rajesh Sharma',
    authorBranch: 'Bengaluru',
    createdAt: '2026-12-18T03:45:00.000Z',
  },
  {
    messageId: 'M007',
    branchName: 'Mumbai',
    severity: 'Info',
    message: 'Quarter-end A4 copier paper replenishment buffer requested for West India accounts.',
    authorName: 'Ananya Iyer',
    authorBranch: 'Mumbai',
    createdAt: '2026-12-18T05:00:00.000Z',
    acknowledgedBy: 'Rajesh Sharma (Bengaluru)',
    acknowledgedAt: '2026-12-18T05:20:00.000Z',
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
  {
    inventoryId: 'INV009',
    branchName: 'Bengaluru',
    product: 'Letterhead Cotton Paper',
    boxesInStock: 560,
    reorderPoint: 220,
    updatedAt: '2026-12-17T09:00:00.000Z',
  },
  {
    inventoryId: 'INV010',
    branchName: 'Mumbai',
    product: 'Glossy Presentation Stock',
    boxesInStock: 430,
    reorderPoint: 250,
    updatedAt: '2026-12-17T09:00:00.000Z',
  },
  {
    inventoryId: 'INV011',
    branchName: 'Delhi NCR',
    product: 'A4 75 GSM Copier Paper (White)',
    boxesInStock: 1120,
    reorderPoint: 500,
    updatedAt: '2026-12-17T10:00:00.000Z',
  },
  {
    inventoryId: 'INV012',
    branchName: 'Hyderabad',
    product: 'Executive Envelopes & Stationery',
    boxesInStock: 340,
    reorderPoint: 200,
    updatedAt: '2026-12-17T11:00:00.000Z',
  },
  {
    inventoryId: 'INV013',
    branchName: 'Hyderabad',
    product: 'Thermal & Plotter Rolls',
    boxesInStock: 95,
    reorderPoint: 180,
    updatedAt: '2026-12-18T04:00:00.000Z',
  },
  {
    inventoryId: 'INV014',
    branchName: 'Kolkata',
    product: 'Letterhead Cotton Paper',
    boxesInStock: 470,
    reorderPoint: 200,
    updatedAt: '2026-12-17T12:00:00.000Z',
  },
  {
    inventoryId: 'INV015',
    branchName: 'Kolkata',
    product: 'A4 75 GSM Copier Paper (White)',
    boxesInStock: 230,
    reorderPoint: 400,
    updatedAt: '2026-12-18T04:30:00.000Z',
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

const BRANCH_FLEET_PREFIX: Record<string, string> = {
  Bengaluru: 'KA-01-DM',
  Mumbai: 'MH-02-DM',
  'Delhi NCR': 'DL-1C-DM',
  Hyderabad: 'TS-09-DM',
  Kolkata: 'WB-02-DM',
};

const FLEET_DRIVERS = [
  'Suresh Kumar',
  'Mahesh Patil',
  'Rakesh Verma',
  'Arvind Reddy',
  'Subhajit Sen',
  'Karthik Rao',
  'Deepak Yadav',
  'Nitin Kulkarni',
];

function computeTelemetryFromShipment(
  shipment: Shipment,
  branches: Branch[],
): ShipmentTelemetry {
  const from = branches.find((b) => b.branchName === shipment.sender) || branches[0];
  const to = branches.find((b) => b.branchName === shipment.receiver) || branches[1] || branches[0];

  const idMatch = /(\d+)$/.exec(shipment.shipmentId);
  const num = idMatch ? Number.parseInt(idMatch[1], 10) : 1;
  const prefix = BRANCH_FLEET_PREFIX[shipment.sender] || 'IN-01-DM';
  const vehicleNumber = `${prefix}-${String(4100 + ((num * 137) % 5800))}`;
  const driverName = FLEET_DRIVERS[num % FLEET_DRIVERS.length];

  let progressPct = 0;
  let speedKmh = 0;
  let locationName = shipment.sender;

  if (shipment.status === 'Created') {
    progressPct = 0;
    speedKmh = 0;
    locationName = `${shipment.sender} Dispatch Bay`;
  } else if (shipment.status === 'Dispatched') {
    progressPct = 15;
    speedKmh = 54;
    locationName = `Departed ${shipment.sender} Hub`;
  } else if (shipment.status === 'In Transit') {
    const startMs = new Date(shipment.shipmentDate).getTime();
    const endMs = new Date(shipment.expectedDate).getTime();
    const nowMs = Date.now();
    const ratio =
      endMs > startMs ? Math.max(0.24, Math.min(0.84, (nowMs - startMs) / (endMs - startMs))) : 0.52;
    progressPct = Math.round(ratio * 100);
    speedKmh = 62;
    locationName = `${shipment.sender} → ${shipment.receiver} Highway`;
  } else if (shipment.status === 'Out for Delivery') {
    progressPct = 91;
    speedKmh = 38;
    locationName = `Approaching ${shipment.receiver} Hub`;
  } else if (shipment.status === 'Delivered') {
    progressPct = 100;
    speedKmh = 0;
    locationName = `${shipment.receiver} Receiving Dock`;
  } else if (shipment.status === 'Delayed') {
    progressPct = 48;
    speedKmh = 14;
    locationName = `Corridor Hold (${shipment.sender} → ${shipment.receiver})`;
  } else {
    progressPct = 0;
    speedKmh = 0;
    locationName = `${shipment.sender} Hub`;
  }

  const t = progressPct / 100;
  const lat = Number(
    (from.coordinates.lat + (to.coordinates.lat - from.coordinates.lat) * t).toFixed(5),
  );
  const lng = Number(
    (from.coordinates.lng + (to.coordinates.lng - from.coordinates.lng) * t).toFixed(5),
  );
  const dLat = to.coordinates.lat - from.coordinates.lat;
  const dLng = to.coordinates.lng - from.coordinates.lng;
  const headingDeg = Math.round((Math.atan2(-dLat, dLng) * 180) / Math.PI);

  return {
    lat,
    lng,
    progressPct,
    speedKmh,
    headingDeg,
    locationName,
    vehicleNumber,
    driverName,
    source: 'corridor-schedule',
    updatedAt: shipment.updatedAt || new Date().toISOString(),
  };
}

function hydrateTelemetryOnState(db: DatabaseState): DatabaseState {
  let modified = false;
  for (const s of db.shipments) {
    if (!s.telemetry) {
      s.telemetry = computeTelemetryFromShipment(s, db.branches);
      modified = true;
    }
  }
  if (modified) {
    writeStore(db);
  }
  return db;
}

let state: DatabaseState = hydrateTelemetryOnState(ensureStoreLoaded());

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
  void syncBranchMessageToSupabase(created);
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
  void syncBranchMessageToSupabase(target);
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
  void syncUserProfileToSupabase(profile);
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
  shipment.telemetry = computeTelemetryFromShipment(shipment, state.branches);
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
  void syncShipmentToSupabase(shipment);
  void syncTrackingEventToSupabase(event);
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
    shipment.telemetry = computeTelemetryFromShipment(shipment, state.branches);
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
  for (const shipment of createdShipments) {
    void syncShipmentToSupabase(shipment);
  }
  for (const event of createdEvents) {
    void syncTrackingEventToSupabase(event);
  }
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

  const nextTelemetry = computeTelemetryFromShipment(shipment, state.branches);
  if (shipment.telemetry) {
    nextTelemetry.vehicleNumber = shipment.telemetry.vehicleNumber;
    nextTelemetry.driverName = shipment.telemetry.driverName;
  }
  nextTelemetry.locationName = input.location.trim() || nextTelemetry.locationName;
  nextTelemetry.source = 'status-milestone';
  nextTelemetry.updatedAt = now;
  shipment.telemetry = nextTelemetry;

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
  void syncShipmentToSupabase(shipment);
  void syncTrackingEventToSupabase(event);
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
    const nextTelemetry = computeTelemetryFromShipment(shipment, state.branches);
    if (shipment.telemetry) {
      nextTelemetry.vehicleNumber = shipment.telemetry.vehicleNumber;
      nextTelemetry.driverName = shipment.telemetry.driverName;
    }
    nextTelemetry.locationName = input.location.trim() || nextTelemetry.locationName;
    nextTelemetry.source = 'status-milestone';
    nextTelemetry.updatedAt = now;
    shipment.telemetry = nextTelemetry;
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
    for (const shipment of updatedShipments) {
      void syncShipmentToSupabase(shipment);
    }
    for (const event of createdEvents) {
      void syncTrackingEventToSupabase(event);
    }
  }
  return { shipments: updatedShipments, events: createdEvents };
}

export function recordShipmentTelemetry(input: {
  shipmentId: string;
  lat: number;
  lng: number;
  progressPct?: number;
  speedKmh?: number;
  headingDeg?: number;
  locationName?: string;
  source?: ShipmentTelemetry['source'];
  note?: string;
  updatedBy: string;
  logEvent?: boolean;
}): { shipment: Shipment; event?: TrackingEvent } | null {
  const shipment = getShipmentById(input.shipmentId);
  if (!shipment) return null;

  const base = shipment.telemetry || computeTelemetryFromShipment(shipment, state.branches);
  const now = new Date().toISOString();

  const from = state.branches.find((b) => b.branchName === shipment.sender);
  const to = state.branches.find((b) => b.branchName === shipment.receiver);

  let derivedProgress = base.progressPct;
  if (typeof input.progressPct === 'number' && Number.isFinite(input.progressPct)) {
    derivedProgress = Math.max(0, Math.min(100, Math.round(input.progressPct)));
  } else if (from && to) {
    const dx = to.coordinates.lng - from.coordinates.lng;
    const dy = to.coordinates.lat - from.coordinates.lat;
    const lenSq = dx * dx + dy * dy;
    if (lenSq > 0) {
      const proj =
        ((input.lng - from.coordinates.lng) * dx +
          (input.lat - from.coordinates.lat) * dy) /
        lenSq;
      derivedProgress = Math.max(0, Math.min(100, Math.round(proj * 100)));
    }
  }

  let derivedHeading = base.headingDeg;
  if (typeof input.headingDeg === 'number' && Number.isFinite(input.headingDeg)) {
    derivedHeading = Math.round(input.headingDeg);
  } else {
    const dLat = input.lat - base.lat;
    const dLng = input.lng - base.lng;
    if (Math.hypot(dLat, dLng) > 0.0005) {
      derivedHeading = Math.round((Math.atan2(-dLat, dLng) * 180) / Math.PI);
    }
  }

  const telemetry: ShipmentTelemetry = {
    lat: Number(input.lat.toFixed(6)),
    lng: Number(input.lng.toFixed(6)),
    progressPct: derivedProgress,
    speedKmh:
      typeof input.speedKmh === 'number' && Number.isFinite(input.speedKmh)
        ? Math.max(0, Math.min(140, Math.round(input.speedKmh)))
        : base.speedKmh || 58,
    headingDeg: derivedHeading,
    locationName:
      input.locationName?.trim() ||
      `${input.lat.toFixed(3)}°N, ${input.lng.toFixed(3)}°E`,
    vehicleNumber: base.vehicleNumber,
    driverName: base.driverName,
    source: input.source || 'gps-device',
    updatedAt: now,
  };

  shipment.telemetry = telemetry;
  shipment.updatedAt = now;

  let event: TrackingEvent | undefined;
  if (input.logEvent) {
    event = {
      trackingId: nextTrackingId(),
      shipmentId: shipment.shipmentId,
      status: shipment.status,
      location: telemetry.locationName,
      note:
        input.note?.trim() ||
        `Live GPS check-in (${telemetry.lat.toFixed(4)}, ${telemetry.lng.toFixed(4)} · ${telemetry.speedKmh} km/h).`,
      updatedBy: input.updatedBy,
      updatedAt: now,
    };
    state.trackingHistory.push(event);
  }

  writeStore(state);
  void syncShipmentToSupabase(shipment);
  if (event) {
    void syncTrackingEventToSupabase(event);
  }
  return { shipment, event };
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
  void syncShipmentToSupabase(shipment);
  void syncTrackingEventToSupabase(event);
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
    void syncInventoryToSupabase(existing);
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
  void syncInventoryToSupabase(created);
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

export async function syncAllStateToSupabase(): Promise<{
  configured: boolean;
  endpoint: string;
  syncedShipments: number;
  syncedEvents: number;
  syncedMessages: number;
  syncedInventory: number;
  syncedUsers: number;
}> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      endpoint: cfg.shipmentEndpoint,
      syncedShipments: 0,
      syncedEvents: 0,
      syncedMessages: 0,
      syncedInventory: 0,
      syncedUsers: 0,
    };
  }

  let syncedShipments = 0;
  for (const s of state.shipments) {
    if (await syncShipmentToSupabase(s)) syncedShipments += 1;
  }
  let syncedEvents = 0;
  for (const e of state.trackingHistory) {
    if (await syncTrackingEventToSupabase(e)) syncedEvents += 1;
  }
  let syncedMessages = 0;
  for (const m of state.branchMessages || []) {
    if (await syncBranchMessageToSupabase(m)) syncedMessages += 1;
  }
  let syncedInventory = 0;
  for (const inv of state.branchInventory || []) {
    if (await syncInventoryToSupabase(inv)) syncedInventory += 1;
  }
  let syncedUsers = 0;
  for (const u of state.users) {
    if (await syncUserProfileToSupabase(sanitizeUser(u))) syncedUsers += 1;
  }

  return {
    configured: true,
    endpoint: cfg.shipmentEndpoint,
    syncedShipments,
    syncedEvents,
    syncedMessages,
    syncedInventory,
    syncedUsers,
  };
}

export async function hydrateStoreFromSupabase(): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) return;

  try {
    const [remoteShipments, remoteEvents, remoteMessages, remoteInventory] =
      await Promise.all([
        fetchShipmentsFromSupabase(),
        fetchTrackingEventsFromSupabase(),
        fetchBranchMessagesFromSupabase(),
        fetchBranchInventoryFromSupabase(),
      ]);

    let changed = false;

    if (remoteShipments) {
      const remoteMap = new Map<string, Shipment>(
        remoteShipments.map((rs) => [rs.shipmentId.toUpperCase(), rs]),
      );
      const mergedMap = new Map<string, Shipment>(
        state.shipments.map((s) => [s.shipmentId.toUpperCase(), s]),
      );
      for (const rs of remoteShipments) {
        const key = rs.shipmentId.toUpperCase();
        const local = mergedMap.get(key);
        if (!local || new Date(rs.updatedAt).getTime() > new Date(local.updatedAt).getTime()) {
          mergedMap.set(key, rs);
          changed = true;
        }
      }
      state.shipments = Array.from(mergedMap.values());
      for (const s of state.shipments) {
        const remote = remoteMap.get(s.shipmentId.toUpperCase());
        if (!remote || new Date(s.updatedAt).getTime() > new Date(remote.updatedAt).getTime()) {
          await syncShipmentToSupabase(s);
        }
      }
    }

    if (remoteEvents) {
      const remoteEventIds = new Set(remoteEvents.map((e) => e.trackingId.toUpperCase()));
      const mergedEvents = new Map<string, TrackingEvent>(
        state.trackingHistory.map((t) => [t.trackingId.toUpperCase(), t]),
      );
      for (const re of remoteEvents) {
        const key = re.trackingId.toUpperCase();
        if (!mergedEvents.has(key)) {
          mergedEvents.set(key, re);
          changed = true;
        }
      }
      state.trackingHistory = Array.from(mergedEvents.values());
      for (const ev of state.trackingHistory) {
        if (!remoteEventIds.has(ev.trackingId.toUpperCase())) {
          await syncTrackingEventToSupabase(ev);
        }
      }
    }

    if (remoteMessages) {
      const remoteMsgIds = new Set(remoteMessages.map((m) => m.messageId.toUpperCase()));
      const mergedMsgs = new Map<string, BranchMessage>(
        (state.branchMessages || []).map((m) => [m.messageId.toUpperCase(), m]),
      );
      for (const rm of remoteMessages) {
        const key = rm.messageId.toUpperCase();
        if (!mergedMsgs.has(key)) {
          mergedMsgs.set(key, rm);
          changed = true;
        }
      }
      state.branchMessages = Array.from(mergedMsgs.values());
      for (const msg of state.branchMessages) {
        if (!remoteMsgIds.has(msg.messageId.toUpperCase())) {
          await syncBranchMessageToSupabase(msg);
        }
      }
    }

    if (remoteInventory) {
      const remoteInvMap = new Map<string, BranchInventoryItem>(
        remoteInventory.map((i) => [i.inventoryId.toUpperCase(), i]),
      );
      const mergedInv = new Map<string, BranchInventoryItem>(
        (state.branchInventory || []).map((i) => [i.inventoryId.toUpperCase(), i]),
      );
      for (const ri of remoteInventory) {
        const key = ri.inventoryId.toUpperCase();
        const local = mergedInv.get(key);
        if (!local || new Date(ri.updatedAt).getTime() > new Date(local.updatedAt).getTime()) {
          mergedInv.set(key, ri);
          changed = true;
        }
      }
      state.branchInventory = Array.from(mergedInv.values());
      for (const inv of state.branchInventory) {
        const remote = remoteInvMap.get(inv.inventoryId.toUpperCase());
        if (!remote || new Date(inv.updatedAt).getTime() > new Date(remote.updatedAt).getTime()) {
          await syncInventoryToSupabase(inv);
        }
      }
    }

    if (changed) {
      writeStore(state);
    }
  } catch (err) {
    console.warn('[Supabase] Startup hydration failed:', err);
  }
}
