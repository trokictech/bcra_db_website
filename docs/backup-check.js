import {icon} from './icons.js?v=groupedFilters1'
import {convertLegacy,readLegacyFiles,legacyFileNames} from './legacy-import.js?v=cycles5'

window.mountAppearance(icon)
const choose=document.getElementById('backup')
const note=document.getElementById('feedback')
const report=document.getElementById('report')
function node(tag,value=''){
  const x=document.createElement(tag)
  x.textContent=value
  return x
}
function section(name,stats){
  const entries=Object.entries(stats).filter(([,x])=>typeof x==='number')
  if(!entries.length)return
  const list=node('dl')
  list.className='summary-list'
  for(const [key,n] of entries){
    const caption=key.replaceAll('_',' ')
    list.append(node('dt',caption.charAt(0).toUpperCase()+caption.slice(1)),node('dd',n.toLocaleString('en-CA')))
  }
  report.append(node('h3',name),list)
}
choose.onchange=async()=>{
  report.replaceChildren()
  note.className='status'
  note.textContent='Checking the files on this device…'
  choose.disabled=true
  try{
    const files=[...choose.files]
    if(files.length!==legacyFileNames.length||files.some(f=>!legacyFileNames.includes(f.name)))
      throw Error()
    const {report:r,legacy_review}=convertLegacy(await readLegacyFiles(files))
    section('Source',r.source)
    section('Profile notes',r.notes)
    section('Source pledges',r.source_lines)
    section('Converted records',r.candidate_rows)
    const paid=legacy_review.filter(row=>row.paid_on)
    const sums=r.totals_cad_minor
    const posted=r.candidate_rows
    const checks={
      preserved_pledges:posted.pledges+legacy_review.length,
      dated_settlements:posted.donations+paid.length,
      paid_in_review:paid.length,
      unmatched_pledge_count:r.source_lines.excluded_lines-(r.issues.empty_pledge_placeholder||0)-legacy_review.length,
      unmatched_paid_count:r.source_lines.excluded_payment_lines-paid.length,
      pledged_difference_cents:sums.source_pledged_minor-sums.pledged_minor-legacy_review.reduce((s,r)=>s+r.amount_minor,0),
      settled_difference_cents:sums.source_paid_minor-sums.paid_minor-paid.reduce((s,r)=>s+r.amount_minor,0)
    }
    section('Reconciliation',checks)
    section('Exceptions',r.issues)
    section('Review',r.review)
    note.textContent='Check complete. No records were sent or saved.'
  }catch{
    note.className='status error'
    note.textContent='Check the names and format of the seven decoded files.'
  }finally{
    choose.value=''
    choose.disabled=false
  }
}
