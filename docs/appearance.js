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
  function control(value,icon){
    const button=document.createElement('button')
    button.type='button'
    button.className='theme-'+value
    button.setAttribute('data-choice',value)
    button.setAttribute('aria-label',choices[value])
    button.onclick=()=>{
      choose(value==='system'&&preference==='system'?root.dataset.theme:value)
      try{localStorage.setItem(key,preference)}catch{}
    }
    button.append(icon(value))
    if(value!=='system'){
      const caption=document.createElement('span')
      caption.textContent=choices[value]
      button.append(caption)
    }
    controls.push({button,value})
    return button
  }
  window.mountAppearance=icon=>{
    ready=true
    for(const slot of document.querySelectorAll('.appearance')){
      slot.setAttribute('role','group')
      slot.setAttribute('aria-label','Colour theme')
      const pair=document.createElement('div')
      pair.className='theme-pair'
      pair.append(control('light',icon),control('dark',icon))
      slot.append(control('system',icon),pair)
    }
    paint()
  }
})()
