import {records} from './connection.js?v=directory1'
import {ageAt,within,cyclesFor,csv} from './ledger.js?v=directory1'

/* Preview the last matching agreement in the selected cycle for each
   beneficiary. Treat ambiguous coverage as an exception for manual review. */
export function renewalPlan(data,matching,source,target){
  const enrollments=new Map(data.enrollments.map(e=>[e.id,e]))
  const beneficiaries=new Map(data.beneficiaries.map(b=>[b.id,b]))
  const campaigns=new Map(data.campaigns.map(c=>[c.id,c]))
  const original=new Map(data.sponsorships.map(s=>[s.id,s]))
  const groups=new Map()
  for(const row of matching){
    if(!within(row.start,row.end,source.start,source.end))continue
    const other=groups.get(row.beneficiary_id)
    if(!other||other.end<row.end)groups.set(row.beneficiary_id,row)
  }
  return Array.from(groups.values(),row=>{
    const person=beneficiaries.get(row.beneficiary_id),enrollment=enrollments.get(row.enrollment_id)
    const primary=original.get(row.id)?.primary_donor_id
    const members=data.pledges.filter(p=>p.sponsorship_id===row.id)
      .sort((a,b)=>Number(b.donor_id===primary)-Number(a.donor_id===primary))
    const campaign=campaigns.get(members[0]?.campaign_id)
    const age=ageAt(person?.dob,target.end)
    const related=data.sponsorships.filter(s=>s.beneficiary_id===row.beneficiary_id)
    let reason=''
    if(related.some(s=>within(s.start_on,s.end_on,target.start,target.end)))reason='Covered in target cycle'
    else if(related.some(s=>s.id!==row.id && s.end_on>=row.end))reason='Later or overlapping terms'
    else if(!enrollment || !person || enrollment.start_on>target.start || (enrollment.end_on && enrollment.end_on<target.end))reason='Review contract dates'
    else if(enrollment.program==='orphan' && (age==null || age>=18))reason=age==null?'Missing birth date':'18 by end of cycle'
    else if(!campaign||campaign.start_on>target.start||campaign.end_on&&campaign.end_on<target.end)reason='Review campaign'
    else if(!members.length || members.length>2 || members[0].donor_id!==primary || members.some(p=>p.campaign_id!==campaign.id))reason='Review donors'
    return {row,reason,payload:reason?null:{
      enrollment_id:row.enrollment_id,start_on:target.start,end_on:target.end,campaign_id:campaign.id,
      pledges:members.map(p=>({donor_id:p.donor_id,amount_minor:p.amount_minor,made_on:null}))
    }}
  })
}
function el(tag,css,...children){
  const node=document.createElement(tag)
  if(css)node.className=css
  node.append(...children)
  return node
}
function button(text,css,fn){
  const b=el('button',css,text)
  b.type='button'
  b.onclick=fn
  return b
}
export function renewalReview(ctx,matchingRows,afterSave){
  const {org,data,today,money}=ctx
  const modal=el('dialog','renewals')
  modal.setAttribute('aria-label','Review renewals')
  const period=c=>c.start+' – '+c.end
  const year=Number(today.slice(0,4))
  const years=new Set([year,year-1,...matchingRows.map(row=>Number(row.end.slice(0,4)))])
  const cycles=[...new Map([...years].flatMap(y=>cyclesFor(data.org_cycles,y)).map(c=>[c.start,c])).values()].sort((a,b)=>a.start.localeCompare(b.start))
  const source=el('select')
  source.setAttribute('aria-label','Original coverage cycle')
  for(let i=cycles.length-2;i>=0;i--){
    const c=cycles[i]
    if(!matchingRows.some(r=>within(r.start,r.end,c.start,c.end)))continue
    if(Date.parse(cycles[i+1].start)-Date.parse(c.end)!==86400000)continue
    source.add(new Option(period(c),String(i)))
  }
  const intro=el('p','','Review the next cycle for the filtered sponsorships. Renewals copy each sponsor’s amount. They start unpaid, with no new commitment date.')
  const info=el('p'),rows=el('div','grid-scroll'),message=el('div')
  message.setAttribute('role','status')
  const close=button('Close','',()=>modal.close())
  const controls=el('div','renew-controls','From ',source)
  let plan=[],target,busy=false,confirming=false
  const all=button('Select eligible','small',()=>{
    const available=plan.filter(p=>!p.reason)
    const select=!available.every(p=>p.check.checked)
    for(const p of available)p.check.checked=select
    update()
  })
  const download=button('Export review','small',()=>{
    const report=[['Beneficiary','Legacy ID','Program','Sponsor','Co-sponsor','Amount ('+org.currency+')','Next start','Next end','Review']]
    for(const {row:r,reason,check} of plan)report.push([r.name,r.legacy,r.program,r.primary,r.secondary,(r.total/100).toFixed(2),target.start,target.end,reason||(check.checked?'Selected':'Eligible')])
    const a=el('a')
    a.href=URL.createObjectURL(new Blob([csv(report)],{type:'text/csv;charset=utf-8'}))
    a.download='Renewals-'+target.start+'.csv'
    modal.append(a)
    a.click()
    a.remove()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  })
  controls.append(all,download)
  const selected=()=>plan.filter(p=>!p.reason&&p.check.checked)
  const apply=button('Review selection','primary',async()=>{
    const chosen=selected()
    if(!chosen.length||busy)return
    if(!confirming){
      confirming=true
      apply.textContent='Confirm '+chosen.length+' renewals'
      message.textContent='Create '+chosen.length+' unpaid sponsorships for '+period(target)+' totaling '+money(chosen.reduce((n,p)=>n+p.row.total,0))+'?'
      return
    }
    busy=true
    modal.querySelectorAll('input,select,button').forEach(x=>x.disabled=true)
    let done=0
    try{
      for(const p of chosen){
        message.textContent='Saving renewal '+(done+1)+' of '+chosen.length+'…'
        await records('sponsorship',{...p.payload,org_id:org.id,idempotency_key:crypto.randomUUID()})
        done++
      }
      modal.close()
      await afterSave(done+' unpaid sponsorships created.')
    }catch(err){
      modal.close()
      await afterSave('Stopped after '+done+' confirmed renewals. Review the refreshed list before retrying. '+err.message)
    }
  })
  function update(){
    confirming=false
    const n=selected().length,eligible=plan.filter(r=>!r.reason).length
    message.textContent=n+' selected · '+eligible+' eligible · '+(plan.length-eligible)+' excluded'
    all.textContent=n===eligible && n?'Clear selection':'Select eligible'
    apply.textContent='Review selection'
    apply.disabled=n===0
    all.disabled=eligible===0
    download.disabled=!plan.length
  }
  function render(){
    const from=cycles[+source.value]
    target=cycles[+source.value+1]
    if(!source.options.length){
      info.textContent='No consecutive cycles match this selection.'
      update()
      return
    }
    info.textContent='Renew for '+period(target)
    plan=renewalPlan(data,matchingRows,from,target)
    const grid=el('table','records-grid')
    grid.append(el('thead','',el('tr','',...['Include','Beneficiary','Sponsor','Co-sponsor','Amount','Review'].map(h=>el('th','',h)))))
    const body=el('tbody')
    for(const p of plan){
      const check=p.check=el('input')
      check.type='checkbox'
      check.setAttribute('aria-label','Renew '+p.row.name)
      check.disabled=!!p.reason
      check.onchange=update
      body.append(el('tr','',...[check,p.row.name,p.row.primary,p.row.secondary||'—',money(p.row.total),p.reason||'Eligible'].map(v=>el('td','',v))))
    }
    grid.append(body)
    rows.replaceChildren(grid)
    update()
  }
  source.onchange=render
  modal.oncancel=e=>{if(busy)e.preventDefault()}
  modal.onclose=()=>modal.remove()
  modal.append(el('h2','','Review renewals'),intro,controls,info,rows,el('div','actions',message,close,apply))
  document.body.append(modal)
  render()
  modal.showModal()
}
