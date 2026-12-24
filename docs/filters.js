import {icon} from './icons.js?v=glyphs1'
import {choicesOf,fold,selection} from './ledger.js?v=cycleView1'

let sequence=0
const counts=new Intl.NumberFormat('en-CA')
/* Keep the button label constant. The menu and accessible description
   retain the full context, choices and matching record counts. */
const captions={
  'All programs':'Program','All payments':'Payments','All cycles':'Cycle',
  'All contracts':'Contract','All ages':'Age','Age / household':'Age / family','All households':'Household',
  'All sponsorships':'Sponsorship','All donations':'Donation type','All campaigns':'Campaign',
  'All notes':'Notes','All donors':'Donor','All beneficiaries':'Beneficiary','Both roles':'Role',
  'All statuses':'Paid date','All records':'Status','All cities':'City','All managers':'Manager',
  'All local organizations':'Organization','Contract dates':'Contract dates','Received dates':'Received dates'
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
export function multiFilter(key,title,options,change,{single=false,all=title,custom=null}={}){
  const caption=element('span','multi-caption',captions[title]||title)
  const badge=element('span','filter-badge')
  const slot=element('span','filter-slot',icon('down'),badge)
  slot.setAttribute('aria-hidden','true')
  if(!single)slot.setAttribute('data-capacity',String(options.length))
  const trigger=element('button','multi-trigger',caption,slot)
  const menu=element('div',custom?'multi-menu cycle-picker':'multi-menu')
  const field=element('div','multi-filter',trigger,menu)
  field.setAttribute('data-filter',key)
  trigger.type='button'
  trigger.setAttribute('aria-label',title)
  menu.id='filter-options-'+(++sequence)
  menu.setAttribute('role','group')
  menu.setAttribute('aria-label',title+' options')
  const names=new Map(options)
  const entries=[['',all],...options]
  let selected=[],totals,search,list,empty,items=[],editing=false
  function refresh(value,countsByValue,matches){
    selected=choicesOf(value)
    totals=countsByValue
    const labels=selected.map(id=>custom?.description(id)||names.get(id)||id)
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
      box.checked=editing?value==='custom':value?selected.includes(value):!selected.length
      number.textContent=totals&&totals.has(value)?' ('+counts.format(totals.get(value))+')':''
    }
    if(menu.isConnected)place()
  }
  function select(value,checked){
    if(custom&&value==='custom'){
      editing=true
      custom.inputs.hidden=false
      sync()
      custom.first.focus({preventScroll:true})
      custom.first.scrollIntoView?.({block:'nearest'})
      return
    }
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
    editing=!!custom&&selected.includes('custom')
    list=element('div','multi-list')
    empty=element('p','multi-empty','No matching options')
    empty.hidden=true
    if(!custom&&options.length>=10){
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
      const caption=element('span','multi-label',label)
      const dates=custom?.dates(value)
      if(dates)caption.append(element('small','option-dates',dates))
      const row=element('label','multi-option',box,caption,number)
      if(group)list.append(element('div','multi-group',group))
      if(value)list.append(row)
      else menu.append(row)
      items.push({row,box,value,number,text:fold(label)})
    }
    menu.append(list,empty)
    if(custom){
      custom.inputs.hidden=!editing
      menu.append(custom.inputs)
    }
  }
  const {open,close,place}=attachPanel(trigger,menu,build,()=>{
    sync()
    return search||items.find(item=>item.box.checked)?.box||items[0].box
  },()=>{
    menu.replaceChildren()
    items=[]
    search=null
  })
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
    if(target.type==='date')return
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

/* Keep the main toolbar stationary. A picker inside More filters is a
   descendant popover, so it can close without dismissing its parent. */
export function attachPanel(trigger,menu,build,focusTarget,dispose){
  menu.hidden=true
  menu.setAttribute('popover','auto')
  trigger.setAttribute('aria-expanded','false')
  trigger.setAttribute('aria-controls',menu.id)
  function place(){
    const box=trigger.getBoundingClientRect()
    const viewport=window.visualViewport
    const top=(viewport?.offsetTop||0)+8
    const height=viewport?.height||window.innerHeight
    const width=document.documentElement.clientWidth
    const above=box.top-top-6,below=top+height-box.bottom-22
    menu.style.maxHeight=Math.min(440,height-16,Math.max(above,below))+'px'
    const y=menu.offsetHeight<=below||below>=above?box.bottom+6:box.top-menu.offsetHeight-6
    menu.style.top=Math.max(top,Math.min(y,top+height-16-menu.offsetHeight))+'px'
    menu.style.left=Math.max(8,Math.min(box.right-menu.offsetWidth,width-menu.offsetWidth-8))+'px'
  }
  function outside(event){
    if(!menu.contains(event.target)&&!trigger.contains(event.target))close()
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
    dispose?.()
  }
  function close(focus=false){
    if(menu.hidden)return
    if(menu.hidePopover&&menu.matches(':popover-open'))menu.hidePopover()
    finish()
    if(focus)trigger.focus({preventScroll:true})
  }
  function open(){
    if(!menu.hidden)return
    build?.()
    menu.hidden=false
    trigger.setAttribute('aria-expanded','true')
    menu.showPopover?.()
    place()
    window.addEventListener('resize',place)
    window.addEventListener('scroll',scrolled,{capture:true})
    window.visualViewport?.addEventListener('resize',place)
    window.addEventListener('pointerdown',outside,{capture:true})
    const target=focusTarget?.()
    target?.focus({preventScroll:true})
    target?.scrollIntoView?.({block:'nearest'})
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
  return {open,close,place}
}
