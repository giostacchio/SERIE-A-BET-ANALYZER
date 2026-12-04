(()=>{"use strict";
const KEY="football-player-recent-summary-v1", SLUG={SA:"ita.1",PL:"eng.1",PD:"esp.1",FL1:"fra.1",CL:"uefa.champions",EL:"uefa.europa"};
let cache={};try{const x=JSON.parse(localStorage.getItem(KEY)||"{}");if(x&&typeof x==="object"&&!Array.isArray(x))cache=x;}catch(_){}
const attempts=new Set();
let busy=false;
const validNum=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0;
const didSub=v=>v===true||v?.didSub===true;
function stat(row,names){const a=Array.isArray(row.stats)?row.stats:[];for(const name of names){const s=a.find(x=>x.name===name);if(s&&validNum(s.value??s.displayValue))return Number(s.value??s.displayValue);}return null;}
function parseSummary(data,match){
 const rosters=Array.isArray(data?.rosters)?data.rosters:[];
 const expected=[String(match.homeTeam.id),String(match.awayTeam.id)];
 const result={};
 for(let i=0;i<rosters.length;i++){
  const group=rosters[i],teamId=String(group?.team?.id??data?.boxscore?.form?.[i]?.team?.id??"");
  if(!expected.includes(teamId)||!Array.isArray(group.roster)||result[teamId])continue;
  const played=group.roster.filter(p=>p.starter===true||didSub(p.subbedIn)||stat(p,["minutesPlayed","minutes"])>0);
  const players=played.map(p=>({id:String(p.athlete?.id??""),name:p.athlete?.displayName??p.athlete?.fullName??"",goals:stat(p,["totalGoals","goals"]),assists:stat(p,["goalAssists","assists"]),position:p.position?.abbreviation??p.position?.name??""})).filter(p=>p.id&&p.name&&p.goals!==null&&p.assists!==null);
  if(played.length<11||players.length!==played.length||new Set(players.map(p=>p.id)).size!==players.length)continue;
  result[teamId]=players;
 }
 return result;
}
function recentMatches(history,code,id,now=Date.now()){
 const seasonStart=new Date(now).getUTCMonth()>=6?Date.UTC(new Date(now).getUTCFullYear(),6,1):Date.UTC(new Date(now).getUTCFullYear()-1,6,1);
 return [...new Map(history.filter(m=>m.competitionCode===code&&m.status==="FINISHED"&&String(m.id).startsWith("espn-"+code+"-")&&Date.parse(m.utcDate)>=seasonStart&&Date.parse(m.utcDate)<now&&(String(m.homeTeam?.id)===String(id)||String(m.awayTeam?.id)===String(id))).map(m=>[m.id,m])).values()].sort((a,b)=>Date.parse(b.utcDate)-Date.parse(a.utcDate)).slice(0,5);
}
function get(history,code,id){
 const games=recentMatches(history,code,id),agg=new Map(),covered=[];
 for(const m of games){
  const row=cache[m.id],players=row?.teams?.[String(id)];
  if(!Array.isArray(players)||!players.length)continue;
  covered.push(m.utcDate);
  for(const p of players){
   if(!p?.id||!p.name||!validNum(p.goals)||!validNum(p.assists))continue;
   const a=agg.get(p.id)||{id:p.id,name:p.name,position:p.position,goals:0,assists:0,apps:0};
   a.goals+=Number(p.goals);a.assists+=Number(p.assists);a.apps++;agg.set(p.id,a);
  }
 }
 const players=[...agg.values()].filter(p=>p.goals+p.assists>0).sort((a,b)=>(b.goals+b.assists)-(a.goals+a.assists)||b.goals-a.goals||b.apps-a.apps||a.name.localeCompare(b.name,"it")).slice(0,4);
 return {games:games.length,covered:covered.length,players,attempted:games.some(m=>attempts.has(m.id)),newest:covered[0]||null,oldest:covered.at(-1)||null};
}
function targets(fixtures,history){
 const matches=new Map();
 for(const m of fixtures)for(const t of [m.homeTeam,m.awayTeam])if(t?.id&&SLUG[m.competitionCode])for(const g of recentMatches(history,m.competitionCode,t.id))matches.set(g.id,g);
 return [...matches.values()];
}
async function load(fixtures,history,onProgress=()=>{}){
 if(busy)return null;busy=true;
 const now=Date.now(),list=targets(fixtures,history),todo=list.filter(m=>!cache[m.id]||Object.keys(cache[m.id].teams||{}).length<2||now-Number(cache[m.id].readAt)>24*3600000);
 let completed=0,errors=0;
 try{
  for(let i=0;i<todo.length;i+=3){
   await Promise.all(todo.slice(i,i+3).map(async m=>{
    attempts.add(m.id);const id=String(m.id).slice(("espn-"+m.competitionCode+"-").length);
    if(!/^\d+$/.test(id)){errors++;completed++;return;}
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);
    try{
     const r=await fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/"+SLUG[m.competitionCode]+"/summary?event="+id,{cache:"no-store",signal:ctl.signal});
     if(!r.ok)throw Error("HTTP "+r.status);
     const data=await r.json();
     const teams=parseSummary(data,m);if(!Object.keys(teams).length)throw Error("Statistiche individuali incomplete");
     cache[m.id]={readAt:Date.now(),teams:{...(cache[m.id]?.teams||{}),...teams}};
     if(Object.keys(teams).length<2)errors++;
    }catch(_){errors++;}finally{clearTimeout(timer);completed++;}
   }));
   onProgress(completed,todo.length,errors);
  }
  const entries=Object.entries(cache).sort((a,b)=>Number(b[1]?.readAt||0)-Number(a[1]?.readAt||0)).slice(0,250);
  cache=Object.fromEntries(entries);let persisted=true;try{localStorage.setItem(KEY,JSON.stringify(cache));}catch(_){persisted=false;}
  return {total:list.length,requests:todo.length,errors,persisted};
 }finally{busy=false;}
}
window.PlayerRecent={get,load,targets};
})();