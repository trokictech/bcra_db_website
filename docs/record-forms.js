import {ageAt,ageLimits,enrollmentReview} from './ledger.js?v=stripes9'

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
const tableNames={donor:'donors',beneficiary:'beneficiaries',sponsorship:'sponsorships',donation:'donations',promote:'beneficiaries'}
const names={donor:'Donor',beneficiary:'Beneficiary',sponsorship:'Sponsorship',donation:'Donation',promote:'Student enrollment'}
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
const latest=rows=>ordered(rows,'start_on')[0]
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
function icon(name){
  const d={
    edit:'m16 4 4 4M4 16 17 3q1.6-1.6 3.5 0t0 3.5L7 20l-4 1 1-5Z',plus:'M12 5v14M5 12h14',
    close:'M6 6l12 12M6 18 18 6',next:'m9 6 6 6-6 6',
    donor:'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21a7 7 0 0 1 14 0M16 7l2 2 4-4',
    beneficiary:'M12 21S2 14 2 8a5.5 5.5 0 0 1 10-3.1A5.5 5.5 0 0 1 22 8c0 6-10 13-10 13Z',
    sponsorship:'m10 13 4-4m-6 1-3 3a4.24 4.24 0 0 0 6 6l3-3M16 14l3-3a4.24 4.24 0 0 0-6-6l-3 3',
    donation:'M2 5h20v14H2zM2 9h20M6 14h5',promote:'M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6'
  }
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path=document.createElementNS(svg.namespaceURI,'path')
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',stroke:'currentColor',fill:'none','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}))svg.setAttribute(k,v)
  path.setAttribute('d',d[name])
  svg.append(path)
  return svg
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
function metrics(...pairs){
  return node('div','rf-metrics',...pairs.map(([key,value])=>node('div','',node('span','',key),node('strong','',value))))
}
function row(title,sub,value,open){
  const body=node('span','rf-row-label',node('strong','',title),sub?node('small','',sub):null)
  const el=open?btn('',open,'rf-row'):node('div','rf-row')
  el.append(body)
  if(value!=null && value!=='')el.append(node('span','rf-row-value',value))
  if(open)el.append(icon('next'))
  return el
}
function paymentState(pledged,due){
  const label=!pledged?'No pledge':!due?'Paid':due<pledged?'Partial':'Unpaid'
  const state=!pledged?'flag-amber':!due?'rf-paid':due<pledged?'rf-due flag-amber':'rf-due flag-red'
  return node('span','rf-state row-status '+state,label)
}
function paymentAmount(c,pledged,due){
  if(!pledged)return '—'
  return c.money(due||pledged)+(due&&due<pledged?' due':'')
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
function picker(label,options,id,onPick=()=>{}){
  const input=field(label,'','search',{required:true,placeholder:'Search by name or ID',spellcheck:false})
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
    if(!selected||input.value!==selected.label)invalid(input,'Select a record from the search results.')
    return selected.id
  }
  return input
}

function contractDates(start,end,requiredEnd=false){
  const from=field('Start date',start,'date',{required:true}), to=field('End date',end,'date',{required:requiredEnd})
  const sync=()=>to.min=from.value
  from.oninput=sync
  sync()
  return {from,to,view:pair(from,to),read(){
    if(to.value && to.value<from.value)invalid(to,'End date must be on or after the start date.')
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
  const programOptions=()=>sortOptions(d.enrollments.map(e=>{
    const w=ward.get(e.beneficiary_id)
    return pickOption(e.id,w.display_name,together(programNames[e.program],e.legacy_id,w.city,spanText(e)),w.manager)
  }))
  return {...ctx,d,today,money,donor,ward,contract,sponsor,pledge,gift,campaign,canEdit,canPay,contractsFor,commitments,donorOptions,programOptions}
}

function openSheet(ctx,type,title,mode){
  const dialog=node('dialog','rf-sheet')
  const close=btn('',()=>leave(),'bare rf-close')
  close.setAttribute('aria-label','Close record')
  close.append(icon('close'))
  const heading=node('h2','',title)
  heading.id='rf-title-'+(++serial)
  heading.tabIndex=-1
  dialog.setAttribute('aria-labelledby',heading.id)
  const body=node('div','rf-body'), feedback=node('div','rf-feedback')
  feedback.setAttribute('role','alert')
  const actions=node('div','rf-actions')
  const headline=node('div','rf-headline',heading)
  const form=node('form','rf-shell',node('div','rf-head',
    node('div','rf-head-content',node('div','rf-type',icon(type),mode),headline),close),
    body,node('div','rf-bottom',feedback,actions))
  form.autocomplete='off'
  form.method='post'
  form.onsubmit=e=>e.preventDefault()
  dialog.append(form)
  let dirty=false, busy=false, reviewing=false, activeEditor=null
  function dismiss(){
    dialog.close()
    dialog.remove()
  }
  function leave(then){protect(()=>{dismiss();then?.()})}
  function protect(next){
    if(busy)return
    if(!dirty)return next()
    const question=node('dialog','rf-question')
    question.setAttribute('aria-label','Discard unsaved changes?')
    question.append(node('h3','','Discard unsaved changes?'),
      node('p','','Your changes to this record have not been saved.'),
      node('div','rf-actions',btn('Keep editing',()=>question.close(),''),btn('Discard changes',()=>{question.close();next()},'danger')))
    question.onclose=()=>question.remove()
    document.body.append(question)
    question.showModal()
  }
  dialog.oncancel=e=>{e.preventDefault();if(activeEditor)protect(activeEditor.clear);else leave()}
  dialog.onclick=e=>{
    const r=dialog.getBoundingClientRect()
    if(e.target===dialog && (e.clientX<r.left || e.clientX>r.right))leave()
  }
  dialog.onclose=()=>dialog.remove()
  function dirtyForm(){
    dirty=true
    feedback.textContent=''
  }
  form.oninput=dirtyForm
  form.onchange=dirtyForm
  function go(...args){leave(()=>ctx.open(...args))}
  function buttonFor(label,t,id,defaults,cls='small'){return btn(label,()=>go(t,id,defaults),cls)}
  function inline(trigger,build,id){
    if(busy||activeEditor)return
    const scroll=body.scrollTop
    const slots=editSlots()
    const editor=build(slots)
    form.className='rf-shell rf-editing'
    body.scrollTop=0
    slots.replace(actions)
    function clear(){
      if(busy)return
      slots.restore()
      form.className='rf-shell'
      body.scrollTop=scroll
      activeEditor=null
      feedback.textContent=''
      dirty=false
      form.onsubmit=e=>e.preventDefault()
      trigger.focus({preventScroll:true})
    }
    activeEditor={clear}
    bind('Save',editor.read,null,null,{clear,reopen:()=>ctx.open(type,id,editor.options())})
    editor.focus.focus({preventScroll:true})
  }
  function bind(label,read,review,back,editor){
    const cancel=btn('Cancel',null,'')
    const submit=node('button','primary',review?'Review donation':label)
    submit.type='submit'
    actions.append(cancel,submit)
    const screen=review?node('div','rf-review'):null
    if(screen){
      screen.hidden=true
      body.after(screen)
    }
    let lastRequest='',key
    function edit(){
      reviewing=false
      screen.hidden=true
      body.hidden=false
      submit.textContent='Review donation'
      cancel.textContent='Cancel'
      feedback.textContent=''
      body.focus()
    }
    cancel.onclick=()=>editor?editor.clear():reviewing?edit():leave(back)
    form.onsubmit=async e=>{
      e.preventDefault()
      if(busy)return
      feedback.textContent=''
      try{
        const payload=read()
        if(review&&!reviewing){
          screen.replaceChildren(review(payload))
          screen.hidden=false
          body.hidden=true
          reviewing=true
          submit.textContent=label
          cancel.textContent='Back to edit'
          cancel.focus()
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
        await ctx.save(type,{...payload,idempotency_key:key})
        dirty=false
        dismiss()
        editor?.reopen()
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
  }
  return {body,headline,actions,bind,inline,present,go,buttonFor,leave}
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
function profileNote(text){
  if(!text?.trim())return null
  const lines=text.split(/\r\n?|\n/)
  const copy=node('div','rf-note-copy',text)
  const first=Array.from(lines.slice(0,4).join('\n'))
  if(lines.length<=4&&first.length<=260)return copy
  const short=first.slice(0,260).join('').trimEnd()+'…'
  copy.id='rf-note-'+(++serial)
  let expanded=false
  const toggle=btn('Read full note',()=>{
    expanded=!expanded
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

function profileFields(c,s,type,r){
  const donor=type==='donor'
  const dl=node('dl','rf-facts rf-contact')
  const details=[]
  function detail(key,label,value=r[key],source=''){
    const empty=value==null||value===''
    const slot=node('dd','rf-detail-value',value)
    const title=node('dt','',label)
    if(source)title.append(node('span','rf-source',source))
    const entry=node('div',empty?'rf-detail is-empty':'rf-detail',title,slot)
    entry.setAttribute('data-field',key)
    dl.append(entry)
    details.push({key,label,slot,empty,entry})
  }
  function related([key,label,table,target]){
    const id=r[key+'_id'], linked=c.d[table]?.find(x=>x.id===id)
    const inherited=r[key+'_inherited']
    const source=key!=='city'&&r.city_id&&id&&typeof inherited==='boolean'
      ?(inherited?'From city':'Individual'):''
    const value=linked?btn(linked.name,()=>s.go(target,id),'rf-related'):r[key]
    detail(key,label,value,source)
  }
  if(donor){
    detail('company','Company')
    detail('legacy_id','Donor ID')
    detail('qbid','QuickBooks ID')
  }else if(r.kind==='family'){
    detail('adults','Adults')
    detail('children','Children')
  }else detail('dob','Date of birth',r.dob?together(dateText(r.dob),'Age '+ageAt(r.dob,c.today)):null)
  if(!donor)related(directoryKeys[0])
  detail('email','Email')
  detail('phone','Phone')
  if(donor)detail('city','City')
  detail('address','Address')
  if(!donor)directoryKeys.slice(1).forEach(related)
  detail('notes','Notes',profileNote(r.notes))
  const title='Contact information'
  const section=node('section','rf-block rf-details')
  const header=sectionTitle(title)
  section.append(header,dl)
  if(details.every(({empty})=>empty))section.append(node('p','rf-empty','No contact details recorded.'))
  s.body.append(section)

  function edit(slots){
    const focus=textField(r.kind==='family'?'Family name':'Display name',r.display_name,255,true)
    const directory=donor?null:directoryFields(c,r)
    const fields=details.filter(({key})=>!directory?.inputs[key])
    slots.replace(s.body,section)
    slots.replace(section,sectionTitle(title),focus.rfWrap,dl,...(directory?[directory.view]:[]))
    if(directory)slots.replace(dl,...fields.map(({entry})=>entry))
    const inputs={display_name:focus}
    for(const {key,label,slot} of fields){
      const kind={email:r.email?'text':'email',phone:'tel',address:'textarea',notes:'textarea',
        adults:'number',children:'number',dob:'date'}[key]||'text'
      const limit={phone:100,email:320,address:1000,notes:8000}[key]||255
      const attrs=kind==='date'?{max:c.today}:kind==='number'?{min:0,step:1}:{maxLength:limit}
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
      for(const key of ['adults','children'])if(values[key]!=null)values[key]=Number(values[key])
      return {...values,section:'contact',kind:r.kind,...directory.read()}
    }
    return {focus,read,options:()=>({})}
  }
  if(c.canEdit){
    s.editProfile=()=>s.inline(pencil,edit,r.id)
    const pencil=sectionPencil('contact information',s.editProfile)
    header.append(pencil)
  }
}

/* An enrollment has its own editor. Nothing outside the selected section
   participates in validation or in the data sent to the server. */
function contractSection(c,s,record,e,allowPromotion){
  const label=e?programNames[e.program]+' contract':'Contract missing'
  const section=node('section','rf-block rf-contract')
  const header=sectionTitle(label)
  let term=e&&coverageDates(e)
  const band=contractBand(c.enrollmentFields(record,e))
  if(!e)header.firstElementChild.className='row-status flag-amber'
  else if(contractFlags[band]){
    term=node('span','rf-contract-dates row-status flag-'+contractFlags[band],contractLabels[band],term)
  }
  const list=facts(e?[['Dates',term],['Program ID',e.legacy_id],['School',e.school],['GPA',e.gpa]]:
    [['Original program',programNames[record.legacy_program]],['Program ID',record.legacy_id]])
  list.className='rf-facts rf-contact'
  section.append(header,list)
  if(c.canEdit){
    const run=()=>s.inline(trigger,edit,record.id)
    const trigger=e?sectionPencil(label.toLowerCase(),run):btn('Add contract',run)
    if(!e)s.addContract=run
    header.append(trigger)
    if(allowPromotion){
      const promote=s.buttonFor('Promote to student','promote',record.id,{enrollment_id:e.id},'rf-promote')
      promote.append(icon('next'))
      section.append(promote)
    }
  }
  s.body.append(section)

  function edit(slots){
    const program=e?null:choice('Program',Object.entries(programNames).filter(([k])=>
      (k==='family')===(record.kind==='family')),record.kind==='family'?'family':record.legacy_program==='student'?'student':'orphan')
    const dates=contractDates(e?.start_on||'',e?.end_on)
    const legacy_id=textField('Program ID',e?e.legacy_id:record.legacy_id,255)
    const fields=[sectionTitle(e?label:'Add contract'),...(program?[program.rfWrap]:[]),dates.view,legacy_id.rfWrap]
    const selected=()=>e?.program||program.value
    let school,gpa
    if(selected()==='student'||(!e&&record.kind!=='family')){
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
      const period=dates.read()
      if(e&&(period.start_on!==e.start_on||period.end_on!==(e.end_on||null))&&
        c.d.sponsorships.some(sp=>sp.enrollment_id===e.id&&(sp.start_on<period.start_on||(period.end_on&&sp.end_on>period.end_on))))
        invalid(dates.from,'The contract must cover existing sponsorships.')
      return {...versionOf(record),section:'contract',kind:record.kind,program:selected(),
        ...(e?{enrollment_id:e.id}:{}),...period,...fieldsOf({legacy_id}),
        school:selected()==='student'?school.value.trim()||null:null,
        gpa:selected()==='student'&&gpa.value!==''?Number(gpa.value):null}
    }
    return {focus:program||dates.from,read,options:()=>e?{enrollment_id:e.id}:{}}
  }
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
function profileHistory(title,rows,empty,action,build,keep=()=>false){
  const header=sectionTitle(title,action)
  const list=node('div','rf-period-list')
  const section=node('section','rf-block rf-history rf-periods',header,list)
  if(rows.length)header.firstElementChild.append(node('span','rf-count',rows.length.toLocaleString('en-CA')))
  const compact=rows.map((row,i)=>i<3||keep(row))
  const hidden=compact.filter(show=>!show).length
  let expanded=hidden<2
  const toggle=btn('',()=>{
    expanded=!expanded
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
    toggle.setAttribute('aria-label',label+' '+(title==='Sponsorship history'?'sponsorship periods':title.toLowerCase()))
    toggle.replaceChildren(label,icon('next'))
    list.replaceChildren()
    let previous,firstNew
    for(const [i,row] of rows.entries()){
      if(!expanded&&!compact[i])continue
      const item=build(row,previous,list)
      list.append(item)
      if(!compact[i]&&!firstNew)firstNew=item
      previous=row
    }
    return firstNew
  }
  if(rows.length)render()
  else list.append(node('p','rf-empty',empty))
  return section
}

/* Only consecutive periods with the same enrollment and sponsor
   identities share a heading, even when intervening rows are folded. */
function sponsorshipHistory(c,s,sponsorships,grouped,action){
  let previous,group=0
  const entries=sponsorships.map(r=>{
    const pledges=grouped.get(r.id)||[]
    const co=pledges.map(p=>p.donor_id).filter(id=>id!==r.primary_donor_id).sort()
    const ids=[r.primary_donor_id,...co]
    const key=JSON.stringify([r.enrollment_id,...ids])
    if(key!==previous){group++;previous=key}
    const name=ids.map(id=>c.donor.get(id)?.display_name||'Unknown sponsor').join(' & ')
    const program=programNames[c.contract.get(r.enrollment_id)?.program]
    const pledged=total(pledges),due=pledged-total(pledges,'allocated_minor')
    return {r,group,name,program,pledged,due}
  })
  function build({r,group,name,program,pledged,due},prior,list){
    if(prior?.group!==group)
      list.append(node('div','rf-period-title',node('strong','',name),program?node('span','',program):null))
    const amount=paymentAmount(c,pledged,due)
    const status=paymentState(pledged,due)
    const period=btn('',()=>s.go('sponsorship',r.id),'rf-period')
    period.setAttribute('aria-label',together(name,program,spanText(r),status.textContent,pledged?amount:null))
    period.append(coverageDates(r),node('strong','rf-amount',amount),status,icon('next'))
    return period
  }
  return profileHistory('Sponsorship history',entries,'No sponsorships recorded.',action,build,
    entry=>entry.due!==0||!entry.pledged)
}

function profile(c,s,type,record,defaults){
  const {d,donor,ward,contract,sponsor,pledge,campaign,gift,money,today,canEdit,canPay}=c
  const {body,actions,go,buttonFor}=s
  function shortcut(label,t,opts){
    const button=buttonFor(label,t,null,opts,'rf-add')
    if(t==='sponsorship'){
      button.setAttribute('aria-label',label)
      button.replaceChildren(node('span','','Add',node('span','rf-add-kind',' sponsorship')))
    }
    button.prepend(icon('plus'))
    return button
  }
  const edit=(extra={})=>buttonFor('Edit '+names[type].toLowerCase(),type,record.id,{...extra,edit:true},'')
  const funds=pledges=>{
    const pledged=total(pledges),paid=total(pledges,'allocated_minor')
    const summary=metrics(['Pledged',money(pledged)],['Paid',money(paid)],['Outstanding',money(pledged-paid)])
    if(pledged>paid)summary.lastElementChild.className='has-balance'
    return summary
  }
  const addGift=(donor_id,pledge_id)=>buttonFor(pledge_id?'Record payment':'Record donation','donation',null,{donor_id,pledge_id},'primary')
  if(type==='donor'||type==='beneficiary')body.className='rf-body rf-profile'
  const sponsorLink=(r,commitments)=>{
    const amountMinor=total(commitments),due=amountMinor-total(commitments,'allocated_minor')
    const name=ward.get(r.beneficiary_id)?.display_name
    const role=r.primary_donor_id===record.id?'Primary':'Co-sponsor'
    const term=node('span','rf-donor-term',coverageDates(r),node('span','',role))
    const payment=node('span','rf-payment',paymentAmount(c,amountMinor,due),paymentState(amountMinor,due))
    return row(name,term,payment,()=>go('sponsorship',r.id))
  }
  if(type==='donor'){
    const pledges=d.pledges.filter(p=>p.donor_id===record.id)
    const gifts=ordered(d.donations.filter(g=>g.donor_id===record.id),'received_on')
    const promises=pledges.map(p=>({p,r:sponsor.get(p.sponsorship_id)})).sort((a,b)=>b.r.start_on.localeCompare(a.r.start_on))
    const outstanding=pledges.reduce((sum,p)=>sum+balance(p),0)
    const summary=metrics(['Donated',money(total(gifts))],['Pledged',money(total(pledges))],['Outstanding',money(outstanding)])
    if(outstanding>0)summary.lastElementChild.className='has-balance'
    body.append(summary)
    profileFields(c,s,type,record)
    body.append(profileHistory('Sponsorships',promises,'No sponsorships for this donor.',
      canEdit&&shortcut('Add sponsorship','sponsorship',{donor_id:record.id}),
      ({p,r})=>sponsorLink(r,[p]),({p})=>balance(p)!==0))
    body.append(profileHistory('Donations',gifts,'No donations recorded.',
      canPay&&shortcut('Record donation','donation',{donor_id:record.id}),
      g=>{
        const amount=balance(g)>0?node('span','rf-payment',money(g.amount_minor),
          node('span','rf-state row-status flag-amber',money(balance(g))+' unallocated')):money(g.amount_minor)
        return row(dateText(g.received_on),g.reference,amount,()=>go('donation',g.id))
      }))
  }else if(type==='beneficiary'){
    const contracts=c.contractsFor(record.id)
    const active=contracts.find(x=>x.id===defaults.enrollment_id)||contracts.find(e=>e.start_on<=today&&(!e.end_on||e.end_on>=today))||contracts[0]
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
    if(review.ageBand==='missing')body.append(node('p','rf-age-notice row-status flag-amber','Missing date of birth'))
    else if(review.ageBand){
      const reached=review.ageBand==='reached'
      const birthday=(reached?'Turned ':'Turns ')+review.limit+' on '+dateText(review.limitDate)
      body.append(node('p','rf-age-notice row-status '+(reached?'flag-red':'flag-amber'),
        'Age '+review.age+' · '+birthday+' · '+programNames[review.program]+' program'))
    }
    profileFields(c,s,type,record)
    for(const e of contracts){
      const promote=e.program==='orphan'&&!contracts.some(next=>next.program==='student'&&next.start_on>e.start_on)
      contractSection(c,s,record,e,promote)
    }
    if(!active)contractSection(c,s,record,null,false)
    let action
    if(canEdit){
      const preferred=contracts.find(e=>e.start_on<=today&&(!e.end_on||e.end_on>=today))||contracts[0]
      action=shortcut('Add sponsorship','sponsorship',preferred?nextCoverage(c,preferred,sponsorships):{beneficiary_id:record.id})
    }
    body.append(sponsorshipHistory(c,s,sponsorships,grouped,action))
  }else if(type==='sponsorship'){
    const pledges=c.commitments(record)
    const e=contract.get(record.enrollment_id)
    body.append(funds(pledges),block('Sponsorship period',row(ward.get(record.beneficiary_id)?.display_name,
      together(programNames[e.program],spanText(record)),null,()=>go('beneficiary',record.beneficiary_id,{enrollment_id:e.id}))))
    for(const p of pledges){
      const receipts=d.donation_allocations.filter(a=>a.pledge_id===p.id)
      const payments=receipts.map(a=>({amount_minor:a.amount_minor,donation:gift.get(a.donation_id)})).sort((a,b)=>b.donation.received_on.localeCompare(a.donation.received_on))
      const part=block(p.donor_id===record.primary_donor_id?'Primary sponsor':'Co-sponsor',
        row(donor.get(p.donor_id)?.display_name,campaign.get(p.campaign_id)?.name,
          node('span','rf-payment',money(p.amount_minor),paymentState(Number(p.amount_minor),balance(p))),()=>go('donor',p.donor_id)),
        facts([['Committed',p.made_on?dateText(p.made_on):null],['Paid',money(p.allocated_minor)],['Outstanding',money(balance(p))],['Transaction ID',p.legacy_transid]]))
      if(payments.length)part.append(timeline('Payment history',payments,({amount_minor,donation})=>row(dateText(donation.received_on),donation.reference,money(amount_minor),()=>go('donation',donation.id))))
      if(canPay&&balance(p)>0)part.append(node('div','rf-row-actions',addGift(p.donor_id,p.id)))
      body.append(part)
    }
    if(canEdit){
      if(total(pledges,'allocated_minor')===0)actions.append(edit())
      else body.append(node('p','rf-empty','Recorded payments protect the original sponsorship terms.'))
      actions.append(buttonFor('Renew sponsorship','sponsorship',null,{renew_id:record.id},'primary'))
    }
  }else if(type==='donation'){
    const allocations=d.donation_allocations.filter(a=>a.donation_id===record.id)
    const unallocated=balance(record)
    body.append(block(record.import_key?.startsWith('db_old:paid:')?'Legacy pledge settlement':'Donation',row(donor.get(record.donor_id)?.display_name,dateText(record.received_on),money(record.amount_minor),()=>go('donor',record.donor_id)),
      facts([['Reference',record.reference],['Allocated',money(record.allocated_minor)],['Unallocated',
        unallocated>0?node('span','row-status flag-amber',money(unallocated)):money(unallocated)]])))
    body.append(timeline('Allocation details',allocations,a=>{
      const p=pledge.get(a.pledge_id), sp=sponsor.get(p?.sponsorship_id)
      const caption=campaign.get(a.campaign_id)?.name
      if(sp)return row(ward.get(sp.beneficiary_id)?.display_name,together(caption,spanText(sp)),money(a.amount_minor),()=>go('sponsorship',sp.id))
      return row(caption,'Campaign gift',money(a.amount_minor))
    },'No allocations recorded.'))
    if(canPay)actions.append(addGift(record.donor_id))
  }
  if(!actions.childElementCount&&type!=='donor'&&type!=='beneficiary')actions.append(btn('Done',()=>s.leave(),'primary'))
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
  const help=node('small','rf-hint rf-assignment-help',
    '“From city” follows the city’s assignments automatically. Choose a name to assign it to this beneficiary only. Changing cities resets both choices.')
  help.id='rf-assignment-help-'+(++serial)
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
    inputs[key].setAttribute('aria-describedby',help.id)
    inputs[key].rfWrap.setAttribute('data-field',key)
    fallback[key]=inputs[key].firstChild
  }
  const city=()=>records.city.get(inputs.city.value)
  function defaults(reset){
    for(const key of ['manager','local_organization']){
      const assigned=records[key].get(city()?.[key+'_id'])
      fallback[key].textContent=city()?'From city · '+(assigned?.name||'Unassigned'):'Unassigned'
      if(reset)inputs[key].value=''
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
  return {inputs,read,view:node('div','rf-linked',inputs.city.rfWrap,pair(inputs.manager,inputs.local_organization),help)}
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
  const contact=block('Contact information',pair(shared.email,shared.phone),shared.address,shared.city)
  const notes=block('Additional information',shared.notes)
  function common(){
    if(!shared.display_name.value.trim())invalid(shared.display_name,'Enter a name.')
    return fieldsOf(shared)
  }
  s.body.append(identity)
  if(donor){
    const company=textField('Company','',255), legacy_id=textField('Donor ID','',255), qbid=textField('QuickBooks ID','',255)
    identity.append(company.rfWrap,pair(legacy_id,qbid))
    s.body.append(contact,notes)
    s.bind('Add donor',()=>({...common(),...fieldsOf({company,legacy_id,qbid})}))
    return
  }
  const program=choice('Program',Object.entries(programNames),opts.program||'orphan')
  const dob=field('Date of birth','','date',{max:c.today})
  const adults=field('Adults','','number',{min:0,step:1})
  const children=field('Children','','number',{min:0,step:1})
  const family=pair(adults,children)
  const dates=contractDates(opts.start_on||c.today)
  const legacy_id=textField('Program ID','',255)
  const directory=directoryFields(c,null)
  contact.append(directory.view)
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
  s.body.append(block('Program contract',dates.view,legacy_id,study),contact,notes)
  s.bind('Add beneficiary',()=>{
    const isFamily=program.value==='family'
    const period=dates.read()
    return {...common(),...period,...directory.read(),...fieldsOf({legacy_id}),program:program.value,
      kind:isFamily?'family':'person',dob:isFamily?null:dob.value||null,
      adults:isFamily&&adults.value!==''?Number(adults.value):null,children:isFamily&&children.value!==''?Number(children.value):null,
      school:school.disabled?null:school.value.trim()||null,gpa:gpa.disabled||gpa.value===''?null:Number(gpa.value)}
  })
}

function promoteForm(c,s,r,opts){
  const contracts=c.contractsFor(r.id)
  const e=contracts.find(x=>x.program==='orphan'&&(!opts.enrollment_id||x.id===opts.enrollment_id))
  if(!e||contracts.some(x=>x.program==='student'&&x.start_on>e.start_on))return blocked(s,'No orphan contract is eligible for promotion.')
  const covered=c.d.sponsorships.filter(x=>x.enrollment_id===e.id)
  const last=ordered(covered,'end_on')[0]
  const earliest=moveDays(last?.end_on||e.start_on,1)
  const dates=contractDates(opts.start_on||[earliest,c.today].sort().pop(),'')
  dates.from.min=earliest
  const legacy_id=textField('Student ID','',255)
  const school=textField('School','',255), gpa=field('GPA','','number',{min:0,max:9999.99,step:0.01})
  const message=node('p','rf-caution')
  function update(){
    if(!dates.from.value)return
    message.textContent='The orphan contract will end on '+dateText([moveDays(dates.from.value,-1),e.end_on].filter(Boolean).sort()[0])+'. Existing sponsorships and payments will stay in the history.'
  }
  dates.from.addEventListener('input',update)
  update()
  s.body.append(block('Orphan program',facts([['Beneficiary',r.display_name],['Current contract',spanText(e)],['Covered through',last?dateText(last.end_on):null]])),
    block('Student contract',dates.view,legacy_id,pair(school,gpa),message))
  s.bind('Promote to student',()=>({...versionOf(r),enrollment_id:e.id,...dates.read(),...fieldsOf({legacy_id,school}),gpa:gpa.value?Number(gpa.value):null}),null,()=>c.open('beneficiary',r.id))
}

function blocked(s,reason,action){
  s.body.append(node('p','rf-caution',reason))
  s.actions.append(btn('Close',()=>s.leave(),''))
  if(action)s.actions.append(action)
}
function sponsorshipForm(c,s,r,opts){
  if(opts.beneficiary_id&&!c.contractsFor(opts.beneficiary_id).length)
    return blocked(s,'This beneficiary needs a program contract before a sponsorship can start.',
      s.buttonFor('Add contract','beneficiary',opts.beneficiary_id,{addContract:true},'primary'))
  const donors=c.donorOptions(), programs=c.programOptions()
  if(!donors.length)return blocked(s,'Add a donor before creating a sponsorship.',s.buttonFor('Add donor','donor',null,{},'primary'))
  if(!programs.length)return blocked(s,'Add a beneficiary with a program contract first.',s.buttonFor('Add beneficiary','beneficiary',null,{},'primary'))
  const renew=c.sponsor.get(opts.renew_id)
  const base=r||renew
  const existing=base?c.commitments(base):[]
  if(r&&existing.some(p=>Number(p.allocated_minor)>0))return blocked(s,'Recorded payments protect the original terms. Use renewal to create the next period.')
  if(existing.length>2)return blocked(s,'This sponsorship has more than two donors and needs review before editing.')
  const enrollment=base?.enrollment_id||opts.enrollment_id||c.contractsFor(opts.beneficiary_id)[0]?.id
  const e=c.contract.get(enrollment)
  const suggested=renew?moveDays(renew.end_on,1):opts.start_on||c.today
  const periods=applicableCycles(c.d.org_cycles||[],suggested)
  const first=periods[0]
  const start=r?.start_on||opts.start_on||(renew?suggested:[e?.start_on,first?.start_on||suggested].filter(Boolean).sort().pop())
  const end=r?.end_on||opts.end_on||first?.end_on||(renew?moveDays(start,Math.round((Date.parse(renew.end_on)-Date.parse(renew.start_on))/86400000)):'')
  const dates=contractDates(start,end,true)
  const campaign=choice('Campaign',c.d.campaigns.map(v=>[v.id,v.name]),existing[0]?.campaign_id||opts.campaign_id)
  const alert=node('div','rf-advice')
  const participant=picker('Beneficiary and contract',programs,enrollment,()=>syncProgram(true))
  participant.disabled=!!r
  function syncProgram(auto){
    const contract=c.contract.get(participant.key())
    dates.from.min=contract?.start_on||''
    dates.to.max=dates.from.max=contract?.end_on||''
    if(auto&&contract){
      const preferred=c.d.campaigns.find(v=>v.name.toLowerCase()===contract.program+' sponsorship')
      if(preferred)campaign.value=preferred.id
      if(dates.from.value<contract.start_on)dates.from.value=contract.start_on
      if(contract.end_on&&dates.to.value>contract.end_on&&contract.end_on>=dates.from.value)dates.to.value=contract.end_on
      dates.to.min=dates.from.value
    }
    showNotice()
  }
  function showNotice(){
    alert.replaceChildren()
    const contract=c.contract.get(participant.key())
    if(!contract||!dates.to.value)return
    const warn=ageNotice(c.ward.get(contract.beneficiary_id),contract.program,dates.to.value)
    if(warn)alert.append(warn)
  }
  dates.to.oninput=showNotice
  const shortcuts=node('div','rf-chips')
  for(const p of periods.slice(0,3)){
    shortcuts.append(btn(spanText(p),()=>{
      dates.from.value=p.start_on
      dates.to.value=p.end_on
      dates.from.dispatchEvent(new Event('input',{bubbles:true}))
      showNotice()
    },'rf-chip'))
  }
  syncProgram(!base&&!opts.campaign_id)
  s.body.append(block('Sponsorship period',participant,dates.view,shortcuts,alert,campaign))
  if(renew)s.body.prepend(node('p','rf-info','Renewing '+spanText(renew)+'. New pledges begin unpaid. Review dates and amounts before saving.'))
  function pledgeFields(label,p,id){
    const person=picker(label,donors,p?.donor_id||id)
    const value=amount('Pledge ('+c.org.currency+')',p?.amount_minor)
    const made=field('Commitment date',r?p?.made_on:c.today,'date')
    const view=block(label,person,pair(value,made))
    const read=()=>({donor_id:person.selectedID(),amount_minor:asMinor(value),made_on:made.value||null})
    return {view,read,person}
  }
  const prime=pledgeFields('Primary sponsor',existing[0],opts.donor_id)
  const second=pledgeFields('Co-sponsor',existing[1],opts.co_donor_id)
  const toggle=btn('',()=>{co(second.view.hidden);toggle.dispatchEvent(new Event('change',{bubbles:true}))})
  function co(active){
    second.view.hidden=!active
    for(const input of second.view.querySelectorAll('input'))input.disabled=!active
    toggle.textContent=active?'Remove co-sponsor':'+ Add co-sponsor'
    toggle.setAttribute('aria-expanded',String(active))
  }
  co(!!(existing[1]||opts.co_donor_id))
  s.body.append(prime.view,second.view,node('div','rf-row-actions',toggle))
  s.bind(r?'Save changes':renew?'Renew sponsorship':'Add sponsorship',()=>{
    const enrollment_id=participant.selectedID(), contract=c.contract.get(enrollment_id)
    const period=dates.read()
    const clash=c.d.sponsorships.find(other=>other.id!==r?.id&&other.beneficiary_id===contract.beneficiary_id&&other.start_on<=period.end_on&&other.end_on>=period.start_on)
    if(clash)invalid(dates.from,'This period overlaps the sponsorship for '+spanText(clash)+'.')
    const pledges=[prime.read()]
    if(!second.view.hidden){
      pledges.push(second.read())
      if(pledges[0].donor_id===pledges[1].donor_id)invalid(second.person,'Choose a different co-sponsor.')
    }
    return {...versionOf(r),enrollment_id,...period,campaign_id:campaign.value,pledges}
  },null,base?()=>c.open('sponsorship',base.id):null)
}

function donationForm(c,s,opts){
  const donors=c.donorOptions(), d=c.d
  if(!donors.length)return blocked(s,'Add a donor before recording a donation.',c.canEdit?s.buttonFor('Add donor','donor',null,{},'primary'):null)
  const original=c.pledge.get(opts.pledge_id)
  if(opts.pledge_id&&(!original||balance(original)<=0))return blocked(s,'This pledge has no outstanding balance.')
  const donor=picker('Donor',donors,original?.donor_id||opts.donor_id,()=>reset())
  const date=field('Received on',opts.received_on||c.today,'date',{required:true,max:c.today})
  const reference=textField('Reference',opts.reference,500)
  const lines=node('div','rf-splits'), rows=[]
  const due=node('strong','rf-total'), split=btn('+ Split donation',()=>{if(rows.length<100){addLine();mark()}})
  function mark(){lines.dispatchEvent(new Event('change',{bubbles:true}))}
  function pledgeLabel(p){
    const sp=c.sponsor.get(p.sponsorship_id)
    return together(c.ward.get(sp.beneficiary_id)?.display_name,spanText(sp),c.money(balance(p))+' due')
  }
  function getTotal(){
    const value=rows.reduce((sum,r)=>{
      const [units,part='']=r.value.value.trim().replace(',','.').split('.')
      return sum+Number(units+part.padEnd(2,'0'))
    },0)
    split.disabled=!donor.key()||rows.length>=100
    due.textContent=Number.isSafeInteger(value)&&value>0?c.money(value):'—'
  }
  function addLine(pledge=null,campaign=null,minor=null){
    const open=ordered(d.pledges.filter(p=>p.donor_id===donor.key()&&balance(p)>0),'made_on')
    const select=node('select')
    const groups=[['Sponsorship payments',open.map(p=>['p'+p.id,pledgeLabel(p)])],['Campaign gifts',d.campaigns.map(g=>['c'+g.id,g.name])]]
    select.required=true
    select.add(new Option('Choose a pledge or campaign',''))
    for(const [label,options] of groups){
      if(!options.length)continue
      const group=node('optgroup')
      group.label=label
      for(const [value,text] of options)group.append(new Option(text,value))
      select.add(group)
    }
    const key=pledge?'p'+pledge.id:campaign?'c'+campaign:''
    select.value=key
    control('Apply to',select)
    const value=amount('Amount ('+c.org.currency+')',pledge?balance(pledge):minor)
    const hint=node('p','rf-note')
    const line=node('div','rf-split',select.rfWrap)
    const item={select,value,line}
    function update(){
      const p=select.value.startsWith('p')?c.pledge.get(select.value.slice(1)):null
      hint.textContent=p?pledgeLabel(p):''
      value.value=p?humanAmount(balance(p)):''
      getTotal()
    }
    select.onchange=update
    if(pledge)hint.textContent=pledgeLabel(pledge)
    value.oninput=getTotal
    const group=node('div','rf-split-size',value.rfWrap)
    if(rows.length)group.append(btn('Remove',()=>{
      line.remove()
      rows.splice(rows.indexOf(item),1)
      getTotal()
      mark()
    },'small danger'))
    rows.push(item)
    line.append(hint,group)
    lines.append(line)
    getTotal()
  }
  function reset(p=null,campaign=null,minor=null){
    rows.length=0
    lines.replaceChildren()
    split.disabled=!donor.key()
    if(!donor.key()){
      lines.append(node('p','rf-empty','Choose a donor to see open pledges and campaigns.'))
      getTotal()
      return
    }
    const general=d.campaigns.find(g=>g.name==='General donations')||d.campaigns[0]
    const hasUnpaid=d.pledges.some(v=>v.donor_id===donor.key()&&balance(v)>0)
    addLine(p,campaign||(!hasUnpaid?general?.id:null),minor)
  }
  reset(original,opts.campaign_id,opts.amount_minor)
  s.body.append(block('Payment details',donor,pair(date,reference)),block('Allocation',lines,
    node('div','rf-between',split,node('div','rf-total-wrap',node('span','','Total'),due))))
  s.bind('Record donation',()=>{
    const donor_id=donor.selectedID()
    const seen=new Set()
    const allocations=rows.map(({select,value})=>{
      const key=select.value
      if(!key||seen.has(key))invalid(select,'Choose a different pledge or campaign for each line.')
      seen.add(key)
      const p=key.startsWith('p')?c.pledge.get(key.slice(1)):null
      const campaign_id=p?.campaign_id||key.slice(1)
      const amount_minor=asMinor(value)
      if(p&&amount_minor>balance(p))invalid(value,'The outstanding balance is '+c.money(balance(p))+'. Split any remaining amount.')
      const campaign=c.campaign.get(campaign_id)
      if(!campaign||(campaign.start_on&&campaign.start_on>date.value)||(campaign.end_on&&campaign.end_on<date.value))
        invalid(select,'Choose a campaign active on the payment date.')
      return {campaign_id,amount_minor,...(p?{pledge_id:p.id}:{})}
    })
    if(!allocations.length)throw Error('Choose a pledge or campaign.')
    const amount_minor=total(allocations)
    if(!Number.isSafeInteger(amount_minor)||amount_minor>999999999999999)throw Error('The total exceeds the supported range.')
    return {donor_id,received_on:date.value,reference:reference.value.trim()||null,amount_minor,
      ...(allocations.length===1?allocations[0]:{allocations})}
  },payload=>{
    const review=block('Review donation',facts([['Donor',c.donor.get(payload.donor_id)?.display_name],
      ['Date',dateText(payload.received_on)],['Reference',payload.reference],['Total',c.money(payload.amount_minor)]]))
    for(const a of payload.allocations||[payload]){
      const p=c.pledge.get(a.pledge_id)
      review.append(row(c.campaign.get(a.campaign_id)?.name,p?pledgeLabel(p):'Campaign gift',c.money(a.amount_minor)))
    }
    review.append(node('p','rf-caution','Check these details before saving. Recorded donations cannot be edited.'))
    return review
  })
}

export function openRecord(ctx,type,id=null,defaults={}){
  if(!Object.hasOwn(tableNames,type))throw Error('Unknown record type.')
  const c=context(ctx), r=id?c.d[tableNames[type]].find(item=>item.id===id):null
  const isProfile=type==='donor'||type==='beneficiary'
  const show=r&&type!=='promote'&&(isProfile||!defaults.edit)
  const title=show?(r.display_name||(type==='donation'?c.money(r.amount_minor):c.ward.get(r.beneficiary_id)?.display_name)):
    type==='promote'?'Promote to student':type==='donation'?'Record donation':
    type==='sponsorship'&&defaults.renew_id?'Renew sponsorship':(id?'Edit ':'Add ')+names[type].toLowerCase()
  const sheet=openSheet(ctx,type,title||names[type],show?names[type]:ctx.org.name)
  if(id&&!r)blocked(sheet,'This record is no longer available. Refresh the organization.')
  else if(show)profile(c,sheet,type,r,defaults)
  else if(type==='donation'&&(r||!c.canPay))blocked(sheet,'Only the site owner, admin or treasurer can record new donations.')
  else if(type!=='donation'&&!c.canEdit)blocked(sheet,'Your role does not allow changes to this record.')
  else if(type==='donation')donationForm(c,sheet,defaults)
  else if(type==='promote'&&r)promoteForm(c,sheet,r,defaults)
  else if(type==='promote')blocked(sheet,'Choose an orphan contract first.')
  else if(type==='sponsorship')sponsorshipForm(c,sheet,r,defaults)
  else contactForm(c,sheet,type,defaults)
  sheet.present()
  if(defaults.addContract)sheet.addContract?.()
  else if(defaults.inlineEdit||(isProfile&&defaults.edit))sheet.editProfile?.()
}
