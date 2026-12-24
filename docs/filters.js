import {icon} from './icons.js?v=glyphs1'
import {choicesOf,fold,selection} from './ledger.js?v=register1'

let sequence=0
const counts=new Intl.NumberFormat('en-CA')
/* Keep the button label constant. The menu and accessible description
   retain the full context, choices and matching record counts. */
const captions={
  'All programs':'Program','All payments':'Payments','All sponsorship periods':'Period',
  'All contracts':'Contract','All ages':'Age','Age / household':'Age / family','All households':'Household',
  'All sponsorships':'Sponsorship','All donations':'Donation type','All campaigns':'Campaign',
  'All notes':'Notes','All donors':'Donor','All beneficiaries':'Beneficiary','Both roles':'Role',
  'All statuses':'Paid date','All records':'Status','All cities':'City','All managers':'Manager',
  'All local organizations':'Organization','Date shortcuts':'Dates'
}
function element(tag,css,...children){
  const item=document.createElement(tag)
  item.className=css
  item.append(...children)
  return item
}

/* One picker for registers and the cycle preview. The caller owns
   the selection and counts, including the distinct total for overlapping
   choices. Long directories only build their list when opened. */
export function multiFilter(key,title,options,change,{single=false,all=title}={}){
  const caption=element('span','multi-caption',captions[title]||title)
  const badge=element('span','filter-badge')
  const slot=element('span','filter-slot',icon('down'),badge)
  slot.setAttribute('aria-hidden','true')
  if(!single)slot.setAttribute('data-capacity',String(options.length))
  const trigger=element('button','multi-trigger',caption,slot)
  const menu=element('div','multi-menu')
  const field=element('div','multi-filter',trigger,menu)
  field.setAttribute('data-filter',key)
  trigger.type='button'
  trigger.setAttribute('aria-label',title)
  trigger.setAttribute('aria-expanded','false')
  menu.id='filter-options-'+(++sequence)
  trigger.setAttribute('aria-controls',menu.id)
  menu.setAttribute('role','group')
  menu.setAttribute('aria-label',title+' options')
  menu.setAttribute('popover','auto')
  menu.hidden=true
  const names=new Map(options)
  const entries=[['',all],...options]
  let selected=[],totals,search,list,empty,items=[]
  function refresh(value,countsByValue,matches){
    selected=choicesOf(value)
    totals=countsByValue
    const labels=selected.map(id=>names.get(id)||id)
    const summary=labels.length?labels.join(' + '):title
    const n=selected.length>1?matches:totals?.get(selected[0]||'')
    const number=n==null?'':' ('+counts.format(n)+')'
    badge.hidden=!selected.length
    badge.textContent=selected.length?String(selected.length):''
    trigger.title=summary+number
    trigger.setAttribute('aria-description',(selected.length?selected.length+' selected. ':'')+trigger.title)
    trigger.setAttribute('data-active',String(!!selected.length))
    if(!menu.hidden)sync()
  }
  function sync(){
    for(const {box,value,number} of items){
      box.checked=value?selected.includes(value):!selected.length
      number.textContent=totals?' ('+counts.format(totals.get(value)??0)+')':''
    }
    if(menu.isConnected)place()
  }
  function select(value,checked){
    if(single){
      change(value)
      close(true)
      return
    }
    const next=!value?[]:checked?[...selected,value]:selected.filter(id=>id!==value)
    change(selection(next))
    /* The preview dialog recentres after a change in its row count. */
    if(!menu.hidden&&menu.isConnected)place()
  }
  function build(){
    list=element('div','multi-list')
    empty=element('p','multi-empty','No matching options')
    empty.hidden=true
    if(options.length>=10){
      search=element('input','filter-search')
      search.type='search'
      search.placeholder='Find an option…'
      search.setAttribute('aria-label','Search '+title.toLowerCase()+' options')
      search.oninput=()=>{
        const terms=fold(search.value).trim().split(/\s+/)
        let found=0
        for(const item of items){
          if(!item.value)continue
          item.row.hidden=!terms.every(term=>item.text.includes(term))
          if(!item.row.hidden)found++
        }
        empty.hidden=found>0
        list.scrollTop=0
        place()
      }
      menu.append(search)
    }
    for(const [value,label,group] of entries){
      const box=element('input','')
      box.type=single?'radio':'checkbox'
      if(single)box.name=menu.id
      box.value=value
      box.onchange=()=>select(value,box.checked)
      const number=element('span','multi-count')
      const row=element('label','multi-option',box,element('span','multi-label',label),number)
      if(group)list.append(element('div','multi-group',group))
      if(value)list.append(row)
      else menu.append(row)
      items.push({row,box,value,number,text:fold(label)})
    }
    menu.append(list,empty)
  }
  function place(){
    const box=trigger.getBoundingClientRect()
    const viewport=window.visualViewport
    const top=(viewport?.offsetTop||0)+8
    const height=viewport?.height||window.innerHeight
    const width=document.documentElement.clientWidth
    const above=box.top-top-6,below=top+height-box.bottom-22
    menu.style.maxHeight=Math.min(390,height-16,Math.max(above,below))+'px'
    const y=menu.offsetHeight<=below||below>=above?box.bottom+6:box.top-menu.offsetHeight-6
    menu.style.top=Math.max(top,Math.min(y,top+height-16-menu.offsetHeight))+'px'
    menu.style.left=Math.max(8,Math.min(box.right-menu.offsetWidth,width-menu.offsetWidth-8))+'px'
  }
  function outside(event){
    if(!field.contains(event.target))close()
  }
  function scrolled(event){
    if(event.target===window||!menu.contains(event.target))place()
  }
  function finish(){
    if(menu.hidden)return
    menu.hidden=true
    trigger.setAttribute('aria-expanded','false')
    window.removeEventListener('resize',place)
    window.removeEventListener('scroll',scrolled,{capture:true})
    window.visualViewport?.removeEventListener('resize',place)
    window.removeEventListener('pointerdown',outside,{capture:true})
    menu.replaceChildren()
    items=[]
    search=null
  }
  function close(focus=false){
    if(menu.hidden)return
    if(menu.hidePopover&&menu.matches(':popover-open'))menu.hidePopover()
    finish()
    if(focus)trigger.focus({preventScroll:true})
  }
  function open(){
    if(!menu.hidden)return
    build()
    menu.hidden=false
    trigger.setAttribute('aria-expanded','true')
    menu.showPopover?.()
    sync()
    window.addEventListener('resize',place)
    window.addEventListener('scroll',scrolled,{capture:true})
    window.visualViewport?.addEventListener('resize',place)
    window.addEventListener('pointerdown',outside,{capture:true})
    const target=search||items.find(item=>item.box.checked)?.box||items[0].box
    target.focus({preventScroll:true})
    target.scrollIntoView?.({block:'nearest'})
  }
  menu.onbeforetoggle=event=>{if(event.newState==='closed')finish()}
  /* Native light dismissal can run on pointerup, before our click. */
  let closing=false
  trigger.onpointerdown=()=>{closing=!menu.hidden}
  trigger.onpointercancel=trigger.onkeydown=()=>{closing=false}
  trigger.onclick=()=>{
    if(closing||!menu.hidden)close(true)
    else open()
    closing=false
  }
  field.addEventListener('focusout',event=>{
    if(event.relatedTarget&&!field.contains(event.relatedTarget))close()
  })
  field.onkeydown=event=>{
    const {key,target}=event
    if(menu.hidden){
      if(key==='ArrowDown'||key==='ArrowUp'){event.preventDefault();open()}
      return
    }
    if(key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return}
    if(key==='Enter'&&(target.type==='checkbox'||target.type==='radio')){event.preventDefault();target.click();return}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(key))return
    if(target===search&&(key==='Home'||key==='End'))return
    event.preventDefault()
    const fields=items.filter(item=>!item.row.hidden).map(item=>item.box)
    if(search)fields.unshift(search)
    const i=fields.indexOf(target)
    const next=key==='Home'?0:key==='End'?fields.length-1:i+(key==='ArrowDown'?1:-1)
    fields[(next+fields.length)%fields.length].focus()
  }
  return {field,refresh}
}
