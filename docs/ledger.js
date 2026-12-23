/* Join one organization's pages in memory. Never retain names, tokens or
   export contents in browser storage. Monetary calculations use cents. */
export const tables=['donors','beneficiaries','enrollments','sponsorships','pledges','donations','donation_allocations','campaigns','org_cycles']
export const labels={family:'Family',student:'Student',orphan:'Orphan'}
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
export function ageAt(dob,day){
  if(!dob || !day || dob>day)return null
  return +day.slice(0,4)-Number(dob.slice(0,4))-Number(day.slice(5)<dob.slice(5))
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
  for(const y of [year-1,year,year+1])for(const cell of cycles){
    const s=iso(y,cell.start_month,cell.start_day)
    const e=iso(y,cell.end_month,cell.end_day)
    const end=e<s?iso(y+1,cell.end_month,cell.end_day):e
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
    options.push(['current','This cycle',current])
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
export const hasNotes=row=>[row.notes,row.primaryNote,row.secondaryNote].some(s=>!!s?.trim())
export function summarize(data,today){
  const donors=byId(data.donors),beneficiaries=byId(data.beneficiaries)
  const enrollments=byId(data.enrollments),campaigns=byId(data.campaigns)
  const promises=by(data.pledges,'sponsorship_id'),allocation=by(data.donation_allocations,'donation_id')
  const forMember=by(data.enrollments,'beneficiary_id')
  const donations=byId(data.donations), receipts=by(data.donation_allocations,'pledge_id')
  const report=[]
  const sponsorship=data.sponsorships.map(s=>{
    const b=beneficiaries.get(s.beneficiary_id),e=enrollments.get(s.enrollment_id)
    const pledges=promises(s.id).sort((p,q)=>Number(q.donor_id===s.primary_donor_id)-Number(p.donor_id===s.primary_donor_id))
    const names=pledges.map(p=>donors.get(p.donor_id)?.display_name||'Unknown donor')
    const total=sum(pledges,'amount_minor'), paid=sum(pledges,'allocated_minor')
    const line={id:s.id,beneficiary_id:s.beneficiary_id,enrollment_id:s.enrollment_id,
      notes:b?.notes,primaryNote:donors.get(pledges[0]?.donor_id)?.notes,secondaryNote:donors.get(pledges[1]?.donor_id)?.notes,
      name:b?.display_name||'Unknown beneficiary',city:b?.city,manager:b?.manager,legacy:e?.legacy_id,
      program:e?.program,primary:names[0],secondary:names.slice(1).join(' · '),start:s.start_on,end:s.end_on,
      total,paid,due:total-paid,status:settlement(total,paid),period:phase(s.start_on,s.end_on,today),
      search:[b?.local_organization,...pledges.flatMap(p=>[p.legacy_transid,donors.get(p.donor_id)?.legacy_id,donors.get(p.donor_id)?.qbid])].join(' ')}
    for(const [index,p] of pledges.entries()){
      const donor=donors.get(p.donor_id)
      const dates=receipts(p.id).map(a=>donations.get(a.donation_id)?.received_on).filter(Boolean).sort()
      report.push({...line,primaryNote:donor?.notes,secondaryNote:null,pledge_id:p.id,donor_id:p.donor_id,primary:names[index],secondary:'',role:index?'Co-sponsor':'Primary',
        donor_code:donor?.legacy_id,qbid:donor?.qbid,made:p.made_on,last_payment:dates.at(-1),transaction:p.legacy_transid,
        paid:+p.allocated_minor,total:+p.amount_minor,due:p.amount_minor-p.allocated_minor,
        status:settlement(p.amount_minor,p.allocated_minor),search:[donor?.email,donor?.company,b?.local_organization].join(' ')})
    }
    return line
  })
  const pledgeMap=byId(report.map(p=>({...p,id:p.pledge_id})))
  const memberships=by(sponsorship,'beneficiary_id'),gifts=by(data.donations,'donor_id'),commitments=by(report,'donor_id')
  const donor=data.donors.map(d=>{
    const rows=commitments(d.id),donated=gifts(d.id)
    return {id:d.id,notes:d.notes,name:d.display_name,company:d.company,email:d.email,phone:d.phone,city:d.city,address:d.address,
      legacy:d.legacy_id,qbid:d.qbid,period:rows.some(r=>r.period==='Active')?'Current sponsor':rows.length?'Past or upcoming':'No sponsorship',
      count:rows.length,total:sum(rows,'total'),paid:sum(donated,'amount_minor'),due:sum(rows,'due'),
      last_payment:donated.map(g=>g.received_on).sort().at(-1),search:unique(rows.map(p=>p.name))}
  })
  const beneficiary=data.beneficiaries.map(b=>{
    const history=forMember(b.id).sort((a,b)=>b.start_on.localeCompare(a.start_on))
    const e=history.find(e=>phase(e.start_on,e.end_on,today)==='Active')||history[0]
    const rows=memberships(b.id).sort((a,b)=>b.end.localeCompare(a.end))
    const now=rows.filter(s=>s.period==='Active'),latest=now[0]||rows[0]
    const age=ageAt(b.dob,today)
    const contractFields=entry=>{
      const warning=age!=null && ((entry?.program==='orphan' && age>=17)||(entry?.program==='student' && age>=23))
      return {legacy:entry?.legacy_id||b.legacy_id,program:entry?.program||b.legacy_program,
        school:entry?.school,gpa:entry?.gpa,start:entry?.start_on,end:entry?.end_on,
        contract:entry?phase(entry.start_on,entry.end_on,today):'Missing',warning:warning?'Review age':''}
    }
    const row={id:b.id,notes:b.notes,city_id:b.city_id,manager_id:b.manager_id,local_organization_id:b.local_organization_id,name:b.display_name,dob:b.dob,age,adults:b.adults,children:b.children,
      email:b.email,phone:b.phone,city:b.city,address:b.address,manager:b.manager,organization:b.local_organization,
      ...contractFields(e),primary:latest?.primary,secondary:latest?.secondary,
      status:now.length?'Sponsored':rows.some(r=>r.period==='Upcoming')?'Upcoming':'No current sponsor',
      search:unique([...history.map(h=>h.legacy_id),...rows.flatMap(r=>[r.primary,r.secondary])])}
    if(history.length>1)row.otherContracts=history.filter(entry=>entry!==e).map(contractFields)
    return row
  })
  const donation=data.donations.map(g=>{
    const d=donors.get(g.donor_id),splits=allocation(g.id)
    const lines=splits.map(a=>pledgeMap.get(a.pledge_id)).filter(Boolean)
    return {id:g.id,notes:d?.notes,name:d?.display_name,legacy:d?.legacy_id,qbid:d?.qbid,reference:g.reference,
      campaign:unique(splits.map(a=>campaigns.get(a.campaign_id)?.name))||'Unallocated',
      status:g.import_key?.startsWith('db_old:paid:')?'Legacy settlement':lines.length?'Pledge payment':'Direct donation',recipient:unique(lines.map(r=>r.name)),
      start:g.received_on,end:g.received_on,paid:+g.amount_minor,unassigned:g.amount_minor-g.allocated_minor,
      search:unique([d?.company,d?.email,...lines.map(row=>row.transaction)])}
  })
  const totals={gifts:sum(donation,'paid'),pledged:sum(report,'total'),applied:sum(report,'paid'),balance:sum(report,'due')}
  const review=(data.legacy_review||[]).map(item=>{
    const b=beneficiaries.get(item.beneficiary_id),d=donors.get(item.donor_id),e=enrollments.get(item.enrollment_id)
    return {id:item.id,notes:b.notes,primaryNote:d.notes,beneficiary_id:b.id,donor_id:d.id,primary:d.display_name,donor_code:d.legacy_id,legacy:e.legacy_id,
      name:b.display_name,manager:b.manager,program:e.program,role:item.role==='primary'?'Primary':'Co-sponsor',
      start:item.start_on,end:item.end_on,total:+item.amount_minor,last_payment:item.paid_on,made:item.made_on,
      transaction:item.legacy_transid,status:item.paid_on?'Paid date present':'No paid date',
      reason:({coverage:'Unmatched coverage',duplicate:'Repeated sponsor',invalid:'Check source'})[item.reason]||'Check source',
      paid:item.paid_on?+item.amount_minor:0,source_index:item.source_index}
  })
  return {donor,beneficiary,sponsorship,donation,report,review,totals}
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
export function filterRows(rows,state){
  const {q,from,to,program,status,period,role,contract,warning,manager,donor_id}=state
  const words=fold(q).split(/\s+/).filter(Boolean)
  const matches=r=>{
    if((program&&program!==r.program)||(status&&status!==r.status)||(period&&period!==r.period)||
       (role&&role!==r.role)||(contract&&contract!==r.contract)||(warning&&!r.warning)||
       (manager&&manager!==r.manager)||(donor_id&&r.donor_id!==donor_id))return false
    if((state.city_id&&r.city_id!==state.city_id)||(state.manager_id&&r.manager_id!==state.manager_id)||
       (state.local_organization_id&&r.local_organization_id!==state.local_organization_id))return false
    if(state.note&&(state.note==='yes')!==hasNotes(r))return false
    if((from||to)&&r.contract==='Missing')return false
    if(!within(r.start,r.end,from,to))return false
    if(!words.length)return true
    const {notes,primaryNote,secondaryNote,otherContracts,...fields}=r
    const haystack=fold(Object.values(fields).join(' '))
    return words.every(word=>haystack.includes(word))
  }
  if(!from&&!to&&!contract&&!program)return rows.filter(matches)
  /* Keep one row per person. The displayed contract takes precedence when
     it qualifies. Otherwise use the newest matching enrollment, including
     the program and dates that the table and CSV will actually show. */
  const result=[]
  for(const r of rows){
    if(matches(r))result.push(r)
    else if(r.otherContracts)for(const fields of r.otherContracts){
      const candidate={...r,...fields}
      if(matches(candidate)){result.push(candidate);break}
    }
  }
  return result
}
export function sortRows(rows,sorts){
  const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
  return [...rows].sort((a,b)=>{
    for(const [field,dir] of sorts){
      const x=a[field],y=b[field]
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
