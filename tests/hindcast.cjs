/* Checks the rain timing against what the radar REALLY showed later ("hindcast"). Uses the exact code between
   NC-CORE-START and NC-CORE-END in index.html. Needs a day with rain and internet (rainviewer + open-meteo).
     node tests/hindcast.cjs fetch 32.7 35.3     save the last 2 hours of radar around that point into tests/real/
                                                 (run it again every 30-60 min to collect a longer stretch)
     node tests/hindcast.cjs                     score: for many spots, forecast from each picture, compare with later ones
   OLD = the method before Dec 2026 (one pixel, moved with the model wind). NEW = the app's nowcast.
   Brier = mean squared error of the rain chance (lower is better). "said → happened" should be close to each other. */
const fs=require('fs'),path=require('path'),zlib=require('zlib'),{execFileSync}=require('child_process');
const DIR=path.join(__dirname,'real'),W=1024,WORLD=256*128;
const src=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const C=new Function(src.match(/\/\*NC-CORE-START[\s\S]*?\*\/([\s\S]*?)\/\*NC-CORE-END\*\//)[1]+';return{measureMotion,persistence,nowcast,summarize}')();
const UB=Object.entries(new Function('return '+src.match(/const UB=(\{.*?\});/)[1])()).map(([d,h])=>[+d,parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4),16)]);
const cache=new Map(),toDbz=(r,g,b)=>{const k=(r<<16)|(g<<8)|b;if(!cache.has(k)){let best=0,bd=1e9;for(const[d,R,G,B]of UB){const x=(r-R)**2+(g-G)**2+(b-B)**2;if(x<bd){bd=x;best=d}}cache.set(k,bd<1600?best:0)}return cache.get(k)};
function png(buf){/* 8-bit RGBA, not interlaced: what RainViewer sends */
  let p=8,w=0,h=0;const idat=[];while(p<buf.length){const n=buf.readUInt32BE(p),t=buf.toString('latin1',p+4,p+8);if(t==='IHDR'){w=buf.readUInt32BE(p+8);h=buf.readUInt32BE(p+12);if(buf[p+16]!==8||buf[p+17]!==6||buf[p+20])throw new Error('unexpected PNG type')}if(t==='IDAT')idat.push(buf.subarray(p+8,p+8+n));p+=12+n}
  const raw=zlib.inflateSync(Buffer.concat(idat)),st=w*4,out=Buffer.alloc(st*h);
  for(let y=0;y<h;y++){const f=raw[y*(st+1)],o=y*st,i=y*(st+1)+1;for(let x=0;x<st;x++){const a=x>=4?out[o+x-4]:0,b=y?out[o+x-st]:0,c=x>=4&&y?out[o+x-st-4]:0;let v=raw[i+x];
      if(f===1)v+=a;else if(f===2)v+=b;else if(f===3)v+=(a+b)>>1;else if(f===4){const q=a+b-c,pa=Math.abs(q-a),pb=Math.abs(q-b),pc=Math.abs(q-c);v+=pa<=pb&&pa<=pc?a:pb<=pc?b:c}out[o+x]=v&255}}
  return{w,h,px:out}}
const curl=(u,f)=>execFileSync('curl',['-sS','-m','25','-o',f,u]);
if(process.argv[2]==='fetch'){const lat=+process.argv[3],lon=+process.argv[4];fs.mkdirSync(DIR,{recursive:true});
  const x=(lon+180)/360*WORLD,r=lat*Math.PI/180,y=(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*WORLD,tx=Math.round(x/512)-1,ty=Math.round(y/512)-1;
  const mf=path.join(DIR,'meta.json'),meta=fs.existsSync(mf)?JSON.parse(fs.readFileSync(mf)):{lat,lon,tx,ty,frames:{},wind:{}};
  if(meta.tx!==tx||meta.ty!==ty)throw new Error('tests/real holds another place. Delete it first.');
  curl('https://api.rainviewer.com/public/weather-maps.json',path.join(DIR,'wm.json'));const j=JSON.parse(fs.readFileSync(path.join(DIR,'wm.json')));let n=0;
  for(const f of j.radar.past){if(meta.frames[f.time])continue;const g=Buffer.alloc(W*W);
    for(const dy of[0,1])for(const dx of[0,1]){const tf=path.join(DIR,'t.png');curl(j.host+f.path+'/512/6/'+(tx+dx)+'/'+(ty+dy)+'/2/0_0.png',tf);const im=png(fs.readFileSync(tf));
      for(let yy=0;yy<512;yy++)for(let xx=0;xx<512;xx++){const o=(yy*512+xx)*4;if(im.px[o+3]>=120)g[(dy*512+yy)*W+dx*512+xx]=toDbz(im.px[o],im.px[o+1],im.px[o+2])}}
    fs.writeFileSync(path.join(DIR,f.time+'.bin.gz'),zlib.gzipSync(g));meta.frames[f.time]=1;n++}
  curl('https://api.open-meteo.com/v1/forecast?latitude='+lat+'&longitude='+lon+'&hourly=wind_direction_700hPa,wind_speed_700hPa&past_days=1&forecast_days=1&timezone=GMT',path.join(DIR,'w.json'));
  const h=JSON.parse(fs.readFileSync(path.join(DIR,'w.json'))).hourly;h.time.forEach((t,i)=>meta.wind[t.slice(0,13)]=[h.wind_direction_700hPa[i],h.wind_speed_700hPa[i]]);
  fs.writeFileSync(mf,JSON.stringify(meta));console.log('saved',n,'new pictures, total',Object.keys(meta.frames).length);process.exit(0)}
const meta=JSON.parse(fs.readFileSync(path.join(DIR,'meta.json'))),ts=Object.keys(meta.frames).map(Number).sort((a,b)=>a-b),fr=ts.map(t=>({t,g:new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(DIR,t+'.bin.gz'))))})),N=ts.length;
const KM=40075*Math.cos(meta.lat*Math.PI/180)/WORLD,NL=6,TH=15,US=[];for(let y=280;y<744;y+=24)for(let x=280;x<744;x+=24)US.push([x,y]);
const wind=t=>{const[d,s]=meta.wind[new Date(t*1000).toISOString().slice(0,13)],to=(d+180)*Math.PI/180,v=Math.max(5,s)/KM/60;return[v*Math.sin(to),-v*Math.cos(to)]};
const mk=()=>({bs:0,n:0,on:[],off:[],onno:0,offno:0,onmiss:0,offmiss:0}),R={old:mk(),new:mk()},bins=Array.from({length:5},()=>[0,0]);let cnt=0;const spd=[];
for(let i=NL;i<N-2;i++){if(ts[i]-ts[i-NL]>NL*600+60)continue;const fs_=[];for(let l=0;l<=NL;l++)fs_.push(fr[i-l]);const w=wind(ts[i]);let K=0;while(K<6&&i+K+1<N&&ts[i+K+1]-ts[i]===(K+1)*600)K++;if(K<2)continue;
  for(const[ux,uy]of US){const m=C.measureMotion(fs_,W,ux,uy,w);let v=w,diff=null;
    if(m){const q=Math.min(.8,Math.max(.2,.5+(m.s-m.sp)/.2));v=[m.v[0]*q+w[0]*(1-q),m.v[1]*q+w[1]*(1-q)];diff=Math.hypot(m.v[0]-w[0],m.v[1]-w[1])*KM*60;spd.push(Math.hypot(m.v[0],m.v[1])*KM*60)}   /* same blend as setMotion() */
    const P=C.persistence(fs_,W,ux,uy,v),sig=Math.min(15,m?Math.max(4,diff/2):8)/KM/60,nc=C.nowcast(fr[i].g,W,ux,uy,v,[0,0],0,P,10*K,sig),sm=C.summarize(nc);cnt++;
    const obs=[];for(let k=0;k<=K;k++)obs.push(fr[i+k].g[uy*W+ux]>=TH);const old=[];for(let t=0;t<=10*K;t++){const x=Math.round(ux-w[0]*t),y=Math.round(uy-w[1]*t);old.push(fr[i].g[y*W+x]>=TH)}
    for(let k=1;k<=K;k++){const p=nc.p[10*k],o=obs[k]?1:0;R.new.bs+=(p-o)**2;R.new.n++;const b=Math.min(4,Math.floor(p*5));bins[b][0]++;bins[b][1]+=o;R.old.bs+=((old[10*k]?1:0)-o)**2;R.old.n++}
    const wet0=obs[0],key=wet0?'off':'on';let ko=null;for(let k=1;k<=K;k++)if(obs[k]!==wet0&&(k===K||obs[k+1]!==wet0)){ko=k;break}
    const put=(r,tp)=>{if(ko!=null&&tp!=null)r[key].push(tp-(10*ko-5));else if(ko!=null)r[key+'miss']++;else if(tp!=null&&tp<=10*K-8)r[key+'no']++};
    if(wet0===!!sm.now)put(R.new,wet0?(sm.now.open?null:sm.now.e+1):(sm.next&&sm.next.p>=.3?sm.next.s:null));
    if(old[0]===wet0){let tq=null;for(let t=1;t<=10*K;t++)if(old[t]!==wet0){tq=t;break}put(R.old,tq)}}}
const st=a=>{const n=a.length,ab=a.map(Math.abs).sort((x,y)=>x-y);return'n='+n+' typical error '+(ab[n>>1]??'-')+' min, 80% within '+(ab[Math.floor(n*.8)]??'-')+' min'};
console.log(N,'pictures ·',cnt,'forecasts · wind now',meta.wind[new Date(ts[N-1]*1000).toISOString().slice(0,13)].join('° / ')+' km/h · radar-measured speed (median)',Math.round(spd.sort((a,b)=>a-b)[spd.length>>1]||0),'km/h');
for(const k of['old','new']){const r=R[k];console.log(k.toUpperCase().padEnd(4),'Brier',(r.bs/r.n).toFixed(4),'| RAIN ARRIVES',st(r.on),'· false alarm',r.onno,'· missed',r.onmiss,'| RAIN STOPS',st(r.off),'· did not stop',r.offno,'· missed',r.offmiss)}
console.log('NEW chance: said → happened ',bins.map((b,i)=>(i*20+10)+'% → '+(b[1]/Math.max(1,b[0])*100).toFixed(0)+'% (n='+b[0]+')').join(' | '));
