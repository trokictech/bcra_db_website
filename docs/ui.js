import {icon} from './icons.js?v=lockFrame1'
import {openLegacy} from './history.js?v=palette1'
import {login, logout, call, resume, site, finishInvite, sendInvite} from './connection.js?v=cycles5'
import {mountWorkspace} from './workspace.js?v=programFilters1'

window.mountAppearance(icon)
const $ = id => document.getElementById(id)
const roles = {admin:'Admin', treasurer:'Treasurer', staff:'Staff', owner:'Site owner', none:'No access', revoke:'No access'}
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
let directory, archived=false, viewToken=0
const modal=$('modal'), review=$('confirm-modal'), form=$('credentials')
document.querySelectorAll('[data-icon]').forEach(n=>n.append(icon(n.dataset.icon)))

function visibility(button, visible) {
  const input=button.previousElementSibling
  input.type=visible?'text':'password'
  button.setAttribute('aria-label',(visible?'Hide':'Show')+(input.id==='confirm'?' confirmation':'')+' password')
  button.replaceChildren(icon(visible?'conceal':'eye'))
}
function toggleVisibility(){
  visibility(this,this.previousElementSibling.type==='password')
}
form.querySelector('.reveal').onclick=toggleVisibility
function busyAuth(flag,target=form) {
  for(const control of target.elements)control.disabled=flag
  target.setAttribute('aria-busy',String(flag))
}
form.onsubmit=async e=>{
  e.preventDefault()
  if(!form.isConnected || $('enter').disabled)return
  const email=$('email').value.trim(), password=$('password').value
  busyAuth(true)
  message($('login-message'),'Signing in…')
  try {enter(await login(email,password))}
  catch(err){message($('login-message'),failure(err),true)}
  finally{busyAuth(false)}
}
/* Only a server-verified invitation can reach this form. The identity
   comes from the invitation session and is never taken from a field. */
function showInvitation(email){
  const setup=el('form'), feedback=el('div')
  setup.method='post'
  feedback.setAttribute('role','status')
  const welcome=$('welcome'), intro=$('intro'), hint=$('hint')
  const original=[welcome.textContent,intro.textContent,hint.textContent]
  welcome.textContent='Set your password'
  intro.replaceChildren('Your invitation is for ',el('strong','email',email),'.')
  hint.textContent='Use 15 to 128 characters for your password.'
  function passwordField(id,label){
    const l=el('label','',label), input=el('input')
    input.id=l.htmlFor=id
    input.type='password'
    input.required=true
    input.minLength=15
    input.maxLength=128
    input.autocomplete='new-password'
    const reveal=button('','reveal',toggleVisibility)
    setup.append(l,el('div','input-wrap',el('span','',icon('lock')),input,reveal))
    visibility(reveal,false)
    return input
  }
  const password=passwordField('new-password','New password')
  const confirm=passwordField('confirm','Confirm password')
  const save=el('button','primary login-action','Set password',icon('arrow'))
  save.type='submit'
  function back(saved){
    setup.reset()
    setup.replaceWith(form)
    welcome.textContent=original[0]
    intro.textContent=original[1]
    hint.textContent=original[2]
    form.reset()
    visibility(form.querySelector('.reveal'),false)
    if(saved)$('email').value=email
    message($('login-message'),saved?'Password set. Sign in with your new password.':'')
    $(saved?'password':'email').focus()
  }
  const cancel=button('Back to sign in','bare',async()=>{
    busyAuth(true,setup)
    await logout().catch(()=>{})
    back(false)
  })
  setup.append(feedback,save,cancel)
  setup.oninput=()=>confirm.setCustomValidity('')
  setup.onsubmit=async e=>{
    e.preventDefault()
    if(save.disabled || !setup.isConnected)return
    if(password.value.length<15 || password.value.length>128){
      message(feedback,'Use 15 to 128 characters for your password.',true)
      return
    }
    if(password.value!==confirm.value){
      confirm.setCustomValidity('Passwords do not match.')
      confirm.reportValidity()
      return
    }
    busyAuth(true,setup)
    message(feedback,'Saving your password…')
    try {await finishInvite(password.value);back(true)}
    catch(err){message(feedback,failure(err),true)}
    finally{busyAuth(false,setup)}
  }
  form.replaceWith(setup)
  password.focus()
}
$('exit').onclick=async()=>{
  $('exit').disabled=true
  try {await logout();leave()}
  catch(err){leave();message($('login-message'),failure(err),true)}
  finally{$('exit').disabled=false}
}
function leave(){
  closeWorkspace()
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
  visibility(form.querySelector('.reveal'),false)
  message($('login-message'))
}
function enter(result,openSingle=true){
  directory=result
  form.reset()
  $('access').hidden=true
  $('app').hidden=false
  $('identity').replaceChildren(result.email)
  if(result.site_owner)$('identity').append(el('small','','Site owner'))
  const active=directory.organizations.filter(o=>!o.archived)
  if(openSingle && active.length===1)showSummary(active[0])
  else renderDirectory()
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
    enter(result,false)
    inform(note)
  } catch(err){
    if(token!==viewToken)return
    if(note)renderDirectory()
    inform([note,'Could not refresh the organization list.',failure(err)].join(' '),true)
  }
}
const controls=(org)=>directory.site_owner || org.role==='admin'
function organizationSymbol(org){
  const name=org.name.trim().replace(/\s+/g,' ').toLowerCase()
  if(name!=='bosnian canadian relief association' && name!=='bcra')return el('span','symbol',icon('organization'))
  const logo=el('img')
  logo.src='./bcra-logo-large.png'
  logo.alt=''
  return el('span','symbol',logo)
}
function manage(org){
  const actions=el('div','cluster')
  if(controls(org)&&!org.archived)actions.append(button('People','',()=>showPeople(org),'people'))
  if(directory.site_owner)actions.append(button(org.archived?'Restore':'Archive',org.archived?'primary':'',()=>changeStatus(org),org.archived?'restore':'archive'))
  return actions
}
function renderDirectory(){
  closeWorkspace()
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
    const tag=el('span','tag',archived?'Archived':roles[org.role])
    const info=el('div','',el('h3','',org.name),el('p','',org.currency+' · '+(archived?'Access suspended':'Organization currency')))
    const actions=manage(org)
    if(!archived){
      const open=button('Open','primary',()=>showSummary(org))
      open.append(icon('arrow'))
      actions.prepend(open)
    }
    cards.append(el('article','card',organizationSymbol(org),tag,info,actions))
  }
  if(!cards.childElementCount)cards.append(el('p','',archived?'No archived organizations.':'You have no active organizations.'))
  showView(head,tabs,cards)
}
let activeOrg=null,unmount=null
function closeWorkspace(){
  unmount?.()
  unmount=null
  activeOrg=null
  $('settings').hidden=true
  $('app').classList.remove('inside-org')
}
$('settings').onclick=()=>{
  const org=activeOrg
  if(!org || !controls(org))return
  const ctx=openDialog('Organization settings',org)
  const item=(label,symbol,run,css='')=>button(label,css,()=>{modal.close();run()},symbol)
  ctx.body.append(el('p','',org.currency+' · '+roles[org.role]),
    el('div','setting-list',item('People and roles','people',()=>showPeople(org)),
      item('Cities, managers, local organizations and campaigns','organization',()=>unmount?.showDirectory?.()),
      item('Switch organization','organization',()=>refresh())))
  if(directory.site_owner && org.name==='Bosnian Canadian Relief Association' && org.currency==='CAD')
    ctx.body.lastElementChild.append(item('Import BCRA history','plus',()=>openLegacy(org,()=>{
      showSummary(org)
      inform('Historical records imported. Review legacy settlements under Sponsorship payments.')
    })))
  if(directory.site_owner)ctx.body.lastElementChild.append(
    item('New organization','plus',createOrganization),
    item('Archive organization','archive',()=>changeStatus(org),'danger'))
  modal.showModal()
}
function showSummary(org){
  closeWorkspace()
  activeOrg=org
  $('settings').hidden=!controls(org)
  $('app').classList.add('inside-org')
  const root=el('div','workspace',el('h1','',org.name))
  showView(root)
  unmount=mountWorkspace(root,org,()=>refresh())
}
/* Older browsers lack native closedby="any". Match its outside press
   and release without treating padding or a drag out as dismissal. */
function backdropFallback(d){
  if('closedBy' in d)return
  let startedOutside=false
  function outside(e){
    if(e.target!==d)return false
    const r=d.getBoundingClientRect()
    return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom
  }
  d.onpointerdown=e=>{startedOutside=e.button===0&&outside(e)}
  d.onpointercancel=()=>{startedOutside=false}
  d.onclick=e=>{
    const dismiss=startedOutside&&outside(e)
    startedOutside=false
    if(!dismiss || d.getAttribute('aria-busy')==='true')return
    if(d.requestClose)d.requestClose()
    else d.close()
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
  backdropFallback(d)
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
  const actions=el('div','actions',button('Cancel','cancel',()=>ctx.d.close()),el('button',danger?'danger':'primary',submitText))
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
const roleScopes={
  staff:'Staff can edit donors, beneficiaries and sponsorships, manage the directory and roll over cycles. They can’t record donations or apply payments.',
  treasurer:'Treasurers can record donations and apply payments to pledges. They can view profiles and sponsorships but can’t edit them or roll over cycles.',
  admin:'Admins have all Staff and Treasurer permissions. They can also invite staff and treasurers, change their roles and revoke their access.'
}
function compareRoles(){
  const columns=Object.keys(roleScopes)
  const permissions=[
    ['View records, notes and reports',columns],
    ['Export CSV files without notes',columns],
    ['Add and edit donors and beneficiaries',['staff','admin']],
    ['Manage contracts, sponsorships and pledges',['staff','admin']],
    ['Manage cities, managers, local organizations and campaigns',['staff','admin']],
    ['Roll over sponsorship cycles',['staff','admin']],
    ['Record one-time donations',['treasurer','admin']],
    ['Record sponsorship payments against pledges',['treasurer','admin']],
    ['Manage Staff and Treasurer access',['admin']]
  ]
  function heading(text,scope){
    const th=el('th','',text)
    th.scope=scope
    return th
  }
  const header=el('tr','',heading('In this organization','col'))
  for(const role of columns)header.append(heading(roles[role],'col'))
  const body=el('tbody')
  for(const [label,allowed] of permissions){
    const row=el('tr','',heading(label,'row'))
    for(const role of columns){
      const yes=allowed.includes(role)
      const cell=el('td',yes?'allowed':'',yes?'Yes':'No')
      cell.dataset.role=roles[role]
      row.append(cell)
    }
    body.append(row)
  }
  const table=el('table','',el('thead','',header),body)
  table.setAttribute('aria-label','Role permissions in this organization')
  return el('details','role-comparison',el('summary','','Compare roles',icon('down')),table,
    el('p','','The site owner has Admin access across all organizations. Only the site owner can change who serves as admin, create, archive or restore organizations, and import BCRA history.'))
}
function roleSelect(value,canAppoint){
  const options=value==='admin'?{'':'Change role'}:{}
  options.staff=roles.staff
  options.treasurer=roles.treasurer
  if(canAppoint)options.admin=roles.admin
  return select(options,value==='admin'?'':value)
}
function showPeople(org){
  if(!controls(org) || org.archived)return
  const ctx=openDialog('People',org)
  modal.className='wide'
  modal.showModal()
  const admin=el('section','org-admin'), list=el('div','people-list'), add=el('form','add-person')
  const overview=directory.site_owner
    ?'As site owner, you can assign one admin per organization.'
    :'You can manage staff and treasurers here. Only the site owner can change the organization admin.'
  ctx.body.append(el('p','access-guide',overview),ctx.feedback,admin,list,add)
  let loadId=0, canAppoint=false
  function personRow({email,role,pending}){
    const row=el('div','person',el('span','email',email))
    if(pending && role!=='admin')row.append(el('span','tag pending','Pending'))
    if((!directory.site_owner && role==='admin') || email.toLowerCase()===directory.email.toLowerCase()){
      if(role!=='admin')row.append(el('span','tag',roles[role]))
      return row
    }
    const choice=roleSelect(role,canAppoint)
    choice.setAttribute('aria-label','Role for '+email)
    const scope=el('p','role-summary')
    scope.setAttribute('aria-live','polite')
    const initial=choice.value
    const edit=button('Save','primary',()=>{
      const desired=choice.value
      choice.value=initial
      choice.onchange()
      confirmGrant(email,desired,role)
    })
    edit.hidden=true
    const resend=pending?button('Resend','small',()=>confirmResend(email,role)):null
    choice.onchange=()=>{
      edit.hidden=choice.value===initial
      if(resend)resend.hidden=!edit.hidden
      scope.textContent=edit.hidden?'':roleScopes[choice.value]
    }
    row.append(choice,edit)
    if(resend)row.append(resend)
    row.append(button('Revoke','small danger',()=>confirmGrant(email,'revoke',role)),scope)
    return row
  }
  function render(people){
    const current=people.find(person=>person.role==='admin')
    const members=people.filter(person=>person.role!=='admin')
    canAppoint=directory.site_owner && !current
    const email=el('input'), role=roleSelect('staff',canAppoint)
    email.type='email'
    email.maxLength=254
    email.autocomplete='off'
    const state=!current?'Vacant':current.pending?'Invitation pending':'Assigned'
    admin.replaceChildren(el('div','row',el('h3','','Organization admin'),el('span',current?.pending?'tag pending':'tag',state)))
    if(current){
      admin.append(personRow(current))
      if(directory.site_owner)admin.append(el('p','','To appoint someone else, change the current role or revoke access first.'))
    }else if(canAppoint){
      const assign=button('Assign admin','small',()=>{
        role.value='admin'
        role.onchange()
        email.focus()
      })
      const note=members.length?'Invite someone or select Admin beside an existing member.':'Invite someone to manage this organization.'
      admin.append(el('div','admin-vacancy',el('p','',note),assign))
    }
    list.replaceChildren(el('h3','','Staff and treasurers'))
    list.hidden=!members.length
    for(const member of members)list.append(personRow(member))
    const title=el('h3'), explanation=el('p','role-summary')
    explanation.id='member-role-summary'
    explanation.setAttribute('aria-live','polite')
    explanation.setAttribute('aria-atomic','true')
    role.setAttribute('aria-describedby',explanation.id)
    role.onchange=()=>{
      title.textContent=role.value==='admin'?'Assign admin':'Add person'
      explanation.textContent=roleScopes[role.value]
    }
    role.onchange()
    add.replaceChildren(title,el('div','group',field('Email address','member-email',email),field('Role','member-role',role)),
      explanation,el('div','actions',compareRoles(),el('button','primary','Review access')))
    add.onsubmit=e=>{
      e.preventDefault()
      const address=email.value.trim().toLowerCase()
      const person=people.find(p=>p.email.toLowerCase()===address)
      if(address===directory.email.toLowerCase()){
        message(ctx.feedback,directory.site_owner?'Your site owner access applies to every organization. Choose another email address.':'You already manage this organization. Choose another email address.',true)
        return
      }
      if(person && role.value!=='admin'){
        message(ctx.feedback,'This person already has a role. Use the controls beside their email to change it.',true)
        return
      }
      confirmGrant(address,role.value,person?.role || 'none')
    }
    admin.hidden=add.hidden=false
  }
  async function load(note='',error=false){
    const request=++loadId
    canAppoint=false
    admin.replaceChildren()
    add.replaceChildren()
    add.onsubmit=null
    admin.hidden=add.hidden=true
    list.hidden=false
    list.replaceChildren(el('p','','Loading people…'))
    try{
      const people=await call('people',{org_id:org.id})
      if(request!==loadId || !ctx.body.isConnected || !modal.open)return
      render(people)
      message(ctx.feedback,note,error)
    }catch(err){
      if(request!==loadId || !ctx.body.isConnected || !modal.open)return
      admin.hidden=add.hidden=true
      list.hidden=false
      list.replaceChildren(button('Reload people','',()=>load()))
      message(ctx.feedback,[note,failure(err)].join(' '),true)
    }
  }
  async function invite(email,role){
    const uncertain='Access is pending. We could not confirm delivery. Check with the recipient before resending.'
    try{
      const result=await sendInvite(org.id,email,role)
      if(result.sent===true)return load(result.notice || 'Invitation sent.')
      return load(result.notice || uncertain,true)
    }catch{
      return load(uncertain,true)
    }
  }
  function confirmResend(email,role){
    if(!directory.site_owner && role==='admin')return
    const check=openDialog('Resend invitation?',org,review)
    check.body.append(el('p','','Send a new invitation to ',el('strong','email',email),' for the ',roles[role],' role?'),
      el('p','role-summary',roleScopes[role]))
    operation(check,'Resend invitation',async()=>{
      await invite(email,role)
      review.close()
    })
    review.showModal()
  }
  function confirmGrant(email,role,previous){
    if(!directory.site_owner && (role==='admin' || previous==='admin'))return
    if(role==='admin' && !canAppoint)return
    const revoke=role==='revoke', adding=previous==='none'
    const check=openDialog(role==='admin'?'Assign admin?':revoke?'Revoke access?':adding?'Add person?':'Confirm access',org,review)
    const summary=el('dl','summary-list')
    for (const [key,value] of [['Email address',email],['Current role',roles[previous]],['New role',roles[role]]])summary.append(el('dt','',key),el('dd','',value))
    const explanation=revoke?'This removes access or cancels the pending invitation for this organization only.':
      adding?'Verified users who already have a password get access immediately. New users receive an email invitation to set a password.':
      'This changes the role for this organization only. No new invitation will be sent.'
    check.body.append(summary)
    if(!revoke)check.body.append(el('p','role-summary',roleScopes[role]))
    check.body.append(el('p','',explanation))
    if(role==='admin')check.body.append(el('p','','You retain site owner access.'))
    if(previous==='admin')check.body.append(el('p','','The administrator role will be vacant until you appoint someone else.'))
    operation(check,revoke?'Revoke access':adding?'Add and invite':'Confirm access',async()=>{
      try{
        const result=await call('grant',{org_id:org.id,email,role,previous})
        if(adding && result.pending)await invite(email,role)
        else await load(revoke?'Access revoked.':result.pending?'Role updated. Access is pending.':adding?'Access granted. They can sign in with their existing password.':'Access updated.')
      }catch(err){
        await load(failure(err),true)
      }
      review.close()
    },revoke)
    review.showModal()
  }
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
    if(result?.invite===true && result.email)showInvitation(result.email)
  }catch(err){message($('login-message'),failure(err),true)}
  finally{busyAuth(false)}
}
start()
