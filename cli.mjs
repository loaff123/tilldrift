import {readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {audit,maxBytes,trace} from './engine.mjs';
import {report,verify,decode,traceCSV} from './io.mjs';
import {samples} from './samples.mjs';

const [op='demo',file,dest,...extra]=process.argv.slice(2);
function run() {
  if (op==='demo' && file===undefined) return process.stdout.write(report(audit(samples.sale))['audit.json']);
  if (!file || !['audit','export','check','trace'].includes(op) || extra.length ||
      (op==='audit')!==(dest===undefined))
    throw new Error('node cli.mjs demo | audit INPUT.csv | trace INPUT.csv SKU | export INPUT.csv NEW_DIR | check INPUT.csv DIR');
  const info=statSync(file);
  if (!info.isFile() || info.size>maxBytes) throw new Error('SIZE');
  const csv=decode(readFileSync(file));
  if (op==='trace') return process.stdout.write(traceCSV(dest,trace(csv,audit(csv),dest)));
  if (op==='check') {
    const data={};
    for (const key of ['audit.json','items.csv','months.csv','links.csv']) {
      const path=join(dest,key);
      if (statSync(path).size>32000000) throw new Error('SIZE');
      data[key]=readFileSync(path,'utf8');
    }
    verify(csv,data);
    return console.log('Verified four files');
  }
  const result=report(audit(csv));
  if (op==='audit') return process.stdout.write(result['audit.json']);
  mkdirSync(dest);
  for (const [name,text] of Object.entries(result))
    writeFileSync(join(dest,name),text,{flag:'wx'});
}
try { run(); } catch(e) { console.error(e.message); process.exitCode=1; }
