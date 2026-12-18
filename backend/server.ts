import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import {
  askOperationsAssistant,
  composeManifestFromPrompt,
  generateShipmentMitigationPlan,
  generateSupplyChainAudit,
} from './ai.ts';
import {
  hashPassword,
  requireAuth,
  signAuthToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  acknowledgeBranchMessage,
  adjustBranchInventory,
  bulkUpdateShipmentsStatus,
  computeAnalytics,
  computeDataScienceInsights,
  computeNetworkTopology,
  createBranchMessage,
  createShipment,
  createShipmentsBatch,
  createUser,
  findUserByEmail,
  getBranches,
  getCloudSnapshot,
  getRecentTrackingEvents,
  getShipmentById,
  getShipmentHistory,
  getStoreSizeKb,
  hasAnyAdmin,
  hydrateStoreFromSupabase,
  listBranchInventory,
  listBranchMessages,
  listShipments,
  recordShipmentTelemetry,
  rescheduleShipmentExpectedDate,
  sanitizeUser,
  syncAllStateToSupabase,
  updateShipmentStatus,
} from './store.ts';
import { getSupabaseConfig, probeSupabaseStatus } from './supabase.ts';
import {
  SHIPMENT_STATUSES,
  type BranchMessage,
  type ShipmentStatus,
  type UserRole,
} from '../shared/types/shipment.ts';

const PORT =
  process.env.APP_PORT
    ? Number(process.env.APP_PORT)
    : process.env.DEFAULT_APP_PORT
      ? Number(process.env.DEFAULT_APP_PORT)
      : 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

export async function startServer(): Promise<void> {
  const app = express();
  const httpServer = createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: false,
    },
  });

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  io.on('connection', (socket) => {
    io.emit('presence:count', io.engine.clientsCount);
    socket.on('ping:check', (cb?: (payload: { serverTime: string; activeClients: number }) => void) => {
      if (typeof cb === 'function') {
        cb({
          serverTime: new Date().toISOString(),
          activeClients: io.engine.clientsCount,
        });
      }
    });
    socket.on('disconnect', () => {
      io.emit('presence:count', io.engine.clientsCount);
    });
  });

  // Auth endpoints
  app.get('/api/auth/status', (_req, res) => {
    res.json({ hasAdmin: hasAnyAdmin() });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/register', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const branch = typeof body?.branch === 'string' ? body.branch.trim() : 'Bengaluru';
    const requestedRole = typeof body?.role === 'string' ? body.role.trim() : 'Employee';

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please provide a valid work email address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const validBranches = new Set(getBranches().map((b) => b.branchName));
    if (!validBranches.has(branch)) {
      res.status(400).json({ error: 'Selected branch does not exist.' });
      return;
    }

    if (findUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const adminExists = hasAnyAdmin();
    let role: UserRole = 'Employee';
    if (requestedRole === 'Admin') {
      if (!adminExists) {
        role = 'Admin';
      } else {
        res.status(403).json({
          error:
            'An Administrator account is already registered. New registrations default to Employee access.',
        });
        return;
      }
    }

    const user = createUser({
      name,
      email,
      passwordHash: hashPassword(password),
      role,
      branch,
    });
    const token = signAuthToken(user.userId);
    res.status(201).json({ user, token });
  });

  app.post('/api/auth/login', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const stored = findUserByEmail(email);
    if (!stored || !verifyPassword(password, stored.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = sanitizeUser(stored);
    const token = signAuthToken(user.userId);
    res.json({ user, token });
  });

  // Branches & Inter-Branch Operational Comms
  app.get('/api/branches', (_req, res) => {
    res.json({ branches: getBranches() });
  });

  app.get('/api/branches/messages', (req, res) => {
    const branch = typeof req.query.branch === 'string' ? req.query.branch : undefined;
    res.json({ messages: listBranchMessages(branch) });
  });

  app.post('/api/branches/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const branchName = typeof body?.branchName === 'string' ? body.branchName.trim() : '';
    const shipmentId = typeof body?.shipmentId === 'string' ? body.shipmentId.trim() : '';
    const rawSeverity = typeof body?.severity === 'string' ? body.severity.trim() : 'Info';
    const message = typeof body?.message === 'string' ? body.message.trim() : '';

    const validBranches = new Set(getBranches().map((b) => b.branchName));
    if (!validBranches.has(branchName)) {
      res.status(400).json({ error: 'Target branch does not exist.' });
      return;
    }
    if (message.length < 4 || message.length > 360) {
      res.status(400).json({ error: 'Branch notice must be between 4 and 360 characters.' });
      return;
    }
    const allowedSeverities: BranchMessage['severity'][] = ['Info', 'Priority', 'Delay Alert'];
    const severity: BranchMessage['severity'] = allowedSeverities.includes(
      rawSeverity as BranchMessage['severity'],
    )
      ? (rawSeverity as BranchMessage['severity'])
      : 'Info';

    if (shipmentId && !getShipmentById(shipmentId)) {
      res.status(404).json({ error: `Referenced shipment "${shipmentId}" was not found.` });
      return;
    }

    const created = createBranchMessage({
      branchName,
      shipmentId,
      severity,
      message,
      authorName: req.user!.name,
      authorBranch: req.user!.branch,
    });

    io.emit('branch:message', created);
    res.status(201).json({ message: created });
  });

  app.post('/api/branches/messages/:id/ack', requireAuth, (req: AuthenticatedRequest, res) => {
    const updated = acknowledgeBranchMessage(
      req.params.id,
      `${req.user!.name} (${req.user!.branch})`,
    );
    if (!updated) {
      res.status(404).json({ error: `Branch notice "${req.params.id}" was not found.` });
      return;
    }
    io.emit('branch:message:updated', updated);
    res.json({ message: updated });
  });

  app.get('/api/branches/inventory', (req, res) => {
    const branch = typeof req.query.branch === 'string' ? req.query.branch : undefined;
    res.json({ inventory: listBranchInventory(branch) });
  });

  app.post('/api/branches/inventory/adjust', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const branchName = typeof body?.branchName === 'string' ? body.branchName.trim() : '';
    const product = typeof body?.product === 'string' ? body.product.trim() : '';
    const deltaBoxes = Number(body?.deltaBoxes);
    const reorderPointRaw =
      body?.reorderPoint !== undefined ? Number(body.reorderPoint) : undefined;

    const validBranches = new Set(getBranches().map((b) => b.branchName));
    if (!validBranches.has(branchName)) {
      res.status(400).json({ error: 'Selected branch does not exist.' });
      return;
    }
    if (product.length < 2 || product.length > 120) {
      res.status(400).json({ error: 'Paper product description must be 2 to 120 characters.' });
      return;
    }
    if (!Number.isInteger(deltaBoxes) || deltaBoxes < -50000 || deltaBoxes > 50000) {
      res.status(400).json({
        error: 'Box adjustment must be a whole number between -50,000 and 50,000.',
      });
      return;
    }

    const updated = adjustBranchInventory({
      branchName,
      product,
      deltaBoxes,
      reorderPoint:
        reorderPointRaw !== undefined && Number.isInteger(reorderPointRaw)
          ? reorderPointRaw
          : undefined,
    });
    io.emit('inventory:updated', listBranchInventory());
    res.json({ item: updated });
  });

  // Recent tracking feed
  app.get('/api/events/recent', (_req, res) => {
    res.json({ events: getRecentTrackingEvents(15) });
  });

  // Shipments
  app.get('/api/shipments', (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const sender = typeof req.query.sender === 'string' ? req.query.sender : undefined;
    const receiver = typeof req.query.receiver === 'string' ? req.query.receiver : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;

    const shipments = listShipments({ search, sender, receiver, status, date });
    res.json({ shipments });
  });

  app.get('/api/shipments/:id', (req, res) => {
    const shipment = getShipmentById(req.params.id);
    if (!shipment) {
      res.status(404).json({ error: `Shipment "${req.params.id}" was not found.` });
      return;
    }
    const history = getShipmentHistory(shipment.shipmentId);
    res.json({ shipment, history });
  });

  app.get('/api/shipments/:id/history', (req, res) => {
    const shipment = getShipmentById(req.params.id);
    if (!shipment) {
      res.status(404).json({ error: `Shipment "${req.params.id}" was not found.` });
      return;
    }
    res.json({ history: getShipmentHistory(shipment.shipmentId) });
  });

  app.post('/api/shipments', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const sender = typeof body?.sender === 'string' ? body.sender.trim() : '';
    const receiver = typeof body?.receiver === 'string' ? body.receiver.trim() : '';
    const product = typeof body?.product === 'string' ? body.product.trim() : '';
    const quantity = Number(body?.quantity);
    const shipmentDate =
      typeof body?.shipmentDate === 'string' ? body.shipmentDate.trim() : '';
    const expectedDate =
      typeof body?.expectedDate === 'string' ? body.expectedDate.trim() : '';
    const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';

    const validBranches = new Set(getBranches().map((b) => b.branchName));
    if (!validBranches.has(sender) || !validBranches.has(receiver)) {
      res.status(400).json({ error: 'Both sender and receiver must be valid branches.' });
      return;
    }
    if (sender === receiver) {
      res.status(400).json({ error: 'Sender and receiver branches must be different.' });
      return;
    }
    if (product.length < 2 || product.length > 120) {
      res.status(400).json({ error: 'Product description must be 2 to 120 characters.' });
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50000) {
      res.status(400).json({ error: 'Quantity must be a whole number between 1 and 50,000.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(shipmentDate) || !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)) {
      res.status(400).json({ error: 'Valid shipment and expected delivery dates are required.' });
      return;
    }
    if (expectedDate < shipmentDate) {
      res.status(400).json({ error: 'Expected delivery date cannot precede shipment date.' });
      return;
    }

    const result = createShipment({
      sender,
      receiver,
      product,
      quantity,
      shipmentDate,
      expectedDate,
      notes,
      createdBy: `${req.user!.name} (${req.user!.branch})`,
    });

    io.emit('shipment:created', result.shipment);
    io.emit('tracking:event', result.event);
    io.emit('analytics:updated', computeAnalytics());

    res.status(201).json(result);
  });

  app.post('/api/shipments/batch', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const rawItems = Array.isArray(body?.shipments) ? body.shipments : null;
    if (!rawItems || rawItems.length === 0 || rawItems.length > 25) {
      res.status(400).json({
        error: 'Provide between 1 and 25 shipments in a batch manifest.',
      });
      return;
    }

    const validBranches = new Set(getBranches().map((b) => b.branchName));
    const validated: Array<{
      sender: string;
      receiver: string;
      product: string;
      quantity: number;
      shipmentDate: string;
      expectedDate: string;
      notes?: string;
      createdBy: string;
    }> = [];

    for (let idx = 0; idx < rawItems.length; idx += 1) {
      const item = rawItems[idx] as Record<string, unknown>;
      const rowNum = idx + 1;
      const sender = typeof item?.sender === 'string' ? item.sender.trim() : '';
      const receiver = typeof item?.receiver === 'string' ? item.receiver.trim() : '';
      const product = typeof item?.product === 'string' ? item.product.trim() : '';
      const quantity = Number(item?.quantity);
      const shipmentDate =
        typeof item?.shipmentDate === 'string' ? item.shipmentDate.trim() : '';
      const expectedDate =
        typeof item?.expectedDate === 'string' ? item.expectedDate.trim() : '';
      const notes = typeof item?.notes === 'string' ? item.notes.trim() : '';

      if (!validBranches.has(sender) || !validBranches.has(receiver)) {
        res.status(400).json({
          error: `Row ${rowNum}: Both sender and receiver must be valid branches.`,
        });
        return;
      }
      if (sender === receiver) {
        res.status(400).json({
          error: `Row ${rowNum}: Sender and receiver branches must be different.`,
        });
        return;
      }
      if (product.length < 2 || product.length > 120) {
        res.status(400).json({
          error: `Row ${rowNum}: Product description must be 2 to 120 characters.`,
        });
        return;
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50000) {
        res.status(400).json({
          error: `Row ${rowNum}: Quantity must be a whole number between 1 and 50,000.`,
        });
        return;
      }
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(shipmentDate) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)
      ) {
        res.status(400).json({
          error: `Row ${rowNum}: Valid YYYY-MM-DD shipment and expected dates are required.`,
        });
        return;
      }
      if (expectedDate < shipmentDate) {
        res.status(400).json({
          error: `Row ${rowNum}: Expected delivery date cannot precede shipment date.`,
        });
        return;
      }

      validated.push({
        sender,
        receiver,
        product,
        quantity,
        shipmentDate,
        expectedDate,
        notes,
        createdBy: `${req.user!.name} (${req.user!.branch})`,
      });
    }

    const created = createShipmentsBatch(validated);
    for (const shipment of created.shipments) {
      io.emit('shipment:created', shipment);
    }
    for (const event of created.events) {
      io.emit('tracking:event', event);
    }
    io.emit('analytics:updated', computeAnalytics());

    res.status(201).json(created);
  });

  app.put('/api/shipments/bulk-status', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const rawIds = Array.isArray(body?.shipmentIds)
      ? body.shipmentIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    const status = typeof body?.status === 'string' ? body.status.trim() : '';
    const location = typeof body?.location === 'string' ? body.location.trim() : '';
    const note = typeof body?.note === 'string' ? body.note.trim() : '';

    if (rawIds.length === 0 || rawIds.length > 25) {
      res.status(400).json({ error: 'Select between 1 and 25 shipments for bulk update.' });
      return;
    }
    if (!SHIPMENT_STATUSES.includes(status as ShipmentStatus)) {
      res.status(400).json({ error: 'Invalid shipment status value.' });
      return;
    }
    if (location.length < 2 || location.length > 120) {
      res.status(400).json({ error: 'Location update must be between 2 and 120 characters.' });
      return;
    }

    const updated = bulkUpdateShipmentsStatus({
      shipmentIds: rawIds,
      status: status as ShipmentStatus,
      location,
      note,
      updatedBy: `${req.user!.name} (${req.user!.branch})`,
    });

    if (updated.shipments.length === 0) {
      res.status(404).json({ error: 'No matching shipments were found to update.' });
      return;
    }

    for (const shipment of updated.shipments) {
      io.emit('shipment:updated', shipment);
    }
    for (const event of updated.events) {
      io.emit('tracking:event', event);
    }
    io.emit('analytics:updated', computeAnalytics());
    if (status === 'Delivered') {
      io.emit('inventory:updated', listBranchInventory());
    }

    res.json(updated);
  });

  app.put('/api/shipments/:id/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const status = typeof body?.status === 'string' ? body.status.trim() : '';
    const location = typeof body?.location === 'string' ? body.location.trim() : '';
    const note = typeof body?.note === 'string' ? body.note.trim() : '';
    const recipientName =
      typeof body?.recipientName === 'string' ? body.recipientName.trim() : '';
    const receivingBay =
      typeof body?.receivingBay === 'string' ? body.receivingBay.trim() : '';

    if (!SHIPMENT_STATUSES.includes(status as ShipmentStatus)) {
      res.status(400).json({ error: 'Invalid shipment status value.' });
      return;
    }
    if (location.length < 2 || location.length > 120) {
      res.status(400).json({ error: 'Location update must be between 2 and 120 characters.' });
      return;
    }

    const updated = updateShipmentStatus({
      shipmentId: req.params.id,
      status: status as ShipmentStatus,
      location,
      note,
      updatedBy: `${req.user!.name} (${req.user!.branch})`,
      proofOfDelivery: recipientName
        ? { recipientName, receivingBay }
        : undefined,
    });

    if (!updated) {
      res.status(404).json({ error: `Shipment "${req.params.id}" was not found.` });
      return;
    }

    io.emit('shipment:updated', updated.shipment);
    io.emit('tracking:event', updated.event);
    io.emit('analytics:updated', computeAnalytics());
    if (status === 'Delivered') {
      io.emit('inventory:updated', listBranchInventory());
    }

    res.json(updated);
  });

  app.post('/api/shipments/:id/telemetry', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const lat = Number(body?.lat);
    const lng = Number(body?.lng);
    const progressPct =
      body?.progressPct !== undefined ? Number(body.progressPct) : undefined;
    const speedKmh =
      body?.speedKmh !== undefined ? Number(body.speedKmh) : undefined;
    const headingDeg =
      body?.headingDeg !== undefined ? Number(body.headingDeg) : undefined;
    const locationName =
      typeof body?.locationName === 'string' ? body.locationName.trim() : undefined;
    const note = typeof body?.note === 'string' ? body.note.trim() : undefined;
    const rawSource = typeof body?.source === 'string' ? body.source.trim() : 'gps-device';
    const allowedSources = new Set([
      'gps-device',
      'highway-checkpoint',
      'status-milestone',
      'corridor-schedule',
    ]);
    const source = (
      allowedSources.has(rawSource) ? rawSource : 'gps-device'
    ) as 'gps-device' | 'highway-checkpoint' | 'status-milestone' | 'corridor-schedule';
    const logEvent = body?.logEvent !== false;

    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      res.status(400).json({ error: 'Valid GPS latitude (-90 to 90) is required.' });
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid GPS longitude (-180 to 180) is required.' });
      return;
    }

    const result = recordShipmentTelemetry({
      shipmentId: req.params.id,
      lat,
      lng,
      progressPct,
      speedKmh,
      headingDeg,
      locationName,
      source,
      note,
      updatedBy: `${req.user!.name} (${req.user!.branch})`,
      logEvent,
    });

    if (!result) {
      res.status(404).json({ error: `Shipment "${req.params.id}" was not found.` });
      return;
    }

    io.emit('shipment:telemetry', {
      shipmentId: result.shipment.shipmentId,
      telemetry: result.shipment.telemetry,
      updatedAt: result.shipment.updatedAt,
    });
    if (result.event) {
      io.emit('tracking:event', result.event);
    }

    res.json(result);
  });

  app.patch('/api/shipments/:id/schedule', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const expectedDate =
      typeof body?.expectedDate === 'string' ? body.expectedDate.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';

    const existing = getShipmentById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: `Shipment "${req.params.id}" was not found.` });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedDate) || expectedDate < existing.shipmentDate) {
      res.status(400).json({
        error: 'Provide a valid YYYY-MM-DD expected date on or after the shipment date.',
      });
      return;
    }

    const updated = rescheduleShipmentExpectedDate({
      shipmentId: req.params.id,
      expectedDate,
      reason,
      updatedBy: `${req.user!.name} (${req.user!.branch})`,
    });

    if (!updated) {
      res.status(404).json({ error: `Shipment "${req.params.id}" was not found.` });
      return;
    }

    io.emit('shipment:updated', updated.shipment);
    io.emit('tracking:event', updated.event);
    io.emit('analytics:updated', computeAnalytics());

    res.json(updated);
  });

  // Analytics & Data Science
  app.get('/api/analytics', (_req, res) => {
    res.json({ analytics: computeAnalytics() });
  });

  app.get('/api/datascience/insights', (_req, res) => {
    res.json({ insights: computeDataScienceInsights() });
  });

  // Network Topology Snapshot
  app.get('/api/network/topology', (_req, res) => {
    res.json({ topology: computeNetworkTopology(io.engine.clientsCount) });
  });

  // Cloud Runtime Info & Sanitized JSON Snapshot Export
  app.get('/api/cloud/info', async (_req, res) => {
    const supabaseCfg = getSupabaseConfig();
    const supabaseProbe = await probeSupabaseStatus();
    res.json({
      info: {
        environment: IS_PROD ? 'Cloud Run Production' : 'Managed Cloud Runtime (Dev)',
        nodeVersion: process.version,
        storeSizeKb: getStoreSizeKb(),
        totalRecords: {
          branches: getBranches().length,
          shipments: listShipments().length,
          events: getRecentTrackingEvents(500).length,
          messages: listBranchMessages().length,
          inventoryItems: listBranchInventory().length,
        },
        services: {
          geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          mapsKeyConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()),
          supabaseConfigured: supabaseCfg.configured,
          supabaseEndpoint: supabaseCfg.shipmentEndpoint,
          supabaseTableReady: supabaseProbe.tableReady,
          supabaseRowCount: supabaseProbe.rowCount,
          supabaseStatusCode: supabaseProbe.status,
          supabaseState: supabaseProbe.state,
          socketTransport: 'Socket.IO WebSocket / HTTP Long-Polling',
        },
        snapshotTimestamp: new Date().toISOString(),
      },
    });
  });

  app.post('/api/cloud/supabase-sync', requireAuth, async (_req, res) => {
    try {
      const result = await syncAllStateToSupabase();
      if (!result.configured) {
        res.status(400).json({
          error: 'SUPABASE_SERVICE_ROLE_KEY is not configured in server secrets.',
          ...result,
        });
        return;
      }
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to synchronize state to Supabase.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/cloud/snapshot', (_req, res) => {
    const snapshot = getCloudSnapshot();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="dunder-mifflin-cloud-snapshot.json"',
    );
    res.send(JSON.stringify(snapshot, null, 2));
  });

  // Agentic AI Operations Assistant (server-side Gemini Interactions API)
  app.post('/api/ai/audit', requireAuth, async (_req, res) => {
    try {
      const report = await generateSupplyChainAudit();
      res.json({ report });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to run Gemini operations audit.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/ask', requireAuth, async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    if (question.length < 3 || question.length > 600) {
      res.status(400).json({ error: 'Please enter a question between 3 and 600 characters.' });
      return;
    }
    try {
      const answer = await askOperationsAssistant(question);
      res.json({ answer });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to query Gemini operations assistant.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/mitigate', requireAuth, async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const shipmentId = typeof body?.shipmentId === 'string' ? body.shipmentId.trim() : '';
    if (!shipmentId) {
      res.status(400).json({ error: 'A shipmentId is required.' });
      return;
    }
    if (!getShipmentById(shipmentId)) {
      res.status(404).json({ error: `Shipment "${shipmentId}" was not found.` });
      return;
    }
    try {
      const plan = await generateShipmentMitigationPlan(shipmentId);
      res.json({ plan });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate corridor mitigation plan.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/compose-manifest', requireAuth, async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (prompt.length < 5 || prompt.length > 500) {
      res.status(400).json({ error: 'Enter a dispatch prompt between 5 and 500 characters.' });
      return;
    }
    try {
      const manifest = await composeManifestFromPrompt(prompt);
      res.json({ manifest });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to compose manifest with Gemini.';
      res.status(502).json({ error: message });
    }
  });

  // Vite or static serving
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  await hydrateStoreFromSupabase();

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`The Shipment Tracker server listening on http://0.0.0.0:${PORT}`);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
