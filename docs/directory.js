import {icon as symbol} from './icons.js?v=financial1'
import {openAssignments,cityTags} from './assignments.js?v=financial1'
import {confirmDiscard,drawerTrail,editSlots,profileNote} from './record-forms.js?v=paymentSteps1'
import {labels,localDay,phase} from './ledger.js?v=financial1'

/* Shared directory data is scoped to the open organization. A manager is
   a field contact. Editing a contact never changes sign-in permissions. */
const contactKinds={
  city:{key:'cities',title:'City',plural:'Cities',ref:'city_id',columns:'name manager organization linked status'},
  manager:{key:'managers',title:'Manager',plural:'Managers',ref:'manager_id',columns:'name places linked phone email status'},
  partner:{key:'partners',title:'Local organization',plural:'Local organizations',ref:'local_organization_id',columns:'name places linked phone email status'}
}
/* Campaigns come from the paged records API alongside their allocations. */
export const directoryKinds={...contactKinds,
  campaign:{key:'campaigns',title:'Campaign',plural:'Campaigns',ref:'campaign_id',icon:'calendar',columns:'name status start end payments donations donated'}
}
export const directoryViews=Object.fromEntries(Object.entries(directoryKinds).map(([kind,d])=>
  [kind,[d.plural,'New '+d.title.toLowerCase(),d.columns,'name',1]]))
export function checkDirectory(snapshot,orgId){
  const verified={}
  for(const {key} of Object.values(contactKinds)){
    const rows=snapshot?.[key]
    if(!Array.isArray(rows)||rows.some(r=>!r.id||r.org_id!==orgId)||new Set(rows.map(r=>r.id)).size!==rows.length)
      throw Error('Unable to verify the organization directory. Refresh the workspace.')
    verified[key]=rows
  }
  return verified
}
/* A split receipt counts once in each campaign. Only the amounts allocated
   to that campaign belong in its total. */
function campaignUsage(data){
  const usage=new Map()
  for(const a of data.donation_allocations||[]){
    if(!usage.has(a.campaign_id))usage.set(a.campaign_id,{receipts:new Set(),payments:new Set(),donations:new Set(),amount:0})
    const group=usage.get(a.campaign_id)
    group.receipts.add(a.donation_id)
    const register=a.pledge_id?group.payments:group.donations
    register.add(a.donation_id)
    group.amount+=Number(a.amount_minor)
  }
  return usage
}
export function directoryIndex(data,today=localDay()){
  const result={}
  const usage=campaignUsage(data)
  result.campaign=(data.campaigns||[]).map(({id,name,program,start_on:start,end_on:end})=>{
    const group=usage.get(id)
    return {id,name,program,start,end,status:phase(start,end,today),count:group?.receipts.size||0,
      payments:group?.payments.size||0,donations:group?.donations.size||0,donated:group?.amount||0}
  })
  const names=kind=>new Map(data[kind].map(row=>[row.id,row.name]))
  const managers=names('managers'),partners=names('partners')
  for(const [type,{key,ref}] of Object.entries(contactKinds)){
    const linked=new Map()
    for(const b of data.beneficiaries)if(b[ref])linked.set(b[ref],(linked.get(b[ref])||0)+1)
    result[type]=data[key].map(row=>{
      const assigned=type==='city'?[]:data.cities.filter(c=>!c.archived&&c[ref]===row.id).map(c=>c.name)
      return {...row,legacy:row.legacy_id,linked:linked.get(row.id)||0,places:assigned.length,cityNames:assigned,
        manager:managers.get(row.manager_id)||'',organization:partners.get(row.local_organization_id)||'',
        city_names:assigned.sort((a,b)=>a.localeCompare(b)).join(' · '),status:row.archived?'Archived':'Active'}
    })
  }
  return result
}
function element(tag,cls,...parts){
  const e=document.createElement(tag)
  if(cls)e.className=cls
  e.append(...parts)
  return e
}
function action(caption,run,cls='small'){
  const button=element('button',cls,caption)
  button.type='button'
  button.onclick=run
  return button
}
export function editPencil(caption,run){
  const button=action(symbol('edit'),run,'dir-pencil')
  button.title=caption
  button.setAttribute('aria-label',caption)
  return button
}
const fields={
  name:['Name','text',255],manager_id:['Manager','manager'],local_organization_id:['Local organization','partner'],
  start_on:['Start date','date'],end_on:['End date','date'],
  phone:['Phone','tel',100],email:['Email','email',320],address:['Address','text',1000],notes:['Notes','textarea',8000],
  legacy_id:['Legacy ID','text',255]
}
const sortNames=(a,b)=>a.name.localeCompare(b.name,'en',{numeric:true,sensitivity:'base'})
const relation=(data,key)=>data[directoryKinds[fields[key][1]].key]
const fieldName=(key,kind)=>key==='name'?directoryKinds[kind].title+' name':fields[key][0]
function inputField(data,record,kind,key){
  const [,type,max]=fields[key]
  let control
  if(Object.hasOwn(directoryKinds,type)){
    control=element('select')
    control.add(new Option('Unassigned',''))
    for(const r of relation(data,key).filter(row=>!row.archived||row.id===record[key]).sort(sortNames)){
      const opt=new Option(r.name+(r.archived?' (archived)':''),r.id)
      opt.disabled=r.archived
      control.add(opt)
    }
  }else{
    control=element(type==='textarea'?'textarea':'input')
    if(type!=='textarea')control.type=type
    if(max)control.maxLength=kind==='campaign'&&key==='name'?120:max
    control.required=key==='name'
  }
  control.name=key
  control.value=record[key]??''
  control.autocomplete='off'
  control.oninput=()=>control.setCustomValidity('')
  const label=element('label','',fieldName(key,kind))
  label.htmlFor=control.id='directory-'+key
  return {control,field:element('div','rf-field',label,control)}
}

export function directoryImpact(data,kind,record,changed){
  if(!record?.id)return 0
  const ref=directoryKinds[kind].ref
  const different=key=>Object.hasOwn(changed,key)&&(record[key]??null)!==changed[key]
  if(kind==='campaign')return different('name')?campaignUsage(data).get(record.id)?.receipts.size||0:0
  return data.beneficiaries.filter(b=>b[ref]===record.id && (different('name') ||
    kind==='city' && ((different('manager_id')&&b.manager_inherited) ||
    (different('local_organization_id')&&b.local_organization_inherited)))).length
}
const campaignDate=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})
function campaignDateText(value,key){
  return value?campaignDate.format(new Date(value+'T00:00:00Z')):key==='start_on'?'No start date':'Open-ended'
}
function campaignError(data,id,values){
  const {name,start_on:start,end_on:end}=values
  if(data.campaigns.some(c=>c.id!==id&&c.name.trim().toLowerCase()===name.toLowerCase()))
    return ['name','A campaign with this name already exists.']
  if(start&&end&&end<start)return ['end_on','Choose an end date on or after the start date.']
  if(!id||(!start&&!end))return
  const receipts=new Set(data.donation_allocations.filter(a=>a.campaign_id===id).map(a=>a.donation_id))
  const agreements=new Set(data.pledges.filter(p=>p.campaign_id===id).map(p=>p.sponsorship_id))
  const outside=(first,last)=>start&&first<start?'start_on':end&&last>end?'end_on':null
  for(const row of data.donations)if(receipts.has(row.id)){
    const key=outside(row.received_on,row.received_on)
    if(key)return [key,'The campaign dates must include '+campaignDateText(row.received_on)+' because funds were received that day.']
  }
  for(const row of data.sponsorships)if(agreements.has(row.id)){
    const key=outside(row.start_on,row.end_on)
    if(key)return [key,'The dates must cover the entire sponsorship from '+campaignDateText(row.start_on)+' to '+campaignDateText(row.end_on)+'.']
  }
}
export function openDirectory(ctx,kind,id=null,options={}){
  const {data,org}=ctx
  const def=directoryKinds[kind]
  const item=id?data[def.key].find(x=>x.id===id):{}
  const canEdit=['owner','admin','staff'].includes(org.role)
  if(!item||(!id&&!canEdit))return
  const isCity=kind==='city',isCampaign=kind==='campaign',singular=def.title.toLowerCase()
  const people=id&&!isCampaign?data.beneficiaries.filter(b=>b[def.ref]===id):[]
  const cities=id&&!isCity&&!isCampaign?data.cities.filter(c=>c[def.ref]===id&&!c.archived).sort(sortNames):[]
  const editable=canEdit&&!item.archived&&!(isCampaign&&item.program)
  const dialog=element('dialog','rf-sheet dir-sheet')
  dialog.setAttribute('aria-labelledby','directory-title')
  const heading=element('h2','',id?item.name:'New '+singular)
  heading.id='directory-title'
  heading.tabIndex=-1
  const top=element('div','dir-name',heading)
  const body=element('div','rf-body')
  const trail=drawerTrail(ctx,kind,id,options,body)
  const error=element('div','rf-feedback')
  error.setAttribute('role','alert')
  const impact=element('p','rf-caution')
  impact.setAttribute('role','alert')
  impact.hidden=true
  const actions=element('div','rf-actions')
  let busy=false,dirty=false,editor=null
  let counter,newCity
  function dismiss(){dialog.close();dialog.remove()}
  function protect(next){
    if(busy)return
    if(dirty)confirmDiscard(next)
    else next()
  }
  function leave(next){protect(()=>{dismiss();next?.()})}
  function requestCancel(){
    if(editor)protect(editor.cancel)
    else leave(trail.back)
  }
  function finish(saved){
    const state=editor?.prior||trail.position()
    dismiss()
    if(!id&&trail.back)trail.back()
    else if(saved?.id)ctx.open(kind,saved.id,state)
  }
  const close=trail.control(requestCancel,'Close '+singular)
  const status=isCampaign&&id?phase(item.start_on,item.end_on,ctx.today||localDay()):item.archived?'Archived':''
  const content=element('div','rf-head-content',element('div','rf-type',def.title+(status?' · '+status:'')),top)
  const head=element('div','rf-head',content,close)
  const bottom=element('div','rf-bottom',actions)
  const form=element('form','rf-shell',head,error,impact,body,bottom)
  form.method='post'
  form.autocomplete='off'
  form.onsubmit=event=>event.preventDefault()
  dialog.append(form)
  dialog.oncancel=event=>{
    event.preventDefault()
    requestCancel()
  }
  dialog.onclick=event=>{
    if(event.target!==dialog)return
    const r=dialog.getBoundingClientRect()
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)requestCancel()
  }
  dialog.onclose=()=>dialog.remove()
  let lastRequest='',requestKey
  async function save(payload){
    if(busy)return
    busy=true
    error.textContent=''
    dialog.setAttribute('aria-busy','true')
    dialog.firstElementChild.inert=true
    try{
      if(isCampaign){
        const request=JSON.stringify(payload)
        if(request!==lastRequest){
          requestKey=crypto.randomUUID()
          lastRequest=request
        }
        payload={...payload,idempotency_key:requestKey}
      }
      const saved=await ctx.save(kind,{...payload,...(id?{id,version:item.version}:{})})
      finish(saved)
    }catch(e){
      error.textContent=e.message||'Could not save changes.'
    }finally{
      busy=false
      dialog.removeAttribute('aria-busy')
      if(dialog.firstElementChild)dialog.firstElementChild.inert=false
    }
  }
  function changeState(){
    const restore=!!item.archived
    const title=restore?'Restore':'Archive'
    const question=element('dialog','rf-question')
    question.setAttribute('aria-label',title+' '+singular)
    question.append(element('h3','',title+' '+item.name+'?'),
      element('p','rf-note',restore?'Make this record available for new assignments.':'This keeps the record and removes it from assignment lists.'),
      element('div','actions',action('Cancel',()=>question.close(),'cancel'),
        action(title,()=>{question.close();save({archived:!restore})},restore?'primary':'danger')))
    question.onclose=()=>question.remove()
    document.body.append(question)
    question.showModal()
  }
  const destinations=isCity?['manager_id','local_organization_id']:[]
  const detailKeys=isCampaign?['start_on','end_on']:['phone','email','address','notes','legacy_id']
  const cells={}
  function startEdit(){
    if(busy||!editable||editor)return
    const prior=trail.position()
    const slots=editSlots()
    const controls={},createFields=[]
    for(const key of ['name',...destinations,...detailKeys]){
      const {control,field}=inputField(data,item,kind,key)
      controls[key]=control
      const label=fieldName(key,kind)
      if(!id)createFields.push(field)
      else if(key==='name')slots.name(top,control,label)
      else slots.value(cells[key],control,label)
    }
    if(!id){
      if(isCampaign){
        const [name,start,end]=createFields
        body.append(element('section','rf-block',element('h3','','Campaign details'),name,element('div','rf-pair',start,end)),
          element('p','rf-note','Both dates are optional. Donations can be received through the end date.'))
      }else body.append(...createFields)
    }
    if(isCampaign){
      controls.start_on.oninput=controls.end_on.oninput=()=>{
        controls.start_on.setCustomValidity('')
        controls.end_on.setCustomValidity('')
      }
    }
    const cancel=()=>{
      if(busy)return
      if(!id){finish();return}
      slots.restore()
      form.className='rf-shell'
      form.onsubmit=event=>event.preventDefault()
      form.oninput=form.onchange=null
      dirty=false
      editor=null
      error.textContent=''
      impact.hidden=true
      counter.hidden=false
      body.scrollTop=prior.scrollTop
      top.lastElementChild.focus({preventScroll:true})
    }
    editor={cancel,prior}
    form.className='rf-shell rf-editing'
    if(counter)counter.hidden=true
    error.textContent=''
    const label=id?'Save':'Create'
    const submit=element('button','primary',label)
    submit.type='submit'
    form.oninput=form.onchange=()=>{
      dirty=true
      impact.hidden=true
      submit.textContent=label
      error.textContent=''
    }
    slots.replace(bottom)
    slots.replace(head,content,element('div','rf-actions',action('Cancel',requestCancel,'cancel'),submit))
    form.onsubmit=event=>{
      event.preventDefault()
      if(busy)return
      const patch={}
      for(const [key,input] of Object.entries(controls)){
        const value=input.value.trim()||null
        if(!id||(item[key]??null)!==value)patch[key]=value
      }
      if(!controls.name.value.trim()){
        controls.name.setCustomValidity('Enter a name.')
        controls.name.reportValidity()
        return
      }
      if(!Object.keys(patch).length){cancel();return}
      if(isCampaign){
        const issue=campaignError(data,id,{...item,...patch})
        if(issue){
          const [key,message]=issue
          controls[key].setCustomValidity(message)
          controls[key].reportValidity()
          return
        }
      }
      const n=directoryImpact(data,kind,item,patch)
      if(n&&impact.hidden){
        impact.textContent=isCampaign?'The new campaign name will appear on '+n.toLocaleString('en-CA')+' existing '+(n===1?'record.':'records.'):
          'This change updates '+n.toLocaleString('en-CA')+' linked '+(n===1?'beneficiary':'beneficiaries')+'. Sponsorships and payments stay unchanged.'
        impact.hidden=false
        submit.textContent='Confirm change'
        submit.focus()
        return
      }
      return save(isCampaign?{name:controls.name.value.trim(),start_on:controls.start_on.value||null,end_on:controls.end_on.value||null}:patch)
    }
    body.scrollTop=0
    controls.name.focus({preventScroll:true})
  }
  function factsBlock(title,keys){
    const block=element('section','rf-block',element('h3','',title))
    const list=element('dl','rf-facts rf-contact dir-facts')
    for(const key of keys){
      const label=fieldName(key,kind)
      const value=element('dd','dir-value')
      const content=element('span','dir-text',isCampaign?campaignDateText(item[key],key):item[key]||'—')
      if(Object.hasOwn(directoryKinds,fields[key][1])){
        const related=relation(data,key).find(r=>r.id===item[key])
        if(related)content.replaceChildren(action(related.name,()=>leave(trail.follow(fields[key][1],related.id)),'dir-arrow'))
        else content.textContent='Unassigned'
      }
      value.append(key==='notes'&&item.notes?.trim()?profileNote(item.notes,trail.view):content)
      cells[key]=value
      const empty=!isCampaign&&!item[key]&&!destinations.includes(key)
      const row=element('div',empty?'rf-detail is-empty':'rf-detail',element('dt','',label),value)
      row.setAttribute('data-field',key)
      list.append(row)
    }
    block.append(list)
    body.append(block)
  }
  if(id){
    if(editable)top.append(editPencil('Edit '+singular,startEdit))
    function related(count,label,register){
      const link=action('View '+count.toLocaleString('en-CA')+' '+label,
        ()=>leave(()=>register?ctx.showLinked(kind,id,register):ctx.showLinked(kind,id)),'dir-counter')
      link.disabled=!count
      link.append(symbol('next'))
      return link
    }
    if(isCampaign){
      counter=element('div','dir-registers')
      const group=campaignUsage(data).get(id)
      const payments=group?.payments.size||0,donations=group?.donations.size||0
      if(payments)counter.append(related(payments,payments===1?'sponsorship payment':'sponsorship payments','payment'))
      if(donations)counter.append(related(donations,donations===1?'one-time donation':'one-time donations','donation'))
      if(!payments&&!donations)counter.append(element('p','rf-note','No payments or one-time donations yet.'))
    }else counter=related(people.length,people.length===1?'beneficiary':'beneficiaries')
    body.append(counter)
    if(isCity){
      factsBlock('Assignments',destinations)
    }
    factsBlock(isCampaign?'Campaign dates':isCity?'City details':'Contact',detailKeys)
    if(isCampaign&&item.program)
      body.append(element('p','rf-note','This campaign is managed by the '+labels[item.program]+' sponsorship program.'))
    if(!isCity&&!isCampaign){
      const title=element('div','rf-between',element('h3','','Assigned cities',element('span','area-count',String(cities.length))))
      if(editable&&data.cities.some(c=>!c.archived)){
        title.append(action('Manage cities',()=>openAssignments(ctx,{kind,record:item,onSaved:()=>{
          const state=trail.position()
          dismiss()
          ctx.open(kind,id,state)
        }}),'small dir-manage'))
      }
      const links=element('section','rf-block city-links',title)
      if(cities.length)links.append(cityTags(cities,cityId=>leave(trail.follow('city',cityId))))
      else links.append(element('p','rf-empty','No cities assigned.'))
      if(editable){
        newCity=action('+ New city',()=>{
          leave(trail.follow('city',null,{[def.ref]:id},'new-city'))
        },'small dir-add')
        links.append(newCity)
      }
      body.append(links)
    }
    if(canEdit&&!isCampaign&&(item.archived||(!people.length&&!cities.length)))
      actions.append(action(item.archived?'Restore':'Archive',changeState,item.archived?'small':'small danger'))
    if(!trail.back&&!isCampaign)actions.append(action('Close',requestCancel))
  }else{
    for(const key of destinations)item[key]=options[key]||null
  }
  document.body.append(dialog)
  dialog.showModal()
  body.scrollTop=options.scrollTop||0
  if(!id||(editable&&options.edit))startEdit()
  else if(newCity&&options.focus==='new-city')newCity.focus({preventScroll:true})
  else if(editable&&options.scrollTop!=null)top.lastElementChild.focus({preventScroll:true})
  else heading.focus({preventScroll:true})
}
