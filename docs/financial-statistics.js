import {sum} from './ledger.js?v=programFilters1'

const programNames={orphan:'Orphans',student:'Students',family:'Families'}
const ids=rows=>[...new Set(rows.map(row=>row.id))]
const inPeriod=(day,period)=>period.start<=day&&day<=period.asOf
const month=new Intl.DateTimeFormat('en-CA',{month:'short',year:'numeric',timeZone:'UTC'})

/* Keep a separate line per allocation. A single receipt may cross several
   programs, or appear in both financial registers after an older import. */
function financialLines(data,index,program){
  const campaigns=new Map(data.campaigns.map(c=>[c.id,c]))
  const enrollments=new Map(data.enrollments.map(e=>[e.id,e.program]))
  const imported=new Set(data.pledges.filter(p=>p.import_key?.startsWith('db_old:pledge:')).map(p=>p.id))
  const pledges=new Map(index.report.map(p=>[p.pledge_id,{
    id:p.pledge_id,program:p.program,total:p.total,made:p.made,paid:p.paid,
    day:p.made>p.start?p.made:p.start,imported:imported.has(p.pledge_id),lines:[]
  }]))
  const receipts=[]
  const registers={payment:index.payment,donation:index.donation}
  const entries={}
  for(const [target,rows] of Object.entries(registers)){
    entries[target]=new Map(rows.map(r=>[r.id,r]))
    /* The ledger assigns each unallocated remainder to one register.
       It has no program and must disappear under a program filter. */
    if(!program)for(const r of rows)if(r.unassigned>0){
      receipts.push({id:r.id,day:r.start,amount:r.unassigned,target,legacy:r.status==='Legacy settlement'})
    }
  }
  for(const a of data.donation_allocations){
    const pledge=pledges.get(a.pledge_id)
    const owner=pledge?.program||enrollments.get(a.enrollment_id)||campaigns.get(a.campaign_id)?.program
    if(program&&program!==owner)continue
    const target=a.pledge_id?'payment':'donation'
    const row=entries[target].get(a.donation_id)
    if(!row)continue
    const line={id:row.id,day:row.start,amount:Number(a.amount_minor),target,
      legacy:row.status==='Legacy settlement',campaign:a.campaign_id}
    pledge?.lines.push(line)
    receipts.push(line)
  }
  return {pledges:[...pledges.values()].filter(p=>!program||p.program===program),receipts,campaigns}
}

function metric(label,value,format,definition,rows,target='report'){
  return {label,value,format,definition,target,ids:ids(rows)}
}
function amount(label,definition,rows,target){
  return metric(label,sum(rows,'amount'),'money',definition,rows,target)
}
function rate(label,rows){
  const denominator=sum(rows,'total')
  const numerator=rows.some(r=>r.mismatch)?null:sum(rows,'credited')
  const value=denominator&&numerator!=null?100*numerator/denominator:null
  const definition='Share of pledged money credited by the cutoff, including advances and legacy settlements. Each pledge enters once, on the later of the sponsorship start and pledge date.'
  return {...metric(label,value,'percent',definition,rows),numerator,denominator}
}
function daysToPayment(rows){
  const known=rows.filter(r=>!r.mismatch&&!r.imported&&r.made&&r.due===0&&
    r.credits.length&&r.credits.every(c=>!c.legacy&&c.day>=r.made))
  const days=known.map(r=>{
    const settled=r.credits.reduce((last,c)=>c.day>last?c.day:last,'')
    return (Date.parse(settled)-Date.parse(r.made))/86400000
  }).sort((a,b)=>a-b)
  const mid=Math.floor(days.length/2)
  const median=days.length?days.length%2?days[mid]:(days[mid-1]+days[mid])/2:null
  return {...metric('Median days to full payment',median,'number',
    'Days from pledge to final payment for fully paid pledges with known dates. Excludes imported pledges, legacy settlements and payments predating the pledge.',known),lowerIsBetter:true}
}

/* Live balances can include later payments. Rebuild the position from
   dated allocations at the cutoff of each cycle. */
function position(p,asOf){
  const credits=p.lines.filter(c=>c.day&&c.day<=asOf)
  const credited=sum(credits,'amount')
  const mismatch=p.lines.some(c=>!c.day)||sum(p.lines,'amount')!==p.paid
  return {...p,credits,credited,due:p.total-credited,mismatch}
}
function outstanding(label,definition,rows){
  const open=rows.filter(r=>r.due>0)
  const incomplete=rows.some(r=>r.mismatch)
  return {...metric(label,incomplete?null:sum(open,'due'),'money',definition,incomplete?rows:open),lowerIsBetter:true}
}

/* Use the later date to recognize a late pledge exactly once. A missing
   pledge date falls back to the term start. */
function cycle(lines,period){
  const rows=lines.pledges.filter(p=>inPeriod(p.day,period)).map(p=>position(p,period.asOf))
  const mismatch=rows.filter(r=>r.mismatch)
  const credits=rows.flatMap(r=>r.credits)
  const flows=lines.receipts.filter(c=>inPeriod(c.day,period))
  const payments=flows.filter(c=>c.target==='payment'&&!c.legacy)
  const gifts=flows.filter(c=>c.target==='donation')
  const pledged=metric('Pledged',sum(rows,'total'),'money',
    'Full amount of each pledge entering this cycle by the cutoff. Co-sponsors count separately.',rows)
  const credited=metric('Credited',mismatch.length?null:sum(rows,'credited'),'money',
    'Credits to these pledges through the cutoff, including earlier payments and legacy settlements.',rows.filter(r=>r.credited))
  const collected=rate('Collection rate',rows)
  const gap=outstanding('Outstanding pledges',
    'Unpaid amount on these pledges at the cutoff. Excludes older commitments and beneficiaries without a pledge.',rows)
  const received=amount('Sponsorship payments','Recorded payments received in this period for any sponsorship cycle. Excludes legacy settlements.',payments,'payment')
  const direct=amount('One-time donations','Gifts received in this period, including only the direct portion of a mixed receipt.',gifts,'donation')
  const cards=[pledged,credited,collected,gap]
  for(const item of [...cards,received,direct])item.cycle=period
  return {period,rows,credits,flows,gifts,mismatch,received,direct,cards}
}

function campaignsForGifts({gifts},campaigns){
  const groups=new Map()
  for(const gift of gifts){
    if(!groups.has(gift.campaign))groups.set(gift.campaign,[])
    groups.get(gift.campaign).push(gift)
  }
  return [...groups].map(([id,lines])=>amount(campaigns.get(id)?.name||'Unallocated',
    'One-time donations received for this campaign through the cutoff. Only the matching portion of a split gift is counted.',lines,'donation'))
    .sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label))
}

export function financialStatistics({data,index,periods,program}){
  const lines=financialLines(data,index,program)
  const history=periods.slice(-10).map(p=>cycle(lines,p))
  const current=history.at(-1),previous=history.at(-2)
  const {period,rows,credits,flows,received,direct,cards}=current
  const prior=lines.pledges.filter(p=>p.day<period.start).map(p=>position(p,period.asOf))
  const mismatch=[...current.mismatch,...prior.filter(p=>p.mismatch)]
  if(previous)cards.forEach((card,i)=>card.previous=previous.cards[i].value)
  const programs=Object.entries(programNames).filter(([id])=>!program||id===program)
    .map(([id,label])=>rate(label,rows.filter(r=>r.program===id)))
  const recorded=credits.filter(c=>!c.legacy),legacy=credits.filter(c=>c.legacy)
  const sections=[
    {title:'Collection by program',description:'Each pledge counts once, on the later of the sponsorship start and pledge date. Missing dates use the start. Credits include advances and legacy settlements.',rows:programs},
    {title:'Credits to these pledges',description:'All payments applied by the cutoff, including payments made before this cycle.',
      rows:[amount('Recorded payments','Recorded payments applied to these pledges through the cutoff.',recorded,'payment'),
        amount('Legacy settlements','Imported paid amounts applied to these pledges through the cutoff. The original dates may be approximate.',legacy,'payment'),
        daysToPayment(rows)]},
    {title:'Receipts by date',description:'Payments and gifts received during this cycle, regardless of sponsorship dates. Split receipts contribute only their matching portions.',
      rows:[received,direct,amount('Legacy settlements by date','Imported settlements dated in this period, shown separately because the dates may be approximate.',flows.filter(c=>c.legacy),'payment')]},
    {title:'Open pledges at cutoff',description:'The first two balances make up this cycle’s outstanding amount. Earlier pledges are shown separately.',
      rows:[outstanding('Unpaid this cycle','Balances on this cycle’s pledges with no credits.',rows.filter(r=>r.mismatch||!r.credited)),
        outstanding('Partly paid this cycle','Remaining balances on this cycle’s pledges with some credits.',rows.filter(r=>r.mismatch||r.credited)),
        outstanding('Earlier pledges','Balances still open on pledges from before this cycle, after all credits through the cutoff.',prior)]}
  ]
  if(mismatch.length)sections.unshift({title:'Check payment history',
    description:'Some payment dates or allocations are incomplete. Affected balances and rates are unavailable.',
    rows:[metric('Pledges to verify',mismatch.length,'count','These paid totals could not be reconciled with dated allocations.',mismatch)]})
  if(current.gifts.length)sections.push({title:'One-time donations by campaign',rows:campaignsForGifts(current,lines.campaigns)})
  const matrix={title:'Pledges and receipts by cycle',
    description:'The first four columns follow pledges through each cycle’s cutoff. Payments and gifts follow receipt dates and exclude legacy settlements.',
    columns:['Pledged','Credited','Collection','Outstanding','Payments','Gifts'],
    rows:history.reverse().map(({period,cards,received,direct})=>({
      label:month.format(Date.parse(period.start)),cells:[...cards,received,direct]}))}
  return {cards,sections,rate:cards[2],gap:cards[3],programs,matrix}
}
