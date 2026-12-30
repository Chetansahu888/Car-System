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

function getTokenCacheKey(token) {
  if (typeof Utilities !== 'undefined' && Utilities.computeDigest) {
    var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token);
    var hex = digest.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
    return 'tok_' + hex.slice(0, 32);
  }
  return 'tok_' + String(token).slice(-32);
}

function verifyCarSystemSession(token, props) {
  var cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, message: 'Please sign in again before using PDF Auto-Fill.' };
  }
  // Cache verified tokens for 5 min to save 1.5–4s round-trip per PDF upload.
  var cache = (typeof CacheService !== 'undefined' && CacheService.getScriptCache) ? CacheService.getScriptCache() : null;
  var cacheKey = getTokenCacheKey(cleanToken);
  if (cache && cache.get(cacheKey) === '1') {
    return { ok: true, cached: true };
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
      if (cache) cache.put(cacheKey, '1', 300);
      return { ok: true, user: json.user };
    }
    return { ok: false, message: (json && json.message) || 'Please sign in again before using PDF Auto-Fill.' };
  } catch (err) {
    return { ok: false, message: 'Unexpected session verification response.' };
  }
}

function handleStandaloneParseInsurancePdf(token, fileData, mimeType, filename) {
  var startedAt = Date.now();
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
  var preferredModel = String(props.getProperty('GEMINI_MODEL') || '').trim();
  var candidateModels = [];
  if (preferredModel) candidateModels.push(preferredModel);
  ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'].forEach(function (m) {
    if (candidateModels.indexOf(m) < 0) candidateModels.push(m);
  });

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
    '- CRITICAL CHECK: (basicPremium + addOnPremium - premiumOfNcb + thirdPartyPremium + paPremium + taxAmount) MUST equal totalPremiumAmount (within ₹5 rounding). Double-check before returning JSON.',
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

  var buildPayload = function (useLowThinking) {
    var generationConfig = {
      temperature: 0,
      responseMimeType: 'application/json'
    };
    if (useLowThinking) {
      generationConfig.thinkingConfig = {
        thinkingLevel: 'low',
        includeThoughts: false
      };
    }
    return {
      contents: [{
        parts: [
          { text: prompt },
          { inline_data: { mime_type: detectedMime, data: cleanBase64 } }
        ]
      }],
      generationConfig: generationConfig
    };
  };

  var callGemini = function (modelName, useLowThinking) {
    var endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelName) + ':generateContent';
    return UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey },
      payload: JSON.stringify(buildPayload(useLowThinking)),
      muteHttpExceptions: true
    });
  };

  var res = null;
  var model = candidateModels[0];
  var lastCode = 0;
  var lastBody = '';
  var attemptErrors = [];
  for (var i = 0; i < candidateModels.length; i++) {
    model = candidateModels[i];
    var tryLowThinking = model.indexOf('3.8') >= 0 || model.indexOf('3.6') >= 0;
    try {
      res = callGemini(model, tryLowThinking);
      if (tryLowThinking && res.getResponseCode() === 400 && String(res.getContentText() || '').toLowerCase().indexOf('thinking') >= 0) {
        res = callGemini(model, false);
      }
      // Retry once after a short backoff on transient 503 high-demand spike on primary model.
      if (i === 0 && res.getResponseCode() === 503 && typeof Utilities !== 'undefined' && Utilities.sleep) {
        Utilities.sleep(1200);
        res = callGemini(model, tryLowThinking);
      }
    } catch (err) {
      lastCode = 0;
      lastBody = String(err.message || err);
      attemptErrors.push(model + ': ' + lastBody);
      continue;
    }
    lastCode = res.getResponseCode();
    lastBody = res.getContentText() || '';
    if (lastCode >= 200 && lastCode < 300) {
      break;
    }
    var shortMsg = lastBody.slice(0, 140);
    try {
      var parsedErr = JSON.parse(lastBody);
      if (parsedErr && parsedErr.error && parsedErr.error.message) shortMsg = parsedErr.error.message;
    } catch (e) {}
    attemptErrors.push(model + ' (' + lastCode + '): ' + shortMsg);
    // Automatically fall back to next active model on overload (503/500), quota (429), or unknown model (404).
    if ([429, 404, 500, 503].indexOf(lastCode) >= 0 && i < candidateModels.length - 1) {
      continue;
    }
    break;
  }

  if (!res) {
    return { status: 'error', message: 'Failed to contact Gemini API: ' + attemptErrors.join(' | ') };
  }

  var code = lastCode;
  var bodyText = lastBody;
  if (code === 429) {
    return {
      status: 'error',
      code: 'RATE_LIMITED',
      message: 'Free-tier Gemini quota limit reached. Wait 1 minute and try again, or fill manually.'
    };
  }
  if (code < 200 || code >= 300) {
    return { status: 'error', message: 'All Gemini models failed — ' + attemptErrors.join(' | ') };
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
    durationMs: Date.now() - startedAt,
    data: extracted
  };
}
