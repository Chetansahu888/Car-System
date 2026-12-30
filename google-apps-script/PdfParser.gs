/**
 * Standalone Insurance Policy PDF Parser (Deploy on a separate free @gmail.com account)
 *
 * Why separate?
 * - Uses its own fresh UrlFetchApp quota (20,000 calls/day on free Gmail),
 *   completely isolated from the main Google Workspace account's quota.
 *
 * Setup (2 minutes):
 * 1. Open https://script.google.com on a free @gmail.com account -> New project.
 * 2. Paste this entire file and Save (Ctrl+S).
 * 3. Project Settings (gear icon) -> Script Properties -> Add script property:
 *      Property: GEMINI_API_KEY
 *      Value:    <your free key from https://aistudio.google.com/apikey>
 *    (Optional overrides: GEMINI_MODEL, MAIN_SCRIPT_URL)
 * 4. Deploy -> New deployment -> Web app:
 *      Execute as: Me
 *      Who has access: Anyone
 * 5. Copy the Web App URL and paste it in Insurance -> Add Insurance -> Upload Policy PDF -> Settings (gear icon).
 */

var DEFAULT_MAIN_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbycTpVc1YXrUEaKOgle08gyXPH1NJqo-GBiLfqGs9XM3hq2FK_jpzm8JTS9s5FeMisP/exec';

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'ping';
  if (action === 'ping') {
    var props = PropertiesService.getScriptProperties();
    var hasKey = !!String(props.getProperty('GEMINI_API_KEY') || '').trim();
    var model = String(props.getProperty('GEMINI_MODEL') || 'gemini-3.8-flash').trim();
    return jsonOut({ status: 'ok', service: 'insurance-pdf-parser', hasKey: hasKey, model: model });
  }
  return jsonOut({ status: 'error', message: 'Use POST with action: "parse_insurance_pdf".' });
}

function doPost(e) {
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
  } catch (err) {
    return jsonOut({ status: 'error', message: 'Invalid JSON request body.' });
  }
  if (body.action !== 'parse_insurance_pdf') {
    return jsonOut({ status: 'error', message: 'Unsupported action. Expected "parse_insurance_pdf".' });
  }
  return jsonOut(handleStandaloneParseInsurancePdf(body.token, body.fileData, body.mimeType, body.filename));
}

function verifyCarSystemSession(token, props) {
  var cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, message: 'Please sign in again before using PDF Auto-Fill.' };
  }
  var mainUrl = String(props.getProperty('MAIN_SCRIPT_URL') || DEFAULT_MAIN_SCRIPT_URL).trim();
  if (!mainUrl) {
    return { ok: false, message: 'MAIN_SCRIPT_URL is not configured.' };
  }
  var res;
  try {
    res = UrlFetchApp.fetch(mainUrl, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify({ action: 'get_me', token: cleanToken }),
      followRedirects: true,
      muteHttpExceptions: true
    });
  } catch (err) {
    return { ok: false, message: 'Could not verify session with Car System: ' + (err.message || err) };
  }
  try {
    var json = JSON.parse(res.getContentText() || '{}');
    if (json && json.status === 'success' && json.user) {
      return { ok: true, user: json.user };
    }
    return { ok: false, message: (json && json.message) || 'Please sign in again before using PDF Auto-Fill.' };
  } catch (err) {
    return { ok: false, message: 'Unexpected session verification response.' };
  }
}

function handleStandaloneParseInsurancePdf(token, fileData, mimeType, filename) {
  var props = PropertiesService.getScriptProperties();

  // Verify the caller holds a live session token on the main Car System backend.
  // (Uses 1 lightweight UrlFetch call on THIS free Gmail account, NOT on Workspace!)
  var auth = verifyCarSystemSession(token, props);
  if (!auth.ok) {
    return { status: 'unauthorized', message: auth.message };
  }

  if (!fileData || typeof fileData !== 'string') {
    return { status: 'error', message: 'No PDF or image file received.' };
  }
  var apiKey = String(props.getProperty('GEMINI_API_KEY') || '').trim();
  if (!apiKey) {
    return {
      status: 'error',
      code: 'MISSING_API_KEY',
      message: 'GEMINI_API_KEY is not configured in this PDF Parser Apps Script -> Project Settings -> Script Properties.'
    };
  }
  var model = String(props.getProperty('GEMINI_MODEL') || 'gemini-3.8-flash').trim();

  var cleanBase64 = fileData.trim();
  var detectedMime = String(mimeType || 'application/pdf').trim().toLowerCase();
  var dataUrlMatch = /^data:([^;]+);base64,(.+)$/s.exec(cleanBase64);
  if (dataUrlMatch) {
    detectedMime = dataUrlMatch[1].trim().toLowerCase();
    cleanBase64 = dataUrlMatch[2].replace(/\s+/g, '');
  } else {
    cleanBase64 = cleanBase64.replace(/\s+/g, '');
  }
  if (detectedMime !== 'application/pdf' && detectedMime.indexOf('image/') !== 0) {
    return { status: 'error', message: 'Unsupported file type. Upload a PDF or image (JPG/PNG/WEBP).' };
  }
  if (cleanBase64.length > 19000000) {
    return { status: 'error', message: 'File is too large for Auto-Fill (max ~14 MB). Please upload a compressed PDF.' };
  }

  var prompt = [
    'You are an expert Indian motor insurance policy parser.',
    'Extract values from this motor insurance policy PDF/image (any insurer: Oriental, ICICI Lombard, HDFC ERGO, Bajaj Allianz, Tata AIG, New India, National, United India, Go Digit, Acko, Reliance, SBI General, etc.).',
    'Return ONLY valid JSON matching the exact schema below. Do NOT guess missing fields; use "" for unknown strings, null for unknown numbers, and false for add-ons not opted.',
    'CRITICAL ACCOUNTING RULES:',
    '- basicPremium: NET Basic Own Damage (OD) premium AFTER insurer/OD/SIP discounts, BEFORE Add-Ons and BEFORE NCB discount.',
    '- addOnPremium: NET Add-On covers premium AFTER any add-on / nil-dep discounts (exclude Basic OD and Liability).',
    '- premiumOfNcb: NCB (No Claim Bonus) discount amount as a positive number (e.g., 2940.20).',
    '- thirdPartyPremium: Liability / TP total EXCLUDING Owner-Driver CPA (i.e., Basic TP + Unnamed Passenger PA + LL Paid Driver).',
    '- paPremium: Compulsory PA Cover for Owner-Driver (CPA) premium only.',
    '- taxAmount: Total GST (IGST or CGST+SGST).',
    '- totalPremiumAmount: Final payable Total Amount printed on policy (including GST & stamp duty rounding).',
    '- Dates MUST be YYYY-MM-DD format.',
    '- If Package/Bundled 1-year policy has one Period of Insurance, set policyStartDate, odStartDate, tpStartDate, paStartDate (if PA opted) to start date and matching end dates, with tenure "1".',
    '- If New car bundled policy has 1-year OD and 3-year TP, set odTenure "1" and tpTenure "3" with respective dates.',
    '- Set hasOwnDamage / hasThirdParty / hasPaCover to "Yes" or "No".',
    '- Check add-on flags ONLY if explicitly included/opted in the Schedule of Premium or Policy Schedule.',
    '- Put helpful clarifications (like stamp duty rounding, insurer discount math, or missing data) into "notes".',
    'JSON Schema:',
    '{',
    '  "nameOfCompany": "", "policyNo": "", "registrationNo": "", "engineNo": "", "chassisNo": "", "vehicleName": "",',
    '  "policyStartDate": "YYYY-MM-DD",',
    '  "hasOwnDamage": "Yes", "odTenure": "1", "odStartDate": "", "odEndDate": "",',
    '  "hasThirdParty": "Yes", "tpTenure": "1", "tpPolicyNo": "", "tpStartDate": "", "tpEndDate": "", "tppdLimit": "750000",',
    '  "hasPaCover": "Yes", "paTenure": "1", "paCoverType": "Owner-Driver CPA (₹15 Lakhs)", "paSumInsured": "1500000", "paPremium": null, "paStartDate": "", "paEndDate": "",',
    '  "idvValue": null, "basicPremium": null, "addOnPremium": null, "thirdPartyPremium": null, "premiumOfNcb": null, "taxAmount": null, "totalPremiumAmount": null,',
    '  "claimedLastYear": "No", "policyInclusiveOfNcb": "No", "cashlessPolicy": "Yes",',
    '  "depreciationReimbursement": false, "engineSecure": false, "consumableExpenses": false, "personalBelonging": false,',
    '  "roadsideAssistance": false, "keyReplacement": false, "returnToInvoice": false, "emergencyTransportHotel": false,',
    '  "notes": ""',
    '}'
  ].join('\n');

  var endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  var payload = {
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: detectedMime, data: cleanBase64 } }
      ]
    }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json'
    }
  };

  var res;
  try {
    res = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
  } catch (err) {
    return { status: 'error', message: 'Failed to contact Gemini API: ' + (err.message || err) };
  }

  var code = res.getResponseCode();
  var bodyText = res.getContentText() || '';
  if (code === 429) {
    return {
      status: 'error',
      code: 'RATE_LIMITED',
      message: 'Free-tier Gemini quota limit reached. Wait 1 minute and try again, or fill manually.'
    };
  }
  if (code < 200 || code >= 300) {
    var detail = bodyText.slice(0, 240);
    try {
      var errJson = JSON.parse(bodyText);
      if (errJson && errJson.error && errJson.error.message) detail = errJson.error.message;
    } catch (e) {}
    return { status: 'error', message: 'Gemini API error (' + code + '): ' + detail };
  }

  var parsedEnvelope;
  try {
    parsedEnvelope = JSON.parse(bodyText);
  } catch (e) {
    return { status: 'error', message: 'Unexpected non-JSON response from Gemini API.' };
  }

  var parts = (((parsedEnvelope.candidates || [])[0] || {}).content || {}).parts || [];
  var rawText = parts.map(function (p) { return p.text || ''; }).join('').trim();
  var cleanedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  var extracted;
  try {
    extracted = JSON.parse(cleanedJson);
  } catch (e) {
    return { status: 'error', message: 'Could not parse policy details cleanly. Please enter values manually.' };
  }

  return {
    status: 'success',
    model: model,
    filename: filename || 'policy.pdf',
    data: extracted
  };
}
