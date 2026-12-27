import {ageAt,ageLimits,anniversary,labels,sum} from './ledger.js?v=programFilters1'

const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000
const active=(e,day)=>e.start_on<=day&&(!e.end_on||e.end_on>=day)
const during=(d,first,last)=>!!d&&first<=d&&d<=last
const matches=(r,e)=>e&&r.beneficiary_id===e.beneficiary_id
const percent=(n,d)=>d?100*n/d:null
const previous=(metric,value)=>({...metric,previous:value??null})
const atCycle=(metric,cycle)=>metric?{...metric,cycle}:null
const lower=metric=>({...metric,lowerIsBetter:true})
function count(label,rows,definition,target='beneficiary'){
  const ids=[...new Set(rows.map(r=>r.id))]
  return {label,definition,target,ids,value:ids.length,format:'count'}
}
function terms(label,rows,definition){
  return count(label,rows,definition,'sponsorship')
}
function rate(metric,denominator){
  return {...metric,format:'percent',numerator:metric.value,denominator,value:percent(metric.value,denominator)}
}
function median(label,rows,measure,definition,target){
  const values=rows.map(measure).sort((a,b)=>a-b)
  const mid=Math.floor(values.length/2)
  const value=values.length?(values.length%2?values[mid]:(values[mid]+values[mid-1])/2):null
  return {...count(label,rows,definition,target),format:'number',value}
}
function groupBy(rows,key){
  const groups=new Map()
  for(const row of rows){
    const value=key(row)
    if(!groups.has(value))groups.set(value,[])
    groups.get(value).push(row)
  }
  return groups
}

/* Coverage follows the enrollment in force on the observation date. A
   promotion keeps its own sponsorship and waiting history. Overlapping
   contracts cannot inflate the number of beneficiaries. */
function snapshot(people,contracts,agreements,period){
  const {start,asOf}=period
  const open=agreements.filter(r=>r.start<=asOf&&r.end>=asOf)
  const live=groupBy(open,r=>r.enrollment_id)
  const lastEnd=new Map()
  for(const r of agreements){
    if(r.end<asOf&&r.end>(lastEnd.get(r.enrollment_id)||''))lastEnd.set(r.enrollment_id,r.end)
  }
  const enrolled=new Map()
  for(const e of contracts){
    if(!active(e,asOf))continue
    const person=people.get(e.beneficiary_id)
    const rows=live.get(e.id)||[]
    const end=lastEnd.get(e.id)
    const wait=end&&end>=e.start_on?days(end,asOf):days(e.start_on,asOf)+1
    const existing=enrolled.get(person.id)
    const candidate={id:person.id,person,e,rows,wait}
    if(!existing)enrolled.set(person.id,candidate)
    else{
      const replace=!!rows.length!==!!existing.rows.length?rows.length>0:e.start_on>existing.e.start_on
      const choice=replace?candidate:existing
      enrolled.set(person.id,{...choice,rows:[...existing.rows,...rows]})
    }
  }
  const all=[...enrolled.values()]
  const covered=all.filter(p=>p.rows.length)
  const waiting=all.filter(p=>!p.rows.length)
  const eligible=count('Active contracts',all,'Distinct beneficiaries with a contract in force on the observation date. Age warnings are shown separately.')
  const sponsored=count('Sponsored',covered,'Beneficiaries with an active contract and a sponsorship on that same enrollment on the observation date.')
  const uncovered=lower(count('Without sponsorship',waiting,'Beneficiaries with a contract in force and no matching active sponsorship.'))
  const coverage=rate(count('Active contract coverage',covered,'Sponsored beneficiaries divided by all beneficiaries with an active contract. Opens the sponsored group.'),all.length)
  const starts=agreements.filter(r=>during(r.start,start,asOf))
  const co=open.filter(r=>r.donor_ids.length>1)
  return {all,waiting,eligible,sponsored,uncovered,coverage,open,starts,co,period}
}

function coveragePage(current,previousPeriod,program,transitions){
  const {all,waiting,period}=current
  const cards=['coverage','eligible','sponsored','uncovered'].map(k=>previous(current[k],previousPeriod?.[k].value))
  const waitGroup=(label,from,to)=>count(label,waiting.filter(p=>from<=p.wait&&p.wait<=to),
    'Days without sponsorship on the active enrollment, including the observation date.')
  const sections=[{title:'Time without sponsorship',
    description:'Counted from the contract start or the day after the last sponsorship on that contract.',
    rows:[waitGroup('1–30 days',1,30),waitGroup('31–90 days',31,90),waitGroup('Over 90 days',91,Infinity),
      lower(median('Median days waiting',waiting,p=>p.wait,'Median length of the current gap among those without sponsorship.'))]}]
  for(const [key,limit] of Object.entries(ageLimits)){
    if(program&&program!==key)continue
    const members=all.filter(p=>p.e.program===key)
    if(!members.length&&!program)continue
    const band=(label,test)=>count(label,members.filter(p=>test(ageAt(p.person.dob,period.asOf))),
      labels[key]+' beneficiaries with an active contract, grouped by age on the observation date.')
    sections.push({title:labels[key]+' ages',description:'A birthday flags a review. An active contract remains in the coverage count.',
      rows:[band('Under '+(limit-1),a=>a!=null&&a<limit-1),band('Age '+(limit-1),a=>a===limit-1),
        band('Age '+limit+' or older',a=>a>=limit),band('Birth date unavailable',a=>a==null)]})
  }
  if(program!=='family')sections.push({title:'Age review',rows:[transitions]})
  return {cards,sections}
}

/* Only the orphan program applies a rollover age limit. The student
   threshold remains advisory. The server still validates individual
   rollover requests, including campaigns and potential conflicts. */
function renewalPool(source,target,agreements,entries,people){
  if(!target||days(source.end,target.start)!==1)return null
  const exact=agreements.filter(r=>r.start===source.start&&r.end===source.end)
  const ending=[],ageReview=[],eligible=[],continued=[],renewed=[],changed=[],gap=[]
  const booked=new Map(agreements.filter(r=>r.start<=target.start&&r.end>=target.end).map(r=>[r.enrollment_id,r]))
  for(const row of exact){
    const e=entries.get(row.enrollment_id)
    if(!active(e,source.start)||!active(e,target.end)){
      ending.push(row)
      continue
    }
    const dob=people.get(row.beneficiary_id).dob
    if(e.program==='orphan'&&(ageAt(dob,source.end)==null||ageAt(dob,target.end)>=ageLimits.orphan)){
      ageReview.push(row)
      continue
    }
    eligible.push(row)
    const successor=booked.get(e.id)
    if(!successor)gap.push(row)
    else{
      continued.push(row)
      if(successor.donor_ids[0]===row.donor_ids[0]&&row.donor_ids[0])renewed.push(row)
      else changed.push(row)
    }
  }
  const renewal=rate(terms('Same sponsor renewal',renewed,'Eligible full-cycle terms followed by full coverage on the same enrollment with the same primary sponsor, divided by all eligible terms. Opens source agreements.'),eligible.length)
  return {exact,ending,ageReview,eligible,continued,renewed,changed,gap,renewal}
}

function sponsorshipPage(history,pools,agreements,expiring){
  const current=history.at(-1),prior=history.at(-2)
  const {open,co,starts,period:{start,asOf}}=current
  const ended=agreements.filter(r=>during(r.end,start,asOf))
  const ongoing=open.filter(r=>r.start<start)
  const pool=pools.at(-1)
  const none={...terms('Same sponsor renewal',[],'A previous consecutive cycle is needed.'),value:null,format:'percent'}
  const cards=[
    previous(terms('Active sponsorships',open,'Agreements covering the observation date, regardless of contract or payment status.'),prior?.open.length),
    terms('Started this cycle',starts,'Agreements starting from the first day of this cycle through the observation date, including renewals.'),
    previous(rate(terms('Co-sponsored',co,'Share of active sponsorships with two or more distinct donors.'),open.length),prior&&percent(prior.co.length,prior.open.length)),
    previous(pool?.renewal||none,pools.at(-2)?.renewal.value)]
  const sections=[{title:'Sponsorship terms',rows:[
    terms('Carried forward',ongoing,'Active agreements that started before this cycle.'),
    terms('Ended this cycle',ended,'Agreements whose last covered day falls between cycle start and the observation date, inclusive.'),
    median('Median term in days',ended,r=>days(r.start,r.end)+1,'Length of agreements ending in this cycle through the observation date, including both dates.','sponsorship'),
    expiring]}]
  if(pool)sections.push({title:'Continuity from the previous cycle',
    description:'Counts previous full-cycle agreements with a contract spanning both cycles. Orphans must have a known birth date and be under 18 through this cycle. Current-cycle outcomes reflect terms on file.',
    rows:[
      terms('Eligible prior terms',pool.eligible,'Previous full-cycle agreements meeting contract and age criteria.'),
      rate(terms('Continuous coverage',pool.continued,'Eligible terms followed by a full-cycle sponsorship on the same enrollment, with any primary sponsor.'),pool.eligible.length),
      terms('Same primary sponsor',pool.renewed,'Eligible agreements followed by full-cycle coverage with the same primary donor.'),
      terms('Changed primary sponsor',pool.changed,'Eligible agreements followed by full-cycle coverage with a different primary donor.'),
      lower(terms('Without a full successor',pool.gap,'Eligible agreements without a single follow-on agreement covering this entire cycle. Partial terms can exist.'))]})
  const matrices=[{title:'Sponsorship history',description:'Active and co-sponsored counts are snapshots. The latest cycle may still be in progress.',
    columns:['Active','Started','Co-sponsored','Renewal'],
    rows:history.map(({period,open,starts,co},i)=>({label:period.start,cells:[
      terms('Active sponsorships',open,'Agreements in force on '+period.asOf+'.'),
      terms('Started',starts,'Agreements starting this cycle through '+period.asOf+'.'),
      terms('Co-sponsored',co,'Active agreements with multiple donors on '+period.asOf+'.'),
      pools[i]?.renewal].map(m=>atCycle(m,period))})).slice(-10)}]
  return {cards,sections,matrices}
}

function geographyPage(data,current){
  const cards=[current.eligible]
  const fields=[['Cities','city_id','city','cities','Without city'],['Managers','manager_id','manager','managers','Without manager'],
    ['Local organizations','local_organization_id','local_organization','partners','Without organization']]
  const matrices=fields.map(([title,key,field,directory,missing])=>{
    const names=new Map((data[directory]||[]).map(r=>[r.id,r.name]))
    const groups=groupBy(current.all,({person:b})=>b[key]||b[field]?.trim()||'')
    cards.push(lower(count(missing,groups.get('')||[],'Beneficiaries with an active contract and no '+field.replace('_',' ')+' on their current profile.')))
    const rows=Array.from(groups,([id,all])=>{
      const label=names.get(id)||all[0].person[field]?.trim()||(id?'Unknown':'Unassigned')
      const covered=all.filter(p=>p.rows.length)
      const open=covered.flatMap(p=>p.rows)
      return {label,cells:[
        count('Active',all,'Beneficiaries with an active contract in this group.'),
        count('Sponsored',covered,'Active beneficiaries with matching sponsorships.'),
        lower(count('Uncovered',all.filter(p=>!p.rows.length),'Active beneficiaries without matching sponsorships.')),
        rate(count('Coverage',covered,'Sponsored beneficiaries divided by beneficiaries with an active contract in this group.'),all.length),
        {...terms('Pledged',open,'Full pledge amounts on active sponsorships linked to active contracts in this group, including co-sponsors.'),format:'money',value:sum(open,'total')}]
        .map(m=>atCycle(m,current.period))}
    }).sort((a,b)=>b.cells[2].value-a.cells[2].value||b.cells[0].value-a.cells[0].value||a.label.localeCompare(b.label))
    return {title,group:field.replace('_',' '),description:'Grouped by current profile assignments. Pledged shows the full value of matching active agreements.',
      columns:['Active','Sponsored','Uncovered','Coverage','Pledged'],rows}
  })
  return {cards,matrices,sections:[]}
}

/* A beta-binomial prediction accounts for uncertainty about the rate
   and the variation in next cycle’s renewal count. Jeffreys' half-counts
   keep the range non-degenerate near zero or complete renewal. Compute
   adjacent log probabilities and normalize at their peak so even large
   pools avoid factorial overflow and underflow in the tails. */
function renewalRange(successes,total,size,baseline){
  const a=successes+0.5,b=total-successes+0.5
  const weights=[0]
  let peak=0
  for(let k=0;k<size;k++){
    const ratio=(size-k)*(k+a)/((k+1)*(size-k-1+b))
    weights.push(weights[k]+Math.log(ratio))
    peak=Math.max(peak,weights[k+1])
  }
  let sum=0
  for(let k=0;k<=size;k++){
    weights[k]=Math.exp(weights[k]-peak)
    sum+=weights[k]
  }
  let mass=0,low=baseline
  for(let k=0;k<=size;k++){
    mass+=weights[k]
    if(mass>=0.05*sum)low=Math.min(low,k)
    if(mass>=0.95*sum)return {low,high:Math.max(baseline,k)}
  }
}

function forecastPage(snapshots,pools,pool,next,expiring,transitions,today){
  const {period,all}=snapshots.at(-1)
  const ending=all.filter(p=>during(p.e.end_on,period.asOf,period.end))
  const review={title:'Review before rollover',rows:[expiring,
    lower(count('Contracts ending this cycle',ending,'Active beneficiaries whose contracts end between the observation date and cycle end, inclusive.')),transitions]}
  const complete=period.asOf===period.end
  const points=[]
  const history=[]
  for(let i=Math.max(1,pools.length-(complete?6:7));i<pools.length;i++){
    const cycle=snapshots[i].period
    const completed=pools[i]&&cycle.asOf===cycle.end
    if(completed)history.push(pools[i])
    const metric=completed&&pools[i].eligible.length
      ?terms('Same-sponsor renewals',pools[i].renewed,'Eligible terms followed by full coverage with the same primary sponsor in this cycle. Opens the preceding terms.')
      :{...terms('Unavailable',[],'The cycle is incomplete or has no eligible prior terms.'),value:null}
    points.push({label:cycle.start,metric:atCycle(metric,cycle)})
  }
  const forecast={title:'Same-sponsor renewals',points,
    description:'Counts by the cycle entered. Gaps mark unfinished cycles or missing renewal opportunities.'}
  if(!pool)return {cards:review.rows,forecast,sections:[{title:'Next cycle unavailable',description:'A consecutive cycle is needed to calculate a renewal estimate.',rows:[]}]}
  const observed=history.flatMap(p=>p.eligible),retained=history.flatMap(p=>p.renewed)
  const enough=pool.eligible.length>0&&observed.length>=20&&history.filter(p=>p.eligible.length).length>=2
  const historical=rate(terms('Historical renewal',retained,'Same-primary renewals divided by eligible terms across up to six completed cycle transitions. Opens renewed source agreements.'),observed.length)
  const candidates=terms('Eligible terms',pool.eligible,'Full-cycle agreements with contracts spanning both cycles and meeting orphan age checks. Rollover still validates campaigns, conflicts and sponsor details.')
  const projection={...candidates,label:'Renewal baseline',value:enough?Math.round(retained.length*pool.eligible.length/observed.length):null,
    definition:'Historical renewal rate multiplied by eligible terms, rounded to the nearest whole term. Opens the eligible pool. Bookings are shown separately.'}
  if(enough){
    const range=renewalRange(retained.length,observed.length,pool.eligible.length,projection.value)
    points.push({label:next.start,metric:atCycle(projection,period),projected:true,...range})
    forecast.description+=' The next-cycle range covers at least 90% of model outcomes. It assumes a stable renewal rate and independent decisions. Several terms held by one donor can make it too narrow.'
  }
  const booked=terms(next.end<=today?'Observed renewals':'Renewals on file',pool.renewed,'Same-primary full-cycle renewals already in the records, including any entered after the observation date.')
  const basis=!pool.eligible.length?'No eligible terms in the selected cycle.':enough?'The estimate assumes the historical same-sponsor rate continues.':
    'Insufficient history. Estimates need 20 eligible terms across at least two completed transitions.'
  const outlook={title:'Next cycle · '+next.start+' – '+next.end,
    description:basis+' Bookings reflect records on file today and do not enter the estimate.',
    rows:[terms('Historical sample',observed,'Eligible agreements across up to six completed cycle transitions.'),
      terms('Full-cycle terms',pool.exact,'Agreements matching the exact dates of the selected cycle.'),
      lower(terms('Review contract dates',pool.ending,'Full-cycle terms without a contract spanning both cycles.')),
      lower(terms('Review orphan eligibility',pool.ageReview,'Contracts spanning both cycles with missing or invalid birth dates, or an orphan reaching 18 by the end of the next cycle.')),
      terms('New primary sponsor on file',pool.changed,'Eligible terms with full coverage booked under a different primary donor.'),
      lower(terms('Awaiting full-cycle coverage',pool.gap,'Eligible terms without full coverage on file for the next cycle. Partial agreements may exist.')),
      {...terms('Current pledges awaiting renewal',pool.gap,'Face value of these terms in the selected cycle. Future pledge amounts are unknown.'),
        format:'money',value:sum(pool.gap,'total')}]}
  review.rows.push(lower(count('Contracts ending next cycle',all.filter(p=>during(p.e.end_on,next.start,next.end)),'Beneficiaries with a current contract ending in the next cycle.')))
  return {cards:[candidates,historical,projection,booked],sections:[outlook,review],forecast}
}

export function coverageStatistics({data,index,periods,next,program,today}){
  const people=new Map(data.beneficiaries.map(b=>[b.id,b]))
  const contracts=data.enrollments.filter(e=>people.has(e.beneficiary_id)&&(!program||program===e.program))
  const entries=new Map(contracts.map(e=>[e.id,e]))
  const agreements=index.sponsorship.filter(r=>matches(r,entries.get(r.enrollment_id)))
  /* Ten visible observations plus the predecessor for the first rate. */
  const recent=periods.slice(-11)
  const history=recent.map(period=>snapshot(people,contracts,agreements,period))
  const current=history.at(-1),{period,open,all}=current
  const pool=(source,target)=>renewalPool(source,target,agreements,entries,people)
  const pools=recent.map((period,i)=>i?pool(recent[i-1],period):null)
  const upcoming=pool(period,next)
  const ending=open.filter(r=>r.end<=period.end)
  const due=terms('Sponsorships ending this cycle',ending,
    'Agreements active on the observation date with a last covered day in this cycle, including those already renewed.')
  const lastEnd=new Map()
  for(const r of index.sponsorship){
    if(r.end>(lastEnd.get(r.beneficiary_id)||''))lastEnd.set(r.beneficiary_id,r.end)
  }
  const expiring=terms('Ending without a successor',ending.filter(r=>r.end===lastEnd.get(r.beneficiary_id)),
    'Active sponsorships ending this cycle with no later coverage on file today for the beneficiary, including across program changes.')
  const transitions=count('Age transitions',all.filter(({person,e})=>{
    const limit=ageLimits[e.program]
    if(!person.dob||!limit)return false
    const birthday=anniversary(person.dob,limit)
    return active(e,birthday)&&during(birthday,period.asOf,upcoming?next.end:period.end)
  }),'Active beneficiaries turning 18 in the orphan program or 24 in the student program while under contract, from the observation date through the next available cycle end. Student ages flag a review only.')
  const coverage=coveragePage(current,history.at(-2),program,transitions)
  const trend=history.slice(-10).map(({period,eligible,sponsored,coverage,uncovered})=>({label:period.start,
    eligible:atCycle(eligible,period),sponsored:atCycle(sponsored,period),
    coverage:atCycle(coverage,period),uncovered:atCycle(uncovered,period)}))
  coverage.trend=trend
  return {coverage,sponsorships:sponsorshipPage(history,pools,agreements,due),geography:geographyPage(data,current),
    forecasts:forecastPage(history,pools,upcoming,next,due,transitions,today),
    rate:coverage.cards[0],uncovered:coverage.cards[3],expiring,transitions,trend}
}
