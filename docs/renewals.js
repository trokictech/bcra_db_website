import {records,rollover} from './connection.js?v=cycles5'
import {ageAt,within,cyclesFor,csv,localDay,fold,labels,choicesOf} from './ledger.js?v=groupedFilters1'
import {multiFilter} from './filters.js?v=groupedFilters1'

const alreadyCovered='Covered in target cycle'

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
    if(related.some(s=>within(s.start_on,s.end_on,target.start,target.end)))reason=alreadyCovered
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
  const period=c=>day(c.start)+' – '+day(c.end)
  const year=Number(today.slice(0,4))
  const years=new Set([year,year-1,...matchingRows.map(row=>Number(row.end.slice(0,4)))])
  const cycles=[...new Map([...years].flatMap(y=>cyclesFor(data.org_cycles,y)).map(c=>[c.start,c])).values()].sort((a,b)=>a.start.localeCompare(b.start))
  const source=el('select')
  source.setAttribute('aria-label','Original sponsorship cycle')
  for(let i=cycles.length-2;i>=0;i--){
    const c=cycles[i]
    if(c.end>=today)continue
    if(!matchingRows.some(r=>within(r.start,r.end,c.start,c.end)))continue
    if(Date.parse(cycles[i+1].start)-Date.parse(c.end)!==86400000)continue
    source.add(new Option(period(c),String(i)))
  }
  const intro=el('p','','Only completed cycles in your filtered sponsorship list are shown. Renewals copy each sponsor’s amount. They start unpaid, with no new commitment date.')
  const info=el('span','renew-target'),rows=el('div','grid-scroll'),message=el('div')
  message.setAttribute('role','status')
  const close=button('Close','',()=>modal.close())
  const controls=el('div','renew-controls',el('span','renew-source','From ',source),info)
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
      const review=el('span',p.reason&&p.reason!==alreadyCovered?'row-status flag-amber':'row-status',
        p.reason===alreadyCovered?'Already sponsored in target cycle':p.reason||'Eligible')
      body.append(el('tr','',...[check,p.row.name,p.row.primary,p.row.secondary||'—',money(p.row.total),review].map(v=>el('td','',v))))
    }
    grid.append(body)
    rows.replaceChildren(grid)
    update()
  }
  source.onchange=render
  modal.oncancel=e=>{if(busy)e.preventDefault()}
  modal.onclose=()=>modal.remove()
  modal.append(el('h2','','Renew from a past cycle'),intro,controls,rows,el('div','actions',message,close,apply))
  document.body.append(modal)
  render()
  modal.showModal()
}

const reasons={
  ready:'Renew',missing_co:'Add co-sponsor',turns_18:'Turns 18',already_renewed:'Already renewed',
  overlap:'Overlapping sponsorships',target_conflict:'Different terms next cycle',target_paid:'Next cycle has payments',
  contract_ended:'Contract already ends',contract_short:'Contract ends mid-cycle',contract_conflict:'Check contract dates',
  campaign_inactive:'Check campaign dates',review_pledges:'Check sponsor amounts',age_review:'Check age or date of birth',
  future_coverage:'Future sponsorship on file',missing_dob:'Missing date of birth',
  legacy_conflict:'Check unresolved legacy pledge'
}
const renews=action=>action==='renew'||action==='add_co'
const ends=action=>action==='age_end'||action==='manual_end'
const formatDate=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})
const day=value=>formatDate.format(new Date(value+'T00:00:00Z'))
const range=cycle=>day(cycle.start_on)+' – '+day(cycle.end_on)
function ageDate(dob){
  const year=Number(dob.slice(0,4))+18
  const value=year+dob.slice(4)
  return new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value?value:year+'-02-28'
}
const decision=(row,manual)=>manual.has(row.id)?'manual_end':row.action
const description=(row,action)=>action==='manual_end'?'End contract':action==='age_end'?'Turns 18 on '+day(ageDate(row.dob)):reasons[row.reason]||'Check record'
function actionStatus(row,action){
  if(renews(action)||row.reason==='already_renewed')return 'row-status'
  if(action==='manual_end'||['overlap','contract_conflict','target_conflict','legacy_conflict','age_review'].includes(row.reason))
    return 'row-status flag-red'
  return row.reason==='contract_ended'?'row-status flag-orange':'row-status flag-amber'
}
function newAmount(row,action){
  if(!renews(action))return 0
  return row.pledges.slice(action==='add_co'?1:0).reduce((total,p)=>total+p.amount_minor,0)
}
export function rolloverSelection(rows,selected,manual){
  const changes=[]
  let amount=0,endings=0,pledges=0
  for(const row of rows){
    if(!selected.has(row.id))continue
    const action=decision(row,manual)
    if(!(renews(action)||ends(action))||(action==='manual_end'&&!row.can_end))
      throw Error('Review the selected actions.')
    amount+=newAmount(row,action)
    if(ends(action))endings++
    else pledges+=action==='add_co'?1:row.pledges.length
    changes.push({id:row.id,token:row.token,action})
  }
  if(changes.length!==selected.size||changes.length>500)throw Error('Choose up to 500 records at a time.')
  return {changes,amount,endings,pledges}
}
export function rolloverCSV(plan,selected,manual,currency,complete=false){
  const sheet=[['Beneficiary','Program ID','Program','Sponsor','Primary amount','Co-sponsor','Co-sponsor amount',
    'Source start','Source end','Next start','Next end','Existing contract end','Action','Selection','New pledges ('+currency+')','New contract end']]
  for(const row of plan.rows){
    const checked=selected.has(row.id)
    if(complete&&!checked)continue
    const action=decision(row,manual),[first,second]=row.pledges
    sheet.push([row.name,row.legacy_id,labels[row.program],first.name,(first.amount_minor/100).toFixed(2),second?.name,
      second?(second.amount_minor/100).toFixed(2):'',plan.source.start_on,plan.source.end_on,plan.target.start_on,plan.target.end_on,
      row.contract_end,description(row,action),complete?'Applied':checked?'Selected':'Excluded',
      checked?(newAmount(row,action)/100).toFixed(2):'',checked&&ends(action)?plan.source.end_on:''])
  }
  return csv(sheet)
}

/* Preview and write share one server-side plan. The browser never submits
   money, ages or edited profile fields as part of the rollover. */
export async function rolloverReview(ctx,afterSave,previous=null,request=rollover){
  const {org,money}=ctx
  const modal=el('dialog','cycle-dialog')
  modal.setAttribute('aria-label','Roll over cycle')
  const scope={org_id:org.id,as_of:localDay(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone}
  const title=el('h2','','Roll over cycle')
  const close=button('Cancel','cancel',()=>modal.close())
  const message=el('div','cycle-message','Checking current sponsorships…')
  message.setAttribute('role','status')
  const content=el('div','cycle-body')
  const footer=el('div','cycle-foot',message,close)
  let busy=false
  modal.oncancel=e=>{if(busy)e.preventDefault()}
  modal.onclose=()=>modal.remove()
  modal.append(title,content,footer)
  document.body.append(modal)
  modal.showModal()
  let plan
  try{
    plan=await request({...scope,mode:'preview'})
    if(!modal.open)return
    if(!Array.isArray(plan?.rows)||!plan.source?.end_on||!plan.target?.start_on)throw Error('Could not verify the upcoming cycle.')
  }catch(e){
    message.textContent=e.message
    return
  }
  const selected=new Set(),manual=new Set()
  const summary=el('p','cycle-dates',range(plan.source),el('span','','→'),el('strong','',range(plan.target)))
  const note=el('p','cycle-caption','All full-cycle sponsorships in this organization appear here. New pledges start unpaid.')
  const grid=el('div','grid-scroll')
  grid.tabIndex=0
  let group='all',stage='choose'
  const tabs=el('div','cycle-tabs')
  const search=el('input')
  search.type='search'
  search.placeholder='Name or program ID'
  search.setAttribute('aria-label','Search beneficiaries or sponsors')
  let programs=''
  const program=multiFilter('program','All programs',Object.entries(labels),value=>{
    programs=value
    draw()
  })
  const download=button('Export review','small',()=>{
    const done=stage==='done'
    const data=rolloverCSV(plan,selected,manual,org.currency,done)
    const link=el('a')
    link.href=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}))
    link.download='Rollover-'+plan.target.start_on+(done?'-applied':'-review')+'.csv'
    modal.append(link)
    link.click()
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  })
  download.disabled=!plan.rows.length
  const bar=el('div','cycle-bar',search,tabs,program.field,download)
  const clear=button('Clear selection','bare',()=>{selected.clear();manual.clear();draw()})
  const review=button('Review selection','primary small',confirmSelection)
  const prev=previous?button('Past cycles','bare',()=>{modal.close();previous()}):null
  const filters=[['all','All'],['renew','Renewals'],['end','Ending'],['skip','Skipped']]
  const choices=new Map(),actionInputs=new Map()
  for(const [id,label] of filters){
    const toggle=button(label,'small',()=>{group=id;draw()})
    choices.set(id,toggle)
    tabs.append(toggle)
  }
  const category=row=>renews(decision(row,manual))?'renew':ends(decision(row,manual))?'end':'skip'
  const checkBox=name=>{
    const c=el('input','ac-check')
    c.type='checkbox'
    c.setAttribute('aria-label',name)
    return c
  }
  const matches=()=>{
    const words=fold(search.value).trim().split(/\s+/)
    const selectedPrograms=choicesOf(programs)
    const counts=new Map([['',0],...Object.keys(labels).map(key=>[key,0])])
    const result=[]
    let matched=0
    for(const row of plan.rows){
      const haystack=fold([row.name,row.legacy_id,...row.pledges.map(p=>p.name)].join(' '))
      if(!words.every(word=>haystack.includes(word)))continue
      const visible=group==='all'||group===category(row)
      if(visible){
        counts.set('',counts.get('')+1)
        counts.set(row.program,(counts.get(row.program)||0)+1)
      }
      if(!selectedPrograms.length||selectedPrograms.includes(row.program)){
        result.push(row)
        if(visible)matched++
      }
    }
    program.refresh(programs,counts,matched)
    return result
  }
  const display=t=>t.changes.length+' selected · '+t.pledges+' new '+(t.pledges===1?'pledge':'pledges')+' ('+money(t.amount)+') · '+t.endings+' ending'
  function draw(){
    const choosing=stage==='choose'
    actionInputs.clear()
    const filtered=choosing?matches():plan.rows.filter(r=>selected.has(r.id))
    for(const [id,label] of filters){
      const n=id==='all'?filtered.length:filtered.filter(r=>category(r)===id).length
      choices.get(id).textContent=label+' '+n
      choices.get(id).setAttribute('aria-pressed',String(group===id))
    }
    const rows=filtered.filter(r=>!choosing||group==='all'||group===category(r))
    const table=el('table','records-grid')
    table.setAttribute('aria-label','Cycle review')
    const header=el('tr'),body=el('tbody')
    const include=checkBox(group==='end'?'Select visible contract endings':'Select visible renewals')
    const bulk=rows.filter(r=>category(r)===(group==='end'?'end':'renew'))
    const boxes=new Map()
    if(choosing&&group!=='skip')header.append(el('th','cycle-choose',include))
    for(const label of ['Beneficiary','Program','Sponsor','New pledges','Action'])
      header.append(el('th',label==='New pledges'?'numeric':'',label))
    table.append(el('thead','',header),body)
    function update(){
      const n=bulk.filter(r=>selected.has(r.id)).length
      include.disabled=!bulk.length
      include.checked=!!n&&n===bulk.length
      include.indeterminate=n>0&&n<bulk.length
      for(const [id,c] of boxes)c.checked=selected.has(id)
      const hidden=selected.size-rows.filter(r=>selected.has(r.id)).length
      review.disabled=!selected.size||selected.size>500
      clear.hidden=!selected.size&&!manual.size
      message.textContent=selected.size>500?'Choose up to 500 at a time.':selected.size?
        display(rolloverSelection(plan.rows,selected,manual))+(hidden?' · '+hidden+' hidden':''):
        group==='end'?'Select each contract to end on '+day(plan.source.end_on)+'.':
        group==='skip'?'Skipped records stay unchanged.':'The top checkbox selects visible renewals only.'
    }
    include.title=group==='end'?'Select visible contract endings':'Select visible renewals only'
    include.onchange=()=>{
      for(const row of bulk)if(include.checked)selected.add(row.id);else selected.delete(row.id)
      update()
    }
    for(const row of rows){
      const tr=el('tr')
      const action=decision(row,manual)
      if(choosing&&group!=='skip'){
        const cell=el('td')
        if(action!=='skip'){
          cell.className='cycle-choose'
          const box=checkBox('Include '+row.name)
          box.checked=selected.has(row.id)
          box.onchange=()=>{if(box.checked)selected.add(row.id);else selected.delete(row.id);update()}
          boxes.set(row.id,box)
          cell.append(box)
        }
        tr.append(cell)
      }
      const sponsor=el('td','cycle-sponsor')
      for(const [i,p] of row.pledges.entries()){
        const name=el('div','',p.name)
        if(row.pledges.length>1)name.append(el('span','cycle-split',(i?'Co-sponsor · ':'')+money(p.amount_minor)))
        sponsor.append(name)
      }
      const status=el('div',actionStatus(row,action))
      const choice=el('td','cycle-action',status)
      if(choosing&&row.can_end&&row.action==='renew'){
        const select=el('select')
        select.setAttribute('aria-label','Action for '+row.name)
        select.add(new Option('Renew','renew'))
        select.add(new Option('End contract','manual_end'))
        select.value=action
        actionInputs.set(row.id,select)
        select.onchange=()=>{
          if(select.value==='manual_end')manual.add(row.id);else manual.delete(row.id)
          selected.add(row.id)
          const top=grid.scrollTop
          draw()
          grid.scrollTop=top
          const replacement=actionInputs.get(row.id)||choices.get(group)
          replacement.focus({preventScroll:true})
        }
        status.append(select)
      }else if(action==='age_end'){
        status.append('End '+day(plan.source.end_on),el('small','','Turns 18 on '+day(ageDate(row.dob))))
      }else status.textContent=description(row,action)
      if(action==='manual_end')status.append(el('small','',day(plan.source.end_on)))
      else if(row.contract_end&&['contract_ended','contract_short'].includes(row.reason))
        status.append(el('small','',day(row.contract_end)))
      const person=el('td','cycle-person',el('strong','',row.name))
      if(row.legacy_id)person.append(el('span','cycle-ref','#'+row.legacy_id))
      tr.append(person,el('td','cycle-program',labels[row.program]),sponsor,
        el('td','numeric',renews(action)?money(newAmount(row,action)):'—'),choice)
      body.append(tr)
    }
    grid.replaceChildren(rows.length?table:el('p','record-empty',plan.rows.length?
      'No matching beneficiaries.':'No sponsorships match the full current cycle.'))
    grid.scrollTop=0
    if(choosing)update()
  }
  function choose(){
    stage='choose'
    title.textContent='Roll over cycle'
    content.replaceChildren(summary,note,bar,grid)
    footer.replaceChildren(...(prev?[prev]:[]),message,clear,close,review)
    draw()
  }
  function confirmSelection(){
    if(!selected.size||busy)return
    const selection=rolloverSelection(plan.rows,selected,manual)
    stage='confirm'
    title.textContent='Review selected changes'
    const notice=el('p','cycle-caption','New pledges are dated '+day(plan.target.start_on)+'. Existing payments stay in their original cycle.')
    if(selection.endings)notice.append(el('strong','cycle-caution',selection.endings+' '+(selection.endings===1?'contract ends':'contracts end')+' on '+day(plan.source.end_on)+'. Review these before you confirm.'))
    const input=el('input')
    input.autocomplete='off'
    input.setAttribute('aria-label','Type ROLLOVER to confirm')
    const label=el('label','cycle-verify','Type ROLLOVER to confirm',input)
    const back=button('Back','small',choose)
    const apply=button('Apply changes','primary small',async()=>{
      if(busy||stage!=='confirm'||input.value!=='ROLLOVER')return
      busy=apply.disabled=back.disabled=close.disabled=input.disabled=true
      message.textContent='Applying the reviewed changes…'
      try{
        const result=await request({...scope,mode:'apply',changes:selection.changes})
        stage='done'
        title.textContent='Cycle updated'
        download.textContent='Export results'
        message.textContent=result.renewed+' renewed · '+result.added_co+' co-sponsor'+(result.added_co===1?'':'s')+' added · '+(result.manual_ended+result.age_ended)+' ended · '+result.pledges_added+' new pledge'+(result.pledges_added===1?'':'s')
        close.className=close.className.replace('cancel','primary')
        close.textContent='Done'
        content.replaceChildren(summary,grid)
        footer.replaceChildren(message,download,close)
        const savedMessage=message.textContent
        busy=close.disabled=false
        try{await afterSave(savedMessage)}
        catch{message.textContent=savedMessage+'. Changes saved. Refresh to see the updated list.'}
      }catch(e){
        message.textContent=e.message+' Close and review the latest records before trying again.'
        footer.replaceChildren(message,close)
      }finally{busy=close.disabled=false;close.focus()}
    })
    apply.disabled=true
    input.oninput=()=>{apply.disabled=input.value!=='ROLLOVER'}
    content.replaceChildren(summary,notice,grid,label)
    message.textContent=display(selection)
    footer.replaceChildren(message,back,close,apply)
    draw()
    input.focus({preventScroll:true})
  }
  search.oninput=draw
  choose()
}
