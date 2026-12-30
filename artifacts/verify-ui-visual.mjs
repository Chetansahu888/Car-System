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
  const viewport=async(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
  const capture=async(name)=>{await new Promise(resolve=>setTimeout(resolve,350));const shot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('artifacts/'+name+'.png',Buffer.from(shot.data,'base64'));};
  for(let i=0;i<80;i++){try{const response=await fetch('http://127.0.0.1:5180/login');if(response.ok)break;}catch{}await new Promise(r=>setTimeout(r,150));}
  await viewport(1440,1000);
  await call('Page.navigate',{url:'http://127.0.0.1:5180/login'});
  await until('!!document.querySelector("input[type=email]")');
  await capture('ui-login-desktop');
  const admin={id:'visual-review',name:'Visual Review',email:'review@example.invalid',role:'admin',permissions:{}};
  await evaluate(`localStorage.clear();localStorage.setItem('cms_users',${JSON.stringify(JSON.stringify([admin]))});localStorage.setItem('cms_current_user',${JSON.stringify(JSON.stringify(admin))});`);
  await call('Page.navigate',{url:'http://127.0.0.1:5180/'});
  await until('document.querySelectorAll(".dashboard-metric").length===13');
  await capture('ui-dashboard-desktop');
  const results=[];
  for(const width of [1440,1024,768,390,360]){
    await viewport(width,1000);
    await new Promise(r=>setTimeout(r,300));
    const measurement=await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,metrics:document.querySelectorAll('.dashboard-metric').length})`);
    assert.ok(measurement.scrollWidth<=measurement.width,'Overflow at '+width+': '+JSON.stringify(measurement));results.push(measurement);
    if(width===390) await capture('ui-dashboard-mobile');
  }
  await evaluate('document.querySelector(".mobile-menu-btn").click()');
  await until('!!document.querySelector(".sidebar.mobile-open")');
  await capture('ui-mobile-menu');
  await evaluate('document.querySelector(".sidebar-overlay").click()');
  await until('!document.querySelector(".sidebar.mobile-open")');
  await evaluate('document.querySelector(".dashboard-metric").click()');
  await until('location.pathname==="/purchase-car"');
  await until('!!document.querySelector(".data-table-container")');
  await capture('ui-vehicles-mobile');
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Add New Car')).click()`);
  await until('!!document.querySelector(".modal-box")');
  await capture('ui-vehicle-form-mobile');
  assert.ok(await evaluate('document.querySelector(".modal-box").scrollWidth<=document.querySelector(".modal-box").clientWidth+1'),'Vehicle form overflows');
  await viewport(1440,1000);
  await capture('ui-vehicle-form-desktop');

  await viewport(390,844);
  await call('Page.navigate',{url:'http://127.0.0.1:5180/login'});
  await until('!!document.querySelector("input[type=email]")');
  await capture('ui-login-mobile');
  assert.equal(errors.length,0,errors.join('; '));
  const report={status:'passed',viewports:results,checks:['13 metrics visible','mobile menu open and close','vehicle metric navigates to purchase page','vehicle form opens on mobile without overflow','desktop and mobile login render','no runtime exceptions'],externalServices:'Blocked during verification; isolated browser profile'};
  fs.writeFileSync('artifacts/ui-visual-check.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}catch(error){console.error(await evaluate('JSON.stringify({url:location.href,text:document.body?.innerText})'));console.error(browserLog.slice(-1200));throw error;}finally{socket.close();await callCleanup();}
async function callCleanup(){browser.kill();server.close();}
