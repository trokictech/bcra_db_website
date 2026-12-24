/* Apply before the first paint. No account or organization data is stored. */
;(()=>{
  const key='bcra.appearance'
  const device=window.matchMedia('(prefers-color-scheme: dark)')
  const choices={system:'Match device',light:'Light',dark:'Dark'}
  const symbols={
    system:'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM12 17v4M8 21h8',
    light:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    dark:'M20.8 14.5A9 9 0 0 1 9.5 3.2 9 9 0 1 0 20.8 14.5Z'
  }
  const controls=[]
  const root=document.documentElement
  let ready=false
  let preference='system'
  function paint(){
    const theme=preference==='system'?(device.matches?'dark':'light'):preference
    root.dataset.theme=theme
    if(!ready)return
    document.querySelector('meta[name="theme-color"]').content=getComputedStyle(root).getPropertyValue('--header').trim()
    for(const {button,value} of controls){
      const automatic=preference==='system'
      const selected=value==='system'?automatic:theme===value
      button.setAttribute('aria-pressed',String(selected))
      button.title=value==='system'&&automatic?'Matching device · '+choices[theme]+' (click to keep this theme)':choices[value]
    }
  }
  function choose(value){
    preference=Object.hasOwn(choices,value)?value:'system'
    paint()
  }
  let saved
  try{saved=localStorage.getItem(key)}catch{}
  choose(saved)
  device.addEventListener('change',()=>{if(preference==='system')paint()})
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null)choose(event.newValue)
  })
  function control(value){
    const button=document.createElement('button')
    button.type='button'
    button.className='theme-'+value
    button.setAttribute('data-choice',value)
    button.setAttribute('aria-label',choices[value])
    button.onclick=()=>{
      choose(value==='system'&&preference==='system'?root.dataset.theme:value)
      try{localStorage.setItem(key,preference)}catch{}
    }
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    const path=document.createElementNS(svg.namespaceURI,'path')
    for(const [name,attribute] of Object.entries({viewBox:'0 0 24 24',stroke:'currentColor',fill:'none',
      'stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(name,attribute)
    path.setAttribute('d',symbols[value])
    svg.append(path)
    button.append(svg)
    if(value!=='system'){
      const caption=document.createElement('span')
      caption.textContent=choices[value]
      button.append(caption)
    }
    controls.push({button,value})
    return button
  }
  document.addEventListener('DOMContentLoaded',()=>{
    ready=true
    for(const slot of document.querySelectorAll('.appearance')){
      slot.setAttribute('role','group')
      slot.setAttribute('aria-label','Colour theme')
      const pair=document.createElement('div')
      pair.className='theme-pair'
      pair.append(control('light'),control('dark'))
      slot.append(control('system'),pair)
    }
    paint()
  })
})()
