
const el=id=>document.getElementById(id), figures=[...document.querySelectorAll('figure')], modal=el('viewer'), picture=el('view')
let index=0, comparing=false, start=null
function show(i,compare=false){
  index=(i+figures.length)%figures.length
  comparing=compare
  const frame=figures[index], name=frame.querySelector('h2').textContent
  const url=frame.querySelector(compare?'.proof':'.large').getAttribute('href')
  picture.src=url
  picture.alt=compare?name+' katalog kıyası':frame.querySelector('img').alt
  el('file').setAttribute('href',url)
  el('which').textContent=(index+1)+' / '+figures.length+' · '+frame.dataset.code+' · '+name
  el('scene').setAttribute('aria-pressed',String(!compare))
  el('compare').setAttribute('aria-pressed',String(compare))
  if(!modal.open)modal.showModal()
}
figures.forEach((f,i)=>f.querySelectorAll('.large,.proof').forEach(a=>a.addEventListener('click',e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||!modal.showModal)return
  e.preventDefault()
  show(i,a.classList.contains('proof'))
})))
el('close').onclick=()=>modal.close()
el('next').onclick=()=>show(index+1,comparing)
el('prev').onclick=()=>show(index-1,comparing)
el('scene').onclick=()=>show(index)
el('compare').onclick=()=>show(index,true)
modal.addEventListener('keydown',e=>{
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault()
    show(index+(e.key==='ArrowRight'?1:-1),comparing)
  }
})
picture.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true})
picture.addEventListener('touchcancel',()=>{start=null},{passive:true})
picture.addEventListener('touchend',e=>{
  if(!start||e.touches.length||(window.visualViewport?.scale||1)>1.01)return
  const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
  start=null
  if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.45)show(index+(dx<0?1:-1),comparing)
},{passive:true})
