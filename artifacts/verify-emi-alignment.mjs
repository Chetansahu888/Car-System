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
await call('Page.enable');await call('Runtime.enable');await call('Network.enable');
await call('Network.setBlockedURLs',{urls:['https://*']});
await call('Page.navigate',{url:'http://127.0.0.1:5180/login'});
await until('!!document.querySelector("input[type=email]")');
const admin={id:'emi-layout-review',name:'Super Admin',email:'review@example.invalid',role:'admin',permissions:{}};
const loan={vehicleId:'DEMO-01',emiNo:'EMI-DEMO-01',carName:'Demo Vehicle',registrationNo:'DEMO 01',firmName:'Demo Firm',hasEmi:true,hypothecationBank:'Demo Bank',loanAmount:1500000,emiAmount:15000,totalEmis:100,paidEmis:1,paidEmiAmount:15000,emiStartDate:'2026-12-02',lastEmiDate:'2035-03-02'};
await evaluate(`localStorage.clear();localStorage.setItem('cms_users',${JSON.stringify(JSON.stringify([admin]))});localStorage.setItem('cms_current_user',${JSON.stringify(JSON.stringify(admin))});localStorage.setItem('cms_cars',${JSON.stringify(JSON.stringify([loan]))});`);
await call('Page.navigate',{url:'http://127.0.0.1:5180/vehicle-emi'});
await until('!!document.querySelector(".emi-search-filters select")');
const results=[];
for(const width of [320,360,390,430,768,1024,1440]){
await call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<=768});
await new Promise(r=>setTimeout(r,350));
const state=await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,controls:[...document.querySelectorAll('.emi-page-actions .btn,.emi-summary .stat-card,.emi-search-filters select')].map(e=>({text:e.textContent.trim().slice(0,45),left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right})),columns:getComputedStyle(document.querySelector('.emi-summary')).gridTemplateColumns})`);
assert.ok(state.scroll<=state.width,'Page overflows at '+width);
for(const control of state.controls)assert.ok(control.left>=0&&control.right<=width+1,JSON.stringify(control)+' out of viewport at '+width);
results.push(state);
if(width===390||width===1440){const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/emi-aligned-'+width+'.png',Buffer.from(shot.data,'base64'));}
}
await call('Emulation.setDeviceMetricsOverride',{width:390,height:1000,deviceScaleFactor:1,mobile:true});
await evaluate(`const tabs=document.querySelector('.emi-filter-tabs');tabs.scrollLeft=tabs.scrollWidth;`);
assert.ok(await evaluate(`document.querySelector('.emi-filter-tabs').scrollLeft>0`),'Filter tabs cannot scroll');
await evaluate(`const button=Array.from(document.querySelectorAll('.emi-filter-tabs button')).find(b=>b.textContent.includes('Paid EMI History'));button.click()`);
await until(`document.querySelector('.emi-filter-tabs button:nth-child(4)').style.fontWeight==='800'`);
assert.equal(errors.length,0,errors.join('; '));
fs.writeFileSync('artifacts/emi-alignment-check.json',JSON.stringify({status:'passed',viewports:results,checks:['Populated loan with Indian currency amounts','Action buttons fit','Summary cards fit','Bank filter fits','EMI tabs scroll and switch','No runtime errors']},null,2));
console.log('PASS: populated EMI page at 320, 360, 390, 430, 768, 1024, 1440px; buttons/cards/bank filter contained; tabs scroll and switch; no runtime errors.');
}finally{socket.close();browser.kill();server.close();}
