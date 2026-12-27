import {audit,maxBytes} from './engine.mjs';

export function decode(bytes) {
  if (bytes.length>maxBytes) throw new Error('SIZE');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}

export function report(result) {
  const {items,series,gap,steps,links}=result;
  const lines = rows=>rows.map(row=>row.join(',')).join('\n')+'\n';
  return {
    'audit.json':JSON.stringify(result,null,2)+'\n',
    'items.csv':lines([['sku','contribution_log','gap_without_log','change_log','broken_pairs'],
      ...items.map(i=>[i.sku,i.gap,i.without,i.without===null?null:i.without-gap,i.broken.length])]),
    'months.csv':lines([['month','direct_log','chain_log','geks_log','earlier_geks_log','step_gap_log'],
      ...series.map((s,i)=>[s.month,s.direct,s.chain,s.geks,s.prior,steps[i-1]?.gap])]),
    'links.csv':lines([['from','to','matched','from_coverage','to_coverage','tornqvist_log'],
      ...links.map(l=>[l.from,l.to,l.count,l.left,l.right,l.log])])
  };
}

export function verify(csv,artifacts) {
  const expected=report(audit(csv));
  for (const [key,content] of Object.entries(expected))
    if (content!==artifacts[key]) throw new Error('Mismatch '+key);
}

export function traceCSV(sku,rows) {
  const keys=['from','to','first','second','shareA','shareB','chain','geks','gap'];
  return 'sku,from,to,first_price,second_price,first_share,second_share,chain_log,geks_log,gap_log\n'+
    rows.map(r=>[sku,...keys.map(k=>r[k])].join(',')).join('\n')+'\n';
}
