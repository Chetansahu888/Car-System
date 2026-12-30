// Clear, simple Hindi/Hinglish workflow & training data with accurate Mermaid diagrams
// aligned with the current application behavior.

export const workflowRoutes = [
  {
    id: 'new-car',
    emoji: '🚗',
    title: 'नई गाड़ी जोड़ना',
    short: 'Master Entry → Loan / Policy / Tag',
    note: 'सबसे पहले Purchase Car में गाड़ी जोड़ें। वहीं से Vehicle ID (CAR-0001) बनता है जिससे बाकी सारे pages जुड़ते हैं।',
    pages: ['purchase_car', 'vehicle_emi', 'insurance', 'fastag', 'report'],
    mermaid: `flowchart LR
  A["1. Purchase Car\\n(Master CAR-0001)"] --> B{"Loan है?"}
  B -- Yes --> C["Vehicle on EMI\\n(EMI-0001)"]
  B -- No --> D["Insurance\\n(OD / TP / PA)"]
  C --> D
  D --> E["Fastag\\n(Expiry = Planned)"]
  E --> F["Challan\\n(जरूरत पर)"]
  F --> G["Car Report\\n(सब एक जगह)"]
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
    note: 'हर step पर एक ही Repair No. (REP-0001) का ध्यान रखें। Delivery submit होने के बाद ही bill Payment page में जाता है।',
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
    note: 'Car Repair में Accident + Insurance Claim = Yes चुनते ही Claim (CLM-0001) बन जाता है। Garage का काम और Insurance Claim दोनों साथ चलते हैं।',
    pages: ['car_repair', 'accident_claims', 'vendor_offers', 'approvals', 'delivery', 'payment'],
    mermaid: `flowchart TD
  A["Car Repair\\n(Accident + Claim = Yes)"] --> B["Stage 1: Claim of Accident\\n(घटना + Photos)"]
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
    note: 'Payment भेजना (Actual timestamp) और वास्तविक भुगतान पूरा होना (Paid status) दो अलग steps हैं।',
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
    note: 'Fastag add करते ही Expiry Date, Sheet के Planned column में save होती है। Renew करने पर पुरानी row में Actual भरता है और नई expiry से next cycle row बनती है।',
    pages: ['fastag', 'report'],
    mermaid: `flowchart LR
  A["Add Fastag\\n(Expiry Date set)"] --> B["Sheet Row 1:\\nPlanned = Expiry Date\\nActual = Blank"]
  B --> C{"Expiry आने पर\\nRenew Fastag"}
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

export const workflowPages = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    group: 'शुरुआत',
    path: '/',
    summary: 'दिन का काम शुरू करने से पहले देखें कि कौन से काम pending या due हैं।',
    when: 'सुबह काम शुरू करते समय urgent delivery, EMI, insurance expiry, challan और pending payments देखने के लिए।',
    ready: 'सिर्फ login करें — यहाँ नया form नहीं भरना है।',
    fields: [
      ['Top 5 Cards', 'Total Vehicles, Delivery Due (≤ 2 Days), EMI Due (≤ 7 Days), Active Repairs, Payment Pending — किसी भी card पर click करें तो वही page खुलेगा।'],
      ['Charts & Graphs', 'Payment Cashflow (6M/12M), Insurance Coverage Ring %, Repair Workflow Pipeline (4 stages), और Fleet by Firm + Fastag/Challan snapshot।'],
      ['Reminder Boxes', 'Expected Delivery, Insurance Quick Status, और EMI Payment के तुरंत ध्यान देने वाले records।'],
    ],
    steps: [
      ['Needs Attention banners पढ़ें', 'सबसे ऊपर red/amber alerts देखकर urgent काम पहचानें।'],
      ['Card या Chart पर click करें', 'सीधे संबंधित module (Insurance / Delivery / Payment / EMI) खुल जाएगा।'],
      ['काम पूरा होने पर लौटकर जाँचें', 'Entry save होने के बाद Dashboard के counts और graphs update दिखेंगे।'],
    ],
    result: 'तुरंत पता चल जाता है कि आज पहले कौन-सा काम करना है।',
    next: ['purchase_car', 'insurance', 'car_repair'],
    example: 'Dashboard पर "2 Delivery Due" दिखा → Card click करें → Delivery Of Car page खुलेगा।',
    diagram: `flowchart LR
  A["Login"] --> B["Dashboard Alerts\\n& Live Charts"]
  B --> C["Card / Graph Click"]
  C --> D["संबंधित Page खोलें"]`,
  },
  {
    id: 'purchase_car',
    title: 'Purchase Car',
    group: 'गाड़ी की जानकारी',
    path: '/purchase-car',
    summary: 'हर नई गाड़ी की master entry यहीं होती है — इससे Vehicle ID (CAR-0001) बनता है।',
    when: 'नई गाड़ी system में जोड़नी हो या RC / owner / assignee की जानकारी सुधारनी हो।',
    ready: 'Invoice, RC copy, Firm Name, Owner details; अगर Loan या Insurance है तो उसके papers।',
    fields: [
      ['Firm Name / Car Name / Date', 'गाड़ी किस firm की है, model का नाम और खरीद की तारीख।'],
      ['Reg. No. / Chassis / Engine / Fuel', 'RC से मिलाकर सही नंबर भरें (duplicate entry न करें)।'],
      ['Value of Car / RTO Amount', 'Invoice की गाड़ी की कीमत और RTO खर्च अलग-अलग भरें।'],
      ['EMI on Vehicle', 'Loan हो तो Yes चुनें — Bank, Loan Amount, Monthly EMI, Start Date, Tenure भरें।'],
      ['Vehicle Assign To & Owner', 'गाड़ी किस व्यक्ति को दी है और मालिक का नाम/मोबाइल।'],
      ['Insurance & Documents', 'Policy हो तो OD/TP/PA details भरें और RC / Policy copy upload करें।'],
    ],
    steps: [
      ['पहले search करें', 'Registration number से चेक करें कि गाड़ी पहले से added तो नहीं है।'],
      ['Master details भरें', 'Firm, Car Name, RC numbers, Purchase date और Value भरें।'],
      ['Loan / Insurance section (लागू हो तो)', 'जरूरी sections सही document देखकर ही भरें।'],
      ['Save करें और linked pages जाँचें', 'Save होते ही Vehicle ID (CAR-xxxx) बनेगा — उसी से EMI, Insurance, Fastag जुड़ते हैं।'],
    ],
    result: 'गाड़ी का master record तैयार हो जाता है और बाकी सभी modules में dropdown में दिखने लगता है।',
    next: ['vehicle_emi', 'insurance', 'fastag', 'challans'],
    example: 'नई गाड़ी ली → Purchase Car में entry → CAR-0008 बना → अब Insurance और Fastag उसी पर जोड़ें।',
    diagram: `flowchart LR
  A["RC + Invoice देखें"] --> B["Purchase Car Form\\nSave करें"]
  B --> C["Vehicle ID बनेगा\\n(CAR-0001)"]
  C --> D["EMI / Insurance /\\nFastag / Challan लिंक"]`,
  },
  {
    id: 'vehicle_emi',
    title: 'Vehicle on EMI',
    group: 'गाड़ी की जानकारी',
    path: '/vehicle-emi',
    summary: 'हर महीने की installment (EMI-0001-0001) track करें और due होने पर Payment में भेजें।',
    when: 'EMI due date देखने, loan details ठीक करने, या अगली किश्त Payment में भेजने के लिए।',
    ready: 'Loan statement, बैंक का नाम, मासिक EMI रकम और सही due date।',
    fields: [
      ['Active Pending EMI Tab', 'यहाँ हर गाड़ी का installment-wise schedule (EMI #1, #2, #3...) खुलता है।'],
      ['Sent to Payment Tab', 'जिन installments को Payment में भेजा जा चुका है (अभी paid confirm नहीं हुई हैं)।'],
      ['Paid EMI History Tab', 'जो किश्तें Payment sheet से Paid confirm हो चुकी हैं।'],
      ['Sheet Columns (EMI On Vehicle)', 'Actual = Payment भेजने का समय · Emi Paid = Payment confirm होने पर भरता है · Planned/Delay safe रहते हैं।'],
    ],
    steps: [
      ['Active Pending EMI खोलें', 'सही गाड़ी और loan number (EMI-0001) चुनें।'],
      ['Installment schedule जाँचें', 'Due date, बैंक और monthly amount loan statement से मिलाएँ।'],
      ['Pay / Process EMI दबाएँ', 'Confirmation करने पर installment Payment page में चली जाएगी और Sheet के Actual column में समय लग जाएगा।'],
      ['Payment confirm होने पर देखें', 'Payment complete होते ही Paid Count बढ़ता है और अगली किश्त unlock हो जाती है।'],
    ],
    result: 'एक installment Payment queue में जाती है — पूरा loan बंद नहीं होता। Paid count sirf Payment confirm होने पर बढ़ता है।',
    next: ['payment', 'report'],
    example: 'EMI-0001-0002 ₹20,000 → Process किया (Actual भरा) → Payment form confirm हुआ → Emi Paid भरा & EMI #3 खुला।',
    diagram: `flowchart LR
  A["EMI #1 Due\\n(Active Pending)"] --> B["Complete & Send\\n→ Actual भरा"]
  B --> C["Payment Page\\n(Pending)"]
  C --> D["Payment Confirm\\n→ Emi Paid भरा"]
  D --> E["EMI #2 Unlock"]`,
  },
  {
    id: 'challans',
    title: 'Challan',
    group: 'गाड़ी की जानकारी',
    path: '/challans',
    summary: 'Traffic challan (CH-0001) दर्ज करें → Submit to Payment करें → Payment confirm होने पर Paid दिखेगा।',
    when: 'कोई traffic challan/notice आए या pending challan को Payment में भेजना हो।',
    ready: 'Challan notice, तारीख, violation reason, driver का नाम, amount और notice PDF/photo।',
    fields: [
      ['Challan No. (Auto CH-0001)', 'System अपने-आप serial नंबर बनाता है — इसे बदलें नहीं।'],
      ['Date / Reason / Driver / Authority', 'Notice से तारीख, कारण, driver का नाम/मोबाइल और traffic authority भरें।'],
      ['Challan Amount & Copy', 'सही जुर्माना रकम भरें और notice की photo/PDF upload करें।'],
      ['Status (Sheet)', 'Pending (save किया) → Submit to Payment पर Completed / Done + Actual timestamp → Payment confirm पर Paid।'],
    ],
    steps: [
      ['Challan Add करें (Pending)', 'सही गाड़ी चुनकर notice की details save करें — अभी status Pending रहेगा।'],
      ['Submit to Payment करें', 'Review popup में amount और remarks जाँचकर "Confirm & Send to Payment" दबाएँ।'],
      ['Payment page पर process करें', 'Challan अपने-आप Payment tab में जुड़ जाता है। Firm के Google Form से payment पूरा करें।'],
      ['Paid status sync देखें', 'Sheet में payment confirm होते ही Challan पर Paid status, date, UTR और receipt आ जाएगी।'],
    ],
    result: 'Challan save करने से Payment नहीं होता — Submit to Payment करने से Payment queue में जाता है और confirmation पर Paid होता है।',
    next: ['payment', 'report'],
    example: 'Notice ₹1,500 → Add (CH-0001 Pending) → Submit to Payment (Actual भरा) → Payment confirm → Paid।',
    diagram: `flowchart LR
  A["Add Challan\\n(CH-0001 · Pending)"] --> B["Submit to Payment\\n(Status: Done + Actual)"]
  B --> C["Payment Page\\n(Google Form)"]
  C --> D["Confirmed Paid\\n(Receipt + UTR Sync)"]`,
  },
  {
    id: 'fastag',
    title: 'Fastag',
    group: 'गाड़ी की जानकारी',
    path: '/fastags',
    summary: 'Fastag add करें (Expiry Date = Planned) और expiry पर Renew करें (Actual + नई cycle row)।',
    when: 'गाड़ी में नया Fastag जोड़ना हो, balance update करना हो, या expiry पर renew करना हो।',
    ready: 'Tag ID / RFID number, issuing bank, wallet ID, current balance और expiry/validity date।',
    fields: [
      ['Tag ID / Bank / Vehicle Class', 'RFID EPC number, provider bank (ICICI/SBI/HDFC आदि) और class (VC4 आदि)।'],
      ['Mobile / Wallet ID / Balance', 'OTP वाला mobile number, wallet account ID और अभी का सही balance।'],
      ['Low Balance Limit', 'इससे कम balance होने पर alert दिखेगा (default ₹200)।'],
      ['Expiry Date (= Planned)', 'Sheet के Planned column में यही Expiry Date save होती है।'],
      ['Renew Fastag (= Actual)', 'Renew करते ही पुरानी row में Actual timestamp भरता है, Delay calculate होता है और नई expiry के साथ अगली row बनती है।'],
    ],
    steps: [
      ['Add Fastag करें', 'गाड़ी के सामने Add Fastag दबाएँ, details और Expiry Date भरकर save करें।'],
      ['Balance बदलने पर ₹ बटन', 'Quick Balance Update से सिर्फ balance बदलें (इससे Actual नहीं भरेगा)।'],
      ['Expiry पर Renew करें', 'Due / Expired tab देखकर Renew बटन दबाएँ → New Expiry Date डालकर Confirm करें।'],
      ['History चेक करें', 'View Tag popup में पुरानी Planned, Actual और Delay cycle देख सकते हैं।'],
    ],
    result: 'Fastag sheet में A:V columns के साथ Planned (Expiry), Actual (Renewal time), और Delay formula auto-save होता है।',
    next: ['report'],
    example: 'Expiry 29/12/2027 (= Planned) → Renew किया 31/12/2027 (= Actual, Delay +2) → Next Planned 29/12/2028।',
    diagram: `flowchart LR
  A["Add Fastag\\n(Expiry = Planned)"] --> B{"Expiry आई?"}
  B -- "Balance बदलना" --> Q["₹ Quick Update\\n(Actual Blank रहता है)"]
  B -- "Renew करें" --> R["Old Row: Actual भरा\\nNew Row: Next Planned"]`,
  },
  {
    id: 'insurance',
    title: 'Insurance',
    group: 'बीमा और claims',
    path: '/insurance',
    summary: 'OD, TP और PA cover की policy details और renewal track करें।',
    when: 'नई policy जोड़नी हो, policy details देखनी हों, या renewal update करना हो।',
    ready: 'Issued policy schedule, premium breakup, IDV, NCB और अलग TP/PA certificates (अगर हों)।',
    fields: [
      ['Company & Policy Dates', 'Insurer का नाम और हर cover (OD / TP / PA) की अलग start / end date।'],
      ['OD / TP / PA Covers', 'सिर्फ वही cover Yes करें जो policy में सच में लिया गया है।'],
      ['IDV, NCB, Add-ons & GST', 'Basic premium, rupee discount (NCB), add-ons, GST और total bill मिलाएँ।'],
      ['Policy Copy', 'Policy PDF या clear photo upload करें।'],
    ],
    steps: [
      ['Existing policy जाँचें', 'Purchase Car से पहले जुड़ी हो तो duplicate entry न बनाएँ।'],
      ['Cover-wise सही dates भरें', 'Default dates या limits को policy देखकर verify करें।'],
      ['Renewal के लिए Renew Policy चुनें', 'नई validity और premium डालकर save करें।'],
      ['Dashboard Ring चेक करें', 'Coverage % और 7-Day Renewal alerts अपने-आप update होंगे।'],
    ],
    result: 'हर गाड़ी की active coverage और renewal expiry एक जगह track होती है।',
    next: ['car_repair', 'report'],
    example: 'Basic OD ₹10,000 − NCB ₹2,000 = ₹8,000 (Net OD को Basic में डालकर discount दोबारा न घटाएँ)।',
    insuranceGuide: true,
    diagram: `flowchart LR
  A["Policy PDF देखें"] --> B["OD / TP / PA\\nअलग-अलग भरें"]
  B --> C["GST & Total मिलाएँ"]
  C --> D["Save → Dashboard\\nCoverage % Update"]`,
  },
  {
    id: 'car_repair',
    title: 'Car Repair',
    group: 'Repair और payment',
    path: '/car-repair',
    summary: 'गाड़ी garage भेजने की पहली entry — यहीं से Repair No. (REP-0001) बनता है।',
    when: 'किसी गाड़ी को service, normal repair, या accident repair के लिए garage भेजना हो।',
    ready: 'गाड़ी, repair का कारण, garage का नाम, ले जाने वाले व्यक्ति का नाम और department।',
    fields: [
      ['Car & Repair Type', 'सही गाड़ी चुनें। Normal service = Normal Repair · Claim लेना हो तो Accident।'],
      ['Insurance to be claimed', 'सिर्फ Accident claim लेना हो तभी Yes चुनें (तभी Claim entry बनेगी)।'],
      ['Reason / Garage / Person', 'समस्या स्पष्ट लिखें, garage और गाड़ी ले जाने वाले व्यक्ति का नाम भरें।'],
    ],
    steps: [
      ['सही गाड़ी चुनें', 'Registration नंबर मिलाकर duplicate repair से बचें।'],
      ['Repair save करें', 'System नया Repair No. (REP-xxxx) बना देगा।'],
      ['आगे का रास्ता चुनें', 'Normal → Vendor Offers · Accident + Claim Yes → Accident Claims + Vendor Offers दोनों।'],
    ],
    result: 'Repair job शुरू होती है और आगे Offers, Approvals, Delivery, Payment इसी REP-xxxx से जुड़ते हैं।',
    next: ['vendor_offers', 'accident_claims'],
    example: 'Brake service → Normal Repair → Vendor Offers · Accident में claim → Accident + Yes → 4-stage claim शुरू।',
    diagram: `flowchart LR
  A["Car Repair\\n(REP-0001)"] --> B{"Accident +\\nClaim = Yes?"}
  B -- No --> C["Vendor Offers"]
  B -- Yes --> D["Accident Claims\\n+ Vendor Offers"]`,
  },
  {
    id: 'accident_claims',
    title: 'Accident / Insurance Claims',
    group: 'बीमा और claims',
    path: '/accident-claims/claim-of-accident',
    summary: 'Accident claim को 4 साफ stages में track करें — घटना से लेकर bank payout तक।',
    when: 'Accident repair में insurance claim file और track करना हो।',
    ready: 'Repair No., policy, accident details, photos, survey ticket/report और payout proof।',
    fields: [
      ['1. Claim of Accident', 'Accident तारीख/जगह, driver, policy, अनुमानित खर्च, FIR और photos।'],
      ['2. Process of Claim', 'Intimation ticket, surveyor का नाम/मोबाइल, survey तारीख और report।'],
      ['3. Claim Settlement', 'Insurer से final approved amount और तारीख (Rejected हो तो reason)।'],
      ['4. Claim Amount Received', 'असली मिली हुई रकम, तारीख, mode, UTR और payment proof।'],
    ],
    steps: [
      ['Stage 1 पूरा करें', 'घटना details, estimate और documents save करें।'],
      ['Stage 2 (Survey) भरें', 'Surveyor visit और documentation पूरा होने पर complete करें।'],
      ['Stage 3 (Settlement) दर्ज करें', 'Approved या Rejected का वास्तविक निर्णय भरें।'],
      ['Stage 4 (Received) confirm करें', 'पैसा सच में आने पर ही UTR/proof डालें (Rejected claim यहाँ नहीं जाता)।'],
    ],
    result: 'Approval amount और actual received payout अलग-अलग साफ रिकॉर्ड रहते हैं।',
    next: ['delivery', 'payment', 'report'],
    example: 'Approved ₹40,000 लेकिन payout ₹38,000 मिला → Stage 4 में ₹38,000 और deduction कारण लिखें।',
    diagram: `flowchart LR
  S1["1. Incident\\n& Photos"] --> S2["2. Process\\n& Survey"]
  S2 --> S3{"3. Settlement"}
  S3 -- Approved --> S4["4. Amount\\nReceived (UTR)"]
  S3 -- Rejected --> SR["Rejected\\n(Closed)"]`,
  },
  {
    id: 'vendor_offers',
    title: 'Vendor Offers',
    group: 'Repair और payment',
    path: '/vendor-offers',
    summary: 'Garage का estimate / quotation दर्ज करके Approval के लिए भेजें।',
    when: 'Garage ने repair खर्च और वापस देने की expected date बताई हो।',
    ready: 'Repair No., quotation photo/PDF, काम के प्रकार और expected completion date।',
    fields: [
      ['Repair No. & Garage', 'उसी pending repair (REP-xxxx) को चुनें।'],
      ['Expected Completion Date', 'इसी तारीख से 2 दिन पहले Dashboard पर Delivery Reminder आता है।'],
      ['Types of Repair & Photo', 'कम-से-कम एक repair type चुनें और quotation की साफ copy लगाएँ।'],
    ],
    steps: [
      ['Pending repair चुनें', 'गाड़ी और garage मिलाएँ।'],
      ['Quotation details भरें', 'Expected date, repair items और estimate attach करें।'],
      ['Submit करें', 'Offer अब Approvals page में Pending दिखेगा।'],
    ],
    result: 'Offer Approval queue में जाता है (अभी काम approve या complete नहीं हुआ है)।',
    next: ['approvals'],
    example: 'Garage ने ₹12,000 quotation और 3 दिन की date दी → Offer submit → Approvals में review।',
    diagram: `flowchart LR
  A["Pending Repair"] --> B["Quotation + Expected\\nDate Upload"]
  B --> C["Submit Offer"]
  C --> D["Approvals Queue\\n(Pending)"]`,
  },
  {
    id: 'approvals',
    title: 'Approvals',
    group: 'Repair और payment',
    path: '/approvals',
    summary: 'अधिकृत व्यक्ति garage के pending quotation को Approve या Reject करता है।',
    when: 'Vendor Offers में कोई quotation decision के लिए pending हो।',
    ready: 'Submitted quotation और repair की जरूरत।',
    fields: [
      ['Offer Details', 'गाड़ी, garage, काम की list, quotation photo और expected date।'],
      ['Approve / Reject Decision', 'सही लगे तो Approve; बदलाव चाहिए तो Reject + कारण लिखें।'],
    ],
    steps: [
      ['Pending offer खोलें', 'Quotation और Repair No. जाँचें।'],
      ['सही निर्णय चुनें', 'Approve करने पर Delivery Of Car खुलेगा।'],
      ['Rejected होने पर', 'Reason लिखें ताकि नया सही offer लिया जा सके।'],
    ],
    result: 'Approve होने पर गाड़ी repair के बाद Delivery Of Car के लिए ready मानी जाती है।',
    next: ['delivery', 'vendor_offers'],
    example: 'Offer ठीक है → Approve → अब गाड़ी लौटने पर Delivery Of Car भरें।',
    diagram: `flowchart LR
  A["Pending Offer"] --> B{"Decision"}
  B -- Approve --> C["Delivery Of Car\\n(Pending)"]
  B -- Reject --> D["Vendor Offers\\n(Revised Quote)"]`,
  },
  {
    id: 'delivery',
    title: 'Delivery Of Car',
    group: 'Repair और payment',
    path: '/delivery',
    summary: 'गाड़ी वापस मिलने पर actual return date, KM और final invoice दर्ज करें।',
    when: 'Approved repair के बाद गाड़ी सच में garage से वापस आ गई हो।',
    ready: 'Actual return date, odometer KM, काम का विवरण और final bill invoice।',
    fields: [
      ['Date Received & KM', 'असली वापसी की तारीख (expected date नहीं) और odometer reading।'],
      ['Parts / Service / Total Bill', 'Final invoice से amounts मिलाकर सही total भरें।'],
      ['Final Invoice Copy', 'Final bill की readable photo/PDF upload करें।'],
    ],
    steps: [
      ['Approved pending repair चुनें', 'Repair No. और गाड़ी मिलाएँ।'],
      ['Delivery & final bill भरें', 'Date, KM, work done और invoice upload करें।'],
      ['Confirm & Submit Delivery', 'Bill अपने-आप Payment page के Pending tab में चला जाता है।'],
    ],
    result: 'Delivery record पूरा होता है और payment request बन जाती है।',
    next: ['payment'],
    example: 'गाड़ी 12 तारीख को वापस आई → Delivery submit + invoice → Payment pending में bill दिखा।',
    diagram: `flowchart LR
  A["Approved Repair"] --> B["Actual Date, KM\\n& Final Invoice"]
  B --> C["Submit Delivery"]
  C --> D["Payment Pending\\n(VPAY-xxxx)"]`,
  },
  {
    id: 'payment',
    title: 'Payment',
    group: 'Repair और payment',
    path: '/payment',
    summary: 'Repair bills, EMI installments और Challan — तीनों का payment एक ही जगह से।',
    when: 'Pending repair bill, submitted EMI installment, या submitted Challan का भुगतान करना हो।',
    ready: 'Pending row का Unique No., Firm Name, Payment To (garage/bank/authority) और Bill Amount।',
    fields: [
      ['Vehicle Pay No. (VPAY-xxxx)', 'हर payment request का unique serial नंबर।'],
      ['Unique Number / Source', 'REP-xxxx (Repair) · EMI-xxxx-xxxx (EMI) · CH-xxxx (Challan)।'],
      ['Firm Payment Form', 'Firm के हिसाब से (PMMPL / Refrasynth / RKL / Purab) prefilled Google Form खुलता है।'],
    ],
    steps: [
      ['Pending Payment tab खोलें', 'सही row और उसका amount / beneficiary जाँचें।'],
      ['Payment बटन दबाएँ', 'Prefilled Google Form नए tab में खुलेगा (Unique No. clipboard पर copy हो जाता है)।'],
      ['Form submit करें & sync जाँचें', 'Google Sheet में confirmation होने के बाद row Payment History में Paid दिखेगी।'],
    ],
    result: 'Payment sirf form खुलने से complete नहीं होता — Sheet confirmation के बाद ही source module Paid update होता है।',
    next: ['vehicle_emi', 'challans', 'report'],
    example: 'Pending tab → Firm का Payment Form खुला → UTR/receipt submit → History में Paid confirm।',
    diagram: `flowchart LR
  A["Pending Payment\\n(Repair / EMI / Challan)"] --> B["Prefilled Firm\\nGoogle Form"]
  B --> C["Form Submit\\n& Sheet Confirm"]
  C --> D["Payment History\\n(Paid ✓)"]`,
  },
  {
    id: 'report',
    title: 'Car Report',
    group: 'जाँच और access',
    path: '/report',
    summary: 'एक गाड़ी की पूरी 360° history — Purchase, EMI, Insurance, Fastag, Challan, Repair, Claim और Payment।',
    when: 'किसी गाड़ी का पूरा record एक साथ देखना या print करना हो।',
    ready: 'Vehicle ID या Registration number।',
    fields: [
      ['Vehicle Search', 'Registration number या Vehicle ID से गाड़ी चुनें।'],
      ['Section Tabs', 'All / Purchase / Insurance / EMI / Repair / Claims / Challan / Fastag / Payments।'],
    ],
    steps: [
      ['सही गाड़ी चुनें', 'Search box में car name या reg number डालें।'],
      ['सारे sections जाँचें', 'Amount, dates और uploaded documents verify करें।'],
      ['गलती हो तो source page सुधारें', 'Report read-only view है — सुधार हमेशा उस module के page पर करें।'],
    ],
    result: 'गाड़ी का complete audit review और print-ready summary मिल जाता है।',
    next: ['dashboard'],
    example: 'Insurance aur bill ek saath dekhne hon → Car Report खोलें → गाड़ी चुनें → Print करें।',
    diagram: `flowchart LR
  A["Car चुनें\\n(CAR-0001)"] --> B["360° Report\\n(सारे Modules)"]
  B --> C["Review / Print"]`,
  },
  {
    id: 'users',
    title: 'User Management',
    group: 'जाँच और access',
    path: '/users',
    adminOnly: true,
    summary: 'Admin यहाँ staff accounts और page-wise permissions (None / View / Full) manage करते हैं।',
    when: 'नए कर्मचारी का account बनाना हो, password reset करना हो, या access बदलना हो।',
    ready: 'कर्मचारी का नाम, email, department, role और कौन से pages की permission देनी है।',
    fields: [
      ['Role', 'Staff User = page-wise permission · Super Admin = पूरा access।'],
      ['Password (Secure)', 'App में password कभी plain text नहीं दिखता (•••••••• masked)। Edit करते समय blank छोड़ें तो पुराना password safe रहता है।'],
      ['None / View / Full', 'None = बंद · View = सिर्फ देखना · Full = add/edit/submit करना।'],
    ],
    steps: [
      ['Add User या Edit खोलें', 'सही name, email और department भरें।'],
      ['Password सेट करें', 'नए user के लिए min 6 characters का strong password रखें।'],
      ['Permissions review करके Save करें', 'Server-side Apps Script Login Page sheet में सुरक्षित save होता है।'],
    ],
    result: 'User का login और page access तुरंत update हो जाता है (password browser me leak nahi hota)।',
    next: ['dashboard'],
    example: 'Repair entry करनी है, Payment सिर्फ देखना है → Car Repair: Full · Payment: View।',
    diagram: `flowchart LR
  A["Admin: Add / Edit User"] --> B["Role + Permissions\\n(None / View / Full)"]
  B --> C["Server Save\\n(Password Masked)"]
  C --> D["Staff Login\\n(Token Auth)"]`,
  },
];
