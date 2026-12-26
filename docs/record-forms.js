import {icon} from './icons.js?v=financial1'
import {ageAt,ageLimits,cycleLabel,enrollmentReview,phase,settlement} from './ledger.js?v=financial1'

/* Organization-scoped records. A drawer receives a snapshot and writes only
   through the parent workspace, which owns the active session and refresh. */
const programNames={orphan:'Orphan',family:'Family',student:'Student'}
export const contractLabels={open:'Open-ended',later:'Active',upcoming:'Upcoming',current:'Ends this cycle',
  next:'Ends next cycle',year:'Ends within 12 months',history:'Expired',expired:'Expired · Still sponsored',missing:'No contract'}
export const contractFlags={current:'orange',next:'amber',year:'blue',history:'red',expired:'red',missing:'amber'}
export function contractBand(r){
  if(r.contract==='Upcoming')return 'upcoming'
  if(r.expiry==='expired'&&!r.contractSponsored)return 'history'
  return r.expiry
}
const tableNames={donor:'donors',beneficiary:'beneficiaries',sponsorship:'sponsorships',donation:'donations',payment:'donations',promote:'beneficiaries'}
const names={donor:'Donor',beneficiary:'Beneficiary',sponsorship:'Sponsorship',donation:'One-time donation',payment:'Sponsorship payment',promote:'Student enrollment'}
const dateFormat=new Intl.DateTimeFormat('en-CA',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const dateText=value=>value?dateFormat.format(new Date(value+'T00:00:00Z')):'Open-ended'
const spanText=row=>dateText(row.start_on)+' – '+dateText(row.end_on)
const ordered=(rows,key)=>[...rows].sort((a,b)=>(b[key]||'').localeCompare(a[key]||''))
const total=(rows,key='amount_minor')=>rows.reduce((n,r)=>n+Number(r[key]),0)
const balance=p=>Number(p.amount_minor)-Number(p.allocated_minor)
const flatten=value=>String(value??'').toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d')
const pad=n=>String(n).padStart(2,'0')
const asDate=d=>d.toISOString().slice(0,10)
const moveDays=(date,n)=>asDate(new Date(Date.parse(date+'T00:00:00Z')+86400000*n))
const humanAmount=n=>n==null?'':Math.floor(Number(n)/100)+'.'+pad(Number(n)%100)
const together=(...items)=>items.filter(x=>x!=null && x!=='').join(' · ')
let serial=0

function node(tag,cls='',...items){
  const el=document.createElement(tag)
  if(cls)el.className=cls
  el.append(...items.filter(x=>x!=null && x!==false))
  return el
}
function btn(label,onclick,cls='small'){
  const el=node('button',cls,label)
  el.type='button'
  el.onclick=onclick
  return el
}
function invalid(input,text){
  input.focus()
  input.setCustomValidity(text)
  input.reportValidity()
  input.addEventListener('input',()=>input.setCustomValidity(''),{once:true})
  throw Error(text)
}
function asMinor(input){
  const value=input.value.trim().replace(',','.')
  if(!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value))invalid(input,'Enter an amount with up to two decimal places.')
  const [units,part='']=value.split('.')
  const minor=Number(units+part.padEnd(2,'0'))
  if(!Number.isSafeInteger(minor)||minor<1||minor>999999999999999)invalid(input,'Enter a positive amount in the supported range.')
  return minor
}
function control(label,input,hint=''){
  input.id='rf-field-'+(++serial)
  const title=node('label','',label)
  title.htmlFor=input.id
  if(input.required)title.append(node('span','rf-required',' *'))
  const wrap=node('div','rf-field',title,input)
  if(hint){
    const desc=node('small','rf-hint',hint)
    desc.id=input.id+'-hint'
    input.setAttribute('aria-describedby',desc.id)
    wrap.append(desc)
  }
  input.rfWrap=wrap
  return input
}
function field(label,value='',type='text',attrs={},hint=''){
  const input=node(type==='textarea'?'textarea':'input')
  if(type!=='textarea')input.type=type
  input.autocomplete='off'
  Object.assign(input,attrs)
  input.value=value??''
  return control(label,input,hint)
}
function choice(label,options,value,required=true){
  const input=node('select')
  for(const [key,text] of options)input.add(new Option(text,key))
  if(value!=null)input.value=value
  input.required=required
  return control(label,input)
}
function amount(label,value){
  return field(label,humanAmount(value),'text',{inputMode:'decimal',placeholder:'0.00',maxLength:18,required:true})
}
function pair(...inputs){return node('div','rf-pair',...inputs.map(x=>x.rfWrap))}
function block(title,...items){
  return node('section','rf-block',node('h3','',title),...items.map(x=>x?.rfWrap||x))
}
function sectionTitle(title,action){
  return node('div','rf-between',node('h3','',title),action)
}
function coverageDates(r){
  function date(value){
    const part=node(value?'time':'span','',dateText(value))
    if(value)part.setAttribute('datetime',value)
    return part
  }
  return node('span','rf-coverage',date(r.start_on),node('span','rf-range-separator',' – '),date(r.end_on))
}
function facts(pairs){
  const dl=node('dl','rf-facts')
  for(const [label,text] of pairs)if(text!=null && text!=='')
    dl.append(node('div','',node('dt','',label),node('dd','',text)))
  return dl
}
function row(title,sub,value,open){
  const body=node('span','rf-row-label',node('strong','',title),sub?node('small','',sub):null)
  const el=open?btn('',open,'rf-row'):node('div','rf-row')
  el.append(body)
  if(value!=null && value!=='')el.append(node('span','rf-row-value',value))
  if(open)el.append(icon('next'))
  return el
}
function paymentBalance(pledge,due,money){
  const amount=Number(pledge.amount_minor)
  const label=amount?settlement(amount,Number(pledge.allocated_minor)):'No pledge'
  const flag=label==='Partial'?' flag-amber':label==='Unpaid'?' flag-red':''
  return node('span','rf-balance row-status'+flag,money(due),node('small','',label))
}
function timeline(title,rows,build,empty,action){
  const header=sectionTitle(title,action)
  if(rows.length)header.firstElementChild.append(node('span','rf-count',rows.length.toLocaleString('en-CA')))
  const section=node('section','rf-block rf-history',header)
  let count=0
  const more=btn('Show more',load,'small rf-more')
  function load(){
    more.remove()
    const end=Math.min(count+16,rows.length)
    while(count<end)section.append(build(rows[count++]))
    if(count<rows.length)section.append(more)
  }
  if(rows.length)load()
  else section.append(node('p','rf-empty',empty))
  return section
}

/* Restrict results to a small, keyboard-navigable slice. Names may repeat,
   so only a chosen record ID can be submitted. */
function picker(label,options,id,onPick=()=>{},required=true){
  const input=field(label,'','search',{required,placeholder:'Search by name or ID',spellcheck:false})
  const list=node('div','rf-options'), desc=node('small','rf-hint')
  list.id=input.id+'-options'
  desc.id=input.id+'-choice'
  list.setAttribute('role','listbox')
  for(const [key,val] of Object.entries({role:'combobox','aria-autocomplete':'list','aria-expanded':'false','aria-controls':list.id,'aria-describedby':desc.id}))input.setAttribute(key,val)
  list.hidden=true
  const fieldBox=node('div','rf-combo',icon('search'),input,list)
  input.rfWrap.append(fieldBox,desc)
  let selected=options.find(x=>x.id===id), active=-1, matches=[]
  function close(){
    list.hidden=true
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
    active=-1
  }
  function choose(item,notify){
    selected=item
    input.value=item?.label||''
    desc.textContent=item?.detail||''
    input.setCustomValidity('')
    close()
    if(notify){
      input.rfWrap.dispatchEvent(new Event('change',{bubbles:true}))
      onPick(item?.id)
    }
  }
  function highlight(index){
    if(!matches.length)return
    if(active>=0)list.children[active].setAttribute('aria-selected','false')
    active=(index+matches.length)%matches.length
    const el=list.children[active]
    input.setAttribute('aria-activedescendant',el.id)
    el.setAttribute('aria-selected','true')
    el.scrollIntoView({block:'nearest'})
  }
  function display(){
    const terms=selected?[]:flatten(input.value).trim().split(/\s+/).filter(Boolean)
    matches=[]
    for(const item of options){
      if(terms.every(term=>item.search.includes(term)))matches.push(item)
      if(matches.length===40)break
    }
    list.replaceChildren()
    active=-1
    input.removeAttribute('aria-activedescendant')
    for(const [i,item] of matches.entries()){
      const option=node('div','rf-option',node('strong','',item.label),node('small','',item.detail))
      option.id=list.id+'-'+i
      option.setAttribute('role','option')
      option.setAttribute('aria-selected','false')
      option.onmousedown=e=>e.preventDefault()
      option.onclick=()=>choose(item,true)
      list.append(option)
    }
    if(!matches.length)list.append(node('div','rf-option-empty',options.length?'No match. Try another name or ID.':'No records available.'))
    list.hidden=false
    list.scrollTop=0
    input.setAttribute('aria-expanded','true')
    const bounds=input.getBoundingClientRect()
    list.classList.toggle('rf-up',bounds.bottom>window.innerHeight-320 && bounds.top>315)
  }
  input.oninput=()=>{
    const hadValue=!!selected
    selected=null
    input.setCustomValidity('')
    desc.textContent=''
    if(hadValue)onPick(null)
    display()
  }
  input.onclick=()=>{if(list.hidden){display();input.select()}}
  input.onfocus=()=>input.select()
  input.onblur=()=>setTimeout(()=>{if(document.activeElement!==input)close()},150)
  input.onkeydown=e=>{
    if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();close()}
    else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault()
      if(list.hidden)display()
      highlight(active<0?(e.key==='ArrowDown'?0:matches.length-1):active+(e.key==='ArrowDown'?1:-1))
    }else if(e.key==='Enter'&&!list.hidden){
      e.preventDefault()
      if(active>=0||matches.length===1)choose(matches[Math.max(active,0)],true)
      else if(matches.length)highlight(0)
    }else if(e.key==='Tab')close()
  }
  choose(selected,false)
  input.key=()=>selected?.id
  input.selectedID=()=>{
    if(!required&&!input.value.trim()&&!selected)return null
    if(!selected||input.value!==selected.label)invalid(input,'Select a record from the search results.')
    return selected.id
  }
  return input
}

function contractDates(start,end,{subject='Contract',requiredEnd=false}={}){
  const from=field(subject+' start date',start,'date',{required:true})
  const to=field(subject+' end date',end,'date',{required:requiredEnd})
  const sync=()=>to.min=from.value
  from.oninput=sync
  sync()
  return {from,to,view:pair(from,to),read(){
    if(to.value && to.value<from.value)invalid(to,subject+' end date must be on or after the start date.')
    return {start_on:from.value,end_on:to.value||null}
  }}
}
function applicableCycles(cycles,date){
  const year=Number(date.slice(0,4)), result=[]
  for(const y of [year-1,year,year+1])for(const c of cycles){
    const start=y+'-'+pad(c.start_month)+'-'+pad(c.start_day)
    const suffix=pad(c.end_month)+'-'+pad(c.end_day)
    const end=(suffix<start.slice(5)?y+1:y)+'-'+suffix
    if(end>=date && asDate(new Date(start+'T00:00:00Z'))===start && asDate(new Date(end+'T00:00:00Z'))===end)
      result.push({start_on:start,end_on:end})
  }
  return ordered(result,'start_on').reverse()
}
function ageNotice(person,program,asOf){
  const age=ageAt(person?.dob,asOf)
  const boundary=ageLimits[program]
  if(!boundary||age==null||age<boundary-1)return null
  return node('p','rf-caution','Age '+age+' on '+dateText(asOf)+'. Review '+program+' program eligibility before continuing.')
}

function context(ctx){
  const {data:d,org,today,money}=ctx
  const index=key=>new Map((d[key]||[]).map(item=>[item.id,item]))
  const donor=index('donors'),ward=index('beneficiaries'),contract=index('enrollments'),sponsor=index('sponsorships')
  const pledge=index('pledges'),gift=index('donations'),campaign=index('campaigns')
  const canEdit=['owner','admin','staff'].includes(org.role)
  const canPay=['owner','admin','treasurer'].includes(org.role)
  const contractsFor=id=>ordered(d.enrollments.filter(e=>e.beneficiary_id===id),'start_on')
  const commitments=s=>d.pledges.filter(p=>p.sponsorship_id===s.id)
    .sort((a,b)=>Number(b.donor_id===s.primary_donor_id)-Number(a.donor_id===s.primary_donor_id))
  const pickOption=(id,label,detail,search)=>({id,label,detail:detail||id.slice(-8),search:flatten(together(label,detail,id,search))})
  const sortOptions=rows=>rows.sort((a,b)=>a.label.localeCompare(b.label))
  let donors
  const donorOptions=()=>donors??=sortOptions(d.donors.map(r=>pickOption(r.id,r.display_name,
    together(r.legacy_id,r.city,r.email||r.phone||r.company),together(r.qbid,r.company,r.phone))))
  const programOptions=(enrollments=d.enrollments)=>sortOptions(enrollments.map(e=>{
    const w=ward.get(e.beneficiary_id)
    return pickOption(e.id,w.display_name,together(programNames[e.program],e.legacy_id,w.city,spanText(e)),w.manager)
  }))
  return {...ctx,d,today,money,donor,ward,contract,sponsor,pledge,gift,campaign,canEdit,canPay,contractsFor,commitments,donorOptions,programOptions}
}

export function confirmDiscard(next){
  const question=node('dialog','rf-question')
  question.setAttribute('aria-label','Discard unsaved changes?')
  question.append(node('h3','','Discard unsaved changes?'),
    node('p','','Your changes to this record have not been saved.'),
    node('div','rf-actions',btn('Keep editing',()=>question.close(),'cancel'),btn('Discard changes',()=>{question.close();next()},'danger')))
  question.onclose=()=>question.remove()
  document.body.append(question)
  question.showModal()
}

/* A linked drawer remembers only its route and display state. Restoring
   through the workspace always reads the latest records after a save. */
export function drawerTrail(ctx,kind,id,options,body){
  const view={...options.view}
  const parent=options.returnTo
  function position(){
    const state={scrollTop:body.scrollTop||0}
    if(parent)state.returnTo=parent
    if(Object.keys(view).length)state.view=view
    if(options.enrollment_id)state.enrollment_id=options.enrollment_id
    return state
  }
  function follow(target,key,defaults,focus){
    const returnTo=id?{kind,id,...position()}:parent
    if(focus&&id)returnTo.focus=focus
    return ()=>ctx.open(target,key,returnTo?{...defaults,returnTo}:defaults)
  }
  const back=parent?()=>{
    const {kind,id,...state}=parent
    ctx.open(kind,id,state)
  }:null
  function control(run,label){
    const button=btn('',run,parent?'rf-back':'bare rf-close')
    if(parent){
      button.append(icon('back'),'Back')
      button.title='Back to '+(names[parent.kind]||{city:'City',partner:'Local organization',manager:'Manager'}[parent.kind]||'previous record')
      button.setAttribute('aria-label',button.title)
    }else{
      button.append(icon('close'))
      button.setAttribute('aria-label',label)
    }
    return button
  }
  return {view,position,follow,back,control}
}

function openSheet(ctx,type,title,mode,viewId,defaults){
  const dialog=node('dialog','rf-sheet')
  const body=node('div','rf-body'), feedback=node('div','rf-feedback')
  const trail=drawerTrail(ctx,type,viewId,defaults,body)
  const close=trail.control(cancelOrClose,'Close record')
  const heading=node('h2','',title)
  heading.id='rf-title-'+(++serial)
  heading.tabIndex=-1
  dialog.setAttribute('aria-labelledby',heading.id)
  feedback.setAttribute('role','alert')
  const actions=node('div','rf-actions')
  const headline=node('div','rf-headline',heading)
  const headingArea=node('div','rf-head-content',node('div','rf-type',icon(type),mode),headline)
  const head=node('div','rf-head',headingArea,close)
  const form=node('form','rf-shell',head,feedback,body,node('div','rf-bottom',actions))
  form.autocomplete='off'
  form.method='post'
  form.onsubmit=e=>e.preventDefault()
  dialog.append(form)
  let dirty=false, busy=false, cancelCurrent=null
  function dismiss(){
    dialog.close()
    dialog.remove()
  }
  function leave(then){protect(()=>{dismiss();then?.()})}
  function protect(next){
    if(busy)return
    if(!dirty)return next()
    confirmDiscard(next)
  }
  function cancelOrClose(){
    if(busy)return
    if(cancelCurrent)cancelCurrent()
    else leave(trail.back)
  }
  dialog.oncancel=e=>{e.preventDefault();cancelOrClose()}
  dialog.onclick=e=>{
    if(e.target!==dialog)return
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)cancelOrClose()
  }
  dialog.onclose=()=>dialog.remove()
  function dirtyForm(){
    if(!cancelCurrent)return
    dirty=true
    feedback.textContent=''
  }
  form.oninput=dirtyForm
  form.onchange=dirtyForm
  function go(...args){leave(trail.follow(...args))}
  function buttonFor(label,t,id,options,cls='small'){
    return btn(label,()=>go(t,id,options),cls)
  }
  function inline(trigger,build,id){
    if(busy||cancelCurrent)return
    const prior=trail.position()
    const slots=editSlots()
    const editor=build(slots)
    body.scrollTop=0
    slots.replace(actions)
    function clear(){
      if(busy)return
      slots.restore()
      form.className='rf-shell'
      head.replaceChildren(headingArea,close)
      cancelCurrent=null
      feedback.textContent=''
      dirty=false
      form.onsubmit=e=>e.preventDefault()
      body.scrollTop=prior.scrollTop
      trigger.focus({preventScroll:true})
    }
    bind('Save',editor.read,null,null,{clear,reopen:()=>ctx.open(type,id,{...prior,...editor.options()})})
    editor.focus.focus({preventScroll:true})
  }
  function bind(label,read,review,back,editor){
    const cancel=btn('Cancel',null,'cancel')
    const submit=node('button','primary',review?'Review':label)
    submit.type='submit'
    form.className='rf-shell rf-editing'
    head.replaceChildren(headingArea,node('div','rf-actions',cancel,submit))
    const resume=trail.back||back
    const screen=review?node('div','rf-review'):null
    if(screen){
      screen.hidden=true
      body.after(screen)
      /* The second click of a double-click on Review must not save the draft. */
      submit.onclick=e=>{if(reviewed&&e.detail>1)e.preventDefault()}
    }
    let lastRequest='',key,editScroll=0,reviewed=null
    function edit(){
      reviewed=null
      screen.hidden=true
      body.hidden=false
      heading.textContent=title
      submit.textContent='Review'
      cancel.textContent='Cancel'
      feedback.textContent=''
      body.scrollTop=editScroll
      heading.focus({preventScroll:true})
    }
    cancelCurrent=()=>editor?protect(editor.clear):reviewed?edit():leave(resume)
    cancel.onclick=cancelOrClose
    form.onsubmit=async e=>{
      e.preventDefault()
      if(busy)return
      feedback.textContent=''
      try{
        const payload=reviewed||read()
        if(review&&!reviewed){
          editScroll=body.scrollTop
          screen.replaceChildren(review(payload))
          screen.hidden=false
          screen.scrollTop=0
          body.hidden=true
          reviewed=payload
          heading.textContent='Review '+type
          submit.textContent=label
          cancel.textContent='Edit '+type
          heading.focus({preventScroll:true})
          return
        }
        const request=JSON.stringify(payload)
        if(request!==lastRequest){
          key=crypto.randomUUID()
          lastRequest=request
        }
        busy=true
        form.setAttribute('aria-busy','true')
        body.inert=headline.inert=true
        close.disabled=submit.disabled=cancel.disabled=true
        submit.textContent='Saving…'
        await ctx.save(type==='payment'?'donation':type,{...payload,idempotency_key:key})
        dirty=false
        dismiss()
        if(editor)editor.reopen()
        else resume?.()
      }catch(error){
        feedback.textContent=error?.message||'Unable to save. Check the record and try again.'
      }finally{
        if(busy){
          busy=false
          body.inert=headline.inert=false
          form.removeAttribute('aria-busy')
          close.disabled=submit.disabled=cancel.disabled=false
          submit.textContent=label
        }
      }
    }
  }
  function present(){
    document.body.append(dialog)
    dialog.showModal()
    heading.focus({preventScroll:true})
    body.scrollTop=defaults.scrollTop||0
  }
  return {body,headline,actions,bind,inline,present,go,buttonFor,cancelOrClose,headingArea,view:trail.view,linked:!!trail.back}
}

/* Keep the original nodes, event handlers and scroll position on Cancel. */
export function editSlots(){
  const undo=[]
  function replace(target,...items){
    const prior=Array.from(target.childNodes)
    undo.push(()=>target.replaceChildren(...prior))
    target.replaceChildren(...items)
  }
  function name(target,input,label){
    const title=target.firstElementChild
    title.hidden=true
    input.setAttribute('aria-label',label)
    replace(target,title,node('div','rf-field rf-edit-name',input))
    undo.push(()=>{title.hidden=false})
  }
  function value(target,input,label){
    input.setAttribute('aria-label',label)
    replace(target,node('div','rf-field rf-edit-value',input))
  }
  return {replace,name,value,restore:()=>undo.reverse().forEach(run=>run())}
}

function sectionPencil(label,run){
  const pencil=btn(icon('edit'),run,'rf-pencil')
  pencil.title='Edit '+label
  pencil.setAttribute('aria-label',pencil.title)
  return pencil
}

/* Keep history within reach when an imported note spans several pages.
   Only the displayed copy is shortened. The editor always uses the original. */
export function profileNote(text,view={}){
  if(!text?.trim())return null
  const lines=text.split(/\r\n?|\n/)
  const copy=node('div','rf-note-copy',text)
  const first=Array.from(lines.slice(0,4).join('\n'))
  if(lines.length<=4&&first.length<=260)return copy
  const short=first.slice(0,260).join('').trimEnd()+'…'
  copy.id='rf-note-'+(++serial)
  let expanded=!!view.note
  const toggle=btn('Read full note',()=>{
    view.note=expanded=!expanded
    render()
    if(expanded)copy.scrollIntoView?.({block:'start'})
    else toggle.scrollIntoView?.({block:'nearest'})
  },'rf-note-toggle')
  toggle.setAttribute('aria-controls',copy.id)
  function render(){
    copy.textContent=expanded?text:short
    toggle.textContent=expanded?'Show less':'Read full note'
    toggle.setAttribute('aria-expanded',String(expanded))
  }
  render()
  return node('div','rf-long-note',copy,toggle)
}

function directoryLink(c,s,r,[key,label,table,target]){
  const id=r[key+'_id'], linked=c.d[table]?.find(x=>x.id===id)
  return linked?btn(linked.name,()=>s.go(target,id),'rf-related'):r[key]
}

function profileFields(c,s,type,r,review,ageInHeader=false){
  const donor=type==='donor'
  const family=!donor&&r.kind==='family'
  const dl=node('dl','rf-facts rf-contact')
  const details=[]
  function detail(key,label,value=r[key]){
    const empty=value==null||value===''
    const slot=node('dd','rf-detail-value',value)
    const title=node('dt','',label)
    const entry=node('div',empty?'rf-detail is-empty':'rf-detail',title,slot)
    entry.setAttribute('data-field',key)
    dl.append(entry)
    details.push({key,label,slot,empty,entry})
  }
  if(donor){
    detail('company','Company')
    detail('legacy_id','Donor ID')
    detail('qbid','QuickBooks ID')
  }else if(family){
    detail('responsible_party','Responsible party')
    detail('responsible_relationship','Relationship')
  }else detail('dob','Date of birth',r.dob?together(dateText(r.dob),
    !ageInHeader&&review?.age!=null?'Age '+review.age:null):null)
  if(!donor&&!family)detail('city','City',directoryLink(c,s,r,directoryKeys[0]))
  detail('phone','Phone')
  detail('email','Email')
  if(donor)detail('city','City')
  detail('address','Address')
  if(family)detail('city','City',directoryLink(c,s,r,directoryKeys[0]))
  if(!donor&&!family&&(review?.program==='student'||r.occupation||r.affiliation)){
    detail('occupation','Occupation')
    detail('affiliation','Affiliation')
  }
  detail('notes','Notes',profileNote(r.notes,s.view))
  const title='Contact'
  const section=node('section','rf-block rf-details')
  const header=sectionTitle(title)
  section.append(header,dl)
  if(details.every(({empty})=>empty))section.append(node('p','rf-empty','No contact details recorded.'))
  s.body.append(section)

  function edit(slots){
    const focus=textField(r.kind==='family'?'Family name':'Display name',r.display_name,255,true)
    const directory=donor?null:directoryFields(c,r)
    const city=directory?.inputs.city
    const original=city?.value
    const fields=details.filter(({key})=>key!=='legacy_id'&&!directory?.inputs[key])
    slots.replace(s.body,section)
    slots.replace(section,sectionTitle(title),focus.rfWrap,dl)
    if(city){
      const entry=details.find(d=>d.key==='city')
      slots.value(entry.slot,city,entry.label)
      const hint=node('small','rf-hint')
      hint.hidden=true
      hint.id='rf-move-'+(++serial)
      city.setAttribute('aria-describedby',hint.id)
      const applyCity=city.onchange
      city.onchange=()=>{
        applyCity()
        const target=directory.read()
        const updates=directoryKeys.slice(1).filter(([key])=>(target[key]??null)!==(r[key]??null)||(!target[key]&&r[key+'_id']))
        hint.hidden=city.value===original||!updates.length
        hint.textContent=updates.map(([key,label])=>label+' → '+(target[key]||'Unassigned')).join(' · ')
      }
      entry.slot.append(hint)
    }
    const inputs={display_name:focus}
    for(const {key,label,slot} of fields){
      const kind={email:r.email?'text':'email',phone:'tel',address:'textarea',notes:'textarea',dob:'date'}[key]||'text'
      const limit={phone:100,email:320,address:1000,notes:8000}[key]||255
      const attrs=kind==='date'?{max:c.today}:{maxLength:limit}
      if(kind==='textarea')attrs.rows=key==='notes'?3:2
      if(key==='email')attrs.inputMode='email'
      const input=field(label,r[key],kind,attrs)
      inputs[key]=input
      slots.value(slot,input,label)
    }
    function read(){
      if(!focus.value.trim())invalid(focus,'Enter a name.')
      const values={...versionOf(r),...fieldsOf(inputs)}
      if(donor)return values
      const move=city.value!==original
      const destination=move?directory.read():null
      return {...values,section:'contact',kind:r.kind,...(move?{
        city_id:destination.city_id,city:destination.city,manager_id:null,local_organization_id:null
      }:{})}
    }
    return {focus,read,options:()=>({})}
  }
  if(c.canEdit){
    s.editProfile=()=>s.inline(pencil,edit,r.id)
    const pencil=sectionPencil('contact information',s.editProfile)
    header.append(pencil)
  }
}

/* Family information follows the person. Education follows a specific
   enrollment so a promotion does not change an earlier school record. */
function programDetails(c,s,record,active){
  const program=active?.program||record.legacy_program
  const family=record.kind==='family',student=program==='student'
  const relative=[
    ['contact_name',family?'Other contact':student?'Emergency contact':'Responsible party'],
    ['contact_relationship','Relationship'],['contact_phone','Phone','tel'],['contact_email','Email','email']
  ]
  const household=[['adults','Adults','count'],['children','Children','count']]
  const parents=[['mother','Mother'],['father','Father']]
  const study=student?
    [['school','School / university'],['field_of_study','Field of study'],['study_year','Graduation year','year'],['gpa','GPA','grade']]:
    [['school','School'],['study_year','School year','year']]
  function yearOptions(){
    if(!student)return [
      ...Array.from({length:8},(_,i)=>'Grade '+(i+1)),
      ...Array.from({length:4},(_,i)=>'Secondary year '+(i+1))
    ]
    const year=Number(c.today.slice(0,4))
    const first=Math.min(year-5,Number(active.start_on?.slice(0,4))||year)
    return Array.from({length:year+11-first},(_,i)=>String(first+i))
  }
  function group(key,title,rows){
    const source=key==='education'?active:record
    const header=sectionTitle(title)
    const section=node('section','rf-block rf-program rf-'+key,header)
    function fact([id,label]){
      const value=source[id]
      const secondary=id==='contact_relationship'?source.guardian_role:source[id+'_status']
      const missing=value==null||value===''
      const display=node('dd',missing?'rf-missing':'',missing?'Not recorded':String(value))
      if(secondary)display.append(node('span','rf-secondary',secondary))
      const entry=node('div','rf-detail',node('dt','',label),display)
      entry.setAttribute('data-field',id)
      return entry
    }
    const hasData=rows.flat().some(([id])=>source[id]!=null||source[id+'_status'])||
      (key==='kin'&&source.guardian_role)
    if(key==='kin'&&!hasData)section.append(node('p','rf-empty',student?
      'No family or emergency contact recorded.':'No family or guardian recorded.'))
    else for(const row of rows)section.append(node('dl','rf-facts rf-contact',...row.map(fact)))
    s.body.append(section)
    if(!c.canEdit)return
    const pencil=sectionPencil(title.toLowerCase(),()=>s.inline(pencil,edit,record.id))
    header.append(pencil)
    function edit(slots){
      const inputs={}
      function input([id,label,type]){
        const value=source[id]??''
        const attrs=type==='count'?{min:0,max:2147483647,step:1}:type==='grade'?
          {min:0,max:9999.99,step:.01}:{maxLength:type==='tel'?100:type==='email'?320:255}
        const kind=type==='count'||type==='grade'?'number':type||'text'
        let el
        if(type==='status'||type==='year'){
          const options=type==='status'?['Alive','Deceased','Unknown']:yearOptions()
          /* Preserve earlier free-text education values when editing another field. */
          if(type==='year'&&value&&!options.includes(value))options.push(value)
          el=choice(label,[['','Not specified'],...options.map(option=>[option,option])],value,false)
        }else el=field(label,String(value),kind,attrs)
        inputs[id]=el
        return el
      }
      const body=[sectionTitle(title)]
      for(const row of rows){
        for(let i=0;i<row.length;i+=2)body.push(pair(...row.slice(i,i+2).map(input)))
        if(row===relative&&!family&&(!student||record.guardian_role))body.push(input(['guardian_role','Guardian role']).rfWrap)
        if(row===parents)body.push(pair(input(['mother_status','Mother’s status','status']),input(['father_status','Father’s status','status'])))
      }
      slots.replace(s.body,section)
      slots.replace(section,...body)
      function read(){
        const values=fieldsOf(inputs)
        for(const id of ['adults','children','gpa'])if(values[id]!=null)values[id]=Number(values[id])
        return {...versionOf(record),kind:record.kind,section:key,
          ...(key==='education'?{enrollment_id:active.id}:{}),...values}
      }
      return {focus:Object.values(inputs)[0],read,options:()=>({})}
    }
  }
  if(family)return group('household','Household',[household,relative])
  if(active&&student)group('education','Education',[study])
  group('kin',student?'Family & emergency contact':'Family & guardianship',[relative,parents])
  if(active&&program==='orphan')group('education','Education',[study])
}

/* Canvas encoders can include an ICC profile even for an sRGB canvas.
   Remove optional application and comment segments from this freshly
   encoded thumbnail before measuring it. Do not touch the scan data. */
export function portraitJpeg(encoded){
  const bytes=atob(encoded)
  const byte=i=>bytes.charCodeAt(i)
  let out=bytes.slice(0,2)
  if(byte(0)===255&&byte(1)===216)for(let pos=2;pos+4<bytes.length;){
    if(byte(pos)!==255)break
    const marker=byte(pos+1)
    if(marker===218)return btoa(out+bytes.slice(pos))
    const size=byte(pos+2)*256+byte(pos+3)
    if(size<2||pos+size+2>=bytes.length)break
    if((marker<224||marker>239)&&marker!==254)out+=bytes.slice(pos,pos+2+size)
    pos+=size+2
  }
  throw Error('Unable to prepare this photo. Choose another image.')
}

/* A drawer fetches only its own portrait. Always re-encode selected files
   locally so the original image and camera metadata stay on the device. */
function profilePhoto(c,s,r){
  const initials=r.display_name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase()
  const badge=node('span','rf-portrait',initials)
  const photo=c.canEdit?btn(badge,()=>s.inline(photo,edit,r.id),'rf-avatar'):node('div','rf-avatar',badge)
  if(c.canEdit){
    photo.append(node('span','rf-camera',icon('camera')))
    photo.setAttribute('aria-label','Edit profile photo')
    photo.title='Edit profile photo'
  }
  s.headingArea.append(photo)
  function canvas(){
    const el=node('canvas')
    el.width=el.height=320
    el.setAttribute('aria-label','Profile photo')
    return el
  }
  let saved
  if(r.has_photo&&c.readPhoto){
    saved=c.readPhoto(r.id).then(async result=>{
      if(!result?.photo)return
      const bytes=Uint8Array.from(atob(result.photo),v=>v.charCodeAt(0))
      const bmp=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
      const image=canvas()
      image.getContext('2d').drawImage(bmp,0,0,320,320)
      bmp.close()
      badge.replaceChildren(image)
      return image
    }).catch(()=>{photo.title='Photo unavailable. Reopen this profile to retry.'})
  }
  function edit(slots){
    const file=field('Profile photo','','file',{accept:'image/jpeg,image/png,image/webp'},'JPEG, PNG or WebP up to 10 MB. The preview shows the saved crop.')
    const preview=node('div','rf-photo-preview',initials)
    const note=node('p','rf-hint')
    note.setAttribute('role','status')
    let sequence=0,draft
    saved?.then(image=>{if(!sequence&&image){
      const copy=canvas()
      copy.getContext('2d').drawImage(image,0,0)
      preview.replaceChildren(copy)
    }})
    file.onchange=async()=>{
      const selected=file.files[0]
      if(!selected)return
      const attempt=++sequence
      draft=undefined
      note.textContent='Preparing preview…'
      try{
        if(!['image/jpeg','image/png','image/webp'].includes(selected.type)||selected.size>10485760)
          throw Error('Choose a JPEG, PNG or WebP image up to 10 MB.')
        const bmp=await createImageBitmap(selected)
        const image=canvas(),ctx=image.getContext('2d')
        const side=Math.min(bmp.width,bmp.height)
        ctx.fillStyle='#fff'
        ctx.fillRect(0,0,320,320)
        ctx.drawImage(bmp,(bmp.width-side)/2,(bmp.height-side)/2,side,side,0,0,320,320)
        bmp.close()
        if(sequence!==attempt)return
        for(const quality of [.87,.75,.6,.45,.3,.18]){
          const data=portraitJpeg(image.toDataURL('image/jpeg',quality).split(',')[1])
          if(data&&atob(data).length<=32768){draft=data;break}
        }
        if(!draft)throw Error('Choose a smaller or less detailed photo.')
        preview.replaceChildren(image)
        note.textContent=''
      }catch(error){
        if(sequence===attempt)note.textContent=error.name==='Error'?error.message:'Unable to read this image. Choose another photo.'
      }
    }
    const remove=r.has_photo&&btn('Remove photo',()=>{
      sequence++
      file.value=''
      draft=null
      preview.replaceChildren(initials)
      file.dispatchEvent(new Event('input',{bubbles:true}))
      note.textContent='Save to remove the photo.'
    },'rf-note-toggle')
    slots.replace(s.body,block('Profile photo',preview,file,note,remove))
    return {focus:file,options:()=>({}),read(){
      if(draft===undefined)throw Error(note.textContent||'Choose a photo first.')
      return {...versionOf(r),kind:r.kind,section:'photo',photo:draft}
    }}
  }
}

function canPromote(contracts,term){
  return term?.program==='orphan'&&!contracts.some(e=>e.program==='student'&&e.start_on>term.start_on)
}

/* The age warning and the right to change programs are independent. */
function ageRow(c,s,record,contracts,active,review){
  const offer=c.canEdit&&canPromote(contracts,active)
  if(!offer&&!review.ageBand)return null
  const reached=review.ageBand==='reached'
  const flag=review.ageBand?(reached?' flag-red':' flag-amber'):''
  const notice=node('p','rf-age-notice row-status'+flag,
    review.age==null?'Missing date of birth':'Age '+review.age)
  if(review.limitDate&&(reached||review.ageBand==='approaching')){
    const birthday=node('time','',dateText(review.limitDate))
    birthday.dateTime=review.limitDate
    notice.append(node('span','rf-age-divider',' · '),
      node('span','rf-birthday',(reached?'Turned ':'Turns ')+review.limit+' on ',birthday))
  }
  const row=node('div','rf-age-row',notice)
  if(offer){
    const promote=s.buttonFor('Promote to student','promote',record.id,{enrollment_id:active.id},'rf-promote')
    promote.prepend(icon('promote'))
    row.append(promote)
  }
  return row
}

/* One administration pencil for the current term. A historical term always
   keeps its own enrollment ID and cannot change directory assignments. */
function administration(c,s,record,contracts,active,selectedId){
  const section=node('section','rf-block rf-admin')
  const header=sectionTitle('Administration')
  const links=facts(directoryKeys.slice(1).map(key=>[key[1],directoryLink(c,s,record,key)||'Unassigned']))
  links.className='rf-facts rf-contact'
  function status(e){
    const band=contractBand(c.enrollmentFields(record,e))
    const flag=contractFlags[band]
    return node('span','rf-contract-status'+(flag?' row-status flag-'+flag:''),contractLabels[band])
  }
  const term=facts([['Contract status',status(active)],['Contract dates',active?coverageDates(active):null]])
  term.className='rf-facts rf-contact rf-term'
  section.append(header,links,term)
  const edit=(trigger,e,includeAssignments)=>s.inline(trigger,slots=>{
    const fields=[sectionTitle(includeAssignments?'Administration':e?programNames[e.program]+' contract':'Add contract')]
    const directory=includeAssignments?directoryFields(c,record):null
    const original=directory?.read()
    if(directory)fields.push(directory.assignments)
    const add=!e&&!includeAssignments
    const program=add?choice('Program',Object.entries(programNames).filter(([k])=>
      (k==='family')===(record.kind==='family')),record.kind==='family'?'family':record.legacy_program==='student'?'student':'orphan'):null
    if(program)fields.push(program.rfWrap)
    const dates=e||add?contractDates(e?.start_on||'',e?.end_on):null
    if(dates)fields.push(dates.view)
    const selected=()=>e?.program||program?.value
    let school,gpa
    if(!includeAssignments&&(selected()==='student'||(add&&record.kind!=='family'))){
      school=textField('School',e?.school,255)
      gpa=field('GPA',e?.gpa,'number',{min:0,max:9999.99,step:0.01})
      const study=pair(school,gpa)
      function showStudy(){
        study.hidden=school.disabled=gpa.disabled=selected()!=='student'
      }
      if(program)program.onchange=showStudy
      showStudy()
      fields.push(study)
    }
    slots.replace(s.body,section)
    slots.replace(section,...fields)
    function read(){
      const identity={...versionOf(record),kind:record.kind}
      const changes={}
      if(directory){
        const current=directory.read()
        for(const key of ['manager','local_organization']){
          const id=key+'_id'
          if(current[id]!==original[id]||current[key]!==original[key]){
            if(Object.hasOwn(current,id))changes[id]=current[id]
            else changes[key]=current[key]
          }
        }
      }
      const changed=Object.keys(changes).length>0
      const contact={...identity,display_name:record.display_name,...changes}
      if(!dates)return {...contact,section:'contact'}
      const period=dates.read()
      const dateChange=e&&(period.start_on!==e.start_on||period.end_on!==(e.end_on||null))
      if(dateChange&&c.d.sponsorships.some(sp=>sp.enrollment_id===e.id&&
        (sp.start_on<period.start_on||(period.end_on&&sp.end_on>period.end_on))))
        invalid(dates.from,'The contract must cover existing sponsorships.')
      if((dateChange||add)&&contracts.some(other=>other!==e&&(!other.end_on||other.end_on>=period.start_on)&&
        (!period.end_on||other.start_on<=period.end_on)))invalid(dates.from,'These dates overlap another contract.')
      const details={program:selected(),...(e?{enrollment_id:e.id}:{}),...period,
        school:selected()==='student'?(school?school.value.trim():e?.school)||null:null,
        gpa:selected()==='student'?(gpa?gpa.value===''?null:Number(gpa.value):e?.gpa==null?null:Number(e.gpa)):null}
      if(!changed)return {...identity,section:'contract',...details,...(add?{legacy_id:record.legacy_id??null}:{})}
      if(!dateChange&&details.school===(e.school||null)&&details.gpa===(e.gpa==null?null:Number(e.gpa)))
        return {...contact,section:'contact'}
      /* The full-profile endpoint validates both changes in one transaction.
         Carry forward all untouched fields and the original enrollment key. */
      const payload={...contact,...details,legacy_id:e.legacy_id??null}
      for(const key of ['dob','adults','children','email','phone','address','notes'])payload[key]=record[key]??null
      return payload
    }
    return {focus:directory?.inputs.manager||program||dates.from,read,options:()=>e?{enrollment_id:e.id}:{}}
  },record.id)
  if(c.canEdit){
    const pencil=sectionPencil('administration',()=>edit(pencil,active,true))
    header.append(pencil)
    if(!active){
      const add=btn('Add contract',()=>edit(add,null,false),'rf-add-contract')
      s.addContract=add.onclick
      section.append(add)
    }
  }
  const others=contracts.filter(e=>e!==active)
  if(others.length){
    const title=others.some(e=>e.start_on>c.today)?'Other contracts':'Previous contracts'
    const summary=node('summary','',title+' ('+others.length+')',icon('next'))
    const list=node('details','rf-past',summary)
    list.open=s.view.contracts??others.some(e=>e.id===selectedId)
    list.ontoggle=()=>{s.view.contracts=list.open}
    for(const e of others){
      const row=node('div','rf-previous',node('strong','',programNames[e.program]),coverageDates(e))
      const year=e.program==='student'&&/^\d{4}$/.test(e.study_year)?'Graduation '+e.study_year:e.study_year
      const study=together(e.school,e.field_of_study,year,e.gpa!=null?'GPA '+e.gpa:null)
      if(study)row.append(node('span','rf-study',study))
      if(e.start_on>c.today||e.end_on>=c.today||c.enrollmentFields(record,e).contractSponsored)row.append(status(e))
      if(c.canEdit){
        const action=btn('Edit',()=>edit(action,e,false),'rf-note-toggle')
        action.setAttribute('aria-label','Edit '+programNames[e.program].toLowerCase()+' contract '+spanText(e))
        row.append(action)
      }
      list.append(row)
    }
    section.append(list)
  }
  s.body.append(section)
}

function nextCoverage(c,active,sponsorships){
  const options={beneficiary_id:active.beneficiary_id,enrollment_id:active.id}
  const current=applicableCycles(c.d.org_cycles||[],c.today)[0]
  let start=[active.start_on,current?.start_on||c.today].sort().pop()
  for(const row of [...sponsorships].reverse()){
    if((row.start_on<=start||row.start_on<=c.today)&&row.end_on>=start)start=moveDays(row.end_on,1)
  }
  if(active.end_on&&active.end_on<start)return options
  const cycle=applicableCycles(c.d.org_cycles||[],start)[0]
  const future=sponsorships.filter(row=>row.start_on>start).at(-1)
  const end=[cycle?.end_on,active.end_on,future&&moveDays(future.start_on,-1)].filter(Boolean).sort()[0]
  return {...options,start_on:start,end_on:end}
}

/* New records start in the section header. The disclosure stays below the
   rows it controls and keeps its focus when the history is collapsed. */
function receiptHistory(c,s,unit,rows,action){
  const title=unit==='payment'?'Sponsorship payments':'One-time donations'
  const header=sectionTitle(title,action)
  const list=node('div','rf-period-list')
  const section=node('section','rf-block rf-history rf-periods',header,list)
  if(rows.length){
    const count=together(rows.length.toLocaleString('en-CA'),c.money(total(rows)))
    header.firstElementChild.append(node('span','rf-count',count))
  }
  const compact=rows.map((row,i)=>i<3||row.pending)
  const hidden=compact.filter(show=>!show).length
  let expanded=hidden<2||!!s.view[unit]
  const toggle=btn('',()=>{
    s.view[unit]=expanded=!expanded
    const firstNew=render()
    const target=firstNew||toggle
    target.focus({preventScroll:true})
    target.scrollIntoView?.({block:'nearest'})
  },'rf-period-toggle')
  if(hidden>=2){
    list.id='rf-periods-'+(++serial)
    toggle.setAttribute('aria-controls',list.id)
    section.append(toggle)
  }
  function render(){
    const label=expanded?'Show fewer':'Show '+hidden+' more'
    toggle.setAttribute('aria-expanded',String(expanded))
    toggle.setAttribute('aria-label',label+' '+title.toLowerCase())
    toggle.replaceChildren(label+' '+unit+'s',icon('next'))
    list.replaceChildren(node('div','rf-receipt rf-receipt-header',
      ...['Received',unit==='payment'?'Beneficiary':'Campaign','Amount'].map(label=>node('span','',label))))
    let firstNew
    for(const [i,row] of rows.entries()){
      if(!expanded&&!compact[i])continue
      const item=paymentReceipt(c,s,row.gift,row.amount_minor,unit,row.caption,row.pending)
      list.append(item)
      if(!compact[i]&&!firstNew)firstNew=item
    }
    return firstNew
  }
  if(rows.length)render()
  else list.append(node('p','rf-empty','No '+title.toLowerCase()+' recorded.'))
  return section
}

function sponsorshipHistory(c,s,sponsorships,grouped,action,mainProgram){
  const entries=sponsorships.map(r=>{
    const pledges=[...(grouped.get(r.id)||[])].sort((a,b)=>
      Number(b.donor_id===r.primary_donor_id)-Number(a.donor_id===r.primary_donor_id))
    const ids=[r.primary_donor_id,...pledges.map(p=>p.donor_id).filter(id=>id!==r.primary_donor_id)]
    const name=ids.map(id=>c.donor.get(id)?.display_name||'Unknown sponsor').join(' & ')
    const program=c.contract.get(r.enrollment_id)?.program
    return {r,name,pledges,detail:program!==mainProgram?programNames[program]:null}
  })
  return cycleHistory(c,s,entries,action,'No sponsorships recorded.',false)
}

/* Only mark a gap between known agreements in the same contract. A shorter
   agreement, an overlapping record or an unresolved import is not a gap. */
function missingCycles(c,entries,newer,older){
  const schedule=c.d.org_cycles
  const contract=c.contract.get(newer.enrollment_id)
  if(!schedule?.length||!contract||newer.enrollment_id!==older.enrollment_id||
     !older.end_on||older.end_on>=newer.start_on)return []
  const review=(c.d.legacy_review||[]).filter(v=>v.beneficiary_id===older.beneficiary_id)
  const gaps=[]
  const first=Number(older.end_on.slice(0,4)),last=Number(newer.start_on.slice(0,4))
  for(let year=first;year<=last;year++){
    for(const cycle of applicableCycles(schedule,year+'-01-01')){
      const {start_on:start,end_on:end}=cycle
      if(Number(start.slice(0,4))!==year||start<=older.end_on||end>=newer.start_on||start<contract.start_on||
         (contract.end_on&&end>contract.end_on)||end>c.today)continue
      const overlaps=r=>(!r.start_on||r.start_on<=end)&&(!r.end_on||r.end_on>=start)
      if(!entries.some(e=>overlaps(e.r))&&!review.some(overlaps))gaps.push(cycle)
    }
  }
  return gaps.reverse()
}

/* The donor drawer supplies only that donor's commitments. Group those by
   beneficiary. In the beneficiary drawer group each actual share by donor
   ID, including sponsors who changed roles or returned after a break. */
function cycleHistory(c,s,entries,action,empty,donorView=true){
  const party=donorView?'Beneficiary':'Sponsor'
  const count=(n,extra='')=>n.toLocaleString('en-CA')+extra+(n===1?' cycle':' cycles')
  const header=sectionTitle('Sponsorship')
  const list=node('div','rf-period-list')
  const section=node('section','rf-block rf-history rf-periods rf-cycles',header,list)
  if(!entries.length){
    if(action)header.append(action)
    list.append(node('p','rf-empty',empty))
    return section
  }
  const groups=new Map()
  const cycles=entries.map((entry,index)=>{
    const {r,pledges,detail}=entry
    const pledged=total(pledges),paid=total(pledges,'allocated_minor')
    const shares=pledges.length?pledges:[null]
    for(const p of shares){
      const id=donorView?r.beneficiary_id:p?.donor_id||r.primary_donor_id
      if(!groups.has(id)){
        const person=(donorView?c.ward:c.donor).get(id)
        const name=person?.display_name||'Unknown '+party.toLowerCase()
        groups.set(id,{id,name,legacy:person?.legacy_id,pledged:0,paid:0,children:[]})
      }
      const group=groups.get(id)
      const others=donorView?[]:pledges.filter(other=>other!==p)
        .map(other=>c.donor.get(other.donor_id)?.display_name||'Unknown sponsor')
      const child={r,pledged:Number(p?.amount_minor||0),paid:Number(p?.allocated_minor||0),
        caption:together(detail,others.length?'With '+others.join(' & '):null)}
      group.pledged+=child.pledged
      group.paid+=child.paid
      group.children.push(child)
    }
    return {...entry,pledged,paid,expanded:paid<pledged,compact:index<3||paid!==pledged||!pledged}
  })
  const used=new Set(),repeated=new Set()
  for(const group of groups.values()){
    if(used.has(group.name))repeated.add(group.name)
    used.add(group.name)
    group.expanded=group.paid<group.pledged||!group.pledged
  }
  const hidden=cycles.filter(e=>!e.compact).length
  const last=cycles.findLastIndex(e=>e.compact)
  let {all=false,byParty=false}=s.view
  const track=node('span','rf-track')
  track.setAttribute('aria-hidden','true')
  const cycleLabel=node('span','','By cycle'),partyLabel=node('span','','By '+party.toLowerCase())
  cycleLabel.setAttribute('data-mode','cycle')
  partyLabel.setAttribute('data-mode','sponsor')
  const toggle=btn(cycleLabel,event=>{
    const next=event?.target===partyLabel?true:event?.target===cycleLabel?false:!byParty
    if(next===byParty)return
    s.view.byParty=byParty=next
    render()
  },'rf-switch')
  toggle.append(track,partyLabel)
  toggle.setAttribute('role','switch')
  toggle.setAttribute('aria-label','Group by '+party.toLowerCase())
  list.id='rf-periods-'+(++serial)
  toggle.setAttribute('aria-controls',list.id)
  header.firstElementChild.append(node('span','rf-count',count(cycles.length)))
  header.append(toggle)
  if(action)header.append(action)
  const more=btn('',()=>{
    s.view.all=all=!all
    const first=render()
    const focus=first||more
    focus.focus({preventScroll:true})
    focus.scrollIntoView?.({block:'nearest'})
  },'rf-period-toggle')
  if(hidden){
    more.setAttribute('aria-controls',list.id)
    section.append(more)
  }
  const labels=['Pledged','Paid','Due']
  function amounts(pledged,paid){
    if(!pledged)return [node('span','rf-cycle-empty','No pledge')]
    return [pledged,paid,pledged-paid].map((amount,i)=>{
      const value=node('span',i===2?(amount?'rf-cycle-due':'rf-cycle-settled'):'',c.money(amount))
      value.setAttribute('data-label',labels[i])
      return value
    })
  }
  const flag=(pledged,paid)=>!pledged?' flag-amber':pledged===paid?' rf-paid':paid?' rf-due flag-amber':' rf-due flag-red'
  const summary=(pledged,paid)=>pledged?'Pledged '+c.money(pledged)+', paid '+c.money(paid)+', due '+c.money(pledged-paid):'No pledge'
  function periodLink(entry,caption,child=false){
    const {r,pledged,paid}=entry
    const period=btn('',()=>s.go('sponsorship',r.id),'rf-period rf-cycle-grid'+flag(pledged,paid)+(child?' rf-cycle-child':''))
    period.setAttribute('aria-label',together('Open sponsorship',caption,spanText(r),summary(pledged,paid)))
    const lead=node('span','rf-cycle-lead',coverageDates(r),caption?node('small','rf-cycle-caption',caption):null)
    period.append(lead,...amounts(pledged,paid))
    return period
  }
  function disclosure(state,button,panel){
    const key=state.r?'cycle:'+state.r.id:'party:'+state.id
    state.expanded=s.view[key]??state.expanded
    panel.id='rf-shares-'+(++serial)
    button.setAttribute('aria-controls',panel.id)
    function update(){
      button.setAttribute('aria-expanded',String(state.expanded))
      panel.hidden=!state.expanded
    }
    button.onclick=()=>{s.view[key]=state.expanded=!state.expanded;update()}
    update()
  }
  function cycleRow(entry){
    const {r,name,detail,pledges}=entry
    const period=periodLink(entry,together(name,detail))
    const row=node('div','rf-cycle-item',period)
    if(pledges.length<2){
      period.append(icon('next'))
      return row
    }
    const shares=node('div','rf-cycle-shares')
    const breakdown=btn(icon('next'),null,'rf-cycle-toggle')
    breakdown.setAttribute('aria-label',together('Sponsor breakdown',name,detail,spanText(r)))
    disclosure(entry,breakdown,shares)
    const names=pledges.map(p=>c.donor.get(p.donor_id)?.display_name||'Unknown sponsor')
    for(const [i,p] of pledges.entries()){
      const role=p.donor_id===r.primary_donor_id?'Primary':'Co-sponsor'
      const caption=names.indexOf(names[i])===names.lastIndexOf(names[i])?names[i]:together(names[i],role)
      const pledged=Number(p.amount_minor),paid=Number(p.allocated_minor)
      const share=node('div','rf-cycle-grid rf-cycle-share'+(balance(p)>0?(paid?' flag-amber':' flag-red'):''),
        node('span','',caption),...amounts(pledged,paid))
      share.setAttribute('role','group')
      share.setAttribute('aria-label',together(role,names[i],summary(pledged,paid)))
      shares.append(share)
    }
    row.append(breakdown,shares)
    return row
  }
  function partyRow(group){
    const {name,children,pledged,paid}=group
    const label=repeated.has(name)?together(name,group.legacy||String(group.id).slice(-8)):name
    const lead=node('span','rf-cycle-lead',node('strong','',label),icon('next'),node('small','rf-cycle-caption',count(children.length)))
    const button=btn(lead,null,'rf-period rf-cycle-grid rf-group-toggle'+flag(pledged,paid))
    button.setAttribute('aria-label',together(label,count(children.length),summary(pledged,paid)))
    button.append(...amounts(pledged,paid))
    const panel=node('div','rf-cycle-children')
    disclosure(group,button,panel)
    for(const child of children){
      const period=periodLink(child,child.caption,true)
      period.append(icon('next'))
      panel.append(period)
    }
    return node('div','rf-cycle-item',button,panel)
  }
  function render(){
    toggle.setAttribute('aria-checked',String(byParty))
    more.hidden=byParty
    more.setAttribute('aria-expanded',String(all))
    more.replaceChildren(all?'Show fewer cycles':'Show '+count(hidden,' more'),icon('next'))
    list.replaceChildren(node('div','rf-cycle-grid rf-cycle-header',...[byParty?party:'Cycle',...labels].map(label=>node('span','',label))))
    if(byParty){
      for(const group of groups.values())list.append(partyRow(group))
      return
    }
    let first,skipped=0
    for(const [i,entry] of cycles.entries()){
      if(!all&&i>last)break
      if(!donorView&&i){
        for(const gap of missingCycles(c,entries,cycles[i-1].r,entry.r))
          list.append(node('div','rf-cycle-gap',coverageDates(gap),node('span','','No sponsorship recorded')))
      }
      if(!all&&!entry.compact){skipped++;continue}
      if(skipped){
        list.append(node('div','rf-cycle-gap',skipped+' paid '+(skipped===1?'cycle':'cycles')+' hidden'))
        skipped=0
      }
      const row=cycleRow(entry)
      list.append(row)
      if(!entry.compact&&!first)first=row.firstElementChild
    }
    return first
  }
  render()
  return section
}

/* Each associated note belongs to exactly one person. Keep it closed until
   requested, separate from references and transaction details. */
function linkedNote(person,label,view){
  if(!person?.notes?.trim())return null
  const summary=node('summary','',label+' note',icon('next'))
  summary.setAttribute('aria-label',label+' note for '+person.display_name)
  const details=node('details','rf-linked-note',summary,node('div','rf-note-copy',person.notes))
  const key='note:'+label
  details.open=!!view[key]
  details.ontoggle=()=>{view[key]=details.open}
  return details
}
function financialFacts(pairs,cls=''){
  const details=facts(pairs)
  details.className='rf-facts rf-contact'+(cls?' '+cls:'')
  return details
}
function paymentReceipt(c,s,g,applied,unit='payment',caption,pendingMinor=0){
  const amount=c.money(applied)
  const date=dateText(g.received_on)
  const pending=pendingMinor?c.money(pendingMinor)+' unallocated':''
  const legacy=g.import_key?.startsWith('db_old:paid:')
  const detail=node('span','rf-receipt-info',together(caption,legacy?'Legacy settlement':caption?null:g.reference))
  detail.title=detail.textContent
  const line=btn('',()=>s.go(unit,g.id),'rf-receipt')
  line.append(node('span','',date),detail,node('span','',amount),icon('next'))
  if(pending)line.append(node('span','row-status flag-amber',pending))
  line.setAttribute('aria-label',together('Open '+names[unit].toLowerCase(),date,detail.textContent,amount,pending))
  return line
}

/* Split the original receipt by purpose for donors. In a beneficiary's
   history, show only that individual's share of the one-time gift. */
function receiptRows(c,key,id){
  const byGift=new Map(),payment=[],donation=[]
  for(const a of c.d.donation_allocations||[]){
    if(key==='beneficiary'&&(a.pledge_id||a.beneficiary_id!==id))continue
    if(!byGift.has(a.donation_id))byGift.set(a.donation_id,[])
    byGift.get(a.donation_id).push(a)
  }
  for(const gift of ordered(c.d.donations.filter(g=>key==='donor'?g.donor_id===id:byGift.has(g.id)),'received_on')){
    const rows=byGift.get(gift.id)||[]
    const paid=rows.filter(a=>a.pledge_id),direct=rows.filter(a=>!a.pledge_id)
    const pending=key==='donor'?balance(gift):0
    const labels=values=>[...new Set(values.filter(Boolean))].join(' · ')
    if(paid.length){
      const recipients=paid.map(a=>c.ward.get(c.sponsor.get(c.pledge.get(a.pledge_id)?.sponsorship_id)?.beneficiary_id)?.display_name)
      payment.push({gift,caption:labels(recipients),amount_minor:total(paid)+(direct.length?0:pending),pending:direct.length?0:pending})
    }
    if(direct.length||!paid.length){
      const campaigns=direct.map(a=>c.campaign.get(a.campaign_id)?.name)
      donation.push({gift,caption:labels(campaigns),amount_minor:total(direct)+pending,pending})
    }
  }
  return {payment,donation}
}

function profile(c,s,type,record,defaults){
  const {d,donor,ward,contract,sponsor,pledge,campaign,gift,money,today,canEdit,canPay}=c
  const {body,go,buttonFor}=s
  function metrics(...figures){
    return node('div','rf-metrics',...figures.map(([key,amount,role])=>
      node('div','',node('span','',key),node('strong',amount>0?'amount-'+role:'',money(amount)))))
  }
  function shortcut(label,t,opts){
    const button=buttonFor(label,t,null,opts,'rf-add')
    if(t==='sponsorship'){
      button.setAttribute('aria-label',label)
      button.replaceChildren(node('span','','Add',node('span','rf-add-kind',' sponsorship')))
    }
    button.prepend(icon(t==='sponsorship'?'plus':t))
    return button
  }
  const donorLink=id=>btn(donor.get(id)?.display_name||'Unknown donor',()=>go('donor',id),'rf-related')
  const funds=pledges=>{
    const pledged=total(pledges),paid=total(pledges,'allocated_minor')
    return metrics(['Pledged',pledged,'pledged'],['Paid',paid,'paid'],['Outstanding',pledged-paid,'due'])
  }
  body.className='rf-body rf-profile'
  if(type==='donor'){
    const pledges=d.pledges.filter(p=>p.donor_id===record.id)
    const receipts=receiptRows(c,type,record.id)
    const promises=pledges.map(p=>{
      const r=sponsor.get(p.sponsorship_id)
      const role=r.primary_donor_id===record.id?'Primary':'Co-sponsor'
      const name=ward.get(r.beneficiary_id)?.display_name||'Unknown beneficiary'
      return {r,pledges:[p],name,
        detail:together(programNames[contract.get(r.enrollment_id)?.program],role)}
    }).sort((a,b)=>b.r.start_on.localeCompare(a.r.start_on)||a.name.localeCompare(b.name))
    body.append(funds(pledges))
    profileFields(c,s,type,record)
    body.append(cycleHistory(c,s,promises,canEdit&&shortcut('Add sponsorship','sponsorship',{donor_id:record.id}),
      'No sponsorships for this donor.'))
    body.append(receiptHistory(c,s,'payment',receipts.payment,
      canPay&&pledges.some(p=>balance(p)>0)&&shortcut('Enter payment','payment',{donor_id:record.id})),
      receiptHistory(c,s,'donation',receipts.donation,canPay&&shortcut('Enter donation','donation',{donor_id:record.id})))
  }else if(type==='beneficiary'){
    const contracts=c.contractsFor(record.id)
    const active=currentContract(contracts,today)
    const sponsorships=ordered(d.sponsorships.filter(r=>r.beneficiary_id===record.id),'start_on')
    const ids=new Set(sponsorships.map(r=>r.id))
    const related=d.pledges.filter(p=>ids.has(p.sponsorship_id))
    const grouped=new Map()
    for(const p of related){
      if(!grouped.has(p.sponsorship_id))grouped.set(p.sponsorship_id,[])
      grouped.get(p.sponsorship_id).push(p)
    }
    body.append(funds(related))
    c.enrollmentFields=enrollmentReview(d,today)
    const review=c.enrollmentFields(record,active)
    const age=ageRow(c,s,record,contracts,active,review)
    if(age)body.append(age)
    if(record.kind==='person')profilePhoto(c,s,record)
    administration(c,s,record,contracts,active,defaults.enrollment_id)
    let action
    if(canEdit){
      action=shortcut('Add sponsorship','sponsorship',active?nextCoverage(c,active,sponsorships):{beneficiary_id:record.id})
    }
    body.append(sponsorshipHistory(c,s,sponsorships,grouped,action,active?.program))
    const direct=receiptRows(c,type,record.id).donation
    if(direct.length)body.append(receiptHistory(c,s,'donation',direct))
    profileFields(c,s,type,record,review,!!age)
    programDetails(c,s,record,active)
  }else if(type==='sponsorship'){
    const pledges=c.commitments(record)
    const e=contract.get(record.enrollment_id)
    const person=ward.get(record.beneficiary_id)
    const link=buttonFor('View beneficiary','beneficiary',record.beneficiary_id,{enrollment_id:e.id},'rf-add rf-beneficiary-link')
    link.append(icon('next'))
    const cycle=cycleLabel(record.start_on,record.end_on,d.org_cycles||[],today)
    const header=sectionTitle(cycle)
    if(canEdit){
      const renew=buttonFor('Renew sponsorship','sponsorship',null,{renew_id:record.id},'rf-add')
      renew.setAttribute('aria-label','Renew sponsorship')
      renew.replaceChildren(icon('rollover'),node('span','','Renew',node('span','rf-add-kind',' sponsorship')))
      const tools=node('div','rf-cycle-actions',renew)
      if(!total(pledges,'allocated_minor'))tools.append(sectionPencil('sponsorship',()=>go('sponsorship',record.id,{edit:true})))
      header.append(tools)
    }
    body.append(funds(pledges),node('section','rf-block rf-financial',header,
      node('div','rf-cycle-details',financialFacts([['Dates',coverageDates(record)]]),link),
      linkedNote(person,'Beneficiary',s.view)))
    if(!pledges.length)body.append(node('p','rf-empty row-status flag-amber','No pledges recorded.'))
    for(const p of pledges){
      const receipts=d.donation_allocations.filter(a=>a.pledge_id===p.id)
      const payments=receipts.map(a=>({amount_minor:a.amount_minor,donation:gift.get(a.donation_id)})).sort((a,b)=>b.donation.received_on.localeCompare(a.donation.received_on))
      const role=p.donor_id===record.primary_donor_id?'Primary sponsor':'Co-sponsor'
      const due=balance(p),person=donor.get(p.donor_id)
      const pay=canPay&&due>0&&shortcut('Enter payment','payment',{donor_id:p.donor_id,pledge_id:p.id})
      if(pay)pay.setAttribute('aria-label',together('Enter payment',role,person?.display_name,money(due)+' due'))
      const part=node('section','rf-block rf-financial',sectionTitle(role,pay),
        financialFacts([['Name',donorLink(p.donor_id)],['Pledged on',p.made_on?dateText(p.made_on):null],
          ['Campaign',campaign.get(p.campaign_id)?.name],['Transaction ID',p.legacy_transid]]),
        linkedNote(person,role,s.view),
        financialFacts([['Pledged',money(p.amount_minor)],['Paid',money(p.allocated_minor)],
          ['Balance',paymentBalance(p,due,money)]],'rf-contribution'))
      if(payments.length)part.append(timeline('Payment history',payments,({amount_minor,donation})=>
        paymentReceipt(c,s,donation,amount_minor)))
      body.append(part)
    }
  }else if(type==='donation'||type==='payment'){
    const allocations=d.donation_allocations.filter(a=>a.donation_id===record.id)
    const unallocated=balance(record)
    const summary=metrics(['Allocated',record.allocated_minor,'paid'],['Unallocated',unallocated,'unallocated'])
    const legacy=record.import_key?.startsWith('db_old:paid:')
    const label=legacy?'Legacy pledge settlement':allocations.length&&allocations.every(a=>a.pledge_id)?'Sponsorship payment':'Donation details'
    const details=financialFacts([['Donor',donorLink(record.donor_id)],['Received',dateText(record.received_on)],
      [legacy?'Legacy transaction ID':'Reference',record.reference]])
    body.append(summary,node('section','rf-block rf-financial',sectionTitle(label),details,linkedNote(donor.get(record.donor_id),'Donor',s.view)))
    const entries=timeline('Allocations',allocations,a=>{
      const p=pledge.get(a.pledge_id), sp=sponsor.get(p?.sponsorship_id)
      const caption=campaign.get(a.campaign_id)?.name
      if(sp)return row(ward.get(sp.beneficiary_id)?.display_name,together(caption,spanText(sp)),money(a.amount_minor),()=>go('sponsorship',sp.id))
      if(a.beneficiary_id)return row(ward.get(a.beneficiary_id)?.display_name,caption,money(a.amount_minor),
        ()=>go('beneficiary',a.beneficiary_id,{enrollment_id:a.enrollment_id}))
      return row(caption,'Campaign gift',money(a.amount_minor))
    },'No allocations recorded.')
    entries.className+=' rf-allocations'
    body.append(entries)
  }
}

const versionOf=r=>r?{id:r.id,version:r.version}:{}
function fieldsOf(inputs){
  return Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,i.value.trim()||null]))
}
function textField(label,v,limit=200,required=false){
  return field(label,v,'text',{maxLength:limit,required})
}
const directoryKeys=[
  ['city','City','cities','city'],
  ['manager','Manager','managers','manager'],
  ['local_organization','Local organization','partners','partner']
]
function directoryFields(c,r){
  const inputs={},fallback={},records={}
  for(const [key,label,table] of directoryKeys){
    const list=c.d[table]||[], current=r?.[key+'_id']
    records[key]=new Map(list.map(x=>[x.id,x]))
    const options=list.filter(x=>!x.archived||x.id===current)
      .sort((a,b)=>a.name.localeCompare(b.name))
      .map(x=>[x.id,x.name+(x.archived?' (archived)':'')])
    let value=r?.[key+'_inherited']?'':current||''
    if(!current&&r?.[key]){
      value='legacy'
      options.unshift([value,r[key]+' (legacy)'])
    }else if(current&&!records[key].has(current)){
      options.unshift([current,r[key]||'Previously assigned'])
    }
    inputs[key]=choice(label,[['','Unassigned'],...options],value,false)
    inputs[key].rfWrap.setAttribute('data-field',key)
    fallback[key]=inputs[key].firstChild
  }
  const city=()=>records.city.get(inputs.city.value)
  function defaults(reset){
    for(const key of ['manager','local_organization']){
      const assigned=records[key].get(city()?.[key+'_id'])
      const select=inputs[key], inherited=fallback[key]
      if(reset)select.value=''
      inherited.textContent=assigned?.name||'Unassigned'
      /* Offer the effective contact once. Keep a saved explicit assignment
         intact if the city happens to have the same contact today. */
      for(const option of select.children){
        const duplicate=assigned&&(select.value===assigned.id?option===inherited:option.value===assigned.id)
        option.hidden=option.disabled=Boolean(duplicate)
      }
    }
  }
  inputs.city.onchange=()=>defaults(true)
  defaults(false)
  function read(){
    const payload={}
    for(const [key,input] of Object.entries(inputs)){
      if(input.value==='legacy'){
        payload[key]=r[key]
        continue
      }
      const selected=input.value||null, effective=selected||city()?.[key+'_id']
      payload[key+'_id']=selected
      payload[key]=records[key].get(effective)?.name||(effective&&effective===r?.[key+'_id']?r[key]:null)
    }
    return payload
  }
  return {inputs,read,assignments:pair(inputs.manager,inputs.local_organization)}
}

function contactForm(c,s,type,opts){
  const donor=type==='donor'
  const shared={
    display_name:textField('Display name','',255,true),
    email:field('Email','','email',{inputMode:'email',maxLength:320}),
    phone:field('Phone','','tel',{maxLength:100}),
    address:field('Address','','textarea',{rows:2,maxLength:1000}),
    ...(donor?{city:textField('City','',255)}:{}),
    notes:field('Notes','','textarea',{rows:3,maxLength:8000})
  }
  const identity=block(donor?'Donor information':'Beneficiary information',shared.display_name)
  const contact=block('Contact',pair(shared.email,shared.phone),shared.address,shared.city)
  function common(){
    if(!shared.display_name.value.trim())invalid(shared.display_name,'Enter a name.')
    return fieldsOf(shared)
  }
  s.body.append(identity)
  if(donor){
    const company=textField('Company','',255), qbid=textField('QuickBooks ID','',255)
    identity.append(pair(company,qbid))
    contact.append(shared.notes.rfWrap)
    s.body.append(contact)
    s.bind('Create',()=>({...common(),...fieldsOf({company,qbid})}))
    return
  }
  const program=choice('Program',Object.entries(programNames),opts.program||'orphan')
  const dob=field('Date of birth','','date',{max:c.today})
  const adults=field('Adults','','number',{min:0,step:1})
  const children=field('Children','','number',{min:0,step:1})
  const family=pair(adults,children)
  const dates=contractDates(opts.start_on||c.today)
  const directory=directoryFields(c,null)
  contact.append(directory.inputs.city.rfWrap,shared.notes.rfWrap)
  const school=textField('School','',255), gpa=field('GPA','','number',{min:0,max:9999.99,step:0.01})
  const study=pair(school,gpa)
  function adapt(){
    const isFamily=program.value==='family',isStudent=program.value==='student'
    dob.disabled=dob.rfWrap.hidden=isFamily
    adults.disabled=children.disabled=family.hidden=!isFamily
    school.disabled=gpa.disabled=study.hidden=!isStudent
    shared.display_name.rfWrap.querySelector('label').firstChild.textContent=isFamily?'Family name':'Full name'
  }
  program.onchange=adapt
  identity.append(program.rfWrap,dob.rfWrap,family)
  adapt()
  s.body.append(contact,block('Administration',directory.assignments,dates.view,study))
  s.bind('Create',()=>{
    const isFamily=program.value==='family'
    const period=dates.read()
    return {...common(),...period,...directory.read(),program:program.value,
      kind:isFamily?'family':'person',dob:isFamily?null:dob.value||null,
      adults:isFamily&&adults.value!==''?Number(adults.value):null,children:isFamily&&children.value!==''?Number(children.value):null,
      school:school.disabled?null:school.value.trim()||null,gpa:gpa.disabled||gpa.value===''?null:Number(gpa.value)}
  })
}

function promoteForm(c,s,r,opts){
  const contracts=c.contractsFor(r.id)
  const e=contracts.find(x=>x.program==='orphan'&&(!opts.enrollment_id||x.id===opts.enrollment_id))
  if(!canPromote(contracts,e))return blocked(s,'No orphan contract is eligible for promotion.')
  const covered=c.d.sponsorships.filter(x=>x.enrollment_id===e.id)
  const last=ordered(covered,'end_on')[0]
  const earliest=moveDays(last?.end_on||e.start_on,1)
  const dates=contractDates(opts.start_on||[earliest,c.today].sort().pop(),'')
  dates.from.min=earliest
  const school=textField('School','',255), gpa=field('GPA','','number',{min:0,max:9999.99,step:0.01})
  const message=node('p','rf-caution')
  function update(){
    if(!dates.from.value)return
    message.textContent='The orphan contract will end on '+dateText([moveDays(dates.from.value,-1),e.end_on].filter(Boolean).sort()[0])+'. Existing sponsorships and payments will stay in the history.'
  }
  dates.from.addEventListener('input',update)
  update()
  s.body.append(block('Orphan program',facts([['Beneficiary',r.display_name],['Current contract',spanText(e)],['Last sponsorship ends',last?dateText(last.end_on):null]])),
    block('Student contract',dates.view,pair(school,gpa),message))
  s.bind('Promote to student',()=>({...versionOf(r),enrollment_id:e.id,...dates.read(),...fieldsOf({school}),gpa:gpa.value?Number(gpa.value):null}),null,()=>c.open('beneficiary',r.id))
}

function blocked(s,reason,action){
  s.body.append(node('p','rf-caution',reason))
  if(!s.linked)s.actions.append(btn('Close',s.cancelOrClose,''))
  if(action)s.actions.append(action)
}
function sponsorshipForm(c,s,r,opts){
  const linked=!!opts.beneficiary_id&&!r&&!opts.renew_id
  const contracts=linked?c.contractsFor(opts.beneficiary_id):[]
  if(linked&&!contracts.length)
    return blocked(s,'This beneficiary needs a program contract before a sponsorship can start.',
      s.buttonFor('Add contract','beneficiary',opts.beneficiary_id,{addContract:true},'primary'))
  const donors=c.donorOptions()
  if(!donors.length)return blocked(s,'Add a donor before creating a sponsorship.',s.buttonFor('Add donor','donor',null,{},'primary'))
  if(!c.d.enrollments.length)return blocked(s,'Add a beneficiary with a program contract first.',s.buttonFor('Add beneficiary','beneficiary',null,{},'primary'))
  const renew=c.sponsor.get(opts.renew_id)
  const base=r||renew
  const existing=base?c.commitments(base):[]
  if(r&&existing.some(p=>Number(p.allocated_minor)>0))return blocked(s,'Recorded payments protect the original terms. Use renewal to create the next period.')
  if(existing.length>2)return blocked(s,'This sponsorship has more than two donors and needs review before editing.')
  const enrollment=base?.enrollment_id||opts.enrollment_id||currentContract(contracts,c.today)?.id
  const e=c.contract.get(enrollment)
  const campaignsFor=program=>c.d.campaigns.filter(v=>'program' in v?v.program===program:v.name.trim().toLowerCase()===program+' sponsorship')
  let fixedCampaign,details
  if(linked){
    const beneficiary=c.ward.get(opts.beneficiary_id)
    if(!beneficiary||e?.beneficiary_id!==opts.beneficiary_id)
      return blocked(s,'This contract is no longer available for this beneficiary. Refresh the record.')
    const matches=campaignsFor(e.program)
    if(matches.length!==1)return blocked(s,'Ask an admin to check the '+programNames[e.program]+' sponsorship campaign before adding a sponsorship.')
    fixedCampaign=matches[0]
    details=node('div','rf-field rf-sponsorship-context',node('strong','',beneficiary.display_name),
      node('small','rf-hint',together(fixedCampaign.name,e.legacy_id&&'ID '+e.legacy_id,beneficiary.city)),
      node('small','rf-hint','Contract · '+spanText(e)))
  }
  const suggested=renew?moveDays(renew.end_on,1):opts.start_on||c.today
  const periods=applicableCycles(c.d.org_cycles||[],suggested).slice(0,3)
  const first=periods[0]
  const start=r?.start_on||opts.start_on||(renew?suggested:[e?.start_on,first?.start_on||suggested].filter(Boolean).sort().pop())
  const end=r?.end_on||opts.end_on||first?.end_on||(renew?moveDays(start,Math.round((Date.parse(renew.end_on)-Date.parse(renew.start_on))/86400000)):'')
  const dates=contractDates(start,end,{subject:'Sponsorship',requiredEnd:true})
  const presets=periods.map(p=>[p.start_on,cycleLabel(p.start_on,p.end_on,c.d.org_cycles,c.today)+' · '+spanText(p)])
  const cycle=choice('Cycle',[...presets,['custom','Custom dates']],'custom')
  const compact=globalThis.matchMedia?.('(max-width: 500px)')
  if(compact&&periods.length){
    const labels=()=>periods.forEach((p,i)=>{
      cycle.children[i].textContent=compact.matches?spanText(p):presets[i][1]
    })
    labels()
    compact.addEventListener('change',labels)
    s.body.closest('dialog').addEventListener('close',()=>compact.removeEventListener('change',labels),{once:true})
  }
  let custom
  function displayPeriod(){
    cycle.setCustomValidity('')
    dates.from.setCustomValidity('')
    dates.to.setCustomValidity('')
    const preset=periods.find(p=>p.start_on===cycle.value)
    if(preset){
      dates.from.value=preset.start_on
      dates.to.value=preset.end_on
    }
    dates.view.hidden=dates.from.disabled=dates.to.disabled=!!preset
    dates.to.min=dates.from.value
    showNotice()
  }
  cycle.onchange=()=>{
    if(!dates.view.hidden)custom=[dates.from.value,dates.to.value]
    if(cycle.value==='custom'&&custom)[dates.from.value,dates.to.value]=custom
    displayPeriod()
  }
  const campaign=linked?null:choice('Campaign',c.d.campaigns.map(v=>[v.id,v.name]),existing[0]?.campaign_id||opts.campaign_id)
  const alert=node('div','rf-advice')
  const participant=linked?null:picker('Beneficiary and contract',c.programOptions(),enrollment,()=>syncProgram(true))
  if(participant)participant.disabled=!!r
  const selectedContract=()=>linked?e:c.contract.get(participant.key())
  function syncProgram(auto){
    const contract=selectedContract()
    custom=null
    dates.from.min=contract?.start_on||''
    dates.to.max=dates.from.max=contract?.end_on||''
    for(const [i,p] of periods.entries()){
      cycle.children[i].disabled=p.start_on<dates.from.min||!!(dates.to.max&&p.end_on>dates.to.max)
    }
    if(auto&&contract){
      const preferred=campaign&&campaignsFor(contract.program)[0]
      if(preferred)campaign.value=preferred.id
      if(dates.from.value<contract.start_on)dates.from.value=contract.start_on
      if(contract.end_on&&dates.to.value>contract.end_on&&contract.end_on>=dates.from.value)dates.to.value=contract.end_on
      if(dates.to.value&&dates.to.value<dates.from.value){
        const until=applicableCycles(c.d.org_cycles||[],dates.from.value)[0]?.end_on
        dates.to.value=[until,contract.end_on].filter(Boolean).sort()[0]||''
      }
    }
    const match=periods.find((p,i)=>!cycle.children[i].disabled&&p.start_on===dates.from.value&&p.end_on===dates.to.value)
    cycle.value=match?.start_on||'custom'
    displayPeriod()
  }
  function showNotice(){
    alert.replaceChildren()
    const contract=selectedContract()
    if(!contract||!dates.to.value)return
    const warn=ageNotice(c.ward.get(contract.beneficiary_id),contract.program,dates.to.value)
    if(warn)alert.append(warn)
  }
  dates.to.oninput=()=>{
    dates.from.setCustomValidity('')
    showNotice()
  }
  syncProgram(linked||(!base&&!opts.campaign_id))
  s.body.append(block('Sponsorship period',details||participant,periods.length?cycle:null,dates.view,alert,campaign))
  if(renew)s.body.prepend(node('p','rf-info','Renewing '+spanText(renew)+'. New pledges begin unpaid. Review dates and amounts before saving.'))
  function pledgeFields(label,p,id,action){
    const person=picker(label,donors,p?.donor_id||id)
    const value=amount('Pledge ('+c.org.currency+')',p?.amount_minor)
    const made=field('Commitment date',r?p?.made_on:c.today,'date')
    const view=node('section','rf-block rf-sponsor',sectionTitle(label,action),person.rfWrap,pair(made,value))
    const read=()=>({donor_id:person.selectedID(),amount_minor:asMinor(value),made_on:made.value||null})
    return {view,read,person}
  }
  const add=btn('Add co-sponsor',()=>toggle(true),'rf-add')
  add.prepend(icon('plus'))
  const remove=btn('Remove co-sponsor',()=>toggle(false),'rf-add')
  remove.prepend(icon('close'))
  const prime=pledgeFields('Primary sponsor',existing[0],opts.donor_id,add)
  const second=pledgeFields('Co-sponsor',existing[1],opts.co_donor_id,remove)
  function toggle(active){
    co(active)
    prime.view.dispatchEvent(new Event('change',{bubbles:true}))
    if(active)second.person.focus()
    else add.focus()
  }
  function co(active){
    add.hidden=active
    second.view.hidden=!active
    for(const input of second.view.querySelectorAll('input'))input.disabled=!active
  }
  co(!!(existing[1]||opts.co_donor_id))
  s.body.append(prime.view,second.view)
  s.bind(r?'Save':renew?'Renew sponsorship':'Create',()=>{
    const enrollment_id=linked?e.id:participant.selectedID(), contract=c.contract.get(enrollment_id)
    const period=dates.read()
    const clash=c.d.sponsorships.find(other=>other.id!==r?.id&&other.beneficiary_id===contract.beneficiary_id&&other.start_on<=period.end_on&&other.end_on>=period.start_on)
    if(clash)invalid(dates.view.hidden?cycle:dates.from,'This period overlaps the sponsorship for '+spanText(clash)+'.')
    const pledges=[prime.read()]
    if(!second.view.hidden){
      pledges.push(second.read())
      if(pledges[0].donor_id===pledges[1].donor_id)invalid(second.person,'Choose a different co-sponsor.')
    }
    return {...versionOf(r),enrollment_id,...period,campaign_id:linked?fixedCampaign.id:campaign.value,pledges}
  },null,renew?()=>c.open('sponsorship',renew.id):null)
}

/* A payment opened on a sponsor belongs to that exact pledge, even if
   the same person has other commitments for this beneficiary. */
function pledgePayment(c,s,opts){
  const p=c.pledge.get(opts.pledge_id)
  if(!p||balance(p)<=0)return blocked(s,'This pledge has no outstanding balance.')
  const sp=c.sponsor.get(p.sponsorship_id), donor=c.donor.get(p.donor_id)
  const person=c.ward.get(sp?.beneficiary_id), campaign=c.campaign.get(p.campaign_id)
  if(!sp||!donor||!person||!campaign||(opts.donor_id&&opts.donor_id!==p.donor_id)||
      (opts.returnTo?.kind==='sponsorship'&&opts.returnTo.id!==sp.id))
    return blocked(s,'This pledge is no longer available. Refresh the organization.')
  const role=p.donor_id===sp.primary_donor_id?'Primary sponsor':'Co-sponsor'
  const date=field('Received on',opts.received_on||c.today,'date',{required:true,max:c.today})
  if(campaign.start_on)date.min=campaign.start_on
  if(campaign.end_on&&campaign.end_on<c.today)date.max=campaign.end_on
  const due=balance(p)
  const value=amount('Amount ('+c.org.currency+')',due)
  const details=[['Beneficiary',person.display_name],[role,donor.display_name],
    ['Cycle',spanText(sp)],['Campaign',campaign.name]]
  s.body.append(block('Sponsorship',financialFacts(details)),
    block('Payment details',pair(date,value),
      node('div','rf-total-wrap rf-pledge-due',node('span','','Outstanding'),node('strong','rf-total',c.money(due)))))
  s.bind('Save payment',()=>{
    if(!date.value||date.value>c.today||phase(campaign.start_on,campaign.end_on,date.value)!=='Active')
      invalid(date,'Enter a receipt date within the campaign dates, up to today.')
    const amount_minor=asMinor(value)
    if(amount_minor>due)invalid(value,'The outstanding balance is '+c.money(due)+'.')
    return {kind:'payment',donor_id:p.donor_id,pledge_id:p.id,campaign_id:p.campaign_id,received_on:date.value,amount_minor}
  },payload=>{
    const summary=facts([['Received on',dateText(payload.received_on)],['Payment',c.money(payload.amount_minor)],
      ['Balance after payment',c.money(due-payload.amount_minor)]])
    summary.className+=' rf-pledge-review'
    return block('Sponsorship',financialFacts(details),summary,
      node('p','rf-caution','You can’t edit this payment after saving it.'))
  })
}

function donationForm(c,s,opts,kind){
  const payment=kind==='payment', d=c.d
  if(payment&&opts.pledge_id)return pledgePayment(c,s,opts)
  const open=payment?ordered(d.pledges.filter(p=>balance(p)>0&&c.sponsor.has(p.sponsorship_id)),'made_on'):[]
  const sponsors=new Set(open.map(p=>p.donor_id))
  if(payment&&(!open.length||opts.donor_id&&!sponsors.has(opts.donor_id)))
    return blocked(s,opts.donor_id?'This donor has no outstanding pledges.':'There are no outstanding pledges to pay.')
  const donors=c.donorOptions().filter(r=>!payment||sponsors.has(r.id))
  if(!donors.length)return blocked(s,'Add a donor before recording a donation.',c.canEdit?s.buttonFor('Add donor','donor',null,{},'primary'):null)
  const donor=picker('Donor',donors,opts.donor_id,()=>{if(payment)reset()})
  const date=field('Received on',opts.received_on||c.today,'date',{required:true,max:c.today})
  const lines=node('div','rf-splits'), rows=[]
  const due=node('strong','rf-total')
  const split=btn(payment?'Split payment':'Split donation',()=>{
    if(split.disabled)return
    addLine()
    mark()
    rows.at(-1).target.focus()
  },'rf-add')
  split.prepend(icon('plus'))
  function mark(){lines.dispatchEvent(new Event('change',{bubbles:true}))}
  function pledgeLabel(p){
    const sp=c.sponsor.get(p.sponsorship_id)
    return together(c.ward.get(sp.beneficiary_id)?.display_name,spanText(sp),c.money(balance(p))+' due')
  }
  const active=g=>g&&date.value&&phase(g.start_on,g.end_on,date.value)==='Active'
  const campaigns=[...d.campaigns].sort((a,b)=>a.name.localeCompare(b.name))
  const choices=()=>open.filter(p=>p.donor_id===donor.key()&&active(c.campaign.get(p.campaign_id)))
  const acceptsRecipient=g=>g&&g.name.trim().toLowerCase()!=='unrestricted donations'
  const eligible=(e,g)=>acceptsRecipient(g)&&active(e)&&(!g.program||e.program===g.program)
  function getTotal(){
    const value=rows.reduce((sum,r)=>{
      const [units,part='']=r.value.value.trim().replace(',','.').split('.')
      return sum+Number(units+part.padEnd(2,'0'))
    },0)
    split.disabled=rows.length>=100||payment&&rows.length>=choices().length
    due.textContent=Number.isSafeInteger(value)&&value>0?c.money(value):'—'
  }
  function clearErrors(){
    for(const {target,recipient,value} of rows){
      target?.setCustomValidity('')
      recipient?.setCustomValidity('')
      value.setCustomValidity('')
    }
  }
  function paymentLine(line,item){
    const {value}=item
    const pledge=choice('Beneficiary and cycle',[]), hint=node('small','rf-hint')
    item.target=pledge
    hint.id=pledge.id+'-details'
    pledge.setAttribute('aria-describedby',hint.id)
    pledge.onchange=()=>{
      const p=c.pledge.get(pledge.value)
      const contract=c.contract.get(c.sponsor.get(p?.sponsorship_id)?.enrollment_id)
      hint.textContent=p?together(c.campaign.get(p.campaign_id)?.name,contract?.legacy_id,c.money(balance(p))+' due'):''
      value.disabled=!p
      value.value=p?humanAmount(balance(p)):''
      clearErrors()
      getTotal()
    }
    item.refresh=()=>{
      const current=pledge.value,options=choices()
      const label=!donor.key()?'Choose a donor first':!date.value?'Choose a receipt date':
        options.length?'Choose an outstanding pledge':'No eligible pledges on this date'
      pledge.replaceChildren(new Option(label,''),...options.map(p=>new Option(pledgeLabel(p),p.id)))
      pledge.disabled=!donor.key()
      pledge.value=options.some(p=>p.id===current)?current:''
      if(!pledge.value)pledge.onchange()
    }
    pledge.rfWrap.append(hint)
    line.append(pledge.rfWrap)
    item.refresh()
  }
  function donationLine(line,item,id,minor){
    const {value}=item
    const campaign=choice('Campaign',[]), recipientBox=node('div')
    item.target=campaign
    function updateRecipient(selected,priorText){
      const g=c.campaign.get(campaign.value)
      item.recipient=null
      recipientBox.replaceChildren()
      if(!acceptsRecipient(g))return
      const options=c.programOptions(d.enrollments.filter(e=>eligible(e,g)))
      const label=(programNames[g.program]||'Beneficiary')+' (optional)'
      const warning=node('p','rf-note')
      const recipient=picker(label,options,selected,()=>{warning.textContent='';clearErrors()},false)
      item.recipient=recipient
      recipientBox.append(recipient.rfWrap,warning)
      if(priorText&&!recipient.key()){
        value.value=''
        warning.textContent='The beneficiary is unavailable on this date. Check the recipient and re-enter the amount.'
      }
    }
    campaign.onchange=()=>{
      updateRecipient()
      value.disabled=!campaign.value
      value.value=''
      clearErrors()
      getTotal()
    }
    item.refresh=(current=campaign.value)=>{
      const options=campaigns.filter(active)
      const label=!date.value?'Choose a receipt date':options.length?'Choose a campaign':'No active campaigns on this date'
      campaign.replaceChildren(new Option(label,''),...options.map(g=>new Option(g.name,g.id)))
      campaign.value=options.some(g=>g.id===current)?current:''
      if(campaign.value)updateRecipient(item.recipient?.key(),item.recipient?.value.trim())
      else campaign.onchange()
    }
    line.append(campaign.rfWrap,recipientBox)
    item.refresh(id)
    if(campaign.value&&minor!=null)value.value=humanAmount(minor)
  }
  function addLine(){
    const line=node('div','rf-split')
    const value=amount('Amount ('+c.org.currency+')')
    const item={value}
    if(payment)paymentLine(line,item)
    else donationLine(line,item,rows.length?'':opts.campaign_id,rows.length?null:opts.amount_minor)
    value.oninput=getTotal
    const group=node('div','rf-split-size',value.rfWrap)
    if(rows.length)group.append(btn('Remove',()=>{
      line.remove()
      rows.splice(rows.indexOf(item),1)
      clearErrors()
      getTotal()
      mark()
    },'small danger'))
    rows.push(item)
    line.append(group)
    lines.append(line)
    getTotal()
  }
  function reset(){
    rows.length=0
    lines.replaceChildren()
    addLine()
  }
  date.onchange=()=>{
    for(const item of rows)item.refresh?.()
    clearErrors()
    getTotal()
  }
  reset()
  s.body.append(block(payment?'Payment details':'Donation details',donor,date),
    node('section','rf-block rf-allocation',sectionTitle(payment?'Sponsorship':'Allocation',split),lines,
      node('div','rf-total-wrap',node('span','','Total'),due)))
  s.bind('Save '+kind,()=>{
    const donor_id=donor.selectedID()
    const seen=new Set()
    const allocations=rows.map(({target,recipient,value})=>{
      const p=payment&&c.pledge.get(target.value)
      if(payment&&(!p||p.donor_id!==donor_id||balance(p)<=0))
        invalid(target||date,'Choose an open pledge for this donor.')
      const campaign_id=payment?p.campaign_id:target.value
      const g=c.campaign.get(campaign_id)
      if(!active(g))invalid(payment?date:target,'Choose a campaign active on the receipt date.')
      const enrollment_id=recipient?.selectedID()
      const e=c.contract.get(enrollment_id)
      if(enrollment_id&&!eligible(e,g))invalid(recipient,'Choose a beneficiary eligible on the receipt date.')
      const key=payment?p.id:campaign_id+'/'+(e?.beneficiary_id||'')
      if(seen.has(key))invalid(recipient||target,payment?'Choose a different pledge for each line.':'Choose a different campaign or beneficiary for each line.')
      seen.add(key)
      const amount_minor=asMinor(value)
      if(p&&amount_minor>balance(p))invalid(value,'The outstanding balance is '+c.money(balance(p))+'.')
      return {campaign_id,amount_minor,...(p?{pledge_id:p.id}:e?{enrollment_id,beneficiary_id:e.beneficiary_id}:{})}
    })
    const amount_minor=total(allocations)
    if(!Number.isSafeInteger(amount_minor)||amount_minor>999999999999999)throw Error('The total exceeds the supported range.')
    return {kind,donor_id,received_on:date.value,amount_minor,...(allocations.length===1?allocations[0]:{allocations})}
  },payload=>{
    const review=block(payment?'Payment summary':'Donation summary',facts([['Donor',c.donor.get(payload.donor_id)?.display_name],
      ['Date',dateText(payload.received_on)],['Total',c.money(payload.amount_minor)]]))
    for(const a of payload.allocations||[payload]){
      const p=c.pledge.get(a.pledge_id)
      const detail=p?pledgeLabel(p):c.ward.get(a.beneficiary_id)?.display_name||'Campaign gift'
      review.append(row(c.campaign.get(a.campaign_id)?.name,detail,c.money(a.amount_minor)))
    }
    review.append(node('p','rf-caution','You can’t edit this '+kind+' after saving it.'))
    return review
  })
}

function currentContract(contracts,today){
  return contracts.find(e=>phase(e.start_on,e.end_on,today)==='Active')||contracts[0]
}

export function openRecord(ctx,type,id=null,defaults={}){
  if(!Object.hasOwn(tableNames,type))throw Error('Unknown record type.')
  const c=context(ctx), r=id?c.d[tableNames[type]].find(item=>item.id===id):null
  const isProfile=type==='donor'||type==='beneficiary'
  const financial=type==='donation'||type==='payment'
  const show=r&&type!=='promote'&&(isProfile||!defaults.edit)
  const title=show?(r.display_name||(financial?c.money(r.amount_minor):c.ward.get(r.beneficiary_id)?.display_name)):
    type==='promote'?'Promote to student':financial?'Enter '+type:
    type==='sponsorship'&&defaults.renew_id?'Renew sponsorship':(id?'Edit ':'Add ')+names[type].toLowerCase()
  const program=show&&type==='beneficiary'?currentContract(c.contractsFor(id),c.today)?.program||r.legacy_program:
    show&&type==='sponsorship'?c.contract.get(r.enrollment_id)?.program:null
  const label=programNames[program]?names[type]+': '+programNames[program]:names[type]
  const sheet=openSheet(ctx,type,title||names[type],show?label:ctx.org.name,show?id:null,defaults)
  if(id&&!r)blocked(sheet,'This record is no longer available. Refresh the organization.')
  else if(show)profile(c,sheet,type,r,defaults)
  else if(financial&&(r||!c.canPay))blocked(sheet,'Only the site owner, admin or treasurer can record new '+type+'s.')
  else if(financial)donationForm(c,sheet,defaults,type)
  else if(!c.canEdit)blocked(sheet,'Your role does not allow changes to this record.')
  else if(type==='promote'&&r)promoteForm(c,sheet,r,defaults)
  else if(type==='promote')blocked(sheet,'Choose an orphan contract first.')
  else if(type==='sponsorship')sponsorshipForm(c,sheet,r,defaults)
  else contactForm(c,sheet,type,defaults)
  sheet.present()
  if(defaults.addContract)sheet.addContract?.()
  else if(defaults.inlineEdit||(isProfile&&defaults.edit))sheet.editProfile?.()
}
