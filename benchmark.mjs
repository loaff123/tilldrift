import {audit,parse} from './engine.mjs';
import {strict as assert} from 'node:assert';
import {cpus} from 'node:os';

function panel(count,n) {
  let seed=1759;
  const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  let csv='month,sku,units,revenue\n';
  for (let t=0;t<n;t++) {
    const m=(2023+Math.floor(t/12))+'-'+String(t%12+1).padStart(2,'0');
    for (let k=0;k<count;k++) {
      if (n<24 && k>1 && rand()<.18) continue;
      const qty=1+Math.floor(rand()*1000),price=5+Math.floor(rand()*40);
      csv+=m+',K'+k+','+qty+','+qty*price+'\n';
    }
  }
  return csv;
}

// Parse once. Evaluate the same final gap only, without creating any
// diagnostics. Every pair is checked for overlap in each reduced panel.
function naive(csv) {
  const {skus,data}=parse(csv),n=data.length;
  return skus.map((_,skip)=>{
    let adjacent=0,paths=0;
    for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) {
      let a=0,b=0,x=0,y=0;
      for (let k=0;k<skus.length;k++) {
        const l=data[i][k],r=data[j][k];
        if (k===skip||!l||!r) continue;
        const d=Math.log(r.price/l.price);
        a+=l.revenue; b+=r.revenue;
        x+=d*l.revenue; y+=d*r.revenue;
      }
      if (!a) return null;
      const log=.5*(x/a+y/b);
      if (i+1===j) adjacent+=log;
      if (!i) paths+=log;
      if (j===n-1) paths+=log;
    }
    return adjacent-paths/n;
  });
}
const fast=csv=>audit(csv).items.map(i=>i.without);
function timed(f,csv,limit=30000) {
  const t=performance.now(),values=f(csv),ms=performance.now()-t;
  assert.ok(ms<=limit);
  return {ms,values};
}
const stress=process.argv.includes('--stress');
const results=[];
if (stress) {
  const csv=panel(5000,24);
  const {ms,values}=timed(audit,csv,10000);
  assert.equal(values.items.length,5000);
  assert.ok(values.items.every(i=>Number.isFinite(i.without)));
  results.push({ms,rows:120000,links:values.links.length,gap:values.gap,bytes:Buffer.byteLength(JSON.stringify(values,null,2))});
} else {
  for (const count of [5,40,160,640]) {
    const csv=panel(count,12),resultsMs={fast:[],naive:[]};
    let maxError=0;
    fast(csv); naive(csv);
    for (let r=0;r<6;r++) {
      const a={};
      for (const f of (r%2?[fast,naive]:[naive,fast])) {
        a[f.name]=timed(f,csv);
        resultsMs[f.name].push(a[f.name].ms);
      }
      for (let i=0;i<count;i++) {
        const v=a.fast.values[i],w=a.naive.values[i];
        assert.ok(Number.isFinite(v)&&Number.isFinite(w));
        maxError=Math.max(maxError,Math.abs(v-w));
      }
    }
    const median=xs=>{
      const v=[...xs].sort((a,b)=>a-b);
      return (v[2]+v[3])/2;
    };
    const fastMs=median(resultsMs.fast),naiveMs=median(resultsMs.naive);
    assert.ok(maxError<=1e-9 && (count!==640||fastMs<naiveMs));
    results.push({count,months:12,maxError,fastMs,naiveMs,ratio:naiveMs/fastMs,resultsMs});
  }
}
console.log(JSON.stringify({seed:1759,node:process.version,cpu:cpus()[0].model,peakKiB:process.resourceUsage().maxRSS,results},null,2));
