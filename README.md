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

The codebase is cleanly separated into three top-level layers:

- **`frontend/`**: React 19 UI, TypeScript, Tailwind CSS v4, Framer Motion, Google Maps (`@vis.gl/react-google-maps`), Socket.IO client, and typed REST client (`frontend/src/`).
- **`backend/`**: Node.js, Express REST API, Socket.IO real-time server, salted `scrypt` + HMAC authentication, atomic JSON store, Supabase PostgREST adapter (`backend/supabase.ts`, `backend/supabase-schema.sql`), data science insights engine, and Gemini Operations Agent (`backend/server.ts`, `backend/auth.ts`, `backend/store.ts`, `backend/ai.ts`). Root `server.ts` serves as the runtime bootstrap into `backend/server.ts`.
- **`shared/`**: Shared TypeScript domain contracts and DTOs (`shared/types/shipment.ts`) consumed by both `frontend/` and `backend/`.
- **`supabase/`**: Supabase CLI configuration (`supabase/config.toml`) and SQL schema + seed migration (`supabase/migrations/`).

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
| `POST` | `/api/cloud/supabase-sync` | Sync all shipments, events, notices, inventory, & profiles to Supabase |
| `GET` | `/api/cloud/snapshot` | Download sanitized JSON state snapshot |
| `POST` | `/api/ai/audit` | Run Gemini supply-chain delay audit |
| `POST` | `/api/ai/mitigate` | Generate shipment recovery plan via Gemini |
| `POST` | `/api/ai/compose-manifest` | Synthesize dispatch manifest from natural language |
| `POST` | `/api/ai/ask` | Query live shipment telemetry via Gemini |

## Getting Started

1. Copy `.env.example` to `.env` and configure optional secrets:
   - `GEMINI_API_KEY` for AI Operations
   - `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` (admin secret / service_role key) for Supabase persistence
   - Optionally push the included Supabase schema & seed migration locally:
     ```bash
     supabase link --project-ref ngdjwhsqirzzlovxkmkb
     supabase db push
     ```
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
