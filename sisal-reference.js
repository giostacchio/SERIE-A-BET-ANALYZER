(()=>{"use strict";
const KEY="football-sisal-reference-v1", SOURCE="https://landing.sisal.it/volantini/Scommesse_Sport/Quote/calcio%20base%20per%20data.pdf", PDFJS="https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
const codes={ITA1:"SA",ING1:"PL",SPA1:"PD",FRA1:"FL1",EUCHL:"CL",EUEL:"EL"};
const months=["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];
const fmt=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"});
const timefmt=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Rome",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g," ").trim().replace(/\s+/g," ");
const aliases={"man city":"manchester city","man utd":"manchester united","man united":"manchester united","newcastle united":"newcastle","hull":"hull city","nottm forest":"nottingham","nottingham forest":"nottingham","c palace":"crystal palace","leeds united":"leeds","brighton and hove albion":"brighton","brighton hove albion":"brighton","barcellona":"barcelona","atletico madrid":"atletico madrid","inter milan":"inter","internazionale":"inter","ac milan":"milan","as roma":"roma","paris saint germain":"psg","paris sg":"psg","bayern munich":"bayern monaco","bayern munchen":"bayern monaco"};
const canonical=s=>aliases[norm(s)]||norm(s);
let snapshot=null;
try{snapshot=JSON.parse(localStorage.getItem(KEY)||"null");}catch(_){}
function parsePage(items,stamp){
 const dates=items.filter(i=>i.x<150).map(i=>({y:i.y,m:i.t.match(/(?:lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica),?\s+(\d{1,2})\s+([a-zàèéìòù]+)/i)})).filter(i=>i.m).sort((a,b)=>a.y-b.y);
 const rows=[];
 for(const a of items.filter(i=>i.x<32&&/^\d{2}\.\d{2}$/.test(i.t))){
  const header=dates.filter(d=>d.y<a.y).at(-1);if(!header)continue;
  const month=months.indexOf(header.m[2].toLowerCase())+1,day=Number(header.m[1]);if(!month||day<1||day>31)continue;
  let year=stamp.year;if(stamp.month===12&&month===1)year++;if(stamp.month===1&&month===12)year--;
  const row=items.filter(i=>Math.abs(i.y-a.y)<2.1).sort((a,b)=>a.x-b.x);
  const code=codes[row.find(i=>i.x>=32&&i.x<59)?.t];if(!code)continue;
  const home=row.filter(i=>i.x>=102&&i.x<175).map(i=>i.t).join(" ").trim(),away=row.filter(i=>i.x>=175&&i.x<253).map(i=>i.t).join(" ").trim();
  const prices=row.filter(i=>i.x>=255&&i.x<305).flatMap(i=>i.t.match(/\d+,\d{2}/g)||[]).map(t=>Number(t.replace(",",".")));
  if(!home||!away||prices.length!==3||prices.some(v=>!Number.isFinite(v)||v<=1||v>100))continue;
  const sum=prices.reduce((s,v)=>s+1/v,0);if(sum<1||sum>1.5)continue;
  rows.push({code,date:year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0"),time:a.t.replace(".",":"),home,away,prices});
 }
 return rows;
}
function find(match,snap=snapshot){
 if(!snap||!Array.isArray(snap.rows)||!Number.isFinite(Date.parse(match.utcDate)))return null;
 const date=fmt.format(new Date(match.utcDate)),time=timefmt.format(new Date(match.utcDate));
 const matchTeam=(name,t)=>[t?.name,t?.shortName].filter(Boolean).some(x=>canonical(x)===canonical(name));
 const found=snap.rows.filter(r=>r.code===match.competitionCode&&r.date===date&&r.time===time&&matchTeam(r.home,match.homeTeam)&&matchTeam(r.away,match.awayTeam));
 return found.length===1?{...found[0],stamp:snap.stamp,origin:snap.origin}:null;
}
function fresh(snap=snapshot){
 if(!snap?.stamp)return false;
 const now=new Date(),date=fmt.format(now),time=timefmt.format(now);
 if(date!==snap.stamp.date)return false;
 const mins=v=>v.split(":").slice(0,2).reduce((a,b)=>60*a+Number(b),0);
 const age=mins(time)-mins(snap.stamp.time);return age>=0&&age<=120;
}
async function read(file){
 let bytes;
 if(file){if(file.size>15000000)throw Error("PDF oltre 15 MB");bytes=new Uint8Array(await file.arrayBuffer());}
 else{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);try{const r=await fetch(SOURCE,{cache:"no-store",credentials:"omit",signal:controller.signal});if(!r.ok)throw Error("HTTP "+r.status);bytes=new Uint8Array(await r.arrayBuffer());}finally{clearTimeout(timer);}}
 if(bytes.length>15000000||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("La risposta non è un PDF valido");
 const lib=await import(PDFJS);lib.GlobalWorkerOptions.workerSrc=PDFJS.replace("pdf.min.mjs","pdf.worker.min.mjs");
 const pdf=await lib.getDocument({data:bytes,isEvalSupported:false,disableFontFace:true}).promise;
 try{
  if(pdf.numPages>100)throw Error("PDF troppo lungo");
  let stamp=null;const pages=[];
  for(let i=1;i<=pdf.numPages;i++){
   const p=await pdf.getPage(i),v=p.getViewport({scale:1}),tc=await p.getTextContent();
   const items=tc.items.filter(it=>typeof it.str==="string"&&it.str.trim()).map(it=>({x:it.transform[4]*595/v.width,y:(v.height-it.transform[5])*842/v.height,t:it.str.trim()}));
   const footer=items.filter(it=>it.y>810).sort((a,b)=>a.x-b.x).map(it=>it.t).join(" ");
   const m=footer.match(/(\d{2})\/(\d{2})\/(\d{4})\s*-\s*ore\s*(\d{2}:\d{2}:\d{2})/i);
   if(m){const st={date:m[3]+"-"+m[2]+"-"+m[1],time:m[4],year:Number(m[3]),month:Number(m[2])};if(stamp&&(stamp.date!==st.date||stamp.time!==st.time))throw Error("Date discordanti");stamp=st;}
   pages.push(items);p.cleanup();
  }
  if(!stamp)throw Error("Data documento mancante");
  const rows=pages.flatMap(p=>parsePage(p,stamp));if(!rows.length)throw Error("Nessuna riga valida");
  const next={stamp,origin:file?"PDF locale":"Sisal diretto",rows};
  if(snapshot?.stamp&&(stamp.date+"T"+stamp.time)<(snapshot.stamp.date+"T"+snapshot.stamp.time))throw Error("Documento precedente alla copia già salvata");
  localStorage.setItem(KEY,JSON.stringify(next));snapshot=next;window.dispatchEvent(new Event("sisal-reference-change"));return next;
 }finally{await pdf.destroy();}
}
window.SisalReference={read,find,fresh,get:()=>snapshot};
window.addEventListener("storage",e=>{if(e.key===KEY){try{snapshot=JSON.parse(e.newValue||"null");}catch(_){}window.dispatchEvent(new Event("sisal-reference-change"));}});
})();