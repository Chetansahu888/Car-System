import fs from 'node:fs';
import assert from 'node:assert/strict';
import { workflowPages, workflowRoutes } from '../src/components/shared/workflowGuideData.js';

assert.equal(workflowPages.length, 14);
const ids = new Set(workflowPages.map(page => page.id));
for (const page of workflowPages) {
  assert.ok(page.fields.length && page.steps.length && page.when && page.ready && page.result);
  for (const next of page.next) assert.ok(ids.has(next));
}
for (const route of workflowRoutes) for (const id of route.pages) assert.ok(ids.has(id));
let tabs;
for(let retry=0; retry<30; retry++) {
  try { tabs = await (await fetch('http://127.0.0.1:9224/json/list')).json(); break; }
  catch(error) { if(retry===29) throw error; await new Promise(resolve=>setTimeout(resolve,100)); }
}
const tab = tabs.find(item => item.type === 'page');
const socket = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map();
const errors = [];
socket.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  if (pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(Error(message.error.message)); else resolve(message.result);
  }
});
function call(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
  return result.result.value;
}
async function until(expression) {
  for (let i = 0; i < 80; i++) {
    if (await evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw Error('Timed out: ' + expression);
}
async function screenshot(name) {
  const result = await call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(new URL(name, import.meta.url), Buffer.from(result.data, 'base64'));
}
try {
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  // Use synthetic local data; prevent all outgoing service calls during UI verification.
  await call('Network.setBlockedURLs', { urls: ['https://*'] });
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url: 'http://127.0.0.1:5173/login' });
  await until('!!document.querySelector("input")');
  const admin = { id: 'guide-demo', name: 'Training Demo', email: 'training@example.invalid', password: 'demo-only', department: 'Operations', role: 'admin', permissions: {} };
  await evaluate(`localStorage.setItem('cms_users', ${JSON.stringify(JSON.stringify([admin]))}); localStorage.setItem('cms_current_user', ${JSON.stringify(JSON.stringify(admin))});`);
  await call('Page.navigate', { url: 'http://127.0.0.1:5173/users' });
  await until('document.querySelectorAll(".wg-page-list button").length === 14');
  assert.ok(await evaluate('!!document.querySelector(".data-table-container + .workflow-guide")'));
  for (const page of workflowPages) {
    await evaluate(`Array.from(document.querySelectorAll('.wg-page-list button')).find(b => b.querySelector('b').textContent === ${JSON.stringify(page.title)}).click()`);
    await until(`document.querySelector('.wg-detail-heading h3')?.textContent === ${JSON.stringify(page.title)}`);
    assert.equal(await evaluate('document.querySelector(".wg-detail-heading a")?.getAttribute("href")'), page.path);
    await evaluate('document.getElementById("wg-tab-fields").click()');
    await until('!!document.querySelector(".wg-field-list")');
    assert.equal(await evaluate('document.querySelectorAll(".wg-field-list>div").length'), page.fields.length);
    await evaluate('document.getElementById("wg-tab-steps").click()');
    await until('!!document.querySelector(".wg-steps")');
    assert.equal(await evaluate('document.querySelectorAll(".wg-steps li").length'), page.steps.length);
  }
  await evaluate(`const select=document.querySelector('.wg-work-select select'); select.value='repair'; select.dispatchEvent(new Event('change', {bubbles:true}));`);
  await until('document.querySelector(".wg-detail-heading h3").textContent === "Car Repair"');
  await screenshot('workflow-user-management.png');
  const bounds = await evaluate('(() => { const r=document.querySelector(".workflow-guide").getBoundingClientRect(); return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}; })()');
  const guideImage = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: bounds });
  fs.writeFileSync(new URL('workflow-professional.png', import.meta.url), Buffer.from(guideImage.data, 'base64'));
  // Search is independent from the users table search.
  await evaluate(`const input = document.querySelector('.wg-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Fastag'); input.dispatchEvent(new Event('input', { bubbles: true }));`);
  await until('document.querySelector(".wg-detail-heading h3").textContent === "Fastag"');
  const staff = { ...admin, id: 'guide-staff', role: 'user', permissions: { ...Object.fromEntries(workflowPages.map(page => [page.id, 'none'])), insurance: 'view' } };
  await evaluate(`localStorage.setItem('cms_users', ${JSON.stringify(JSON.stringify([staff]))}); localStorage.setItem('cms_current_user', ${JSON.stringify(JSON.stringify(staff))});`);
  await call('Page.navigate', { url: 'http://127.0.0.1:5173/workflow-guide' });
  await until('document.querySelectorAll(".wg-page-list button").length === 14');
  assert.equal(await evaluate('!!document.querySelector(".wg-detail-heading a")'), false);
  await evaluate(`Array.from(document.querySelectorAll('.wg-page-list button')).find(b=>b.querySelector('b').textContent === 'Insurance').click()`);
  await until('!!document.querySelector(".wg-permission")');
  assert.equal(await evaluate('document.querySelector(".wg-detail-heading a").getAttribute("href")'), '/insurance');
  await evaluate(`Array.from(document.querySelectorAll('.wg-page-list button')).find(b=>b.querySelector('b').textContent === 'User Management').click()`);
  await until('document.querySelector(".wg-detail-heading h3").textContent === "User Management"');
  assert.equal(await evaluate('!!document.querySelector(".wg-detail-heading a")'), false);
  await evaluate(`Array.from(document.querySelectorAll('.wg-page-list button')).find(b=>b.querySelector('b').textContent === 'Accident / Insurance Claims').click()`);
  await evaluate('document.getElementById("wg-tab-steps").click()');
  await until('document.querySelectorAll(".wg-claim-stages span").length === 4');
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await new Promise(resolve => setTimeout(resolve, 300));
  console.log('Mobile dimensions:', await evaluate('({ inner: window.innerWidth, document: document.documentElement.scrollWidth, guide: document.querySelector(".workflow-guide").getBoundingClientRect().width })'));
  assert.ok(await evaluate('document.querySelector(".workflow-guide").scrollWidth <= document.querySelector(".workflow-guide").clientWidth'), 'Guide overflows horizontally on mobile');
  assert.ok(await evaluate('document.querySelector(".workflow-guide").getBoundingClientRect().right <= 390'), 'Guide extends beyond the mobile screen');
  await screenshot('workflow-guide-mobile.png');
  assert.deepEqual(errors, []);
  console.log('PASS: 14 pages, links, repair journey, search, staff access, View Only, four claim stages, guide mobile width; no runtime errors.');
} finally {
  await call('Browser.close').catch(() => {});
  socket.close();
}
