import {convertLegacy,readLegacyFiles,legacyFileNames} from './legacy-import.js?v=backup1'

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
    const {report:r}=convertLegacy(await readLegacyFiles(files))
    section('Source',r.source)
    section('Source pledges',r.source_lines)
    section('Converted records',r.candidate_rows)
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
