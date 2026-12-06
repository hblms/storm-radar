/* Smoke test with mocked data (no network needed).
   Setup once:  cd tests && npm i leaflet@1.9.4 playwright
   Run:         node tests/smoke.cjs [width height]
   Mock scene (drawn by tests/make_tiles.py): you stand at 32.7,35.3 under light rain that moves away,
   a strong cell is 50 km upwind, clouds really move from 250° at 50 km/h, the model wind says 60 km/h.
   Expected answer: rain stops in ~20 min, the strong cell arrives ~50 min from now.
   Other scenes: SCENE=dry (empty radar; only checks that nothing breaks) · SCENE=ahead (you stand 60 km downwind,
   the light rain reaches you in ~19 min and lasts about an hour) · SCENE=tail (you stand 22 km upwind: the picture still
   shows the back edge of the light rain over you, the computed position says it left 3 min ago -> must say rain now).
   Prints the rain answer, the status line and page errors; saves tests/shot.png; exit code 1 if the timing is off */
const path=require('path'),fs=require('fs'),{chromium}=require('playwright');
const T=__dirname,LF=path.join(T,'node_modules/leaflet/dist/'),W=+process.argv[2]||390,H=+process.argv[3]||800;
(async()=>{const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:W,height:H},deviceScaleFactor:+process.env.DPR||1,geolocation:process.env.SCENE==='ahead'?{latitude:32.886,longitude:35.902}:process.env.SCENE==='tail'?{latitude:32.6326,longitude:35.0842}:{latitude:32.7,longitude:35.3},permissions:['geolocation']});
const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
const now=Math.floor(Date.now()/1000),SCENE=process.env.SCENE||'';
await pg.route('**/*',r=>{const u=r.request().url();
 if(u.endsWith('leaflet.min.js'))return r.fulfill({body:fs.readFileSync(LF+'leaflet.js'),contentType:'application/javascript'});
 if(u.endsWith('leaflet.min.css'))return r.fulfill({body:fs.readFileSync(LF+'leaflet.css'),contentType:'text/css'});
 const tm=u.match(/\/radar\/(f\d)\/512\/6\/(\d+)\/(\d+)\/2\//);let tf=tm&&path.join(T,'tiles',tm[1],tm[2]+'_'+tm[3]+'.png');
 if(tm&&SCENE==='dry')return r.fulfill({body:fs.readFileSync(path.join(T,'tiles','empty.png')),contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
 if(tf&&fs.existsSync(tf))return r.fulfill({body:fs.readFileSync(tf),contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
 if(u.includes('weather-maps'))return r.fulfill({json:{host:'https://tilecache.rainviewer.com',radar:{past:[6,5,4,3,2,1,0].map(k=>({time:now-480-k*600,path:'/v2/radar/f'+k}))}}});
 if(u.includes('open-meteo')&&u.includes('minutely'))return r.fulfill({json:{elevation:575,current:{time:'2026-12-05T14:00',temperature_2m:12,dew_point_2m:9,precipitation:0.4,weather_code:61,cloud_cover:90,wind_speed_10m:30,wind_gusts_10m:60,pressure_msl:1005},hourly:{time:['2026-12-05T14:00'],wind_direction_700hPa:[250],wind_speed_700hPa:[60]},minutely_15:{time:['2026-12-05T14:00','2026-12-05T14:15','2026-12-05T14:30','2026-12-05T14:45'],precipitation:[0.3,0.2,0,0]}}});
 if(u.includes('open-meteo')){const n=new URL(u).searchParams.get('latitude').split(','),h=new Date().toISOString().slice(0,13)+':00';return r.fulfill({json:n.map((la,i)=>({latitude:+la,longitude:35+i*.01,hourly:{time:[h],wind_direction_700hPa:[250],wind_speed_700hPa:[55]}}))})}
 if(u.startsWith('file:'))return r.continue();
 return r.fulfill({status:404,body:''})});
await pg.goto('file://'+path.join(T,'..','index.html'));await pg.waitForTimeout(3500);
const eta=await pg.innerText('#eta');
console.log('ETA:',eta);console.log('STATUS:',await pg.textContent('#live'));console.log('ERRORS:',errs);
if(process.env.TAP){const bx=await pg.locator('#tl').boundingBox();await pg.mouse.click(bx.x+bx.width*(1-+process.env.TAP/120),bx.y+20);console.log('TAP:',await pg.innerText('#tlRead'))}
if(process.env.FB){await pg.click('[data-fb]');await pg.waitForTimeout(400);console.log('AFTER FEEDBACK:',(await pg.innerText('#eta')).split('\n').filter(Boolean).slice(1,3).join(' | '))}
await pg.screenshot({path:path.join(T,process.env.SHOT||'shot.png')});await b.close();
const stop=+(eta.match(/ייפסק בעוד ~(\d+)/)||[])[1],next=eta.match(/ואז ([^(]+?) בסביבות (\d\d):(\d\d)/);
let nextMin=null;if(next){const d=new Date();d.setHours(+next[2],+next[3],0,0);nextMin=Math.round((d-Date.now())/60000);if(nextMin<-60)nextMin+=1440}
if(SCENE==='tail'){const ok=!errs.length&&/גשם קל עכשיו/.test(eta)&&/בקצה האחורי/.test(eta);console.log(ok?'PASS':'FAIL','tail of the band is reported as rain now');process.exit(ok?0:1)}
if(SCENE==='ahead'){const a=+(eta.match(/בעוד ~(\d+) דק/)||[])[1],ok=!errs.length&&a>=15&&a<=24;console.log(ok?'PASS':'FAIL','rain arrives in',a,'(want 15-24)');process.exit(ok?0:1)}
if(SCENE){console.log(errs.length?'FAIL':'PASS (no errors; timing not checked for this scene)');process.exit(errs.length?1:0)}
const ok=!errs.length&&stop>=16&&stop<=24&&nextMin>=43&&nextMin<=55;
console.log(ok?'PASS':'FAIL','stop in',stop,'(want 16-24) · next rain in',nextMin,'(want 43-55)',next&&next[1]);process.exit(ok?0:1)})();
