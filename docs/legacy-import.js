/* Decode only approved NeDB collections. This module never uploads files,
   stores data locally or sends mail. Retain the returned object for both
   preview and import so the transaction uses the reviewed identifiers. */
const programs = {orphans:'orphan', students:'student', families:'family'}
const sources = ['sponsors','cities','managers','organizations',...Object.keys(programs)]
export const legacyFileNames = Object.freeze(sources.map(name=>name+'.db'))

export async function readLegacyFiles(files) {
  const result = {}
  for (const file of files) {
    const name = file.name.toLowerCase()
    if (!legacyFileNames.includes(name)) continue
    if (Object.hasOwn(result,name)) throw Error('Select just one copy of '+name+'.')
    if (file.size > 32*1024*1024) throw Error('Review the size of '+name+' before importing.')
    try {
      result[name] = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    } catch {
      throw Error('Check the text encoding of '+name+'.')
    }
  }
  const missing = legacyFileNames.filter(name=>!Object.hasOwn(result,name))
  if (missing.length) throw Error('Missing files: '+missing.join(', ')+'.')
  return result
}

function text(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  return String(value).replace(/\0/g,'').trim() || null
}
function profileNote(value) {
  if (value==null) return null
  /* PostgreSQL counts Unicode characters. Each can take up to two UTF-16 units. */
  if (typeof value!=='string' || value.length>16000 || /[\0\uD800-\uDFFF]/u.test(value) || [...value].length>8000)
    throw Error('Check the format and length of a legacy profile note.')
  return value.trim() ? value : null
}
function joined(parts,sep=' ') {
  return parts.map(text).filter(Boolean).join(sep) || null
}
function display(row) {
  return joined([row?.name,row?.surname]) || text(row?.company)
}

function readCollection(files, name) {
  const value = files[name+'.db'] ?? files[name]
  if (typeof value !== 'string' && !Array.isArray(value)) throw Error('Missing '+name+'.db')
  const lines = typeof value === 'string' ? value.replace(/^\uFEFF/,'').split(/\r?\n/) : value
  const rows = new Map()
  for (let i=0;i<lines.length;i++) {
    const entry = lines[i]
    if (typeof entry==='string' && !entry.trim()) continue
    try {
      const row = typeof entry==='string' ? JSON.parse(entry) : entry
      if (row.$$indexCreated || row.$$indexRemoved) continue
      const key = text(row._id)
      if (!key || (typeof row._id==='number' && !Number.isSafeInteger(row._id))) throw Error()
      if (row.$$deleted===true) rows.delete(key)
      else rows.set(key,row)
    } catch {
      throw Error('Invalid row in '+name+'.db at line '+(i+1)+'.')
    }
  }
  return new Map([...rows].sort(([a],[b])=>a<b?-1:a>b?1:0))
}

function date(value, minimum=1970) {
  if (!Number.isSafeInteger(value) || !value) return null
  const parsed = new Date(value)
  const year = parsed.getUTCFullYear()
  return year>=minimum && year<=2100 ? parsed.toISOString().slice(0,10) : null
}

/* Convert two exact decimal inputs without rounding partial cents. */
function decimal(value) {
  const match = /^(\d{1,15})(?:\.(\d{1,8}))?$/.exec(text(value) || '')
  if (!match) return null
  const fraction = match[2] || ''
  return [BigInt(match[1]+fraction),10n**BigInt(fraction.length)]
}
function minor(line) {
  const price=decimal(line.price), quantity=decimal(line.quantity)
  if (!price || !quantity) return null
  const amount=price[0]*quantity[0]*100n, scale=price[1]*quantity[1]
  if (amount<=0n || amount%scale || amount/scale>BigInt(Number.MAX_SAFE_INTEGER)) return null
  return Number(amount/scale)
}
function count(obj,key,n=1) {
  obj[key]=(obj[key] || 0)+n
  if (!Number.isSafeInteger(obj[key])) throw Error('A total exceeds the safe import range.')
}

export function convertLegacy(files,uuid=()=>crypto.randomUUID()) {
  const input=Object.fromEntries(sources.map(name=>[name,readCollection(files,name)]))
  const output={donors:[],beneficiaries:[],enrollments:[],sponsorships:[],pledges:[],donations:[],donation_allocations:[],legacy_review:[]}
  const stats=Object.fromEntries(Object.values(programs).map(name=>[name,{}]))
  const source=Object.fromEntries(sources.map(name=>[name,input[name].size]))
  const issues={}, review={}, lines={pledges:0,copledges:0,with_payment_date:0}, totals={source_paid_minor:0,source_pledged_minor:0,paid_minor:0,pledged_minor:0}
  const donors=new Map(), signatures=new Set(), identifiers=new Set()
  let withheld=0
  function nextId() {
    const id=uuid()
    if (!id || identifiers.has(id)) throw Error('Duplicate import identifier.')
    identifiers.add(id)
    return id
  }
  for (const [key,row] of input.sponsors) {
    const name=display(row)
    if (!name) count(issues,'donor_no_name')
    const id=nextId()
    donors.set(key,id)
    output.donors.push({
      id,legacy_id:key,display_name:name || 'Legacy donor '+key,
      qbid:text(row.qbid),company:text(row.company),email:text(row.email),
      phone:text(row.phone),city:text(row.city),notes:profileNote(row.note),
      address:joined([row.street,row.city,row.state,row.zip,row.country],', ')
    })
  }
  for (const [table,program] of Object.entries(programs)) {
    const group=stats[program]
    for (const [key,row] of input[table]) {
      const family=program==='family'
      const city=input.cities.get(text(row.city))
      if (text(row.city) && !city) count(issues,'unresolved_city')
      const manager=input.managers.get(text(city?.man))
      const local=input.organizations.get(text(city?.org))
      const name=display(row)
      if (!name) throw Error('Missing beneficiary name in '+table+'.db')
      const dob=family?null:date(row.dob,1900)
      if (!family && !dob) count(issues,'missing_or_invalid_dob')
      const signature=JSON.stringify([name.toLowerCase(),dob])
      if (program==='orphan' && dob) signatures.add(signature)
      if (program==='student') {
        if (input.orphans.has(text(row.altid))) count(review,'student_links_to_orphan_id')
        if (dob && signatures.has(signature)) count(review,'student_shares_orphan_name_and_dob')
      }
      function familyCount(value) {
        if (!family || !text(value)) return null
        if (/^\d{1,9}$/.test(text(value))) return Number(value)
        count(issues,'invalid_household_counts')
        return null
      }
      const beneficiary_id=nextId()
      output.beneficiaries.push({
        id:beneficiary_id,legacy_id:key,legacy_program:program,display_name:name,kind:family?'family':'person',dob,
        adults:familyCount(row.adults),children:familyCount(row.children),
        phone:text(row.phone),email:text(row.email),address:text(row.address),city:text(city?.name),
        manager:display(manager),local_organization:text(local?.name),notes:profileNote(row.note)
      })
      const start=date(row.contract?.start), end=date(row.contract?.end)
      let enrollment_id=null
      if (!start || (end && end<start) || (row.contract?.end && !end)) count(issues,'invalid_contract')
      else {
        enrollment_id=nextId()
        let gpa=null
        if (program==='student' && text(row.gpa)) {
          const grade=text(row.gpa).replace(',','.')
          if (/^\d{1,4}(?:\.\d{1,2}0*)?$/.test(grade)) gpa=Number(grade)
          else count(issues,'invalid_gpa')
        }
        output.enrollments.push({id:enrollment_id,beneficiary_id,program,legacy_id:key,
          start_on:start,end_on:end,school:program==='student'?text(row.school):null,gpa})
        count(group,'enrollments')
      }
      const periods=new Map()
      for (const kind of ['pledges','copledges']) {
        if (row[kind]!=null && !Array.isArray(row[kind])) throw Error('Invalid pledge list in '+table+'.db')
        for (const [source_index,item] of (row[kind] || []).entries()) {
          count(lines,kind)
          if (!item || ['spon','made','start','end','price','paid'].every(field=>item[field]==null)) {
            count(issues,'empty_pledge_placeholder')
            continue
          }
          const first=date(item.start), last=date(item.end), made=date(item.made), paid=date(item.paid)
          const amount=minor(item), donor=donors.get(text(item.spon))
          if (item.paid!=null) count(lines,'with_payment_date')
          if (amount) {
            count(totals,'source_pledged_minor',amount)
            if (paid) count(totals,'source_paid_minor',amount)
          }
          if (!first || !last || last<first) {
            count(issues,'invalid_coverage')
            continue
          }
          if (start && (first<start || (end && last>end))) count(review,'coverage_outside_contract')
          const key=first+'/'+last
          if (!periods.has(key)) periods.set(key,{first,last,items:[],invalid:false})
          const period=periods.get(key)
          if (!amount || !donor || !enrollment_id) {
            count(issues,'invalid_pledge_amount_or_link')
            period.invalid=true
          }
          if (item.paid!=null && !paid) {
            count(issues,'invalid_payment_date')
            period.invalid=true
          }
          if (item.made!=null && !made) count(issues,'invalid_commitment_date_omitted')
          period.items.push({kind,source_index,donor,made,paid,amount,transid:text(item.transid)})
        }
      }
      for (const {first,last,items,invalid} of periods.values()) {
        const primary=items.filter(item=>item.kind==='pledges')
        const ambiguous=primary.length!==1 || items.length>2
        const duplicate=new Set(items.map(item=>item.donor)).size!==items.length
        if (ambiguous) count(issues,'ambiguous_or_orphaned_coverage')
        if (duplicate) count(issues,'ambiguous_enrollment_or_duplicate_sponsor')
        if (ambiguous || duplicate || invalid) {
          for (const item of items) {
            if(!item.donor || !enrollment_id || !item.amount) continue
            output.legacy_review.push({
              id:nextId(),beneficiary_id,enrollment_id,donor_id:item.donor,
              role:item.kind==='pledges'?'primary':'secondary',start_on:first,end_on:last,
              made_on:item.made,paid_on:item.paid,amount_minor:item.amount,legacy_transid:item.transid,
              reason:invalid?'invalid':duplicate?'duplicate':'coverage',source_index:item.source_index
            })
          }
          count(lines,'withheld_pledge_lines',items.length)
          withheld++
          continue
        }
        if (items.length===2) {
          const same=items[0].transid && items[0].transid===items[1].transid
          count(review,same?'paired_same_transaction_id':'paired_by_coverage_only')
        }
        const sponsorship_id=nextId()
        output.sponsorships.push({
          id:sponsorship_id,beneficiary_id,enrollment_id,start_on:first,
          end_on:last,primary_donor_id:primary[0].donor
        })
        count(group,'sponsorships')
        for (const {kind,donor,made,paid,amount,transid} of items) {
          const pledge_id=nextId()
          output.pledges.push({
            id:pledge_id,sponsorship_id,donor_id:donor,campaign_id:program,made_on:made,
            amount_minor:amount,currency:'CAD',legacy_transid:transid,import_key:'db_old:pledge:'+pledge_id
          })
          count(group,kind)
          count(totals,'pledged_minor',amount)
          if (!paid) continue
          const donation_id=nextId()
          output.donations.push({
            id:donation_id,donor_id:donor,received_on:paid,amount_minor:amount,
            currency:'CAD',reference:transid,import_key:'db_old:paid:'+pledge_id
          })
          output.donation_allocations.push({
            id:nextId(),donation_id,donor_id:donor,campaign_id:program,pledge_id,amount_minor:amount
          })
          count(group,'paid_pledges')
          count(totals,'paid_minor',amount)
        }
      }
    }
  }
  lines.excluded_lines=lines.pledges+lines.copledges-output.pledges.length
  lines.excluded_payment_lines=lines.with_payment_date-output.donations.length
  const candidate_rows=Object.fromEntries(Object.entries(output).map(([k,rows])=>[k,rows.length]))
  const notes=Object.fromEntries(['donors','beneficiaries'].map(k=>[k,output[k].filter(row=>row.notes!==null).length]))
  output.report={source,source_lines:lines,notes,candidate_rows,issues,review,programs:stats,
    withheld_periods:withheld,totals_cad_minor:totals,
    assumptions_to_confirm:[
      'UTC calendar dates from epoch milliseconds.',
      'Separate orphan and student profiles pending identity review.',
      'Co-sponsors matched by beneficiary and coverage dates.',
      'CAD amounts are price multiplied by quantity.',
      'A paid date represents the full pledge settlement. Do not add accounting exports without reconciliation.'
    ]}
  return output
}
