// Only runs explicitly on a disposable CI MySQL schema; never use production data.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import mysql from 'mysql2/promise';
import { chromium } from './.qa-tools/node_modules/playwright/index.mjs';
import { createEmptyDatabase } from '../src/data/seedData.ts';

assert.equal(process.env.DB_NAME, 'haqibat_ci_subscriptions');
assert.equal(process.env.DB_HOST, '127.0.0.1');
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,multipleStatements:true});
const base='http://localhost:3108';
let child,browser;
const label='QA—اشتراك معزول';
async function waitForServer(){
 for(let i=0;i<75;i++){try{if((await fetch(base+'/api/health')).ok)return;}catch{} await new Promise(r=>setTimeout(r,400));}
 throw Error('Test server failed to start');
}
async function start(){
 child=spawn(process.execPath,['server.js'],{env:{...process.env,NODE_ENV:'production',PORT:'3108'},stdio:'inherit'});
 await waitForServer();
}
async function stop(){if(child&&child.exitCode===null){child.kill();await once(child,'exit');}child=undefined;}
async function state(context){const res=await context.request.get(base+'/api/state');assert.equal(res.status(),200);return res.json();}
async function command(context,revision,name,args){return context.request.post(base+'/api/state/commands',{data:{revision,name,args},headers:{'X-Requested-With':'XMLHttpRequest'}});}
async function login(page,user,pass){
 await page.goto(base+'/?nav=subscriptions');
 await page.getByRole('button',{name:'إظهار نموذج الدخول',exact:true}).click();
 await page.getByLabel('اسم المستخدم',{exact:true}).fill(user);
 await page.getByLabel('كلمة المرور',{exact:true}).fill(pass);
 await page.getByRole('button',{name:'تسجيل الدخول عبر الخادم',exact:true}).click();
 await page.getByRole('button',{name:'التنبيهات',exact:true}).waitFor({timeout:15000});
}
try{
 await db.query(await readFile('database/004_shared_workspace.sql','utf8'));
 const legacy=createEmptyDatabase(); delete legacy.subscriptions;delete legacy.subscriptionCategories;
 await db.execute('INSERT INTO haqibat_workspace (id,revision,payload) VALUES (1,0,?)',[JSON.stringify(legacy)]);
 await start();
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({viewport:{width:1440,height:900},locale:'ar-SA',timezoneId:'Asia/Riyadh',acceptDownloads:true});
 const page=await ctx.newPage(); const errors=[]; page.on('pageerror',err=>errors.push(err.message));
 await login(page,process.env.OWNER_USERNAME,process.env.OWNER_PASSWORD);
 const heading=page.getByRole('heading',{name:'الاشتراكات والفواتير المتكررة',exact:true});
 if(!await heading.isVisible()) await page.getByRole('button',{name:'الاشتراكات والفواتير',exact:true}).click();
 await heading.waitFor();
 assert.deepEqual((await state(ctx)).state.subscriptions,[]);
 await page.getByRole('button',{name:'إضافة اشتراك',exact:true}).click();
 const dialog=page.getByRole('main').locator('dialog');
 await dialog.getByLabel('اسم الخدمة *').fill(label);
 await dialog.getByLabel('المبلغ الأصلي *').fill('20');
 await dialog.getByLabel('العملة',{exact:true}).selectOption('USD');
 await dialog.getByRole('button',{name:'حفظ',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 await page.getByRole('button',{name:label,exact:true}).filter({visible:true}).waitFor();
 // Wait for the server write rather than only optimistic UI.
 await page.waitForFunction(async name=>{const r=await fetch('/api/state');return (await r.json()).state.subscriptions.some(s=>s.name===name)},label);
 let current=await state(ctx);const sub=current.state.subscriptions[0];
 assert.equal(sub.amountMinor,2000);assert.equal(sub.currency,'USD');
 assert.equal(sub.rate,3.75);
 const [sqlRows]=await db.execute('SELECT payload FROM haqibat_workspace WHERE id=1');
 assert.equal(JSON.parse(typeof sqlRows[0].payload==='string'?sqlRows[0].payload:JSON.stringify(sqlRows[0].payload)).subscriptions[0].name,label);
 console.log('PASS: legacy JSON upgrade and real UI create persisted in MySQL');
 await page.reload();await heading.waitFor();
 await page.getByRole('button',{name:label,exact:true}).filter({visible:true}).waitFor();
 const downloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'CSV الكل',exact:true}).click();
 const download=await downloadPromise;const csv=await readFile(await download.path(),'utf8');assert(csv.includes(label));assert(csv.includes('20.00'));
 await page.getByRole('textbox',{name:'بحث الاشتراكات'}).fill('NO_MATCH_QA');
 await page.getByText('لا توجد اشتراكات مطابقة.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'إعادة ضبط',exact:true}).click();
 await page.getByRole('button',{name:'التنبيهات',exact:true}).click();
 await page.getByRole('button').filter({hasText:label}).filter({hasText:'استحقاق اشتراك'}).click();
 await dialog.waitFor({state:'visible'});await dialog.getByRole('button',{name:'إغلاق',exact:true}).click();
 console.log('PASS: reload, CSV, filters, notifications and record link');
 await page.getByRole('button',{name:'التقويم والأحداث',exact:true}).click();
 await page.getByText(label,{exact:true}).filter({visible:true}).first().waitFor();
 await page.getByText(label,{exact:true}).filter({visible:true}).first().click();
 await dialog.waitFor({state:'visible'});await dialog.getByRole('button',{name:'إغلاق',exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:label,exact:true}).filter({visible:true}).waitFor();
 await page.getByRole('button',{name:label,exact:true}).filter({visible:true}).click();
 await dialog.waitFor({state:'visible'});
 const box=await dialog.boundingBox();assert(box&&box.x>=0&&box.x+box.width<=391);
 await dialog.getByRole('button',{name:'إغلاق',exact:true}).click();
 await page.setViewportSize({width:1440,height:900});
 assert.deepEqual(errors,[]);
 console.log('PASS: calendar deep link and mobile form bounds');
 // Concurrent write test: only one request at a shared revision can succeed.
 current=await state(ctx);
 const replies=await Promise.all([command(ctx,current.revision,'upsertSubscription',[{...sub,amountMinor:2100}]),command(ctx,current.revision,'upsertSubscription',[{...sub,amountMinor:2200}])]);
 assert.deepEqual(replies.map(r=>r.status()).sort(),[200,409]);
 current=await state(ctx);
 assert.equal(current.state.subscriptions.length,1);
 for(let i=0;i<2;i++){const r=await command(ctx,(await state(ctx)).revision,'createSubscriptionTask',[sub.id]);assert.equal(r.status(),200);}
 current=await state(ctx);assert.equal(current.state.tasks.filter(t=>t.id.startsWith('subtask-'+sub.id)).length,1);
 const backup=await ctx.request.get(base+'/api/backups/export');assert.equal(backup.status(),200);
 const envelope=await backup.json();
 const del=await command(ctx,current.revision,'deleteSubscription',[sub.id]);assert.equal(del.status(),200);
 assert.equal((await state(ctx)).state.subscriptions.length,0);
 const restored=await ctx.request.post(base+'/api/backups/restore',{data:envelope,headers:{'X-Requested-With':'XMLHttpRequest'}});assert.equal(restored.status(),200,await restored.text());
 assert.equal((await state(ctx)).state.subscriptions[0].id,sub.id);
 const [restoreRows]=await db.query('SELECT COUNT(*) AS n FROM haqibat_restore_points'); assert.equal(Number(restoreRows[0].n),1);
 await stop();await start();assert.equal((await state(ctx)).state.subscriptions[0].id,sub.id);
 console.log('PASS: concurrent revisions, duplicate follow-up, backup/restore and process restart');
 const newUser=await ctx.request.post(base+'/api/auth/users',{data:{username:'qa-viewer',displayName:'QA Viewer',email:'qa@example.test',password:'qa-viewer-test-pass',role:'viewer',specialistId:null},headers:{'X-Requested-With':'XMLHttpRequest'}});assert.equal(newUser.status(),201,await newUser.text());
 const vc=await browser.newContext({viewport:{width:1440,height:900}});
 const vp=await vc.newPage();await login(vp,'qa-viewer','qa-viewer-test-pass');
 const visible=await state(vc);assert.deepEqual(visible.state.subscriptions,[]);
 assert.equal((await command(vc,visible.revision,'upsertSubscription',[sub])).status(),403);
 assert.equal(await vp.getByRole('button',{name:'الاشتراكات والفواتير',exact:true}).count(),0);
 console.log('PASS: viewer cannot read or modify subscription data');
}finally{await browser?.close();await stop();await db.end();}
