/** Build an offline preview with the shipped dashboard components on synthetic data. */
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const entry = `
import { applyLanguage, language } from './client/src/shared/i18n/index.ts';
import { createRoot } from 'react-dom/client';
import { periodOf, dayFigures, periodTotals, forecast, addDays } from '@msave/shared';
import { reportApi } from './client/src/shared/api/money.ts';
import { MobileDashboard } from './client/src/pages/mobile/MobileDashboard.tsx';
import './client/src/pages/mobile/mobile.css';
import './client/src/shared/styles/global.css';
import './client/src/shared/styles/screens.css';
import './client/src/shared/styles/master-money.css';

const date='2026-12-13';
const labels=['Продукты','Транспорт','Дом','Досуг','Кафе','Здоровье','Зарплата'];
const categories=labels.map((name,id)=>({
  name,id:String(id),glyph:['🛒','🚕','🏠','🎬','☕','💊','💰'][id],archived:true,
}));
const facts=[[0,6,43600],[1,0,2750],[2,1,1200],[3,6,16000],[3,2,4800],[4,3,1460],[5,0,1230],
  [6,6,9600],[6,4,1900],[7,0,2000],[8,1,1000],[9,6,25500],[9,0,1870],[10,3,3000],[11,1,1350],
  [12,4,740],[13,0,1290],[13,1,300]].map(([d,i,v])=>({date:d?'2026-12-'+String(d).padStart(2,'0'):'2026-11-20',
    kind:i===6?'income':'expense', amountKopeks:v*100,categoryId:String(i)}));
const net=rows=>rows.reduce((s,r)=>s+(r.kind==='income'?1:-1)*r.amountKopeks,0);
const limits={'0':26000,'1':6500,'3':8000,all:68000};
reportApi.get=async({today,anchor,period:kind})=>{
  const period=periodOf(anchor,kind), {from,to}=period;
  const asOf=to<today?to:today;
  const openingKopeks=net(facts.filter(f=>f.date<from));
  const closingKopeks=net(facts.filter(f=>f.date<=asOf));
  function planFor(rubles){
    const plan=new Map();
    const end=to<'2026-12-31'?to:'2026-12-31';
    for(let d=from>'2026-12-01'?from:'2026-12-01';d<=end;d=addDays(d,1)){
      const i=Number(d.slice(-2));
      plan.set(d,Math.round(rubles*100*i/31)-Math.round(rubles*100*(i-1)/31));
    }
    return plan;
  }
  function side(kind){
    const isExpense=kind==='expense';
    const entries=facts.filter(f=>f.date>=from&&f.date<=asOf&&f.kind===kind);
    const days=dayFigures({kind,from,to,facts:entries,plan:planFor(isExpense?limits.all:0)});
    const totals=periodTotals(days,kind);
    const projection=(rows,fact,plan)=>forecast({period,today,factToDate:fact,planTotal:plan,spreadDays:new Set(rows.map(f=>f.date)).size});
    const budget=limit=>limit?{limit,warningLimit:limit,proportional:false,dailyAllowance:0}:null;
    const forecasts=[];
    const parts=categories.map(c=>{
      const rows=entries.filter(f=>f.categoryId===c.id);
      const value=Math.abs(net(rows));
      const limit=isExpense?[...planFor(limits[c.id]??0).values()].reduce((s,n)=>s+n,0):0;
      forecasts.push({categoryId:c.id,...projection(rows,value,limit)});
      return {categoryId:c.id,fact:value,spentToDate:value,budget:budget(limit),plan:limit};
    }).filter(c=>c.fact||c.plan);
    return {days,totals,toDate:{fact:totals.fact},generalBudget:budget(totals.plan),categories:parts,forecasts,
      forecast:projection(entries,totals.fact,totals.plan)};
  }
  return {period,periodBalance:{asOf,openingKopeks,closingKopeks},categories,expense:side('expense'),income:side('income')};
};
const root=createRoot(document.querySelector('main'));
const toggle=document.querySelector('#language');
function show(lang) {
  applyLanguage(lang);
  const en=lang==='en';
  const names=en?['Groceries','Transport','Home','Leisure','Cafés','Health','Salary']:labels;
  categories.forEach((c,i)=>{c.name=names[i]});
  document.title=en?'MasterMoney · Dashboard demo':'MasterMoney · Демо дашборда';
  document.querySelector('#caption').textContent=en?'Demo · 13 Dec 2026':'Демо · 13 дек 2026';
  toggle.textContent=en?'Русский':'English';
  toggle.setAttribute('lang',en?'ru':'en');
  root.render(<MobileDashboard key={lang} date={date} revision={0}/>);
}
toggle.addEventListener('click',()=>show(language()==='ru'?'en':'ru'));
show(language());
`;
const out = await build({
  stdin:{contents:entry,loader:'tsx',resolveDir:process.cwd()},jsx:'automatic',bundle:true,write:false,
  outdir:'demo',minify:true,define:{'process.env.NODE_ENV':'"production"'},
});
const bundle=ext=>out.outputFiles.find(f=>f.path.endsWith(ext)).text;
const brand=await readFile('client/public/app-icons/master-money.svg','utf8');
const html=`<!doctype html><html lang="ru"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'">
<title>MasterMoney · Демо дашборда</title>
<style>${bundle('.css')}
body{background:#e9eefb}.pocket-brand{padding:13px 14px;justify-content:space-between}
.pocket-brand svg{width:min(52%,195px)}#language{color:#2943c3;background:#edf0ff;border:0;border-radius:12px;padding:9px 12px;font-size:14px;cursor:pointer}#caption{text-align:center;color:#536586;font-size:12px;margin:8px 0 0}
.pocket{max-width:465px}.pocket-content{padding-bottom:40px}
</style></head><body><div class="pocket"><header class="pocket-brand">${brand}<button id="language" type="button"></button></header><div id="caption"></div>
<main class="pocket-content"></main></div>
<script>${bundle('.js').replaceAll('</script','<\\/script')}</script></body></html>`;
await mkdir('../outputs',{recursive:true});
await writeFile(process.argv.includes('--release') ? '../outputs/MasterMoney-demo.html' :
  '../outputs/MasterMoney — дашборд.html',html);
