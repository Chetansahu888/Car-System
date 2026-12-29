# 📊 Google Sheets Connection Guide — Car Management System

Follow these 4 simple steps to connect your live Google Spreadsheet with the Car Management System.

---

## 🚀 Step 1: Open Google Sheet & Apps Script
1. Open [Google Sheets](https://sheets.new) in your browser (create a new blank spreadsheet).
2. Name it e.g. **"Car Fleet ERP Database"**.
3. In the top menu, click **Extensions** → **Apps Script**.

---

## 📋 Step 2: Paste the Backend Script
1. In the Apps Script editor, open `Code.gs` and delete any placeholder code inside.
2. Copy the complete code from file [`google-apps-script/Code.gs`](file:///c:/Antigravity%20apps/Car%20System/google-apps-script/Code.gs) (or use the **"Copy Apps Script Code"** button in the app's top bar **Google Sheet** dialog).
3. Paste the code into `Code.gs` and click the **💾 Save** icon (Ctrl+S).

---

## 🌐 Step 3: Deploy as Web App
1. At the top right of Apps Script, click the blue **Deploy** button → **New deployment**.
2. Click the ⚙️ icon next to "Select type" and choose **Web app**.
3. Fill in the deployment details:
   - **Description**: `Car Fleet API`
   - **Execute as**: `Me (your-email@gmail.com)`
   - **Who has access**: `Anyone` *(Crucial: Select "Anyone" so the React app can communicate with the Sheet)*.
4. Click **Deploy**.
5. When prompted, click **Authorize access** → select your Google account → click **Advanced** → click **Go to Untitled project (unsafe)** → click **Allow**.
6. Copy the generated **Web app URL** (looks like `https://script.google.com/macros/s/AKfycb.../exec`).

---

## 🔗 Step 4: Connect in the App
You can connect in two easy ways:

### Option A: Direct In-App (No Terminal Restart Needed)
1. Open the app at **http://localhost:5174/**.
2. Click the **"📊 Google Sheet"** button in the top header.
3. Paste your Web App URL into the box.
4. Click **Save & Test**. You will see:
   > 🟢 *Status: Connected to Google Sheet*
5. Click **Sync Sheet** to synchronize all data!

### Option B: Via `.env` File
1. Open [`.env`](file:///c:/Antigravity%20apps/Car%20System/.env) in the project folder.
2. Replace `VITE_SCRIPT_URL` with your URL:
```env
VITE_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
VITE_PAYMENT_FORM_URL=https://docs.google.com/forms/d/YOUR_FORM_ID/viewform
```

---

## 📑 Automatic Sheet Tables Created
The script connects to all sheets dynamically:
1. `FMS` / `Car_Repair`
2. `Purchase Car Details` / `Purchase_Car`
3. `Insurance Of Vehicle` / `Insurance`
4. `If Accident / Insurance Claims`
5. `Vendor_Offers`
6. `Delivery_Planning` / `Delivery_Car`
7. `Payment`
8. `Challan Details`
9. `Fastag Details`
10. `Login Page` (User Accounts & Step-wise Permissions)

---

## 🔐 "Login Page" Sheet Columns Specification
Aapke Google Sheet ke **"Login Page"** tab me ye columns live sync hote hain:

| Col | Header Name | Description | Example Values |
|---|---|---|---|
| A | `Timestamp` | Created time | `9/15/2026 12:00:00` |
| B | `Name` | User ka full name | `Ramesh Sharma` |
| C | `User` | Login email / username | `ramesh@passary.com` |
| D | `Password` | Login password | `pass123` |
| E | `Role` | User role | `Admin` ya `User` |
| F | `Department` | Department name | `Operations`, `Finance`, etc. |
| G | `Dashboard` | Dashboard access | `Full`, `View`, ya `None` |
| H | `Purchase Car` | Purchase Car access | `Full`, `View`, ya `None` |
| I | `Challan` | Challan access | `Full`, `View`, ya `None` |
| J | `Fastag` | Fastag access | `Full`, `View`, ya `None` |
| K | `Insurance` | Insurance access | `Full`, `View`, ya `None` |
| L | `Car Repair` | Car Repair access | `Full`, `View`, ya `None` |
| M | `Accident / Claims` | Claims access | `Full`, `View`, ya `None` |
| N | `Vendor Offers` | Vendor Offers access | `Full`, `View`, ya `None` |
| O | `Approvals` | Approvals access | `Full`, `View`, ya `None` |
| P | `Delivery Of Car` | Delivery access | `Full`, `View`, ya `None` |
| Q | `Payment` | Payment access | `Full`, `View`, ya `None` |

> 💡 **2-Way Sync:**
> - **Sheet -> React:** Google Sheet me user add karein, password badle, ya kisi column me `Full` / `View` / `None` badle, React me bina refresh kiye automatic update ho jayega!
> - **React -> Sheet:** User Management page me user banayein ya edit karein, wo turant Google Sheet me row add/update ho jayegi!



## EMI vehicle linking update

The frontend now sends Vehicle ID with each EMI record. Update the deployed Apps Script with the current google-apps-script/Code.gs, then use Deploy > Manage deployments > Edit > New version > Deploy. Keep the same Web App URL.

On the next EMI save, the script adds a Vehicle ID header to row 6 after the existing columns and stores the vehicle reference on that EMI row. Existing A:L fields and other columns stay in place. Refresh the app and use Sync Sheet after deploying.

Old sheets without Vehicle ID are supported only when there is exactly one unlinked EMI record and one unlinked EMI-enabled vehicle, or a previously known EMI number/registration identifies the record. Ambiguous records are left unlinked. For multiple unlinked loans, add a Vehicle ID column after the existing columns (header row 6), enter each verified vehicle ID on its EMI row, then sync. Never match CAR and EMI numbers by their numeric suffix.

Run npm run test:emi to verify vehicle linking, legacy data, date conversion, zero values, and the save/sync flow without writing live data.


## Monthly EMI completion and payment

Active EMIs contains Active Pending EMI and Sent to Payment sub-tabs. Completing an installment sends it to Payment and writes its original submission timestamp to the matching EMI On Vehicle installment row's Actual column. It does not fill Emi Paid or increase the paid count. Payment confirmation fills Emi Paid and updates paid count and amounts once; the next installment then becomes available. Actual keeps the earlier submission timestamp. Paid EMI History shows confirmed installments, even while the rest of the loan remains active.

Installment references use the loan number plus installment number, for example EMI-0001-0002. The Payment Form receives this reference, the bank and the monthly amount. An administrator can confirm the payment using Update Payment after verifying the transaction.

EMI forms and completion actions are available only in Active EMIs > Active Pending EMI. Due Soon, All EMI Vehicles, Paid EMI History and Fleet Without EMI show details without Add/Edit/Submit actions, including in their details popup. All EMI Vehicles shows paid amounts, remaining balance, installment-based tenure progress and the next unpaid installment date, reconciled with confirmed EMI payments.

Deploy the current Apps Script as a new version before using this shared workflow. The script appends missing Payment columns for sourceType, paymentNo, emiNo, installmentNo, dueDate and related fields while preserving existing columns. Existing repair payments continue to use their repair reference. Payment records are read back during sync, including on another browser.

### Fixing a blank EMI submission Actual

1. Replace the deployed Apps Script source with `google-apps-script/Code.gs`.
2. In Apps Script choose **Deploy → Manage deployments → Edit → New version → Deploy**, keeping the existing Web App URL.
3. Reload the updated app and click **Sync Sheet** on Vehicle on EMI. For a queued EMI with a blank Actual, sync sends `emi_installment_submitted` using the entry's original readyAt / creation timestamp. It never invents a new submission date on each refresh.
4. In **EMI On Vehicle**, find the installment (for example `EMI-0001-0001`). With the screenshot's column layout, Q is Actual, O is Emi Paid, and P/R are Planned/Delay. Actual records sending the installment to Payment. Emi Paid remains empty while Payment Status is Payment Pending. Planned and Delay formulas are preserved.

An unpaid legacy single-row loan can be expanded in place into its installment schedule by the submission handler; additional rows are appended without deleting the original formula row or another loan. A legacy loan already marked paid requires a reviewed schedule correction instead of an automatic rebuild. Existing nonblank Actual values are never overwritten. Since the browser sends Sheet writes with no-cors, receipt of a POST is not proof of a successful script execution; confirm the resulting row after deployment and sync.
