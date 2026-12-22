(()=>{
 const $=q=>document.querySelector(q), all=q=>[...document.querySelectorAll(q)];
 document.documentElement.classList.add('ready');
 // All page actions remain separate from the instrument's pointer events.
 const nav=$('#navigation nav');
 for(const a of all('header nav a, #links a, .enrol, .about .links a:last-child')){
  if(![...nav.children].some(b=>b.href===a.href)){
   const link=a.cloneNode(true);link.className='';nav.append(link);
  }
 }
 for(const b of all('[data-dialog]'))b.onclick=()=>{b.focus({preventScroll:true});$('#'+b.dataset.dialog).showModal()};
 for(const d of all('dialog')){
  d.querySelector('.exit').onclick=()=>d.close();
  d.addEventListener('click',e=>{if(e.target.closest('a'))document.querySelectorAll('dialog[open]').forEach(x=>x.close())});
 }
 const normalize=s=>s.replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200cٔ]/g,'');
 const choices=all('#navigation a,.instruments a,.teachers a,.journal summary,#latest a,#orff summary');
 function search(){
  const q=normalize($('#query').value),box=$('#matches');box.replaceChildren();
  for(const a of choices){
   if(!normalize(a.textContent).includes(q))continue;
   const hit=document.createElement('a');hit.textContent=a.querySelector('h3')?.textContent||a.textContent;hit.href=a.href||('#'+a.parentNode.id);box.append(hit);
  }
  if(!box.children.length)box.textContent='موردی پیدا نشد.';
 }
 $('#query').oninput=search;search();
 const reveal=()=>{const dest=document.getElementById(location.hash.slice(1));if(dest?.tagName==='DETAILS')dest.open=true};
 addEventListener('hashchange',reveal);reveal();
 document.addEventListener('click',e=>{const a=e.target.closest('a');if(a?.hash){const el=document.getElementById(a.hash.slice(1));if(el?.tagName==='DETAILS')el.open=true}});
 for(const b of all('#ages button'))b.onclick=()=>{
  all('#ages button').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));
  const n=+b.dataset.age;
  $('#age-tip').textContent='برای '+b.textContent+' سالگی، '+(n<6?'یک بار آرام و یک بار بلند دست بزنید و به نوبت تکرار کنید.':n<8?'نام کودکتان را به هجاها تقسیم کنید و برای هر هجا یک ضربه بزنید.':'یک ریتم چهار ضربی بسازید و از کودکتان بخواهید پایان آن را تغییر دهد.');
 };
 for(const a of all('.modes a'))a.onclick=e=>{
  e.preventDefault();all('.modes a').forEach(k=>k.removeAttribute('aria-current'));a.setAttribute('aria-current','true');
  $('#catalog').href=a.href;$('#catalog').firstChild.nodeValue='همهٔ دوره‌های '+a.textContent+' ';
 };
 $('.modes a').click();
 const rail=$('#latest'),cards=all('#latest li'),previous=$('#previous-story'),next=$('#next-story');
 const marks=cards.map(()=>$('.story-position').appendChild(document.createElement('i')));
 const step=()=>cards[0].offsetLeft-cards[1].offsetLeft;
 function updateStories(){
  const stride=step(),count=Math.round((rail.clientWidth-cards[0].offsetWidth)/stride)+1;
  const start=Math.max(0,Math.min(cards.length-count,Math.round(-rail.scrollLeft/stride)));
  previous.disabled=start===0;next.disabled=start+count===cards.length;
  marks.forEach((mark,i)=>mark.classList.toggle('visible',i>=start&&i<start+count));
  const number=n=>n.toLocaleString('fa-IR');
  const range=number(start+1)+(count>1?' تا '+number(start+count):'')+' از '+number(cards.length);
  if($('#story-range').textContent!==range)$('#story-range').textContent=range;
 }
 previous.onclick=()=>rail.scrollBy({left:step()});
 next.onclick=()=>rail.scrollBy({left:-step()});
 rail.addEventListener('scroll',updateStories);
 window.addEventListener('resize',updateStories);
 updateStories();
})();
if (typeof window.IntersectionObserver==='function') {
 const art = new IntersectionObserver(rows => {
   for (const row of rows) if(row.isIntersecting) {
     row.target.classList.add('near')
     art.unobserve(row.target)
   }
 }, { rootMargin:'240px' })
  document.querySelectorAll('.children').forEach(section=>art.observe(section))
}
