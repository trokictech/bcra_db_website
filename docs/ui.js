import {login, activate, logout, call, resume, site} from './connection.js'

const $ = id => document.getElementById(id)
const roles = {admin:'Admin', treasurer:'Treasurer', staff:'Staff', owner:'Site owner', none:'No access', revoke:'No access'}
const icons = {
  mail:'M3 5h18v14H3z M3 6l9 7 9-7',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  eye:'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1 -6 0a3 3 0 1 1 6 0',
  conceal:'M3 3l18 18 M9 5.4Q16 3 22 12l-3.6 4.3 M5.8 7.4 2 12q5 8 13 6.4',
  arrow:'M3 12h17m-7-7 7 7-7 7',
  back:'M21 12H4m7-7-7 7 7 7',
  plus:'M4 12h16M12 4v16',
  close:'M5 5l14 14M5 19 19 5',
  shield:'M12 2Q7 5 4 5v7q0 6 8 10 8-4 8-10V5q-3 0-8-3 M9 12l2 2 4-4',
  exit:'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
  organization:'M3 21h18M5 21V4h10v17m0-12h4v12M8 8h.5m3 0h.5m-4 4h.5m3 0h.5M9 21v-5h2v5',
  people:'M2 20v-2a6 5 0 0 1 12 0v2 M8 10a3.5 3.5 0 1 1 0-7 3.5 3.5 0 1 1 0 7M16 4a3 3 0 1 1 0 6M16 13q6 0 6 7',
  heart:'M12 21C10 19 2 13 2 8A5.3 5.3 0 0 1 12 6 5.3 5.3 0 0 1 22 8C22 13 14 19 12 21Z',
  funds:'M3 6h18v13H3z M15 10h6v5h-6a2.5 2.5 0 0 1 0-5 M4 6l13-4v4',
  archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
  restore:'M5 5v5h5M5 10a8 8 0 1 1 1 7',
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path = document.createElementNS(svg.namespaceURI,'path')
  for (const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})) svg.setAttribute(k,v)
  path.setAttribute('d',icons[name])
  svg.append(path)
  return svg
}
function el(tag, css='', ...content) {
  const n=document.createElement(tag)
  if (css) n.className=css
  n.append(...content)
  return n
}
function button(text,css,onClick,symbol) {
  const b=el('button',css,text)
  b.type='button'
  if(symbol) b.prepend(icon(symbol))
  b.onclick=onClick
  return b
}
function message(target, value='', error=false) {
  target.className=value ? 'status'+(error?' error':'') : ''
  target.textContent=value
}
const inform=(text,error=false)=>message($('notice'),text,error)
const failure=e=>e?.message || 'Unable to complete this request. Try again.'
let activating=false, directory, archived=false, viewToken=0
const modal=$('modal'), review=$('confirm-modal'), form=$('credentials')
document.querySelectorAll('[data-icon]').forEach(n=>n.append(icon(n.dataset.icon)))

function visibility(button, visible) {
  const input=button.previousElementSibling
  input.type=visible?'text':'password'
  button.setAttribute('aria-label',(visible?'Hide':'Show')+(input.id==='confirm'?' confirmation':'')+' password')
  button.replaceChildren(icon(visible?'conceal':'eye'))
}
for(const b of form.querySelectorAll('.reveal')) b.onclick=()=>visibility(b,b.previousElementSibling.type==='password')
function mode(next) {
  activating=next
  $('sign-in').setAttribute('aria-pressed',String(!next))
  $('activate').setAttribute('aria-pressed',String(next))
  $('welcome').textContent=next?'Activate account':'Welcome back'
  $('intro').textContent=next?'Use the email your administrator approved.':'Sign in to access your organization.'
  $('repeat').hidden=$('confirm').disabled=!next
  $('confirm').required=next
  $('confirm').setCustomValidity('')
  $('password').minLength=next?15:1
  $('password').autocomplete=next?'new-password':'current-password'
  $('password').placeholder=next?'15–128 characters':'Enter your password'
  $('password').value=$('confirm').value=''
  $('enter').firstElementChild.textContent=next?'Activate account':'Sign in'
  $('hint').textContent=next?'Activation requires a verified email and assigned access.':'Need access? Contact your organization admin.'
  for(const b of form.querySelectorAll('.reveal')) visibility(b,false)
  message($('login-message'))
}
function busyAuth(flag) {
  for(const id of ['enter','sign-in','activate']) $(id).disabled=flag
  form.setAttribute('aria-busy',String(flag))
}
$('sign-in').onclick=()=>{if(activating) mode(false)}
$('activate').onclick=()=>{if(!activating) mode(true)}
form.oninput=()=>$('confirm').setCustomValidity('')
form.onsubmit=async e=>{
  e.preventDefault()
  if($('enter').disabled)return
  const email=$('email').value.trim(), password=$('password').value
  if(activating && password!==$('confirm').value){
    $('confirm').setCustomValidity('Passwords do not match.')
    $('confirm').reportValidity()
    return
  }
  busyAuth(true)
  message($('login-message'),activating?'Activating account…':'Signing in…')
  try {
    const result=await (activating?activate:login)(email,password)
    if(result) enter(result)
    else {
      mode(false)
      message($('login-message'),'Check your inbox for a verification link. After verification, return here to sign in.')
    }
  } catch(err){message($('login-message'),failure(err),true)}
  finally{busyAuth(false)}
}
$('exit').onclick=async()=>{
  $('exit').disabled=true
  try {await logout();leave()}
  catch(err){leave();message($('login-message'),failure(err),true)}
  finally{$('exit').disabled=false}
}
function leave(){
  ++viewToken
  directory=null
  archived=false
  for(const d of [modal,review]){d.close();d.replaceChildren()}
  $('view').replaceChildren()
  $('identity').replaceChildren()
  inform('')
  $('app').hidden=true
  $('access').hidden=false
  form.reset()
  mode(false)
}
function enter(result){
  directory=result
  form.reset()
  $('access').hidden=true
  $('app').hidden=false
  $('identity').replaceChildren(result.email)
  if(result.site_owner)$('identity').append(el('small','','Site owner'))
  renderDirectory()
}
function showView(...parts){
  inform('')
  $('view').replaceChildren(...parts)
  const title=$('view').querySelector('h1')
  title.tabIndex=-1
  title.focus({preventScroll:true})
  window.scrollTo(0,0)
  return ++viewToken
}
async function refresh(note=''){
  const token=viewToken
  try {
    const result=await call('directory')
    if(token!==viewToken) return
    enter(result)
    inform(note)
  } catch(err){
    if(token!==viewToken)return
    if(note)renderDirectory()
    inform([note,'Could not refresh the organization list.',failure(err)].join(' '),true)
  }
}
const controls=(org)=>directory.site_owner || org.role==='admin'
function manage(org){
  const actions=el('div','cluster')
  if(controls(org)&&!org.archived)actions.append(button('People','',()=>showPeople(org),'people'))
  if(directory.site_owner)actions.append(button(org.archived?'Restore':'Archive',org.archived?'primary':'',()=>changeStatus(org),org.archived?'restore':'archive'))
  return actions
}
function renderDirectory(){
  const groups=directory.organizations
  const head=el('div','row',el('h1','','Organizations'))
  if(directory.site_owner)head.append(button('New organization','primary',createOrganization,'plus'))
  const tabs=el('div','tools')
  if(directory.site_owner)for(const value of [false,true]){
    const n=groups.filter(org=>org.archived===value).length
    const t=button((value?'Archived':'Active')+' ('+n+')','',()=>{archived=value;renderDirectory()})
    t.setAttribute('aria-pressed',String(archived===value))
    tabs.append(t)
  }
  const cards=el('div','cards')
  for(const org of groups.filter(org=>org.archived===archived)){
    const top=el('div','row',el('span','symbol',icon('organization')),el('span','tag',archived?'Archived':roles[org.role]))
    const info=el('div','',top,el('h3','',org.name),el('p','',org.currency+' · '+(archived?'Access suspended':'Organization currency')))
    const actions=manage(org)
    if(!archived){
      const open=button('Open','primary',()=>showSummary(org))
      open.append(icon('arrow'))
      actions.prepend(open)
    }
    cards.append(el('article','card',info,actions))
  }
  if(!cards.childElementCount)cards.append(el('p','',archived?'No archived organizations.':'You have no active organizations.'))
  showView(head,tabs,cards)
}
async function showSummary(org){
  const back=button('Organizations','back',()=>refresh(),'back')
  const body=el('div','',el('p','panel','Loading summary…'))
  const token=showView(back,el('h1','',org.name),el('div','info',el('span','tag',roles[org.role]),org.currency),body)
  try{
    const data=await call('summary',{org_id:org.id})
    if(viewToken!==token)return
    const figures=el('div','figures')
    for(const [field,label,symbol] of [['donors','Donors','people'],['beneficiaries','Beneficiaries','heart'],['donations','Donations','funds']]){
      figures.append(el('div','card',el('div','row',label,icon(symbol)),el('strong','',data[field].toLocaleString())))
    }
    const cycles=el('div','info')
    for(const cycle of data.cycles)cycles.append(el('span','tag',cycle.name))
    if(!data.cycles.length)cycles.append('No sponsorship cycles configured.')
    body.replaceChildren(figures,el('section','panel',el('h3','','Sponsorship cycles'),cycles))
    if(controls(org))body.append(el('section','panel row',el('h3','','Organization settings'),manage(org)))
  }catch(err){
    if(viewToken!==token)return
    body.replaceChildren(el('div','panel row',el('p','',failure(err)),button('Retry','',()=>showSummary(org))))
  }
}
function openDialog(title,org=null,d=modal){
  const close=button('','bare',()=>d.close(),'close')
  close.setAttribute('aria-label','Close')
  const heading=el('h2','',title)
  heading.id=d===modal?'modal-title':'review-title'
  const header=el('div','',heading)
  if(org)header.append(el('p','org-name',org.name))
  const body=el('div','dialog-body'), feedback=el('div')
  feedback.setAttribute('role','status')
  d.className=''
  d.replaceChildren(el('div','dialog-head',header,close),body,feedback)
  d.oncancel=e=>{if(d.getAttribute('aria-busy')==='true')e.preventDefault()}
  return {body,feedback,d}
}
async function guard(ctx,action){
  const {feedback,d}=ctx
  if(d.getAttribute('aria-busy')==='true')return
  const controls=[...d.querySelectorAll('button,input,select')].filter(n=>!n.disabled)
  d.setAttribute('aria-busy','true')
  controls.forEach(n=>n.disabled=true)
  message(feedback,'Working…')
  try{await action();message(feedback)}
  catch(err){message(feedback,failure(err),true)}
  finally{controls.forEach(n=>n.disabled=false);d.removeAttribute('aria-busy')}
}
function operation(ctx,submitText,fn,danger=false){
  const f=el('form')
  const actions=el('div','actions',button('Cancel','',()=>ctx.d.close()),el('button',danger?'danger':'primary',submitText))
  f.append(actions)
  f.onsubmit=e=>{e.preventDefault();guard(ctx,fn)}
  ctx.body.append(f)
  return f
}
function select(values,current){
  const s=el('select')
  for(const [k,v] of Object.entries(values)) s.add(new Option(v,k,false,k===current))
  return s
}
function field(label,id,input){
  const l=el('label','',label)
  input.id=l.htmlFor=id
  input.required=true
  return el('div','',l,input)
}
function createOrganization(){
  const ctx=openDialog('New organization')
  const name=el('input')
  name.minLength=2
  name.maxLength=160
  name.autofocus=true
  const currency=select({CAD:'CAD · Canadian dollar',USD:'USD · US dollar',EUR:'EUR · Euro',BAM:'BAM · Convertible mark',GBP:'GBP · Pound sterling'},'CAD')
  const f=operation(ctx,'Create organization',async()=>{
    await call('create',{name:name.value.trim(),currency:currency.value})
    modal.close()
    archived=false
    await refresh('Organization created.')
  })
  f.prepend(field('Organization name','org-name',name),field('Currency','currency',currency))
  modal.showModal()
}
function changeStatus(org){
  const action=org.archived?'restore':'archive', label=org.archived?'Restore':'Archive'
  const ctx=openDialog(label+' organization',org)
  const confirm=el('input')
  confirm.autocomplete='off'
  confirm.autofocus=true
  confirm.spellcheck=false
  const f=operation(ctx,label,async()=>{
    if(confirm.value!==org.name)throw Error('Enter the organization name exactly as shown.')
    await call(action,{org_id:org.id,version:org.version,confirm_name:confirm.value})
    modal.close()
    archived=!org.archived
    await refresh(org.archived?'Organization restored.':'Organization archived.')
  },!org.archived)
  f.prepend(el('p','',org.archived?'Restoring gives members access again with their previous roles.':'Archiving suspends access and preserves existing records and assignments.'),field('Type the exact organization name to confirm','confirm-name',confirm))
  modal.showModal()
}
function roleSelect(value){
  const options={staff:roles.staff,treasurer:roles.treasurer}
  if(directory.site_owner)options.admin=roles.admin
  return select(options,value)
}
function showPeople(org){
  const ctx=openDialog('People',org)
  modal.className='wide'
  modal.showModal()
  const list=el('div','people-list')
  ctx.body.append(list)
  let loadId=0
  async function load(note=''){
    const request=++loadId
    try{
      const people=await call('people',{org_id:org.id})
      if(request!==loadId || !ctx.body.isConnected || !modal.open)return
      list.replaceChildren()
      if(!people.length)list.append(el('p','','No organization roles assigned.'))
      for(const person of people){
        const {email,role,pending}=person
        const row=el('div','person',el('span','email',email))
        if(pending)row.append(el('span','tag pending','Pending'))
        if((!directory.site_owner && role==='admin') || email.toLowerCase()===directory.email.toLowerCase()){
          row.append(el('span','tag',roles[role]))
        }else{
          const choice=roleSelect(role)
          choice.setAttribute('aria-label','Role for '+email)
          const edit=button('Save','small',()=>confirmGrant(email,choice.value,role))
          edit.hidden=true
          choice.onchange=()=>edit.hidden=choice.value===role
          row.append(choice,edit,button('Revoke','small danger',()=>confirmGrant(email,'revoke',role)))
        }
        list.append(row)
      }
      message(ctx.feedback,note)
    }catch(err){
      if(request!==loadId || !ctx.body.isConnected || !modal.open)return
      list.replaceChildren(button('Reload people','',()=>load()))
      message(ctx.feedback,[note,failure(err)].join(' '),true)
    }
  }
  function confirmGrant(email,role,previous){
    const revoke=role==='revoke'
    const check=openDialog(revoke?'Revoke access?':'Confirm access',org,review)
    const summary=el('dl','summary-list')
    for (const [key,value] of [['Email address',email],['Current role',roles[previous]],['New role',roles[role]]])summary.append(el('dt','',key),el('dd','',value))
    check.body.append(summary,el('p','',revoke?'This only removes access to this organization.':'Verified accounts with a password receive access immediately. Others must activate their account. No invitation email will be sent.'))
    operation(check,revoke?'Revoke access':'Confirm access',async()=>{
      const result=await call('grant',{org_id:org.id,email,role,previous})
      review.close()
      add.reset()
      list.replaceChildren()
      await load(revoke?'Access revoked.':result.pending?'Access pending activation. No invitation email was sent.':'Access updated.')
    },revoke)
    review.showModal()
  }
  const add=el('form','add-person')
  const email=el('input'),role=roleSelect('staff')
  email.type='email'
  email.maxLength=254
  email.autocomplete='off'
  add.append(el('h3','','Add person'),el('p','','New users must activate their account. No invitation email is sent.'),el('div','group',field('Email address','member-email',email),field('Role','member-role',role)),el('div','actions',el('button','primary','Review access')))
  add.onsubmit=e=>{e.preventDefault();confirmGrant(email.value.trim().toLowerCase(),role.value,'none')}
  ctx.body.append(add)
  list.append(el('p','','Loading people…'))
  load()
}
async function start(){
  busyAuth(true)
  /* Static Pages deployments cannot set the frame-ancestors response header. */
  if(window.top!==window.self || !window.isSecureContext){
    const link=el('a','','Open Donation Manager securely')
    link.href=site
    link.target='_blank'
    link.rel='noopener noreferrer'
    document.querySelector('.login').replaceChildren(el('h2','','Donation Manager'),el('p','','Open the secure site in its own tab to sign in.'),link)
    return
  }
  try{
    const result=await resume()
    if(result)enter(result)
  }catch(err){message($('login-message'),failure(err),true)}
  finally{busyAuth(false)}
}
start()
