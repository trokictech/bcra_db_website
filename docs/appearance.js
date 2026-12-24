/* Apply before the first paint. No account or organization data is stored. */
;(()=>{
  const key='bcra.appearance'
  const device=window.matchMedia('(prefers-color-scheme: dark)')
  const choices={system:'Match device',light:'Light',dark:'Dark'}
  const controls=[]
  const root=document.documentElement
  let ready=false
  let preference='system'
  function paint(){
    const theme=preference==='system'?(device.matches?'dark':'light'):preference
    root.dataset.theme=theme
    if(!ready)return
    document.querySelector('meta[name="theme-color"]').content=getComputedStyle(root).getPropertyValue('--header').trim()
    for(const {menu,path} of controls){
      menu.value=preference
      menu.title='Theme · '+choices[preference]
      path.setAttribute('d',theme==='dark'
        ?'M20.8 14.5A9 9 0 0 1 9.5 3.2 9 9 0 1 0 20.8 14.5Z'
        :'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5')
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
  document.addEventListener('DOMContentLoaded',()=>{
    ready=true
    for(const slot of document.querySelectorAll('.appearance')){
      const menu=document.createElement('select')
      menu.setAttribute('aria-label','Colour theme')
      for(const [value,label] of Object.entries(choices))menu.add(new Option(label,value))
      menu.onchange=()=>{
        choose(menu.value)
        try{localStorage.setItem(key,preference)}catch{}
      }
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
      const path=document.createElementNS(svg.namespaceURI,'path')
      for(const [name,value] of Object.entries({viewBox:'0 0 24 24',stroke:'currentColor',fill:'none',
        'stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(name,value)
      svg.append(path)
      const caption=document.createElement('span')
      caption.textContent='Theme'
      slot.append(svg,caption,menu)
      controls.push({menu,path})
    }
    paint()
  })
})()
