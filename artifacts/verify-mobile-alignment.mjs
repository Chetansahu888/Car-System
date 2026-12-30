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
const admin={id:'mobile-review',name:'Super Admin',email:'review@example.invalid',role:'admin',permissions:{}};
await evaluate(`localStorage.clear();localStorage.setItem('cms_users',${JSON.stringify(JSON.stringify([admin]))});localStorage.setItem('cms_current_user',${JSON.stringify(JSON.stringify(admin))});`);
const results=[];
for(const width of [360,390]){
await call('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:true});
for(const route of ['vehicle-emi','purchase-car','insurance','challans','fastags','car-repair','accident-claims','vendor-offers','approvals','delivery','payment','report','users']){
await call('Page.navigate',{url:'http://127.0.0.1:5180/'+route});
await until(`location.pathname.startsWith('/${route}') && document.readyState === 'complete' && !!document.querySelector('.page-content')`);await new Promise(r=>setTimeout(r,300));
const result=await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,main:document.querySelector('.layout-main').getBoundingClientRect().width,content:document.querySelector('.page-content').getBoundingClientRect().width,offenders:[...document.querySelectorAll('.page-content *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1 && !e.closest('[style*="overflow-x: auto"], [style*="overflow: auto"]')}).slice(0,8).map(e=>({tag:e.tagName,cls:e.className,text:e.textContent.slice(0,45),right:Math.round(e.getBoundingClientRect().right)}))})`);
results.push({route,...result});
if(route==='vehicle-emi'&&width===390){const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('artifacts/emi-mobile-after.png',Buffer.from(shot.data,'base64'));}
}
}
fs.writeFileSync('artifacts/mobile-alignment-audit.json',JSON.stringify(results,null,2));
console.log(JSON.stringify(results.filter(x=>x.scroll>x.width||x.offenders.length),null,2));
}finally{socket.close();browser.kill();server.close();}
