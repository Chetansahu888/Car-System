// Complete English version of the Workflow & Training Guide data & Mermaid diagrams
// matching every route and page ID in workflowGuideData.js.

export const workflowRoutesEn = [
  {
    id: 'new-car',
    emoji: '🚗',
    title: 'Add a New Vehicle',
    short: 'Master Entry → Loan / Policy / Tag',
    note: 'Always start in Purchase Car. It creates the master Vehicle ID (CAR-0001) that links every other module.',
    pages: ['purchase_car', 'vehicle_emi', 'insurance', 'fastag', 'report'],
    mermaid: `flowchart LR
  A["1. Purchase Car\\n(Master CAR-0001)"] --> B{"Has Loan?"}
  B -- Yes --> C["Vehicle on EMI\\n(EMI-0001)"]
  B -- No --> D["Insurance\\n(OD / TP / PA)"]
  C --> D
  D --> E["Fastag\\n(Expiry = Planned)"]
  E --> F["Challan\\n(When issued)"]
  F --> G["Car Report\\n(All in one place)"]
  classDef main fill:#e5f3cf,stroke:#3e8b3a,stroke-width:2px,color:#12371f;
  classDef opt fill:#fff7e8,stroke:#d9a455,stroke-width:1.5px,color:#5c3b0e;
  class A,G main;
  class C,D,E,F opt;`,
  },
  {
    id: 'repair',
    emoji: '🔧',
    title: 'Normal Repair / Service',
    short: 'Repair → Offer → Approval → Delivery → Payment',
    note: 'Track every step using the same Repair No. (REP-0001). The bill moves to Payment only after Delivery is submitted.',
    pages: ['car_repair', 'vendor_offers', 'approvals', 'delivery', 'payment', 'report'],
    mermaid: `flowchart LR
  A["1. Car Repair\\n(REP-0001)"] --> B["2. Vendor Offers\\n(Garage Estimate)"]
  B --> C{"3. Approvals"}
  C -- Approve --> D["4. Delivery Of Car\\n(Final Bill & Return)"]
  C -- Reject --> B
  D --> E["5. Payment\\n(Google Form)"]
  E --> F["6. Paid History\\n+ Car Report"]
  classDef done fill:#d6ecc2,stroke:#2e7d36,stroke-width:2px,color:#14381e;
  classDef wait fill:#fff7e8,stroke:#d9a455,stroke-width:1.5px,color:#5c3b0e;
  class F done;
  class C wait;`,
  },
  {
    id: 'accident',
    emoji: '🚨',
    title: 'Accident & Claim',
    short: 'Repair + 4 Claim Stages → Payout',
    note: 'Selecting Accident + Insurance Claim = Yes in Car Repair creates a linked Claim (CLM-0001). Garage repair and insurance claim progress in parallel.',
    pages: ['car_repair', 'accident_claims', 'vendor_offers', 'approvals', 'delivery', 'payment'],
    mermaid: `flowchart TD
  A["Car Repair\\n(Accident + Claim = Yes)"] --> B["Stage 1: Claim of Accident\\n(Incident + Photos)"]
  A --> G["Vendor Offers → Approval\\n→ Delivery → Payment"]
  B --> C["Stage 2: Process of Claim\\n(Intimation + Survey)"]
  C --> D{"Stage 3: Settlement"}
  D -- Approved --> E["Stage 4: Amount Received\\n(Actual Payout + UTR)"]
  D -- Rejected --> X["Closed (Reason saved)"]
  classDef stage fill:#edf6e3,stroke:#4c8a47,stroke-width:1.5px,color:#183a22;
  classDef rej fill:#fdf0ea,stroke:#c97246,stroke-width:1.5px,color:#632a10;
  classDef garage fill:#eef5f3,stroke:#5d9486,stroke-width:1.5px,color:#1b443b;
  class B,C,E stage;
  class X rej;
  class G garage;`,
  },
  {
    id: 'payments',
    emoji: '💰',
    title: 'EMI / Challan Payment',
    short: 'Submit → Actual Saved → Confirm Paid',
    note: 'Sending a request to Payment (Actual timestamp) and confirming the actual payment (Paid status) are two separate steps.',
    pages: ['vehicle_emi', 'challans', 'payment', 'report'],
    mermaid: `flowchart LR
  subgraph SRC["Source Module (Actual = Send Time)"]
    E["EMI Installment\\n(EMI-0001-0001)"]
    CH["Challan Entry\\n(CH-0001)"]
    D["Repair Delivery\\n(REP-0001)"]
  end
  E -->|"Complete & Send"| P["Payment Page\\n(Pending Tab · VPAY-xxxx)"]
  CH -->|"Submit to Payment"| P
  D -->|"Submit Delivery"| P
  P -->|"Firm Google Form"| S["Sheet Confirm:\\nPayment Completed"]
  S --> H["Paid History +\\nSource Status Updated"]
  classDef src fill:#eef6e6,stroke:#5b944f,stroke-width:1.5px,color:#1c3d22;
  classDef pay fill:#fff7e8,stroke:#d9a455,stroke-width:2px,color:#5c3b0e;
  classDef ok fill:#d6ecc2,stroke:#2e7d36,stroke-width:2px,color:#14381e;
  class E,CH,D src;
  class P pay;
  class H ok;`,
  },
  {
    id: 'fastag-flow',
    emoji: '🏷️',
    title: 'Fastag Renewal Flow',
    short: 'Expiry = Planned → Renew = Actual',
    note: 'When a Fastag is added, its Expiry Date becomes Planned in the sheet. Renewing records Actual on the old row and opens a new cycle row with the new Expiry Date.',
    pages: ['fastag', 'report'],
    mermaid: `flowchart LR
  A["Add Fastag\\n(Expiry Date set)"] --> B["Sheet Row 1:\\nPlanned = Expiry Date\\nActual = Blank"]
  B --> C{"On Expiry:\\nRenew Fastag"}
  C --> D["Row 1 Close:\\nActual = Renew Time\\nDelay = Auto Formula"]
  C --> E["Row 2 (New Cycle):\\nPlanned = New Expiry\\nActual = Blank"]
  classDef open fill:#edf6e3,stroke:#4e8e48,stroke-width:1.5px,color:#173821;
  classDef act fill:#fff7e8,stroke:#d9a455,stroke-width:2px,color:#5c3b0e;
  classDef next fill:#e3f3f0,stroke:#2f7c70,stroke-width:1.5px,color:#143e38;
  class A,B open;
  class C,D act;
  class E next;`,
  },
];

export const workflowPagesEn = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    group: 'Getting Started',
    path: '/',
    summary: 'Start your day by reviewing overdue alerts, upcoming renewals, charts, and pending actions.',
    when: 'When starting work to check urgent deliveries, EMI dues, insurance expiry, challans, and pending payments.',
    ready: 'Just log in — no form entry is required here.',
    fields: [
      ['Top 5 KPI Cards', 'Total Vehicles, Delivery Due (≤ 2 Days), EMI Due (≤ 7 Days), Active Repairs, and Payment Pending — click any card to jump directly to that page.'],
      ['Charts & Graphs', 'Payment Cashflow (6M/12M), Insurance Coverage Ring %, Repair Workflow Pipeline (4 stages), and Fleet by Firm + Fastag/Challan snapshot.'],
      ['Reminder Boxes', 'Quick lists for Expected Delivery, Insurance Quick Status, and upcoming EMI payments.'],
    ],
    steps: [
      ['Review Needs Attention banners', 'Check the top red/amber alerts to spot urgent items immediately.'],
      ['Click any card or chart', 'Jump straight into Insurance, Delivery, Payment, EMI, Challan, or Fastag.'],
      ['Confirm updates afterward', 'After saving entries on other pages, return to verify updated counts and charts.'],
    ],
    result: 'Gives you a clear priority list of what needs action today.',
    next: ['purchase_car', 'insurance', 'car_repair'],
    example: 'See "2 Delivery Due" on Dashboard → click the card → Delivery Of Car opens directly.',
    diagram: `flowchart LR
  A["Login"] --> B["Dashboard Alerts\\n& Live Charts"]
  B --> C["Click Card / Graph"]
  C --> D["Open Target Page"]`,
  },
  {
    id: 'purchase_car',
    title: 'Purchase Car',
    group: 'Vehicle Details',
    path: '/purchase-car',
    summary: 'Master record for every vehicle — generates the Vehicle ID (CAR-0001) used across the system.',
    when: 'When adding a new vehicle or updating RC, owner, or assignment details.',
    ready: 'Purchase invoice, RC copy, firm & owner details, plus loan/insurance papers if applicable.',
    fields: [
      ['Firm Name / Car Name / Date', 'Which firm owns the vehicle, model name, and invoice purchase date.'],
      ['Reg. No. / Chassis / Engine / Fuel', 'Match numbers carefully from the RC to avoid duplicate entries.'],
      ['Value of Car / RTO Amount', 'Enter vehicle invoice price and RTO expense separately.'],
      ['EMI on Vehicle', 'Choose Yes if financed — fill Bank, Loan Amount, Monthly EMI, Start Date, and Tenure.'],
      ['Vehicle Assign To & Owner', 'Assigned employee name and legal owner details.'],
      ['Insurance & Documents', 'Fill OD/TP/PA details if active and upload RC / Policy copies.'],
    ],
    steps: [
      ['Search first', 'Verify by registration number that the vehicle is not already registered.'],
      ['Fill master details', 'Enter firm, car name, RC numbers, purchase date, and value.'],
      ['Add Loan / Insurance (if applicable)', 'Fill optional sections strictly from official documents.'],
      ['Save & verify linked pages', 'Saving generates Vehicle ID (CAR-xxxx) used by EMI, Insurance, Fastag, and Challans.'],
    ],
    result: 'Creates the master vehicle record available across all module dropdowns.',
    next: ['vehicle_emi', 'insurance', 'fastag', 'challans'],
    example: 'New car purchased → save in Purchase Car → CAR-0008 created → link Insurance and Fastag to it.',
    diagram: `flowchart LR
  A["Check RC + Invoice"] --> B["Save Purchase\\nCar Form"]
  B --> C["Vehicle ID Created\\n(CAR-0001)"]
  C --> D["Links EMI / Insurance /\\nFastag / Challan"]`,
  },
  {
    id: 'vehicle_emi',
    title: 'Vehicle on EMI',
    group: 'Vehicle Details',
    path: '/vehicle-emi',
    summary: 'Track each monthly installment (EMI-0001-0001) and send due installments to Payment.',
    when: 'When checking due dates, correcting loan details, or sending the next EMI to Payment.',
    ready: 'Loan statement, lender bank name, monthly EMI amount, and due date.',
    fields: [
      ['Active Pending EMI Tab', 'Displays each loan’s installment-by-installment schedule (EMI #1, #2, #3...).'],
      ['Sent to Payment Tab', 'Installments sent to Payment that are still awaiting paid confirmation.'],
      ['Paid EMI History Tab', 'Installments confirmed as Paid from the Payment sheet.'],
      ['Sheet Columns (EMI On Vehicle)', 'Actual = sent-to-payment timestamp · Emi Paid = filled after payment confirmation · Planned/Delay stay protected.'],
    ],
    steps: [
      ['Open Active Pending EMI', 'Select the right vehicle and loan number (EMI-0001).'],
      ['Check installment schedule', 'Match due date, bank, and monthly amount with the loan statement.'],
      ['Click Pay / Process EMI', 'Confirming queues it on Payment and writes Actual on the matching sheet row.'],
      ['Verify after payment', 'Once Payment is confirmed Paid, paid count increments and the next EMI unlocks.'],
    ],
    result: 'Only that single installment goes to Payment — paid count updates strictly after payment confirmation.',
    next: ['payment', 'report'],
    example: 'EMI-0001-0002 ₹20,000 → Process (Actual saved) → Payment confirmed → Emi Paid filled & EMI #3 unlocked.',
    diagram: `flowchart LR
  A["EMI #1 Due\\n(Active Pending)"] --> B["Complete & Send\\n→ Actual Saved"]
  B --> C["Payment Page\\n(Pending)"]
  C --> D["Confirm Paid\\n→ Emi Paid Filled"]
  D --> E["EMI #2 Unlocked"]`,
  },
  {
    id: 'challans',
    title: 'Challan',
    group: 'Vehicle Details',
    path: '/challans',
    summary: 'Log a traffic challan (CH-0001) → Submit to Payment → updates to Paid once confirmed.',
    when: 'When a traffic challan/notice arrives or a pending challan needs to be sent for payment.',
    ready: 'Challan notice, date, violation reason, driver details, amount, and notice photo/PDF.',
    fields: [
      ['Challan No. (Auto CH-0001)', 'Auto-generated sequential number — do not change manually.'],
      ['Date / Reason / Driver / Authority', 'Copy date, violation reason, driver name/mobile, and issuing authority from the notice.'],
      ['Challan Amount & Copy', 'Enter exact fine amount and attach the notice photo or PDF.'],
      ['Status (Sheet)', 'Pending (saved) → Submit to Payment sets Completed / Done + Actual → Payment confirmation sets Paid.'],
    ],
    steps: [
      ['Add Challan (Pending)', 'Select the vehicle and save notice details — status starts as Pending.'],
      ['Click Submit to Payment', 'Review amount and remarks, then click "Confirm & Send to Payment".'],
      ['Process on Payment page', 'The challan appears in Pending Payment — submit the firm’s Google Form.'],
      ['Verify Paid sync', 'Once confirmed in Sheet, Paid status, date, UTR, and receipt sync back automatically.'],
    ],
    result: 'Saving a challan keeps it Pending. Submitting sends it to Payment; confirmation marks it Paid.',
    next: ['payment', 'report'],
    example: '₹1,500 notice → Add (CH-0001 Pending) → Submit to Payment (Actual saved) → Payment confirmed → Paid.',
    diagram: `flowchart LR
  A["Add Challan\\n(CH-0001 · Pending)"] --> B["Submit to Payment\\n(Status: Done + Actual)"]
  B --> C["Payment Page\\n(Google Form)"]
  C --> D["Confirmed Paid\\n(Receipt + UTR Sync)"]`,
  },
  {
    id: 'fastag',
    title: 'Fastag',
    group: 'Vehicle Details',
    path: '/fastags',
    summary: 'Add Fastag (Expiry Date = Planned) and renew on expiry (Actual + new cycle row).',
    when: 'When adding a new Fastag, updating wallet balance, or renewing an expiring tag.',
    ready: 'Tag ID / RFID EPC number, issuing bank, wallet ID, current balance, and expiry date.',
    fields: [
      ['Tag ID / Bank / Vehicle Class', 'RFID EPC barcode, provider bank (ICICI/SBI/HDFC etc.), and vehicle class (VC4 etc.).'],
      ['Mobile / Wallet ID / Balance', 'OTP-linked mobile number, wallet account ID, and current balance.'],
      ['Low Balance Threshold', 'Alerts trigger when balance drops below this limit (default ₹200).'],
      ['Expiry Date (= Planned)', 'Saved directly into the Sheet’s Planned column.'],
      ['Renew Fastag (= Actual)', 'Saves renewal timestamp in Actual, calculates Delay, and appends a new row with the next Expiry Date.'],
    ],
    steps: [
      ['Click Add Fastag', 'Enter tag details and Expiry Date, then save.'],
      ['Use ₹ for balance updates', 'Quick Balance Update updates only the balance (never fills Actual).'],
      ['Click Renew on expiry', 'Use Due / Expired filter → click Renew → enter New Expiry Date and confirm.'],
      ['Check Renewal History', 'Open View Tag to inspect previous Planned, Actual, and Delay cycles.'],
    ],
    result: 'Sheet A:V columns automatically maintain Planned (Expiry), Actual (Renewal time), and Delay formula.',
    next: ['report'],
    example: 'Expiry 29/12/2027 (= Planned) → Renewed 31/12/2027 (= Actual, Delay +2) → Next Planned 29/12/2028.',
    diagram: `flowchart LR
  A["Add Fastag\\n(Expiry = Planned)"] --> B{"Expiry Reached?"}
  B -- "Balance only" --> Q["₹ Quick Update\\n(Actual stays Blank)"]
  B -- "Renew Tag" --> R["Old Row: Actual Filled\\nNew Row: Next Planned"]`,
  },
  {
    id: 'insurance',
    title: 'Insurance',
    group: 'Insurance & Claims',
    path: '/insurance',
    summary: 'Track OD, TP, and PA cover details, premiums, and renewals for every vehicle.',
    when: 'When adding a policy, checking coverage details, or recording a policy renewal.',
    ready: 'Issued policy schedule, premium breakup, IDV, NCB, and separate TP/PA certificates if any.',
    fields: [
      ['Company & Policy Dates', 'Insurer name and exact start / end dates for each cover (OD / TP / PA).'],
      ['OD / TP / PA Covers', 'Enable Yes only for covers actually included in the policy.'],
      ['IDV, NCB, Add-ons & GST', 'Verify basic premium, rupee NCB discount, add-ons, GST, and final total.'],
      ['Policy Copy', 'Upload the readable PDF or photo of the policy schedule.'],
    ],
    steps: [
      ['Check existing policy', 'Avoid creating duplicate entries if already linked from Purchase Car.'],
      ['Fill cover-wise dates', 'Verify default dates and limits against the document.'],
      ['Use Renew Policy for renewals', 'Enter the new validity period and premium details.'],
      ['Check Dashboard Ring', 'Coverage % and 7-day renewal alerts update automatically.'],
    ],
    result: 'Keeps active coverage and renewal deadlines accurate across all vehicles.',
    next: ['car_repair', 'report'],
    example: 'Basic OD ₹10,000 − NCB ₹2,000 = ₹8,000 (do not subtract NCB again from Net OD).',
    insuranceGuide: true,
    diagram: `flowchart LR
  A["Check Policy PDF"] --> B["Fill OD / TP / PA\\nSeparately"]
  B --> C["Verify GST & Total"]
  C --> D["Save → Dashboard\\nCoverage % Updated"]`,
  },
  {
    id: 'car_repair',
    title: 'Car Repair',
    group: 'Repair & Payment',
    path: '/car-repair',
    summary: 'First entry when sending a vehicle to a garage — creates Repair No. (REP-0001).',
    when: 'When sending a vehicle for servicing, normal repair, or accident repair.',
    ready: 'Vehicle, reason for repair, garage name, person taking the car, and department.',
    fields: [
      ['Car & Repair Type', 'Select the vehicle. Choose Normal Repair for service, or Accident for claim cases.'],
      ['Insurance to be claimed', 'Select Yes only when filing an insurance claim (auto-creates linked claim).'],
      ['Reason / Garage / Person', 'Clearly describe the issue, garage, and staff member taking the car.'],
    ],
    steps: [
      ['Select the right vehicle', 'Confirm registration number to avoid duplicates.'],
      ['Save repair entry', 'System generates a unique Repair No. (REP-xxxx).'],
      ['Follow the next stage', 'Normal → Vendor Offers · Accident + Claim Yes → Accident Claims + Vendor Offers.'],
    ],
    result: 'Links all subsequent Offers, Approvals, Delivery, and Payment to the same REP-xxxx.',
    next: ['vendor_offers', 'accident_claims'],
    example: 'Brake service → Normal Repair → Vendor Offers · Accident claim → Accident + Yes → 4-stage claim.',
    diagram: `flowchart LR
  A["Car Repair\\n(REP-0001)"] --> B{"Accident +\\nClaim = Yes?"}
  B -- No --> C["Vendor Offers"]
  B -- Yes --> D["Accident Claims\\n+ Vendor Offers"]`,
  },
  {
    id: 'accident_claims',
    title: 'Accident / Insurance Claims',
    group: 'Insurance & Claims',
    path: '/accident-claims/claim-of-accident',
    summary: 'Track accident claims cleanly across 4 stages — from incident reporting to bank payout.',
    when: 'When filing and monitoring an insurance claim for an accident repair.',
    ready: 'Repair No., policy details, accident photos, survey ticket/report, and payout proof.',
    fields: [
      ['1. Claim of Accident', 'Accident date/location, driver, policy, estimated amount, FIR, and photos.'],
      ['2. Process of Claim', 'Intimation ticket, surveyor name/mobile, survey date, and report.'],
      ['3. Claim Settlement', 'Insurer’s final approved amount and date (or rejection reason).'],
      ['4. Claim Amount Received', 'Actual received amount, date, mode, UTR, and payment proof.'],
    ],
    steps: [
      ['Complete Stage 1', 'Save incident details, estimate, and photos.'],
      ['Complete Stage 2 (Survey)', 'Record surveyor visit and documentation completion.'],
      ['Complete Stage 3 (Settlement)', 'Enter the actual approved or rejected decision.'],
      ['Confirm Stage 4 (Received)', 'Enter UTR/proof only after funds are actually received (skip if rejected).'],
    ],
    result: 'Approved amount and actual received payout are tracked separately for accurate auditing.',
    next: ['delivery', 'payment', 'report'],
    example: 'Approved ₹40,000, received ₹38,000 → log ₹38,000 in Stage 4 with the deduction reason.',
    diagram: `flowchart LR
  S1["1. Incident\\n& Photos"] --> S2["2. Process\\n& Survey"]
  S2 --> S3{"3. Settlement"}
  S3 -- Approved --> S4["4. Amount\\nReceived (UTR)"]
  S3 -- Rejected --> SR["Rejected\\n(Closed)"]`,
  },
  {
    id: 'vendor_offers',
    title: 'Vendor Offers',
    group: 'Repair & Payment',
    path: '/vendor-offers',
    summary: 'Submit the garage estimate/quotation to send it into the Approvals queue.',
    when: 'When the garage provides a repair quotation and expected completion date.',
    ready: 'Repair No., quotation photo/PDF, repair types, and expected completion date.',
    fields: [
      ['Repair No. & Garage', 'Select the matching pending repair (REP-xxxx).'],
      ['Expected Completion Date', 'Triggers a Dashboard Delivery Reminder 2 days before this date.'],
      ['Types of Repair & Photo', 'Select at least one repair type and attach a readable quotation copy.'],
    ],
    steps: [
      ['Select pending repair', 'Confirm vehicle and garage name.'],
      ['Enter quotation details', 'Fill expected date, repair items, and upload the estimate.'],
      ['Submit offer', 'The quotation appears in Approvals as Pending.'],
    ],
    result: 'Creates an approval request (work is not approved or completed yet).',
    next: ['approvals'],
    example: 'Garage quotes ₹12,000 and 3 days → submit offer → review on Approvals.',
    diagram: `flowchart LR
  A["Pending Repair"] --> B["Upload Quote +\\nExpected Date"]
  B --> C["Submit Offer"]
  C --> D["Approvals Queue\\n(Pending)"]`,
  },
  {
    id: 'approvals',
    title: 'Approvals',
    group: 'Repair & Payment',
    path: '/approvals',
    summary: 'Authorized users approve or reject pending garage quotations.',
    when: 'When a vendor offer is waiting for a decision.',
    ready: 'Submitted quotation copy and repair context.',
    fields: [
      ['Offer Details', 'Vehicle, garage, repair items, quotation photo, and expected completion date.'],
      ['Approve / Reject Decision', 'Approve if accurate; Reject with a clear reason if changes are needed.'],
    ],
    steps: [
      ['Open pending offer', 'Verify quotation copy and Repair No.'],
      ['Record decision', 'Approving unlocks Delivery Of Car for that repair.'],
      ['If rejected', 'Add a clear reason so a revised quotation can be submitted.'],
    ],
    result: 'Approval moves the repair job forward into Delivery Of Car.',
    next: ['delivery', 'vendor_offers'],
    example: 'Quote verified → Approve → record actual return in Delivery Of Car once repaired.',
    diagram: `flowchart LR
  A["Pending Offer"] --> B{"Decision"}
  B -- Approve --> C["Delivery Of Car\\n(Pending)"]
  B -- Reject --> D["Vendor Offers\\n(Revised Quote)"]`,
  },
  {
    id: 'delivery',
    title: 'Delivery Of Car',
    group: 'Repair & Payment',
    path: '/delivery',
    summary: 'Log actual vehicle return date, odometer KM, and final invoice to initiate payment.',
    when: 'When the vehicle has actually returned from the garage after an approved repair.',
    ready: 'Actual return date, KM reading, work summary, and final bill invoice.',
    fields: [
      ['Date Received & KM', 'Record the actual return date (not expected date) and odometer reading.'],
      ['Parts / Service / Total Bill', 'Match final invoice amounts accurately.'],
      ['Final Invoice Copy', 'Upload a clear photo or PDF of the final bill.'],
    ],
    steps: [
      ['Select approved repair', 'Verify Repair No. and vehicle.'],
      ['Fill delivery & final bill', 'Enter return date, KM, work done, and attach the invoice.'],
      ['Confirm & Submit Delivery', 'The bill moves straight into Pending Payment.'],
    ],
    result: 'Completes the delivery record and creates a payment request.',
    next: ['payment'],
    example: 'Car returned on the 12th → submit Delivery + final invoice → bill appears in Payment Pending.',
    diagram: `flowchart LR
  A["Approved Repair"] --> B["Actual Date, KM\\n& Final Invoice"]
  B --> C["Submit Delivery"]
  C --> D["Payment Pending\\n(VPAY-xxxx)"]`,
  },
  {
    id: 'payment',
    title: 'Payment',
    group: 'Repair & Payment',
    path: '/payment',
    summary: 'Process repair bills, submitted EMI installments, and challans from one unified queue.',
    when: 'When paying any pending repair bill, EMI installment, or challan.',
    ready: 'Unique No., Firm Name, beneficiary (garage/bank/authority), and bill amount.',
    fields: [
      ['Vehicle Pay No. (VPAY-xxxx)', 'Unique sequential reference for each payment request.'],
      ['Unique Number / Source', 'REP-xxxx (Repair) · EMI-xxxx-xxxx (EMI) · CH-xxxx (Challan).'],
      ['Firm Payment Form', 'Opens the prefilled Google Payment Form for the selected firm (PMMPL / Refrasynth / RKL / Purab).'],
    ],
    steps: [
      ['Open Pending Payment tab', 'Verify row details, amount, and beneficiary.'],
      ['Click Payment', 'Prefilled Google Form opens in a new tab (Unique No. copies to clipboard).'],
      ['Submit & verify sync', 'After Sheet confirmation, the row moves to Payment History as Paid.'],
    ],
    result: 'Opening the form alone does not mark it Paid — source status updates after Sheet confirmation.',
    next: ['vehicle_emi', 'challans', 'report'],
    example: 'Pending tab → open Firm Payment Form → submit UTR/receipt → confirm Paid in Payment History.',
    diagram: `flowchart LR
  A["Pending Payment\\n(Repair / EMI / Challan)"] --> B["Prefilled Firm\\nGoogle Form"]
  B --> C["Form Submit\\n& Sheet Confirm"]
  C --> D["Payment History\\n(Paid ✓)"]`,
  },
  {
    id: 'report',
    title: 'Car Report',
    group: 'Review & Access',
    path: '/report',
    summary: 'Complete 360° vehicle history — Purchase, EMI, Insurance, Fastag, Challan, Repair, Claims, and Payments.',
    when: 'When reviewing or printing a vehicle’s entire history in one place.',
    ready: 'Vehicle ID or registration number.',
    fields: [
      ['Vehicle Search', 'Select a vehicle by registration number or Vehicle ID.'],
      ['Section Tabs', 'All / Purchase / Insurance / EMI / Repair / Claims / Challan / Fastag / Payments.'],
    ],
    steps: [
      ['Pick the vehicle', 'Search by car name or registration number.'],
      ['Review sections', 'Verify dates, amounts, and attached documents.'],
      ['Fix errors at the source', 'Report is read-only — edit records on their original module page.'],
    ],
    result: 'Provides a clean audit summary and print-ready vehicle report.',
    next: ['dashboard'],
    example: 'Need insurance + repair bills together → open Car Report → choose vehicle → Print.',
    diagram: `flowchart LR
  A["Select Vehicle\\n(CAR-0001)"] --> B["360° Report\\n(All Modules)"]
  B --> C["Review / Print"]`,
  },
  {
    id: 'users',
    title: 'User Management',
    group: 'Review & Access',
    path: '/users',
    adminOnly: true,
    summary: 'Admin-only panel to manage staff accounts and page permissions (None / View / Full).',
    when: 'When creating a staff account, resetting a password, or updating page access.',
    ready: 'Name, email, department, role, and required page permissions.',
    fields: [
      ['Role', 'Staff User = custom page permissions · Super Admin = full access everywhere.'],
      ['Password (Secure)', 'Passwords are never shown in plain text (•••••••• masked). Leave blank on Edit to keep the current password.'],
      ['None / View / Full', 'None = hidden · View = read-only · Full = add/edit/submit access.'],
    ],
    steps: [
      ['Click Add User or Edit', 'Enter name, email, and department.'],
      ['Set password securely', 'Use a strong password (min 6 characters) for new accounts.'],
      ['Review permissions & save', 'Saved securely via server-side Apps Script authentication.'],
    ],
    result: 'User login and permissions update immediately without ever exposing passwords to the browser.',
    next: ['dashboard'],
    example: 'Staff submits repairs but only views payments → Car Repair: Full · Payment: View.',
    diagram: `flowchart LR
  A["Admin: Add / Edit User"] --> B["Role + Permissions\\n(None / View / Full)"]
  B --> C["Server Save\\n(Password Masked)"]
  C --> D["Staff Login\\n(Token Auth)"]`,
  },
];
