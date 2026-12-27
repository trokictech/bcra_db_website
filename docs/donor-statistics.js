import {share,within} from './ledger.js?v=programFilters1'

const percent=(n,d)=>d?100*n/d:null
const count=(label,definition,ids,previous)=>({label,definition,format:'count',target:'donor',
  ids:ids||[],value:ids?.length??null,previous:previous?.length??null})
const rate=(label,definition,ids,base,previous=null)=>({label,definition,format:'percent',target:'donor',
  ids:ids||[],numerator:ids?.length??0,denominator:base?.length??0,value:percent(ids?.length,base?.length),previous})

/* A donor can hold several pledges and switch beneficiaries or roles
   without leaving the program. Each set contains distinct people. */
function participation(pledges,periods){
  const seen=new Set(pledges.filter(row=>row.start<periods[0].start).map(row=>row.donor_id))
  const history=[]
  let last
  for(const {start,asOf} of periods){
    const sponsors=new Set()
    for(const row of pledges)if(within(row.start,row.end,start,asOf))sponsors.add(row.donor_id)
    const ids=[...sponsors]
    const first=ids.filter(id=>!seen.has(id))
    const returning=ids.filter(id=>last&&seen.has(id)&&!last.has(id))
    const retained=last&&ids.filter(id=>last.has(id))
    const lost=last&&[...last].filter(id=>!sponsors.has(id))
    history.push({sponsors,ids,first,returning,retained,lost,retention:percent(retained?.length,last?.size)})
    for(const id of first)seen.add(id)
    last=sponsors
  }
  return history
}

/* Annual return allows a gap in sponsorship. A partly observed calendar
   year can add entrants but cannot establish a full follow-up year. */
function annualCohorts(pledges,asOf){
  const lastYear=Number(asOf.slice(0,4))-Number(!asOf.endsWith('-12-31'))
  const active=new Map(),first=new Map(),cohorts=new Map()
  for(const row of pledges){
    const id=row.donor_id,start=Number(row.start.slice(0,4))
    if(!first.has(id)||first.get(id)>start)first.set(id,start)
    const end=Math.min(lastYear,Number(row.end.slice(0,4)))
    for(let year=start;year<=end;year++){
      if(!active.has(year))active.set(year,new Set())
      active.get(year).add(id)
    }
  }
  for(const [id,year] of first){
    if(!cohorts.has(year))cohorts.set(year,[])
    cohorts.get(year).push(id)
  }
  const years=[...cohorts.keys()].sort((a,b)=>a-b)
  const horizon=Math.min(10,Math.max(0,lastYear-(years[0]??lastYear)))
  const follow=Array.from({length:horizon},(_,n)=>n+1)
  return {title:'Sponsor cohorts',group:'First year',description:'Grouped by first observed sponsorship year. Each percentage shows who sponsored again that calendar year, including returns after a gap. A dash marks incomplete follow-up.',
    columns:['Sponsors',...follow.map(n=>'+'+n+(n===1?' year':' years'))],
    rows:years.map(year=>{
      const ids=cohorts.get(year)
      return {label:String(year),cells:[count('First observed in '+year,'Sponsors first seen in this calendar year.',ids),
        ...follow.map(n=>year+n>lastYear?null:rate(year+' cohort in '+(year+n),
          'Sponsors from the original cohort with coverage during '+(year+n)+'.',
          ids.filter(id=>active.get(year+n)?.has(id)),ids))]
        .map((metric,i)=>{
          const end=(year+i)+'-12-31'
          return metric&&{...metric,cycle:{start:(year+i)+'-01-01',end,asOf:asOf<end?asOf:end}}
        })}
    })}
}

/* Discrete Kaplan–Meier estimate. A first missed cycle ends the initial
   run. At the cut-off, remove ongoing runs before the next risk set. */
function continuity(history,periods){
  const completed=history.length-Number(periods.at(-1).asOf<periods.at(-1).end)
  const risk=[],exits=[]
  for(let start=0;start<completed;start++)for(const id of history[start].first){
    for(let step=1;start+step<completed;step++){
      if(!risk[step]){risk[step]=[];exits[step]=0}
      risk[step].push(id)
      if(!history[start+step].sponsors.has(id)){exits[step]++;break}
    }
  }
  const points=[],rows=[]
  let survival=1
  for(let step=1;step<risk.length;step++){
    const ids=risk[step],lost=exits[step]
    survival*=1-lost/ids.length
    const metric={label:'After '+step+(step===1?' cycle':' cycles'),value:100*survival,format:'percent',target:'donor',ids,
      definition:'Cumulative chance of continuing through this step. Of '+ids.length+' sponsors still at risk, '+lost+' missed this cycle. Select to see the risk set.'}
    points.push({label:String(step),metric})
    if(step<=4||step===6||step===8||step===10||step===risk.length-1)rows.push(metric)
  }
  const title='Uninterrupted sponsorship'
  const description=points.length?
    'Estimated share continuing from first observed sponsorship until the first missed cycle. Only completed cycles contribute. Each step uses sponsors with enough follow-up.':
    'At least two completed cycles with sponsors in the earlier cycle are needed.'
  return {section:{title,description,rows},survival:{title,description,points}}
}

function middle(values){
  const n=values.length
  return n?(values[Math.floor(n/2)]+values[Math.floor((n-1)/2)])/2:null
}

function rankedPledges(pledges,{start:from,asOf:to}){
  const groups=new Map()
  for(const row of pledges){
    if(!within(row.start,row.end,from,to))continue
    if(!groups.has(row.donor_id))groups.set(row.donor_id,{id:row.donor_id,total:0,ids:[]})
    const group=groups.get(row.donor_id)
    group.total+=share(row,from,to)
    group.ids.push(row.pledge_id)
  }
  return [...groups.values()].sort((a,b)=>b.total-a.total||String(a.id).localeCompare(String(b.id)))
}

/* Each range includes both endpoint cents. The square-root rule sets
   the bin count, limited to eight and adjusted for whole cents. */
function pledgeHistogram(ranked){
  const title='Sponsors by pledge amount'
  if(!ranked.length)return {title,description:'No sponsorship pledges in the selected period.',rows:[]}
  const min=ranked.at(-1).total,span=ranked[0].total-min+1
  const width=Math.ceil(span/Math.min(8,Math.ceil(Math.sqrt(ranked.length))))
  const bins=Array.from({length:Math.ceil(span/width)},()=>[])
  for(const {id,total} of ranked)bins[Math.floor((total-min)/width)].push(id)
  const description='Each sponsor counts once. Pledges are prorated by days of coverage through the cutoff and added per sponsor. Each range includes both endpoints.'
  const rows=bins.map((ids,i)=>{
    const lower=min+i*width,upper=lower+width-1
    const label=(lower/100).toFixed(2)+(upper===lower?'':'–'+(upper/100).toFixed(2))
    return {...count('Pledges of '+label,description,ids),lower,upper}
  })
  return {title,description,rows}
}

function distribution(ranked,{start:from,asOf:to}){
  const total=rows=>rows.reduce((sum,row)=>sum+row.total,0)
  const amount=total(ranked),n=ranked.length
  const metric=(label,format,value,definition,rows=ranked)=>({label,format,value,definition,target:'report',
    ids:rows.flatMap(r=>r.ids),from,to})
  const mean=n?Math.round(amount/n):null
  const median=n?Math.round(middle(ranked.map(row=>row.total))):null
  const hhi=amount?ranked.reduce((sum,row)=>sum+(100*row.total/amount)**2,0):null
  return {title:'Pledge distribution',description:'Each sponsor’s pledges are prorated by days of coverage in the selected cycle through the cutoff. Amounts reflect commitments regardless of settlement. See In range in the pledge report.',
    rows:[metric('Mean per sponsor','money',mean,'Total prorated commitments divided by distinct sponsors.'),
      metric('Median per sponsor','money',median,'Middle sponsor total, averaging the middle two for an even number of sponsors.'),
      ...[1,5,10,20].filter(k=>k===1||k<=n).map(k=>{
        const top=ranked.slice(0,k)
        return metric(k===1?'Largest sponsor':'Top '+k+' sponsors','percent',percent(total(top),amount),
          'Share of prorated commitments from the highest pledging '+(k===1?'sponsor.':k+' sponsors.'),top)
      }),
      metric('Concentration (HHI)','number',hhi,'Sum of squared percentage shares. A single sponsor provides all commitments at 10,000.')]}
}

function movementMetrics(now,last){
  const retention=rate('Sponsor retention','Share of previous-cycle sponsors also sponsoring in the selected cycle through the cutoff.',
    now.retained,last?.ids,last?.retention)
  const lapsed={...count('Lapsed sponsors','Previous-cycle sponsors with no sponsorship so far this cycle.',now.lost,last?.lost),lowerIsBetter:true}
  const attrition={...rate('Attrition','Share of previous-cycle sponsors absent through the cutoff.',now.lost,last?.ids,
    last?.retention==null?null:100-last.retention),lowerIsBetter:true}
  const cards=[count('Sponsors','Distinct primary and co-sponsors with any coverage during this cycle through the cutoff.',now.ids,last?.ids),
    count('First observed','Sponsors with no earlier sponsorship in the selected program scope on file.',now.first,last?.first),
    retention,count('Reactivated','Sponsors returning after at least one full cycle away.',now.returning,last?.returning)]
  return {cards,retention,lapsed,attrition,
    retained:count('Retained sponsors','Previous-cycle sponsors also seen this cycle.',now.retained,last?.retained)}
}

export function donorStatistics({index,periods,program}){
  const period=periods.at(-1)
  const pledges=index.report.filter(row=>row.donor_id&&row.start&&row.end&&row.start<=row.end&&
    row.start<=period.asOf&&(!program||row.program===program))
  const history=participation(pledges,periods),now=history.at(-1)
  const {cards,retention,lapsed,attrition,retained}=movementMetrics(now,history.at(-2))
  const activeCycles=now.ids.map(id=>history.reduce((n,h)=>n+Number(h.sponsors.has(id)),0)).sort((a,b)=>a-b)
  const tenure={label:'Median cycles sponsored',format:'number',value:middle(activeCycles),target:'donor',ids:now.ids,
    definition:'For sponsors participating this cycle, the median number of cycles with sponsorship in the available history, including this cycle and returns after gaps.'}
  const movement={title:'Sponsor movement',description:'Sponsorship terms determine participation. Each sponsor counts once per cycle, including co-sponsors. Results depend on the history on file.'+
    (period.asOf<period.end?' The selected cycle is still open. Lapses are provisional.':''),
    rows:[retained,lapsed,attrition,tenure]}
  const matrices=[{title:'Participation by cycle',description:'Cycles are labeled by start date. Each row follows the same program selection.',
    columns:['Sponsors','First observed','Retained','Reactivated','Lapsed','Retention'],
    rows:history.map((h,i)=>{
      const m=movementMetrics(h,history[i-1])
      return {label:periods[i].start,cells:[m.cards[0],m.cards[1],m.retained,m.cards[3],m.lapsed,m.retention]
        .map(metric=>({...metric,cycle:periods[i]}))}
    }).slice(-10)}]
  const ranked=rankedPledges(pledges,period)
  const {section,survival}=continuity(history,periods)
  return {cards,retention,lapsed,matrices,sections:[movement,distribution(ranked,period),section],
    cohorts:annualCohorts(pledges,period.asOf),histogram:pledgeHistogram(ranked),survival}
}
