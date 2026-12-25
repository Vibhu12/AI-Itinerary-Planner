import {generate} from '../dist/engine.mjs';
import {scorePlan} from '../dist/ai/planner-metrics.mjs';
export const basePrefs={city:'udaipur',days:7,group:'family',pace:'balanced',interests:['culture','food','outdoors'],date:'2027-02-09'};
export function workload(unique=40){
  const all=[];
  for(const group of ['family','couple','solo','friends'])for(let i=0;i<16;i++){
    const prefs={...basePrefs,group,interests:['culture','food','outdoors','shopping'].filter((_,j)=>i&(1<<j))};
    all.push({prefs,score:scorePlan(generate(prefs),prefs).quality});
  }
  const low=all.filter(x=>x.score<100-1e-9),perfect=all.filter(x=>x.score>=100-1e-9);
  const chosen=[];while(chosen.length<unique&&(low.length||perfect.length)){
    if(low.length)chosen.push(low.shift().prefs);
    if(chosen.length<unique&&perfect.length)chosen.push(perfect.shift().prefs);
  }
  return [...chosen,...chosen.map(p=>({...p})),...chosen.slice(0,Math.ceil(unique/2)).map(p=>({...p,date:'2027-03-09'}))];
}
