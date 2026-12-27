/* All point values are the same metrics used by the register links.
   Scale only the paths. HTML labels, focus rings and targets retain their
   normal size as the chart panel grows or shrinks. */
const month=new Intl.DateTimeFormat('en-CA',{month:'short',timeZone:'UTC'})
const number=new Intl.NumberFormat('en-CA',{maximumFractionDigits:2})
const finite=Number.isFinite
function el(tag,css,...children){
  const node=document.createElement(tag)
  if(css)node.className=css
  node.append(...children)
  return node
}
function svg(tag,css,attributes){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  node.setAttribute('class',css)
  for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value))
  return node
}
function path(parent,css,d){
  if(d)parent.append(svg('path',css,{d,'vector-effect':'non-scaling-stroke'}))
}
export function scaleFor(values,format,zero=false){
  const sample=values.filter(finite)
  const percent=format==='percent'
  const high=sample.length?Math.max(...sample):0
  const low=zero||!high?0:Math.min(...sample)
  if(percent&&low===high)return {min:0,max:100,ticks:[0,20,40,60,80,100],y:n=>100-n}
  const spread=Math.max(high-low,high*.15,percent?5:1)
  const stepSize=spread/5
  const base=10**Math.floor(Math.log10(stepSize))
  const step=Math.max(1,base*([1,2,2.5,5,10].find(n=>n*base>=stepSize&&Number.isInteger(n*base))||10))
  const ceiling=Math.ceil((high+spread*.04)/step)*step
  const max=percent?Math.min(100,Math.max(3*step,ceiling)):Math.max(3*step,ceiling)
  const min=zero?0:Math.max(0,Math.min(max-3*step,Math.floor((low-spread*.04)/step)*step))
  const ticks=[]
  for(let t=min;t<=max;t+=step)ticks.push(t)
  if(ticks.at(-1)!==max)ticks.push(max)
  return {min,max,ticks,y:n=>100*(max-n)/(max-min)}
}

/* Missing denominators break a line. Survival moves vertically only at
   an observed step. No interpolated values are used in the inspection row. */
export function linePath(values,x,y,step=false){
  let d='',previous
  values.forEach((n,i)=>{
    if(finite(n)){
      const point=x(i)+' '+y(n)
      if(!finite(previous))d+='M'+point
      else if(step)d+='H'+x(i)+'V'+y(n)
      else d+='L'+point
    }
    previous=n
  })
  return d
}

const coverageSeries=[
  ['eligible','Active contracts','navy'],['sponsored','Sponsored','green'],
  ['coverage','Coverage','green'],['uncovered','Gap','red']
]
const timelines={
  donors:[
    {label:'Sponsors',series:[[0,'Sponsors','navy']]},
    {label:'Movement',series:[[1,'First observed','navy'],[3,'Reactivated','green'],[4,'Lapsed','red']]},
    {label:'Retention',series:[[5,'Retention','green']]}
  ],
  sponsorships:[
    {label:'Agreements',series:[[0,'Active','navy'],[1,'Started','green']]},
    {label:'Co-sponsored',series:[[2,'Co-sponsored','navy']]},
    {label:'Renewal',series:[[3,'Same sponsor renewal','green']]}
  ],
  financial:[
    {label:'Pledges',series:[[0,'Pledged','navy'],[1,'Credited','green']]},
    {label:'Composition',stack:true,series:[[1,'Credited','green'],[3,'Outstanding','red']]},
    {label:'Collection',series:[[2,'Collection rate','green']]},
    {label:'Receipts',series:[[4,'Payments','navy'],[5,'One-time gifts','green']]}
  ]
}
export function historyChart(type,matrix){
  if(!timelines[type])return
  const points=matrix.rows.map(({cells})=>({label:cells[0].cycle.start,...cells}))
    .sort((a,b)=>a.label.localeCompare(b.label))
  return {key:type,points,views:timelines[type]}
}
export function coverageChart(points){
  return {key:'coverage',points,details:coverageSeries,views:[
    {label:'Counts',shade:true,series:coverageSeries.slice(0,2)},
    {label:'Coverage',series:[coverageSeries[2]]},
    {label:'Gap',series:[coverageSeries[3]]}
  ]}
}
export function survivalChart({points}){
  return {key:'survival',points:[{label:'0',metric:{label:'At entry',format:'percent',value:100,ids:[]}},...points],
    views:[{label:'Survival',step:true,series:[['metric','Continuing','green']]}]}
}
export function forecastChart({points}){
  return {key:'forecast',points,views:[{label:'Renewals',series:[['metric','Same sponsor renewals','navy']]}]}
}

function drawLines(plot,points,view,x,y){
  const layer=svg('svg','trend-lines',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'})
  const curve=key=>points.map(t=>t.projected?null:t[key]?.value)
  if(view.shade&&points.length>1){
    const top=curve('eligible').map((n,i)=>x(i)+' '+y(n))
    const bottom=curve('sponsored').map((n,i)=>x(i)+' '+y(n)).reverse()
    path(layer,'trend-shade','M'+top.join('L')+'L'+bottom.join('L')+'Z')
  }
  for(const [key,,tone] of view.series){
    const values=curve(key)
    path(layer,'trend-line pen-'+tone,linePath(values,x,y,view.step))
    const last=points.at(-1)
    if(last.projected){
      const a=values.findLastIndex(finite),b=points.length-1
      if(a>=0){
        const start='M'+x(a)+' '+y(values[a])
        path(layer,'trend-band',start+'L'+x(b)+' '+y(last.high)+'V'+y(last.low)+'Z')
        path(layer,'trend-line trend-projection pen-'+tone,start+'L'+x(b)+' '+y(last.metric.value))
      }
    }
  }
  plot.append(layer)
}

function labelFor(point,step){
  if(step)return ['Cycle',point.label]
  return [month.format(Date.parse(point.label)),point.label.slice(0,4)]
}
function axisTick(value,format,money){
  if(format==='money')return money(value).replace(/[.,]00$/,'')
  return number.format(value)+(format==='percent'?'%':'')
}
function guideFor(view,projected){
  const legend=el('div','stat-legend')
  for(const [,label,tone] of view.series)legend.append(el('span','pen-'+tone,label))
  if(view.shade)legend.append(el('span','legend-shade','Sponsorship gap'))
  if(projected)legend.append(el('span','legend-dash','Renewal baseline'),el('span','legend-band','90% prediction interval'))
  return legend
}

export function renderChart(block,chart,{scope,show,format,date,money}){
  const {key,views,points}=chart
  if(!points.length)return
  const field=key+'Mode',selection=key+'Point'
  const controls=el('div','trend-switch')
  controls.setAttribute('role','group')
  controls.setAttribute('aria-label',block.firstElementChild.textContent+' chart')
  const buttons=views.map((view,i)=>{
    const button=el('button','trend-mode',view.label)
    button.type='button'
    button.onclick=()=>{
      scope[field]=i
      draw(i)
    }
    return button
  })
  if(views.length>1){
    controls.append(...buttons)
    const title=block.firstElementChild
    const heading=el('div','trend-head')
    block.insertBefore(heading,title)
    heading.append(title,controls)
  }
  const region=el('div','trend')
  block.append(region)
  function draw(mode){
    const view=views[mode],{series,step,stack}=view
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(mode===i)))
    const details=chart.details||series
    const values=points.flatMap(point=>series.map(([k])=>point[k]?.value))
    const kind=points.map(t=>t[series[0][0]]?.format).find(Boolean)||'count'
    if(stack)values.push(...points.map(p=>series.every(([k])=>finite(p[k]?.value))?p[0].value:null))
    const projected=points.at(-1).projected
    if(projected)values.push(points.at(-1).low,points.at(-1).high)
    const {ticks,y}=scaleFor(values,kind,!!stack)
    const n=points.length
    const x=i=>stack?100*(i+.5)/n:n===1?50:100*i/(n-1)
    const plot=el('div','trend-plot')
    const frame=el('div','trend-frame'+(kind==='money'?' trend-currency':''),plot)
    const info=el('div','trend-info')
    info.setAttribute('aria-live','polite')
    info.setAttribute('aria-atomic','true')
    const legend=guideFor(view,projected)
    const available=values.some(finite)
    if(available){
      for(const tick of ticks){
        const rule=el('div','trend-rule',el('span','',axisTick(tick,kind,money)))
        rule.style.top=y(tick)+'%'
        rule.setAttribute('aria-hidden','true')
        plot.append(rule)
      }
      if(!stack)drawLines(plot,points,view,x,y)
    }else plot.append(el('p','trend-none',key==='coverage'?'No active contracts for this selection.':'No observations for this selection.'))
    let active
    const slots=[]
    const select=i=>{
      if(active===i)return
      if(active!=null)slots[active].classList.toggle('is-current',false)
      active=i
      slots[i].classList.add('is-current')
      const p=points[i]
      scope[selection]=p.label
      const parts=labelFor(p,step),stamp=parts.join(' ')
      const metrics=details.map(([k])=>p[k]).filter(Boolean)
      const cycle=metrics[0]?.cycle
      const description=step?(i?number.format(p.metric.ids.length)+' at risk':'Entry'):
        p.projected?'90% range · '+p.low+'–'+p.high:cycle?'Through '+date(cycle.asOf):'No completed observation'
      const period=el('div','trend-stamp',el('strong','',stamp+(p.projected?' · Forecast':'')),el('small','',description))
      const figures=el('div','trend-values')
      for(const [k,label,tone] of details){
        const m=p[k]
        const value=m?format(m):'—'
        const name=p.projected?'Renewal baseline':label
        const parts=[el('span','',name),el('strong','pen-'+tone,value)]
        figures.append(m?show(m,'trend-value',stamp+' · '+name,...parts):el('div','trend-value',...parts))
      }
      info.replaceChildren(period,figures)
    }
    const stride=Math.max(1,Math.ceil(n/10))
    points.forEach((point,i)=>{
      const slot=el('div','stat-period')
      const left=i?(x(i-1)+x(i))/2:0,right=i===n-1?100:(x(i)+x(i+1))/2
      const anchor=100*(x(i)-left)/(right-left)+'%'
      slot.style.left=left+'%'
      slot.style.width=(right-left)+'%'
      const mark=el('span','trend-cursor')
      mark.style.left=anchor
      slot.append(mark)
      const parts=labelFor(point,step)
      const stamp=parts.join(' ')
      if(i===n-1||i%stride===0&&n-i>stride){
        const caption=el('span','trend-caption',parts[0],el('small','',parts[1]))
        caption.style.left=anchor
        slot.append(caption)
        if(i!==n-1&&i>0&&(i/stride%2||n-1-i<2*stride))caption.classList.add('trend-minor')
      }
      slots.push(slot)
      slot.onpointerenter=slot.onpointerdown=()=>select(i)
      slot.onclick=()=>select(i)
      let total=0
      for(const [j,[k,label,tone]] of series.entries()){
        const m=point[k]
        if(!finite(m?.value)||stack&&!m.value)continue
        const name=point.projected?'Renewal baseline':label
        const item=show(m,'stat-series pen-'+tone,stamp+' · '+name)
        item.title=''
        if(!item.onclick){
          item.tabIndex=0
          item.setAttribute('aria-label',stamp+' · '+name+' · '+format(m))
        }
        item.onfocus=()=>select(i)
        item.style.left=anchor
        if(stack){
          item.classList.add('trend-column')
          item.style.height=(y(total)-y(total+m.value))+'%'
          total+=m.value
          item.style.top=y(total)+'%'
        }else{
          item.style.top=y(m.value)+'%'
          item.classList.add('trend-dot')
          if(point.projected)item.classList.add('projected')
          if(series.length===2&&series.every(([key])=>finite(point[key]?.value))){
            const other=point[series[1-j][0]].value
            if(Math.abs(y(m.value)-y(other))<10)item.classList.add(m.value>other||m.value===other&&!j?'top-half':'bottom-half')
            if(m.value===other)item.classList.add('coincident')
          }
        }
        slot.append(item)
      }
      plot.append(slot)
    })
    region.replaceChildren(legend,frame,info)
    const current=points.findIndex(p=>p.label===scope[selection])
    select(current<0?n-1:current)
  }
  draw(scope[field]||0)
}

export function renderHistogram(block,{rows},{show,format,money}){
  if(!rows.length){
    block.append(el('p','stat-empty','No sponsor pledges in this period.'))
    return
  }
  const bars=el('div','distribution-bars')
  const high=Math.max(...rows.map(m=>m.value))
  for(const m of rows){
    const bar=el('span','distribution-bar',el('strong','',format(m)))
    bar.style.height=100*m.value/high+'%'
    const range=m.lower===m.upper?money(m.lower):money(m.lower)+' – '+money(m.upper)
    const title=el('span','distribution-label',money(m.lower))
    if(m.upper!==m.lower)title.append(el('small','','to '+money(m.upper)))
    const item=show(m,'distribution-bin','Pledges · '+range,el('span','distribution-track',bar),title)
    item.title=range+' · '+format(m)+' sponsors'
    bars.append(item)
  }
  block.append(el('div','distribution-scroll',bars))
}
