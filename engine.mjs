// All changes and contributions below are natural logs.
export const maxBytes = 8000000;
// Runtime log functions can differ by one ulp. Use binary reduction and
// 2 atanh(z), |z| <= 0.172, for reproducible cross-engine exports.
// Ratios are positive normal doubles between 1e-26 and 1e26.
function logRatio(r) {
  let e=0;
  while (r>Math.SQRT2) { r*=.5; e++; }
  while (r<Math.SQRT1_2) { r*=2; e--; }
  const z=(r-1)/(r+1),z2=z*z;
  let sum=1/23;
  for (let i=21;i>=1;i-=2) sum=1/i+z2*sum;
  return e*Math.LN2+2*z*sum;
}
function fail(code, ...args) {
  throw Object.assign(new Error([code,...args].join(' ')), {code,args});
}

export function parse(csv) {
  if (typeof csv !== 'string' || csv.length > maxBytes) fail('SIZE');
  const rows = csv.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').replace(/\n$/,'').split('\n',120002);
  if (rows.shift() !== 'month,sku,units,revenue') fail('HEADER');
  if (rows.length > 120000) fail('SIZE');
  const byMonth = new Map(), ids = new Set();
  const valid = s => /^\d{1,10}(?:\.\d{1,4})?$/.test(s) && +s>0 && +s<=1e9;
  rows.forEach((row,i)=>{
    const [m,k,u,r,...rest] = row.split(',',5);
    if (rest.length || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(m) ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(k??'') || !valid(u) || !valid(r))
      fail('ROW',i+2);
    if (!byMonth.has(m)) byMonth.set(m,new Map());
    const group = byMonth.get(m);
    if (group.has(k)) fail('DUPLICATE',i+2);
    group.set(k,{revenue:+r,price:r/u});
    ids.add(k);
    if (ids.size>5000 || byMonth.size>24) fail('SIZE');
  });
  const months = [...byMonth.keys()].sort(), skus=[...ids].sort();
  if (months.length<2) fail('MONTHS');
  const serial = s => 12*(+s.slice(0,4)) + Number(s.slice(5));
  for (let i=1;i<months.length;i++)
    if (serial(months[i])-serial(months[i-1])!==1) fail('MISSING',months[i-1],months[i]);
  const data = months.map(m=>skus.map(k=>byMonth.get(m).get(k)));
  return {months,skus,data};
}

// A matched bilateral link. Prefix and suffix sums avoid subtracting a
// dominant SKU from an almost identical total on leave-one-out passes.
function link(left,right,items,weight,dates) {
  const matches=[];
  let a=0,b=0,x=0,y=0,allA=0,allB=0;
  for (let k=0;k<left.length;k++) {
    const l=left[k],r=right[k];
    if (l) allA+=l.revenue;
    if (r) allB+=r.revenue;
    if (!l || !r) continue;
    const d=logRatio(r.price/l.price),u=l.revenue,v=r.revenue;
    matches.push({k,d,u,v,a,b,x,y});
    a+=u; b+=v; x+=u*d; y+=v*d;
  }
  const count=matches.length;
  if (!count) fail('UNMATCHED',...dates);
  const log=(x/a+y/b)/2;
  if (count===1) items[matches[0].k].broken.push(dates);
  let sa=0,sb=0,sx=0,sy=0;
  if (weight) for (let i=count-1;i>=0;i--) {
    const m=matches[i],item=items[m.k];
    item.gap+=weight*(m.u/a+m.v/b)*m.d/2;
    if (count>1) {
      const reduced=((m.x+sx)/(m.a+sa)+(m.y+sy)/(m.b+sb))/2;
      item.delta+=weight*(reduced-log);
    }
    sa+=m.u; sb+=m.v; sx+=m.u*m.d; sy+=m.v*m.d;
  }
  return {from:dates[0],to:dates[1],count,totalLeft:a,totalRight:b,left:a/allA,right:b/allB,log};
}

export function audit(csv) {
  const {months,skus,data}=parse(csv),n=months.length,last=n-1;
  const items=skus.map((sku,k)=>({sku,gap:0,delta:0,broken:[],
    prices:data.map(row=>row[k]?.price??null)}));
  const links=[],matrix=months.map(()=>Array(n).fill(0));
  for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) {
    const w=Number(j===i+1)-(Number(i===0)+Number(j===last))/n;
    const entry=link(data[i],data[j],items,w,[months[i],months[j]]);
    matrix[i][j]=entry.log;
    matrix[j][i]=-entry.log;
    links.push(entry);
  }
  const geks=(t,size)=>{
    let sum=0;
    for (let k=0;k<size;k++) sum+=matrix[0][k]+matrix[k][t];
    return sum/size;
  };
  let chain=0;
  const series=months.map((month,i)=>{
    if (i) chain+=matrix[i-1][i];
    return {month,direct:matrix[0][i],chain,geks:geks(i,n),prior:i===last?null:geks(i,last)};
  });
  const steps=series.slice(1).map(({month,geks},i)=>({
    month,gap:matrix[i][i+1]-geks+series[i].geks
  }));
  const gap=chain-series[last].geks;
  for (const item of items) {
    item.without=item.broken.length?null:gap+item.delta;
    delete item.delta;
  }
  for (const rows of [steps,items])
    if (!(Math.abs(rows.reduce((s,r)=>s+r.gap,0)-gap)<=1e-9)) fail('BALANCE');
  return {series,items,links,steps,gap};
}

export function omit(csv,sku) {
  return csv.replaceAll('\r\n','\n').split('\n').filter((r,i)=>!i||r.split(',')[1]!==sku).join('\n');
}

// Explain one product against the active basket. Zero-weight links matter
// for window validity, but contribute nothing to the terminal gap.
export function trace(csv,result,sku) {
  const {data,skus,months}=parse(csv);
  const k=skus.indexOf(sku);
  if (k<0) fail('UNKNOWN');
  const rows=[];
  for (const link of result.links) {
    const i=months.indexOf(link.from),j=months.indexOf(link.to);
    const a=data[i][k],b=data[j][k];
    const adjacent=Number(j===i+1);
    const paths=(Number(i===0)+Number(j===months.length-1))/months.length;
    if (!adjacent&&!paths) continue;
    const matched=Boolean(a&&b);
    const shareA=matched?a.revenue/link.totalLeft:null;
    const shareB=matched?b.revenue/link.totalRight:null;
    const log=matched?(shareA+shareB)*logRatio(b.price/a.price)/2:0;
    rows.push({from:link.from,to:link.to,first:a?.price??null,second:b?.price??null,
      shareA,shareB,chain:adjacent*log,geks:paths*log,gap:(adjacent-paths)*log});
  }
  const expected=result.items.find(item=>item.sku===sku).gap;
  if (!(Math.abs(rows.reduce((s,l)=>s+l.gap,0)-expected)<=1e-9)) fail('BALANCE');
  return rows.sort((a,b)=>Math.abs(b.gap)-Math.abs(a.gap));
}
