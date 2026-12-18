import { GoogleGenAI } from '@google/genai';
import type {
  AiComposedManifest,
  AiMitigationPlan,
  AiOperationsReport,
} from '../shared/types/shipment.ts';
import {
  computeAnalytics,
  getBranches,
  getShipmentById,
  getShipmentHistory,
  isShipmentOverdue,
  listBranchInventory,
  listShipments,
} from './store.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable the AI operations assistant.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildLogisticsContext(): string {
  const today = new Date().toISOString().slice(0, 10);
  const shipments = listShipments();
  const analytics = computeAnalytics();
  const compactShipments = shipments.map((s) => ({
    shipmentId: s.shipmentId,
    route: `${s.sender} -> ${s.receiver}`,
    product: s.product,
    quantity: s.quantity,
    status: s.status,
    shipmentDate: s.shipmentDate,
    expectedDate: s.expectedDate,
    deliveredDate: s.deliveredDate,
    overdue: isShipmentOverdue(s),
    notes: s.notes,
  }));

  return JSON.stringify(
    {
      referenceDate: today,
      summary: {
        totalShipments: analytics.totalShipments,
        deliveredCount: analytics.deliveredCount,
        delayedCount: analytics.delayedCount,
        overdueActiveCount: analytics.overdueActiveCount,
        deliverySuccessRate: analytics.deliverySuccessRate,
        averageDeliveryDays: analytics.averageDeliveryDays,
        mostActiveBranch: analytics.mostActiveBranch,
      },
      branchBreakdown: analytics.branchBreakdown,
      branchInventory: listBranchInventory(),
      shipments: compactShipments,
    },
    null,
    2,
  );
}

export async function generateSupplyChainAudit(): Promise<AiOperationsReport> {
  const ai = getGeminiClient();
  const context = buildLogisticsContext();

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are the Dunder Mifflin Supply Chain Operations Agent. Analyze live inter-branch shipment records, identify shipments that are marked Delayed or whose expectedDate is earlier than referenceDate while still active, pinpoint branch bottlenecks, and give crisp, practical logistics recommendations.',
    input: `Analyze the following live shipment telemetry and produce a structured operations audit report:\n\n${context}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          executiveSummary: {
            type: 'string',
            description: '2-3 sentence executive summary of network health and urgent risks.',
          },
          bottleneckBranch: {
            type: 'string',
            description: 'The branch currently experiencing the highest delay/overdue exposure.',
          },
          flaggedShipments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                shipmentId: { type: 'string' },
                severity: { type: 'string', enum: ['High', 'Medium', 'Low'] },
                route: { type: 'string' },
                reason: { type: 'string' },
                recommendedAction: { type: 'string' },
              },
              required: ['shipmentId', 'severity', 'route', 'reason', 'recommendedAction'],
            },
          },
          recommendations: {
            type: 'array',
            items: { type: 'string' },
            description: '3-4 concise operational actions for branch managers.',
          },
        },
        required: [
          'executiveSummary',
          'bottleneckBranch',
          'flaggedShipments',
          'recommendations',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty response returned from Gemini operations agent.');
  }

  const parsed = JSON.parse(raw) as Omit<AiOperationsReport, 'generatedAt'>;
  return {
    generatedAt: new Date().toISOString(),
    executiveSummary: parsed.executiveSummary,
    bottleneckBranch: parsed.bottleneckBranch,
    flaggedShipments: Array.isArray(parsed.flaggedShipments)
      ? parsed.flaggedShipments
      : [],
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
  };
}

export async function askOperationsAssistant(question: string): Promise<string> {
  const ai = getGeminiClient();
  const context = buildLogisticsContext();

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are the Dunder Mifflin Supply Chain Operations Assistant. Answer questions concisely using only the provided live shipment and branch metrics. Cite specific shipment IDs (e.g., DM2026001) and branch names accurately.',
    input: `Live Shipment Telemetry:\n${context}\n\nOperator Question: ${question.trim()}`,
    store: false,
  });

  const answer = interaction.output_text?.trim();
  if (!answer) {
    throw new Error('No response generated by Gemini operations assistant.');
  }
  return answer;
}

export async function generateShipmentMitigationPlan(
  shipmentId: string,
): Promise<AiMitigationPlan> {
  const shipment = getShipmentById(shipmentId);
  if (!shipment) {
    throw new Error(`Shipment "${shipmentId}" was not found.`);
  }
  const history = getShipmentHistory(shipment.shipmentId);
  const ai = getGeminiClient();

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are the Dunder Mifflin Corridor Recovery Agent. Given one shipment manifest and its checkpoint log, diagnose the bottleneck and return a focused 3-step recovery plan plus a short inter-branch dispatch notice under 280 characters.',
    input: JSON.stringify(
      {
        referenceDate: new Date().toISOString().slice(0, 10),
        overdue: isShipmentOverdue(shipment),
        shipment,
        history,
      },
      null,
      2,
    ),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          rootCause: { type: 'string' },
          recoverySteps: { type: 'array', items: { type: 'string' } },
          recommendedNotice: { type: 'string' },
          targetBranch: {
            type: 'string',
            enum: ['Bengaluru', 'Mumbai', 'Delhi NCR', 'Hyderabad', 'Kolkata'],
          },
        },
        required: ['rootCause', 'recoverySteps', 'recommendedNotice', 'targetBranch'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty mitigation plan returned from Gemini agent.');
  }
  const parsed = JSON.parse(raw) as Omit<AiMitigationPlan, 'shipmentId'>;
  return {
    shipmentId: shipment.shipmentId,
    rootCause: parsed.rootCause,
    recoverySteps: Array.isArray(parsed.recoverySteps) ? parsed.recoverySteps : [],
    recommendedNotice: String(parsed.recommendedNotice || '').slice(0, 340),
    targetBranch: parsed.targetBranch || shipment.receiver,
  };
}

export async function composeManifestFromPrompt(
  prompt: string,
): Promise<AiComposedManifest> {
  const ai = getGeminiClient();
  const branchNames = getBranches().map((b) => b.branchName);
  const today = new Date().toISOString().slice(0, 10);
  const defaultExpected = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are the Dunder Mifflin India Generative Dispatch Manifest Composer. Convert a natural-language supply request into a valid inter-branch paper shipment manifest JSON object. Choose distinct sender and receiver branches from the allowed list, match the paper stock SKU cleanly, ensure expectedDate is YYYY-MM-DD >= referenceDate, and provide a concise rationale.',
    input: JSON.stringify(
      {
        referenceDate: today,
        defaultExpectedDate: defaultExpected,
        allowedBranches: branchNames,
        branchInventory: listBranchInventory(),
        userRequest: prompt.trim(),
      },
      null,
      2,
    ),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          sender: { type: 'string', enum: branchNames },
          receiver: { type: 'string', enum: branchNames },
          product: { type: 'string' },
          quantity: { type: 'integer' },
          expectedDate: { type: 'string' },
          notes: { type: 'string' },
          rationale: { type: 'string' },
        },
        required: [
          'sender',
          'receiver',
          'product',
          'quantity',
          'expectedDate',
          'notes',
          'rationale',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty manifest returned from Gemini composer.');
  }
  const parsed = JSON.parse(raw) as AiComposedManifest;
  const sender = branchNames.includes(parsed.sender) ? parsed.sender : 'Bengaluru';
  const receiver =
    branchNames.includes(parsed.receiver) && parsed.receiver !== sender
      ? parsed.receiver
      : branchNames.find((b) => b !== sender) || 'Mumbai';
  const quantity = Math.max(1, Math.min(50000, Math.round(Number(parsed.quantity) || 250)));
  const expectedDate =
    /^\d{4}-\d{2}-\d{2}$/.test(parsed.expectedDate) && parsed.expectedDate >= today
      ? parsed.expectedDate
      : defaultExpected;

  return {
    sender,
    receiver,
    product: String(parsed.product || 'A4 75 GSM Copier Paper (White)').slice(0, 120),
    quantity,
    expectedDate,
    notes: String(parsed.notes || '').slice(0, 220),
    rationale: String(parsed.rationale || 'Generated from live branch inventory and request.').slice(0, 280),
  };
}

