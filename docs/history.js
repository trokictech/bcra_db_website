import {importLegacy} from './connection.js?v=cycles5'
import {convertLegacy,readLegacyFiles} from './legacy-import.js?v=cycles5'

function el(tag,css,...children){
  const n=document.createElement(tag)
  if(css)n.className=css
  n.append(...children)
  return n
}
const filenames=['sponsors','orphans','families','students','managers','cities','organizations'].map(k=>k+'.db')
const labels={donors:'Donors',beneficiaries:'Beneficiaries',enrollments:'Contracts',sponsorships:'Sponsorship periods',
  pledges:'Pledges',donations:'Dated settlements',donation_allocations:'Payment allocations',legacy_review:'Pledges for separate review'}
const number=n=>n.toLocaleString('en-CA')

export function openLegacy(org,done){
  const d=el('dialog','history-dialog')
  d.setAttribute('aria-labelledby','history-title')
  const title=el('h2','','Import BCRA history')
  title.id='history-title'
  const cancel=el('button','cancel','Cancel')
  const apply=el('button','primary','Check backup')
  const summary=el('div')
  const note=el('div')
  note.setAttribute('role','status')
  const pick=el('input')
  pick.id='historical-source'
  pick.type='file'
  pick.multiple=true
  pick.accept='.db'
  const label=el('label','','Select the seven December 2025 files')
  label.htmlFor=pick.id
  let busy=false,ready=null
  d.append(title,el('p','org-name',org.name+' · '+org.currency),
    el('p','','Use the original db_old folder. Select '+filenames.slice(0,-1).join(', ')+' and organizations.db.'),
    el('p','','This checks the files in your browser and validates the converted records in the private BCRA database. A dry run saves nothing. Passwords, photos and accounting exports are excluded.'),
    label,pick,summary,note,el('div','actions',cancel,apply))
  function tell(text,error=false){
    note.className=text?'status'+(error?' error':''):''
    note.textContent=text
  }
  function invalidate(){
    ready=null
    summary.replaceChildren()
    tell('')
    apply.textContent='Check backup'
    apply.disabled=!pick.files.length
  }
  pick.onchange=invalidate
  d.oncancel=e=>{if(busy)e.preventDefault()}
  d.onclose=()=>{ready=null;pick.value='';d.remove()}
  cancel.onclick=()=>d.close()
  apply.onclick=async()=>{
    if(busy)return
    busy=true
    pick.disabled=cancel.disabled=apply.disabled=true
    try{
      if(ready){
        tell('Saving historical records. Keep this window open…')
        const result=await importLegacy(org.id,ready,false)
        if(result?.dry_run!==false || Object.keys(labels).some(k=>result[k]!==ready[k].length))throw Error('The import could not be confirmed. Check the record counts before retrying.')
        ready=null
        d.close()
        done()
        return
      }
      const files=[...pick.files]
      if(files.length!==filenames.length || !filenames.every(name=>files.some(f=>f.name===name)))
        throw Error('Select only the seven listed .db files from one folder.')
      tell('Checking the backup on this device…')
      let data
      try{
        const input=await readLegacyFiles(files)
        data=convertLegacy(input)
      }
      catch{throw Error('Conversion stopped. Check that all seven files come from the decoded db_old folder.')}
      const report=data.report
      const list=el('dl','summary-list')
      const add=(key,value)=>list.append(el('dt','',key),el('dd','',number(value)))
      for(const [key,label] of Object.entries(labels))add(label,data[key].length)
      const skipped=report.source_lines.excluded_lines-(report.issues.empty_pledge_placeholder||0)
      add('Donor notes',report.notes.donors)
      add('Beneficiary notes',report.notes.beneficiaries)
      add('Missing contracts',data.beneficiaries.length-data.enrollments.length)
      add('Empty placeholders',report.issues.empty_pledge_placeholder||0)
      add('Unaccounted pledges',skipped-data.legacy_review.length)
      const reviewPaid=data.legacy_review.filter(r=>r.paid_on)
      add('Review entries with paid dates',reviewPaid.length)
      add('Donors identified by ID only',report.issues.donor_no_name||0)
      add('Invalid commitment dates omitted',report.issues.invalid_commitment_date_omitted||0)
      summary.replaceChildren(list,el('p','','Each dated settlement uses the original pledge price multiplied by quantity. Unmatched pledges are preserved separately in Legacy review and excluded from ledger totals.'))
      const source=report.source
      if(data.donors.length!==source.sponsors || data.beneficiaries.length!==source.orphans+source.families+source.students ||
        data.enrollments.length!==data.beneficiaries.length || data.donations.length+reviewPaid.length!==report.source_lines.with_payment_date ||
        skipped!==data.legacy_review.length || report.source_lines.excluded_payment_lines!==reviewPaid.length ||
        report.totals_cad_minor.pledged_minor+data.legacy_review.reduce((s,p)=>s+p.amount_minor,0)!==report.totals_cad_minor.source_pledged_minor ||
        report.totals_cad_minor.paid_minor+reviewPaid.reduce((s,p)=>s+p.amount_minor,0)!==report.totals_cad_minor.source_paid_minor)
        throw Error('The totals differ from the approved inventory. No changes were made. Review excluded records before importing.')
      tell('Checking organization access, amounts and record links…')
      const response=await importLegacy(org.id,data,true)
      if(response?.dry_run!==true||Object.keys(labels).some(k=>response[k]!==data[k].length)||
        +response.pledged_minor!==data.pledges.reduce((s,p)=>s+p.amount_minor,0)||
        +response.received_minor!==data.donations.reduce((s,g)=>s+g.amount_minor,0)||
        +response.allocated_minor!==+response.received_minor)throw Error('Dry run could not be verified. Reload and check the organization.')
      ready=data
      apply.textContent='Import history'
      tell('Dry run passed. Import once into this empty organization.')
    }catch(e){
      ready=null
      apply.textContent='Check backup'
      tell(e.message,true)
    }finally{
      busy=false
      pick.disabled=cancel.disabled=apply.disabled=false
      note.scrollIntoView({block:'nearest'})
    }
  }
  invalidate()
  document.body.append(d)
  d.showModal()
}
