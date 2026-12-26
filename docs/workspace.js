import {icon as symbol} from './icons.js?v=financial1'
import {openAssignments} from './assignments.js?v=financial1'
import {directoryKinds,directoryViews,directoryIndex,checkDirectory,openDirectory,editPencil} from './directory.js?v=rowActions1'
import {records,reviewLegacy,directoryRecords,assignCities} from './connection.js?v=cycles5'
import {openRecord,contractLabels,contractFlags,contractBand} from './record-forms.js?v=rowActions1'
import {tables,labels,ageLimits,sum,localDay,anniversary,summarize,dateShortcuts,cycleLabel,hasNotes,changeProgram,choicesOf,selection,programContext,filterCounts,filterRows,sortRows,share,csv} from './ledger.js?v=rowActions1'
import {multiFilter,attachPanel} from './filters.js?v=financial1'
import {renewalReview,rolloverReview} from './renewals.js?v=financial1'

const views={
  sponsorship:['Sponsorships','New sponsorship','name program primary secondary start end period total paid due status','end',-1],
  donor:['Donors','New donor','name legacy city email phone count total paid due payment donated','name',1],
  beneficiary:['Beneficiaries','New beneficiary','name program legacy city age end primary status total paid due payment','name',1],
  payment:['Sponsorship payments','Enter payment','name start campaign recipient program cycle reference status paid','start',-1],
  donation:['One-time donations','Enter donation','name start campaign recipient program paid','start',-1],
  report:['Pledge report','','primary role name program start end period total share paid due status','end',-1],
  review:['Legacy review','','name primary role start end total last_payment reason','end',-1],
  ...directoryViews
}
const headings={linked:'Beneficiaries',places:'Assigned cities',city_names:'City names',source_index:'Original index',reason:'Review reason',name:'Name',legacy:'Legacy ID',company:'Company',city:'City',email:'Email',phone:'Phone',address:'Address',
  primary:'Sponsor',secondary:'Co-sponsor',program:'Program',start:'Start',end:'End',total:'Pledged',paid:'Paid',due:'Balance',
  contact:'Contact',donated:'Total given',payment:'Payment',payments:'Payments',donations:'Donations',cycle:'Sponsorship cycle',
  count:'Pledges',age:'Age',household:'Household',status:'Status',period:'Sponsorship period',campaign:'Campaign',reference:'Reference',recipient:'Beneficiary',
  role:'Role',share:'In range',donor_code:'Donor ID',made:'Pledged on',last_payment:'Last payment',transaction:'Transaction ID',
  qbid:'QuickBooks ID',contract:'Contract',school:'School',gpa:'GPA',adults:'Adults',children:'Children',warning:'Age flag',expiry:'Contract expiry',
  manager:'Manager',organization:'Local organization',unassigned:'Unallocated',dob:'Date of birth'}
const extra={city:'legacy email phone address',manager:'legacy city_names address',partner:'legacy city_names address',campaign:'program',review:'legacy donor_code program made transaction source_index status',donor:'company qbid address last_payment period',beneficiary:'start contract dob children adults manager organization school gpa secondary phone email address warning expiry',sponsorship:'legacy city manager',payment:'qbid legacy unassigned',donation:'qbid legacy unassigned',report:'donor_code qbid legacy made last_payment transaction city manager'}
const amountRoles={total:'pledged',share:'pledged',paid:'paid',due:'due',donated:'paid',unassigned:'unallocated'}
const amounts=new Set(Object.keys(amountRoles))
const paymentHelp=['Payment status','The row shows all pledges for this person across all cycles. The payment filter matches any individual pledge. Each person counts once.']
const columnHelp={
  campaign:{donated:['Campaign allocations','Each payment or donation counts once per campaign. This total includes only the amount allocated to this campaign.']},
  donor:{due:paymentHelp,donated:['Total given','Sponsorship payments plus one-time donations. Paid includes only money applied to pledges.']},
  beneficiary:{due:paymentHelp},
  payment:{status:['Legacy settlements','Legacy settlements use the original paid date and full pledge amount. Reconcile these entries before combining them with accounting exports.'],
    paid:['Payment amount','Each row includes all sponsorship payments on one receipt. Any one-time donations are counted separately.']},
  donation:{paid:['Donation amount','Each row includes all one-time gifts on one receipt. Any sponsorship payments are counted separately.']},
  report:{share:['Pledge calculation','Each sponsor has one row per pledge. In range prorates the pledge by the days in the selected period. Paid and Balance cover the full pledge.']},
  review:{reason:['Legacy review','These historical pledges are excluded from ledger totals. Select a beneficiary to inspect the original pledge. The footer counts only pledges with a paid date.']}
}
const dates=new Set(['start','end','dob','made','last_payment'])
const agreementView=type=>type==='sponsorship'||type==='report'
const financialView=type=>type==='payment'||type==='donation'
const campaignCounts={payments:'payment',donations:'donation'}
const showsContract=type=>type==='beneficiary'||agreementView(type)
/* Keep the individual columns in exports, renewal selection and sorting.
   The register groups identity details under the relevant person's name. */
const visibleColumns={
  beneficiary:'name age end primary status total paid due',
  sponsorship:'name age primary secondary contractEnd end total paid due',
  report:'primary name age contractEnd end total share paid due',
  donor:'name contact period count total paid due donated',
  payment:'name start recipient program cycle status paid'
}
const paymentOptions=['Paid','Partial','Unpaid']
const prettyDate=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})
const date=value=>value?prettyDate.format(new Date(value+'T00:00:00Z')):'—'
const dateRange=range=>date(range.start)+' – '+date(range.end)
function donationCycles(row){
  const cycles=new Map()
  for(const link of row.links)if(link.start)cycles.set(link.start+'/'+link.end,link)
  return [...cycles.values()].sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end))
}
function paymentBreakdown(row){
  const parts=paymentOptions.filter(label=>row.paymentCounts[label]).map(label=>count(row.paymentCounts[label])+' '+label.toLowerCase())
  return parts.length>1?parts.join(' · '):''
}
const expiryText={...contractLabels,expired:'Expired',later:'Ends after 12 months'}
const ageFlags={approaching:'amber',reached:'red',missing:'amber'}
const paymentFlags={Partial:'amber',Unpaid:'red'}
const householdChoices=[['withChildren','With children'],['noChildren','No children'],['unknown','Missing household counts',true]]
function ageChoices(program,cycles,mixed){
  const limit=ageLimits[program]
  const group=mixed?(labels[program]||'Orphan and student')+' age':'Current age'
  const options=[['approaching',limit?'Age '+(limit-1):'Orphans 17 · Students 23',group],
    ['reached',limit?limit+' and over':'Orphans 18+ · Students 24+'],['missing','Missing date of birth']]
  for(const [i,[key]] of cycles.entries())options.push([key+(limit||''),
    'Turning '+(limit||'18 or 24')+(key==='current'?' this cycle':' next cycle'),i===0?'Birthdays':''])
  if(mixed)options.push(...householdChoices.map(([id,name,rule],i)=>[id,name,i===0?'Family':rule]))
  return options
}
function contractChoices(cycles){
  const expiry=cycles.map(([key,,range])=>[key,expiryText[key],'',dateRange(range)])
  expiry.push(['year','Ends within 12 months'])
  expiry[0][2]='Expiry'
  return [['Active','Active','Status'],['Upcoming','Upcoming'],['Ended','Expired'],
    ['open','Open-ended'],['Missing','No contract'],...expiry]
}
function contractDisplay(r,band){
  const {start,end}=r
  if(band==='missing')return [contractLabels.missing,'']
  if(band==='upcoming')return [contractLabels.upcoming,end?dateRange(r):'Starts '+date(start)+' · Open-ended']
  if(band==='open')return [contractLabels.open,start?'Since '+date(start):'']
  if(band==='later')return [contractLabels.later,start?dateRange(r):'Ends '+date(end)]
  return [contractLabels[band],date(end)]
}
function householdText(r){
  const adults=r.adults==null?'Adults unknown':r.adults+(r.adults===1?' adult':' adults')
  const children=r.children==null?'Children unknown':r.children+(r.children===1?' child':' children')
  return [adults,children]
}
function ageFlag(r){
  if(r.ageBand==='missing')return 'Missing date of birth'
  if(r.ageBand==='approaching')return 'Turns '+r.limit+' within a year'
  if(r.ageBand==='reached')return r.limit+' or older'
  return ''
}
function ageDetail(r,today){
  if(r.ageBand==='missing')return ['Missing date of birth','The program age limit cannot be checked.']
  if(!r.limitDate)return ['Check date of birth','The program age limit cannot be checked.']
  const cycle=r.limitCycle==='current'?'During the current sponsorship cycle':
    r.limitCycle==='next'?'During the next sponsorship cycle':''
  const birthday=(r.limitDate<=today?'Turned ':'Turns ')+r.limit+' on '+date(r.limitDate)
  return [birthday,cycle||labels[r.program]+' program · age limit '+r.limit]
}
function expiryDetail(r){
  if(r.expiry==='missing')return [expiryText.missing,'No contract is on file.']
  if(r.expiry==='open')return [r.start?(r.contract==='Upcoming'?'Starts ':'Started ')+date(r.start):expiryText.open,'No end date is set.']
  if(r.expiry==='expired')return ['Expired on '+date(r.end),r.contractSponsored?
    'A sponsorship is still active on this contract.':'No active sponsorship on this contract.']
  return [expiryText[r.expiry],r.start?dateRange(r):'The contract ends on '+date(r.end)+'.']
}
const count=n=>n.toLocaleString('en-CA')
const csvName={city:'Cities',manager:'Managers',partner:'Local-organizations',campaign:'Campaigns',review:'Unmatched-pledges',donor:'Donors',beneficiary:'Beneficiaries',payment:'Sponsorship-payments',donation:'One-time-donations',sponsorship:'Sponsorships',report:'Pledges'}
function el(tag,css,...children){
  const node=document.createElement(tag)
  if(css)node.className=css
  node.append(...children)
  return node
}
function statusLines(title,detail,flag,item=el('span')){
  item.classList.add('row-status')
  if(flag)item.classList.add('flag-'+flag)
  item.replaceChildren(el('span','status-label',title))
  if(detail)item.append(el('small','',detail))
  return item
}
function identityDetail(type,r,program){
  const parts=[]
  if(type!=='donor'&&!program&&labels[r.program])parts.push(labels[r.program])
  if(r.city)parts.push(r.city)
  if((type==='beneficiary'||type==='donor')&&r.legacy!=null&&r.legacy!=='')parts.push('ID '+r.legacy)
  return parts.join(' · ')
}
function btn(text,css,onClick){
  const b=el('button',css,text)
  b.type='button'
  b.onclick=onClick
  return b
}
function select(caption,choices,current,change){
  const sel=el('select')
  sel.setAttribute('aria-label',caption)
  if(caption)sel.add(new Option(caption,''))
  for(const [k,label] of choices)sel.add(new Option(label,k))
  sel.value=current||''
  sel.onchange=()=>change(sel.value)
  return sel
}
function download(name,content){
  const a=el('a')
  a.href=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}))
  a.download=name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function iconButton(label,icon,cls,run){
  const b=btn(label,cls,run)
  b.prepend(symbol(icon))
  return b
}
function editRestriction(type,r,sponsors,money){
  if(type==='sponsorship'){
    if(r.paid!==0)return ['Sponsorship locked',money(r.paid)+' has been paid. The original terms cannot be changed after a payment.']
    if(sponsors.length>2)return ['Sponsorship locked','This sponsorship has more than two donors and needs review before editing.']
  }
  if(r.archived)return ['Archived record','Open this record and restore it before editing.']
  if(type==='campaign'&&r.program)return ['Campaign locked','This campaign is managed by the '+labels[r.program]+' sponsorship program.']
  return null
}
/* Give every row a single Notes slot. Keep the owner of each linked note. */
function recordNotes(type,r,sponsors){
  const notes=[]
  function add(name,text,role){
    if(name&&text?.trim())notes.push({name,text,role})
  }
  if(type==='beneficiary'){
    add(r.name,r.notes,'Beneficiary')
    add(r.primary,r.latestSponsorNote,'Latest sponsor')
  }else if(agreementView(type)||type==='review'){
    add(r.name,r.notes,'Beneficiary')
    for(const pledge of sponsors){
      add(pledge.primary,pledge.primaryNote,pledge.role==='Co-sponsor'?'Co-sponsor':'Primary sponsor')
    }
  }else add(r.name,r.notes,financialView(type)||type==='donor'?'Donor':'')
  return notes
}
function noteButton(notes){
  if(!notes.length)return null
  const {name,role,text}=notes[0]
  const multiple=notes.length>1
  const caption=multiple?'Read '+notes.length+' notes for '+notes.map(n=>n.name).join(', '):'Read note for '+name
  const button=iconButton('','note','note-peek',()=>{
    const modal=el('dialog','record-note')
    modal.setAttribute('aria-label',multiple?'Notes':'Note for '+name)
    const close=iconButton('','close','bare',()=>modal.close())
    close.setAttribute('aria-label','Close note')
    const heading=el('h2','',multiple?'Notes':name)
    if(!multiple&&role)heading.prepend(el('small','note-owner',role+' note'))
    modal.append(el('div','note-title',heading,close))
    if(multiple){
      const list=el('div','note-list')
      for(const entry of notes){
        const owner=el('h3','',el('small','note-owner',entry.role+' note'),entry.name)
        list.append(el('section','note-entry',owner,el('p','',entry.text)))
      }
      modal.append(list)
    }else modal.append(el('p','',text))
    modal.onclose=()=>modal.remove()
    modal.onclick=event=>{
      if(event.target!==modal)return
      const r=modal.getBoundingClientRect()
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)modal.close()
    }
    document.body.append(modal)
    modal.showModal()
  })
  button.setAttribute('aria-label',caption)
  button.setAttribute('aria-haspopup','dialog')
  button.title=multiple?caption:'Read '+(role?role.toLowerCase()+' ':'')+'note for '+name
  return button
}
/* Use the same accessible help for column definitions and record dates. */
function registerHint(layout){
  const tip=el('div','register-hint')
  tip.setAttribute('role','tooltip')
  tip.setAttribute('popover','auto')
  let owner=null
  function hide(){
    if(!owner)return
    window.removeEventListener('scroll',scroll)
    window.removeEventListener('resize',hide)
    if(tip.matches(':popover-open'))tip.hidePopover()
    owner=null
  }
  function place(box){
    const x=box.left+(box.width-tip.offsetWidth)/2
    const above=box.top-tip.offsetHeight-8
    const below=Math.min(box.bottom+8,(window.innerHeight||Infinity)-tip.offsetHeight-8)
    tip.style.left=Math.max(8,Math.min(x,document.documentElement.clientWidth-tip.offsetWidth-8))+'px'
    tip.style.top=(above>=8?above:Math.max(8,below))+'px'
  }
  function scroll(){
    /* Keyboard focus can scroll a column into view just after opening help. */
    if(!owner?.matches(':is(.column-help,.edit-lock):focus-visible'))return hide()
    const box=owner.getBoundingClientRect()
    const bounds=owner.closest('.grid-scroll').getBoundingClientRect()
    if(box.right<=bounds.left||box.left>=bounds.right||box.bottom<=0||box.top>=window.innerHeight)return hide()
    place(box)
  }
  tip.ontoggle=()=>{if(!tip.matches(':popover-open'))hide()}
  function value(text,css,detail){
    const [headline,explanation]=detail
    const item=btn(text,'register-value '+css,()=>show())
    item.setAttribute('aria-label',text+'. '+headline+'. '+explanation)
    if(!tip.showPopover){
      item.title=detail.join('\n')
      item.onclick=()=>{item.focus()}
      return item
    }
    function show(){
      if(owner===item&&tip.matches(':popover-open'))return
      hide()
      if(!tip.isConnected)layout.append(tip)
      tip.replaceChildren(el('strong','',headline),el('span','',explanation))
      tip.showPopover()
      owner=item
      window.addEventListener('scroll',scroll)
      window.addEventListener('resize',hide)
      place(item.getBoundingClientRect())
    }
    item.onpointerenter=e=>{if(e.pointerType==='mouse')show()}
    item.onpointerleave=e=>{if(e.pointerType==='mouse'&&owner===item&&!item.matches(':focus-visible'))hide()}
    item.onfocus=()=>{if(item.matches(':focus-visible'))show()}
    item.onblur=()=>{if(owner===item)hide()}
    return item
  }
  function column(title,detail){
    const item=value('About '+title,'column-help',detail)
    item.replaceChildren(symbol('info'))
    return item
  }
  return {value,column,hide,scroll}
}
function initial(type){
  const [, , ,key,dir]=views[type]
  return {sort:[[key,dir],...(key==='name'?[]:[['name',1]])],q:'',page:0,limit:25}
}
function heading(type,key){
  if(type==='review'&&key==='last_payment')return 'Paid date'
  if(key==='name'&&directoryKinds[type])return directoryKinds[type].title
  if(type==='campaign'&&key==='donated')return 'Allocated'
  if(key==='name')return type==='donor'||financialView(type)?'Donor':'Beneficiary'
  if(financialView(type)&&key==='start')return 'Received on'
  if(financialView(type)&&key==='paid')return 'Amount'
  if(type==='payment'&&key==='status')return 'Payment type'
  if(type==='donor'&&key==='period')return 'Sponsorship'
  if(agreementView(type)&&key==='period')return 'Cycle'
  if(agreementView(type)&&key==='status')return 'Payment'
  if(key==='contractEnd')return 'Contract'
  if(type==='beneficiary'&&key==='end')return 'Contract'
  if(type==='beneficiary'&&key==='status')return 'Sponsorship'
  if(type==='beneficiary'&&key==='primary')return 'Latest sponsor'
  return headings[key]
}
function columnsFor(type,program){
  const columns=(visibleColumns[type]||views[type][2]).split(' ')
  return columns.filter(key=>key!=='program'||!program||financialView(type)).map(key=>key==='age'&&program==='family'?'household':key)
}
function columnLabel(type,key){
  return key==='end'&&agreementView(type)?'Cycle':heading(type,key)
}
function sortDetails(type,key,program){
  if(key==='due')return [agreementView(type)?'status':'payment']
  if(type==='donor'&&key==='contact')return ['email','phone']
  if(type==='payment')return key==='name'?['reference']:key==='status'?['campaign']:[]
  if(type==='report'&&key==='primary')return ['role']
  if(key!=='name'||!visibleColumns[type])return []
  const fields=['city']
  if(!program&&type!=='donor')fields.unshift('program')
  if(!agreementView(type))fields.push('legacy')
  return fields
}
/* Keep every priority when adding a tie-breaker or reversing a direction.
   Only a new field selected without Shift replaces the whole order. */
function changeSort(s,key,action){
  const place=s.sort.findIndex(([field])=>field===key)
  if(action==='remove')s.sort.splice(place,1)
  else if(place>=0)s.sort[place][1]*=-1
  else if(action==='add')s.sort.push([key,1])
  else s.sort=[[key,1]]
  s.page=0
}
function sortControls(key,title,order,update,help){
  const rank=order.findIndex(([field])=>field===key)
  const direction=rank<0?0:order[rank][1]
  const field=title==='Cycle'?'sponsorship end':title==='Contract'?'contract end':title
  const label=direction?field+', priority '+(rank+1)+', '+(direction===1?'ascending':'descending')+'. Reverse direction':
    'Sort by '+field+'. Shift-click to add to the current order.'
  const main=btn(title,'sort-field',event=>update(key,event.shiftKey?'add':'replace'))
  main.title=label
  main.setAttribute('aria-label',label)
  const line=el('div','sort-controls',main)
  if(direction){
    const priority=el('span','sort-priority',(direction===1?'↑':'↓')+(rank+1))
    priority.setAttribute('aria-hidden','true')
    main.append(priority)
  }
  if(help)line.append(help)
  if(!direction||order.length>1){
    const action=direction?'remove':'add'
    const toggle=iconButton('',direction?'close':'plus','sort-criterion',()=>update(key,action))
    toggle.title=direction?'Remove '+field+' from sorting':'Add '+field+' as priority '+(order.length+1)
    toggle.setAttribute('aria-label',toggle.title)
    line.append(toggle)
  }
  return line
}
function sortMenu(title,lines){
  const menu=el('dialog','sort-menu',...lines)
  const trigger=iconButton('','next','sort-criterion sort-more',()=>{
    menu.showModal()
    const box=trigger.getBoundingClientRect()
    const width=Math.min(document.documentElement.clientWidth,document.body.clientWidth||Infinity)
    const left=Math.min(box.left,width-menu.offsetWidth-8)
    menu.style.left=Math.max(8,left)+'px'
    menu.style.top=Math.max(8,box.bottom+menu.offsetHeight+12>window.innerHeight?
      box.top-menu.offsetHeight-4:box.bottom+4)+'px'
  })
  trigger.title='More sorting options for '+title
  trigger.setAttribute('aria-label',trigger.title)
  trigger.setAttribute('aria-haspopup','dialog')
  menu.setAttribute('aria-label',trigger.title)
  menu.onclick=event=>{
    if(event.target===menu)menu.close()
  }
  return {trigger,menu}
}
export function mountWorkspace(root,org,back){
  const profile=org.role!=='treasurer',payments=org.role!=='staff'
  const format=new Intl.NumberFormat('en-CA',{style:'currency',currency:org.currency})
  const money=minor=>format.format(minor/100)
  let today=localDay(),cycles=[],ranges=[]
  const cycleName=r=>cycleLabel(r.start,r.end,data.org_cycles,today,ranges)
  let actionObserver,activeNavCount
  const state=Object.fromEntries(Object.keys(views).map(k=>[k,initial(k)]))
  const nav=el('nav','record-nav'), toolbar=el('section','record-tools'), results=el('section','record-table')
  const metrics=el('div','record-metrics'),flash=el('div')
  const refresh=iconButton('','refresh','ws-refresh',()=>load())
  refresh.setAttribute('aria-label','Refresh records')
  refresh.title='Refresh records'
  const exportButton=iconButton('Export CSV','download','ws-export',exportView)
  const utilities=el('div','record-utilities',exportButton,refresh)
  const size=select('',[25,50,100].map(n=>[String(n),n+' per page']),'25',value=>{
    state[type].limit=Number(value)
    state[type].page=0
    draw()
  })
  size.setAttribute('aria-label','Rows per page')
  const prev=iconButton('Previous','back','small',()=>{state[type].page--;draw()})
  const next=btn('Next','small',()=>{state[type].page++;draw()})
  prev.setAttribute('aria-label','Previous page')
  next.setAttribute('aria-label','Next page')
  next.append(symbol('arrow'))
  const pageInfo=el('span','page-info')
  pageInfo.setAttribute('aria-live','polite')
  const steps=el('div','page-steps',prev,pageInfo,next)
  const pager=el('div','record-pager',utilities,size,steps)
  const navigate=iconButton('Organizations','back','org-back',back)
  const side=el('aside','ws-side',el('div','ws-org',navigate,el('strong','',org.name)),nav)
  const pageTitle=el('h1',''),headingCount=el('span','ws-count'),primary=el('div','ws-buttons main-actions')
  const selectedBar=el('div','selected-bar')
  selectedBar.hidden=true
  const cycleDates=el('div','key-periods')
  cycleDates.hidden=true
  const countSlot=el('span','ws-count-slot',headingCount)
  const head=el('div','workspace-head',el('div','ws-title',pageTitle,countSlot),primary,selectedBar,cycleDates)
  pageTitle.textContent=views.sponsorship[0]
  headingCount.hidden=true
  const tablePanel=el('div','data-panel',toolbar,results,pager)
  const live=el('span','live-count ws-sr')
  const smallNav=el('select','mobile-views')
  smallNav.setAttribute('aria-label','Switch view')
  smallNav.onchange=()=>go(smallNav.value)
  const compact=el('div','compact-nav',smallNav)
  const layout=el('div','ws-content',compact,head,flash,metrics,live,tablePanel)
  const hint=registerHint(layout)
  const chosen=new Set()
  live.setAttribute('aria-live','polite')
  flash.setAttribute('role','status')
  root.replaceChildren(side,layout)
  nav.setAttribute('aria-label','Organization records')
  let type='sponsorship',data,index,generation=0,stopped=false,writing=false
  const canAdd=k=>financialView(k)?payments:profile && k!=='report' && k!=='review'
  function tell(note='',error=false){
    flash.className=note?'status ws-message'+(error?' error':''):''
    flash.textContent=note
  }
  function go(k,params){
    if(!data||writing||refresh.disabled)return
    if(type!==k)chosen.clear()
    type=k
    if(params)state[k]={...initial(k),...params}
    tell()
    render()
  }
  async function load(note='',afterSave=false,changed=''){
    hint.hide()
    const grid=afterSave&&results.querySelector?.('.grid-scroll')
    const scroll=grid&&{top:grid.scrollTop,left:grid.scrollLeft}
    const current=++generation
    if(!afterSave||changed==='assignments')chosen.clear()
    const stale=()=>stopped||current!==generation
    refresh.disabled=true
    tablePanel.hidden=metrics.hidden=true
    tablePanel.setAttribute('aria-busy','true')
    tell(afterSave?'Saved. Refreshing records…':'Loading organization records…')
    /* Contact edits do not touch financial rows. Keep those pages in memory
       and fetch the affected registers before reopening the profile. */
    const partial=data&&(changed==='assignments'||directoryKinds[changed]||changed==='beneficiary'||changed==='donor')
    const fresh=partial?{...data}:{}
    const queue=!partial?tables.slice():changed==='donor'?['donors']:changed==='campaign'?['campaigns']:['beneficiaries','enrollments']
    try{
      async function fetchTable(){
        while(queue.length && !stale()){
          const table=queue.shift(), rows=[]
          for(;;){
            const batch=await records('list',{org_id:org.id,table,offset:rows.length,limit:500})
            if(stale())return
            if(!Array.isArray(batch)||batch.some(r=>r.org_id!==org.id))throw Error('Unable to verify the organization records.')
            rows.push(...batch)
            if(batch.length<500)break
          }
          if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Records changed while loading. Please refresh.')
          fresh[table]=rows
        }
      }
      const requests=Array.from({length:Math.min(queue.length,5)},fetchTable)
      if(!partial||!['donor','campaign'].includes(changed))requests.push(directoryRecords('list',{org_id:org.id}).then(snapshot=>{
        Object.assign(fresh,checkDirectory(snapshot,org.id))
      }))
      if(!partial)requests.push(reviewLegacy(org.id).then(rows=>{
        if(!Array.isArray(rows)||rows.some(r=>r.org_id!==org.id))throw Error('Unable to verify the review records.')
        fresh.legacy_review=rows
      }))
      await Promise.all(requests)
      if(stale())return
      data=fresh
      for(const id of chosen)if(!data.cities.some(c=>c.id===id&&!c.archived))chosen.delete(id)
      today=localDay()
      ranges=dateShortcuts(data.org_cycles,today)
      cycles=ranges.filter(([key])=>key==='current'||key==='next')
      for(const filters of [state.beneficiary,state.sponsorship,state.report])for(const key of ['current','next']){
        if(cycles.some(([value])=>value===key))continue
        filters.contract=selection(choicesOf(filters.contract).filter(value=>value!==key))
        filters.eligibility=selection(choicesOf(filters.eligibility).filter(value=>!value.startsWith(key)))
      }
      index={...summarize(data,today),...directoryIndex(data,today)}
      tell(note)
      render()
      tablePanel.hidden=false
      if(scroll)results.querySelector('.grid-scroll')?.scrollTo(scroll)
    }catch(e){
      if(stale())return
      data=index=null
      results.replaceChildren()
      metrics.replaceChildren()
      tell((afterSave?'Saved. Reload before entering anything else. ':'')+e.message,true)
      flash.append(' ',btn('Retry','small',()=>load()))
    }finally{if(!stale()){refresh.disabled=false;tablePanel.removeAttribute('aria-busy')}}
  }
  function showLinked(kind,id,target='beneficiary'){go(target,{[directoryKinds[kind].ref]:id})}
  const context=()=>({org,data,money,today,open,save,showLinked,
    readPhoto:id=>records('photo',{org_id:org.id,id})})
  function open(k,id=null,defaults={}){
    if(stopped||writing||!data||refresh.disabled)return
    if(directoryKinds[k])openDirectory(context(),k,id,defaults)
    else openRecord(context(),k,id,defaults)
  }
  async function save(action,payload){
    if(stopped||writing)throw Error('Reopen the organization and try again.')
    writing=true
    try{
      const directory=directoryKinds[action]
      const scoped={...payload,org_id:org.id}
      const response=action==='assignments'?await assignCities(scoped):await (directory&&action!=='campaign'?directoryRecords:records)(action,scoped)
      if(stopped)return response
      const label=action==='assignments'?response.updated+' '+(response.updated===1?'city updated':'cities updated'):directory?directory.title+' saved':action==='promote'?'Student enrollment added':
        action==='donation'?(payload.kind==='payment'?'Sponsorship payment recorded':'One-time donation recorded'):views[action][0].slice(0,-1)+' saved'
      const donorNumber=action==='donor'&&!payload.id&&response.legacy_id!=null?' · ID '+response.legacy_id:''
      await load((action==='beneficiary'?'Beneficiary saved':label)+donorNumber+'.',true,action)
      return response
    }finally{writing=false}
  }
  function render(){
    const totals=index.totals
    const tile=(target,title,value,caption,params,role='')=>{
      const b=btn('','metric',()=>go(target,params))
      b.append(el('span','',symbol(target),title),el('strong',role&&value>0?'amount-'+role:'',role?money(value):value),el('small','',caption))
      return b
    }
    const active=index.sponsorship.filter(r=>r.period==='Active').length
    const historical=index.payment.filter(r=>r.status==='Legacy settlement')
    const unpaid=index.report.filter(r=>r.due>0).length
    metrics.replaceChildren(
      tile('donor','Donors',count(index.donor.length),'Individuals and companies',{}),
      tile('beneficiary','Beneficiaries',count(index.beneficiary.length),count(active)+' active sponsorships',{}),
      tile('payment','Sponsorship payments',totals.payments,totals.direct?'One-time donations · '+money(totals.direct):historical.length?
        count(historical.length)+(historical.length===1?' legacy settlement':' legacy settlements'):
        count(index.payment.length)+(index.payment.length===1?' payment · ':' payments · ')+org.currency,{},'paid'),
      tile('report','Outstanding pledges',totals.balance,count(unpaid)+' open commitments · '+org.currency,{status:['Partial','Unpaid']},'due'))
    metrics.hidden=!!directoryKinds[type]
    if(!metrics.hidden)metrics.setAttribute('aria-label','All-time totals in '+org.currency)
    head.classList.toggle('city-head',type==='city'&&profile)
    headingCount.hidden=false
    pageTitle.textContent=views[type][0]
    headingCount.textContent=count(index[type].length)
    const capacity=headingCount.textContent.replace(/\d/g,'8')+' / '+headingCount.textContent
    countSlot.setAttribute('data-capacity',capacity)
    activeNavCount=null
    nav.replaceChildren()
    smallNav.replaceChildren()
    const sections=[
      ['Records',['sponsorship','donor','beneficiary']],
      ['Financial',['payment','donation']],
      ['Reports',['report','review']],
      ['Directory',Object.keys(directoryKinds)]
    ]
    for(const [group,keys] of sections){
      nav.append(el('span','nav-group',group))
      const options=el('optgroup','')
      options.label=group
      for(const key of keys){
        if(key==='review'&&!index.review.length)continue
        const label=views[key][0]
        const b=iconButton(label,directoryKinds[key]?.icon||key,'',()=>go(key))
        if(group==='Records'){
          const value=el('span','',count(index[key].length))
          const slot=el('span','nav-count',value)
          if(key===type){
            activeNavCount=value
            slot.setAttribute('data-capacity',capacity)
          }
          b.append(slot)
        }
        if(key==='review')b.append(el('span','review-count',count(index.review.length)))
        b.setAttribute('aria-pressed',String(type===key))
        nav.append(b)
        options.append(new Option(label,key))
      }
      smallNav.append(options)
    }
    countSlot.classList.toggle('count-in-nav',!!activeNavCount)
    smallNav.value=type
    compact.replaceChildren(iconButton('','back','org-back',back),smallNav,el('span','',org.name))
    compact.firstElementChild.setAttribute('aria-label','Back to organizations')
    renderTools()
    draw()
  }
  function directoryOptions(kind){
    const rows=data[directoryKinds[kind].key].slice().sort((a,b)=>Number(!!a.archived)-Number(!!b.archived)||a.name.localeCompare(b.name))
    const boundary=rows.findIndex(r=>r.archived)
    return rows.map((r,i)=>[r.id,r.name+(r.archived?' (archived)':''),
      boundary>0?(i===0?'Active':i===boundary?'Archived':''):''])
  }
  function renderTools(){
    const s=state[type],counters=new Map()
    toolbar.setAttribute('data-register',type)
    let ageField
    function update(key,val){
      s.page=0
      if(key==='program'&&!financialView(type)){
        changeProgram(s,val)
        const {single}=programContext(s.program)
        s.sort=s.sort.filter(([field])=>!(single&&field==='program')&&field!==(single==='family'?'age':'household'))
        if(!s.sort.length)s.sort=initial(type).sort
        if(ageField)updateAgeField()
      }else s[key]=val
      updateButtons()
      draw()
    }
    const controls=el('div','filter-row register-filters')
    primary.replaceChildren()
    const reset=iconButton('','clear','clear-filters',()=>{
      const sort=s.sort.filter(([key])=>key!=='household')
      go(type,{limit:s.limit,sort:sort.length?sort:initial(type).sort})
    })
    reset.title='Clear all filters and search'
    reset.setAttribute('aria-label',reset.title)
    const active=()=>Object.keys(s).filter(k=>!['sort','page','limit'].includes(k)&&s[k]).length
    const searchBox=el('div','ws-search',symbol('search'))
    const search=el('input','record-search')
    search.type='search'
    search.placeholder=type==='payment'||type==='donation'?'Search donor, campaign or beneficiary…':'Search '+views[type][0].toLowerCase()+'…'
    search.setAttribute('aria-label','Search '+views[type][0])
    search.value=s.q
    search.oninput=()=>update('q',search.value)
    searchBox.append(search)
    const query=el('div','ws-query',searchBox)
    const row=el('div','ws-tool-row',query,controls)
    const datesRow=el('div','dates-filter')
    datesRow.id='additional-record-filters'
    const showFilters=btn('More filters','filter-trigger')
    datesRow.setAttribute('role','group')
    datesRow.setAttribute('aria-label','Additional filters')
    showFilters.title='More filters'
    const advancedBadge=el('span','filter-badge')
    const advancedSlot=el('span','filter-slot',symbol('filter'),advancedBadge)
    advancedSlot.setAttribute('aria-hidden','true')
    showFilters.prepend(advancedSlot)
    const extraKeys=['city_id','manager_id','local_organization_id','manager','donor_id','beneficiary_id']
    if(!financialView(type)&&type!=='donor')extraKeys.push('note')
    const advancedCount=()=>Number(financialView(type)&&!!(s.from||s.to))+extraKeys.reduce((total,key)=>total+choicesOf(s[key]).length,0)
    function updateButtons(){
      reset.disabled=!active()
      const n=advancedCount()
      advancedBadge.hidden=!n
      advancedBadge.textContent=n?String(n):''
      showFilters.setAttribute('data-active',String(!!n))
      showFilters.setAttribute('aria-description',n?n+' additional selection'+(n===1?'':'s')+' active':'No additional filters active')
      const cache=s.q?new WeakMap():undefined
      const matched=badRange()?null:filterRows(index[type],s,cache).length
      for(const refreshCounts of counters.values())refreshCounts(cache,matched)
    }
    /* Change option labels in place so typing, focus and selections survive
       a recount. Each total includes the other filters and all pages. */
    function dropdown(key,title,options,detail=null){
      const picker=multiFilter(key,title,options,value=>update(key,value),{detail})
      const values=['',...options.map(([value])=>value)]
      counters.set(key,(cache,matched)=>{
        const totals=matched==null?null:filterCounts(index[type],s,key,values,cache)
        if(totals&&detail?.picker.summary)totals.set('',filterRows(index[type],{
          ...s,contract:'',contractFrom:'',contractTo:''
        },cache).length)
        picker.refresh(s[key],totals,matched)
      })
      return picker.field
    }
    /* Replace only the dependent picker. Keep the open program list,
       search term, focus and scroll position intact while boxes change. */
    function updateAgeField(){
      counters.delete('eligibility')
      counters.delete('household')
      const {single,age,mixed}=programContext(s.program)
      const options=ageChoices(age,cycles,mixed)
      const next=single==='family'?dropdown('household','All households',householdChoices):
        dropdown('eligibility',mixed?'Age / household':'All ages',options)
      if(ageField){
        controls.insertBefore(next,ageField)
        ageField.remove()
      }else controls.append(next)
      ageField=next
    }
    function filter(key,title,options){
      const field=dropdown(key,title,options)
      controls.append(field)
      return field
    }
    const notes=()=>{
      const owner=financialView(type)?'donor ':type==='beneficiary'?'beneficiary ':''
      return dropdown('note','All notes',[['yes','Has '+owner+'note'],['no','No '+owner+'note']])
    }
    if(directoryKinds[type]){
      filter('status','All records',type==='campaign'?[['Active','Active'],['Upcoming','Upcoming'],['Ended','Ended']]:[['Active','Active'],['Archived','Archived']])
      if(type==='city'){
        filter('manager_id','All managers',directoryOptions('manager'))
        filter('local_organization_id','All local organizations',directoryOptions('partner'))
      }
      if(s.note||index[type].some(hasNotes))controls.append(notes())
      controls.append(reset)
      if(profile)primary.append(iconButton(views[type][1],'plus','primary',()=>open(type)))
      updateButtons()
      toolbar.replaceChildren(row)
      return
    }
    if(['sponsorship','beneficiary','report','review'].includes(type))filter('program','All programs',Object.entries(labels))
    const categories=type==='review'?['Paid date present','No paid date']:type==='donor'?['Current sponsor','Past or upcoming','No sponsorship']:type==='beneficiary'?
      ['Sponsored','No current sponsor','Upcoming']:type==='payment'?['Legacy settlement','Pledge payment']:paymentOptions
    if(type==='beneficiary'&&(choicesOf(s.status).includes('Sponsored elsewhere')||index.beneficiary.some(r=>
      r.status==='Sponsored elsewhere'||r.otherContracts?.some(c=>c.status==='Sponsored elsewhere'))))
      categories.push('Sponsored elsewhere')
    const caption=type==='payment'?'All payment types':type==='beneficiary'||type==='donor'?'All sponsorships':
      agreementView(type)?'All payments':'All statuses'
    if(type!=='donation')filter(type==='donor'?'period':'status',caption,categories.map(x=>[x,x]))
    if(type==='donor'||type==='beneficiary')filter('payment','All payments',[...paymentOptions.map(x=>[x,x]),['No pledges','No pledges',true]])
    const links=financialView(type)?index[type].flatMap(r=>r.links):[]
    if(financialView(type)){
      const programs=Object.entries(labels)
      if(type==='donation')programs.push(['unlinked','No program',true])
      filter('program','All programs',programs)
      const campaigns=new Map(links.map(a=>[a.campaign_id,a.campaign]))
      const frequencies=new Map()
      for(const name of campaigns.values())frequencies.set(name,(frequencies.get(name)||0)+1)
      const options=[...campaigns].map(([id,name])=>[id,frequencies.get(name)>1?name+' · '+id.slice(0,8):name])
      filter('campaign_id','All campaigns',options.sort((a,b)=>a[1].localeCompare(b[1])))
    }
    function dateFilter(key){
      const cycle=key==='cycle',contract=key==='contractDates',linked=cycle&&type==='payment'
      const title=cycle?'All cycles':contract?'Contract dates':'Received dates'
      const [a,b]=contract?['contractFrom','contractTo']:linked?['cycleFrom','cycleTo']:['from','to']
      const from=el('input'),to=el('input')
      from.type=to.type='date'
      from.value=s[a]||''
      to.value=s[b]||''
      from.setAttribute('aria-label','From date')
      to.setAttribute('aria-label','To date')
      const inputs=el('div','custom-range',el('label','','From',from),el('label','','To',to))
      const shortcuts=new Map(ranges.map(([id,label,range])=>[id,{label,...range}]))
      const options=(type==='donation'?[]:['last','current','next','nextTwo','later'])
        .filter(id=>shortcuts.has(id)).map(id=>[id,shortcuts.get(id).label])
      if(options.length)options[0].push('Cycles')
      options.push(['year',shortcuts.get('year').label,'Calendar years'],['previous',shortcuts.get('previous').label])
      options.push(['custom','Custom dates',true])
      const dates=id=>shortcuts.has(id)?dateRange(shortcuts.get(id)):''
      const description=id=>id==='custom'?'Custom dates · '+dateRange({start:s[a],end:s[b]}):
        shortcuts.has(id)?shortcuts.get(id).label+' · '+dates(id):''
      function setRange(start,end){
        s[a]=start
        s[b]=end
        s.page=0
        updateButtons()
        draw()
      }
      from.onchange=to.onchange=()=>setRange(from.value,to.value)
      const picker=multiFilter(key,title,options,value=>{
        const range=shortcuts.get(value)
        setRange(range?.start||'',range?.end||'')
      },{single:true,all:cycle?title:'Any dates',custom:{inputs,first:from,dates,description,inline:contract}})
      counters.set(key,(cache,matched)=>{
        if(from.value!==(s[a]||''))from.value=s[a]||''
        if(to.value!==(s[b]||''))to.value=s[b]||''
        const current=ranges.find(([id,,range])=>range.start===s[a]&&range.end===s[b]&&options.some(([key])=>key===id))
        const value=current?.[0]||(s[a]||s[b]?'custom':'')
        const total=(start='',end='')=>filterRows(index[type],{...s,[a]:start,[b]:end},cache).length
        const totals=new Map(ranges.map(([id,,range])=>[id,total(range.start,range.end)]))
        totals.set('',total())
        if(value==='custom'&&matched!=null)totals.set(value,matched)
        picker.refresh(value,totals,matched)
      })
      return picker
    }
    if(agreementView(type)||type==='payment'||type==='review')controls.append(dateFilter('cycle').field)
    if(type==='report'||type==='review')filter('role','Both roles',[['Primary','Primary'],['Co-sponsor','Co-sponsor']])
    if(showsContract(type)){
      const detail={title:'In effect during',picker:dateFilter('contractDates'),clear(){
        s.contractFrom=s.contractTo=''
      }}
      controls.append(dropdown('contract','All contracts',contractChoices(cycles),detail))
      updateAgeField()
    }
    if(canAdd(type))primary.append(iconButton(views[type][1],financialView(type)?type:'plus','primary',()=>{
      const {single}=programContext(s.program)
      open(type,null,single&&!financialView(type)?{program:single}:{})
    }))
    if(type==='report'&&payments)primary.append(iconButton(views.payment[1],'payment','primary',()=>open('payment')))
    if(financialView(type))datesRow.append(dateFilter('dates').field)
    if(type==='beneficiary'){
      for(const [kind,label] of [['city','All cities'],['manager','All managers'],['partner','All local organizations']]){
        const field=directoryKinds[kind].ref
        datesRow.append(dropdown(field,label,directoryOptions(kind)))
      }
    }
    if(['sponsorship','report'].includes(type)){
      const managers=[...new Set(index[type].map(r=>r.manager).filter(Boolean))].sort()
      if(managers.length)datesRow.append(dropdown('manager','All managers',managers.map(x=>[x,x])))
    }
    if(['report','review'].includes(type)||financialView(type)){
      const ids=new Set(index[type].map(r=>r.donor_id))
      const names=index.donor.filter(d=>ids.has(d.id)).sort((a,b)=>a.name.localeCompare(b.name))
      datesRow.append(dropdown('donor_id','All donors',names.map(d=>[d.id,d.name+(d.legacy?' · '+d.legacy:'')])))
    }
    if(financialView(type)){
      const ids=new Set(links.map(a=>a.beneficiary_id))
      const names=index.beneficiary.filter(b=>ids.has(b.id)).sort((a,b)=>a.name.localeCompare(b.name))
      datesRow.append(dropdown('beneficiary_id','All beneficiaries',names.map(b=>[b.id,b.name+(b.legacy?' · '+b.legacy:'')])))
    }
    if(type==='donor'||financialView(type))controls.append(notes())
    else datesRow.append(notes())
    if(datesRow.childElementCount){
      const panel=attachPanel(showFilters,datesRow,null,()=>datesRow.firstElementChild.firstElementChild)
      datesRow.onkeydown=event=>{
        if(event.key==='Escape'){
          event.preventDefault()
          event.stopPropagation()
          panel.close(true)
        }
      }
      datesRow.addEventListener('focusout',event=>{
        if(event.relatedTarget&&!datesRow.contains(event.relatedTarget)&&event.relatedTarget!==showFilters)panel.close()
      })
      controls.append(el('div','filter-actions',showFilters,reset))
      toolbar.replaceChildren(row,datesRow)
    }else{
      controls.append(reset)
      toolbar.replaceChildren(row)
    }
    updateButtons()
  }
  function badRange(){
    const {from,to,cycleFrom,cycleTo,contractFrom,contractTo}=state[type]
    return !!((from&&to&&from>to)||(cycleFrom&&cycleTo&&cycleFrom>cycleTo)||(contractFrom&&contractTo&&contractFrom>contractTo))
  }
  function matching(){
    const s=state[type]
    let rows=filterRows(index[type],s)
    if(type==='report')rows=rows.map(row=>({...row,share:share(row,s.from,s.to)}))
    return sortRows(rows,s.sort)
  }
  function exportNotices(rows){
    if(type==='review')return ['These historical pledges are excluded from ledger totals. A paid date alone does not confirm that a payment was received.']
    if(!agreementView(type)&&type!=='payment'&&type!=='donor'&&type!=='beneficiary')return []
    const notes=[]
    const donors=type==='donor'?new Set(rows.map(row=>row.id)):null
    const beneficiaries=type==='beneficiary'?new Set(rows.map(row=>row.id)):null
    const excluded=donors?index.review.filter(row=>donors.has(row.donor_id)).length:
      beneficiaries?index.review.filter(row=>beneficiaries.has(row.beneficiary_id)).length:index.review.length
    if(excluded)notes.push(count(excluded)+(excluded===1?
      ' historical pledge needs review and is excluded from ledger totals.':
      ' historical pledges need review and are excluded from ledger totals.')+' See Legacy review for details.')
    if(type==='payment'||donors){
      const gifts=donors?index.payment:rows
      if(gifts.some(row=>row.status==='Legacy settlement'&&(!donors||donors.has(row.donor_id))))
        notes.push(columnHelp.payment.status[1])
    }
    if(type==='report'&&rows.some(row=>row.share!==row.total))notes.push(columnHelp.report.share[1])
    return notes
  }
  function exportView(){
    if(badRange()||!data||refresh.disabled)return
    const rows=matching()
    if(!rows.length){tell('There are no matching rows to export.',true);return}
    const notices=exportNotices(rows)
    if(!notices.length)return exportRows(rows)
    const modal=el('dialog','export-review')
    modal.setAttribute('aria-label','Review CSV export')
    const cancel=btn('Cancel','cancel',()=>modal.close())
    cancel.autofocus=true
    const confirm=iconButton('Export CSV','download','primary',()=>{
      modal.close()
      exportRows(rows)
    })
    modal.append(el('h2','','Before you export'),...notices.map(text=>el('p','',text)),el('div','actions',cancel,confirm))
    modal.onclose=()=>modal.remove()
    layout.append(modal)
    modal.showModal()
  }
  function exportRows(rows){
    const keys=(views[type][2]+' '+extra[type]).split(' ')
    if(agreementView(type))keys.push('age','adults','children','contractStart','contractEnd','contract','expiry','warning')
    const headers=keys.map(key=>type==='beneficiary'&&key==='end'?'Contract ends':
      key==='contractStart'?'Contract starts':key==='contractEnd'?'Contract ends':
      heading(type,key)+(amounts.has(key)?' ('+org.currency+')':''))
    const sheet=rows.map(r=>keys.map(key=>amounts.has(key)?(r[key]/100).toFixed(2):key==='program'?(financialView(type)?r.program:labels[r.program]):
      key==='cycle'?donationCycles(r).map(c=>c.start+' – '+c.end).join(' · '):
      key==='period'&&agreementView(type)?cycleName(r):key==='warning'?ageFlag(r):key==='expiry'?contractLabels[contractBand(r)]:r[key]))
    download('BCRA-'+csvName[type]+'-'+today+'.csv',csv([headers,...sheet]))
    tell(count(rows.length)+' matching rows exported. Keep this file private.')
  }
  function inspectLegacy(row){
    const modal=el('dialog')
    modal.setAttribute('aria-label','Original pledge')
    const info=el('dl','summary-list')
    const fields=[['Beneficiary',row.name],['Program',labels[row.program]],['Legacy ID',row.legacy],['Donor',row.primary],
      ['Donor ID',row.donor_code],['Role',row.role],['Amount',money(row.total)],['Start',date(row.start)],['End',date(row.end)],
      ['Committed',date(row.made)],['Paid date',date(row.last_payment)],['Transaction ID',row.transaction],['Source index',String(row.source_index)]]
    for(const [key,value] of fields)info.append(el('dt','',key),el('dd','',value||'—'))
    const link=(title,type,id)=>btn(title,'small',()=>{modal.close();open(type,id)})
    modal.append(el('h2','',row.reason),el('p','org-name','This original entry is preserved outside the ledger.'),info,
      el('div','actions',link('Open donor','donor',row.donor_id),link('Open beneficiary','beneficiary',row.beneficiary_id),btn('Close','primary',()=>modal.close())))
    modal.onclose=()=>modal.remove()
    document.body.append(modal)
    modal.showModal()
  }
  function showCycles(s){
    cycleDates.hidden=!showsContract(type)
    cycleDates.replaceChildren()
    if(cycleDates.hidden)return
    const pair=el('div','cycle-pair')
    for(const [key,label,range] of cycles){
      const matches=(s.from===range.start&&s.to===range.end)||(s.contractFrom===range.start&&s.contractTo===range.end)||
        choicesOf(s.contract).includes(key)||choicesOf(s.eligibility).some(value=>value.startsWith(key))
      if(pair.childElementCount)pair.append(symbol('arrow'))
      pair.append(el('span','key-period'+(matches?' selected-period':''),el('strong','',label),dateRange(range)))
    }
    cycleDates.append(cycles.length?pair:'No current cycle configured')
    if(choicesOf(s.contract).includes('year'))cycleDates.append(el('span','key-period selected-period',el('strong','','Next 12 months'),
      dateRange({start:today,end:anniversary(today,1)})))
    if(profile&&index.sponsorship.length&&['beneficiary','sponsorship'].includes(type)){
      cycleDates.append(iconButton('Roll over cycle','rollover','small',()=>{
        if(!data||refresh.disabled||writing)return
        const refreshAfter=note=>load(note,true)
        const previous=type==='sponsorship'&&!badRange()?()=>renewalReview(context(),matching(),refreshAfter):null
        rolloverReview(context(),refreshAfter,previous)
      }))
    }
  }
  /* Build the footer from the same columns and full matching set as the
     table. Only the body is paginated. Review rows stay outside the ledger. */
  function tableTotals(cols,rows,showActions){
    const first=cols.findIndex(key=>amounts.has(key))
    if(first<0)return null
    let caption=rows.length===index[type].length?'Total':'Filtered total'
    if(type==='review'){
      const dated=rows.filter(row=>row.last_payment).length
      caption=count(dated)+' with a paid date · Excluded from ledger'
    }
    const title=el('th','',el('span','',caption+' · '+org.currency))
    title.colSpan=first
    title.scope='row'
    const line=el('tr','',title)
    for(const key of cols.slice(first)){
      if(!amounts.has(key)){
        line.append(el('td','total-spacer'))
        continue
      }
      const amount=sum(rows,type==='review'?'paid':key)
      const value=money(amount)
      const cell=el('td','numeric',amount>0?el('span','total-amount amount-'+amountRoles[key],value):value)
      cell.setAttribute('data-label',heading(type,key))
      line.append(cell)
    }
    if(showActions)line.append(el('td','total-spacer'))
    return el('tfoot','record-totals',line)
  }
  /* Keep the footer mounted across redraws so the controls retain focus and
     Refresh stays available even when a filter returns no records. */
  function updatePager(s,total){
    size.hidden=steps.hidden=!total
    if(!total){
      s.page=0
      pageInfo.replaceChildren()
      return 0
    }
    const pages=Math.ceil(total/s.limit)
    s.page=Math.min(s.page,pages-1)
    const first=s.page*s.limit
    size.value=String(s.limit)
    prev.disabled=!s.page
    next.disabled=s.page+1>=pages
    const range=count(first+1)+'–'+count(Math.min(first+s.limit,total))+' of '+count(total)
    pageInfo.replaceChildren('Page '+count(s.page+1)+' of '+count(pages)+' ',el('span','page-range','('+range+')'))
    return first
  }
  function draw(restore){
    hint.hide()
    /* Keep a scrolled column in view when filters or pagination rebuild this table. */
    const previous=results.querySelector?.('table[data-register="'+type+'"]')
    const left=restore?.left??previous?.parentElement.scrollLeft??0
    const headerLeft=restore?.headerLeft??previous?.tHead.scrollLeft??0
    if(!refresh.disabled)tell()
    actionObserver?.disconnect()
    const s=state[type]
    showCycles(s)
    primary.hidden=!primary.childElementCount
    selectedBar.hidden=true
    selectedBar.replaceChildren()
    const invalid=badRange()
    exportButton.disabled=invalid
    if(invalid){
      updatePager(s,0)
      headingCount.hidden=true
      if(activeNavCount)activeNavCount.textContent=''
      live.textContent='Choose an end date on or after the start date.'
      results.replaceChildren(el('p','status error',live.textContent))
      return
    }
    headingCount.hidden=false
    const {single,mixed}=programContext(s.program)
    const rows=matching(),cols=columnsFor(type,single)
    const first=updatePager(s,rows.length)
    live.textContent=count(rows.length)+' of '+count(index[type].length)+' '+(type==='report'?'pledges':views[type][0].toLowerCase())
    headingCount.textContent=rows.length===index[type].length?count(rows.length):count(rows.length)+' / '+count(index[type].length)
    if(activeNavCount)activeNavCount.textContent=headingCount.textContent
    results.replaceChildren()
    const canEdit=profile&&(!!directoryKinds[type]||type==='donor'||type==='beneficiary'||type==='sponsorship')
    const showActions=canEdit||index[type].some(hasNotes)||
      (type==='beneficiary'&&rows.some(r=>r.latestSponsorNote?.trim()))
    const actionClass=canEdit?'cell-action':'cell-action notes-only'
    const canSelect=type==='city'&&profile
    const eligible=canSelect?rows.filter(r=>!r.archived):[]
    const boxes=[]
    const group=el('input','ac-check')
    group.type='checkbox'
    group.setAttribute('aria-label','Select all matching active cities across pages')
    function selectionChanged(){
      const n=eligible.filter(r=>chosen.has(r.id)).length
      group.indeterminate=n>0&&n<eligible.length
      group.checked=n>0&&n===eligible.length
      group.disabled=!eligible.length
      for(const [id,box] of boxes)box.checked=chosen.has(id)
      selectedBar.hidden=chosen.size===0
      primary.hidden=!selectedBar.hidden
      selectedBar.replaceChildren(el('strong','',count(chosen.size)+' selected'),
        el('span','',chosen.size>n?(chosen.size-n)+' hidden by filters':''),
        btn('Clear','ac-link',()=>{chosen.clear();selectionChanged()}),
        iconButton('Assign cities','city','primary small',()=>openAssignments(context(),{selected:chosen})))
    }
    if(canSelect){
      group.onchange=()=>{
        for(const r of eligible)if(group.checked)chosen.add(r.id);else chosen.delete(r.id)
        selectionChanged()
      }
      selectionChanged()
    }
    if(!rows.length){
      const filtered=index[type].length>0
      const empty=el('div','record-empty',el('h3','',filtered?'No matching records':'No '+(type==='report'?'pledges':views[type][0].toLowerCase())+' yet'))
      if(filtered)empty.append(btn('Clear filters','small',()=>go(type,{})))
      else if(type==='sponsorship'&&!data.enrollments.length)empty.append(el('p','','Start with a donor and a beneficiary, then connect them for a sponsorship period.'))
      else if(type==='report')empty.append(btn('View sponsorships','small',()=>go('sponsorship')))
      else if(type==='donation')empty.append(el('p','','One-time gifts support a campaign or beneficiary without paying a sponsorship pledge.'))
      else if(type==='payment')empty.append(el('p','','Payments toward sponsorship pledges will appear here.'))
      else empty.append(el('p','','Saved records will appear here.'))
      if(!filtered&&profile&&['sponsorship','donation'].includes(type)&&!data.donors.length)
        empty.append(btn('Add donor','small',()=>open('donor')))
      if(!filtered&&profile&&type==='sponsorship'&&!data.enrollments.length)
        empty.append(btn('Add beneficiary','small',()=>open('beneficiary')))
      results.append(empty)
      return
    }
    const wrap=el('div','grid-scroll'),grid=el('table','records-grid'),tr=el('tr')
    grid.setAttribute('data-register',type)
    /* Reserve space for the full register even when a filter makes the total smaller. */
    if(cols.some(key=>amounts.has(key))){
      const maximum=type==='review'?sum(index.review,'total'):type==='payment'?index.totals.payments:type==='donation'?index.totals.direct:type==='campaign'?index.totals.gifts:
        type==='donor'?Math.max(index.totals.pledged,index.totals.gifts):index.totals.pledged
      const length=money(maximum).length
      if(length>11)grid.setAttribute('data-amount-width',length>15?'extra':'wide')
    }
    if(!directoryKinds[type])grid.classList.add('register-list')
    if(agreementView(type)||type==='beneficiary'||type==='donor')grid.classList.add('agreement-list')
    function checkOverlap(){
      if(showActions)wrap.classList.toggle('actions-overlap',wrap.scrollWidth-wrap.clientWidth-wrap.scrollLeft>1)
    }
    wrap.onscroll=()=>{hint.scroll();checkOverlap()}
    grid.setAttribute('aria-label',views[type][0])
    wrap.tabIndex=0
    const header=el('thead','',tr)
    header.onscroll=hint.scroll
    let focus
    if(canSelect)tr.append(el('th','city-select',group))
    for(const key of cols){
      const title=key==='age'&&(mixed||(!s.program&&index[type].some(r=>r.program==='family')))?
        'Age / household':columnLabel(type,key)
      const details=sortDetails(type,key,single)
      function update(field,action){
        changeSort(s,field,action)
        draw({key,left:wrap.scrollLeft,headerLeft:header.scrollLeft})
      }
      const help=columnHelp[type]?.[key]
      const controls=sortControls(key,title,s.sort,update,help&&hint.column(title,help))
      const th=el('th',amounts.has(key)||key==='count'||campaignCounts[key]?'numeric':'',controls)
      th.setAttribute('data-column',key)
      if(restore?.key===key)focus=controls.firstElementChild
      if(details.length){
        const option=field=>sortControls(field,heading(type,field),s.sort,update)
        const {trigger,menu}=sortMenu(title,details.map(option))
        controls.append(trigger)
        results.append(menu)
        for(const [field] of s.sort)if(details.includes(field))th.append(option(field))
      }
      if(['age','household','status','period','cycle','reason','contractEnd'].includes(key)||
        (key==='end'&&showsContract(type)))th.classList.add('status-heading')
      th.scope='col'
      const [first,dir]=s.sort[0]
      if(first===key||details.includes(first))th.setAttribute('aria-sort',dir===1?'ascending':'descending')
      tr.append(th)
    }
    if(showActions){
      const title=financialView(type)?'Donor note':type==='campaign'?'Edit':canEdit?'Notes and edit':'Notes'
      const actions=el('th',actionClass,el('span','ws-sr',title))
      actions.scope='col'
      tr.append(actions)
    }
    grid.append(header)
    const body=el('tbody')
    for(const r of rows.slice(first,first+s.limit)){
      const tr=el('tr')
      const details=()=>type==='review'?inspectLegacy(r):open(type==='report'?'sponsorship':type,r.id)
      tr.onclick=event=>{if(!event.target.closest('button,input,.city-select,.cell-action')&&!window.getSelection()?.toString())details()}
      if(canSelect){
        const check=el('input','ac-check')
        check.type='checkbox'
        check.checked=chosen.has(r.id)
        check.disabled=!!r.archived
        check.setAttribute('aria-label','Select '+r.name)
        check.onchange=()=>{if(check.checked)chosen.add(r.id);else chosen.delete(r.id);selectionChanged()}
        boxes.push([r.id,check])
        const checkCell=el('td','city-select',check)
        checkCell.onclick=e=>{if(e.target===checkCell)check.click()}
        tr.append(checkCell)
      }
      for(const key of cols){
        const value=r[key], cell=el('td')
        if(key!==cols[0]&&!directoryKinds[type])
          cell.setAttribute('data-label',key==='age'&&r.program==='family'?'Household':columnLabel(type,key))
        if(key===cols[0]||key==='primary'||key==='secondary'||key==='name'){
          const label=key===cols[0]?btn(value||'View record','record-link',details):el('span','',value||'—')
          cell.append(label)
          if(type==='report'&&key==='primary')cell.append(el('small','person-detail',r.role))
          if(key==='name'&&type==='donor'&&r.company&&r.company!==r.name)cell.append(el('small','',r.company))
          if(key==='name'&&visibleColumns[type]&&!financialView(type)){
            const detail=identityDetail(type,r,single)
            cell.className='person-value'
            if(detail)cell.append(el('small','person-detail',detail))
          }
        }else if(key==='contact'){
          cell.className='contact-value'
          const at=r.email?.indexOf('@')??-1
          cell.append(at>0?el('span','',value.slice(0,at+1),el('wbr'),value.slice(at+1)):el('span','',value||'—'))
          if(r.email&&r.phone)cell.append(el('small','',r.phone))
        }else if(key==='count'||campaignCounts[key]){
          cell.className='numeric'
          if(campaignCounts[key]&&value){
            const target=campaignCounts[key]
            const name=views[target][0].toLowerCase()
            const link=btn(count(value),'dir-linked',()=>showLinked(type,r.id,target))
            link.setAttribute('aria-label','View '+count(value)+' '+(value===1?name.slice(0,-1):name)+' for '+r.name)
            cell.append(link)
          }else cell.textContent=count(value)
        }else if(type==='donation'&&key==='campaign'&&r.unassigned>0){
          cell.append(statusLines(value,money(r.unassigned)+' unallocated','amber'))
        }else if(key==='cycle'){
          cell.className='state-value'
          const cycles=donationCycles(r)
          if(!cycles.length)cell.append(statusLines('No sponsorship'))
          else for(const cycle of cycles)cell.append(el('div','',statusLines(cycleName(cycle),dateRange(cycle))))
        }else if(key==='due'){
          const payment=agreementView(type)?r.status:r.payment
          const breakdown=r.paymentCounts&&paymentBreakdown(r)
          const detail=breakdown?hint.value(payment,'payment-breakdown',['Pledge breakdown',breakdown]):payment
          cell.className='numeric payment-value'
          cell.append(statusLines(payment==='No pledges'?'—':money(value),detail,paymentFlags[payment]))
        }else if(key==='household'||(key==='age'&&r.program==='family')){
          const [adults,children]=householdText(r)
          cell.className='household-value'
          cell.append(statusLines(adults,children,r.adults==null||r.children==null?'amber':''))
        }else if(key==='age'&&(r.limit||r.ageBand==='missing')){
          const historical=r.expiry==='expired'&&!r.contractSponsored
          const band='age-'+(r.ageBand||'normal')+(historical?' age-history':'')
          const milestone=r.ageBand==='approaching'?'Turns ':r.ageBand==='reached'?'Turned ':''
          const title=r.ageBand==='missing'?'Missing date of birth':value==null?'Check date of birth':
            String(value)+(milestone?' · '+milestone+r.limit:'')
          const age=hint.value(value==null?'Age unavailable':String(value),'age-status '+band,ageDetail(r,today))
          cell.className='age-value'
          cell.append(statusLines(title,milestone?date(r.limitDate):'',value==null?'amber':ageFlags[r.ageBand],age))
        }else if((type==='beneficiary'&&key==='end')||key==='contractEnd'){
          const term=key==='contractEnd'?{...r,start:r.contractStart,end:r.contractEnd}:r
          const band=contractBand(term)
          const [title,period]=contractDisplay(term,band)
          const contract=hint.value(title,'contract-value expiry-'+band,expiryDetail(term))
          cell.className='nowrap expiry-value'
          cell.append(statusLines(title,period,contractFlags[band],contract))
        }else if(key==='end'&&agreementView(type)){
          cell.className='nowrap state-value'
          cell.append(statusLines(cycleName(r),dateRange(r)))
        }else if(key==='linked'){
          if(r.linked){
            const link=btn(count(r.linked),'dir-linked',()=>showLinked(type,r.id))
            link.setAttribute('aria-label','View '+r.linked+' beneficiaries for '+r.name)
            cell.append(link)
          }else cell.textContent='0'
        }else if(key==='places'){
          const assign=profile&&!r.archived
          const showCities=()=>assign?openAssignments(context(),{kind:type,record:r}):details()
          const chips=btn('','cities-preview',showCities)
          chips.setAttribute('aria-label',(assign?'Manage cities for ':'View cities for ')+r.name+' ('+r.places+')')
          chips.title=r.city_names||(assign?'Assign cities':'No cities assigned')
          if(!r.places)chips.append(el('span','city-none',assign?'+ Assign cities':'Unassigned'))
          else{
            for(const name of r.cityNames.slice(0,2))chips.append(el('span','city-mini',name))
            if(r.places>2)chips.append(el('span','city-more','+'+(r.places-2)))
          }
          cell.append(chips)
        }else if(type==='city'&&(key==='manager'||key==='organization')){
          const target=key==='manager'?'manager':'partner'
          if(value)cell.append(btn(value,'dir-arrow',()=>open(target,r[directoryKinds[target].ref])))
          else cell.textContent='Unassigned'
        }else if(key==='reason'&&type==='review'){
          cell.append(statusLines(value,'','amber'))
        }else if(key==='status'||key==='period'){
          cell.className='state-value'
          let detail='',flag=''
          if(type==='payment'){
            cell.classList.add('donation-kind')
            const parts=[]
            if(r.campaign&&r.campaign!=='Unallocated')parts.push(r.campaign)
            if(r.unassigned>0){
              parts.push(money(r.unassigned)+' unallocated')
              flag='amber'
            }
            detail=parts.join(' · ')
          }else if(value==='Sponsored elsewhere')detail='On another contract'
          else if(type==='beneficiary'&&r.sponsorshipEnd){
            detail=value==='No current sponsor'?'Ended '+date(r.sponsorshipEnd):
              dateRange({start:r.sponsorshipStart,end:r.sponsorshipEnd})
          }
          cell.append(statusLines(value,detail,flag))
        }else if(amounts.has(key)){
          cell.className='numeric'
          cell.textContent=r.payment==='No pledges'&&key!=='donated'?'—':money(value)
        }else if(key==='program')cell.textContent=(financialView(type)?value:labels[value])||'—'
        else if(dates.has(key)){cell.className='nowrap';cell.textContent=date(value)}
        else cell.textContent=value??'—'
        tr.append(cell)
      }
      if(showActions){
        const right=el('td',actionClass)
        const sponsors=type==='sponsorship'?index.sponsorsByAgreement(r.id):[r]
        const note=noteButton(recordNotes(type,r,sponsors))
        if(note)right.append(note)
        if(canEdit){
          const restriction=editRestriction(type,r,sponsors,money)
          if(restriction){
            const lock=hint.value('Why editing is locked for '+r.name,'edit-lock',restriction)
            lock.replaceChildren(symbol('lock'))
            right.append(lock)
          }else if(type==='sponsorship'){
            right.append(editPencil('Edit sponsorship for '+r.name,()=>open('sponsorship',r.id,{edit:true})))
          }else{
            const caption=(directoryKinds[type]?'Edit ':'Edit contact information for ')+r.name
            right.append(editPencil(caption,()=>open(type,r.id,directoryKinds[type]?{edit:true}:{inlineEdit:true})))
          }
        }
        tr.append(right)
      }
      body.append(tr)
    }
    grid.append(body)
    const footer=tableTotals(cols,rows,showActions)
    if(footer)grid.append(footer)
    wrap.append(grid)
    results.append(wrap)
    wrap.scrollLeft=left
    header.scrollLeft=headerLeft
    focus?.focus({preventScroll:true})
    if(showActions&&typeof ResizeObserver!=='undefined'){
      actionObserver=new ResizeObserver(checkOverlap)
      actionObserver.observe(wrap)
      actionObserver.observe(grid)
    }
    checkOverlap()
  }
  load()
  const stop=()=>{hint.hide();actionObserver?.disconnect();stopped=true;generation++;data=index=null;root.replaceChildren()}
  stop.showDirectory=()=>go('city',{})
  return stop
}
