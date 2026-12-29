import assert from 'node:assert/strict';
import fs from 'node:fs';

let tabs;
for (let i = 0; i < 40; i++) {
  try { tabs = await (await fetch('http://127.0.0.1:9224/json/list')).json(); break; }
  catch (error) { if (i === 39) throw error; await new Promise(resolve => setTimeout(resolve, 100)); }
}
const socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map();
const errors = [];
socket.addEventListener('message', event => {
  const response = JSON.parse(event.data);
  if (response.method === 'Runtime.exceptionThrown') errors.push(response.params.exceptionDetails.text);
  if (pending.has(response.id)) {
    const { resolve, reject } = pending.get(response.id);
    pending.delete(response.id);
    if (response.error) reject(Error(response.error.message)); else resolve(response.result);
  }
});
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expression) {
  const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw Error(response.exceptionDetails.text);
  return response.result.value;
}
async function until(expression) {
  for (let i = 0; i < 80; i++) {
    if (await evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('Timed out: ' + expression);
}
const cars = [
  { vehicleId: 'DEMO-1', carName: 'Demo Car One', registrationNo: 'DEMO 01', nameOfCompany: 'Demo Insurer One' },
  { vehicleId: 'DEMO-2', carName: 'Demo Car Two', registrationNo: 'DEMO 02', insuranceCompany: 'Demo Insurer Two' },
  { vehicleId: 'DEMO-3', carName: 'Demo Car Three', registrationNo: 'DEMO 03' },
  { vehicleId: 'DEMO-4', carName: 'Legacy Car', registrationNo: 'DEMO 04', nameOfCompany: 'Old Car Insurer' },
  { vehicleId: 'DEMO-5', carName: 'Fallback Car', registrationNo: 'DEMO 05', nameOfCompany: 'Fallback Insurer' },
];
const policies = [
  { insuranceId: 'INS-DEMO-4', registrationNo: 'demo-04', nameOfCompany: 'Legacy Policy Insurer', hasOwnDamage: 'Yes', odEndDate: '2020-01-01', hasThirdParty: 'No', hasPaCover: 'No' },
  { insuranceId: 'INS-DEMO-5', vehicleId: 'DEMO-5', hasOwnDamage: 'Yes', odEndDate: '2020-01-01', hasThirdParty: 'No', hasPaCover: 'No' },
];
async function closeModal() {
  await evaluate('document.querySelector(".modal-header button").click()');
  await until('!document.querySelector(".modal-box")');
}
async function openRow(vehicleId, action) {
  await evaluate(`Array.from(document.querySelectorAll('tbody tr')).find(r=>r.textContent.includes(${JSON.stringify(vehicleId)})).querySelector(${JSON.stringify(action === 'add' ? '.btn.btn-xs.btn-outline' : 'button[title*="Click to renew"]')}).click()`);
  await until('!!document.querySelector(".modal-box form")');
}
const companyExpression = `Array.from(document.querySelectorAll('.modal-body .form-group')).find(g=>g.querySelector('label')?.textContent.startsWith('Insurance Company')).querySelector('input').value`;
try {
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['https://*'] });
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url: 'http://127.0.0.1:5173/login' });
  await until('!!document.querySelector("input")');
  const user = { id: 'prefill-demo', name: 'Prefill Demo', email: 'prefill@example.invalid', role: 'admin', permissions: {} };
  const seed = { cms_current_user: user, cms_users: [user], cms_cars: cars, cms_insurance: policies };
  await evaluate(`Object.entries(${JSON.stringify(seed)}).forEach(([key,value])=>localStorage.setItem(key,JSON.stringify(value)))`);
  await call('Page.navigate', { url: 'http://127.0.0.1:5173/insurance' });
  await until('document.querySelectorAll("tbody tr").length === 5');
  for (const [id, company] of [['DEMO-1', 'Demo Insurer One'], ['DEMO-2', 'Demo Insurer Two'], ['DEMO-3', '']]) {
    await openRow(id, 'add');
    assert.equal(await evaluate('document.querySelector(".modal-body select").value'), id);
    assert.equal(await evaluate(companyExpression), company);
    assert.equal(await evaluate('document.querySelector(".modal-body input[type=date]").value'), '');
    if (id === 'DEMO-1') {
      const shot = await call('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(new URL('insurance-prefill.png', import.meta.url), Buffer.from(shot.data, 'base64'));
    }
    await closeModal();
  }
  await evaluate(`Array.from(document.querySelectorAll('.page-header button')).find(b=>b.textContent.includes('Add Insurance')).click()`);
  await until('!!document.querySelector(".modal-box form")');
  assert.equal(await evaluate('document.querySelector(".modal-body select").value'), '');
  assert.equal(await evaluate(companyExpression), '');
  for (const [id, company] of [['DEMO-2', 'Demo Insurer Two'], ['DEMO-3', '']]) {
    await evaluate(`(() => {const select=document.querySelector('.modal-body select'); select.value=${JSON.stringify(id)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`document.querySelector('.modal-body select').value === ${JSON.stringify(id)}`);
    assert.equal(await evaluate(companyExpression), company);
  }
  await closeModal();
  for (const [id, company, policyId] of [['DEMO-4', 'Legacy Policy Insurer', 'INS-DEMO-4'], ['DEMO-5', 'Fallback Insurer', 'INS-DEMO-5']]) {
    await openRow(id, 'renew');
    assert.equal(await evaluate(companyExpression), company);
    assert.ok(await evaluate(`document.querySelector('.modal-body').textContent.includes(${JSON.stringify(policyId)})`));
    await closeModal();
  }
  assert.deepEqual(errors, []);
  // Only open forms; never submit or contact connected services.
  assert.deepEqual(await evaluate('JSON.parse(localStorage.getItem("cms_insurance"))'), policies);
  console.log('PASS: row vehicle/company prefill, company alias, missing company, clean header Add, vehicle switching, registration-matched renewal, renewal company fallback; no saves or runtime errors.');
} finally {
  await call('Browser.close').catch(() => {});
  socket.close();
}
