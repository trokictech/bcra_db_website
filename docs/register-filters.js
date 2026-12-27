import {labels,ageChoices,changeProgram,choicesOf,hasNotes,programContext,selection} from './ledger.js?v=programFilters1'

/* Each entry describes a picker. Its key is also the ledger field used
   for matching and counting. Date pickers own a pair of fields instead. */
const pairs=names=>names.map(name=>[name,name])
const choices=(key,title,options)=>({key,title,options})
const dates=(key,title,range,calendarOnly=false)=>({key,title,range,calendarOnly,single:true})
const program=choices('program','All programs',Object.entries(labels))
/* Analytics always uses one comparison period and one population.
   Share program keys with the registers, including the unfiltered case. */
export function analyticsFilters(periods,dateRange){
  const options=periods.slice().reverse().map(c=>[c.start,dateRange(c)])
  return [{...choices('cycle','Cycle',options),single:true},
    {...program,title:'Program',single:true,options:[['',program.title],...program.options]}]
}
const giftProgram=choices('program','All programs',[...program.options,['unlinked','No program',true]])
const sponsorshipStates=pairs(['Active','Upcoming','Past','Never sponsored'])
const donorSponsorship=choices('period','All sponsorships',sponsorshipStates)
const beneficiarySponsorship=choices('status','All sponsorships',sponsorshipStates)
export const paymentOptions=['Paid','Partial','Unpaid']
const payments=choices('status','All payments',pairs(paymentOptions))
const pledgePayments=choices('payment','All payments',[...payments.options,['No pledges','No pledges',true]])
const paymentType=choices('status','All payment types',pairs(['Legacy settlement','Pledge payment']))
const paidDate=choices('status','All statuses',pairs(['Paid date present','No paid date']))
const role=choices('role','Both roles',pairs(['Primary','Co-sponsor']))
const cycle=dates('cycle','All cycles',['from','to'])
const paymentCycle=dates('cycle','All cycles',['cycleFrom','cycleTo'])
const received=dates('dates','Received dates',['from','to'])
const giftReceived=dates('dates','Received dates',['from','to'],true)
const recordStatus=choices('status','All records',pairs(['Active','Archived']))
const campaignStatus=choices('status','All records',pairs(['Active','Upcoming','Ended']))
const noteChoices=owner=>choices('note','All notes',[['yes','Has '+owner+'note'],['no','No '+owner+'note']])
const notes=noteChoices(''),donorNotes=noteChoices('donor '),beneficiaryNotes=noteChoices('beneficiary ')
const directoryNotes=({rows})=>rows.some(hasNotes)?notes:null

function contract({cycles,expiryText,dateRange}){
  const expiry=cycles.map(([key,,range])=>[key,expiryText[key],'',dateRange(range)])
  expiry.push(['year',expiryText.year])
  expiry[0][2]='Expiry'
  const options=[['Active','Active','Status'],['Upcoming','Upcoming'],['Ended','Expired'],
    ['open','Open-ended'],['Missing','No contract'],...expiry]
  return {...choices('contract','All contracts',options),
    detail:{...dates('contractDates','Contract dates',['contractFrom','contractTo']),inline:true,label:'In effect during'}}
}

function age({state,cycles}){
  const {single,mixed}=programContext(state.program)
  const family=single==='family',combined=!state.program||mixed
  const title=family?'All households':combined?'Age / household':'All ages'
  return {...choices(family?'household':'eligibility',title,ageChoices(state.program,cycles)),
    all:combined?'All ages and households':title,grouped:true,dependsOn:'program'}
}

function directory(kind,key,title){
  return ({index})=>{
    const rows=index[kind].slice().sort((a,b)=>Number(!!a.archived)-Number(!!b.archived)||a.name.localeCompare(b.name))
    const boundary=rows.findIndex(r=>r.archived)
    return choices(key,title,rows.map((r,i)=>[r.id,r.name+(r.archived?' (archived)':''),
      boundary>0?(i===0?'Active':i===boundary?'Archived':''):'']))
  }
}
const manager=directory('manager','manager_id','All managers')
const city=directory('city','city_id','All cities')
const organization=directory('partner','local_organization_id','All local organizations')
function donorCity({rows}){
  const names=[...new Set(rows.map(r=>r.city).filter(name=>name?.trim()))].sort((a,b)=>a.localeCompare(b))
  return names.length?choices('city','All cities',pairs(names)):null
}
function personOptions(rows,ids){
  return rows.filter(r=>ids.has(r.id)).sort((a,b)=>a.name.localeCompare(b.name))
    .map(r=>[r.id,r.name+(r.legacy?' · '+r.legacy:'')])
}
function donor({rows,index}){
  const ids=new Set(rows.flatMap(r=>r.donor_ids||[r.donor_id]))
  return choices('donor_id','All donors',personOptions(index.donor,ids))
}
function beneficiary({links,index}){
  const ids=new Set(links.map(a=>a.beneficiary_id))
  return choices('beneficiary_id','All beneficiaries',personOptions(index.beneficiary,ids))
}
function campaign({links}){
  const campaigns=new Map(links.map(a=>[a.campaign_id,a.campaign]))
  const frequencies=new Map()
  for(const name of campaigns.values())frequencies.set(name,(frequencies.get(name)||0)+1)
  const options=[...campaigns].map(([id,name])=>[id,frequencies.get(name)>1?name+' · '+id.slice(0,8):name])
  return choices('campaign_id','All campaigns',options.sort((a,b)=>a[1].localeCompare(b[1])))
}

/* Order here is both visual order and keyboard order. A factory returning
   null removes its control and its selection together. */
const filterMatrix={
  sponsorship:{main:[program,payments,cycle,contract,age],more:[manager,city,organization,donor,notes]},
  donor:{main:[donorSponsorship,pledgePayments,notes],more:[donorCity]},
  beneficiary:{main:[program,beneficiarySponsorship,pledgePayments,contract,age],more:[manager,city,organization,beneficiaryNotes]},
  payment:{main:[program,paymentType,campaign,paymentCycle,donorNotes],more:[donor,beneficiary,received]},
  donation:{main:[giftProgram,campaign,donorNotes],more:[donor,beneficiary,giftReceived]},
  report:{main:[program,payments,cycle,contract,age,role],more:[manager,city,organization,donor,notes]},
  review:{main:[program,paidDate,cycle,role],more:[donor,notes]},
  city:{main:[recordStatus,manager,organization,directoryNotes]},
  manager:{main:[recordStatus,directoryNotes]},
  partner:{main:[recordStatus,directoryNotes]},
  campaign:{main:[campaignStatus]}
}

export function selectionCount(field,state){
  if(field.range)return Number(field.range.some(key=>state[key]))
  return choicesOf(state[field.key]).length+(field.detail?selectionCount(field.detail,state):0)
}

/* Resolve against the full register, so options with zero results under
   another filter remain selectable. Drop obsolete IDs and unavailable
   cycle shortcuts on refresh, before counts, rows or CSV are calculated. */
export function registerFilters(type,state,index,cycles,expiryText,dateRange){
  const rows=index[type],links=rows[0]?.links?rows.flatMap(r=>r.links):[]
  const context={state,index,rows,links,cycles,expiryText,dateRange}
  const allowed=new Set(['q','sort','page','limit'])
  const dependent=new Map()
  function resolve(rule){
    const field=typeof rule==='function'?rule(context):rule
    if(!field)return null
    if(field.range){
      for(const key of field.range)allowed.add(key)
    }else{
      const {key,options}=field
      allowed.add(key)
      if(state[key]){
        const values=new Set(options.map(([id])=>id))
        state[key]=selection(choicesOf(state[key]).filter(id=>values.has(id)))
      }
      if(field.detail)resolve(field.detail)
    }
    if(field.dependsOn)dependent.set(field,rule)
    return field
  }
  const layout=filterMatrix[type]
  const main=layout.main.map(resolve).filter(Boolean)
  const more=(layout.more||[]).map(resolve).filter(Boolean)
  for(const key of Object.keys(state))if(!allowed.has(key))delete state[key]
  function update(key,value){
    if(key==='program'&&layout.main.includes(age))changeProgram(state,value,cycles)
    else state[key]=value
    state.page=0
    for(const [field,rule] of dependent)if(field.dependsOn===key)Object.assign(field,rule(context))
  }
  return {main,more,update}
}
