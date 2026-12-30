<div align="center">

<img src="./docs/readme-banner.svg" alt="Passary Car Management System Banner" width="100%" />

<br />

[![React](https://img.shields.io/badge/React-19.2-14532d?style=for-the-badge&logo=react&logoColor=86efac)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.2-166534?style=for-the-badge&logo=vite&logoColor=bbf7d0)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4.3-047857?style=for-the-badge&logo=tailwindcss&logoColor=d1fae5)](https://tailwindcss.com/)
[![Mermaid](https://img.shields.io/badge/Mermaid-13.0-065f46?style=for-the-badge&logo=mermaid&logoColor=a7f3d0)](https://mermaid.js.org/)
[![Google Apps Script](https://img.shields.io/badge/Backend-Google%20Apps%20Script-15803d?style=for-the-badge&logo=googlesheets&logoColor=white)](./google-apps-script/Code.gs)
[![Tests](https://img.shields.io/badge/Tests-106%20Passed-22c55e?style=for-the-badge)](./tests)

<p>
  <strong>Complete corporate fleet &amp; vehicle lifecycle management platform</strong> built with React, Vite, Tailwind CSS, and real-time 2-way Google Sheets &amp; Google Drive synchronization via Google Apps Script.
</p>

</div>

---

## Live Architecture & Sync Flow

<div align="center">
  <img src="./docs/sync-flow.svg" alt="Animated 2-Way Sync Data Flow" width="100%" />
</div>

```mermaid
flowchart LR
    subgraph Client["Frontend (React 19 + Vite 8)"]
        UI["Sage Theme UI<br/>(16 Pages + Pagination)"]
        Store["dataStore.js<br/>(localStorage Cache)"]
        Sync["Live Sync Service<br/>(Every 30 Seconds)"]
        Auth["AuthContext<br/>(Session Token + RBAC)"]
    end

    subgraph Backend["Google Apps Script (Code.gs)"]
        GET["doGet API<br/>(ping / getAll / repair_challan_numbers)"]
        POST["doPost API<br/>(Auth + CRUD + Workflow Actions)"]
        Lock["LockService Guard<br/>(Duplicate-Safe Upserts)"]
        Drive["Drive Uploader<br/>(Base64 -> Drive URL)"]
    end

    subgraph Storage["Google Workspace"]
        Sheets[("Google Sheets<br/>(Formula-Protected Tabs)")]
        Files[("Google Drive<br/>(Bills, RC, Policy, Receipts)")]
    end

    UI --> Store
    UI --> Auth
    Sync <--> GET
    Store --> POST
    Auth --> POST
    POST --> Lock --> Sheets
    POST --> Drive --> Files
    GET --> Sheets
```

---

## Key Features

- **Unified Sage Green Design System:** Clean pastel KPI cards, consistent borders, rounded icon chips, responsive layouts across desktop/tablet/mobile, and a single-line clickable copyright footer across every page.
- **Interactive Analytics Dashboard:** Payment trends (`6M / 12M` toggle with tooltips), vehicle-once Insurance Health donut ring, clickable 4-stage Repair Pipeline, Firm Distribution chart, and Pending Challans / FASTag pulse.
- **Complete Vehicle Lifecycle:** Purchase Car (`CAR-0001` master ID), Vehicle on EMI (`EMI-0001-0001`), Insurance (`OD / TP / PA` + renewals), Challans (`CH-0001`), FASTag (`Planned Expiry -> Actual Renew`), Car Repair (`FMS`), Accident & Insurance Claims (4 stages), Vendor Offers, Approvals, Delivery, Payment (`VPAY-0001`), and printable Vehicle Audit Report.
- **2-Way Google Sheets Sync & Delete-Safe Cache:** Automatic 30-second background sync, manual `Refresh / Sync`, formula protection for `Planned` / `Delay` columns, `LockService` protection against duplicate rows, and automatic cleanup of deleted `Challan` / `EMI` entries from local cache (`_pendingSheetWrite` protected).
- **Hardened Authentication & RBAC:** Server-side password verification in Apps Script, 7-day revocable session tokens, `Login Page` completely excluded from public `doGet` responses, masked password UI, and admin-only user management (`Full` / `View` / `Hidden` per-module permissions).
- **Bilingual Guides (हिंदी / English):** Interactive **Workflow & Training Guide** (`/workflow-guide`) with live zoomable Mermaid diagrams (no raw code exposed) plus standalone **Insurance Form Filling Guide** (`/insurance-guide-demo.html`) with language toggle and print/PDF support.
- **Pagination Everywhere:** Always-visible pagination (`Showing X–Y of Z records`) across all 13 table pages including `User Management`, `Vehicle on EMI`, and `Insurance`.
- **Print-Ready Vehicle Audit Report:** Clean `@media print` layout with zero horizontal clipping, zero sidebar gap, formal Maintenance & Challan audit statements, `tfoot` totals, and fixed status pills.

---

## System Workflow Diagrams

### 1. Complete Vehicle Lifecycle

```mermaid
flowchart TD
    A["1. Purchase Car<br/>(Creates Master CAR-0001)"] --> B{"Purchased<br/>on Loan?"}
    B -- Yes --> C["Vehicle on EMI<br/>(EMI-0001 Series)"]
    B -- No --> D["Insurance Management<br/>(OD / TP / PA Policies)"]
    C --> D
    D --> E["FASTag Management<br/>(Expiry = Planned Date)"]
    E --> F["Traffic Challans<br/>(CH-0001 Series)"]
    F --> G["Car Repair & Claims<br/>(FMS & Accident Workflow)"]
    G --> H["Vehicle Audit Report<br/>(Single Print-Ready PDF)"]

    classDef primary fill:#dcfce7,stroke:#15803d,stroke-width:2px,color:#14532d;
    classDef accent fill:#fef3c7,stroke:#b45309,stroke-width:1.5px,color:#78350f;
    class A,H primary;
    class C,E,F accent;
```

### 2. Repair, Approval, Delivery & 4-Stage Accident Claim Flow

```mermaid
flowchart LR
    subgraph Repair["Normal Repair / FMS Workflow"]
        R1["Car Repair<br/>(REP-0001)"] --> R2["Vendor Offers"]
        R2 --> R3["Approvals<br/>(Approve / Reject)"]
        R3 --> R4["Delivery Of Car<br/>(Bill Upload)"]
        R4 --> R5["Payment Queue<br/>(VPAY-0001)"]
    end

    subgraph Claim["Accident / Insurance Claims (4 Stages)"]
        C1["Stage 1<br/>Claim of Accident"] --> C2["Stage 2<br/>Process of Claim"]
        C2 --> C3["Stage 3<br/>Claim Settlement"]
        C3 --> C4["Stage 4<br/>Amount Received"]
    end

    R1 -. "If Accident" .-> C1
    R5 --> Done["Payment Completed<br/>(Moves to History)"]
    C4 --> Done
```

### 3. EMI, Challan & Payment Workflow (Submit != Paid)

```mermaid
sequenceDiagram
    actor Staff as Staff / Finance
    participant App as React App
    participant GAS as Apps Script (Code.gs)
    participant Sheet as Google Sheets

    Staff->>App: Click "Submit to Payment"
    App->>App: Mark _pendingSheetWrite = true
    App->>GAS: POST challan_submit / emi_installment_submitted
    GAS->>Sheet: Write Actual timestamp (Stage Closed)
    App->>GAS: POST Payment row (with LockService)
    GAS->>Sheet: Upsert VPAY row ("Payment Pending")
    Note over Sheet: Actual filled = Sent to Queue (NOT Paid yet)
    Staff->>Sheet: Record Payment Confirmation ("Completed / Paid")
    App->>GAS: 30s Live Sync (doGet)
    GAS-->>App: Updated Payment Status + Date + Receipt
    App->>App: Move entry to Payment History & mark source Paid
```

### 4. FASTag Renewal Cycle (`Planned` -> `Actual`)

```mermaid
stateDiagram-v2
    [*] --> Active: Add FASTag (Expiry = Planned Date)
    Active --> ExpiringSoon: Within reminder window
    ExpiringSoon --> Expired: Past Planned Date
    Active --> Renewed: Click Renew (Fills Actual Timestamp)
    ExpiringSoon --> Renewed: Click Renew (Fills Actual Timestamp)
    Expired --> Renewed: Click Renew (Fills Actual Timestamp)
    Renewed --> NextCycle: Appends new row if New Expiry Date provided
    NextCycle --> Active
```

### 5. Security & Authentication Sequence

```mermaid
sequenceDiagram
    actor User
    participant Browser as React App (AuthContext)
    participant GAS as Apps Script (doPost / doGet)
    participant Props as ScriptProperties (7d Tokens)
    participant Sheet as Login Page Sheet

    User->>Browser: Enter Email + Password
    Browser->>GAS: POST { action: "login" }
    GAS->>Sheet: Verify credentials server-side
    GAS->>Props: Store random session token (7 days)
    GAS-->>Browser: { token, user (NO password field) }
    Browser->>Browser: Save token in localStorage
    Note over Browser,GAS: doGet NEVER exposes Login Page sheet
    Browser->>GAS: POST { action: "get_users", token }
    GAS->>Props: Validate Admin session
    GAS-->>Browser: Masked user list (hasPassword: boolean)
```

---

## Modules & Routes

| Module | Route | Key Capabilities |
| :--- | :--- | :--- |
| **Login** | `/login` | Server-authenticated login with password toggle & copyright footer |
| **Dashboard** | `/` | KPI cards, Payment trend (`6M/12M`), Insurance donut, Repair pipeline, Firm chart |
| **Purchase Car** | `/purchase-car` | Master vehicle registry (`CAR-0001`), RC & purchase documents |
| **Vehicle on EMI** | `/vehicle-emi` | Installment schedule (`EMI-0001-0001`), submit & paid tracking, bank filters |
| **Challans** | `/challans` | `CH-0001` series, submit to payment (`Actual` + `Done`), receipt separation |
| **FASTag** | `/fastags` | Expiry as `Planned`, Renew writes `Actual`, full renewal history |
| **Insurance** | `/insurance` | `OD / TP / PA` tracking, 7-day reminders, bilingual *How to Fill* guide |
| **Accident / Claims** | `/accident-claims/*` | 4-stage flow: Incident -> Process -> Settlement -> Amount Received |
| **Car Repair** | `/car-repair` | Repair intake (`REP-0001`), claim link, progress timeline |
| **Vendor Offers** | `/vendor-offers` | Offer comparison, photo uploads, repair types |
| **Approvals** | `/approvals` | Approve / reject workflow linked to `FMS` |
| **Delivery Of Car** | `/delivery` | Delivered bill logging, auto-generates `Payment` entry |
| **Payment** | `/payment` | `VPAY-0001` queue, Google Form link, Pending vs History, delete-safe sync |
| **Car Report** | `/report` | Single-vehicle audit report with crisp print/PDF statements |
| **Workflow Guide** | `/workflow-guide` | Interactive Hindi/English guide with live zoomable Mermaid diagrams |
| **User Management** | `/users` | Admin-only CRUD, masked passwords, per-page permissions, pagination |

---

## Google Sheets Tabs & Formula Protection

| Sheet Tab | Purpose | Protected / Special Behavior |
| :--- | :--- | :--- |
| `Purchase Car Details` | Master vehicles | `CAR-0001` identity anchor |
| `EMI On Vehicle` | Loan installments | One row per installment; `Actual` vs `Emi Paid` separated |
| `Challan` | Traffic challans | `A:Y` layout, Row 6 headers, `CH-0001` repair migration |
| `Fastag` | FASTag lifecycle | `A:V` layout, `Planned` (Expiry) -> `Actual` (Renew), `Delay` formula safe |
| `Insurance Of Vehicle` | Active policies | `OD / TP / PA` fields, PDF Drive links |
| `Insurance Renewal` | Renewal history | Appends renewed policy logs |
| `FMS` | Repair workflow | Stages 1–3, offers, approval, delivery |
| `If Accident / Insurance Claims` | 4-stage claims | Preserves `Planned` / `Delay` formulas on delete |
| `Payment` | Payment ledger | `LockService` + `Vehicle Id` narrowing prevents duplicates |
| `Login Page` | Users & RBAC | **Blocked from public `doGet`**, admin-token writes only |

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router 7, Tailwind CSS 4 |
| **Icons & Alerts** | `lucide-react`, `react-hot-toast` |
| **Diagrams** | `mermaid` v13 (lazy-loaded client-side, zoom lightbox) |
| **Date Utilities** | `date-fns` + custom `src/utils/dateUtils.js` |
| **Backend API** | Google Apps Script (`google-apps-script/Code.gs`) |
| **Database & Storage** | Google Sheets + Google Drive + `localStorage` cache |
| **Testing & Lint** | Node built-in test runner (`--experimental-vm-modules`), `oxlint` |

---

## Project Structure

```text
Car System/
├── docs/
│   ├── readme-banner.svg          # Animated README hero banner
│   └── sync-flow.svg              # Animated 2-way sync flow diagram
├── google-apps-script/
│   └── Code.gs                    # Unified backend API, Auth, LockService & Drive upload
├── public/
│   ├── insurance-guide-demo.html  # Standalone bilingual (HI/EN) Insurance filling guide
│   ├── passary-logo.png
│   └── _redirects                 # SPA fallback routing
├── src/
│   ├── api/googleSheetsClient.js  # GET/POST/upload helpers
│   ├── components/
│   │   ├── auth/ProtectedRoute.jsx
│   │   ├── layout/                # Layout, Sidebar, Header, AppFooter
│   │   ├── shared/                # DashboardCharts, MermaidDiagram, WorkflowGuide (HI/EN)
│   │   └── ui/                    # Pagination, Modal, Select, Badge, ConfirmDialog, Loaders
│   ├── context/AuthContext.jsx    # Token session & RBAC state
│   ├── pages/                     # 16 route pages
│   ├── store/dataStore.js         # Central state, mappers & 30s live sync engine
│   └── utils/                     # Pure workflow, metrics, numbering & sheet mappers
└── tests/                         # 7 test suites (106 automated tests)
```

---

## Getting Started

### Prerequisites
- Node.js `>= 20` (required for `node --experimental-vm-modules --test`)
- npm
- A Google Sheet + Google Apps Script Web App deployment

### 1. Install & Run Locally

```bash
npm install
npm run dev
```

### 2. Build & Test

```bash
# Run all 7 automated test suites (106 tests)
npm test

# Production build
npm run build

# Lint
npm run lint
```

### 3. Deploy Google Apps Script Backend

1. Open your Google Sheet → **Extensions → Apps Script**.
2. Paste the latest [`google-apps-script/Code.gs`](./google-apps-script/Code.gs) and save.
3. Click **Deploy → Manage deployments → Edit → New version → Deploy** *(keep the same Web App URL)*.
4. Set your Web App URL via `VITE_SCRIPT_URL` or in-app settings (`cms_script_url`).

### 4. Test Suites Overview

| Test File | What It Covers |
| :--- | :--- |
| `tests/challanWorkflow.test.js` | `CH-0001` numbering, `challan_submit`, delete-safe sync, `LockService` |
| `tests/emiWorkflow.test.js` | Loan schedules, installment submit vs paid, month-end clamping |
| `tests/emiSync.test.js` | Vehicle-to-EMI linking, safe fallbacks, Sheet round-trip |
| `tests/fastagWorkflow.test.js` | `Planned -> Actual` renewal cycle, formula preservation |
| `tests/sheetRoundTrip.test.js` | `VPAY` assignment, date parsing, `Payment` dedupe & merge |
| `tests/dashboardMetrics.test.js` | Payment trend ranges, vehicle-once insurance counts, repair stages |
| `tests/securityAuth.test.js` | `doGet` leak block, server-side login, revocable tokens, password stripping |

---

## Creator

<div align="center">

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/dhruwtiger099">
        <img src="https://github.com/dhruwtiger099.png?size=100" width="90" height="90" alt="Bhupendra Dhruw" style="border-radius:50%" />
        <br />
        <sub><b>Bhupendra Dhruw</b></sub>
      </a>
      <br />
      <a href="https://github.com/dhruwtiger099">
        <img src="https://img.shields.io/badge/GitHub-dhruwtiger099-14532d?style=flat-square&logo=github&logoColor=white" alt="GitHub Profile" />
      </a>
    </td>
  </tr>
</table>

<p>© 2026 <strong>Passary Car System</strong> • Built with precision by <a href="https://github.com/dhruwtiger099"><strong>Bhupendra Dhruw</strong></a></p>

</div>
