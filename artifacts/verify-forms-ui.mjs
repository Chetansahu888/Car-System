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
const cases=[
['purchase-car','Add New Car'],['vehicle-emi','@Edit EMI Details'],['insurance','Add Insurance'],['insurance','Renew Policy'],['car-repair','New Repair'],['challans','Issue Challan'],['fastags','Add Fastag'],['vendor-offers','Offer'],['approvals','Approve'],['delivery','Deliver Car'],['accident-claims/claim-of-accident','Submit Claim'],['accident-claims/claim-of-accident','@Edit Claim Details'],['users','Add User']
];
const report=[];
async function clickText(text,scope='.page-content'){
await evaluate(`(()=>{const target=[...document.querySelectorAll(${JSON.stringify(scope+' button')})].find(b=>!b.disabled&&(${JSON.stringify(text)}.startsWith('@')?b.title===${JSON.stringify(text)}.slice(1):b.textContent.trim()===${JSON.stringify(text)}));if(!target)throw Error('Button not found: '+${JSON.stringify(text)});target.click();})()`);
}
async function chooseFirst(){
await evaluate(`document.querySelector('.modal-body .select-trigger').click()`);await until('!!document.querySelector(".select-menu")');
await evaluate(`document.querySelectorAll('.select-option')[1].click()`);
}
for(const [route,action] of cases){
await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await call('Page.navigate',{url:'http://127.0.0.1:5180/'+route});await until(`location.pathname.startsWith('/${route}') && document.readyState==='complete' && !!document.querySelector('.page-content')`);await new Promise(r=>setTimeout(r,150));
await clickText(action);await until('!!document.querySelector(".modal-box")');
if(route==='challans'){await chooseFirst();await clickText('Continue','.modal-box');await until(`document.querySelector('.modal-title').textContent.includes('Confirmation')`);await clickText('Yes, Proceed','.modal-box');await until('!!document.querySelector(".modal-box form")');}
await new Promise(r=>setTimeout(r,300));
const layouts=[];
for(const width of [320,390,768,1440]){
await call('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<=768});await new Promise(r=>setTimeout(r,200));
const layout=await evaluate(`(()=>{const box=document.querySelector('.modal-box'),body=document.querySelector('.modal-body'),rect=box.getBoundingClientRect();return {width:innerWidth,left:rect.left,right:rect.right,bottom:rect.bottom,bodyWidth:body.clientWidth,bodyScroll:body.scrollWidth};})()`);
assert.ok(layout.left>=0&&layout.right<=width+1&&layout.bottom<=845,'Dialog outside viewport '+JSON.stringify({route,action,layout}));
assert.ok(layout.bodyScroll<=layout.bodyWidth+1,'Form horizontal overflow '+JSON.stringify({route,action,layout}));layouts.push(layout);
}
await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
const dropdowns=await evaluate('document.querySelectorAll(".modal-body .select-control").length');
let checked=0;
for(let index=0;index<dropdowns;index++){
const state=await evaluate(`(()=>{const field=document.querySelectorAll('.modal-body .select-control')[${index}];if(!field||field.querySelector('button').disabled)return null;field.scrollIntoView({block:'center',behavior:'instant'});return {options:field.querySelector('select').options.length};})()`);
if(!state)continue;
await new Promise(r=>setTimeout(r,60));
await evaluate(`document.querySelectorAll('.modal-body .select-control')[${index}].querySelector('button').click()`);await until('!!document.querySelector(".select-menu")');
const bounds=await evaluate(`(()=>{const r=document.querySelector('.select-menu').getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,count:document.querySelectorAll('.select-option').length};})()`);
assert.ok(bounds.left>=0&&bounds.right<=391&&bounds.top>=0&&bounds.bottom<=845,'Dropdown outside viewport '+JSON.stringify({route,action,index,bounds}));
assert.equal(bounds.count,state.options,'Options changed on '+route);
if(route==='purchase-car'&&index===0){const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/forms-firm-dropdown-mobile.png',Buffer.from(shot.data,'base64'));}
await evaluate(`document.querySelectorAll('.modal-body .select-control')[${index}].querySelector('button').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);await until('!document.querySelector(".select-menu")');checked++;
}
report.push({route,action,layouts,dropdownsChecked:checked});
console.log('PASS '+route+' / '+action+' : '+checked+' dropdowns; form fits 320-1440px');
}
await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await call('Page.navigate',{url:'http://127.0.0.1:5180/purchase-car'});await until('location.pathname==="/purchase-car"&&document.readyState==="complete"&&!!document.querySelector(".page-content")');await clickText('Add New Car');await until('!!document.querySelector(".employee-combobox input")');
await evaluate(`document.querySelector('.employee-combobox input').scrollIntoView({block:'center',behavior:'instant'});document.querySelector('.employee-combobox button[title="Toggle list"]').click()`);await until('!!document.querySelector(".employee-options")');
assert.ok(await evaluate('document.querySelector(".modal-body").scrollWidth<=document.querySelector(".modal-body").clientWidth+1'),'Employee dropdown overflows form');
await call('Page.navigate',{url:'http://127.0.0.1:5180/report'});await until('location.pathname==="/report"&&document.readyState==="complete"&&!!document.querySelector(".report-vehicle-combobox input")');await evaluate('document.querySelector(".report-vehicle-combobox .lucide-chevron-down").parentElement.click()');await until('!!document.querySelector(".report-vehicle-options")');
assert.ok(await evaluate('document.querySelector(".report-vehicle-options").getBoundingClientRect().right<=innerWidth'),'Report dropdown overflows viewport');
console.log('PASS employee and report vehicle-search dropdowns');
assert.equal(errors.length,0,errors.join('; '));
fs.writeFileSync('artifacts/forms-ui-check.json',JSON.stringify({status:'passed',forms:report},null,2));
}finally{socket.close();browser.kill();server.close();}
