import assert from 'node:assert/strict';
import fs from 'node:fs';


import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
const server=http.createServer((req,res)=>{
const relative=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '');
let target=path.resolve('dist',relative);
if(!target.startsWith(path.resolve('dist')+path.sep)||!fs.existsSync(target)||fs.statSync(target).isDirectory())target=path.resolve('dist/index.html');
const ext=path.extname(target);res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'})[ext]||'application/octet-stream');res.end(fs.readFileSync(target));
});
await new Promise(resolve=>server.listen(5180,'127.0.0.1',resolve));
const browser=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',[
'--headless=new','--disable-gpu','--in-process-gpu','--disable-software-rasterizer','--no-sandbox','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=9236',
'--user-data-dir='+path.resolve('artifacts/visual-check-profile'),'about:blank'
],{stdio:['ignore','ignore','pipe'],windowsHide:true});
let browserLog='';browser.stderr.on('data',d=>browserLog+=d);
process.on('exit',()=>{server.close();browser.kill();});
setTimeout(()=>{console.error('Visual check exceeded 50 seconds. '+browserLog.slice(-1500));process.exit(1);},50000).unref();

let tabs;
for (let i = 0; i < 40; i++) {
  try { tabs = await (await fetch('http://127.0.0.1:9236/json/list')).json(); break; }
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

try {
await call('Page.enable');await call('Runtime.enable');await call('Network.enable');await call('Network.setBlockedURLs',{urls:['https://*']});
await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await call('Page.navigate',{url:'http://127.0.0.1:5180/login'});await until('!!document.querySelector("input[type=email]")');
const admin={id:'forms-review',name:'UI Review',email:'forms@example.invalid',role:'admin',permissions:{}};
const cars=Array.from({length:12},(_,i)=>({vehicleId:'DEMO-'+i,carName:'Demo Vehicle '+i,registrationNo:'DEMO '+i,firmName:'Pmmpl',fuelType:'Petrol',hasEmi:i===0,emiNo:i===0?'EMI-DEMO-01':'',hypothecationBank:i===0?'Demo Bank':'',loanAmount:1500000,emiAmount:15000,totalEmis:100,paidEmis:1,paidEmiAmount:15000,emiStartDate:'2026-12-02',lastEmiDate:'2035-03-02'}));
const repair=(i,status)=>({id:'repair-'+i,repairNo:'R-DEMO-'+i,vehicleId:'DEMO-'+i,carName:'Demo Vehicle '+i,firmName:'Pmmpl',registrationNo:'DEMO '+i,repairStatus:status,garage:'Demo Garage',garageName:'Demo Garage',typeOfRepair:'Mechanical',department:'Operations',date:'2026-12-20',repairDate:'2026-12-20',expectedCompletionDate:'2027-01-10',insurance:'Yes',actualDate1:'2026-12-20',...(status==='Approved'?{actualDate2:'2026-12-21'}:{})});
const repairs=[repair(0,'Pending'),repair(1,'Approved'),repair(2,'Pending')];
const offer={id:'offer-0',offerNo:'O-DEMO-0',repairNo:'R-DEMO-0',vehicleId:'DEMO-0',carName:'Demo Vehicle 0',garageName:'Demo Garage',firmName:'Pmmpl',approvalStatus:'Pending',estimatedCost:5000,amount:5000,insurance:'Yes'};
const claim={id:'claim-0',claimNo:'CL-DEMO-0',repairNo:'R-DEMO-0',vehicleId:'DEMO-0',carName:'Demo Vehicle 0',claimStatus:'Pending',dateOfAccident:'2026-12-20',claimType:'Own Damage',insuranceCompany:'Demo Insurer',claimAmount:5000};
const state={cms_users:[admin],cms_cars:cars,cms_repairs:repairs,cms_vendor_offers:[offer],cms_claims:[claim],cms_insurance:[{id:'ins-0',vehicleId:'DEMO-0',carName:'Demo Vehicle 0',policyNo:'DEMO-POLICY',insuranceCompany:'Demo Insurer',date:'2026-01-01',renewalDate:'2027-01-01'}]};
await evaluate(`localStorage.clear();for(const [key,value] of Object.entries(${JSON.stringify(state)}))localStorage.setItem(key,JSON.stringify(value));localStorage.setItem('cms_current_user',${JSON.stringify(JSON.stringify(admin))});`);
async function go(route){await call('Page.navigate',{url:'http://127.0.0.1:5180/'+route});await until(`location.pathname.startsWith('/${route}')&&document.readyState==='complete'&&!!document.querySelector('.page-content')`);}
async function click(text){await evaluate(`(()=>{const b=[...document.querySelectorAll('.page-content button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});b.click()})()`);await until('!!document.querySelector(".modal-box")');await new Promise(r=>setTimeout(r,300));}
async function press(key){await call('Input.dispatchKeyEvent',{type:'keyDown',key,code:key});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code:key});}
await go('purchase-car');await click('Add New Car');
await evaluate('document.querySelector(".modal-body .select-trigger").click()');await until('!!document.querySelector(".select-menu")');
await evaluate('document.querySelectorAll(".select-option")[1].click()');
await until(`document.querySelector('.modal-body select').value!==''`);
assert.ok(await evaluate(`(()=>{const f=document.querySelector('.modal-body .select-control');return f.querySelector('.select-value').textContent===f.querySelector('select').selectedOptions[0].textContent})()`),'Controlled value and label differ');
await evaluate(`(()=>{const f=[...document.querySelectorAll('.modal-body .form-group')].find(f=>f.querySelector('.form-label')?.textContent.includes('Fuel'));f.querySelector('button').focus();})()`);
await press('ArrowDown');await until('!!document.querySelector(".select-menu")');await press('ArrowDown');await press('Enter');
await until(`!document.querySelector('.select-menu')`);
assert.ok(await evaluate(`(()=>{const f=[...document.querySelectorAll('.modal-body .form-group')].find(f=>f.querySelector('.form-label')?.textContent.includes('Fuel'));return f.querySelector('select').value!==''&&f.querySelector('.select-value').textContent===f.querySelector('select').value})()`),'Keyboard selection did not update form');
await press('ArrowDown');await until('!!document.querySelector(".select-menu")');await press('Escape');await until('!document.querySelector(".select-menu")');
await go('car-repair');await click('New Repair');
await evaluate('document.querySelector(".modal-body .select-trigger").click()');await until('!!document.querySelector(".select-search input")');
await evaluate(`(()=>{const input=document.querySelector('.select-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'zzzz');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
await until('!!document.querySelector(".select-no-results")');
await evaluate(`(()=>{const input=document.querySelector('.select-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Vehicle 11');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
await until('document.querySelectorAll(".select-option").length===1');
const searchShot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/forms-search-dropdown-mobile.png',Buffer.from(searchShot.data,'base64'));
await evaluate('document.querySelector(".select-option").click()');await until(`document.querySelector('.modal-body select').value==='DEMO-11'`);
assert.ok(await evaluate(`document.querySelector('.modal-body .select-value').textContent.includes('Demo Vehicle 11')`),'Controlled car selection was not updated');
await evaluate('document.querySelector(".modal-body .select-trigger").click()');await until('!!document.querySelector(".select-menu")');
await call('Emulation.setDeviceMetricsOverride',{width:390,height:430,deviceScaleFactor:1,mobile:true});await new Promise(r=>setTimeout(r,250));
const r=await evaluate(`(()=>{const r=document.querySelector('.select-menu').getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}})()`);
assert.ok(r.left>=0&&r.right<=390&&r.top>=0&&r.bottom<=430,'Dropdown does not fit short viewport: '+JSON.stringify(r));
await evaluate('document.querySelector(".modal-title").dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}))');await until('!document.querySelector(".select-menu")');
assert.equal(errors.length,0,errors.join('; '));console.log('PASS: controlled change handlers, keyboard selection, Escape, search/no-results, controlled car selection, outside close and short viewport.');
}finally{socket.close();browser.kill();server.close();}
