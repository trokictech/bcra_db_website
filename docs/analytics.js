import {icon} from './icons.js?v=lockFrame1'
import {analyticsFilters} from './register-filters.js?v=analytics1'
import {analyticsViews} from './statistics.js?v=analytics1'

const decimals=new Intl.NumberFormat('en-CA',{maximumFractionDigits:2})
const percent=new Intl.NumberFormat('en-CA',{minimumFractionDigits:1,maximumFractionDigits:1})
const month=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',month:'short',year:'numeric'})
const titles={report:'pledges',payment:'payments',donation:'donations',beneficiary:'beneficiaries',
  sponsorship:'sponsorships',donor:'donors',review:'legacy records'}

function el(tag,css,...children){
  const node=document.createElement(tag)
  if(css)node.className=css
  node.append(...children)
  return node
}
function display(value,format,money){
  if(!Number.isFinite(value))return '—'
  if(format==='money')return money(value)
  if(format==='percent')return percent.format(value)+'%'
  return decimals.format(value)
}
function fraction(m,format){
  if(!Number.isFinite(m.numerator)||!m.denominator||!Number.isFinite(m.value))return ''
  return format(m.numerator)+' of '+format(m.denominator)
}
function change(m,money){
  if(!Number.isFinite(m.value)||!Number.isFinite(m.previous))return ''
  const difference=m.value-m.previous
  const label=m.format==='percent'?percent.format(Math.abs(difference))+' pp':display(Math.abs(difference),m.format,money)
  if(!difference||label==='0.0 pp')return 'Unchanged'
  return (difference>0?'+':'−')+label+' vs previous'
}
function panel(title,description,css=''){
  const block=el('section','stat-panel '+css,el('h2','',title))
  if(description)block.append(el('p','stat-description',description))
  return block
}
function seriesBar(n,maximum,css=''){
  const bar=el('i',css)
  bar.style.width=(maximum?Math.max(0,Math.min(100,100*n/maximum)):0)+'%'
  const track=el('span','stat-track',bar)
  track.setAttribute('aria-hidden','true')
  return track
}

/* Neither the filters nor the charts store a second copy of the ledger.
   A chart segment and its printed value share one native button. */
export function renderAnalytics(root,{engine,scope,type,date,dateRange,money,currency,update,drill,refresh}){
  const {program,cycle,page}=engine.select(scope.cycle,scope.program)
  const model=page(type)
  const isOpen=cycle.asOf<cycle.end
  const values={program,cycle:cycle.start}
  const toolbar=el('div','analysis-filters')
  const pickers={}
  for(const {key,title,options} of analyticsFilters(engine.periods,dateRange)){
    const picker=el('select')
    picker.setAttribute('aria-label','Analytics '+title.toLowerCase())
    for(const [id,label] of options)picker.add(new Option(label,id))
    picker.value=values[key]
    picker.onchange=()=>update(key,picker.value)
    pickers[key]=picker
    toolbar.append(el('label','',title,picker))
  }
  const reload=el('button','small',icon('refresh'))
  reload.setAttribute('aria-label','Refresh analytics')
  reload.title='Refresh analytics'
  reload.onclick=refresh
  toolbar.append(reload)
  const definitions=new Map()
  const readout=el('details','stat-guide',el('summary','',icon('info'),'How figures are calculated'))
  const conditions=['Through '+date(cycle.asOf),currency]
  if(isOpen)conditions.push('Cycle in progress')
  if(!engine.scheduled)conditions.push('Calendar years · no current cycle configured')
  if(engine.interrupted)conditions.push('History starts after a gap in the schedule')
  const status=el('div','stat-context',el('span','',conditions.join(' · ')),toolbar)
  const format=m=>display(m.value,m.format,money)
  const show=(m,css,context,...children)=>{
    const link=!!m.ids?.length&&Number.isFinite(m.value)
    const field=el(link?'button':'div',css,...children)
    const label=context||m.label
    if(m.definition){
      field.title=m.definition
      if(!definitions.has(m.definition))definitions.set(m.definition,m.label)
    }
    if(link){
      field.type='button'
      const origin=label+' · '+format(m)+' · View '+titles[m.target]
      field.setAttribute('aria-label',origin)
      field.onclick=()=>drill({...m,label,origin},format(m),m.cycle||cycle)
    }
    return field
  }
  const cards=el('div','record-metrics stat-cards')
  cards.setAttribute('aria-label',analyticsViews[type][0]+' statistics')
  for(const m of model.cards){
    const compare=change(m,money)
    const part=fraction(m,m.target==='report'?money:n=>decimals.format(n))
    const sub=el('small','',[part,compare].filter(Boolean).join(' · ')||(m.value==null?'Insufficient data':date(cycle.asOf)))
    if(compare)sub.title='Previous cycle · '+display(m.previous,m.format,money)
    const role=m.lowerIsBetter&&m.format==='money'&&m.value>0?'amount-due':
      m.format==='money'&&m.label==='Credited'?'amount-paid':''
    cards.append(show(m,'metric','',el('span','',icon(m.target),m.label),el('strong',role,format(m)),sub))
  }
  const body=el('div','stat-panels'+(model.trend?' stat-overview':''))
  if(model.trend?.length){
    const graph=panel('Sponsorship coverage','Beneficiaries with active contracts and those sponsored at each cutoff.','stat-trend')
    graph.append(el('div','stat-legend',el('span','','Active contracts'),el('span','','Sponsored')))
    const scale=Math.max(1,...model.trend.map(t=>t.eligible.value))
    for(const t of model.trend){
      const label=month.format(Date.parse(t.label))
      const line=el('div','stat-period',el('span','',label))
      for(const [key,m] of [['contracts',t.eligible],['sponsored',t.sponsored]]){
        line.append(show(m,'stat-series',label+' · '+m.label,seriesBar(m.value,scale,key),el('strong','',format(m))))
      }
      graph.append(line)
    }
    body.append(graph)
  }
  for(const section of model.sections){
    const block=panel(section.title,section.description)
    const list=el('div','stat-list')
    for(const m of section.rows){
      const title=el('span','stat-row-title',m.label)
      const part=fraction(m,m.target==='report'?money:n=>decimals.format(n))
      if(part)title.append(el('small','',part))
      const row=show(m,'stat-row','',title,el('strong','',format(m)))
      if(m.format==='percent'&&m.value!=null)row.append(seriesBar(m.value,100,'sponsored'))
      if(row.onclick)row.append(icon('next'))
      list.append(row)
    }
    block.append(list)
    body.append(block)
  }
  const tables=[model.matrix,model.cohorts,...(model.matrices||[])].filter(Boolean)
  for(const matrix of tables){
    const block=panel(matrix.title,matrix.description,'stat-matrix')
    const line=el('tr','',el('th','',matrix.group||'Cycle start'))
    for(const name of matrix.columns)line.append(el('th','',name))
    const records=el('tbody')
    for(const {label,cells} of matrix.rows){
      const heading=el('th','',label)
      heading.scope='row'
      const row=el('tr','',heading)
      cells.forEach((m,i)=>{
        const cell=el('td')
        if(m){
          const value=show(m,'stat-cell',matrix.title+' · '+label+' · '+matrix.columns[i],format(m))
          if(m.format==='percent'&&Number.isFinite(m.value))value.append(seriesBar(m.value,100,'sponsored'))
          cell.append(value)
        }else cell.append(el('div','stat-cell','—'))
        row.append(cell)
      })
      records.append(row)
    }
    const table=el('table','',el('thead','',line),records)
    table.setAttribute('aria-label',matrix.title)
    const scroll=el('div','stat-scroll',table)
    scroll.tabIndex=0
    block.append(matrix.rows.length?scroll:el('p','stat-empty','No matching records for this selection.'))
    body.append(block)
  }
  const guide=el('dl')
  for(const [description,label] of definitions)guide.append(el('dt','',label),el('dd','',description))
  readout.append(el('p','','Changes compare the selected period with the preceding complete cycle. Percentage differences are in percentage points (pp). An open cycle is provisional. A dash means there is no valid comparison or observation.'),
    el('p','','Historical figures use the dates in the latest records. Legacy settlements can cover pledges but are excluded from cash receipts. Pending legacy review rows are excluded.'),guide)
  root.replaceChildren(status,readout,cards,body)
  return pickers
}
