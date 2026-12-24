import {openAssignments,cityTags,symbol} from './assignments.js?v=drawer14'
import {confirmDiscard,editSlots,profileNote} from './record-forms.js?v=drawer14'

/* Shared directory data is scoped to the open organization. A manager is
   a field contact. Editing a contact never changes sign-in permissions. */
export const directoryKinds={
  city:{key:'cities',title:'City',plural:'Cities',ref:'city_id',columns:'name manager organization linked status'},
  manager:{key:'managers',title:'Manager',plural:'Managers',ref:'manager_id',columns:'name places linked phone email status'},
  partner:{key:'partners',title:'Local organization',plural:'Local organizations',ref:'local_organization_id',columns:'name places linked phone email status'}
}
export const directoryViews=Object.fromEntries(Object.entries(directoryKinds).map(([kind,d])=>
  [kind,[d.plural,'New '+d.title.toLowerCase(),d.columns,'name',1]]))
export function checkDirectory(snapshot,orgId){
  const verified={}
  for(const {key} of Object.values(directoryKinds)){
    const rows=snapshot?.[key]
    if(!Array.isArray(rows)||rows.some(r=>!r.id||r.org_id!==orgId)||new Set(rows.map(r=>r.id)).size!==rows.length)
      throw Error('Unable to verify the organization directory. Refresh the workspace.')
    verified[key]=rows
  }
  return verified
}
export function directoryIndex(data){
  const result={}
  const names=kind=>new Map(data[kind].map(row=>[row.id,row.name]))
  const managers=names('managers'),partners=names('partners')
  for(const [type,{key,ref}] of Object.entries(directoryKinds)){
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
function glyph(path){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const stroke=document.createElementNS(svg.namespaceURI,'path')
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,
    'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value)
  stroke.setAttribute('d',path)
  svg.append(stroke)
  return svg
}
export function editPencil(caption,run){
  const button=action(glyph('M15 5l4 4M4 20l4.8-1L20 7.8a2.8 2.8 0 0 0-4-4L4.9 15.1 4 20Z'),run,'dir-pencil')
  button.title=caption
  button.setAttribute('aria-label',caption)
  return button
}
const fields={
  name:['Name','text',255],manager_id:['Manager','manager'],local_organization_id:['Local organization','partner'],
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
    control.maxLength=max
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
  return data.beneficiaries.filter(b=>b[ref]===record.id && (different('name') ||
    kind==='city' && ((different('manager_id')&&b.manager_inherited) ||
    (different('local_organization_id')&&b.local_organization_inherited)))).length
}
export function openDirectory(ctx,kind,id=null,options={}){
  const {data,org}=ctx
  const def=directoryKinds[kind]
  const item=id?data[def.key].find(x=>x.id===id):{}
  const canEdit=['owner','admin','staff'].includes(org.role)
  if(!item||(!id&&!canEdit))return
  const isCity=kind==='city',singular=def.title.toLowerCase()
  const people=id?data.beneficiaries.filter(b=>b[def.ref]===id):[]
  const cities=id&&!isCity?data.cities.filter(c=>c[def.ref]===id&&!c.archived).sort(sortNames):[]
  const editable=canEdit&&!item.archived
  const dialog=element('dialog','rf-sheet dir-sheet')
  dialog.setAttribute('aria-labelledby','directory-title')
  const heading=element('h2','',id?item.name:'New '+singular)
  heading.id='directory-title'
  heading.tabIndex=-1
  const top=element('div','dir-name',heading)
  const body=element('div','rf-body')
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
  function requestCancel(){protect(editor?editor.cancel:dismiss)}
  function finish(saved){
    const scrollTop=editor?.scrollTop??body.scrollTop
    dismiss()
    if(options.returnTo){
      const {kind,id,...state}=options.returnTo
      ctx.open(kind,id,state)
    }else if(saved?.id)ctx.open(kind,saved.id,{scrollTop})
  }
  const close=action(glyph('M6 6l12 12M18 6 6 18'),()=>leave(),'bare rf-close')
  close.setAttribute('aria-label','Close '+singular)
  const content=element('div','rf-head-content',element('div','rf-type',def.title+(item.archived?' · Archived':'')),top)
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
  async function save(payload){
    if(busy)return
    busy=true
    error.textContent=''
    dialog.setAttribute('aria-busy','true')
    dialog.firstElementChild.inert=true
    try{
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
      element('div','actions',action('Cancel',()=>question.close()),
        action(title,()=>{question.close();save({archived:!restore})},restore?'primary':'danger')))
    question.onclose=()=>question.remove()
    document.body.append(question)
    question.showModal()
  }
  const destinations=isCity?['manager_id','local_organization_id']:[]
  const cells={}
  function startEdit(){
    if(busy||!editable||editor)return
    const scrollTop=body.scrollTop||0
    const slots=editSlots()
    const controls={}
    for(const key of ['name',...destinations,...contact,'legacy_id']){
      const {control,field}=inputField(data,item,kind,key)
      controls[key]=control
      const label=fieldName(key,kind)
      if(!id)body.append(field)
      else if(key==='name')slots.name(top,control,label)
      else slots.value(cells[key],control,label)
    }
    const cancel=()=>{
      if(busy)return
      if(!id||options.returnTo){finish();return}
      slots.restore()
      form.className='rf-shell'
      form.onsubmit=event=>event.preventDefault()
      form.oninput=form.onchange=null
      dirty=false
      editor=null
      error.textContent=''
      impact.hidden=true
      counter.hidden=false
      body.scrollTop=scrollTop
      top.lastElementChild.focus({preventScroll:true})
    }
    editor={cancel,scrollTop}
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
    slots.replace(head,content,element('div','rf-actions',action('Cancel',requestCancel,''),submit))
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
      const n=directoryImpact(data,kind,item,patch)
      if(n&&impact.hidden){
        impact.textContent='This change updates '+n.toLocaleString('en-CA')+' linked '+(n===1?'beneficiary':'beneficiaries')+'. Sponsorships and payments stay unchanged.'
        impact.hidden=false
        submit.textContent='Confirm change'
        submit.focus()
        return
      }
      return save(patch)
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
      const content=element('span','dir-text',item[key]||'—')
      if(Object.hasOwn(directoryKinds,fields[key][1])){
        const related=relation(data,key).find(r=>r.id===item[key])
        if(related)content.replaceChildren(action(related.name,()=>leave(()=>ctx.open(fields[key][1],related.id)),'dir-arrow'))
        else content.textContent='Unassigned'
      }
      value.append(key==='notes'&&item.notes?.trim()?profileNote(item.notes):content)
      cells[key]=value
      const empty=!item[key]&&!destinations.includes(key)
      const row=element('div',empty?'rf-detail is-empty':'rf-detail',element('dt','',label),value)
      row.setAttribute('data-field',key)
      list.append(row)
    }
    block.append(list)
    body.append(block)
  }
  const contact=['phone','email','address','notes']
  if(id){
    if(editable)top.append(editPencil('Edit '+singular,startEdit))
    counter=action('View '+people.length.toLocaleString('en-CA')+' '+(people.length===1?'beneficiary':'beneficiaries'),
      ()=>leave(()=>ctx.showLinked(kind,id)),'dir-counter')
    counter.disabled=!people.length
    counter.append(symbol('right'))
    body.append(counter)
    if(isCity){
      factsBlock('Assignments',destinations)
    }
    factsBlock(isCity?'City details':'Contact',[...contact,'legacy_id'])
    if(!isCity){
      const title=element('div','rf-between',element('h3','','Assigned cities',element('span','area-count',String(cities.length))))
      if(editable&&data.cities.some(c=>!c.archived)){
        title.append(action('Manage cities',()=>openAssignments(ctx,{kind,record:item,onSaved:()=>{
          dismiss()
          ctx.open(kind,id)
        }}),'small dir-manage'))
      }
      const links=element('section','rf-block city-links',title)
      if(cities.length)links.append(cityTags(cities,cityId=>leave(()=>ctx.open('city',cityId))))
      else links.append(element('p','rf-empty','No cities assigned.'))
      if(editable){
        newCity=action('+ New city',()=>{
          const returnTo={kind,id,scrollTop:body.scrollTop||0,focus:'new-city'}
          leave(()=>ctx.open('city',null,{[def.ref]:id,returnTo}))
        },'small dir-add')
        links.append(newCity)
      }
      body.append(links)
    }
    if(canEdit&&(item.archived||(!people.length&&!cities.length)))
      actions.append(action(item.archived?'Restore':'Archive',changeState,item.archived?'small':'small danger'))
    actions.append(action('Close',()=>leave()))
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
