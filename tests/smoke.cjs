/* Smoke test with mocked data (no network needed).
   Setup once:  cd tests && npm i leaflet@1.9.4 playwright
   Run:         node tests/smoke.cjs [width height]
   Mock scene:  you stand at 32.7,35.3 under light rain; a strong cell ~25 km upwind; wind from 250° at 60 km/h.
   Prints the rain answer, the status line and page errors; saves tests/shot.png */
const path=require('path'),fs=require('fs'),{chromium}=require('playwright');
const T=__dirname,LF=path.join(T,'node_modules/leaflet/dist/'),W=+process.argv[2]||390,H=+process.argv[3]||800;
(async()=>{const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:W,height:H},geolocation:{latitude:32.7,longitude:35.3},permissions:['geolocation']});
const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
await pg.route('**/*',r=>{const u=r.request().url();
 if(u.endsWith('leaflet.min.js'))return r.fulfill({body:fs.readFileSync(LF+'leaflet.js'),contentType:'application/javascript'});
 if(u.endsWith('leaflet.min.css'))return r.fulfill({body:fs.readFileSync(LF+'leaflet.css'),contentType:'text/css'});
 const tm=u.match(/\/7\/(\d+)\/(\d+)\/2\//),tf=tm&&path.join(T,'tiles',tm[1]+'_'+tm[2]+'.png');
 if(tf&&fs.existsSync(tf))return r.fulfill({body:fs.readFileSync(tf),contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
 if(u.includes('weather-maps'))return r.fulfill({json:{host:'https://tilecache.rainviewer.com',radar:{past:[{time:Math.floor(Date.now()/1000)-600,path:'/v2/radar/a'}]}}});
 if(u.includes('open-meteo')&&u.includes('minutely'))return r.fulfill({json:{elevation:575,current:{time:'2026-12-05T14:00',temperature_2m:12,dew_point_2m:9,precipitation:0,weather_code:3,cloud_cover:90,wind_speed_10m:30,wind_gusts_10m:60,pressure_msl:1005},hourly:{time:['2026-12-05T14:00'],wind_direction_700hPa:[250],wind_speed_700hPa:[60]},minutely_15:{time:['2026-12-05T14:00','2026-12-05T14:15'],precipitation:[0,0]}}});
 if(u.includes('open-meteo')){const n=new URL(u).searchParams.get('latitude').split(','),h=new Date().toISOString().slice(0,13)+':00';return r.fulfill({json:n.map((la,i)=>({latitude:+la,longitude:35+i*.01,hourly:{time:[h],wind_direction_700hPa:[250],wind_speed_700hPa:[55]}}))})}
 if(u.startsWith('file:'))return r.continue();
 return r.fulfill({status:404,body:''})});
await pg.goto('file://'+path.join(T,'..','index.html'));await pg.waitForTimeout(3000);
console.log('ETA:',await pg.textContent('#eta'));console.log('STATUS:',await pg.textContent('#live'));console.log('ERRORS:',errs);
await pg.screenshot({path:path.join(T,'shot.png')});await b.close()})();
