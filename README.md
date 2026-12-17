# The Shipment Tracker — Dunder Mifflin Supply Chain

A real-time inter-branch paper shipment tracking, analytics, and Agentic AI operations platform built for the **EXCEPTIONS 2026** hackathon (Path 4).

## Overview

**The Shipment Tracker** centralizes paper supply logistics across Dunder Mifflin's Indian regional offices (**Bengaluru**, **Mumbai**, **Delhi NCR**, **Hyderabad**, and **Kolkata**). Employees can register shipments with auto-generated tracking IDs (`DM2026xxx`), broadcast live status transitions via Socket.IO, audit chronological handoff history, analyze branch performance, and run automated delay audits powered by Gemini.

## Technical Domains Covered

- **Cloud Computing**: Full-stack Express + React web application designed for centralized multi-branch cloud hosting with persistent server-side storage.
- **Computer Networks**: RESTful HTTP APIs paired with bidirectional **Socket.IO** WebSockets so status updates push immediately to all connected branch clients without page refreshes.
- **Data Science**: Branch-level throughput metrics, delivery success percentages, average delivery cycle time, and delayed/overdue pattern visualizations.
- **Agentic AI**: Server-side Gemini Operations Agent (`@google/genai` Interactions API) that scans active shipments past their expected delivery date, identifies branch bottlenecks, and answers operational queries.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Socket.IO Client (`src/`)
- **Backend**: Node.js, Express, Socket.IO Server, atomic JSON store (`server.ts`, `server/`)
- **Authentication**: Salted `scrypt` password hashing, HMAC-signed Bearer tokens held in memory, and First-Run Admin claim + Employee registration.

## Backend API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register branch employee or claim initial Admin |
| `POST` | `/api/auth/login` | Authenticate employee credentials |
| `GET` | `/api/branches` | List all Dunder Mifflin branches |
| `GET` | `/api/branches/messages` | List inter-branch operational notices |
| `POST` | `/api/branches/messages` | Publish a real-time branch notice |
| `POST` | `/api/branches/messages/:id/ack` | Acknowledge receipt of a branch notice |
| `GET` | `/api/branches/inventory` | View branch paper stock & reorder thresholds |
| `POST` | `/api/branches/inventory/adjust` | Adjust branch paper box counts |
| `GET` | `/api/shipments` | Search and filter all shipments |
| `POST` | `/api/shipments` | Create a new shipment (`DM2026xxx`) & broadcast |
| `POST` | `/api/shipments/batch` | Batch register up to 25 CSV manifests |
| `PUT` | `/api/shipments/bulk-status` | Bulk update up to 25 shipment statuses |
| `GET` | `/api/shipments/:id` | Get shipment details and tracking history |
| `PUT` | `/api/shipments/:id/status` | Update status, capture proof-of-delivery, & broadcast |
| `PATCH` | `/api/shipments/:id/schedule` | Reschedule expected delivery date with audit note |
| `GET` | `/api/shipments/:id/history` | Retrieve chronological tracking events |
| `GET` | `/api/analytics` | Compute branch, corridor SLA, and SKU KPIs |
| `GET` | `/api/datascience/insights` | Compute predictive delay risk & stock coverage forecast |
| `GET` | `/api/network/topology` | Retrieve live 5-hub freight & Socket.IO mesh topology |
| `GET` | `/api/cloud/info` | View runtime environment, store size, & service flags |
| `GET` | `/api/cloud/snapshot` | Download sanitized JSON state snapshot |
| `POST` | `/api/ai/audit` | Run Gemini supply-chain delay audit |
| `POST` | `/api/ai/mitigate` | Generate shipment recovery plan via Gemini |
| `POST` | `/api/ai/compose-manifest` | Synthesize dispatch manifest from natural language |
| `POST` | `/api/ai/ask` | Query live shipment telemetry via Gemini |

## Getting Started

1. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` (optional for core tracking, required for AI Operations).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server (Express + Socket.IO + Vite on port 3000):
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```
