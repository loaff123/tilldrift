import {audit,omit,maxBytes,trace} from './engine.mjs';
import {report,decode,traceCSV} from './io.mjs';
import {samples} from './samples.mjs';
import {chart,bar,formatLevel,useLog} from './chart.mjs';

const $=id=>document.getElementById(id);
const set=(id,value)=>{$(id).textContent=value;};
let zh=false,source='sale',csv,result,removed='',chosen='',tab=0,page=0,error=null,original;
const t=(en,cn)=>zh?cn:en;
const points=x=>(x>0.00005?'+':'')+(Math.abs(x)<.00005?0:x*100).toFixed(2);
const index=formatLevel;
const minCoverage=l=>Math.min(l.left,l.right);
const coverage=x=>x>0&&x<.0005?'<0.05%':(x*100).toFixed(1)+'%';
const scenarios=()=>({
  sale:t('Coffee promotion','咖啡促销'),
  switch:t('Product turnover','商品换代'),
  power:t('US electricity · 2024','美国住宅用电 · 2024'),
  local:t('Imported data','导入数据')
});
function button(label,action) {
  const b=document.createElement('button');
  b.textContent=label;
  b.onclick=action;
  return b;
}
function save(name,content) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:name.endsWith('csv')?'text/csv':'application/json'}));
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}

function load(data,key,skip='') {
  source=key; removed=skip; error=null; page=0;tab=0;
  if (!skip) original=data;
  try {
    csv=data;
    result=audit(csv);
    result.items.sort((a,b)=>Math.abs(b.gap)-Math.abs(a.gap));
    chosen=result.items[0].sku;
    $('cursor').max=result.series.length-1;
    $('cursor').value=$('cursor').max;
  } catch(e) {
    error=e;
    result=null;
  }
  render();
}

function draw() {
  if (!result) return;
  const pos=+$('cursor').value;
  const labels=t(['Chained','GEKS-T','Direct'],['逐月连锁','GEKS-T','直接比较']);
  chart($('chart'),result.series,pos,labels,t('Index levels over time. See Months below.','各月指数，详见下方月度表。'));
  const month=result.series[pos].month;
  $('cursor').setAttribute('aria-valuetext',month);
  set('date',month);
}
function scenario() {
  const i=result.items.find(i=>i.sku===chosen);
  const broken=i.without===null;
  const pair=broken?i.broken[0].join(' ↔ '):'';
  set('effect',broken?t(`No shared items for ${pair}. A full comparison is unavailable.`,`${pair} 没有共同商品，无法完整比较。`):
    t(`Gap after removal  ${points(i.without)}  (change ${points(i.without-result.gap)})`,
      `剔除后差距  ${points(i.without)}（变化 ${points(i.without-result.gap)}）`));
  $('apply').disabled=broken&&!removed;
  set('apply',removed?t('Restore full basket','恢复全部商品'):t('View without this item →','查看剔除后的结果 →'));
}

function table() {
  const tabs=t(['Items','Months','Pairs','Item trail'],['商品','月份','匹配月对','单品明细']);
  const {items,links,series,steps,gap}=result;
  $('trail').hidden=tab!==3;
  const details=tab===3?trace(csv,result,chosen):[];
  const counts=[items.length,series.length,links.length,details.length],size=12,start=page*size;
  $('tabs').replaceChildren(...tabs.map((s,i)=>{
    const b=button(s,()=>{tab=i;page=0;table();$('tabs').children[i].focus({preventScroll:true});});
    b.setAttribute('aria-pressed',String(tab===i));
    return b;
  }));
  let rows,columns;
  const slice=a=>a.slice(start,start+size);
  if (!tab) {
    set('hint',t('Contributions sum to the final gap in log points. Removing a product also changes other weights. Select an item to preview it above.',
      '各项贡献合计为期末差距，单位为对数点。剔除商品也会改变其他商品的权重。点选商品可在上方预览。'));
    columns=t(['Item','Contribution','Gap without','Change','Broken pairs'],['商品','贡献','剔除后差距','变化','失去匹配的月对']);
    const scale=Math.abs(items[0].gap);
    rows=slice(items).map(i=>[i.sku,bar(i.gap,scale)+points(i.gap),
      i.without===null?'—':points(i.without),i.without===null?'—':points(i.without-gap),i.broken.length]);
  } else if (tab===1) {
    columns=t(['Month','Chained','GEKS-T','Direct','Step gap','Revision'],['月份','连锁','GEKS-T','直接','当月差距变化','修订']);
    set('hint',t('Step gaps sum to the final gap. Revision measures how adding the last month changed earlier GEKS-T levels. Both use log points.',
      '各月差距变化合计为期末差距。修订显示加入最后一个月后，早先各月 GEKS-T 的变化。两者均用对数点表示。'));
    rows=slice(series).map((s,i)=>[s.month,index(s.chain),index(s.geks),index(s.direct),
      i+start?points(steps[i+start-1].gap):'—',s.prior===null?'—':points(s.geks-s.prior)]);
  } else if (tab===2) {
    columns=t(['Months','Matches','First share','Second share','Bilateral index'],['月份','匹配数','前月覆盖率','后月覆盖率','双边指数']);
    set('hint',t('Shared items as a share of spending in each month. The least covered comparisons come first.',
      '覆盖率为共同商品支出占对应月份总支出的比例。覆盖率最低的月对排在最前。'));
    rows=slice([...links].sort((a,b)=>minCoverage(a)-minCoverage(b))).map(l=>
      [l.from+' ↔ '+l.to,l.count,coverage(l.left),coverage(l.right),index(l.log)]);
  } else {
    set('trailLabel',t('Item','单品'));
    set('trailCSV',t('Download trail','下载单品明细'));
    $('lookup').replaceChildren(...items.map(i=>new Option(i.sku,i.sku)));
    $('lookup').value=chosen;
    $('trailCSV').onclick=()=>save('trail.csv',traceCSV(chosen,details));
    const total=points(items.find(i=>i.sku===chosen).gap);
    set('hint',t('Contribution '+total+' log points. Compare the weights on the way down and back up. Shares are within matched spending. Dashes mean no match.',
      '贡献合计 '+total+' 对数点。对照降价和回升时的权重。份额按共同商品支出计算，横线表示缺失或不匹配。'));
    columns=t(['Pair','Unit prices','Spending shares','Chained','GEKS-T','Gap'],['月对','单价','支出份额','连锁','GEKS-T','差距']);
    const price=v=>v===null?'—':v.toPrecision(5).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
    rows=slice(details).map(d=>[d.from+' ↔ '+d.to,price(d.first)+' → '+price(d.second),
      d.shareA===null?'—':coverage(d.shareA)+' → '+coverage(d.shareB),
      points(d.chain),points(d.geks),points(d.gap)]);
  }
  // SKU and month labels have already passed strict ASCII allowlists.
  $('grid').setAttribute('aria-label',tabs[tab]);
  $('grid').innerHTML='<table><thead><tr>'+columns.map(c=>'<th scope="col">'+c+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  if (!tab) $('grid').querySelectorAll('tbody td:first-child').forEach(td=>{
    const sku=td.textContent;
    td.replaceChildren(button(sku,()=>{
      chosen=sku;
      $('exclude').value=sku;
      scenario();
      $('exclude').focus();
    }));
  });
  const prev=button(t('Previous','上一页'),()=>{page--;table();$('grid').focus();});
  const next=button(t('Next','下一页'),()=>{page++;table();$('grid').focus();});
  prev.disabled=page===0;
  next.disabled=start+size>=counts[tab];
  $('pager').replaceChildren(prev,(start+1)+'–'+Math.min(start+size,counts[tab])+' / '+counts[tab],next);
  $('pager').hidden=counts[tab]<=size;
}

function explain(e) {
  const [a,b]=e.args||[];
  return ({
    HEADER:t('Expected the header month,sku,units,revenue.','首行应为 month,sku,units,revenue。'),
    ROW:t(`Invalid data on line ${a}. Check the format below.`,`第 ${a} 行无效，请核对下方格式。`),
    DUPLICATE:t(`Duplicate item and month on line ${a}.`,`第 ${a} 行商品和月份重复。`),
    MONTHS:t('Include at least two months.','至少需要两个月。'),
    MISSING:t(`Missing month between ${a} and ${b}.`,`${a} 与 ${b} 之间缺少月份。`),
    UNMATCHED:t(`No common items between ${a} and ${b}.`,`${a} 和 ${b} 没有共同商品。`),
    SIZE:t('Input exceeds the limits below.','数据超过下方限制。')
  })[e.code]||t('Could not process this file. Check UTF-8 encoding and input limits.','无法处理文件。请核对 UTF-8 编码及数据限制。');
}

function render() {
  document.documentElement.lang=zh?'zh-CN':'en';
  set('lang',t('简体中文','English'));
  set('local',t('Runs on your device','仅在本机计算'));
  set('title',t('Price index audit','价格指数核查'));
  document.title='TillDrift · '+$('title').textContent;
  set('import',t('↑ Import CSV','↑ 导入 CSV'));
  const names=scenarios();
  $('sample').replaceChildren(...Object.keys(names).filter(k=>k!=='local'||source===k).map(k=>new Option(names[k],k)));
  $('sample').value=source;
  $('sample').setAttribute('aria-label',t('Dataset','数据集'));
  set('note',({
    sale:t('The same five coffees end at their starting prices and volumes. Why does the chained index stay lower? Synthetic data.',
      '五款咖啡期末的单价和销量均回到期初水平，为什么连锁指数仍然偏低？此为模拟数据。'),
    switch:t('Only one item connects the first and last months. Check the spending shares before interpreting this synthetic example.',
      '只有一款商品贯穿首尾月份。解读此模拟案例前，请先看匹配支出的覆盖率。'),
    power:t('US EIA residential electricity sales (Dec 2026 file), 50 states and DC. State unit values include changes in customer mix and usage.',
      '美国能源信息署住宅售电数据（2026 年 12 月版本），覆盖 50 州和华盛顿特区。州级均价也受用户构成和用量变化影响。'),
    local:t('Local file. Check product identity, pack sizes and units before interpreting the results.','本地文件。解读结果前请确认商品标识、包装和单位一致。')
  })[source]);
  if (removed) set('note',t('Recalculated without '+removed+'. All shares use the remaining items.','已剔除 '+removed+'，所有份额均按剩余商品重算。'));
  set('summary',t('How to read this audit & prepare your CSV','如何解读核查结果及准备 CSV'));
  const help=t([
    'Use UTF-8 text with the header month,sku,units,revenue and one unquoted row per item and month. Example: 2025-01,Beans,50,245.75. Use consistent units and currency. Omit absent items. No quotes, returns or zero sales.',
    'Use 2–24 consecutive YYYY-MM months and up to 5,000 case-sensitive IDs (1–40 ASCII letters, digits, dots, underscores or hyphens, beginning with a letter or digit). Positive units and revenue up to one billion with at most four decimal places. Maximum 8 MB. Data stay in this tab. Reload to clear.',
    'Direct compares each month to the first. Chained compounds successive Törnqvist changes. Both weight log price changes by average expenditure shares among matched products. GEKS-T takes the geometric mean of two-leg comparisons through every month. Each pair must overlap.',
    'One log point equals 0.01 in the natural log of a ratio. The final gap is 100 × ln(chained / GEKS-T). It measures disagreement, not truth or an official CPI. Tables round to two decimals. Downloads use raw logs. The input download reflects the displayed basket.'
  ],[
    'UTF-8 文件首行为 month,sku,units,revenue。每款商品每月一行，例如 2025-01,Beans,50,245.75。统一单位和币种，缺席商品不填行。不支持引号、退货或零销售。',
    '连续 2–24 个月（YYYY-MM），最多 5000 个区分大小写的商品编号，长度 1–40 位，使用英文字母、数字、点、下划线或连字符，首位为字母或数字。数量和销售额为不超过十亿的正数，最多四位小数。文件限 8 MB，数据只留在此页面，刷新清除。',
    '直接指数比较首月和各月。连锁指数逐月累乘。两者都使用 Törnqvist 公式，按两月共同商品的平均支出份额加权对数价格变化。GEKS-T 对经由每个月的两段比较取几何平均。每对月份都要有共同商品。',
    '一个对数点等于比值自然对数的 0.01。期末差距为 100 × ln(连锁指数 / GEKS-T)，仅表示方法差异，不能据此认定偏误或官方通胀率。表格保留两位小数，下载文件使用原始对数。输入下载对应当前显示的商品。'
  ]);
  $('help').replaceChildren(...help.map(s=>{const p=document.createElement('p');p.textContent=s;return p;}));
  set('message',error?explain(error):'');
  $('panel').hidden=!!error;
  set('download',t('Download files','下载文件'));
  const template=button(t('Example CSV','示例 CSV'),()=>save('sale.csv',samples.sale));
  if (error) { $('downloads').replaceChildren(template);return; }
  const {series,items,links,gap}=result;
  const driver=items[0];
  const driverMsg=t('Largest absolute contribution from '+driver.sku+' at '+points(driver.gap)+' log points.',
    '绝对贡献最大的是 '+driver.sku+'，贡献为 '+points(driver.gap)+' 对数点。');
  set('lead',Math.abs(driver.gap)<.00005?t('Each individual contribution rounds to zero.','各单品贡献取两位小数后均为零。'):
    !removed&&source==='sale'?t('Espresso carried more weight during its price cut (35.4%) than during the rebound (15.6%). That accounts for −9.30 log points.',
      'Espresso 降价时的平均权重为 35.4%，涨回原价时只有 15.6%，贡献了 −9.30 对数点。'):driverMsg);
  set('inspect',t('Trace item →','查看单品 →'));
  $('inspect').onclick=()=>{
    chosen=driver.sku;
    $('exclude').value=chosen;
    scenario();
    tab=3;page=0;table();
    $('lookup').focus();
  };
  set('path',useLog(series)?t('Log points from base','相对基期的对数点'):t('Index paths','指数走势'));
  set('window',series[0].month+' – '+series.at(-1).month+' · '+t('Base 100','基期 100'));
  set('cursorLabel',t('Inspect month','查看月份'));
  set('outcome',t('Final gap','期末差距'));
  set('units',t('Log points','对数点'));
  set('gap',points(gap));
  $('gap').classList.toggle('pos',gap>=0);
  set('detail',removed?t('Excluding '+removed+' · Chained vs GEKS-T','已剔除 '+removed+' · 连锁与 GEKS-T'):
    t(`Chained ${index(series.at(-1).chain)} vs ${index(series.at(-1).geks)} GEKS-T.`,
      `期末连锁指数为 ${index(series.at(-1).chain)}，GEKS-T 为 ${index(series.at(-1).geks)}。`));
  set('try',removed?t('Preview a further removal','预览再剔除一项'):t('Preview one removal','预览剔除一项'));
  $('exclude').replaceChildren(...items.map(i=>new Option(i.sku,i.sku)));
  $('exclude').value=chosen;
  set('ledger',t('Inspect the gap','差距明细'));
  const minimum=coverage(Math.min(...links.map(minCoverage)));
  set('stats',t(`${items.length} items · Minimum coverage ${minimum}`,`${items.length} 项 · 最低覆盖率 ${minimum}`));
  scenario();draw();table();
  $('downloads').replaceChildren(button('input.csv',()=>save('input.csv',csv)),
    ...['audit.json','items.csv','months.csv','links.csv'].map(key=>button(key,()=>{
      const sorted=[...result.items].sort((a,b)=>a.sku<b.sku?-1:a.sku>b.sku?1:0);
      save(key,report({...result,items:sorted})[key]);
    })));
}
$('cursor').oninput=draw;
$('lang').onclick=()=>{zh=!zh;render();};
$('sample').onchange=e=>load(samples[e.target.value],e.target.value);
$('lookup').onchange=$('exclude').onchange=e=>{
  chosen=e.target.value;
  $('exclude').value=chosen;
  scenario();
  if (tab===3) {page=0;table();}
};
$('apply').onclick=()=>removed?load(original,source):load(omit(csv,chosen),source,chosen);
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];
  if (!file) return;
  e.target.value='';
  $('sample').disabled=$('import').disabled=true;
  try {
    if (file.size>maxBytes) throw {code:'SIZE'};
    load(decode(new Uint8Array(await file.arrayBuffer())),'local');
  } catch(e) {
    source='local';error=e;result=null;render();
  } finally {
    $('sample').disabled=$('import').disabled=false;
  }
};
new ResizeObserver(draw).observe($('chart'));
load(samples.sale,'sale');
