import {cyclesFor,labels} from './ledger.js?v=programFilters1'
import {coverageStatistics} from './coverage-statistics.js?v=analytics1'
import {donorStatistics} from './donor-statistics.js?v=analytics1'
import {financialStatistics} from './financial-statistics.js?v=analytics1'

export const analyticsViews={
  overview:['Overview','report'],
  donors:['Donor trends','donor'],
  coverage:['Beneficiary coverage','beneficiary'],
  sponsorships:['Sponsorship trends','sponsorship'],
  financial:['Financial performance','payment'],
  geography:['Geography','city'],
  forecasts:['Forecasts','calendar']
}
const calendar=[{start_month:1,start_day:1,end_month:12,end_day:31}]
const adjacent=(a,b)=>a&&b&&Date.parse(b.start)-Date.parse(a.end)===86400000

/* Build the history once per organization snapshot. A missing cycle is
   unknown history, so do not bridge it with a zero or a renewal. */
export function statisticsPeriods(data,today){
  let first=today
  for(const [list,field] of [['sponsorships','start_on'],['enrollments','start_on'],['donations','received_on']]){
    for(const row of data[list]){
      const date=row[field]
      if(date&&date<first&&Number.isFinite(Date.parse(date)))first=date
    }
  }
  const year=Number(today.slice(0,4))
  const scheduled=cyclesFor(data.org_cycles,year).some(c=>c.start<=today&&today<=c.end)
  const schedule=scheduled?data.org_cycles:calendar
  const range=new Map()
  for(let y=Number(first.slice(0,4));y<=year;y++){
    for(const c of cyclesFor(schedule,y))if(c.end>=first)range.set(c.start,c)
  }
  const list=[...range.values()].sort((a,b)=>a.start.localeCompare(b.start))
  const end=list.findIndex(c=>c.start<=today&&today<=c.end)
  let start=end
  while(start>0&&adjacent(list[start-1],list[start]))start--
  return {
    periods:list.slice(start,end+1).map(c=>({...c,asOf:c.end<today?c.end:today})),
    next:adjacent(list[end],list[end+1])?list[end+1]:null,
    scheduled,interrupted:start>0
  }
}

/* Cards, charts and register links consume the same measure. The keys
   identify rows in their own register, even for multi-sponsor agreements. */
export function statisticRows(index,{target,ids}){
  const members=new Set(ids)
  const field=target==='report'?'pledge_id':'id'
  return index[target].filter(row=>members.has(row[field]))
}

export function statistics(data,index,today){
  const history=statisticsPeriods(data,today)
  let cache
  function select(start,program=''){
    if(!Object.hasOwn(labels,program))program=''
    const i=history.periods.findIndex(c=>c.start===start)
    const periods=i<0?history.periods:history.periods.slice(0,i+1)
    const cycle=periods.at(-1),next=history.periods[periods.length]||history.next
    if(cache?.cycle===cycle&&cache.program===program)return cache
    const context={data,index,today,program,periods,next}
    let coverage,donors,financial
    function page(key){
      if(key==='donors'||key==='overview')donors??=donorStatistics(context)
      if(key==='financial'||key==='overview')financial??=financialStatistics(context)
      if(key==='donors')return donors
      if(key==='financial')return financial
      coverage??=coverageStatistics(context)
      if(key!=='overview')return coverage[key]
      const review=index.review.filter(r=>!program||r.program===program)
      const attention=[coverage.uncovered,coverage.expiring,donors.lapsed,coverage.transitions]
      if(review.length)attention.push({label:'Pending legacy review · all dates',value:review.length,format:'count',
        definition:'Original records awaiting review. These rows are excluded from all ledger figures.',
        target:'review',ids:review.map(r=>r.id)})
      return {
        cards:[coverage.rate,donors.retention,financial.rate,financial.gap],
        trend:coverage.trend,
        sections:[
          {title:'Collection by program',description:'Share of this cycle’s pledges covered through the cutoff, including legacy settlements.',rows:financial.programs},
          {title:'Requires attention',description:'Select a figure to open the matching records. Groups can overlap.',rows:attention}
        ]
      }
    }
    cache={cycle,program,next,page}
    return cache
  }
  return {...history,select}
}
