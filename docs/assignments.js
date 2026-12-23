import {fold} from './ledger.js?v=studio3'

const strokes={
  sponsorship:'M9 15l6-6M7 11l-2 2a4.2 4.2 0 0 0 6 6l2-2m4-4 2-2a4.2 4.2 0 0 0-6-6l-2 2',
  donor:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 4a4 4 0 0 1 0 7m1 4a5 5 0 0 1 4 5',
  beneficiary:'M20.8 5.5a5.4 5.4 0 0 0-8-.3l-.8.8-.8-.8A5.4 5.4 0 0 0 3 12.3L12 21l9-8.7a5.4 5.4 0 0 0-.2-6.8Z',
  donation:'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h15V8m1 4h-5a2 2 0 0 0 0 4h5Z',
  report:'M4 3v17h17M9 15v-5m5 5V5m5 10v-3',
  review:'M6 4H4v17h16V4h-2M9 3h6v4H9zM8 12h8m-8 4h5',
  city:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  manager:'M3 21v-2a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v2M14.5 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM17 11l2 2 4-5',
  partner:'M2 21h20M4 21V4l10-2v19m0-13h6v13M8 7h2M8 11h2M8 15h2m7-3h.3m-.3 4h.3',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
  close:'M6 6l12 12M18 6 6 18',plus:'M5 12h14M12 5v14',right:'m9 6 6 6-6 6',
  back:'M19 12H5m6-6-6 6 6 6',filter:'M3 6h6m4 0h8M3 17h10m4 0h4M9 4h4v4H9zm4 11h4v4h-4z',
  refresh:'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
  download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  check:'M4 12l5 5L20 6',menu:'M3 6h18M3 12h18M3 18h18'
}
export function symbol(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path=document.createElementNS(svg.namespaceURI,'path')
  for(const [attr,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
    'stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true,width:18,height:18}))
    svg.setAttribute(attr,value)
  path.setAttribute('d',strokes[name])
  svg.append(path)
  return svg
}
function node(tag,cls,...items){
  const e=document.createElement(tag)
  e.className=cls
  e.append(...items)
  return e
}
function button(label,cls,run){
  const b=node('button',cls,label)
  b.type='button'
  b.onclick=run
  return b
}
export function avatar(name,kind){
  const words=name.trim().split(/\s+/)
  const initials=(words[0].slice(0,1)+(words.length>1?words.at(-1).slice(0,1):'')).toUpperCase()
  const color=Array.from(name).reduce((a,c)=>a+c.codePointAt(0),0)%5
  const el=node('span','ws-avatar hue-'+color,['partner','city'].includes(kind)?symbol(kind):initials)
  el.setAttribute('aria-hidden','true')
  return el
}
export function cityTags(cities,open){
  const tags=node('div','city-tags')
  for(const city of cities)tags.append(button(city.name,'city-tag',()=>open(city.id)))
  return tags
}
const roles=['owner','admin','staff']
const keys={manager:'manager_id',partner:'local_organization_id'}
const plural=n=>n===1?'city':'cities'
const sortNames=(a,b)=>a.name.localeCompare(b.name,'en',{sensitivity:'base',numeric:true})

/* A contact edits its own set of cities. A table selection instead applies
   a patch to selected cities only. Omitted defaults stay unchanged. */
export function assignmentPlan(data,selected,patch={},kind=null,record=null){
  const key=keys[kind]
  const changes=[]
  for(const city of data.cities){
    if(city.archived)continue
    const picked=selected.has(city.id)
    const change={id:city.id,version:city.version}
    if(key){
      if(picked===(city[key]===record.id))continue
      change[key]=picked?record.id:null
    }else{
      if(!picked)continue
      for(const field of Object.values(keys)){
        if(Object.hasOwn(patch,field)&&patch[field]!==undefined&&patch[field]!== (city[field]??null))
          change[field]=patch[field]
      }
      if(Object.keys(change).length===2)continue
    }
    changes.push(change)
  }
  const byCity=new Map(changes.map(x=>[x.id,x]))
  let affected=0
  for(const person of data.beneficiaries){
    const change=byCity.get(person.city_id)
    if(change&&((person.manager_inherited&&Object.hasOwn(change,'manager_id'))||
      (person.local_organization_inherited&&Object.hasOwn(change,'local_organization_id'))))affected++
  }
  const payload={changes}
  if(key)Object.assign(payload,{target_kind:kind,target_id:record.id,target_version:record.version})
  return {payload,affected}
}

export function openAssignments(ctx,{kind,record,selected=[],onSaved}={}){
  const {data,org}=ctx
  if(!roles.includes(org.role)||record?.archived||kind&&!keys[kind])return
  const ref=keys[kind],fixed=!!ref
  const cities=data.cities.filter(c=>!c.archived).sort(sortNames)
  const chosen=new Set(fixed?cities.filter(c=>c[ref]===record.id).map(c=>c.id):selected)
  const cityById=new Map(cities.map(c=>[c.id,c]))
  const directory={manager_id:data.managers,local_organization_id:data.partners}
  const display=(key,id)=>directory[key].find(x=>x.id===id)?.name||'Unassigned'
  const counts=new Map()
  for(const b of data.beneficiaries)if(b.city_id)counts.set(b.city_id,(counts.get(b.city_id)||0)+1)
  const patch={}
  let busy=false,review=false,showSelected=false
  const modal=node('dialog','city-modal')
  modal.setAttribute('aria-labelledby','city-picker-title')
  const title=node('h2','','Assign cities')
  title.id='city-picker-title'
  const close=button(symbol('close'),'bare ac-close',dismiss)
  close.setAttribute('aria-label','Close city assignments')
  const lead=node('div','ac-lead',node('div','ac-badge',symbol('city')),
    node('div','',title,node('p','',fixed?record.name:chosen.size+' '+plural(chosen.size)+' selected')),close)
  const body=node('div','ac-body'),preview=node('div','ac-review')
  const note=node('div','ac-note')
  note.setAttribute('role','status')
  const error=node('div','rf-feedback')
  error.setAttribute('role','alert')
  const cancel=button('Cancel','',()=>review?mode(false):dismiss())
  const next=button('Review changes','primary',()=>review?save():mode(true))
  const footer=node('div','ac-bottom',error,note,node('div','ac-buttons',cancel,next))
  const shell=node('div','ac-shell',lead,body,preview,footer)
  modal.append(shell)
  function dismiss(){
    if(!busy){modal.close();modal.remove()}
  }
  modal.oncancel=e=>{e.preventDefault();if(!busy)review?mode(false):dismiss()}
  modal.onclose=()=>modal.remove()
  const getPlan=()=>assignmentPlan(data,chosen,patch,kind,record)
  function status(){
    const {payload,affected}=getPlan(),n=payload.changes.length
    note.textContent=n>500?'Select up to 500 changes at a time.':n?
      n+' '+plural(n)+' will change · '+affected+' '+(affected===1?'beneficiary':'beneficiaries')+' affected':
      fixed?'Select or clear cities to change the assignment.':!chosen.size?'No cities selected. Cancel to select cities.':Object.keys(patch).length?'These cities already have the selected defaults.':'Choose a default to update.'
    next.disabled=!n||n>500||busy
  }

  const search=node('input','')
  search.type='search'
  search.placeholder='Find a city or current assignment'
  search.setAttribute('aria-label','Search cities')
  const summary=button('','ac-segment',()=>{showSelected=!showSelected;draw()})
  const selectAll=node('input','ac-check')
  selectAll.type='checkbox'
  selectAll.setAttribute('aria-label','Select all matching cities')
  const page=node('div','ac-list')
  const total=node('span','')
  const clear=button('Clear all','ac-link',()=>{chosen.clear();showSelected=false;draw()})
  const update=()=>{
    summary.textContent=chosen.size+' selected'
    summary.setAttribute('aria-pressed',String(showSelected))
    const count=visible.filter(city=>chosen.has(city.id)).length
    selectAll.indeterminate=count>0&&count<visible.length
    selectAll.checked=!!visible.length&&count===visible.length
    selectAll.disabled=!visible.length
    clear.disabled=!chosen.size
    clear.setAttribute('aria-label','Clear all '+chosen.size+' selected cities including hidden cities')
    total.textContent='All shown ('+visible.length+')'
    status()
  }
  let visible=[]
  function draw(){
    const words=fold(search.value).trim().split(/\s+/)
    visible=cities.filter(c=>{
      if(showSelected&&!chosen.has(c.id))return false
      const value=fold(c.name+' '+display(ref,c[ref]))
      return words.every(word=>value.includes(word))
    })
    page.replaceChildren()
    for(const city of visible){
      const box=node('input','ac-check')
      box.type='checkbox'
      box.checked=chosen.has(city.id)
      box.onchange=()=>{
        if(box.checked)chosen.add(city.id)
        else chosen.delete(city.id)
        if(showSelected&&!box.checked)draw()
        else update()
      }
      const label=node('label','ac-option',box,node('span','',node('strong','',city.name),
        node('small','',display(ref,city[ref]))),node('span','ac-population',(counts.get(city.id)||0)+(counts.get(city.id)===1?' beneficiary':' beneficiaries')))
      label.lastElementChild.title='Linked beneficiaries'
      page.append(label)
    }
    if(!visible.length)page.append(node('p','ac-empty',showSelected&&!chosen.size?'No cities selected.':'No matching cities.'))
    update()
  }
  if(fixed){
    search.oninput=draw
    selectAll.onchange=()=>{
      for(const city of visible)if(selectAll.checked)chosen.add(city.id);else chosen.delete(city.id)
      draw()
    }
    body.append(node('div','ac-search-line',node('div','ac-search',symbol('search'),search),summary),
      node('div','ac-list-tools',node('label','',selectAll,total),clear),page)
    draw()
  }else{
    const list=node('div','ac-selected')
    for(const id of chosen){
      const city=cityById.get(id)
      if(!city)continue
      const chip=button(city.name,'ac-chip',()=>{
        chosen.delete(id)
        chip.remove()
        lead.children[1].lastElementChild.textContent=chosen.size+' '+plural(chosen.size)+' selected'
        status()
      })
      chip.append(symbol('close'))
      chip.setAttribute('aria-label','Remove '+city.name+' from selection')
      list.append(chip)
    }
    body.append(list)
    for(const [key,rows] of Object.entries(directory)){
      const label=key==='manager_id'?'Manager':'Local organization'
      const select=node('select','')
      select.add(new Option('Keep current assignments',''))
      for(const item of rows.filter(x=>!x.archived).sort(sortNames))select.add(new Option(item.name,item.id))
      select.add(new Option('Remove '+label.toLowerCase(),'clear'))
      select.onchange=()=>{
        if(select.value)patch[key]=select.value==='clear'?null:select.value
        else delete patch[key]
        status()
      }
      select.setAttribute('aria-label',label)
      body.append(node('label','ac-target',label,select))
    }
  }
  function mode(value){
    review=value
    body.hidden=review
    preview.hidden=!review
    error.textContent=''
    title.textContent=review?'Review assignments':'Assign cities'
    next.textContent=review?'Save changes':'Review changes'
    cancel.textContent=review?'Back':'Cancel'
    if(review){
      preview.replaceChildren(node('p','ac-copy','Only beneficiaries using city defaults will follow these changes. Individual assignments stay in place.'))
      for(const change of getPlan().payload.changes){
        const city=cityById.get(change.id)
        const row=node('div','ac-change',node('strong','',city.name))
        for(const field of Object.values(keys))if(Object.hasOwn(change,field)){
          row.append(node('div','ac-diff',node('small','',field==='manager_id'?'Manager':'Local organization'),
            node('span','',display(field,city[field]),' → ',node('b','',display(field,change[field])))))
        }
        preview.append(row)
      }
      preview.scrollTop=0
      cancel.focus()
    }
    status()
  }
  async function save(){
    if(busy||!review)return
    const {payload}=getPlan()
    if(!payload.changes.length||payload.changes.length>500)return
    busy=shell.inert=true
    next.textContent='Saving…'
    try{
      await ctx.save('assignments',payload)
      busy=false
      dismiss()
      onSaved?.()
    }catch(e){
      error.textContent=e.message||'Could not save the city assignments.'
      next.textContent='Save changes'
      busy=shell.inert=false
    }
  }
  mode(false)
  document.body.append(modal)
  modal.showModal()
  if(fixed)search.focus()
  else body.querySelector('select').focus()
}
