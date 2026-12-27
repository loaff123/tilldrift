import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {audit,parse,omit} from './engine.mjs';
import {samples} from './samples.mjs';
import {report,verify,decode} from './io.mjs';
const {sale,power}=samples;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
const header='month,sku,units,revenue\n';
test('offline scenarios agree with standalone input files',()=>{
  for (const [name,csv] of Object.entries(samples))
    assert.equal(csv,readFileSync('examples/'+name+'.csv','utf8'));
});
test('same prices and quantities at both ends',()=>{
  const {series,items,gap}=audit(sale);
  close(series.at(-1).geks,0); close(series.at(-1).direct,0);
  assert.ok(gap<-.12);
  const house=items.find(i=>i.sku==='House');
  close(house.gap,0);
  assert.ok(Math.abs(house.without-gap)>.02);
});
test('two months reduce to a bilateral index with matched shares',()=>{
  const r=audit(header+'2024-12,A,1,3\n2024-12,B,1,1\n2025-01,A,1,6\n2025-01,B,1,1\n2025-01,C,1,93');
  close(r.links[0].log,(3/4+6/7)*Math.log(2)/2);
  close(r.links[0].right,.07);
  close(r.gap,0);close(r.series[0].prior,0);
});
test('churn, essential bridges and reweighting',()=>{
  const r=audit(samples.switch);
  assert.ok(r.gap>.03);
  close(r.series.at(-1).direct,0);
  const core=r.items.find(i=>i.sku==='Core');
  assert.equal(core.without,null);
  assert.deepEqual(core.broken,[['2025-01','2025-04']]);
  assert.throws(()=>audit(omit(samples.switch,'Core')),/UNMATCHED/);
});
test('all removable products match a fresh run and both decompositions balance',()=>{
  for (const csv of Object.values(samples)) {
    const r=audit(csv);
    for (const a of [r.items,r.steps]) close(r.gap,a.reduce((s,i)=>s+i.gap,0));
    for (const i of r.items) if (i.without!==null)
      close(i.without,audit(omit(csv,i.sku)).gap);
  }
});
test('constant prices with one bridge and changing volume',()=>{
  const r=audit(header+'2025-01,A,5,10\n2025-02,A,7,14\n2025-03,A,6,12');
  close(r.gap,0); assert.equal(r.items[0].without,null);
});
test('removing a dominant product preserves the small pair',()=>{
  const csv=header+'2025-01,A,1,1000000000\n2025-01,B,3,0.0001\n2025-02,A,3,1000000000\n2025-02,B,1,0.0002\n2025-03,A,1,1000000000\n2025-03,B,4,0.0001';
  close(audit(csv).items[0].without,0);
});
test('row order, product-specific unit and common currency invariance',()=>{
  const rows=sale.trim().split('\n').slice(1).reverse();
  assert.deepEqual(audit(sale),audit(header+rows.join('\n')));
  const r=audit(header+rows.map(row=>{
    const [m,k,q,v]=row.split(',');
    return [m,k,k==='Decaf'?q*100:q,v*3].join(',');
  }).join('\n'));
  r.series.forEach((s,i)=>['chain','geks','direct'].forEach(k=>close(s[k],audit(sale).series[i][k])));
});
test('prior-window revision with EIA snapshot',()=>{
  const r=audit(power),prior=audit(power.split('2024-12')[0]);
  assert.equal(r.items.length,51);
  assert.equal(r.links.length,66);
  close(r.gap,-.0017521926339769);
  prior.series.forEach((s,i)=>close(s.geks,r.series[i].prior));
});
test('negative controls for corrupt reports',()=>{
  for (const key of Object.keys(report(audit(sale)))) {
    const files=report(audit(sale));
    files[key]=files[key].replace(/\d/,'X');
    assert.throws(()=>verify(sale,files),/Mismatch/);
  }
});
test('malformed uploads, empty intersections, duplicate observations and missing month',()=>{
  const row='2025-01,X,1,10\n';
  for (const bad of ['=SUM()', '-Z','<b>', ' Z','A/B','', '@A']) assert.throws(()=>audit(header+row+'2025-02,'+bad+',3,2'),/ROW/);
  for (const q of ['NaN','0','1e3','-4','0.00001','1000000001']) assert.throws(()=>audit(header+row+'2025-02,X,'+q+',1'),/ROW/);
  assert.throws(()=>audit(header+row+row),/DUPLICATE/);
  assert.throws(()=>audit(header+row+'2025-03,X,1,2'),/MISSING/);
  assert.throws(()=>audit(header+row+'2025-02,Y,1,2'),/UNMATCHED/);
  assert.throws(()=>parse(header+row),/MONTHS/);
  assert.throws(()=>decode(Uint8Array.of(255)));
  assert.throws(()=>parse(header+'A'.repeat(8000001)),/SIZE/);
  assert.deepEqual(audit('\uFEFF'+sale.replaceAll('\n','\r\n')),audit(sale));
});
import {trace} from './engine.mjs';
import {formatLevel,useLog} from './chart.mjs';

test('SKU trails balance over churn and round trips',()=>{
  for (const csv of Object.values(samples)) {
    const r=audit(csv);
    for (const i of r.items) {
      const paths=trace(csv,r,i.sku);
      close(paths.reduce((s,l)=>s+l.chain-l.geks,0),i.gap);
    }
    assert.throws(()=>trace(csv,r,'Unknown'),/UNKNOWN/);
  }
});
test('extreme chains retain finite display values in both directions',()=>{
  for (const reverse of [false,true]) {
    let csv=header;
    for (let i=0;i<24;i++) {
      const m=(2023+Math.floor(i/12))+'-'+String(i%12+1).padStart(2,'0');
      csv+=m+',A,1,0.0001\n';
      for (const k of [i-1,i]) if(k>=0&&k<23)
        csv+=m+',X'+k+','+((k===i)!==reverse?'1000000000,0.0001':'0.0001,1000000000')+'\n';
    }
    const r=audit(csv);
    assert.ok(useLog(r.series));
    const value=r.series.at(-1).chain;
    assert.ok(reverse?value<-1000:value>1000);
    assert.match(formatLevel(value),/^[1-9]\.\d{2}e-?\d{3}$/);
  }
  assert.notEqual(formatLevel(Math.log(.00002)),'0.00');
});
