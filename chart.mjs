const color=['#c4472c','#007964','#646b86'];
export const fmt=(x,d=2)=>Math.abs(x)>=1e5 || (x!==0&&Math.abs(x)<.001)?x.toExponential(2):x.toFixed(d);
export const level=x=>100*Math.exp(x);
const seriesKeys=['chain','geks','direct'];
export const useLog=series=>series.some(s=>seriesKeys.some(k=>Math.abs(s[k])>6));
export function formatLevel(x) {
  if (Math.abs(x)<=6) return fmt(level(x));
  const log10=2+x/Math.LN10;
  const exponent=Math.floor(log10);
  const coefficient=Number((10**(log10-exponent)).toFixed(2));
  return coefficient===10?'1.00e'+(exponent+1):coefficient.toFixed(2)+'e'+exponent;
}

export function chart(container,series,position,labels,descr) {
  const axis=useLog(series)?x=>100*x:level;
  const w=Math.max(230,Math.floor(container.clientWidth)),h=w<440?204:220;
  const val=series.flatMap(row=>seriesKeys.map(k=>axis(row[k])));
  const min=Math.min(...val),max=Math.max(...val);
  const spread=Math.max(1e-8,max-min);
  const tick=10**Math.floor(Math.log10(spread/4));
  const step=[1,2,2.5,5,10].map(x=>tick*x).find(x=>x>=spread/4)??10*tick;
  const top=Math.ceil(max/step)*step,low=Math.floor(min/step)*step;
  const count=Math.max(1,Math.round((top-low)/step));
  const ticks=Array.from({length:count+1},(_,i)=>fmt(low+i*step,Math.min(10,Math.max(0,1-Math.floor(Math.log10(step))))).replace(/\.0+$/,''));
  const left=10+Math.max(...ticks.map(s=>s.length))*7,end=w-12;
  const x=i=>left+i*(end-left)/(series.length-1);
  const y=v=>h-28-(v-low)/(count*step)*(h-44);
  const point=(i,k)=>x(i)+','+y(axis(series[i][k]));
  const line=k=>series.map((s,i)=>point(i,k));
  const labelsEvery=Math.ceil(series.length*44/(end-left));
  const label=(a,b,s,anchor='middle')=>`<text x="${a}" y="${b}" text-anchor="${anchor}" font-size="11" fill="#516965">${s}</text>`;
  let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${descr}">`;
  ticks.forEach((t,i)=>{
    const py=y(low+i*step);
    svg+=`<path d="M${left} ${py}H${end}" stroke="#dae3df"/>`+label(left-8,py+4,t,'end');
  });
  svg+=`<polygon points="${[...line('chain'),...line('geks').reverse()].join(' ')}" fill="#fcdfd3" opacity=".62"/>`;
  series.forEach((s,i)=>{
    if (!(i%labelsEvery)) svg+=label(x(i),h-6,s.month.slice(5));
  });
  svg+=`<path d="M${x(position)} 9V${h-24}" stroke="#859b97" stroke-dasharray="3 4"/>`;
  seriesKeys.forEach((k,j)=>{
    svg+=`<polyline points="${line(k).join(' ')}" fill="none" stroke="${color[j]}" stroke-linejoin="round" stroke-width="${j===2?1.8:3}" stroke-dasharray="${j===2?'4 5':'none'}"/>`;
    series.forEach((s,i)=>{
      const r=i===position?5:3,cy=y(axis(s[k]));
      if (j===2&&i!==position) return;
      svg+=`<circle cx="${x(i)}" cy="${cy}" r="${j===2?2:r}" fill="${color[j]}" stroke="white" stroke-width="1.3"/>`;
    });
  });
  container.innerHTML=svg+'</svg>';
  document.querySelector('#legend').innerHTML=seriesKeys.map((k,i)=>
    `<div><span>${labels[i]}</span><b>${formatLevel(series[position][k])}</b></div>`).join('');
  container.onpointerdown=e=>{
    const ratio=(e.clientX-container.getBoundingClientRect().left-left)/(end-left);
    const cursor=document.querySelector('#cursor');
    cursor.value=Math.round(ratio*(series.length-1));
    cursor.dispatchEvent(new Event('input'));
  };
}

export function bar(v,scale) {
  const width=scale?Math.abs(v/scale)*44:0;
  return `<svg width="94" height="18" aria-hidden="true"><rect x="${v<0?47-width:47}" y="3" width="${width}" height="12" rx="2" fill="${color[Number(v>0)]}"/><path d="M47 0V18" stroke="#a2b3af"/></svg>`;
}
