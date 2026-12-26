/* Join one organization's pages in memory. Never retain names, tokens or
   export contents in browser storage. Monetary calculations use cents. */
export const tables=['donors','beneficiaries','enrollments','sponsorships','pledges','donations','donation_allocations','campaigns','org_cycles']
export const labels={family:'Family',student:'Student',orphan:'Orphan'}
export const ageLimits={orphan:18,student:24}
export const sum=(rows,key)=>rows.reduce((s,row)=>s+Number(row[key]||0),0)
export const fold=value=>String(value??'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d')
const unique=values=>[...new Set(values.filter(Boolean))].join(' · ')
const byId=rows=>new Map(rows.map(row=>[row.id,row]))
const by=(rows,key)=>{
  const groups=new Map()
  for(const row of rows){
    if(!groups.has(row[key]))groups.set(row[key],[])
    groups.get(row[key]).push(row)
  }
  return id=>groups.get(id)||[]
}
export function localDay(now=new Date()) {
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
}
const iso=(year,month,day)=>[year,String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-')
/* Match the rollover rule for leap-day birthdays and the inclusive
   twelve-month horizon. Use calendar dates without local time offsets. */
export function anniversary(date,years){
  const y=Number(date.slice(0,4))+years
  const leap=y%4===0&&(y%100!==0||y%400===0)
  return String(y).padStart(4,'0')+(!leap&&date.endsWith('-02-29')?'-02-28':date.slice(4))
}
export function ageAt(dob,day){
  if(!dob || !day || dob>day)return null
  const years=Number(day.slice(0,4))-Number(dob.slice(0,4))
  return years-Number(day<anniversary(dob,years))
}
export function within(start,end,from,to){
  return (!from || !end || from<=end) && (!to || !start || to>=start)
}
export function phase(start,end,day){
  return start>day?'Upcoming':end && end<day?'Ended':'Active'
}
export function settlement(amount,paid){
  return paid>=amount?'Paid':paid>0?'Partial':'Unpaid'
}
export function cyclesFor(cycles,year){
  const list=[]
  for(const y of [year-1,year,year+1])for(const cell of cycles||[]){
    const s=iso(y,cell.start_month,cell.start_day)
    const e=iso(y,cell.end_month,cell.end_day)
    const end=e<s?iso(y+1,cell.end_month,cell.end_day):e
    if([s,end].every(d=>Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d))
      list.push({start:s,end})
  }
  return list.sort((a,b)=>a.start.localeCompare(b.start))
}
/* Follow consecutive configured periods across calendar years. */
export function dateShortcuts(cycles,today){
  const y=Number(today.slice(0,4))
  const list=[...cyclesFor(cycles,y),...cyclesFor(cycles,y+1).filter(c=>c.start.slice(0,4)===String(y+2))]
  const i=list.findIndex(c=>c.start<=today&&today<=c.end)
  const contiguous=(a,b)=>a&&b&&Date.parse(b.start)-Date.parse(a.end)===86400000
  const options=[]
  if(i>=0){
    const current=list[i],previous=list[i-1],next=list[i+1],later=list[i+2]
    options.push(['current','Current cycle',current])
    if(contiguous(previous,current))options.push(['last','Previous cycle',previous])
    if(contiguous(current,next)){
      options.push(['next','Next cycle',next])
      if(contiguous(next,later)){
        options.push(['nextTwo','Next 2 cycles',{start:next.start,end:later.end}],['later','Cycle after next',later])
      }
    }
  }
  return [...options,['year','This year',{start:y+'-01-01',end:y+'-12-31'}],
    ['previous','Last year',{start:(y-1)+'-01-01',end:(y-1)+'-12-31'}]]
}
/* The cycle containing a sponsorship is independent of when it was entered
   or paid. Legacy agreements sometimes cross several scheduled cycles. */
export function cycleLabel(start,end,schedule,today,shortcuts=dateShortcuts(schedule,today)){
  if(!start||!end)return 'Custom dates'
  for(const [key,label,range] of shortcuts){
    if(['last','current','next','later'].includes(key)&&start>=range.start&&end<=range.end)return label
  }
  const cycle=cyclesFor(schedule,Number(start.slice(0,4))).find(c=>c.start<=start&&c.end>=start)
  if(!cycle)return 'Custom dates'
  if(end>cycle.end)return 'Multiple cycles'
  return cycle.end<today?'Past cycle':'Future cycle'
}
/* The profile and every register classify the same enrollment against
   today's date and the organization's own cycle boundaries. */
export function enrollmentReview(data,today){
  const periods=dateShortcuts(data.org_cycles,today)
  const current=periods.find(([key])=>key==='current')?.[2]
  const next=periods.find(([key])=>key==='next')?.[2]
  const horizon=anniversary(today,1)
  const cycleOf=date=>current&&current.start<=date&&date<=current.end?'current':
    next&&next.start<=date&&date<=next.end?'next':''
  const sponsored=new Set((data.sponsorships||[]).filter(s=>phase(s.start_on,s.end_on,today)==='Active').map(s=>s.enrollment_id))
  /* Use the exact enrollment for each agreement, including when a former
     orphan has subsequently entered the student program. */
  return (b,entry)=>{
    const program=entry?.program||b?.legacy_program||(b?.kind==='family'?'family':undefined)
    const limit=ageLimits[program]??null
    const age=ageAt(b?.dob,today)
    const ageBand=!b?.dob&&(limit||b?.kind==='person')?'missing':!limit||age==null?'':
      age>=limit?'reached':age===limit-1?'approaching':''
    const limitDate=limit&&age!=null?anniversary(b.dob,limit):null
    const limitCycle=limitDate?cycleOf(limitDate):''
    const end=entry?.end_on
    const withinYear=!!end&&today<=end&&end<=horizon
    const expiry=!entry?'missing':!end?'open':end<today?'expired':cycleOf(end)||(withinYear?'year':'later')
    return {program,age,ageBand,limit,limitDate,limitCycle,adults:b?.adults,children:b?.children,
      expiry,withinYear,contractSponsored:!!entry&&sponsored.has(entry.id),
      contract:entry?phase(entry.start_on,end,today):'Missing'}
  }
}
export const hasNotes=row=>[row.notes,row.primaryNote,row.secondaryNote].some(s=>!!s?.trim())

/* Use the same priority for both people registers. When there is no
   current agreement, show the next start or the most recent end. */
function sponsorshipHistory(rows){
  let active,upcoming,past
  for(const row of rows){
    if(row.period==='Active'){
      if(!active||row.end>active.end)active=row
    }else if(row.period==='Upcoming'){
      if(!upcoming||row.start<upcoming.start)upcoming=row
    }else if(!past||row.end>past.end)past=row
  }
  return {latest:active||upcoming||past,status:active?'Active':upcoming?'Upcoming':past?'Past':'Never sponsored'}
}

/* A person can have paid and unpaid pledges at the same time. Display the
   overall position, but keep each pledge's status for filtering. */
function pledgeSummary(rows){
  const total=sum(rows,'total'),paid=sum(rows,'paid')
  const paymentCounts={}
  for(const {status} of rows)paymentCounts[status]=(paymentCounts[status]||0)+1
  return {total,paid,due:total-paid,payment:rows.length?settlement(total,paid):'No pledges',
    paymentCounts,paymentStates:rows.length?Object.keys(paymentCounts):['No pledges']}
}

export function summarize(data,today){
  const donors=byId(data.donors),beneficiaries=byId(data.beneficiaries)
  const enrollments=byId(data.enrollments),campaigns=byId(data.campaigns)
  const promises=by(data.pledges,'sponsorship_id'),allocation=by(data.donation_allocations,'donation_id')
  const forMember=by(data.enrollments,'beneficiary_id')
  const donations=byId(data.donations), receipts=by(data.donation_allocations,'pledge_id')
  const enrollmentFields=enrollmentReview(data,today)
  const report=[]
  const sponsorship=data.sponsorships.map(s=>{
    const b=beneficiaries.get(s.beneficiary_id),e=enrollments.get(s.enrollment_id)
    const pledges=promises(s.id).sort((p,q)=>Number(q.donor_id===s.primary_donor_id)-Number(p.donor_id===s.primary_donor_id))
    const names=pledges.map(p=>donors.get(p.donor_id)?.display_name||'Unknown donor')
    const total=sum(pledges,'amount_minor'), paid=sum(pledges,'allocated_minor')
    const line={id:s.id,beneficiary_id:s.beneficiary_id,enrollment_id:s.enrollment_id,
      city_id:b?.city_id,manager_id:b?.manager_id,local_organization_id:b?.local_organization_id,
      notes:b?.notes,primaryNote:donors.get(pledges[0]?.donor_id)?.notes,
      secondaryNote:pledges.slice(1).map(p=>donors.get(p.donor_id)?.notes).find(text=>text?.trim()),
      name:b?.display_name||'Unknown beneficiary',city:b?.city,manager:b?.manager,legacy:e?.legacy_id,
      ...enrollmentFields(b,e),contractStart:e?.start_on,contractEnd:e?.end_on,
      primary:names[0],secondary:names.slice(1).join(' · '),start:s.start_on,end:s.end_on,
      total,paid,due:total-paid,status:settlement(total,paid),period:phase(s.start_on,s.end_on,today),
      search:[b?.local_organization,...pledges.flatMap(p=>[p.legacy_transid,donors.get(p.donor_id)?.legacy_id,donors.get(p.donor_id)?.qbid])].join(' ')}
    for(const [index,p] of pledges.entries()){
      const donor=donors.get(p.donor_id)
      const dates=receipts(p.id).map(a=>donations.get(a.donation_id)?.received_on).filter(Boolean).sort()
      report.push({...line,primaryNote:donor?.notes,secondaryNote:null,pledge_id:p.id,donor_id:p.donor_id,primary:names[index],secondary:'',role:index?'Co-sponsor':'Primary',
        donor_code:donor?.legacy_id,qbid:donor?.qbid,made:p.made_on,last_payment:dates.at(-1),transaction:p.legacy_transid,
        paid:+p.allocated_minor,total:+p.amount_minor,due:p.amount_minor-p.allocated_minor,
        status:settlement(+p.amount_minor,+p.allocated_minor),search:[donor?.email,donor?.company,b?.local_organization].join(' ')})
    }
    return {...line,donor_ids:[...new Set([s.primary_donor_id,...pledges.map(p=>p.donor_id)].filter(Boolean))]}
  })
  const pledgeMap=new Map(report.map(p=>[p.pledge_id,p]))
  const memberPledges=by(report,'beneficiary_id')
  const memberships=by(sponsorship,'beneficiary_id'),gifts=by(data.donations,'donor_id'),commitments=by(report,'donor_id')
  const donor=data.donors.map(d=>{
    const rows=commitments(d.id),donated=gifts(d.id)
    return {id:d.id,notes:d.notes,name:d.display_name,company:d.company,email:d.email,phone:d.phone,city:d.city,address:d.address,
      legacy:d.legacy_id,qbid:d.qbid,period:sponsorshipHistory(rows).status,
      contact:d.email||d.phone||'',count:rows.length,...pledgeSummary(rows),donated:sum(donated,'amount_minor'),
      last_payment:donated.map(g=>g.received_on).sort().at(-1),search:unique(rows.map(p=>p.name))}
  })
  const beneficiary=data.beneficiaries.map(b=>{
    const history=forMember(b.id).sort((a,b)=>b.start_on.localeCompare(a.start_on))
    const e=history.find(e=>phase(e.start_on,e.end_on,today)==='Active')||history[0]
    const rows=memberships(b.id)
    const {status}=sponsorshipHistory(rows)
    const contractFields=entry=>{
      const fields=enrollmentFields(b,entry)
      const warning=fields.ageBand==='approaching'||fields.ageBand==='reached'
      /* A program change must not erase a person's sponsorship history.
         Keep the sponsor, note and dates tied to the displayed contract. */
      const {latest,status:localStatus}=sponsorshipHistory(rows.filter(s=>s.enrollment_id===entry?.id))
      return {...fields,legacy:entry?.legacy_id||b.legacy_id,
        sponsorshipElsewhere:localStatus!==status,primary:latest?.primary,secondary:latest?.secondary,
        latestSponsorNote:latest?.primaryNote,sponsorshipStart:latest?.start,sponsorshipEnd:latest?.end,
        school:entry?.school,gpa:entry?.gpa,start:entry?.start_on,end:entry?.end_on,
        warning:warning?'Review age':''}
    }
    const row={id:b.id,status,notes:b.notes,city_id:b.city_id,manager_id:b.manager_id,local_organization_id:b.local_organization_id,name:b.display_name,dob:b.dob,
      email:b.email,phone:b.phone,city:b.city,address:b.address,manager:b.manager,organization:b.local_organization,
      ...contractFields(e),...pledgeSummary(memberPledges(b.id)),
      search:unique([...history.map(h=>h.legacy_id),...rows.flatMap(r=>[r.primary,r.secondary])])}
    if(history.length>1)row.otherContracts=history.filter(entry=>entry!==e).map(contractFields)
    return row
  })
  /* The pledge link is the distinction, even for an individual gift to
     someone who is already sponsored. Keep the original enrollment so a
     later promotion never moves a gift into another program. */
  function financialRow(g,splits,pledged,paid,unassigned){
    const d=donors.get(g.donor_id)
    const distinct=new Map(),terms=[d?.company,d?.email]
    for(const a of splits.length?splits:[{}]){
      const line=pledgeMap.get(a.pledge_id)
      const entry=enrollments.get(a.enrollment_id)
      const beneficiary_id=line?.beneficiary_id||a.beneficiary_id||''
      const recipient=beneficiaries.get(beneficiary_id)
      if(line)terms.push(line.transaction,line.start,line.end,line.legacy)
      if(entry)terms.push(entry.legacy_id)
      const campaign_id=a.campaign_id||'unallocated'
      const program=line?.program||entry?.program||campaigns.get(campaign_id)?.program||'unlinked'
      const key=[campaign_id,beneficiary_id,program,line?.start,line?.end].join('/')
      distinct.set(key,{campaign_id,campaign:campaigns.get(campaign_id)?.name||'Unallocated',
        beneficiary_id,recipient:line?.name||recipient?.display_name||'',
        program,period:line?.period||'unlinked',
        start:line?.start||'',end:line?.end||''})
    }
    const links=[...distinct.values()]
    return {id:g.id,donor_id:g.donor_id,notes:d?.notes,name:d?.display_name,legacy:d?.legacy_id,qbid:d?.qbid,reference:g.reference,
      links,campaign:unique(links.map(r=>r.campaign)),recipient:unique(links.map(r=>r.recipient)),
      program:unique(links.map(r=>labels[r.program])),cycle:links.map(r=>r.start).filter(Boolean).sort()[0]||'',
      status:!pledged?'Direct donation':g.import_key?.startsWith('db_old:paid:')?'Legacy settlement':'Pledge payment',
      start:g.received_on,end:g.received_on,paid,unassigned,
      search:unique(terms)}
  }
  const payment=[],donation=[]
  for(const g of data.donations){
    const splits=allocation(g.id)
    const pledged=splits.filter(a=>a.pledge_id)
    const direct=splits.filter(a=>!a.pledge_id)
    const unassigned=g.amount_minor-g.allocated_minor
    /* Older clients could mix payment and gift lines. Only count each
       portion in its respective register and the donor total once. */
    if(pledged.length){
      const amount=direct.length?sum(pledged,'amount_minor'):+g.amount_minor
      payment.push(financialRow(g,pledged,true,amount,direct.length?0:unassigned))
    }
    if(!pledged.length||direct.length){
      const amount=pledged.length?sum(direct,'amount_minor')+unassigned:+g.amount_minor
      donation.push(financialRow(g,direct,false,amount,unassigned))
    }
  }
  const totals={gifts:sum(data.donations,'amount_minor'),payments:sum(payment,'paid'),direct:sum(donation,'paid'),
    pledged:sum(report,'total'),applied:sum(report,'paid'),balance:sum(report,'due')}
  const review=(data.legacy_review||[]).map(item=>{
    const b=beneficiaries.get(item.beneficiary_id),d=donors.get(item.donor_id),e=enrollments.get(item.enrollment_id)
    return {id:item.id,notes:b.notes,primaryNote:d.notes,beneficiary_id:b.id,donor_id:d.id,primary:d.display_name,donor_code:d.legacy_id,legacy:e.legacy_id,
      name:b.display_name,manager:b.manager,program:e.program,role:item.role==='primary'?'Primary':'Co-sponsor',
      start:item.start_on,end:item.end_on,total:+item.amount_minor,last_payment:item.paid_on,made:item.made_on,
      transaction:item.legacy_transid,status:item.paid_on?'Paid date present':'No paid date',
      reason:({coverage:'Unmatched sponsorship period',duplicate:'Repeated sponsor',invalid:'Check source'})[item.reason]||'Check source',
      paid:item.paid_on?+item.amount_minor:0,source_index:item.source_index}
  })
  return {donor,beneficiary,sponsorship,payment,donation,report,review,totals,sponsorsByAgreement:by(report,'id')}
}

/* A date-window report spreads each commitment across the days of its own
   period. Round once per pledge. Settled cash never changes with the filter. */
export function share(row,from,to){
  if(!within(row.start,row.end,from,to))return 0
  const start=from && from>row.start?from:row.start
  const end=to && to<row.end?to:row.end
  const span=(a,b)=>1+(Date.parse(b)-Date.parse(a))/86400000
  const days=BigInt(span(row.start,row.end))
  return Number((BigInt(row.total)*BigInt(span(start,end))+days/2n)/days)
}
/* Existing links can supply a single ID. Store an unrestricted filter as
   an empty string, and only use an array for a union of multiple choices. */
export const choicesOf=value=>Array.isArray(value)?value:value?[value]:[]
export function selection(values){
  const list=[...new Set(values)]
  return list.length>1?list:list[0]||''
}
export function programContext(program){
  const selected=choicesOf(program)
  const ages=selected.filter(key=>ageLimits[key])
  return {single:selected.length===1?selected[0]:'',age:ages.length===1?ages[0]:'',
    mixed:selected.includes('family')&&ages.length>0}
}
/* Each age and birthday choice belongs to one program, even with no
   program filter. Families share the same menu without acquiring an age. */
export function ageChoices(program,cycles=[]){
  const selected=choicesOf(program)
  const include=key=>!selected.length||selected.includes(key)
  const options=[]
  for(const [key,limit] of Object.entries(ageLimits)){
    if(!include(key))continue
    options.push(['approaching'+limit,'Age '+(limit-1),labels[key]+'s'],['reached'+limit,limit+' and over'])
    for(const [cycle] of cycles){
      if(cycle==='current'||cycle==='next')
        options.push([cycle+limit,'Turning '+limit+(cycle==='current'?' this cycle':' next cycle')])
    }
    options.push(['missing'+limit,'Missing date of birth'])
  }
  if(include('family')){
    const first=['withChildren','With children']
    if(options.length)first.push('Families')
    options.push(first,['noChildren','No children'],['unknown','Missing household counts'])
  }
  return options
}
export function changeProgram(state,program,cycles=[['current'],['next']]){
  state.program=selection(choicesOf(program))
  const {single}=programContext(state.program)
  const previous=[...choicesOf(state.eligibility),...choicesOf(state.household)]
  /* Narrowing drops unavailable choices. Broadening preserves the exact
     threshold, so next18 can never silently include students turning 24. */
  const compatible=previous.length?ageChoices(state.program,cycles).map(([id])=>id)
    .filter(id=>previous.includes(id)||previous.includes(id.replace(/\d+$/,''))):[]
  state.household=single==='family'?selection(compatible):''
  state.eligibility=single==='family'?'':selection(compatible)
  if(single==='family'&&state.warning)state.warning=false
}
const householdSize=r=>Number.isInteger(r.adults)&&Number.isInteger(r.children)?r.adults+r.children:null
function matchesHousehold(r,household){
  if(r.program!=='family')return false
  if(household==='withChildren')return r.children>0
  if(household==='noChildren')return r.children===0
  return household==='unknown'&&householdSize(r)==null
}
const linkFilters=['program','period','campaign_id','campaign','beneficiary_id']
/* A receipt can contain multiple allocations. The same allocation must
   match the selected cycle, campaign, program and beneficiary. */
function matchLinks(state){
  const fields=matchFields(state,linkFilters)
  const {cycleFrom,cycleTo,unlinked}=state
  if(!cycleFrom&&!cycleTo&&!unlinked)return fields
  return link=>(!fields||fields(link))&&(unlinked?!link.start:
    !!link.start&&within(link.start,link.end,cycleFrom,cycleTo))
}
const exactFilters=['status','role','manager','donor_id','city','city_id','manager_id','local_organization_id']
const fieldValues=(r,key)=>key==='donor_id'&&r.donor_ids?r.donor_ids:choicesOf(r[key])
function matchFields(state,keys){
  const exact=[]
  for(const key of keys){
    const values=choicesOf(state[key])
    if(values.length)exact.push([key,new Set(values)])
  }
  if(!exact.length)return null
  return r=>{
    for(const [key,values] of exact)if(!fieldValues(r,key).some(value=>values.has(value)))return false
    return true
  }
}
export function filterRows(rows,state,searchCache){
  const {q,from,to,contractFrom,contractTo,warning}=state
  const exact=matchFields(state,exactFilters),linked=matchLinks(state)
  const payments=choicesOf(state.payment)
  const contracts=choicesOf(state.contract),eligibility=choicesOf(state.eligibility)
  const households=choicesOf(state.household),noteFilters=choicesOf(state.note)
  const words=fold(q).split(/\s+/).filter(Boolean)
  const matches=(r,source=r)=>{
    /* Test each row once, including when several checked options overlap. */
    if(exact&&!exact(r))return false
    if(linked&&!(r.links?r.links.some(linked):linked(r)))return false
    if(payments.length&&!r.paymentStates?.some(value=>payments.includes(value)))return false
    if(warning&&!r.warning)return false
    if(contracts.length&&!contracts.some(value=>value===r.contract||(value==='year'?r.withinYear:value===r.expiry)))return false
    /* Agreements have their own cycle dates. On the beneficiary register
       the row itself holds the dates of the matching enrollment. */
    if(contractFrom||contractTo){
      const linkedContract='enrollment_id' in r
      const start=linkedContract?r.contractStart:r.start
      const end=linkedContract?r.contractEnd:r.end
      if(!start||r.contract==='Missing'||!within(start,end,contractFrom,contractTo))return false
    }
    if(eligibility.length&&!eligibility.some(value=>value===r.ageBand||value===r.limitCycle||
      (r.ageBand&&value===r.ageBand+r.limit)||(r.limitCycle&&value===r.limitCycle+r.limit)||
      matchesHousehold(r,value)))return false
    if(households.length&&!households.some(value=>matchesHousehold(r,value)))return false
    if(noteFilters.length&&!noteFilters.includes(hasNotes(r)?'yes':'no'))return false
    if((from||to)&&r.contract==='Missing'&&!('enrollment_id' in r))return false
    if(!within(r.start,r.end,from,to))return false
    if(!words.length)return true
    if(searchCache?.has(source))return searchCache.get(source)
    const {notes,primaryNote,secondaryNote,latestSponsorNote,sponsorshipStart,sponsorshipEnd,sponsorshipElsewhere,otherContracts,
      id,org_id,beneficiary_id,enrollment_id,pledge_id,donor_id,donor_ids,city_id,manager_id,local_organization_id,
      paymentCounts,paymentStates,contact,links,
      ageBand,limit,limitDate,limitCycle,expiry,withinYear,
      contractSponsored,contractStart,contractEnd,age,adults,children,contract:phaseLabel,...fields}=r
    const terms=Object.values(fields)
    if(!('enrollment_id' in r))terms.push(age,adults,children,phaseLabel)
    const haystack=fold(terms.join(' '))
    const found=words.every(word=>haystack.includes(word))
    searchCache?.set(source,found)
    return found
  }
  if(!from&&!to&&!contractFrom&&!contractTo&&!contracts.length&&!choicesOf(state.program).length)return rows.filter(r=>matches(r))
  /* Keep one row per person. The displayed contract takes precedence when
     it qualifies. Otherwise use the newest matching enrollment, including
     the program and dates that the table and CSV will actually show. */
  const result=[]
  for(const r of rows){
    if(matches(r))result.push(r)
    else if(r.otherContracts)for(const fields of r.otherContracts){
      const candidate={...r,...fields}
      if(matches(candidate,fields)){result.push(candidate);break}
    }
  }
  return result
}
export function filterCounts(rows,state,key,values,cache){
  const counts=new Map(Array.from(values,value=>[value,0]))
  /* A split receipt can satisfy several options, but contributes once to
     each count. Only count links satisfying the remaining selections. */
  if(rows[0]?.links&&linkFilters.includes(key)){
    const choice={...state,[key]:''}
    const matches=filterRows(rows,choice,cache)
    const linked=matchLinks(choice)
    if(counts.has(''))counts.set('',matches.length)
    for(const row of matches){
      const seen=new Set()
      for(const link of row.links){
        const id=link[key]
        if(!id||!counts.has(id)||seen.has(id)||(linked&&!linked(link)))continue
        counts.set(id,counts.get(id)+1)
        seen.add(id)
      }
    }
    return counts
  }
  /* Count each row once per distinct donor or directory value. These
     fields never change which enrollment matches. */
  if(['city','city_id','manager_id','local_organization_id','donor_id','manager','campaign'].includes(key)){
    const matches=filterRows(rows,{...state,[key]:''},cache)
    if(counts.has(''))counts.set('',matches.length)
    for(const r of matches)for(const id of fieldValues(r,key)){
      if(id&&counts.has(id))counts.set(id,counts.get(id)+1)
    }
    return counts
  }
  /* Each option can select a different enrollment. Reuse text matches
     only within this request and only for the same enrollment. */
  const searchCache=state.q&&key!=='q'?cache||new WeakMap():undefined
  for(const value of counts.keys()){
    const choice={...state}
    if(key==='program')changeProgram(choice,value)
    else choice[key]=value
    counts.set(value,filterRows(rows,choice,searchCache).length)
  }
  return counts
}
export function sortRows(rows,sorts){
  const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
  return [...rows].sort((a,b)=>{
    for(const [field,dir] of sorts){
      const x=field==='household'?householdSize(a):a[field],y=field==='household'?householdSize(b):b[field]
      if(x===y)continue
      if(x==null||x===''){if(y==null||y==='')continue;return 1}
      if(y==null||y==='')return -1
      const cmp=typeof x==='number' && typeof y==='number'?x-y:collator.compare(x,y)
      if(cmp)return dir*cmp
    }
    return 0
  })
}
export function csv(rows){
  const cell=value=>{
    let s=String(value??'')
    if(typeof value==='string' && /^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s
    return '"'+s.replaceAll('"','""')+'"'
  }
  return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')
}
