-- Run in Supabase SQL Editor (https://supabase.com/dashboard/project/ngdjwhsqirzzlovxkmkb/sql)
-- Matches the camelCase REST tables used by The Shipment Tracker backend.

create table if not exists public."Shipment" (
  "shipmentId" text primary key,
  "sender" text not null,
  "receiver" text not null,
  "product" text not null,
  "quantity" integer not null,
  "status" text not null,
  "shipmentDate" text not null,
  "expectedDate" text not null,
  "deliveredDate" text,
  "createdBy" text not null,
  "notes" text default '',
  "updatedAt" timestamptz not null default now(),
  "proofOfDelivery" jsonb,
  "telemetry" jsonb
);

alter table public."Shipment" add column if not exists "telemetry" jsonb;

create table if not exists public."TrackingEvent" (
  "trackingId" text primary key,
  "shipmentId" text not null,
  "status" text not null,
  "location" text not null,
  "note" text default '',
  "updatedBy" text not null,
  "updatedAt" timestamptz not null default now()
);

create table if not exists public."BranchMessage" (
  "messageId" text primary key,
  "branchName" text not null,
  "shipmentId" text,
  "severity" text not null,
  "message" text not null,
  "authorName" text not null,
  "authorBranch" text not null,
  "createdAt" timestamptz not null default now(),
  "acknowledgedBy" text,
  "acknowledgedAt" timestamptz
);

create table if not exists public."BranchInventory" (
  "inventoryId" text primary key,
  "branchName" text not null,
  "product" text not null,
  "boxesInStock" integer not null default 0,
  "reorderPoint" integer not null default 250,
  "updatedAt" timestamptz not null default now()
);

create table if not exists public."AppUser" (
  "userId" text primary key,
  "name" text not null,
  "email" text unique not null,
  "role" text not null,
  "branch" text not null,
  "createdAt" timestamptz not null default now()
);

-- Initial Seed Data (safe to re-run; skips existing IDs)
insert into public."Shipment" ("shipmentId", "sender", "receiver", "product", "quantity", "status", "shipmentDate", "expectedDate", "deliveredDate", "createdBy", "notes", "updatedAt", "proofOfDelivery") values
  ('DM2026001', 'Bengaluru', 'Mumbai', 'A4 75 GSM Copier Paper (White)', 500, 'In Transit', '2026-12-16', '2026-12-18', null, 'Bengaluru Dispatch', 'Priority pallet allocation for Mumbai Corporate Quarter-End.', '2026-12-16T14:20:00.000Z', null),
  ('DM2026002', 'Bengaluru', 'Hyderabad', 'Recycled Bond Paper (30% PCW)', 320, 'Delayed', '2026-12-11', '2026-12-14', null, 'Bengaluru Dispatch', 'NH-44 highway congestion near Kurnool toll plaza.', '2026-12-15T18:10:00.000Z', null),
  ('DM2026003', 'Delhi NCR', 'Mumbai', 'Glossy Presentation Stock', 240, 'Out for Delivery', '2026-12-15', '2026-12-17', null, 'Delhi NCR Warehouse', 'Arrived at Bhiwandi hub; dispatched to Bandra Kurla Complex.', '2026-12-16T19:05:00.000Z', null),
  ('DM2026004', 'Kolkata', 'Delhi NCR', 'Heavyweight Cardstock (250 GSM)', 180, 'Delivered', '2026-12-10', '2026-12-13', '2026-12-12', 'Kolkata Operations', 'Signed at Gurugram receiving bay 2.', '2026-12-12T16:45:00.000Z', null),
  ('DM2026005', 'Hyderabad', 'Bengaluru', 'Letterhead Cotton Paper', 150, 'Delivered', '2026-12-08', '2026-12-11', '2026-12-11', 'Hyderabad Branch', 'Delivered on schedule to Whitefield logistics dock.', '2026-12-11T11:30:00.000Z', null),
  ('DM2026006', 'Mumbai', 'Kolkata', 'Executive Envelopes & Stationery', 410, 'In Transit', '2026-12-12', '2026-12-15', null, 'Mumbai Central Logistics', 'Overdue relative to expected delivery window; awaiting Nagpur checkpoint scan.', '2026-12-14T21:15:00.000Z', null),
  ('DM2026007', 'Bengaluru', 'Delhi NCR', 'Legal Size Multi-Purpose Reams', 620, 'Dispatched', '2026-12-16', '2026-12-19', null, 'Bengaluru Dispatch', 'Manifest verified; departed Peenya Industrial yard.', '2026-12-16T10:00:00.000Z', null),
  ('DM2026008', 'Kolkata', 'Mumbai', 'Thermal & Plotter Rolls', 95, 'Created', '2026-12-17', '2026-12-20', null, 'Kolkata Operations', 'Scheduled for morning freight pickup from Salt Lake hub.', '2026-12-16T20:40:00.000Z', null),
  ('DM2026009', 'Mumbai', 'Bengaluru', 'A4 75 GSM Copier Paper (White)', 450, 'Delivered', '2026-12-09', '2026-12-12', '2026-12-12', 'Mumbai Central Logistics', 'Delivered to Whitefield hub ahead of weekend cutoff.', '2026-12-12T15:20:00.000Z', '{"recipientName":"Karthik Rao","receivingBay":"Whitefield Dock 2","signedAt":"2026-12-12T15:20:00.000Z","signedBy":"Rajesh Sharma (Bengaluru)"}'::jsonb),
  ('DM2026010', 'Delhi NCR', 'Hyderabad', 'Heavyweight Cardstock (250 GSM)', 300, 'In Transit', '2026-12-16', '2026-12-19', null, 'Delhi NCR Warehouse', 'Nagpur relay checkpoint cleared; expected tomorrow evening.', '2026-12-17T16:40:00.000Z', null),
  ('DM2026011', 'Hyderabad', 'Mumbai', 'Executive Envelopes & Stationery', 280, 'Delivered', '2026-12-11', '2026-12-14', '2026-12-13', 'Hyderabad Branch', 'Early arrival logged at Bhiwandi receiving bay 1.', '2026-12-13T17:10:00.000Z', '{"recipientName":"Neha Kulkarni","receivingBay":"Bhiwandi Bay 1","signedAt":"2026-12-13T17:10:00.000Z","signedBy":"Ananya Iyer (Mumbai)"}'::jsonb),
  ('DM2026012', 'Delhi NCR', 'Kolkata', 'A4 75 GSM Copier Paper (White)', 750, 'Delayed', '2026-12-12', '2026-12-16', null, 'Delhi NCR Warehouse', 'Dense winter fog along Kanpur-Varanasi freight corridor.', '2026-12-17T08:15:00.000Z', null),
  ('DM2026013', 'Mumbai', 'Delhi NCR', 'Glossy Presentation Stock', 360, 'Out for Delivery', '2026-12-15', '2026-12-18', null, 'Mumbai Central Logistics', 'Out on local van #DL-08 for Connaught Place corporate drop.', '2026-12-18T04:50:00.000Z', null),
  ('DM2026014', 'Hyderabad', 'Kolkata', 'Legal Size Multi-Purpose Reams', 190, 'Cancelled', '2026-12-13', '2026-12-17', null, 'Hyderabad Branch', 'Order cancelled by regional procurement; stock reallocated locally.', '2026-12-14T10:25:00.000Z', null),
  ('DM2026015', 'Kolkata', 'Bengaluru', 'Recycled Bond Paper (30% PCW)', 420, 'Dispatched', '2026-12-17', '2026-12-21', null, 'Kolkata Operations', 'Loaded on East Coast express carrier via Bhubaneswar corridor.', '2026-12-17T14:00:00.000Z', null),
  ('DM2026016', 'Bengaluru', 'Kolkata', 'Letterhead Cotton Paper', 210, 'Delivered', '2026-12-07', '2026-12-11', '2026-12-10', 'Bengaluru Dispatch', 'Signed and verified at Salt Lake receiving dock.', '2026-12-10T14:05:00.000Z', '{"recipientName":"Saurav Chatterjee","receivingBay":"Salt Lake Dock A","signedAt":"2026-12-10T14:05:00.000Z","signedBy":"Arjun Deshmukh (Kolkata)"}'::jsonb),
  ('DM2026017', 'Mumbai', 'Hyderabad', 'Thermal & Plotter Rolls', 140, 'Created', '2026-12-18', '2026-12-21', null, 'Mumbai Central Logistics', 'Staged at Bhiwandi bay 5 for evening Pune-Hyderabad shuttle.', '2026-12-18T05:10:00.000Z', null),
  ('DM2026018', 'Delhi NCR', 'Bengaluru', 'A4 75 GSM Copier Paper (White)', 540, 'In Transit', '2026-12-14', '2026-12-17', null, 'Delhi NCR Warehouse', 'Overdue relative to expected window; clearing Pune ring-road transfer.', '2026-12-17T22:15:00.000Z', null)
on conflict ("shipmentId") do nothing;

insert into public."TrackingEvent" ("trackingId", "shipmentId", "status", "location", "note", "updatedBy", "updatedAt") values
  ('T001', 'DM2026001', 'Created', 'Bengaluru', 'Shipment manifest registered for 500 boxes.', 'Bengaluru Dispatch', '2026-12-16T08:15:00.000Z'),
  ('T002', 'DM2026001', 'Dispatched', 'Bengaluru', 'Loaded onto Freight Carrier #KA-14 and departed Peenya depot.', 'Bengaluru Dispatch', '2026-12-16T10:30:00.000Z'),
  ('T003', 'DM2026001', 'In Transit', 'NH-48 Pune Expressway Corridor', 'Cleared Satara toll checkpoint; en route to Mumbai.', 'Regional Carrier', '2026-12-16T14:20:00.000Z'),
  ('T004', 'DM2026002', 'Created', 'Bengaluru', 'Shipment registered for Hyderabad branch replenishment.', 'Bengaluru Dispatch', '2026-12-11T09:00:00.000Z'),
  ('T005', 'DM2026002', 'Dispatched', 'Bengaluru', 'Departed Bengaluru depot via NH-44.', 'Bengaluru Dispatch', '2026-12-11T12:10:00.000Z'),
  ('T006', 'DM2026002', 'Delayed', 'Kurnool Relay Hub', 'Route delayed due to highway maintenance diversion.', 'Regional Carrier', '2026-12-15T18:10:00.000Z'),
  ('T007', 'DM2026003', 'Created', 'Delhi NCR', 'Order packed and labeled at Gurugram facility.', 'Delhi NCR Warehouse', '2026-12-15T09:20:00.000Z'),
  ('T008', 'DM2026003', 'In Transit', 'NH-48 Vadodara Corridor', 'Crossed Gujarat distribution checkpoint.', 'Regional Carrier', '2026-12-16T13:00:00.000Z'),
  ('T009', 'DM2026003', 'Out for Delivery', 'Mumbai', 'Out for final delivery to Bandra Kurla Complex office.', 'Mumbai Local Courier', '2026-12-16T19:05:00.000Z'),
  ('T010', 'DM2026004', 'Created', 'Kolkata', 'Created cardstock pallet manifest.', 'Kolkata Operations', '2026-12-10T08:00:00.000Z'),
  ('T011', 'DM2026004', 'Delivered', 'Delhi NCR', 'Confirmed received at Gurugram loading bay.', 'Delhi NCR Receiving', '2026-12-12T16:45:00.000Z'),
  ('T012', 'DM2026005', 'Created', 'Hyderabad', 'Letterhead cotton stock prepared at HITEC City depot.', 'Hyderabad Branch', '2026-12-08T09:30:00.000Z'),
  ('T013', 'DM2026005', 'Delivered', 'Bengaluru', 'Received and logged by Bengaluru Whitefield warehouse.', 'Bengaluru Receiving', '2026-12-11T11:30:00.000Z'),
  ('T014', 'DM2026006', 'Created', 'Mumbai', 'Corporate stationery bundle scheduled.', 'Mumbai Central Logistics', '2026-12-12T08:40:00.000Z'),
  ('T015', 'DM2026006', 'In Transit', 'Nagpur Central Corridor', 'En route east toward Kolkata.', 'Regional Carrier', '2026-12-14T21:15:00.000Z'),
  ('T016', 'DM2026007', 'Created', 'Bengaluru', '620 boxes staged at bay 4.', 'Bengaluru Dispatch', '2026-12-16T07:50:00.000Z'),
  ('T017', 'DM2026007', 'Dispatched', 'Bengaluru', 'Departed Bengaluru yard.', 'Bengaluru Dispatch', '2026-12-16T10:00:00.000Z'),
  ('T018', 'DM2026008', 'Created', 'Kolkata', 'Awaiting carrier pickup.', 'Kolkata Operations', '2026-12-16T20:40:00.000Z'),
  ('T019', 'DM2026009', 'Created', 'Mumbai', 'Manifest registered for 450 boxes of A4 copier paper.', 'Mumbai Central Logistics', '2026-12-09T07:45:00.000Z'),
  ('T020', 'DM2026009', 'Delivered', 'Bengaluru', 'Signed by Karthik Rao (Whitefield Dock 2).', 'Rajesh Sharma (Bengaluru)', '2026-12-12T15:20:00.000Z'),
  ('T021', 'DM2026010', 'Created', 'Delhi NCR', '300 boxes of heavyweight cardstock palletized.', 'Delhi NCR Warehouse', '2026-12-16T08:30:00.000Z'),
  ('T022', 'DM2026010', 'In Transit', 'Nagpur Relay Hub', 'Cleared central corridor inspection; en route to Hyderabad.', 'Regional Carrier', '2026-12-17T16:40:00.000Z'),
  ('T023', 'DM2026011', 'Created', 'Hyderabad', 'Executive envelopes staged at HITEC City.', 'Hyderabad Branch', '2026-12-11T09:10:00.000Z'),
  ('T024', 'DM2026011', 'Delivered', 'Mumbai', 'Signed by Neha Kulkarni (Bhiwandi Bay 1).', 'Ananya Iyer (Mumbai)', '2026-12-13T17:10:00.000Z'),
  ('T025', 'DM2026012', 'Created', 'Delhi NCR', 'Bulk 750-box A4 allocation registered.', 'Delhi NCR Warehouse', '2026-12-12T06:50:00.000Z'),
  ('T026', 'DM2026012', 'Dispatched', 'Delhi NCR', 'Departed Gurugram hub via NH-19.', 'Delhi NCR Warehouse', '2026-12-12T11:20:00.000Z'),
  ('T027', 'DM2026012', 'Delayed', 'Varanasi Freight Yard', 'Visibility hold due to dense morning fog along NH-19.', 'Regional Carrier', '2026-12-17T08:15:00.000Z'),
  ('T028', 'DM2026013', 'Created', 'Mumbai', 'Glossy presentation stock packed for Delhi NCR.', 'Mumbai Central Logistics', '2026-12-15T07:30:00.000Z'),
  ('T029', 'DM2026013', 'Out for Delivery', 'Delhi NCR', 'Dispatched on local van #DL-08 toward Connaught Place.', 'Delhi Local Courier', '2026-12-18T04:50:00.000Z'),
  ('T030', 'DM2026014', 'Created', 'Hyderabad', 'Legal size reams queued for East corridor.', 'Hyderabad Branch', '2026-12-13T10:00:00.000Z'),
  ('T031', 'DM2026014', 'Cancelled', 'Hyderabad', 'Order cancelled prior to linehaul loading.', 'Priya Nair (Hyderabad)', '2026-12-14T10:25:00.000Z'),
  ('T032', 'DM2026015', 'Created', 'Kolkata', '420 boxes of recycled bond paper staged.', 'Kolkata Operations', '2026-12-17T08:00:00.000Z'),
  ('T033', 'DM2026015', 'Dispatched', 'Kolkata', 'Departed Salt Lake depot on NH-16 corridor.', 'Kolkata Operations', '2026-12-17T14:00:00.000Z'),
  ('T034', 'DM2026016', 'Created', 'Bengaluru', 'Cotton letterhead consignment prepared.', 'Bengaluru Dispatch', '2026-12-07T08:15:00.000Z'),
  ('T035', 'DM2026016', 'Delivered', 'Kolkata', 'Signed by Saurav Chatterjee (Salt Lake Dock A).', 'Arjun Deshmukh (Kolkata)', '2026-12-10T14:05:00.000Z'),
  ('T036', 'DM2026017', 'Created', 'Mumbai', '140 thermal & plotter rolls staged at bay 5.', 'Mumbai Central Logistics', '2026-12-18T05:10:00.000Z'),
  ('T037', 'DM2026018', 'Created', 'Delhi NCR', '540 boxes A4 paper manifested for Bengaluru.', 'Delhi NCR Warehouse', '2026-12-14T09:00:00.000Z'),
  ('T038', 'DM2026018', 'In Transit', 'Pune Ring-Road Hub', 'Transferring south toward Bengaluru Whitefield.', 'Regional Carrier', '2026-12-17T22:15:00.000Z')
on conflict ("trackingId") do nothing;

insert into public."BranchMessage" ("messageId", "branchName", "shipmentId", "severity", "message", "authorName", "authorBranch", "createdAt", "acknowledgedBy", "acknowledgedAt") values
  ('M001', 'Bengaluru', 'DM2026002', 'Delay Alert', 'Kurnool toll diversion on NH-44 is adding ~4 hours to Hyderabad paper runs today.', 'Rajesh Sharma', 'Bengaluru', '2026-12-16T15:10:00.000Z', null, null),
  ('M002', 'Mumbai', 'DM2026003', 'Priority', 'Bhiwandi staging dock 3 cleared for incoming Delhi NCR glossy presentation stock.', 'Ananya Iyer', 'Mumbai', '2026-12-16T17:45:00.000Z', null, null),
  ('M003', 'Kolkata', null, 'Info', 'Morning pickup slot confirmed at Salt Lake hub for outbound west corridor cartons.', 'Arjun Deshmukh', 'Kolkata', '2026-12-16T19:30:00.000Z', null, null),
  ('M004', 'Delhi NCR', 'DM2026012', 'Delay Alert', 'Winter fog advisory on NH-19 near Varanasi; Kolkata-bound 750-box load held safely.', 'Vikram Malhotra', 'Delhi NCR', '2026-12-17T08:30:00.000Z', null, null),
  ('M005', 'Hyderabad', 'DM2026010', 'Priority', 'HITEC City bay 2 reserved for arriving Delhi NCR cardstock shipment.', 'Priya Nair', 'Hyderabad', '2026-12-17T18:05:00.000Z', null, null),
  ('M006', 'Bengaluru', 'DM2026018', 'Delay Alert', 'Inbound DM2026018 crossed expected SLA date; Whitefield night crew alerted.', 'Rajesh Sharma', 'Bengaluru', '2026-12-18T03:45:00.000Z', null, null),
  ('M007', 'Mumbai', null, 'Info', 'Quarter-end A4 copier paper replenishment buffer requested for West India accounts.', 'Ananya Iyer', 'Mumbai', '2026-12-18T05:00:00.000Z', 'Rajesh Sharma (Bengaluru)', '2026-12-18T05:20:00.000Z')
on conflict ("messageId") do nothing;

insert into public."BranchInventory" ("inventoryId", "branchName", "product", "boxesInStock", "reorderPoint", "updatedAt") values
  ('INV001', 'Bengaluru', 'A4 75 GSM Copier Paper (White)', 1450, 400, '2026-12-16T08:00:00.000Z'),
  ('INV002', 'Bengaluru', 'Legal Size Multi-Purpose Reams', 880, 300, '2026-12-16T08:00:00.000Z'),
  ('INV003', 'Mumbai', 'A4 75 GSM Copier Paper (White)', 290, 450, '2026-12-16T09:15:00.000Z'),
  ('INV004', 'Mumbai', 'Executive Envelopes & Stationery', 640, 250, '2026-12-16T09:15:00.000Z'),
  ('INV005', 'Delhi NCR', 'Glossy Presentation Stock', 210, 300, '2026-12-16T10:30:00.000Z'),
  ('INV006', 'Delhi NCR', 'Heavyweight Cardstock (250 GSM)', 720, 250, '2026-12-16T10:30:00.000Z'),
  ('INV007', 'Hyderabad', 'Recycled Bond Paper (30% PCW)', 185, 320, '2026-12-16T11:00:00.000Z'),
  ('INV008', 'Kolkata', 'Thermal & Plotter Rolls', 510, 200, '2026-12-16T11:30:00.000Z'),
  ('INV009', 'Bengaluru', 'Letterhead Cotton Paper', 560, 220, '2026-12-17T09:00:00.000Z'),
  ('INV010', 'Mumbai', 'Glossy Presentation Stock', 430, 250, '2026-12-17T09:00:00.000Z'),
  ('INV011', 'Delhi NCR', 'A4 75 GSM Copier Paper (White)', 1120, 500, '2026-12-17T10:00:00.000Z'),
  ('INV012', 'Hyderabad', 'Executive Envelopes & Stationery', 340, 200, '2026-12-17T11:00:00.000Z'),
  ('INV013', 'Hyderabad', 'Thermal & Plotter Rolls', 95, 180, '2026-12-18T04:00:00.000Z'),
  ('INV014', 'Kolkata', 'Letterhead Cotton Paper', 470, 200, '2026-12-17T12:00:00.000Z'),
  ('INV015', 'Kolkata', 'A4 75 GSM Copier Paper (White)', 230, 400, '2026-12-18T04:30:00.000Z')
on conflict ("inventoryId") do nothing;
