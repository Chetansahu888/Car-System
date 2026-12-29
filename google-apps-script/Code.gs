/**
 * =========================================================================
 * UNIVERSAL GOOGLE APPS SCRIPT CONNECTOR
 * FMS Sheet:
 * - Car Repair Form: Writes Columns A:I (1 to 9)
 * - Vendor Offer Form: Writes Col K (Actual 1), Col M (Photo), Col N (Ins),
 *   Col O (Types), Col P (Garage Name), Col Q (Expected Repair Completion Date)
 * - Approval Form: Writes Col S (Actual 2 / Col 19)
 * - Delivery Form: Writes Col V (Actual 3), Col X (Date Received), Col Y (KM),
 *   Col Z (Work Done), Col AA (Parts), Col AB (Service), Col AC (Insurance Claimed),
 *   Col AD (Insurance Amount), Col AE (Bill Amount), Col AF (Bill Image)
 * - Formulas in Col L (Delay 1), Col T (Delay 2), Col W (Delay 3) are 100% PROTECTED!
 * =========================================================================
 * If Accident / Insurance Claims Sheet (Row 6 = headers, Row 7+ = data):
 * - Incident Columns: Writes Columns A:H (1 to 8) — Timestamp, Claim No., Repair No.,
 *   Vehicle ID, Vehicle, Registration No., Reason For Repair, Department
 * - Formulas in Col I (Planned / 9) and Col K (Delay / 11) are 100% PROTECTED!
 * - Col J (Actual / 10) is set to a client-generated timestamp when Process Claim form is submitted
 * - Process Claim Details: Columns L onwards (12 onwards) — Date of Accident, Accident Location,
 *   Time of Accident, Driver Name, Driver Mobile, Policy No., Insurance Company,
 *   Estimated Claim Amount (₹), Type Of Claim, Policy Validity, FIR Required?,
 *   Claim Settlement Mode, Expected Settlement Date, Accident Photos, Police Report, Other Documents
 * =========================================================================
 * Google Drive Folder:
 * https://drive.google.com/drive/folders/1Ggn-bW9osS62VVJa5W8JRlS3rzyQAGEY
 * =========================================================================
 */

const DRIVE_FOLDER_ID = '1Ggn-bW9osS62VVJa5W8JRlS3rzyQAGEY';

function formatCustomTimestamp(d) {
  const date = d || new Date();
  return Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'M/d/yyyy HH:mm:ss');
}

// ─── SMART HEADER DETECTION ───────────────────────────────────────────────────
function findHeaderRowInfo(sheet) {
  const sName = sheet.getName().trim().toLowerCase();

  // FMS sheet explicitly uses Row 6 as the header row
  if (sName === 'fms' || sName === 'car_repair' || sName.includes('repair')) {
    const lastCol = Math.max(sheet.getLastColumn(), 35);
    const r6 = sheet.getRange(6, 1, 1, lastCol).getValues()[0];
    return { headerRowIndex: 6, headers: r6 };
  }

  // "If Accident / Insurance Claims" sheet explicitly uses Row 6 as the header row
  if (sName.includes('accident')) {
    const lastCol = Math.max(sheet.getLastColumn(), 35);
    const r6 = sheet.getRange(6, 1, 1, lastCol).getValues()[0];
    return { headerRowIndex: 6, headers: ensureClaimStage4Headers(sheet, r6) };
  }

  // "EMI On Vehicle" sheet explicitly uses Row 6 as the header row (data starts at Row 7)
  if (sName.includes('emi')) {
    const lastCol = Math.max(sheet.getLastColumn(), 20);
    const r6 = sheet.getRange(6, 1, 1, lastCol).getValues()[0];
    return { headerRowIndex: 6, headers: r6 };
  }

  // "Insurance Renewal" sheet detection
  if (sName.includes('renewal')) {
    const lastCol = Math.max(sheet.getLastColumn(), 55);
    const maxScanRows = Math.min(sheet.getLastRow(), 15);
    for (let r = 1; r <= maxScanRows; r++) {
      const rowVals = sheet.getRange(r, 1, 1, lastCol).getValues()[0];
      const rowStr = rowVals.map(normalizeKey).join(' ');
      if (rowStr.includes('renewalinsuranceid') || rowStr.includes('typeofcover') || (rowStr.includes('timestamp') && rowStr.includes('carname'))) {
        return { headerRowIndex: r, headers: rowVals };
      }
    }
    return { headerRowIndex: 4, headers: sheet.getRange(4, 1, 1, lastCol).getValues()[0] };
  }

  const maxScanRows = Math.min(sheet.getLastRow(), 15);
  if (maxScanRows === 0) return { headerRowIndex: 1, headers: [] };

  const scanRange = sheet.getRange(1, 1, maxScanRows, Math.max(sheet.getLastColumn(), 1)).getValues();
  const knownHeaderKeys = ['timestamp', 'carrepairno', 'vehicleid', 'carname', 'registrationno', 'reasonforrepair', 'garage', 'department', 'user', 'email', 'name', 'password', 'role', 'accessiblesteps', 'dashboard'];

  let bestRowIndex = 1;
  let maxScore = 0;

  for (let r = 0; r < scanRange.length; r++) {
    const row = scanRange[r];
    let score = 0;
    for (let c = 0; c < row.length; c++) {
      const cellVal = normalizeKey(row[c]);
      if (cellVal && knownHeaderKeys.some(k => cellVal.includes(k))) {
        score++;
      }
    }
    if (score > maxScore) {
      maxScore = score;
      bestRowIndex = r + 1;
    }
  }

  if (maxScore === 0) bestRowIndex = 1;
  const rawHeaders = scanRange[bestRowIndex - 1] || [];
  return { headerRowIndex: bestRowIndex, headers: rawHeaders };
}

// ─── GET ENDPOINT ─────────────────────────────────────────────────────────────
function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = e?.parameter?.action || 'get_all';
    const sheetName = e?.parameter?.sheet;

    if (action === 'ping') {
      const sheetsList = ss.getSheets().map(s => s.getName());
      return createJsonResponse({
        status: 'ok',
        message: 'Google Sheet & Google Drive connected successfully!',
        availableSheets: sheetsList,
        spreadsheetName: ss.getName(),
        driveFolderId: DRIVE_FOLDER_ID,
        timestamp: formatCustomTimestamp()
      });
    }

    if (sheetName) {
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) return createJsonResponse({ status: 'error', message: `Sheet "${sheetName}" not found` });
      return createJsonResponse({ status: 'success', sheet: sheetName, data: getSheetDataSmart(sheet) });
    }

    const allData = {};
    ss.getSheets().forEach(sheet => {
      allData[sheet.getName()] = getSheetDataSmart(sheet);
    });
    return createJsonResponse({ status: 'success', data: allData });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: err.toString() });
  }
}

// ─── POST ENDPOINT ────────────────────────────────────────────────────
function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let body = {};
    if (e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }

    const { action, sheetName, data, keyField, keyValue, fileData, filename, mimeType } = body;

    // ─── 0. DIRECT FILE UPLOAD ───
    if (action === 'upload_file') {
      if (!fileData) return createJsonResponse({ status: 'error', message: 'fileData is required' });
      const uploadResult = saveBase64FileToDrive(fileData, filename || 'uploaded_file', mimeType);
      return createJsonResponse(uploadResult);
    }

    if (!sheetName) return createJsonResponse({ status: 'error', message: 'sheetName is required' });

    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      if (sheetName.toLowerCase().includes('renewal')) {
        const found = ss.getSheets().find(s => s.getName().trim().toLowerCase().includes('renewal'));
        if (found) sheet = found;
      } else if ((sheetName.toLowerCase().includes('repair') || sheetName.toLowerCase() === 'fms') && ss.getSheetByName('FMS')) {
        sheet = ss.getSheetByName('FMS');
      } else if (sheetName.toLowerCase().includes('accident')) {
        const found = ss.getSheets().find(s => s.getName().trim().toLowerCase().includes('accident'));
        if (found) sheet = found;
      } else if (sheetName.toLowerCase().includes('insurance')) {
        const found = ss.getSheets().find(s => {
          const n = s.getName().trim().toLowerCase();
          return (n.includes('insurance of vehicle') || n.includes('insurance_of_vehicle') || n === 'insurance') && !n.includes('renewal');
        });
        if (found) sheet = found;
      } else if (sheetName.toLowerCase().includes('emi')) {
        const found = ss.getSheets().find(s => {
          const n = s.getName().trim().toLowerCase();
          return n.includes('emi on vehicle') || n.includes('vehicle on emi') || n.includes('emi');
        });
        if (found) sheet = found;
      } else if (sheetName.toLowerCase().includes('purchase') || sheetName.toLowerCase().includes('car details')) {
        const found = ss.getSheets().find(s => {
          const n = s.getName().trim().toLowerCase();
          return n.includes('purchase car details') || n.includes('purchase car') || n.includes('purchase');
        });
        if (found) sheet = found;
      } else if (sheetName.toLowerCase().includes('login') || sheetName.toLowerCase().includes('user')) {
        const found = ss.getSheets().find(s => {
          const n = s.getName().trim().toLowerCase();
          return n === 'login page' || n === 'login' || n === 'users' || n.includes('login');
        });
        if (found) sheet = found;
      }
      
      if (!sheet) {
        sheet = ss.insertSheet(sheetName);
        if (sheetName.toLowerCase().includes('purchase')) {
          const defaultHeaders = [
            'Timestamp', 'Vehicle ID', 'Firm Name', 'NAME OF CAR / Vehicle', 'DATE OF PURCHASE',
            'MODEL NO', 'COMPANY PURCHASED FROM', 'FUEL TYPE', 'REGISTRATION NO.', 'CHASSIS NO.',
            'ENGINE NO.', 'VALUE OF CAR', 'RTO AMOUNT', 'EMI on Vehicle', 'COMPANY MOBILE NO.',
            'SERVICE PERSON NAME', 'SERVICE PERSON MOBILE NO', 'Name Of The Owner',
            'Vehicle Assign To', 'Employee Id', 'Pollution Date', 'Insurance of Vehicle', 'Copy Of Registration'
          ];
          sheet.appendRow(defaultHeaders);
        } else if (sheetName.toLowerCase().includes('insurance')) {
          const defaultInsuranceHeaders = [
            'Timestamp', 'Date', 'Insurance ID', 'Vehicle ID', 'Car Name', 'Name Of Company',
            'Date Of Insurance', 'Own Damage / Self Accident', 'OD Policy Start Date',
            'OD Policy End Date', 'IDV Value (₹)', 'Own Damage / Basic Premium (₹)',
            'Policy Inclusive of NCB?', 'NCB Discount Amount (₹)', 'Cashless Facility Available?',
            'Add-On Premium (₹)', 'ZD (Zero Depreciation)', 'EP (Engine Protect)',
            'CM (Consumable Expenses)', 'PB (Loss of Personal Belonging)', 'Roadside Assistance (RSA)',
            'KP (Key Protect) ', 'Emergency Transport And Hotel', 'RTI (Return to Invoice)',
            'Third Party (TP) Insurance', 'TP Policy Tenure', 'TP Policy Start Date', 'TP Policy End Date',
            '3rd Party Premium (₹)', 'TP Policy / Certificate No.', 'TPPD Coverage Limit (₹)',
            'Personal Accident (PA) Cover', 'PA Cover Type', 'PA Cover Tenure', 'PA Sum Insured (₹)',
            'PA Premium (₹)', 'PA Start Date', 'PA End Date', 'Nominee Name',
            'Nominee Relationship', 'Tax / GST (18%) Amount (₹)', 'Total Premium Amount (₹)',
            'Copy Of Insurance'
          ];
          sheet.appendRow(defaultInsuranceHeaders);
        } else if (data && typeof data === 'object' && !Array.isArray(data)) {
          sheet.appendRow(Object.keys(data));
        }
      }
    }

    // ─── SPECIAL 0.5: SYNC ALL USERS / INIT LOGIN PAGE ───
    if ((action === 'sync_all_users' || action === 'init_login_sheet') && (sheetName.toLowerCase().includes('login') || sheetName.toLowerCase().includes('user'))) {
      const LOGIN_HEADERS = [
        'Timestamp', 'Name', 'User', 'Password', 'Role', 'Department',
        'Dashboard', 'Purchase Car', 'Vehicle on EMI', 'Challan', 'Fastag', 'Insurance', 'Car Repair',
        'Accident / Claims', 'Vendor Offers', 'Approvals', 'Delivery Of Car', 'Payment', 'Car Report'
      ];
      const userList = Array.isArray(data) ? data : (body.users || (data ? [data] : []));
      sheet.clear();
      sheet.appendRow(LOGIN_HEADERS);
      sheet.getRange(1, 1, 1, LOGIN_HEADERS.length)
        .setFontWeight('bold')
        .setBackground('#059669')
        .setFontColor('#ffffff')
        .setHorizontalAlignment('center');
      sheet.setFrozenRows(1);

      userList.forEach(u => {
        if (!u) return;
        const rowVals = LOGIN_HEADERS.map(h => {
          const v = findValueByHeader(u, h);
          return v !== undefined && v !== null ? v : '';
        });
        sheet.appendRow(rowVals);
      });

      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        sheet.getRange(2, 1, lastRow - 1, LOGIN_HEADERS.length).setFontSize(10).setVerticalAlignment('middle');
      }

      return createJsonResponse({
        status: 'success',
        message: `Login Page sheet populated with ${userList.length} users and all step columns!`,
        headers: LOGIN_HEADERS,
        rowCount: lastRow
      });
    }

    if (sheet.getName().trim().toLowerCase() === 'payment' && (action === 'add' || action === 'update')) {
      ensurePaymentColumns(sheet, data);
    }
    const { headerRowIndex, headers } = findHeaderRowInfo(sheet);
    const processedData = convertAllBase64ToDriveUrls(data) || {};

    if (processedData && typeof processedData === 'object' && !Array.isArray(processedData) && Object.keys(processedData).length > 0) {
      if (!processedData['Timestamp'] && !processedData['timestamp']) {
        processedData['Timestamp'] = formatCustomTimestamp();
      }
    }

    const sName = sheet.getName().trim().toLowerCase();
    const isFMS = (sName === 'fms' || sName === 'car_repair');
    const isAccidentClaims = sName.includes('accident');
    const isEmi = sName.includes('emi');
    const isInsuranceRenewal = sName.includes('renewal');
    const isInsurance = sName.includes('insurance') && !isInsuranceRenewal;

    // ─── SPECIAL 0.8: "EMI On Vehicle" = ONE ROW PER INSTALLMENT ───
    // EMI No per row is unique: <loan>-<installment> (EMI-0001-0001 ... EMI-0001-0048).
    if (isEmi && (action === 'add' || action === 'update' || action === 'insert' || !action)) {
      return createJsonResponse(upsertEmiLoan(sheet, headerRowIndex, headers, processedData));
    }
    if (isEmi && action === 'emi_installment_paid') {
      return createJsonResponse(markEmiInstallmentPaid(sheet, headerRowIndex, headers, processedData));
    }
    if (isEmi && action === 'emi_installment_submitted') {
      return createJsonResponse(markEmiInstallmentSubmitted(sheet, headerRowIndex, headers, processedData));
    }
    if (isEmi && action === 'delete') {
      return createJsonResponse(deleteEmiLoanRows(sheet, headerRowIndex, headers, keyField, keyValue));
    }

    // ─── SPECIAL 1: SUBMIT VENDOR OFFER TO FMS ───
    // Col K: Actual 1 | Col M: Photo | Col N: Insurance | Col O: Types | Col P: Garage Name | Col Q: Expected Date
    // Col L (Delay 1 / Col 12) is NEVER overwritten!
    if (isFMS && (action === 'submit_vendor_offer' || (processedData && (processedData['Photo Of Offer'] !== undefined || processedData['Photo of Offer'] !== undefined || processedData['typesOfRepair'] !== undefined || processedData['Types Of Repair'] !== undefined)))) {
      const allRows = sheet.getDataRange().getValues();
      const repairNoToFind = String(keyValue || processedData['repairNo'] || processedData['Car Repair No.'] || '').trim();
      let targetRowIndex = -1;

      for (let r = headerRowIndex; r < allRows.length; r++) {
        if (String(allRows[r][1]).trim().toLowerCase() === repairNoToFind.toLowerCase()) {
          targetRowIndex = r + 1;
          break;
        }
      }

      if (targetRowIndex !== -1) {
        const actualTimestamp = processedData['Actual 1'] || processedData['actualDate'] || processedData['timestamp'] || formatCustomTimestamp();
        let photoUrl = processedData['Photo Of Offer'] || processedData['Photo of Offer'] || processedData['photoOfOffer'] || '';
        if (typeof photoUrl === 'object' && photoUrl?.url) photoUrl = photoUrl.url;

        let insuranceVal = processedData['Insurance'] || processedData['insurance'] || 'No';
        let typesVal = processedData['Types Of Repair'] || processedData['Types of Repair'] || processedData['typesOfRepair'] || '';
        if (Array.isArray(typesVal)) typesVal = typesVal.join(', ');

        let garageNameVal = processedData['Garage Name'] || processedData['garageName'] || processedData['garage'] || '';
        let expectedDateVal = processedData['Expected Repair Completion Date'] || processedData['Expected Completion Date'] || processedData['expectedCompletionDate'] || processedData['Date of Delivery From Garage'] || '';

        // Dynamic header lookup
        let colActual = -1, colPhoto = -1, colIns = -1, colTypes = -1, colGarage = -1, colExpectedDate = -1;
        for (let i = 0; i < headers.length; i++) {
          const h = normalizeKey(headers[i]);
          if (h === 'actual1' || h === 'actual') colActual = i + 1;
          else if (h === 'photoofoffer' || h === 'photo') colPhoto = i + 1;
          else if (h === 'insurance' && i >= 9 && i < 16) colIns = i + 1;
          else if (h === 'typesofrepair' || h === 'types') colTypes = i + 1;
          else if (h === 'garagename' || (h === 'garage' && i >= 9 && i < 17)) colGarage = i + 1;
          else if (h.includes('expectedrepaircompletion') || h.includes('expectedcompletion') || h.includes('repaircompletion')) {
            colExpectedDate = i + 1;
          }
        }

        // 1. Write Actual 1 (Col K / 11)
        if (colActual > 0) sheet.getRange(targetRowIndex, colActual).setValue(actualTimestamp);
        else sheet.getRange(targetRowIndex, 11).setValue(actualTimestamp);

        // 2. Col L (Delay 1 / 12) is NEVER touched (Formula stays intact!)

        // 3. Write Photo Of Offer (Col M / 13)
        if (colPhoto > 0) sheet.getRange(targetRowIndex, colPhoto).setValue(photoUrl);
        else sheet.getRange(targetRowIndex, 13).setValue(photoUrl);

        // 4. Write Insurance (Col N / 14)
        if (colIns > 0) sheet.getRange(targetRowIndex, colIns).setValue(insuranceVal);
        else sheet.getRange(targetRowIndex, 14).setValue(insuranceVal);

        // 5. Write Types Of Repair (Col O / 15)
        if (colTypes > 0) sheet.getRange(targetRowIndex, colTypes).setValue(typesVal);
        else sheet.getRange(targetRowIndex, 15).setValue(typesVal);

        // 6. Write Garage Name (Col P / 16)
        if (colGarage > 0) sheet.getRange(targetRowIndex, colGarage).setValue(garageNameVal);
        else sheet.getRange(targetRowIndex, 16).setValue(garageNameVal);

        // 7. Write Expected Repair Completion Date (Col Q / 17)
        if (expectedDateVal) {
          if (colExpectedDate > 0) sheet.getRange(targetRowIndex, colExpectedDate).setValue(expectedDateVal);
          else sheet.getRange(targetRowIndex, 17).setValue(expectedDateVal);
        }

        return createJsonResponse({
          status: 'success',
          action: 'vendor_offer_updated',
          row: targetRowIndex,
          actualDate: actualTimestamp,
          expectedCompletionDate: expectedDateVal,
          data: processedData
        });
      }
    }

    // ─── SPECIAL 2: SUBMIT APPROVAL TO FMS ───
    // Col S: Actual 2 (Col 19)
    // Col T (Delay 2 / Col 20) is NEVER overwritten!
    if (isFMS && (action === 'submit_approval' || (action === 'update' && (processedData['Actual 2'] || processedData['actualDate2'] || processedData['approvedAt'])))) {
      const allRows = sheet.getDataRange().getValues();
      const repairNoToFind = String(keyValue || processedData['repairNo'] || processedData['Car Repair No.'] || '').trim();
      let targetRowIndex = -1;

      for (let r = headerRowIndex; r < allRows.length; r++) {
        if (String(allRows[r][1]).trim().toLowerCase() === repairNoToFind.toLowerCase()) {
          targetRowIndex = r + 1;
          break;
        }
      }

      if (targetRowIndex !== -1) {
        const actualTimestamp2 = processedData['Actual 2'] || processedData['approvedAt'] || processedData['actualDate2'] || formatCustomTimestamp();
        
        let colActual2 = -1;
        for (let i = 0; i < headers.length; i++) {
          const h = normalizeKey(headers[i]);
          if (h === 'actual2' || h === 'actualdate2') {
            colActual2 = i + 1;
            break;
          }
        }

        // Write Actual 2 strictly to Col S (Col 19) or found header
        if (colActual2 > 0) sheet.getRange(targetRowIndex, colActual2).setValue(actualTimestamp2);
        else sheet.getRange(targetRowIndex, 19).setValue(actualTimestamp2);

        // Col T (Delay 2 / Col 20) is NEVER touched (Formula stays intact!)

        const approvalStatusCol = headers.findIndex(h => normalizeKey(h) === 'approvalstatus') + 1;
        if (approvalStatusCol > 0) sheet.getRange(targetRowIndex, approvalStatusCol).setValue('Approved');

        return createJsonResponse({
          status: 'success',
          action: 'approval_updated',
          row: targetRowIndex,
          actualDate2: actualTimestamp2,
          data: processedData
        });
      }
    }

    // ─── SPECIAL 2b: REJECT VENDOR OFFER IN FMS ───
    // Writes "Approval Status" / "Rejection Reason" (added at the end of the header row if missing).
    // Actual 2 and every Planned / Delay formula are left untouched.
    if (isFMS && action === 'submit_rejection') {
      const allRows = sheet.getDataRange().getValues();
      const repairNoToFind = String(keyValue || processedData['Car Repair No.'] || '').trim().toLowerCase();
      let targetRowIndex = -1;
      for (let r = headerRowIndex; r < allRows.length; r++) {
        if (String(allRows[r][1]).trim().toLowerCase() === repairNoToFind) { targetRowIndex = r + 1; break; }
      }
      if (targetRowIndex === -1) return createJsonResponse({ status: 'error', message: 'Repair not found in FMS' });
      const statusCol = ensureHeaderColumn(sheet, headerRowIndex, 'Approval Status');
      const reasonCol = ensureHeaderColumn(sheet, headerRowIndex, 'Rejection Reason');
      sheet.getRange(targetRowIndex, statusCol).setValue('Rejected');
      sheet.getRange(targetRowIndex, reasonCol).setValue(processedData['Rejection Reason'] || '');
      return createJsonResponse({ status: 'success', action: 'rejection_recorded', row: targetRowIndex });
    }

    // ─── SPECIAL 3: SUBMIT DELIVERY OF CAR TO FMS ───
    // Col V (22): Actual 3 | Col X (24): Date Received | Col Y (25): KM | Col Z (26): Work Done
    // Col AA (27): Parts | Col AB (28): Service | Col AC (29): Insurance Claimed | Col AD (30): Insurance Amount
    // Col AE (31): Bill Amount | Col AF (32): Bill Image
    // Col W (Delay 3 / Col 23) is NEVER overwritten!
    if (isFMS && (action === 'submit_delivery' || action === 'submit_delivery_of_car')) {
      const allRows = sheet.getDataRange().getValues();
      const repairNoToFind = String(keyValue || processedData['repairNo'] || processedData['Car Repair No.'] || '').trim();
      let targetRowIndex = -1;

      for (let r = headerRowIndex; r < allRows.length; r++) {
        if (String(allRows[r][1]).trim().toLowerCase() === repairNoToFind.toLowerCase()) {
          targetRowIndex = r + 1;
          break;
        }
      }

      if (targetRowIndex !== -1) {
        const actualTimestamp3 = processedData['Actual 3'] || processedData['actualDate3'] || processedData['deliveredAt'] || formatCustomTimestamp();
        const dateReceivedVal = processedData['Date Of Vechile Received Back'] || processedData['Date Of Vehicle Received Back'] || processedData['dateVehicleReceived'] || '';
        const kmVal = processedData['K.M at The Time Of Repair'] || processedData['KM at The Time Of Repair'] || processedData['kmAtTimeOfRepair'] || '';
        const workVal = processedData['Reapir Work Done'] || processedData['Repair Work Done'] || processedData['repairWorkDone'] || '';
        const partsVal = processedData['Parts Amount'] || processedData['partsAmount'] || '';
        const serviceVal = processedData['Service Amount'] || processedData['serviceAmount'] || '';
        const insClaimedVal = processedData['Insurance Claimed (If Any)'] || processedData['Insurance Claimed'] || processedData['insuranceClaimed'] || 'No';
        const insAmtVal = processedData['Insurance Amount ( If Claimed )'] || processedData['Insurance Amount (If Claimed)'] || processedData['insuranceAmount'] || '';
        const billAmtVal = processedData['Bill Amount'] || processedData['billAmount'] || '';
        
        let billImgVal = processedData['Bill Image'] || processedData['billImage'] || '';
        if (typeof billImgVal === 'object' && billImgVal?.url) billImgVal = billImgVal.url;

        // Dynamic header index lookup
        let colActual3 = -1, colDateRec = -1, colKM = -1, colWork = -1, colParts = -1, colService = -1, colInsCl = -1, colInsAmt = -1, colBillAmt = -1, colBillImg = -1;
        for (let i = 0; i < headers.length; i++) {
          const h = normalizeKey(headers[i]);
          if (h === 'actual3' || h === 'actualdate3') colActual3 = i + 1;
          else if (h.includes('vechilereceived') || h.includes('vehiclereceived') || h.includes('datereceived')) colDateRec = i + 1;
          else if (h.includes('kmat') || h.includes('km') || h.includes('odometer')) colKM = i + 1;
          else if (h.includes('workdone') || h.includes('reapirwork') || h.includes('repairwork')) colWork = i + 1;
          else if (h === 'partsamount' || h.includes('parts')) colParts = i + 1;
          else if (h === 'serviceamount' || h.includes('service')) colService = i + 1;
          else if (h.includes('insuranceclaimed')) colInsCl = i + 1;
          else if (h.includes('insuranceamount')) colInsAmt = i + 1;
          else if (h === 'billamount' || h.includes('billamt')) colBillAmt = i + 1;
          else if (h === 'billimage' || h.includes('billphoto') || h.includes('invoice')) colBillImg = i + 1;
        }

        // 1. Write Actual 3 (Col V / Col 22)
        if (colActual3 > 0) sheet.getRange(targetRowIndex, colActual3).setValue(actualTimestamp3);
        else sheet.getRange(targetRowIndex, 22).setValue(actualTimestamp3);

        // 2. Col W (Delay 3 / Col 23) is NEVER touched (Formula stays intact!)

        // 3. Write Date Of Vehicle Received Back (Col X / Col 24)
        if (colDateRec > 0) sheet.getRange(targetRowIndex, colDateRec).setValue(dateReceivedVal);
        else sheet.getRange(targetRowIndex, 24).setValue(dateReceivedVal);

        // 4. Write K.M at The Time Of Repair (Col Y / Col 25)
        if (colKM > 0) sheet.getRange(targetRowIndex, colKM).setValue(kmVal);
        else sheet.getRange(targetRowIndex, 25).setValue(kmVal);

        // 5. Write Repair Work Done (Col Z / Col 26)
        if (colWork > 0) sheet.getRange(targetRowIndex, colWork).setValue(workVal);
        else sheet.getRange(targetRowIndex, 26).setValue(workVal);

        // 6. Write Parts Amount (Col AA / Col 27)
        if (colParts > 0) sheet.getRange(targetRowIndex, colParts).setValue(partsVal);
        else sheet.getRange(targetRowIndex, 27).setValue(partsVal);

        // 7. Write Service Amount (Col AB / Col 28)
        if (colService > 0) sheet.getRange(targetRowIndex, colService).setValue(serviceVal);
        else sheet.getRange(targetRowIndex, 28).setValue(serviceVal);

        // 8. Write Insurance Claimed (Col AC / Col 29)
        if (colInsCl > 0) sheet.getRange(targetRowIndex, colInsCl).setValue(insClaimedVal);
        else sheet.getRange(targetRowIndex, 29).setValue(insClaimedVal);

        // 9. Write Insurance Amount (Col AD / Col 30)
        if (colInsAmt > 0) sheet.getRange(targetRowIndex, colInsAmt).setValue(insAmtVal);
        else sheet.getRange(targetRowIndex, 30).setValue(insAmtVal);

        // 10. Write Bill Amount (Col AE / Col 31)
        if (colBillAmt > 0) sheet.getRange(targetRowIndex, colBillAmt).setValue(billAmtVal);
        else sheet.getRange(targetRowIndex, 31).setValue(billAmtVal);

        // 11. Write Bill Image Drive URL (Col AF / Col 32)
        if (colBillImg > 0) sheet.getRange(targetRowIndex, colBillImg).setValue(billImgVal);
        else sheet.getRange(targetRowIndex, 32).setValue(billImgVal);

        return createJsonResponse({
          status: 'success',
          action: 'delivery_updated',
          row: targetRowIndex,
          actualDate3: actualTimestamp3,
          data: processedData
        });
      }
    }

    // ─── 1. ADD ROW (Car Repair Form: Strictly Columns A to I) ───
    if (action === 'add' || action === 'insert' || !action) {
      let insertRowIndex = headerRowIndex + 1; // Row 7 for FMS

      const lastRow = Math.max(sheet.getLastRow(), headerRowIndex);
      if (lastRow > headerRowIndex) {
        const checkRange = sheet.getRange(headerRowIndex + 1, 1, lastRow - headerRowIndex, Math.min(sheet.getLastColumn(), 2)).getValues();
        let foundEmpty = false;
        for (let i = 0; i < checkRange.length; i++) {
          const c1 = String(checkRange[i][0] || '').trim();
          const c2 = String(checkRange[i][1] || '').trim();
          if (c1 === '' && c2 === '') {
            insertRowIndex = headerRowIndex + 1 + i;
            foundEmpty = true;
            break;
          }
        }
        if (!foundEmpty) {
          insertRowIndex = lastRow + 1;
        }
      } else {
        insertRowIndex = headerRowIndex + 1; // Row 7
      }

      if (isFMS) {
        // 🔒 STRICTLY WRITE ONLY COLUMNS A TO I (1 to 9). COLUMNS J:ZZ WILL NEVER BE TOUCHED!
        const fms9Values = [
          findValueByHeader(processedData, 'Timestamp') || formatCustomTimestamp(),
          findValueByHeader(processedData, 'Car Repair No.') || '',
          findValueByHeader(processedData, 'Vehicle ID') || '',
          findValueByHeader(processedData, 'Car Name') || '',
          findValueByHeader(processedData, 'Reason For Repair') || '',
          findValueByHeader(processedData, 'Which Garage Is It Going For Repair') || '',
          findValueByHeader(processedData, 'Who Is Taking The Car') || '',
          findValueByHeader(processedData, 'Insurance to be claimed') || '',
          findValueByHeader(processedData, 'Department') || ''
        ];
        sheet.getRange(insertRowIndex, 1, 1, 9).setValues([fms9Values]);
        return createJsonResponse({ status: 'success', action: 'added', row: insertRowIndex, data: processedData });
      } else if (isAccidentClaims) {
        // 🔒 Accident/Insurance Claims (Layout matching Google Sheet Row 6):
        // - Incident Columns A:H (1 to 8): Timestamp, Claim No., Repair No., Vehicle ID, Vehicle, Registration No., Reason For Repair, Department
        // - Col I (Planned / 9) & Col K (Delay / 11): hold formulas and are 100% PROTECTED!
        // - Col J (Actual / 10): client generated timestamp on claim submission
        // - Process Claim Details: Columns L onwards (12 onwards): Date of Accident, Accident Location, Time of Accident, Driver Name, Driver Mobile, Policy No., Insurance Company, etc.
        const claim8Values = [
          findValueByHeader(processedData, 'Timestamp') || formatCustomTimestamp(),
          findValueByHeader(processedData, 'Claim No.') || '',
          findValueByHeader(processedData, 'Repair No.') || '',
          findValueByHeader(processedData, 'Vehicle ID') || '',
          findValueByHeader(processedData, 'Vehicle') || findValueByHeader(processedData, 'Car Name') || '',
          findValueByHeader(processedData, 'Registration No.') || '',
          findValueByHeader(processedData, 'Reason For Repair') || findValueByHeader(processedData, 'accidentReason') || '',
          findValueByHeader(processedData, 'Department') || findValueByHeader(processedData, 'Departmen') || ''
        ];
        sheet.getRange(insertRowIndex, 1, 1, 8).setValues([claim8Values]);

        // Col J (Actual / Col 10): only write when explicitly provided
        const actualVal = findValueByHeader(processedData, 'Actual');
        if (actualVal) {
          sheet.getRange(insertRowIndex, 10).setValue(actualVal);
        }

        // Process Claim Details columns (Columns 12 onwards: L, M, N, O, P, Q, R, S, T, U, V, W, X, Y, Z, AA...)
        for (let c = 12; c <= headers.length; c++) {
          const headerName = headers[c - 1];
          if (!headerName) continue;
          const normH = normalizeKey(headerName);

          // 🔒 100% PROTECTED: NEVER OVERWRITE ANY PLANNED OR DELAY COLUMNS!
          if (normH.indexOf('planned') !== -1 || normH.indexOf('delay') !== -1) continue;

          // For Actual columns (Actual 1, Actual 2, etc.): only write when explicitly sent by client
          if (normH === 'actual' || normH === 'actual1' || normH === 'actual2' || normH === 'actual3') {
            const actVal = findValueByHeader(processedData, headerName);
            if (actVal) sheet.getRange(insertRowIndex, c).setValue(actVal);
            continue;
          }

          const val = findValueByHeader(processedData, headerName);
          if (val !== undefined && val !== null && val !== '') {
            sheet.getRange(insertRowIndex, c).setValue(formatValueForSheet(val));
          }
        }

        return createJsonResponse({ status: 'success', action: 'added', row: insertRowIndex, data: processedData });
      } else if (isInsuranceRenewal) {
        // 🔒 "Insurance Renewal" Sheet — 49 Column Layout with Type Of Cover and Policy End Date
        // 🔒 Can accept a single row object OR an array of row objects (one row per renewed cover with same Renewal ID)
        // 🔒 PROTECTED FORMULAS: Col 11 (Col K / Planned) and Col 13 (Col M / Delay) hold sheet formulas and are NEVER overwritten!
        // 🔒 Col 12 (Col L / Actual) receives the submission timestamp from React.
        // 🔒 Col 10 (Col J / Policy End Date) holds the previous policy cover's end date.
        const rowsToAdd = Array.isArray(processedData) ? processedData : [processedData];
        let baseReinsId = findValueByHeader(rowsToAdd[0], 'Renewal Insurance ID') || rowsToAdd[0]['renewalId'] || '';
        if (!baseReinsId) {
          baseReinsId = generateNextRenewalId(sheet, headerRowIndex);
        }

        const insertedRows = [];
        for (let rIdx = 0; rIdx < rowsToAdd.length; rIdx++) {
          const rowData = rowsToAdd[rIdx];
          const currentRowIndex = insertRowIndex + rIdx;
          const reinsId = rowData['Renewal Insurance ID'] || rowData['renewalId'] || baseReinsId;

          // 1. Write Columns 1 to 10 (A to J): Timestamps, Renewal Insurance ID, Vehicle ID, Insurance ID, Car Name, Reg. No., Insurance Company, Insurance Agent / Broker, Type Of Cover, Policy End Date
          const block10Values = [
            findValueByHeader(rowData, 'Timestamps') || findValueByHeader(rowData, 'Timestamp') || formatCustomTimestamp(),
            reinsId,
            findValueByHeader(rowData, 'Vehicle ID') || '',
            findValueByHeader(rowData, 'Insurance ID') || '',
            findValueByHeader(rowData, 'Car Name') || '',
            findValueByHeader(rowData, 'Reg. No.') || findValueByHeader(rowData, 'Registration No.') || '',
            findValueByHeader(rowData, 'Insurance Company') || '',
            findValueByHeader(rowData, 'Insurance Agent / Broker') || '',
            findValueByHeader(rowData, 'Type Of Cover') || '',
            findValueByHeader(rowData, 'Policy End Date') || ''
          ];
          sheet.getRange(currentRowIndex, 1, 1, 10).setValues([block10Values]);

          // 🔒 2. Col 11 (Col K / Planned): 100% PROTECTED! (DO NOT TOUCH - Sheet formula preserved)

          // 3. Col 12 (Col L / Actual): Write actual renewal timestamp from React
          const actualVal = findValueByHeader(rowData, 'Actual') || formatCustomTimestamp();
          sheet.getRange(currentRowIndex, 12).setValue(actualVal);

          // 🔒 4. Col 13 (Col M / Delay): 100% PROTECTED! (DO NOT TOUCH - Sheet formula preserved)

          // 5. Columns 14 onwards (Col N onwards): OD, TP, PA groups
          for (let c = 14; c <= headers.length; c++) {
            const h = headers[c - 1];
            if (!h) continue;
            const normH = normalizeKey(h);

            // Never touch any planned or delay columns
            if (normH.indexOf('planned') !== -1 || normH.indexOf('delay') !== -1) continue;

            // Distinguish the 3 pairs of Tax and Total Premium columns based on column position (0-indexed: c - 1)
            // OD Tax & Total: around col index 29 & 30 (Columns AD & AE / 30 & 31)
            if (c >= 29 && c <= 32) {
              if (normH.includes('tax') || normH.includes('gst')) {
                const v = rowData['odTaxAmount'] !== undefined && rowData['odTaxAmount'] !== '' ? rowData['odTaxAmount'] : findValueByHeader(rowData, h);
                if (v !== undefined && v !== null && v !== '') sheet.getRange(currentRowIndex, c).setValue(formatValueForSheet(v));
                continue;
              }
              if (normH.includes('totalpremium')) {
                const v = rowData['odTotalAmount'] !== undefined && rowData['odTotalAmount'] !== '' ? rowData['odTotalAmount'] : findValueByHeader(rowData, h);
                if (v !== undefined && v !== null && v !== '') sheet.getRange(currentRowIndex, c).setValue(formatValueForSheet(v));
                continue;
              }
            }
            // TP Tax & Total: around col index 37 & 38 (Columns AL & AM / 38 & 39)
            if (c >= 37 && c <= 40) {
              if (normH.includes('tax') || normH.includes('gst')) {
                const v = rowData['tpTaxAmount'] !== undefined && rowData['tpTaxAmount'] !== '' ? rowData['tpTaxAmount'] : findValueByHeader(rowData, h);
                if (v !== undefined && v !== null && v !== '') sheet.getRange(currentRowIndex, c).setValue(formatValueForSheet(v));
                continue;
              }
              if (normH.includes('totalpremium')) {
                const v = rowData['tpTotalAmount'] !== undefined && rowData['tpTotalAmount'] !== '' ? rowData['tpTotalAmount'] : findValueByHeader(rowData, h);
                if (v !== undefined && v !== null && v !== '') sheet.getRange(currentRowIndex, c).setValue(formatValueForSheet(v));
                continue;
              }
            }
            // PA Tax & Total: around col index 47 & 48 (Columns AV & AW / 48 & 49)
            if (c >= 47 && c <= 50) {
              if (normH.includes('tax') || normH.includes('gst')) {
                const v = rowData['paTaxAmount'] !== undefined && rowData['paTaxAmount'] !== '' ? rowData['paTaxAmount'] : findValueByHeader(rowData, h);
                if (v !== undefined && v !== null && v !== '') sheet.getRange(currentRowIndex, c).setValue(formatValueForSheet(v));
                continue;
              }
              if (normH.includes('totalpremium')) {
                const v = rowData['paTotalAmount'] !== undefined && rowData['paTotalAmount'] !== '' ? rowData['paTotalAmount'] : findValueByHeader(rowData, h);
                if (v !== undefined && v !== null && v !== '') sheet.getRange(currentRowIndex, c).setValue(formatValueForSheet(v));
                continue;
              }
            }

            const val = findValueByHeader(rowData, h);
            if (val !== undefined && val !== null && val !== '') {
              sheet.getRange(currentRowIndex, c).setValue(formatValueForSheet(val));
            }
          }
          insertedRows.push(currentRowIndex);
        }

        return createJsonResponse({ status: 'success', action: 'added', rows: insertedRows, renewalId: baseReinsId, count: rowsToAdd.length });
      } else if (isInsurance) {
        let insIdVal = findValueByHeader(processedData, 'Insurance ID') || processedData['insuranceId'] || '';
        if (!insIdVal) {
          insIdVal = generateNextInsuranceId(sheet, headerRowIndex);
          processedData['Insurance ID'] = insIdVal;
          processedData['insuranceId'] = insIdVal;
        }
        const rowValues = mapDataToHeaders(processedData, headers, sheet);
        sheet.getRange(insertRowIndex, 1, 1, rowValues.length).setValues([rowValues]);
        return createJsonResponse({ status: 'success', action: 'added', row: insertRowIndex, insuranceId: insIdVal, data: processedData });
      } else {
        const rowValues = mapDataToHeaders(processedData, headers, sheet);
        sheet.getRange(insertRowIndex, 1, 1, rowValues.length).setValues([rowValues]);
        return createJsonResponse({ status: 'success', action: 'added', row: insertRowIndex, data: processedData });
      }
    }

    // ─── 2. UPDATE ROW ───
    if (action === 'update') {
      const allRows = sheet.getDataRange().getValues();
      let headerColIndex = -1;

      for (let i = 0; i < headers.length; i++) {
        const normH = normalizeKey(headers[i]);
        const normK = normalizeKey(keyField);
        if (normH === normK || ((normK === 'user' || normK === 'email') && (normH === 'user' || normH === 'email' || normH === 'useremail' || normH === 'username'))) {
          headerColIndex = i;
          break;
        }
      }

      let targetRowIndex = -1;
      if (headerColIndex !== -1) {
        for (let r = headerRowIndex; r < allRows.length; r++) {
          if (String(allRows[r][headerColIndex]).trim().toLowerCase() === String(keyValue).trim().toLowerCase()) {
            targetRowIndex = r + 1;
            break;
          }
        }
      }

      // If not found and it's insurance, search flexibly by Insurance ID, Vehicle ID, or Car Name
      if (targetRowIndex === -1 && isInsurance) {
        const vidToFind = normalizeKey(processedData['Vehicle ID'] || processedData['vehicleId'] || '');
        const insIdToFind = normalizeKey(processedData['Insurance ID'] || processedData['insuranceId'] || '');
        const carNameToFind = normalizeKey(processedData['Car Name'] || processedData['carName'] || '');
        let vidCol = -1, insCol = -1, carCol = -1;
        for (let i = 0; i < headers.length; i++) {
          const nh = normalizeKey(headers[i]);
          if (nh === 'vehicleid') vidCol = i;
          else if (nh === 'insuranceid') insCol = i;
          else if (nh === 'carname' || nh === 'vehicle') carCol = i;
        }
        for (let r = headerRowIndex; r < allRows.length; r++) {
          const rowVid = vidCol !== -1 ? normalizeKey(allRows[r][vidCol]) : '';
          const rowInsId = insCol !== -1 ? normalizeKey(allRows[r][insCol]) : '';
          const rowCar = carCol !== -1 ? normalizeKey(allRows[r][carCol]) : '';
          if ((insIdToFind && rowInsId === insIdToFind) || (vidToFind && rowVid === vidToFind) || (carNameToFind && rowCar === carNameToFind)) {
            targetRowIndex = r + 1;
            break;
          }
        }
      }

      if (targetRowIndex === -1) {
        return doPost({ ...e, postData: { contents: JSON.stringify({ ...body, action: 'add' }) } });
      }

      if (isFMS) {
        // 🔒 UPDATE STRICTLY COLUMNS A TO I (1 to 9). NEVER TOUCH J:ZZ!
        const existingRowData = allRows[targetRowIndex - 1];
        const fms9Values = [
          findValueByHeader(processedData, 'Timestamp') || existingRowData[0] || formatCustomTimestamp(),
          findValueByHeader(processedData, 'Car Repair No.') || existingRowData[1] || '',
          findValueByHeader(processedData, 'Vehicle ID') || existingRowData[2] || '',
          findValueByHeader(processedData, 'Car Name') || existingRowData[3] || '',
          findValueByHeader(processedData, 'Reason For Repair') || existingRowData[4] || '',
          findValueByHeader(processedData, 'Which Garage Is It Going For Repair') || existingRowData[5] || '',
          findValueByHeader(processedData, 'Who Is Taking The Car') || existingRowData[6] || '',
          findValueByHeader(processedData, 'Insurance to be claimed') || existingRowData[7] || '',
          findValueByHeader(processedData, 'Department') || existingRowData[8] || ''
        ];
        sheet.getRange(targetRowIndex, 1, 1, 9).setValues([fms9Values]);
        return createJsonResponse({ status: 'success', action: 'updated', row: targetRowIndex, data: processedData });
      } else if (isAccidentClaims) {
        // 🔒 Accident/Insurance Claims:
        // - Incident Columns A:H (1 to 8): Timestamp, Claim No., Repair No., Vehicle ID, Vehicle, Registration No., Reason For Repair, Department
        // - Col I (Planned / 9) & Col K (Delay / 11): hold formulas and are 100% PROTECTED!
        // - Col J (Actual / 10): write client generated timestamp when process claim is submitted
        // - Process Claim Details: Col 12 onwards (L onwards) dynamically matched by headers
        const existingRowData = allRows[targetRowIndex - 1];
        const claim8Values = [
          findValueByHeader(processedData, 'Timestamp') || existingRowData[0] || formatCustomTimestamp(),
          findValueByHeader(processedData, 'Claim No.') || existingRowData[1] || '',
          findValueByHeader(processedData, 'Repair No.') || existingRowData[2] || '',
          findValueByHeader(processedData, 'Vehicle ID') || existingRowData[3] || '',
          findValueByHeader(processedData, 'Vehicle') || findValueByHeader(processedData, 'Car Name') || existingRowData[4] || '',
          findValueByHeader(processedData, 'Registration No.') || existingRowData[5] || '',
          findValueByHeader(processedData, 'Reason For Repair') || findValueByHeader(processedData, 'accidentReason') || existingRowData[6] || '',
          findValueByHeader(processedData, 'Department') || findValueByHeader(processedData, 'Departmen') || existingRowData[7] || ''
        ];
        sheet.getRange(targetRowIndex, 1, 1, 8).setValues([claim8Values]);

        // Col J (Actual / Col 10): only overwrite when the client explicitly sends an Actual value
        const actualVal = findValueByHeader(processedData, 'Actual');
        if (actualVal) sheet.getRange(targetRowIndex, 10).setValue(actualVal);

        // Process Claim Details columns (Columns 12 onwards: L, M, N, O, P, Q, R, S, T, U, V, W, X, Y, Z, AA...)
        for (let c = 12; c <= headers.length; c++) {
          const headerName = headers[c - 1];
          if (!headerName) continue;
          const normH = normalizeKey(headerName);

          // 🔒 100% PROTECTED: NEVER OVERWRITE ANY PLANNED OR DELAY COLUMNS!
          // This includes Planned, Planned 1, Planned 2, Delay, Delay 1, Delay 2, etc. Formulas must remain untouched!
          if (normH.indexOf('planned') !== -1 || normH.indexOf('delay') !== -1) continue;

          // For Actual columns (Actual 1, Actual 2, etc.): only write when explicitly sent by client
          if (normH === 'actual' || normH === 'actual1' || normH === 'actual2' || normH === 'actual3') {
            const actVal = findValueByHeader(processedData, headerName);
            if (actVal) sheet.getRange(targetRowIndex, c).setValue(actVal);
            continue;
          }

          const val = findValueByHeader(processedData, headerName);
          if (val !== undefined && val !== null) {
            sheet.getRange(targetRowIndex, c).setValue(formatValueForSheet(val));
          }
        }

        return createJsonResponse({ status: 'success', action: 'updated', row: targetRowIndex, data: processedData });
      } else {
        const existingRowData = allRows[targetRowIndex - 1];
        const updatedRowData = headers.map((header, colIdx) => {
          const val = findValueByHeader(processedData, header);
          return (val !== undefined && val !== null && val !== '') ? formatValueForSheet(val) : existingRowData[colIdx];
        });
        sheet.getRange(targetRowIndex, 1, 1, headers.length).setValues([updatedRowData]);
        return createJsonResponse({ status: 'success', action: 'updated', row: targetRowIndex, data: processedData });
      }
    }

    // ─── 3. DELETE ROW ───
    if (action === 'delete') {
      const allRows = sheet.getDataRange().getValues();
      let headerColIndex = -1;

      for (let i = 0; i < headers.length; i++) {
        const normH = normalizeKey(headers[i]);
        const normK = normalizeKey(keyField);
        if (normH === normK || ((normK === 'user' || normK === 'email') && (normH === 'user' || normH === 'email' || normH === 'useremail' || normH === 'username'))) {
          headerColIndex = i;
          break;
        }
      }

      if (headerColIndex !== -1) {
        for (let r = headerRowIndex; r < allRows.length; r++) {
          if (String(allRows[r][headerColIndex]).trim().toLowerCase() === String(keyValue).trim().toLowerCase()) {
            if (isFMS || isAccidentClaims) {
              // Clear the data but keep the row's Planned / Delay formulas, so a new entry that
              // reuses this empty row still gets its Planned dates.
              clearRowKeepingFormulas(sheet, r + 1, headers);
            } else {
              sheet.deleteRow(r + 1);
            }
            return createJsonResponse({ status: 'success', action: 'deleted', row: r + 1 });
          }
        }
      }
      return createJsonResponse({ status: 'error', message: 'Record not found' });
    }

    return createJsonResponse({ status: 'error', message: `Unknown action: ${action}` });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: err.toString() });
  }
}

// ─── GOOGLE DRIVE UPLOADER ────────────────────────────────────────────────────
function saveBase64FileToDrive(base64String, filename, mimeType) {
  try {
    let folder;
    try {
      folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
    } catch (e) {
      folder = DriveApp.getRootFolder();
    }

    let cleanBase64 = base64String;
    let detectedMime = mimeType || 'application/octet-stream';

    if (base64String.indexOf(';base64,') !== -1) {
      const parts = base64String.split(';base64,');
      detectedMime = parts[0].replace('data:', '') || detectedMime;
      cleanBase64 = parts[1];
    }

    let safeName = (filename || 'document_' + Date.now()).replace(/[^a-zA-Z0-9._-]/g, '_');
    if ((detectedMime === 'application/pdf' || detectedMime.includes('pdf')) && !safeName.toLowerCase().endsWith('.pdf')) {
      safeName += '.pdf';
    } else if (detectedMime.includes('png') && !safeName.toLowerCase().endsWith('.png')) {
      safeName += '.png';
    } else if ((detectedMime.includes('jpeg') || detectedMime.includes('jpg')) && !safeName.toLowerCase().endsWith('.jpg') && !safeName.toLowerCase().endsWith('.jpeg')) {
      safeName += '.jpg';
    }

    const decodedBytes = Utilities.base64Decode(cleanBase64);
    const blob = Utilities.newBlob(decodedBytes, detectedMime, safeName);
    const file = folder.createFile(blob);

    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) {}

    return {
      status: 'success',
      url: file.getUrl(),
      fileId: file.getId(),
      filename: safeName
    };
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}

function convertAllBase64ToDriveUrls(dataObj) {
  if (!dataObj || typeof dataObj !== 'object') return dataObj;
  if (Array.isArray(dataObj)) {
    return dataObj.map(convertAllBase64ToDriveUrls);
  }
  const result = { ...dataObj };

  for (const [key, val] of Object.entries(result)) {
    if (typeof val === 'string' && val.startsWith('data:')) {
      const fieldNameClean = key.replace(/[^a-zA-Z0-9]/g, '_');
      let mime = 'image/png';
      let ext = '.png';
      if (val.includes('data:application/pdf') || key.toLowerCase().includes('pdf') || key.toLowerCase().includes('insurance')) {
        mime = 'application/pdf';
        ext = '.pdf';
      } else if (val.includes('data:image/jpeg') || val.includes('data:image/jpg')) {
        mime = 'image/jpeg';
        ext = '.jpg';
      }
      const upload = saveBase64FileToDrive(val, fieldNameClean + '_' + Date.now() + ext, mime);
      if (upload.status === 'success') {
        result[key] = upload.url;
      }
    } else if (val && typeof val === 'object' && val.url) {
      if (typeof val.url === 'string' && val.url.startsWith('data:')) {
        let mime = val.type;
        let name = val.name || key + '_' + Date.now();
        if (val.url.includes('data:application/pdf') || (val.type && val.type.includes('pdf')) || key.toLowerCase().includes('insurance')) {
          mime = mime || 'application/pdf';
          if (!name.toLowerCase().endsWith('.pdf')) name += '.pdf';
        }
        const upload = saveBase64FileToDrive(val.url, name, mime);
        if (upload.status === 'success') {
          result[key] = upload.url;
        }
      } else {
        result[key] = val.url;
      }
    }
  }
  return result;
}

function ensurePaymentColumns(sheet, data) {
  if (!data || Array.isArray(data)) return;
  const info = findHeaderRowInfo(sheet);
  const headers = info.headers.slice();
  let column = sheet.getLastColumn();
  Object.keys(data).filter(key => key !== '_row').forEach(key => {
    if (headers.some(header => normalizeKey(header) === normalizeKey(key))) return;
    column++;
    if (column > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), column - sheet.getMaxColumns());
    sheet.getRange(info.headerRowIndex, column).setValue(key);
    headers.push(key);
  });
}

// Clears every cell in a row except formulas and Planned / Delay columns.
function clearRowKeepingFormulas(sheet, rowIndex, headers) {
  const lastCol = sheet.getLastColumn();
  const formulas = sheet.getRange(rowIndex, 1, 1, lastCol).getFormulas()[0];
  for (let c = 0; c < lastCol; c++) {
    const h = normalizeKey(headers[c] || '');
    if (formulas[c] || h.indexOf('planned') !== -1 || h.indexOf('delay') !== -1) continue;
    sheet.getRange(rowIndex, c + 1).clearContent();
  }
}

// Returns the 1-based column of a header, appending it after the last column when it does not exist yet.
function ensureHeaderColumn(sheet, headerRowIndex, name) {
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(headerRowIndex, 1, 1, lastCol).getValues()[0];
  const found = headers.findIndex(h => normalizeKey(h) === normalizeKey(name));
  if (found !== -1) return found + 1;
  const col = lastCol + 1;
  if (col > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), col - sheet.getMaxColumns());
  sheet.getRange(headerRowIndex, col).setValue(name);
  return col;
}

// ─── EMI INSTALLMENT SCHEDULE HELPERS ─────────────────────────────────────────
// "EMI On Vehicle" keeps one row per installment. Column "EMI No" is unique per row:
// <loan>-<installment>, e.g. EMI-0001-0001 ... EMI-0001-0048 for a 48-month loan.

// Loan part of an EMI No: "EMI-0001-0003" -> "EMI-0001", "EMI-0001" -> "EMI-0001".
function emiLoanNo(value) {
  const m = String(value || '').trim().toUpperCase().match(/^(EMI-\d+)/);
  return m ? m[1] : String(value || '').trim().toUpperCase();
}

function pad4(n) { return String(n).padStart(4, '0'); }

function toDateObj(value) {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const s = String(value || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(+m[3], +m[1] - 1, +m[2]);
  return null;
}

// Same rule as date-fns addMonths used by the app: the day is clamped to the month's last day.
function addMonthsClamped(date, months) {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return target;
}

function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function emiCol(headers, name) {
  const key = normalizeKey(name);
  return headers.findIndex(h => normalizeKey(h) === key);
}

// Planned / Delay are sheet formulas (ARRAYFORMULA) and are never written.
function isEmiFormulaCol(normH) { return normH.indexOf('planned') !== -1 || normH.indexOf('delay') !== -1; }
// Columns that belong to one installment row (not copied when the loan details change).
const EMI_ROW_COLS = ['emino', 'nextemidate', 'emipaid', 'actual', 'timestamps', 'timestamp'];

function emiLoanRows(sheet, headerRowIndex, headers, loanNo) {
  const col = emiCol(headers, 'EMI No');
  const lastRow = sheet.getLastRow();
  if (col === -1 || lastRow <= headerRowIndex) return [];
  const values = sheet.getRange(headerRowIndex + 1, 1, lastRow - headerRowIndex, headers.length).getValues();
  const out = [];
  values.forEach((row, i) => {
    if (String(row[col]).trim() && emiLoanNo(row[col]) === loanNo) out.push({ rowIndex: headerRowIndex + 1 + i, values: row });
  });
  return out;
}

// Next loan number: highest EMI-NNNN in the sheet + 1 (installment suffixes are ignored).
function generateNextEmiNo(sheet, headerRowIndex) {
  const headers = findHeaderRowInfo(sheet).headers;
  const col = emiCol(headers, 'EMI No') === -1 ? 1 : emiCol(headers, 'EMI No');
  const lastRow = sheet.getLastRow();
  let maxNum = 0;
  if (lastRow > headerRowIndex) {
    sheet.getRange(headerRowIndex + 1, col + 1, lastRow - headerRowIndex, 1).getValues().forEach(r => {
      const m = String(r[0]).trim().toUpperCase().match(/^EMI-(\d+)/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
  }
  return 'EMI-' + pad4(maxNum + 1);
}

// Writes rows block by block of adjacent non-formula columns, so Planned / Delay stay untouched.
function writeEmiBlock(sheet, startRow, headers, rows) {
  if (!rows.length) return;
  let c = 0;
  while (c < headers.length) {
    if (!headers[c] || isEmiFormulaCol(normalizeKey(headers[c]))) { c++; continue; }
    let end = c;
    while (end + 1 < headers.length && headers[end + 1] && !isEmiFormulaCol(normalizeKey(headers[end + 1]))) end++;
    sheet.getRange(startRow, c + 1, rows.length, end - c + 1).setValues(rows.map(r => r.slice(c, end + 1)));
    c = end + 1;
  }
}

function buildEmiScheduleRows(headers, data, loanNo) {
  const tenure = Math.min(Math.max(parseInt(findValueByHeader(data, 'Total Tenure (Months / Total EMIs)'), 10) || 1, 1), 600);
  const start = toDateObj(findValueByHeader(data, 'EMI Start Date'));
  const ts = findValueByHeader(data, 'Timestamps') || findValueByHeader(data, 'Timestamp') || formatCustomTimestamp();
  const rows = [];
  for (let i = 0; i < tenure; i++) {
    rows.push(headers.map(h => {
      const n = normalizeKey(h);
      if (!h || isEmiFormulaCol(n)) return '';
      if (n === 'emino') return loanNo + '-' + pad4(i + 1);
      if (n === 'nextemidate') return start ? ymd(addMonthsClamped(start, i)) : '';
      if (n === 'emipaid' || n === 'actual') return '';
      if (n === 'timestamps' || n === 'timestamp') return ts;
      const v = findValueByHeader(data, h);
      return v === undefined || v === null ? '' : formatValueForSheet(v);
    }));
  }
  return rows;
}

function appendEmiSchedule(sheet, headerRowIndex, headers, data, loanNo) {
  const rows = buildEmiScheduleRows(headers, data, loanNo);
  // first row after the last used EMI No
  const col = emiCol(headers, 'EMI No');
  let startRow = headerRowIndex + 1;
  const lastRow = sheet.getLastRow();
  if (lastRow > headerRowIndex && col !== -1) {
    const vals = sheet.getRange(headerRowIndex + 1, col + 1, lastRow - headerRowIndex, 1).getValues();
    for (let i = vals.length - 1; i >= 0; i--) {
      if (String(vals[i][0]).trim()) { startRow = headerRowIndex + 2 + i; break; }
    }
  }
  const needed = startRow + rows.length - 1;
  if (needed > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
  writeEmiBlock(sheet, startRow, headers, rows);
  return { firstRow: startRow, count: rows.length };
}

function deleteRowsBottomUp(sheet, rowIndexes) {
  rowIndexes.slice().sort((a, b) => b - a).forEach(r => sheet.deleteRow(r));
}

// Adds a new loan (one row per installment) or updates an existing loan's details on all its rows.
function upsertEmiLoan(sheet, headerRowIndex, headers, data) {
  let loanNo = emiLoanNo(findValueByHeader(data, 'EMI No') || data['emiNo'] || '');
  let existing = loanNo ? emiLoanRows(sheet, headerRowIndex, headers, loanNo) : [];
  const vidCol = emiCol(headers, 'Vehicle ID');
  const vid = String(findValueByHeader(data, 'Vehicle ID') || '').trim();
  // a number already used by another vehicle's loan is never reused or overwritten
  if (existing.length && vid && vidCol !== -1 &&
      existing.some(r => String(r.values[vidCol]).trim() && String(r.values[vidCol]).trim() !== vid)) {
    existing = [];
    loanNo = '';
  }
  if (!existing.length) {
    if (!loanNo || emiLoanRows(sheet, headerRowIndex, headers, loanNo).length) loanNo = generateNextEmiNo(sheet, headerRowIndex);
    const added = appendEmiSchedule(sheet, headerRowIndex, headers, data, loanNo);
    return { status: 'success', action: 'added', emiNo: loanNo, row: added.firstRow, installments: added.count };
  }

  const noCol = emiCol(headers, 'EMI No');
  const paidCol = emiCol(headers, 'Emi Paid');
  const startCol = emiCol(headers, 'EMI Start Date');
  const anyPaid = paidCol !== -1 && existing.some(r => String(r.values[paidCol]).trim());
  const tenure = parseInt(findValueByHeader(data, 'Total Tenure (Months / Total EMIs)'), 10) || 0;
  const startSent = toDateObj(findValueByHeader(data, 'EMI Start Date'));
  const oldStart = startCol !== -1 ? toDateObj(existing[0].values[startCol]) : null;
  const oldFormat = existing.some(r => !/^EMI-\d+-\d+$/i.test(String(r.values[noCol]).trim()));
  const scheduleChanged = (tenure && tenure !== existing.length) ||
    (startSent && (!oldStart || ymd(startSent) !== ymd(oldStart))) || oldFormat;

  if (scheduleChanged && !anyPaid) {
    // Rebuild the installment rows (this also converts an old single-row loan to one row per EMI).
    const merged = {};
    headers.forEach((h, c) => { if (h) merged[h] = existing[0].values[c]; });
    Object.keys(data).forEach(k => {
      if (data[k] === undefined || data[k] === null || data[k] === '') return;
      const h = headers.find(x => normalizeKey(x) === normalizeKey(k));
      merged[h || k] = data[k];
    });
    deleteRowsBottomUp(sheet, existing.map(r => r.rowIndex));
    const rebuilt = appendEmiSchedule(sheet, headerRowIndex, headers, merged, loanNo);
    return { status: 'success', action: 'rebuilt', emiNo: loanNo, row: rebuilt.firstRow, installments: rebuilt.count };
  }

  existing.forEach(r => {
    headers.forEach((h, c) => {
      const n = normalizeKey(h);
      if (!h || isEmiFormulaCol(n) || EMI_ROW_COLS.indexOf(n) !== -1) return;
      const v = findValueByHeader(data, h);
      if (v === undefined || v === null) return;
      if (v === '' && String(r.values[c]).trim() !== '') return;
      sheet.getRange(r.rowIndex, c + 1).setValue(formatValueForSheet(v));
    });
  });
  return { status: 'success', action: 'updated', emiNo: loanNo, rows: existing.length };
}

// Complete & Send to Payment closes only the submission stage (Actual).
// Do not mark the installment paid or change Planned / Delay formulas.
function markEmiInstallmentSubmitted(sheet, headerRowIndex, headers, data) {
  const installmentNo = String(findValueByHeader(data, 'EMI No') || '').trim().toUpperCase();
  const actual = findValueByHeader(data, 'Actual');
  if (!/^EMI-\d+-\d+$/.test(installmentNo) || !actual) return { status: 'error', message: 'Installment number and submission timestamp are required' };
  const noCol = emiCol(headers, 'EMI No');
  const actualCol = emiCol(headers, 'Actual');
  if (actualCol === -1) return { status: 'error', message: 'Actual column not found in EMI On Vehicle' };
  let rows = emiLoanRows(sheet, headerRowIndex, headers, emiLoanNo(installmentNo));
  const sourceVehicleCol = emiCol(headers, 'Vehicle ID');
  const sourceVehicle = String(findValueByHeader(data, 'Vehicle ID') || '').trim();
  if (sourceVehicleCol !== -1 && sourceVehicle && rows.some(r => String(r.values[sourceVehicleCol]).trim() && String(r.values[sourceVehicleCol]).trim() !== sourceVehicle)) {
    return { status: 'error', message: 'Loan belongs to another vehicle' };
  }
  let target = rows.find(r => String(r.values[noCol]).trim().toUpperCase() === installmentNo);
  if (!target) {
    const tenure = Number(findValueByHeader(data, 'Total Tenure (Months / Total EMIs)'));
    if (!(tenure > 0) || !toDateObj(findValueByHeader(data, 'EMI Start Date'))) {
      return { status: 'error', message: 'Save loan tenure and EMI start date before submitting' };
    }
    const legacy = rows.length === 1 && String(rows[0].values[noCol]).trim().toUpperCase() === emiLoanNo(installmentNo);
    const paidCol = emiCol(headers, 'Emi Paid');
    if (legacy && (paidCol === -1 || !String(rows[0].values[paidCol]).trim())) {
      // Expand the old master row in place: keep row-7 ARRAYFORMULA cells intact.
      // Additional installments are appended, never inserted over another loan.
      const merged = {};
      headers.forEach((h, c) => { if (h) merged[h] = rows[0].values[c]; });
      Object.keys(data).forEach(key => { if (data[key] !== '' && data[key] != null) merged[key] = data[key]; });
      const schedule = buildEmiScheduleRows(headers, merged, emiLoanNo(installmentNo));
      schedule[0][actualCol] = rows[0].values[actualCol] || '';
      writeEmiBlock(sheet, rows[0].rowIndex, headers, [schedule[0]]);
      const startRow = sheet.getLastRow() + 1;
      const tail = schedule.slice(1);
      const needed = startRow + tail.length - 1;
      if (needed > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
      writeEmiBlock(sheet, startRow, headers, tail);
    } else if (!rows.length) {
      upsertEmiLoan(sheet, headerRowIndex, headers, data);
    }
    rows = emiLoanRows(sheet, headerRowIndex, headers, emiLoanNo(installmentNo));
    target = rows.find(r => String(r.values[noCol]).trim().toUpperCase() === installmentNo);
  }
  if (!target) return { status: 'error', message: 'Installment not found; review the existing loan schedule' };
  const vehicleCol = emiCol(headers, 'Vehicle ID');
  const vehicleId = String(findValueByHeader(data, 'Vehicle ID') || '').trim();
  if (vehicleCol !== -1 && vehicleId && String(target.values[vehicleCol]).trim() && String(target.values[vehicleCol]).trim() !== vehicleId) {
    return { status: 'error', message: 'Installment belongs to another vehicle' };
  }
  // Refresh and duplicate submissions preserve the original completion time.
  if (!String(target.values[actualCol]).trim()) sheet.getRange(target.rowIndex, actualCol + 1).setValue(actual);
  return { status: 'success', action: 'installment_submitted', row: target.rowIndex, emiNo: installmentNo };
}

// Payment confirmation fills Emi Paid and updates the loan totals.
// An already recorded submission Actual must never become the later payout time.
function markEmiInstallmentPaid(sheet, headerRowIndex, headers, data) {
  const installmentNo = String(findValueByHeader(data, 'EMI No') || '').trim().toUpperCase();
  const rows = emiLoanRows(sheet, headerRowIndex, headers, emiLoanNo(installmentNo));
  const noCol = emiCol(headers, 'EMI No');
  const target = rows.find(r => String(r.values[noCol]).trim().toUpperCase() === installmentNo);
  if (!target) return { status: 'error', message: 'Installment ' + installmentNo + ' not found' };
  const paidCol = emiCol(headers, 'Emi Paid');
  const actualCol = emiCol(headers, 'Actual');
  if (paidCol !== -1) sheet.getRange(target.rowIndex, paidCol + 1).setValue(findValueByHeader(data, 'Emi Paid') || ymd(new Date()));
  if (actualCol !== -1 && !String(target.values[actualCol]).trim()) sheet.getRange(target.rowIndex, actualCol + 1).setValue(findValueByHeader(data, 'Actual') || formatCustomTimestamp());
  ['EMIs Paid So Far (Count)', 'Amount Paid So Far (₹) (अब तक पे किया)', 'Remaining Balance to Pay (₹) (बाकी है)'].forEach(name => {
    const v = findValueByHeader(data, name);
    const c = emiCol(headers, name);
    if (v === undefined || v === null || v === '' || c === -1) return;
    rows.forEach(r => sheet.getRange(r.rowIndex, c + 1).setValue(v));
  });
  return { status: 'success', action: 'installment_paid', row: target.rowIndex, emiNo: installmentNo };
}

// Deletes every installment row of a loan (by EMI No) or every row matching another key column.
function deleteEmiLoanRows(sheet, headerRowIndex, headers, keyField, keyValue) {
  const key = String(keyValue || '').trim();
  if (!key) return { status: 'error', message: 'keyValue is required' };
  let rows = [];
  if (normalizeKey(keyField) === 'emino' || /^EMI-\d+/i.test(key)) {
    rows = emiLoanRows(sheet, headerRowIndex, headers, emiLoanNo(key));
  } else {
    const col = emiCol(headers, keyField);
    const lastRow = sheet.getLastRow();
    if (col !== -1 && lastRow > headerRowIndex) {
      sheet.getRange(headerRowIndex + 1, col + 1, lastRow - headerRowIndex, 1).getValues().forEach((v, i) => {
        if (String(v[0]).trim().toLowerCase() === key.toLowerCase()) rows.push({ rowIndex: headerRowIndex + 1 + i });
      });
    }
  }
  if (!rows.length) return { status: 'error', message: 'Record not found' };
  deleteRowsBottomUp(sheet, rows.map(r => r.rowIndex));
  return { status: 'success', action: 'deleted', rows: rows.length };
}

// Run ONCE from the Apps Script editor (select "migrateEmiToInstallments" → Run) after deploying:
// converts every old single-row loan in "EMI On Vehicle" into one row per installment.
// Loans that already have an "Emi Paid" date are left as they are.
function migrateEmiToInstallments() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets().find(s => s.getName().trim().toLowerCase().includes('emi on vehicle'));
  if (!sheet) return 'EMI On Vehicle sheet not found';
  const info = findHeaderRowInfo(sheet);
  const noCol = emiCol(info.headers, 'EMI No');
  const lastRow = sheet.getLastRow();
  if (noCol === -1 || lastRow <= info.headerRowIndex) return 'nothing to migrate';
  const loans = {};
  sheet.getRange(info.headerRowIndex + 1, noCol + 1, lastRow - info.headerRowIndex, 1).getValues().forEach(r => {
    const no = String(r[0]).trim();
    if (no && !/^EMI-\d+-\d+$/i.test(no)) loans[emiLoanNo(no)] = true;
  });
  const done = Object.keys(loans).map(loanNo => {
    const res = upsertEmiLoan(sheet, info.headerRowIndex, info.headers, { 'EMI No': loanNo });
    return loanNo + ': ' + res.action + (res.installments ? ' (' + res.installments + ' rows)' : '');
  });
  Logger.log(done.join('\n') || 'nothing to migrate');
  return done;
}

// Keep A:L intact and append the stable vehicle link after existing columns.
function writeEmiVehicleReference(sheet, headerRowIndex, rowIndex, data) {
  const vehicleId = findValueByHeader(data, 'Vehicle ID');
  if (vehicleId === undefined || vehicleId === null || String(vehicleId).trim() === '') return;
  const lastCol = Math.max(sheet.getLastColumn(), 12);
  const headers = sheet.getRange(headerRowIndex, 1, 1, lastCol).getValues()[0];
  let column = headers.findIndex(header => normalizeKey(header) === 'vehicleid') + 1;
  if (!column) {
    column = lastCol + 1;
    if (column > sheet.getMaxColumns()) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), column - sheet.getMaxColumns());
    }
    sheet.getRange(headerRowIndex, column).setValue('Vehicle ID');
  }
  sheet.getRange(rowIndex, column).setValue(String(vehicleId).trim());
}

function generateNextInsuranceId(sheet, headerRowIndex) {
  try {
    const allRows = sheet.getDataRange().getValues();
    let maxNum = 0;
    const startRow = Math.max(headerRowIndex, 1);
    const headers = allRows[startRow - 1] || [];
    let insColIdx = 2; // Default Col C
    for (let c = 0; c < headers.length; c++) {
      if (normalizeKey(headers[c]) === 'insuranceid') {
        insColIdx = c;
        break;
      }
    }
    for (let r = startRow; r < allRows.length; r++) {
      const val = String(allRows[r][insColIdx] || '').trim();
      const match = val.replace(/[^0-9]/g, '');
      const num = parseInt(match, 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
    return 'INS-' + String(maxNum + 1).padStart(4, '0');
  } catch (err) {
    return 'INS-' + String(Date.now()).slice(-4);
  }
}

function generateNextRenewalId(sheet, headerRowIndex) {
  try {
    const allRows = sheet.getDataRange().getValues();
    let maxNum = 0;
    const startRow = Math.max(headerRowIndex, 1);
    const headers = allRows[startRow - 1] || [];
    let colIdx = 1; // Default Col B
    for (let c = 0; c < headers.length; c++) {
      const norm = normalizeKey(headers[c]);
      if (norm === 'renewalinsuranceid' || norm === 'renewalid' || norm === 'reinsid') {
        colIdx = c;
        break;
      }
    }
    for (let r = startRow; r < allRows.length; r++) {
      const val = String(allRows[r][colIdx] || '').trim();
      const match = val.replace(/[^0-9]/g, '');
      const num = parseInt(match, 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
    return 'REINS-' + String(maxNum + 1).padStart(4, '0');
  } catch (err) {
    return 'REINS-' + String(Date.now()).slice(-4);
  }
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────
// Stage 4 "Claim Amount Received" columns for the "If Accident / Insurance Claims" sheet.
// Any header missing from Row 6 is appended after the last used header column, once.
// Planned 3 / Delay 3 are left empty for sheet formulas (the script never writes them).
const CLAIM_STAGE4_HEADERS = [
  'Planned 3', 'Actual 3', 'Delay 3',
  'Claim Amount Received Date', 'Claim Received Amount (₹)', 'Claim Deduction (₹)',
  'Deduction Reason', 'Received In / Paid To', 'Company Share Amount (₹)',
  'Claim Receipt Status', 'Claim Receipt Remarks'
];

function ensureClaimStage4Headers(sheet, headers) {
  const existing = {};
  headers.forEach(h => { const k = normalizeKey(h); if (k) existing[k] = true; });
  const missing = CLAIM_STAGE4_HEADERS.filter(h => !existing[normalizeKey(h)]);
  if (missing.length === 0) return headers;

  let lastIdx = headers.length - 1;
  while (lastIdx >= 0 && String(headers[lastIdx] || '').trim() === '') lastIdx--;
  const startCol = lastIdx + 2;
  const neededCols = startCol + missing.length - 1;
  if (sheet.getMaxColumns() < neededCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), neededCols - sheet.getMaxColumns());
  }
  sheet.getRange(6, startCol, 1, missing.length).setValues([missing]);
  return headers.slice(0, lastIdx + 1).concat(missing);
}

function normalizeKey(str) {
  if (!str) return '';
  return String(str).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findValueByHeader(dataObj, headerName) {
  if (!dataObj || typeof dataObj !== 'object') return undefined;
  if (dataObj[headerName] !== undefined) return dataObj[headerName];
  const target = normalizeKey(headerName);
  for (const [k, v] of Object.entries(dataObj)) {
    const normK = normalizeKey(k);
    if (normK === target) return v;
    // Synonyms for EMI on Vehicle
    if ((target === 'emionvehicle' || target === 'emiyn' || target === 'emi' || target === 'hasemi' || target === 'emistatus') && 
        (normK === 'emionvehicle' || normK === 'emiyn' || normK === 'emi' || normK === 'hasemi' || normK === 'emistatus')) return v;
    // Synonyms for Insurance of Vehicle
    if ((target === 'insuranceofvehicle' || target === 'insurance' || target === 'hasinsurance') && 
        (normK === 'insuranceofvehicle' || normK === 'insurance' || normK === 'hasinsurance')) return v;
    // Synonyms for Copy of Insurance
    if ((target === 'copyofinsurance' || target === 'insurancecopy' || target === 'copyinsurance' || target === 'insurancepdf' || target === 'policycopy' || target === 'insurancepolicycopy') && 
        (normK === 'copyofinsurance' || normK === 'insurancecopy' || normK === 'copyinsurance' || normK === 'insurancepdf' || normK === 'policycopy' || normK === 'insurancepolicycopy')) return v;
    // Synonyms for Car / Vehicle
    if ((target === 'vehicle' || target === 'carname' || target === 'vehiclename' || target === 'car') && 
        (normK === 'vehicle' || normK === 'carname' || normK === 'vehiclename' || normK === 'car')) return v;
    // Synonyms for Reason For Repair
    if ((target === 'reasonforrepair' || target === 'accidentreason' || target === 'reason') && 
        (normK === 'reasonforrepair' || normK === 'accidentreason' || normK === 'reason')) return v;
    // Synonyms for Department
    if ((target === 'department' || target === 'departmen' || target === 'dept') && 
        (normK === 'department' || normK === 'departmen' || normK === 'dept')) return v;
    // Synonyms for Registration No.
    if ((target === 'registrationno' || target === 'regno' || target === 'registration') && 
        (normK === 'registrationno' || normK === 'regno' || normK === 'registration')) return v;
    // Synonyms for Driver Name / Vehicle Assign To
    if ((target === 'vehicleassignto' || target === 'assignedto' || target === 'drivername' || target === 'driver') && 
        (normK === 'vehicleassignto' || normK === 'assignedto' || normK === 'drivername' || normK === 'driver')) return v;
    // Synonyms for Employee ID
    if ((target === 'employeeid' || target === 'empid') && 
        (normK === 'employeeid' || normK === 'empid')) return v;
    // Synonyms for Assignee Mobile
    if ((target === 'assigneemobileno' || target === 'assigneemobile' || target === 'drivermobile' || target === 'drivermobileno') && 
        (normK === 'assigneemobileno' || normK === 'assigneemobile' || normK === 'drivermobile' || normK === 'drivermobileno')) return v;
    // Synonyms for Driver Mobile
    if ((target === 'drivermobile' || target === 'drivermobileno' || target === 'driverphone') && 
        (normK === 'drivermobile' || normK === 'drivermobileno' || normK === 'driverphone')) return v;
    // Synonyms for Insurance Cover Names & Tenures
    if ((target === 'owndamageselfaccident' || target === 'owndamageselfaccidentdetails') && 
        (normK === 'owndamageselfaccident' || normK === 'owndamageselfaccidentdetails')) return v;
    if ((target === 'thirdpartytpinsurance' || target === 'thirdpartytpinsurancedetails' || target === 'thirdpartyinsurance') && 
        (normK === 'thirdpartytpinsurance' || normK === 'thirdpartytpinsurancedetails' || normK === 'thirdpartyinsurance')) return v;
    if ((target === 'personalaccidentpacover' || target === 'personalaccidentpacoverdetails' || target === 'personalaccidentcover') && 
        (normK === 'personalaccidentpacover' || normK === 'personalaccidentpacoverdetails' || normK === 'personalaccidentcover')) return v;
    if ((target === 'tppolicytenure' || target === 'tptenure' || target === 'tppolicytenuredetails') && 
        (normK === 'tppolicytenure' || normK === 'tptenure' || normK === 'tppolicytenuredetails')) return v;
    if ((target === 'pacovertenure' || target === 'patenure' || target === 'pacovertenuredetails') && 
        (normK === 'pacovertenure' || normK === 'patenure' || normK === 'pacovertenuredetails')) return v;
    // Synonyms for Renewal ID
    if ((target === 'renewalid' || target === 'reinsid' || target === 'renewalinsid' || target === 'renewalinsuranceid') && 
        (normK === 'renewalid' || normK === 'reinsid' || normK === 'renewalinsid' || normK === 'renewalinsuranceid')) return v;
    // Synonyms for Type Of Cover
    if ((target === 'typeofcover' || target === 'covertype' || target === 'typecover') && 
        (normK === 'typeofcover' || normK === 'covertype' || normK === 'typecover')) return v;
    // Synonyms for Policy End Date
    if ((target === 'policyenddate' || target === 'enddateofpolicy' || target === 'coverenddate' || target === 'policyend') && 
        (normK === 'policyenddate' || normK === 'enddateofpolicy' || normK === 'coverenddate' || normK === 'policyend')) return v;
    // Synonyms for Renewed IDV Value
    if ((target === 'renewedidvvalue' || target === 'renewedidv' || target === 'idvvalue') && 
        (normK === 'renewedidvvalue' || normK === 'renewedidv' || normK === 'idvvalue')) return v;
    // Synonyms for Claimed Insurance Last Year?
    if ((target === 'claimedinsurancelastyear' || target === 'claimedlastyear' || target === 'claimedinsurance') && 
        (normK === 'claimedinsurancelastyear' || normK === 'claimedlastyear' || normK === 'claimedinsurance')) return v;
    // Synonyms for Date of Accident
    if ((target === 'dateofaccident' || target === 'accidentdate') && 
        (normK === 'dateofaccident' || normK === 'accidentdate')) return v;
    // Synonyms for Accident Location
    if ((target === 'accidentlocation' || target === 'location') && 
        (normK === 'accidentlocation' || normK === 'location')) return v;
    // Synonyms for Time of Accident
    if ((target === 'timeofaccident' || target === 'accidenttime') && 
        (normK === 'timeofaccident' || normK === 'accidenttime')) return v;
    // Synonyms for Claim Settlement Mode
    if ((target === 'claimsettlementmode' || target === 'claimmode' || target === 'settlementmode') && 
        (normK === 'claimsettlementmode' || normK === 'claimmode' || normK === 'settlementmode')) return v;
    // Synonyms for Expected Settlement Date
    if ((target === 'expectedsettlementdate' || target === 'expectedsettlement' || target === 'expecteddate') && 
        (normK === 'expectedsettlementdate' || normK === 'expectedsettlement' || normK === 'expecteddate')) return v;
    // Synonyms for Claim Intimated Date
    if ((target === 'claimintimateddate' || target === 'claimintimated' || target === 'claimintmateddate') && 
        (normK === 'claimintimateddate' || normK === 'claimintimated' || normK === 'claimintmateddate')) return v;
    // Synonyms for Claim Intimation No. / Ticket
    if ((target === 'claimintimationnoticket' || target === 'claimintimationno' || target === 'claimintimation' || target === 'ticket') && 
        (normK === 'claimintimationnoticket' || normK === 'claimintimationno' || normK === 'claimintimation' || normK === 'ticket')) return v;
    // Synonyms for Surveyor Name
    if ((target === 'surveyorname' || target === 'surveyor') && 
        (normK === 'surveyorname' || normK === 'surveyor')) return v;
    // Synonyms for Surveyor Mobile
    if ((target === 'surveyormobileno' || target === 'surveyormobile' || target === 'surveyorcontact' || target === 'surveyorphone') && 
        (normK === 'surveyormobileno' || normK === 'surveyormobile' || normK === 'surveyorcontact' || normK === 'surveyorphone')) return v;
    // Synonyms for Survey Status
    if ((target === 'surveystatus' || target === 'survey') && 
        (normK === 'surveystatus' || normK === 'survey')) return v;
    // Synonyms for Claim Current Status
    if ((target === 'claimcurrentstatus' || target === 'claimstatus') && 
        (normK === 'claimcurrentstatus' || normK === 'claimstatus')) return v;
    // Synonyms for Survey Assessment & Inspection Remarks
    if ((target === 'surveyassessmentinspectionremarks' || target === 'surveyremarks' || target === 'remarks') && 
        (normK === 'surveyassessmentinspectionremarks' || normK === 'surveyremarks' || normK === 'remarks')) return v;
    // Synonyms for Survey Report / Documents
    if ((target === 'surveyreportdocuments' || target === 'surveyreport' || target === 'otherdocuments' || target === 'documents') && 
        (normK === 'surveyreportdocuments' || normK === 'surveyreport' || normK === 'otherdocuments' || normK === 'documents')) return v;
    // Synonyms for Actual 1 & Actual 2
    if ((target === 'actual1' || target === 'actualdate1') && (normK === 'actual1' || normK === 'actualdate1')) return v;
    if ((target === 'actual2' || target === 'actualdate2') && (normK === 'actual2' || normK === 'actualdate2')) return v;
    // Synonyms for Final Approved Claim Amount (₹)
    if ((target === 'finalapprovedclaimamount' || target === 'claimapprovedamount' || target === 'approvedamount') && 
        (normK === 'finalapprovedclaimamount' || normK === 'claimapprovedamount' || normK === 'approvedamount')) return v;
    // Synonyms for Actual Settlement Date
    if ((target === 'actualsettlementdate' || target === 'settlementdate' || target === 'claimsettlementdate') && 
        (normK === 'actualsettlementdate' || normK === 'settlementdate' || normK === 'claimsettlementdate')) return v;
    // Synonyms for Claim Final Status
    if ((target === 'claimfinalstatus' || target === 'finalstatus' || target === 'claimstatus') && 
        (normK === 'claimfinalstatus' || normK === 'finalstatus' || normK === 'claimstatus')) return v;
    // Synonyms for Settlement / Payout Mode
    if ((target === 'settlementpayoutmode' || target === 'settlementmode' || target === 'payoutmode' || target === 'settlementpaymentmode') && 
        (normK === 'settlementpayoutmode' || normK === 'settlementmode' || normK === 'payoutmode' || normK === 'settlementpaymentmode')) return v;
    // Synonyms for Payment Ref. / UTR No.
    if ((target === 'paymentrefutrno' || target === 'paymentrefno' || target === 'utrno' || target === 'settlementrefno' || target === 'paymentref') && 
        (normK === 'paymentrefutrno' || normK === 'paymentrefno' || normK === 'utrno' || normK === 'settlementrefno' || normK === 'paymentref')) return v;
    // Synonyms for Settlement Closure Remarks
    if ((target === 'settlementclosureremarks' || target === 'settlementremarks' || target === 'closureremarks') && 
        (normK === 'settlementclosureremarks' || normK === 'settlementremarks' || normK === 'closureremarks')) return v;
    // Synonyms for Payment Receipt / Payment File / Payment Proof
    if ((target === 'paymentreceipt' || target === 'paymentfile' || target === 'paymentproof' || target === 'paymentdocument' || target === 'receipt') && 
        (normK === 'paymentreceipt' || normK === 'paymentfile' || normK === 'paymentproof' || normK === 'paymentdocument' || normK === 'receipt')) return v;
  }
  return undefined;
}

function formatValueForSheet(val) {
  if (val === undefined || val === null) return '';
  if (typeof val === 'object') {
    if (val.url) return val.url;
    return JSON.stringify(val);
  }
  return val;
}

function mapDataToHeaders(dataObj, headers, sheet) {
  if (!headers || headers.length === 0) {
    const keys = Object.keys(dataObj);
    sheet.appendRow(keys);
    headers = keys;
  }
  return headers.map(header => {
    const val = findValueByHeader(dataObj, header);
    return formatValueForSheet(val);
  });
}

function getSheetDataSmart(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  const { headerRowIndex, headers } = findHeaderRowInfo(sheet);
  if (data.length <= headerRowIndex) return [];

  const rows = data.slice(headerRowIndex);
  return rows.map((row, rowIdx) => {
    const obj = { _row: headerRowIndex + rowIdx + 1 };
    let hasValidData = false;

    headers.forEach((header, colIdx) => {
      let val = row[colIdx];
      if (val instanceof Date) {
        val = Utilities.formatDate(val, Session.getScriptTimeZone() || 'Asia/Kolkata', 'M/d/yyyy HH:mm:ss');
      }
      if (typeof val === 'string' && (val.startsWith('[') || val.startsWith('{'))) {
        try { val = JSON.parse(val); } catch (e) {}
      }
      if (val !== '' && val !== null && val !== undefined) {
        const cleanVal = String(val).trim().toLowerCase();
        if (cleanVal !== '02-' && cleanVal !== 'who' && cleanVal !== 'how' && cleanVal !== 'when' && cleanVal !== 'timestamp' && cleanVal !== 'car repair no.') {
          hasValidData = true;
        }
      }
      if (header) {
        obj[header] = val;
      }
    });

    return hasValidData ? obj : null;
  }).filter(Boolean);
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
