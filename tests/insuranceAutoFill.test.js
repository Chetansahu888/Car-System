import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  normalizeRegNo,
  matchVehicleFromPolicy,
  normalizeParsedPolicy,
  applyParsedPolicyToForm,
  checkPolicyMath,
  computeLineItemTotals,
  trimPdfForParsing,
  bytesToDataUrl,
} from '../src/utils/insuranceAutoFill.js';

test('normalizes and matches Oriental Insurance PDF values & vehicle cleanly', () => {
  const cars = [
    { vehicleId: 'CAR-0001', carName: 'Innova', registrationNo: 'CG-04-AB-1111' },
    { vehicleId: 'CAR-0007', carName: 'HYUNDAI TUCSON', registrationNo: 'CG-04-NZ-9828', engineNo: 'D4HDNH733074' },
  ];
  const oriental = {
    nameOfCompany: 'The Oriental Insurance Company Limited',
    policyNo: '224600/31/2027/11546',
    registrationNo: 'CG 04 NZ 9828',
    policyStartDate: '16/11/2026',
    hasOwnDamage: 'Yes',
    odTenure: '1',
    odStartDate: '16/11/2026',
    odEndDate: '15/11/2027',
    hasThirdParty: 'Yes',
    tpTenure: '1',
    tpStartDate: '16/11/2026',
    tpEndDate: '15/11/2027',
    hasPaCover: 'Yes',
    paTenure: '1',
    paPremium: 320,
    paStartDate: '16/11/2026',
    paEndDate: '15/11/2027',
    idvValue: '20,87,388',
    basicPremium: 6978,
    addOnPremium: 39650,
    thirdPartyPremium: 8147,
    premiumOfNcb: 2940.2,
    taxAmount: 9388,
    totalPremiumAmount: 61543,
    claimedLastYear: 'No',
    policyInclusiveOfNcb: 'Yes',
    cashlessPolicy: 'Yes',
    depreciationReimbursement: true,
    engineSecure: true,
    consumableExpenses: true,
    personalBelonging: true,
    roadsideAssistance: true,
    keyReplacement: true,
    returnToInvoice: true,
    emergencyTransportHotel: false,
  };

  assert.equal(normalizeRegNo('CG 04 NZ 9828'), 'CG04NZ9828');
  const matched = matchVehicleFromPolicy(cars, oriental);
  assert.equal(matched?.vehicleId, 'CAR-0007');

  const form = applyParsedPolicyToForm({ vehicleId: '', odStartDate: '', tpTenure: '3' }, oriental, matched);
  assert.equal(form.vehicleId, 'CAR-0007');
  assert.equal(form.date, '2026-11-16');
  assert.equal(form.odStartDate, '2026-11-16');
  assert.equal(form.odEndDate, '2027-11-15');
  assert.equal(form.tpTenure, '1');
  assert.equal(form.idvValue, '2087388');
  assert.equal(form.basicPremium, '6978');
  assert.equal(form.addOnPremium, '39650');
  assert.equal(form.premiumOfNcb, '2940.2');
  assert.equal(form.thirdPartyPremium, '8147');
  assert.equal(form.paPremium, '320');
  assert.equal(form.taxAmount, '9388');
  assert.equal(form.totalPremiumAmount, '61543');
  assert.equal(form.totalPremiumToBePaid, '61543');
  assert.equal(form.depreciationReimbursement, true);
  assert.equal(form.emergencyTransportHotel, false);

  // Check exact net total matches PDF Gross Premium (52155)
  const net = Number(form.basicPremium) + Number(form.addOnPremium) - Number(form.premiumOfNcb) + Number(form.thirdPartyPremium) + Number(form.paPremium);
  assert.equal(Math.round(net), 52155);
  assert.equal(Math.round(net) + Number(form.taxAmount), 61543);
  assert.equal(checkPolicyMath(form).ok, true);

  // Verify wrong mental math from lite model (15319 + 48197) gets flagged!
  const wrongMath = checkPolicyMath({ ...form, basicPremium: '15319', addOnPremium: '48197' });
  assert.equal(wrongMath.ok, false);
  assert.ok(wrongMath.message.includes('Breakdown mismatch'));

  // Positive NCB auto-sets policyInclusiveOfNcb to Yes
  assert.equal(normalizeParsedPolicy({ premiumOfNcb: 2940.2, policyInclusiveOfNcb: 'No' }).policyInclusiveOfNcb, 'Yes');
});

test('untaken covers clear dates and missing values stay safe', () => {
  const normalized = normalizeParsedPolicy({ hasOwnDamage: 'No', odStartDate: '2026-01-01', odEndDate: '2026-12-31' });
  const form = applyParsedPolicyToForm({ odStartDate: '2025-01-01', odEndDate: '2025-12-31', nameOfCompany: 'Existing' }, normalized);
  assert.equal(form.hasOwnDamage, 'No');
  assert.equal(form.odStartDate, '');
  assert.equal(form.odEndDate, '');
  assert.equal(form.nameOfCompany, 'Existing');
});

test('Code.gs parse_insurance_pdf enforces session auth, missing key guard, and parses Gemini JSON', () => {
  const props = new Map();
  let fetchResponse = { code: 200, body: '{}' };
  let lastFetch = null;
  const ctx = vm.createContext({
    console,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => props.get(k) ?? null,
        setProperty: (k, v) => props.set(k, v),
        deleteProperty: k => props.delete(k),
      }),
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        lastFetch = { url, opts };
        return { getResponseCode: () => fetchResponse.code, getContentText: () => fetchResponse.body };
      },
    },
  });
  vm.runInContext(fs.readFileSync('google-apps-script/Code.gs', 'utf8'), ctx);
  ctx.handleGetCurrentUser = (_ss, token) => token === 'valid-tok'
    ? { status: 'success', user: { email: 'admin@test', role: 'admin' } }
    : { status: 'unauthorized', message: 'Invalid session' };

  const unauth = ctx.handleParseInsurancePdf({}, 'bad-tok', 'data:application/pdf;base64,JVBERi0=', 'application/pdf', 'p.pdf');
  assert.equal(unauth.status, 'unauthorized');

  const noKey = ctx.handleParseInsurancePdf({}, 'valid-tok', 'data:application/pdf;base64,JVBERi0=', 'application/pdf', 'p.pdf');
  assert.equal(noKey.status, 'error');
  assert.equal(noKey.code, 'MISSING_API_KEY');

  props.set('GEMINI_API_KEY', 'fake-test-key');
  fetchResponse = { code: 429, body: '{"error":{"message":"Quota exceeded"}}' };
  const limited = ctx.handleParseInsurancePdf({}, 'valid-tok', 'data:application/pdf;base64,JVBERi0=', 'application/pdf', 'p.pdf');
  assert.equal(limited.status, 'error');
  assert.equal(limited.code, 'RATE_LIMITED');

  fetchResponse = {
    code: 200,
    body: JSON.stringify({
      candidates: [{
        content: {
          parts: [{ text: '{"nameOfCompany":"Oriental","registrationNo":"CG 04 NZ 9828","totalPremiumAmount":61543}' }],
        },
      }],
    }),
  };
  const ok = ctx.handleParseInsurancePdf({}, 'valid-tok', 'data:application/pdf;base64,JVBERi0=', 'application/pdf', 'oriental.pdf');
  assert.equal(ok.status, 'success');
  assert.equal(ok.model, 'gemini-3.8-flash');
  assert.equal(ok.data.totalPremiumAmount, 61543);
  assert.equal(lastFetch.opts.headers['x-goog-api-key'], 'fake-test-key');
  assert.ok(!lastFetch.url.includes('fake-test-key'), 'API key must be sent in header, not URL');
});

test('standalone PdfParser.gs pings safely, verifies session via main script, and extracts Gemini JSON', () => {
  const props = new Map();
  const calls = [];
  let geminiReply = { code: 200, body: '{}' };
  let sessionReply = { status: 'success', user: { email: 'admin@test', role: 'admin' } };
  const ctx = vm.createContext({
    console,
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: text => ({ text, setMimeType() { return this; } }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => props.get(k) ?? null,
        setProperty: (k, v) => props.set(k, v),
      }),
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        calls.push({ url, opts });
        if (String(url).includes('generativelanguage.googleapis.com')) {
          return { getResponseCode: () => geminiReply.code, getContentText: () => geminiReply.body };
        }
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(sessionReply) };
      },
    },
  });
  vm.runInContext(fs.readFileSync('google-apps-script/PdfParser.gs', 'utf8'), ctx);

  const pingNoKey = JSON.parse(ctx.doGet({ parameter: { action: 'ping' } }).text);
  assert.equal(pingNoKey.status, 'ok');
  assert.equal(pingNoKey.hasKey, false);

  props.set('GEMINI_API_KEY', 'standalone-key');
  const pingWithKey = JSON.parse(ctx.doGet({ parameter: { action: 'ping' } }).text);
  assert.equal(pingWithKey.hasKey, true);

  sessionReply = { status: 'unauthorized', message: 'Expired' };
  const unauth = ctx.handleStandaloneParseInsurancePdf('bad', 'data:application/pdf;base64,JVBERi0=', 'application/pdf', 'p.pdf');
  assert.equal(unauth.status, 'unauthorized');

  sessionReply = { status: 'success', user: { email: 'admin@test', role: 'admin' } };
  geminiReply = {
    code: 200,
    body: JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"nameOfCompany":"Oriental","totalPremiumAmount":61543}' }] } }],
    }),
  };
  const ok = ctx.handleStandaloneParseInsurancePdf('good-tok', 'data:application/pdf;base64,JVBERi0=', 'application/pdf', 'p.pdf');
  assert.equal(ok.status, 'success');
  assert.equal(ok.data.totalPremiumAmount, 61543);
  assert.equal(calls.at(-1).opts.headers['x-goog-api-key'], 'standalone-key');
});

test('trimPdfForParsing sends only first 3 pages and PdfParser.gs falls back on 503 with token cache', async () => {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  for (let i = 0; i < 6; i++) doc.addPage([200, 200]);
  const fullBytes = await doc.save();
  const trimmed = await trimPdfForParsing(fullBytes.buffer, 3);
  assert.equal(trimmed.trimmed, true);
  assert.equal(trimmed.totalPages, 6);
  assert.equal(trimmed.sentPages, 3);
  const outDoc = await PDFDocument.load(trimmed.bytes);
  assert.equal(outDoc.getPageCount(), 3);
  assert.ok(bytesToDataUrl(trimmed.bytes).startsWith('data:application/pdf;base64,'));

  const props = new Map([['GEMINI_API_KEY', 'fast-key']]);
  const cacheMap = new Map();
  let sessionCalls = 0;
  const geminiUrls = [];
  let lastGeminiBody = null;
  const ctx = vm.createContext({
    console,
    Date,
    CacheService: {
      getScriptCache: () => ({
        get: k => cacheMap.get(k) ?? null,
        put: (k, v) => cacheMap.set(k, v),
      }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) ?? null }) },
    UrlFetchApp: {
      fetch: (url, opts) => {
        if (String(url).includes('generativelanguage.googleapis.com')) {
          geminiUrls.push(String(url));
          lastGeminiBody = JSON.parse(opts.payload);
          if (String(url).includes('gemini-3.8-flash')) {
            return { getResponseCode: () => 503, getContentText: () => '{"error":{"message":"High demand"}}' };
          }
          return {
            getResponseCode: () => 200,
            getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"totalPremiumAmount":100}' }] } }] }),
          };
        }
        sessionCalls++;
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ status: 'success', user: { email: 'a@b.c' } }) };
      },
    },
  });
  vm.runInContext(fs.readFileSync('google-apps-script/PdfParser.gs', 'utf8'), ctx);
  const r1 = ctx.handleStandaloneParseInsurancePdf('tok-123', 'data:application/pdf;base64,JVBERi0=', 'application/pdf', 'a.pdf');
  const r2 = ctx.handleStandaloneParseInsurancePdf('tok-123', 'data:application/pdf;base64,JVBERi0=', 'application/pdf', 'b.pdf');
  assert.equal(r1.status, 'success');
  assert.equal(r1.model, 'gemini-3.6-flash');
  assert.equal(r2.status, 'success');
  assert.equal(sessionCalls, 1, 'second upload must reuse cached session token');
  assert.equal(lastGeminiBody.generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.equal(lastGeminiBody.generationConfig.thinkingConfig.includeThoughts, false);
  assert.ok(geminiUrls[0].includes('gemini-3.8-flash'));
  assert.ok(geminiUrls[1].includes('gemini-3.6-flash'));
  assert.equal(typeof r1.durationMs, 'number');
});

test('computeLineItemTotals computes exact deterministic Oriental Insurance premiums from raw PDF rows', () => {
  const rawFromPdf = {
    nameOfCompany: 'The Oriental Insurance Company Limited',
    policyNo: '224600/31/2027/11546',
    registrationNo: 'CG 04 NZ 9828',
    policyStartDate: '2026-11-16',
    hasOwnDamage: 'Yes',
    odStartDate: '2026-11-16',
    odEndDate: '2027-11-15',
    hasThirdParty: 'Yes',
    tpTenure: '1',
    tpStartDate: '2026-11-16',
    tpEndDate: '2027-11-15',
    hasPaCover: 'Yes',
    idvValue: 2087388,
    grossBasicOd: 69781,
    odDiscounts: [{ label: 'SIP DISCOUNT', amount: 62803 }],
    odLoadings: [],
    addOnItems: [
      { label: 'ENGINE PROTECT COVER', amount: 7723 },
      { label: 'ENGINE PROTECT LOADING', amount: 618 },
      { label: 'Consumables', amount: 2922 },
      { label: 'NIL DEPRECIATION POLICY', amount: 31102 },
      { label: 'Key Replacement', amount: 400 },
      { label: 'PERSONAL EFFECTS', amount: 650 },
      { label: 'RETURN TO INVOICE', amount: 8141 },
    ],
    addOnDiscounts: [{ label: 'Motor Add on Cover Discount (Nil.Depreciation)', amount: 11906 }],
    ncbDiscount: 2940.20,
    tpBaseItems: [
      { label: 'BASIC TP COVER', amount: 7897 },
      { label: 'PA-UNNAMED-PASSENGERS', amount: 200 },
      { label: 'LL-PAID DRIVER', amount: 50 },
    ],
    paOwnerDriver: 320,
    gstAmount: 9388,
    stampDuty: 0.50,
    totalPayable: 61543,
  };

  const totals = computeLineItemTotals(rawFromPdf);
  assert.equal(totals.basicPremium, '6978');
  assert.equal(totals.addOnPremium, '39650');
  assert.equal(totals.thirdPartyPremium, '8147');
  assert.equal(totals.paPremium, '320');
  assert.equal(totals.premiumOfNcb, '2940.2');
  assert.equal(totals.taxAmount, '9388');
  assert.equal(totals.totalPremiumAmount, '61543');
  assert.ok(totals.breakdownLines.length >= 3);

  const normalized = normalizeParsedPolicy(rawFromPdf);
  assert.equal(normalized.policyInclusiveOfNcb, 'Yes');
  const form = applyParsedPolicyToForm({}, rawFromPdf);
  assert.equal(checkPolicyMath(form).ok, true);
  assert.equal(checkPolicyMath(form).computedTotal, 61543);
});
