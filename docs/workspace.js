import {directoryKinds,directoryViews,directoryIndex,checkDirectory,openDirectory,editPencil} from './directory.js?v=directory1'
import {records,reviewLegacy,directoryRecords} from './connection.js?v=directory1'
import {openRecord} from './record-forms.js?v=directory1'
import {tables,labels,sum,localDay,summarize,cyclesFor,filterRows,sortRows,share,csv} from './ledger.js?v=directory1'
import {renewalReview} from './renewals.js?v=directory1'

const views={
  sponsorship:['Sponsorships','New sponsorship','name program primary secondary start end total paid due status','end',-1],
  donor:['Donors','New donor','name legacy city email phone count paid due','name',1],
  beneficiary:['Beneficiaries','New beneficiary','name program legacy city age end primary status','name',1],
  donation:['Donations','Record donation','name start campaign recipient reference status paid','start',-1],
  report:['Pledge report','','primary role name program start end total share paid due status','end',-1],
  review:['Legacy review','','name primary role start end total last_payment reason','end',-1],
  ...directoryViews
}
const headings={linked:'Beneficiaries',places:'Assigned cities',city_names:'City names',source_index:'Original index',reason:'Review reason',name:'Name',legacy:'Legacy ID',company:'Company',city:'City',email:'Email',phone:'Phone',address:'Address',
  primary:'Sponsor',secondary:'Co-sponsor',program:'Program',start:'Start',end:'End',total:'Pledged',paid:'Paid',due:'Balance',
  count:'Pledges',age:'Age',status:'Status',period:'Coverage',campaign:'Campaign',reference:'Reference',recipient:'Beneficiary',
  role:'Role',share:'In range',donor_code:'Donor ID',made:'Pledged on',last_payment:'Last payment',transaction:'Transaction ID',
  qbid:'QuickBooks ID',contract:'Contract',school:'School',gpa:'GPA',adults:'Adults',children:'Children',warning:'Age flag',
  manager:'Manager',organization:'Local organization',unassigned:'Unallocated',dob:'Date of birth'}
const extra={city:'legacy email phone address',manager:'legacy city_names address',partner:'legacy city_names address',review:'legacy donor_code program made transaction source_index status',donor:'company qbid address total last_payment period',beneficiary:'start contract dob children adults manager organization school gpa secondary phone email address warning',sponsorship:'legacy city manager period',donation:'qbid legacy unassigned',report:'donor_code qbid legacy made last_payment transaction city manager period'}
const amounts=new Set(['paid','total','due','share','unassigned'])
const dates=new Set(['start','end','dob','made','last_payment'])
const prettyDate=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})
const date=value=>value?prettyDate.format(new Date(value+'T00:00:00Z')):'—'
const count=n=>n.toLocaleString('en-CA')
const csvName={city:'Cities',manager:'Managers',partner:'Local-organizations',review:'Unmatched-pledges',donor:'Donors',beneficiary:'Beneficiaries',donation:'Donations',sponsorship:'Sponsorships',report:'Pledges'}
function el(tag,css,...children){
  const node=document.createElement(tag)
  if(css)node.className=css
  node.append(...children)
  return node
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
function initial(type){
  const [, , ,key,dir]=views[type]
  return {sort:[[key,dir],...(key==='name'?[]:[['name',1]])],q:'',page:0,limit:25}
}
function heading(type,key){
  if(type==='review'&&key==='last_payment')return 'Paid date'
  if(key==='name'&&directoryKinds[type])return directoryKinds[type].title
  if(key==='name')return type==='donor'||type==='donation'?'Donor':'Beneficiary'
  if(type==='donation'&&key==='start')return 'Received on'
  if(type==='donation'&&key==='paid')return 'Amount'
  if(type==='donor'&&key==='paid')return 'Donated'
  if(type==='beneficiary'&&key==='end')return 'Contract ends'
  if(type==='beneficiary'&&key==='primary')return 'Latest sponsor'
  return headings[key]
}
export function mountWorkspace(root,org,back){
  const profile=org.role!=='treasurer',payments=org.role!=='staff'
  const format=new Intl.NumberFormat('en-CA',{style:'currency',currency:org.currency})
  const money=minor=>format.format(minor/100)
  const today=localDay()
  const state=Object.fromEntries(Object.keys(views).map(k=>[k,initial(k)]))
  const nav=el('nav','record-nav'), toolbar=el('section','record-tools'), results=el('section','record-table')
  const metrics=el('div','record-metrics'),flash=el('div'), refresh=btn('Refresh','small',()=>load())
  const navigate=btn('← Organizations','back',back)
  const head=el('div','workspace-head',el('div','',navigate,el('h1','',org.name)),
    el('div','ws-buttons',el('span','currency',org.currency),refresh))
  const tablePanel=el('div','data-panel',nav,toolbar,results)
  const live=el('span','live-count')
  live.setAttribute('aria-live','polite')
  flash.setAttribute('role','status')
  root.replaceChildren(head,flash,metrics,tablePanel)
  nav.setAttribute('aria-label','Organization records')
  let type='sponsorship',data,index,generation=0,stopped=false,writing=false
  const canAdd=k=>k==='donation'?payments:profile && k!=='report' && k!=='review'
  function tell(note='',error=false){
    flash.className=note?'status ws-message'+(error?' error':''):''
    flash.textContent=note
  }
  function go(k,params){
    if(!data||writing)return
    type=k
    if(params)state[k]={...initial(k),...params}
    tell()
    render()
  }
  async function load(note='',afterSave=false,changed=''){
    const current=++generation
    const stale=()=>stopped||current!==generation
    refresh.disabled=true
    tablePanel.hidden=metrics.hidden=true
    tablePanel.setAttribute('aria-busy','true')
    tell(afterSave?'Saved. Refreshing records…':'Loading organization records…')
    /* Contact edits do not touch financial rows. Keep those pages in memory
       and fetch the affected registers before reopening the profile. */
    const partial=data&&(directoryKinds[changed]||changed==='beneficiary'||changed==='donor')
    const fresh=partial?{...data}:{}
    const queue=!partial?tables.slice():changed==='donor'?['donors']:['beneficiaries','enrollments']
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
      if(!partial||changed!=='donor')requests.push(directoryRecords('list',{org_id:org.id}).then(snapshot=>{
        Object.assign(fresh,checkDirectory(snapshot,org.id))
      }))
      if(!partial)requests.push(reviewLegacy(org.id).then(rows=>{
        if(!Array.isArray(rows)||rows.some(r=>r.org_id!==org.id))throw Error('Unable to verify the review records.')
        fresh.legacy_review=rows
      }))
      await Promise.all(requests)
      if(stale())return
      data=fresh
      index={...summarize(data,today),...directoryIndex(data)}
      tell(note)
      render()
      tablePanel.hidden=metrics.hidden=false
    }catch(e){
      if(stale())return
      data=index=null
      results.replaceChildren()
      metrics.replaceChildren()
      tell((afterSave?'Saved. Reload before entering anything else. ':'')+e.message,true)
      flash.append(' ',btn('Retry','small',()=>load()))
    }finally{if(!stale()){refresh.disabled=false;tablePanel.removeAttribute('aria-busy')}}
  }
  function showLinked(kind,id){go('beneficiary',{[directoryKinds[kind].ref]:id})}
  const context=()=>({org,data,money,today,open,save,showLinked})
  function open(k,id=null,defaults={}){
    if(stopped||writing||!data)return
    if(directoryKinds[k])openDirectory(context(),k,id,defaults)
    else openRecord(context(),k,id,defaults)
  }
  async function save(action,payload){
    if(stopped||writing)throw Error('Reopen the organization and try again.')
    writing=true
    try{
      const directory=directoryKinds[action]
      const response=await (directory?directoryRecords:records)(action,{...payload,org_id:org.id})
      if(stopped)return response
      const label=directory?directory.title+' saved':action==='promote'?'Student enrollment added':action==='donation'?'Donation recorded':views[action][0].slice(0,-1)+' saved'
      await load((action==='beneficiary'?'Beneficiary saved':label)+'.',true,action)
      return response
    }finally{writing=false}
  }
  function render(){
    const totals=index.totals
    const tile=(target,title,value,caption,params)=>{
      const b=btn('','metric',()=>go(target,params))
      b.append(el('span','',title),el('strong','',value),el('small','',caption))
      return b
    }
    const active=index.sponsorship.filter(r=>r.period==='Active').length
    const historical=index.donation.filter(r=>r.status==='Legacy settlement')
    const unpaid=index.report.filter(r=>r.due>0).length
    metrics.replaceChildren(
      tile('donor','Donors',count(index.donor.length),'Individual and company records',{}),
      tile('beneficiary','Beneficiaries',count(index.beneficiary.length),count(active)+' active sponsorships',{}),
      tile('donation',historical.length?'Payments & settlements':'Donations received',money(totals.gifts),historical.length?count(historical.length)+' dated legacy settlements included':count(index.donation.length)+' payments · all time',{}),
      tile('report','Outstanding pledges',money(totals.balance),count(unpaid)+' open commitments · all time',{outstanding:true}))
    nav.replaceChildren()
    for(const [key,view] of Object.entries(views)){
      if(key==='review'&&!index.review.length)continue
      const b=btn(key==='review'?view[0]+' ('+index.review.length+')':view[0],'',()=>go(key))
      b.setAttribute('aria-pressed',String(type===key))
      if(key==='city')b.classList.add('directory-start')
      nav.append(b)
      if(type===key&&typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{
        if(!b.isConnected)return
        const over=b.getBoundingClientRect(),bounds=nav.getBoundingClientRect()
        if(over.right>bounds.right)nav.scrollLeft+=over.right-bounds.right+14
        if(over.left<bounds.left)nav.scrollLeft-=bounds.left-over.left+14
      })
    }
    renderTools()
    draw()
  }
  const directoryOptions=kind=>data[directoryKinds[kind].key].slice().sort((a,b)=>a.name.localeCompare(b.name))
    .map(r=>[r.id,r.name+(r.archived?' (archived)':'')])
  function renderTools(){
    const s=state[type], update=(key,val)=>{s[key]=val;s.page=0;draw()}
    const controls=el('div','filter-row'),actions=el('div','ws-buttons')
    const search=el('input','record-search')
    search.type='search'
    search.placeholder=type==='donation'?'Search donor, reference, beneficiary…':'Search names, IDs, contacts…'
    search.setAttribute('aria-label','Search '+views[type][0])
    search.value=s.q
    search.oninput=()=>update('q',search.value)
    controls.append(search)
    const filter=(key,title,options)=>controls.append(select(title,options,s[key],value=>update(key,value)))
    if(directoryKinds[type]){
      filter('status','All records',[['Active','Active'],['Archived','Archived']])
      if(type==='city'){
        filter('manager_id','All managers',directoryOptions('manager'))
        filter('local_organization_id','All local organizations',directoryOptions('partner'))
      }
      controls.append(btn('Reset filters','clear-filters',()=>go(type,{})))
      actions.append(btn('Export CSV','',exportView))
      if(profile)actions.append(btn('+ '+views[type][1],'primary',()=>open(type)))
      toolbar.replaceChildren(el('div','ws-tool-row',controls,actions))
      return
    }
    if(['sponsorship','beneficiary','report','review'].includes(type))filter('program','All programs',Object.entries(labels))
    const categories=type==='review'?['Paid date present','No paid date']:type==='donor'?['Current sponsor','Past or upcoming','No sponsorship']:type==='beneficiary'?
      ['Sponsored','No current sponsor','Upcoming']:type==='donation'?['Legacy settlement','Pledge payment','Direct donation']:['Paid','Partial','Unpaid']
    filter(type==='donor'?'period':'status',type==='donation'?'All donations':'All statuses',categories.map(x=>[x,x]))
    if(['sponsorship','report'].includes(type)){
      filter('period','All periods',['Active','Ended','Upcoming'].map(x=>[x,x]))
      const toggle=btn('Balance due','chip',()=>{s.outstanding=!s.outstanding;s.page=0;renderTools();draw()})
      toggle.setAttribute('aria-pressed',String(!!s.outstanding))
      controls.append(toggle)
    }
    if(type==='report'||type==='review')filter('role','Both roles',[['Primary','Primary'],['Co-sponsor','Co-sponsor']])
    if(type==='beneficiary'){
      filter('contract','All contracts',['Active','Ended','Upcoming','Missing'].map(x=>[x,x]))
      const age=btn('Age review','chip',()=>{s.warning=!s.warning;s.page=0;renderTools();draw()})
      age.setAttribute('aria-pressed',String(!!s.warning))
      controls.append(age)
    }
    actions.append(btn('Export CSV','',exportView))
    if(canAdd(type))actions.append(btn('+ '+views[type][1],'primary',()=>open(type,null,s.program?{program:s.program}:{})))
    if(!canAdd(type)&&type==='report'&&payments)actions.append(btn('+ Record donation','primary',()=>open('donation')))
    const row=el('div','ws-tool-row',controls,actions)
    const datesRow=el('div','filter-row dates-filter')
    if(type!=='donor'){
      const from=el('input'),to=el('input')
      from.type=to.type='date'
      from.value=s.from||'';to.value=s.to||''
      from.setAttribute('aria-label','From date');to.setAttribute('aria-label','To date')
      from.onchange=()=>update('from',from.value)
      to.onchange=()=>update('to',to.value)
      const days=type==='donation'?'Received':type==='beneficiary'?'Contract overlaps':'Coverage overlaps'
      datesRow.append(el('span','',days),from,el('span','','to'),to)
      const y=Number(today.slice(0,4))
      const options=[['year','This year'],['previous','Last year']]
      const cycles=cyclesFor(data.org_cycles,y)
      if(type!=='donation'&&cycles.length)options.unshift(['current','This cycle'],['last','Previous cycle'],['next','Next cycle'])
      const preset=select('Date shortcuts',options,'',value=>{
        if(value==='year'||value==='previous'){
          const year=value==='year'?y:y-1
          s.from=year+'-01-01';s.to=year+'-12-31'
        }else{
          const i=cycles.findIndex(c=>c.start<=today && today<=c.end)
          const c=value && i>=0?cycles[i+({current:0,last:-1,next:1})[value]]:null
          s.from=c?.start||'';s.to=c?.end||''
        }
        s.page=0;renderTools();draw()
      })
      datesRow.append(preset)
    }
    if(type==='beneficiary'){
      for(const [kind,label] of [['city','All cities'],['manager','All managers'],['partner','All local organizations']]){
        const field=directoryKinds[kind].ref
        datesRow.append(select(label,directoryOptions(kind),s[field],v=>update(field,v)))
      }
    }
    if(['sponsorship','report'].includes(type)){
      const managers=[...new Set(index[type].map(r=>r.manager).filter(Boolean))].sort()
      if(managers.length)datesRow.append(select('All managers',managers.map(x=>[x,x]),s.manager,value=>update('manager',value)))
    }
    if(type==='report'||type==='review'){
      const names=index.donor.filter(d=>type==='review'||d.count).sort((a,b)=>a.name.localeCompare(b.name))
      datesRow.append(select('All donors',names.map(d=>[d.id,d.name+(d.legacy?' · '+d.legacy:'')]),s.donor_id,value=>update('donor_id',value)))
    }
    if(type==='sponsorship'&&profile&&index.sponsorship.length){
      datesRow.append(btn('Review renewals','small',()=>{
        if(!badRange())renewalReview(context(),matching(),(note)=>load(note,true))
      }))
    }
    datesRow.append(btn('Reset filters','clear-filters',()=>go(type,{})))
    toolbar.replaceChildren(row,datesRow)
  }
  function badRange(){
    const {from,to}=state[type]
    return !!(from&&to&&from>to)
  }
  function matching(){
    const s=state[type]
    let rows=filterRows(index[type],s)
    if(s.outstanding)rows=rows.filter(r=>r.due>0)
    if(type==='report')rows=rows.map(row=>({...row,share:share(row,s.from,s.to)}))
    return sortRows(rows,s.sort)
  }
  function exportView(){
    if(badRange()||!data)return
    const rows=matching()
    if(!rows.length){tell('There are no matching rows to export.',true);return}
    const keys=(views[type][2]+' '+extra[type]).split(' ')
    const headers=keys.map(key=>heading(type,key)+(amounts.has(key)?' ('+org.currency+')':''))
    const sheet=rows.map(r=>keys.map(key=>amounts.has(key)?(r[key]/100).toFixed(2):key==='program'?labels[r.program]:r[key]))
    download('BCRA-'+csvName[type]+'-'+today+'.csv',csv([headers,...sheet]))
    tell(count(rows.length)+' matching rows exported. Keep this file private.')
  }
  function inspectLegacy(row){
    const modal=el('dialog')
    modal.setAttribute('aria-label','Original pledge')
    const info=el('dl','summary-list')
    const fields=[['Beneficiary',row.name],['Program',labels[row.program]],['Program ID',row.legacy],['Donor',row.primary],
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
  function draw(){
    const s=state[type]
    if(badRange()){
      results.replaceChildren(el('p','status error','Choose an end date on or after the start date.'))
      return
    }
    const rows=matching(),cols=views[type][2].split(' ')
    const pages=Math.max(1,Math.ceil(rows.length/s.limit))
    s.page=Math.min(s.page,pages-1)
    const first=s.page*s.limit
    live.textContent=count(rows.length)+' of '+count(index[type].length)+' '+(type==='report'?'pledges':views[type][0].toLowerCase())
    const totals=el('div','filtered-summary',live)
    if(type==='report'||type==='sponsorship'||type==='donation'){
      for(const key of type==='donation'?['paid']:type==='report'?['total','share','paid','due']:['total','paid','due'])
        totals.append(el('span','',heading(type,key)+' ',el('b','',money(sum(rows,key)))))
    }
    results.replaceChildren(totals)
    if(type==='review'){
      const dated=rows.filter(r=>r.last_payment)
      results.append(el('p','record-footnote',count(dated.length)+' rows have paid dates ('+money(sum(dated,'paid'))+'). These records are excluded from ledger totals. Select a name to compare the original pledge with recorded agreements.'))
    }else if(index.review.length&&['sponsorship','report','donation'].includes(type))
      results.append(el('p','record-footnote',count(index.review.length)+' historical pledges need review and are excluded from these totals.'))
    if(type==='donation'&&rows.some(r=>r.status==='Legacy settlement'))results.append(el('p','record-footnote','Legacy settlements use the original paid date and full pledge amount. Reconcile these entries before combining them with accounting exports.'))
    if(type==='report')results.append(el('p','record-footnote','Each sponsor has one row per pledge. In range prorates the pledge by actual days of coverage. Paid and balance use the entire pledge.'))
    if(type==='beneficiary'&&s.warning)results.append(el('p','record-footnote','Review starts at age 17 for orphans and 23 for students. These flags do not automatically change the contract.'))
    if(!rows.length){
      const filtered=index[type].length>0
      const empty=el('div','record-empty',el('h3','',filtered?'No matching records':'No '+(type==='report'?'pledges':views[type][0].toLowerCase())+' yet'))
      if(filtered)empty.append(btn('Clear filters','small',()=>go(type,{})))
      else if(type==='sponsorship'&&!data.enrollments.length)empty.append(el('p','','Start with a donor and a beneficiary, then connect them for a sponsorship period.'))
      else if(type==='report')empty.append(btn('View sponsorships','small',()=>go('sponsorship')))
      else empty.append(el('p','','Saved records will appear here.'))
      if(!filtered&&profile&&['sponsorship','donation'].includes(type)&&!data.donors.length)
        empty.append(btn('Add donor','small',()=>open('donor')))
      if(!filtered&&profile&&type==='sponsorship'&&!data.enrollments.length)
        empty.append(btn('Add beneficiary','small',()=>open('beneficiary')))
      results.append(empty)
      return
    }
    const wrap=el('div','grid-scroll'),grid=el('table','records-grid'),tr=el('tr')
    grid.setAttribute('aria-label',views[type][0])
    wrap.tabIndex=0
    for(const key of cols){
      const place=s.sort.findIndex(([f])=>f===key)
      const dir=place>=0?s.sort[place][1]:0
      const suffix=dir?(dir===1?' ↑':' ↓')+(place>0?place+1:''):''
      const sort=btn(heading(type,key)+suffix,'',event=>{
        const pair=[key,dir===1?-1:1]
        s.sort=event.shiftKey?[...s.sort.filter(([k])=>k!==key),pair].slice(-4):[pair]
        s.page=0
        draw()
        results.querySelectorAll('th button')[cols.indexOf(key)]?.focus({preventScroll:true})
      })
      sort.title='Sort by '+heading(type,key)+'. Hold Shift for multiple columns.'
      const th=el('th',amounts.has(key)?'numeric':'',sort)
      th.scope='col'
      if(place===0)th.setAttribute('aria-sort',dir===1?'ascending':'descending')
      tr.append(th)
    }
    grid.append(el('thead','',tr))
    const body=el('tbody')
    for(const r of rows.slice(first,first+s.limit)){
      const tr=el('tr')
      const details=()=>type==='review'?inspectLegacy(r):open(type==='report'?'sponsorship':type,r.id)
      tr.onclick=event=>{if(!event.target.closest('button') && !window.getSelection()?.toString())details()}
      for(const key of cols){
        const value=r[key], cell=el('td')
        if(key===cols[0]){
          const link=btn(value||'View record','record-link',details)
          if(directoryKinds[type]&&profile&&!r.archived){
            const pencil=editPencil('Edit '+directoryKinds[type].title.toLowerCase()+' name',()=>open(type,r.id,{edit:true}))
            cell.append(el('div','dir-table-name',link,pencil))
          }else cell.append(link)
          if(type==='donor'&&r.company&&r.company!==r.name)cell.append(el('small','',r.company))
          if(type==='beneficiary'&&r.warning)cell.append(el('small','warn',r.warning))
          if(type==='sponsorship'||type==='report')cell.append(el('small','',r.period))
        }else if(key==='linked'){
          if(r.linked){
            const link=btn(count(r.linked),'dir-linked',()=>showLinked(type,r.id))
            link.setAttribute('aria-label','View '+r.linked+' beneficiaries for '+r.name)
            cell.append(link)
          }else cell.textContent='0'
        }else if(key==='places'){
          cell.append(String(r.places))
          if(r.places)cell.append(el('small','',r.city_names))
        }else if(type==='city'&&(key==='manager'||key==='organization')){
          const target=key==='manager'?'manager':'partner'
          if(value)cell.append(btn(value,'dir-arrow',()=>open(target,r[directoryKinds[target].ref])))
          else cell.textContent='Unassigned'
        }else if(key==='status'){
          const color=['Active','Paid','Sponsored','Pledge payment'].includes(value)?'mint':['Partial','Upcoming'].includes(value)?'amber':['Unpaid','No current sponsor'].includes(value)?'rust':''
          cell.append(el('span','pill '+color,value))
        }else if(amounts.has(key)){
          cell.className='numeric'+(key==='due'&&value?' warn':'')
          cell.textContent=money(value)
        }else if(key==='age'&&r.program==='family')cell.textContent=[r.adults??'?',r.children??'?'].join(' + ')+' family'
        else if(key==='program')cell.textContent=labels[value]||'—'
        else if(dates.has(key)){cell.className='nowrap';cell.textContent=date(value)}
        else cell.textContent=value??'—'
        tr.append(cell)
      }
      body.append(tr)
    }
    grid.append(body);wrap.append(grid)
    const next=btn('Next →','small',()=>{s.page++;draw()})
    const prev=btn('← Previous','small',()=>{s.page--;draw()})
    next.disabled=s.page+1>=pages;prev.disabled=!s.page
    const size=select('',[25,50,100].map(n=>[String(n),n+' per page']),String(s.limit),value=>{s.limit=Number(value);s.page=0;draw()})
    size.setAttribute('aria-label','Rows per page')
    results.append(wrap,el('div','record-pager',el('span','',count(first+1)+'–'+count(Math.min(first+s.limit,rows.length))+' of '+count(rows.length)),
      size,prev,el('span','','Page '+count(s.page+1)+' of '+count(pages)),next))
  }
  load()
  const stop=()=>{stopped=true;generation++;data=index=null;root.replaceChildren()}
  stop.showDirectory=()=>go('city',{})
  return stop
}
