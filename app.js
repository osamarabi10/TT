(function(){
const L=window.ECLAT,{money,effPrice,img,esc,art,CATEGORIES}=L;
const $=s=>document.querySelector(s);
const t=x=>x;
const app=$('#app');
const db=()=>L.db;

/* ---------- cart ---------- */
const CART='eclat_cart';
let cart=[];try{cart=JSON.parse(localStorage.getItem(CART))||[]}catch(e){}
let promo=null,gift=null;
const WL='eclat_wish';let wish=[];try{wish=JSON.parse(localStorage.getItem(WL))||[]}catch(e){}
const isWish=id=>wish.includes(id);
function toggleWish(id){wish=isWish(id)?wish.filter(x=>x!==id):[...wish,id];try{localStorage.setItem(WL,JSON.stringify(wish))}catch(e){};wishCount();
  document.querySelectorAll(`[data-wish="${id}"]`).forEach(b=>{b.classList.toggle('on',isWish(id));b.setAttribute('aria-pressed',isWish(id));const sp=b.querySelector('span');if(sp&&b.classList.contains('fav-btn'))sp.textContent=isWish(id)?'In favorites':'Add to favorites'});toast(isWish(id)?'Saved to your wishlist':'Removed from wishlist')}
function wishCount(){const c=$('#wishCount');if(!c)return;const n=wish.filter(id=>product(id)).length;rollNum(c,n);c.hidden=!n}
const heart=`<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/></svg>`;
let orderKey='';
const getOrderKey=()=>{if(!orderKey){try{orderKey=sessionStorage.getItem('eclat_idem')||''}catch(e){}if(!orderKey){orderKey='idem-'+Date.now()+'-'+Math.random().toString(36).slice(2,10);try{sessionStorage.setItem('eclat_idem',orderKey)}catch(e){}}}return orderKey};
const resetOrderKey=()=>{orderKey='';try{sessionStorage.removeItem('eclat_idem')}catch(e){}};
const saveCart=()=>{resetOrderKey();try{localStorage.setItem(CART,JSON.stringify(cart))}catch(e){};renderCart()};
const product=id=>db().products.find(p=>p.id===id);
const hasOpts=p=>Array.isArray(p.options)&&p.options.length>0;
/* stock for a product, or for one of its options (size / color / length) */
const avail=(p,opt)=>{if(!hasOpts(p))return p.stock;const o=p.options.find(o=>o.name===opt);return o?Math.max(0,+o.stock||0):0};
const pStock=p=>L.optStock(p);
const content=()=>db().settings.content;
const paras=t=>String(t||'').split(/\n\s*\n/).map(x=>`<p>${esc(x.trim()).replace(/\n/g,'<br>')}</p>`).join('');
const linesOf=t=>String(t||'').split('\n').map(x=>x.trim()).filter(Boolean);
let zone='';
function addToCart(id,qty=1,extra,opt){
  if(extra){cart.push(Object.assign({key:L.uid('g'),qty:1},extra));saveCart();toast('Gift card added');openDrawer('cartDrawer');return}
  const p=product(id);if(!p)return toast('Sold out');
  if(hasOpts(p)&&!opt)return toast('Please choose an option');
  const max=avail(p,opt);if(max<=0)return toast('Sold out');
  const key=id+(opt?'|'+opt:'');
  const line=cart.find(l=>l.key===key);
  const want=(line?line.qty:0)+qty;
  if(want>max)return toast('Only '+max+' left');
  line?line.qty=want:cart.push({key,productId:id,option:opt||null,qty});
  saveCart();toast('Added to your bag');openDrawer('cartDrawer');
}
function lines(){
  return cart.map(l=>{
    if(l.gift)return {...l,name:'MONCLLÉRA Gift Card',price:l.amount,pic:giftArt()};
    const p=product(l.productId);if(!p)return null;
    return {...l,name:p.name+(l.option?' — '+l.option:''),price:effPrice(p),pic:img(p),stock:avail(p,l.option)};
  }).filter(Boolean);
}
function totals(){
  const ls=lines(),s=db().settings;
  const subtotal=ls.reduce((a,l)=>a+l.price*l.qty,0);
  let discount=0;
  const promoShort=promo&&promo.minOrder&&subtotal<promo.minOrder?promo.minOrder-subtotal:0;
  if(promo&&!promoShort){discount=promo.type==='percent'?subtotal*promo.value/100:Math.min(promo.value,subtotal)}
  const zones=s.zones||[],z=zones.find(x=>x.name===zone);
  const base=zones.length?(z?+z.fee||0:0):s.shipping;
  const shipping=subtotal===0||subtotal-discount>=s.freeShipping?0:base;
  const codFee=subtotal?+s.codFee||0:0;
  const total=Math.round(subtotal-Math.round(discount)+shipping+codFee);
  const giftUsed=gift?Math.min(+gift.balance||0,total):0;
  return {ls,subtotal,discount:Math.round(discount),shipping,codFee,needZone:zones.length>0&&!z,total,promoShort,giftUsed,due:total-giftUsed};
}
function giftArt(){const c=content();if(c.giftImage)return `<img src="${esc(c.giftImage)}" alt="${esc(c.giftTitle||'MONCLLÉRA Gift Card')}" style="width:100%;height:100%;object-fit:cover;display:block">`;const bg=c.giftColor||'#0B0B0B',fg='#D4B373';return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="MONCLLÉRA Gift Card"><rect width="200" height="200" fill="${esc(bg)}"/><rect x="14" y="14" width="172" height="172" rx="10" fill="none" stroke="#B8955A" stroke-width="1.2" opacity=".75"/><text x="100" y="96" text-anchor="middle" font-family="Cinzel,Didot,serif" font-size="17" letter-spacing="4" fill="${fg}">MONCLLÉRA</text><text x="100" y="120" text-anchor="middle" font-family="sans-serif" font-size="9" letter-spacing="3" fill="${fg}" opacity=".75">GIFT CARD</text></svg>`}
/* animated numbers: the digit rolls up when it grows and down when it shrinks */
function rollNum(el,n){if(!el)return;const old=+el.textContent||0;n=+n;if(old===n&&el.dataset.rolled)return;el.dataset.rolled=1;el.textContent=n;
  el.classList.remove('roll-up','roll-down','pop');void el.offsetWidth;el.classList.add(n>=old?'roll-up':'roll-down');if(n>old)el.classList.add('pop')}
let qtyWas={};
function renderCart(){
  const {ls,subtotal,shipping}=totals();const n=ls.reduce((a,l)=>a+l.qty,0);
  const c=$('#cartCount');c.hidden=!n;rollNum(c,n);setTimeout(()=>{const now={};document.querySelectorAll('#cartBody .qn').forEach(el=>{const k=el.dataset.k,v=+el.textContent;now[k]=v;if(k in qtyWas&&qtyWas[k]!==v){el.classList.add(v>qtyWas[k]?'roll-up':'roll-down')}});qtyWas=now},0);
  $('#cartBody').innerHTML=ls.length?ls.map(l=>`
    <div class="line"><div class="pic">${l.pic}</div>
      <div><h4>${esc(l.name)}</h4><div class="muted" style="font-size:13px">${money(l.price)}${l.gift?' · to '+esc(l.to||'—'):''}</div>
        ${l.gift?'':`<div class="qty" style="margin-top:8px;transform:scale(.85);transform-origin:left"><button data-q="${l.key}" data-d="-1" aria-label="Less">−</button><span class="qn" data-k="${esc(l.key)}">${l.qty}</span><button data-q="${l.key}" data-d="1" aria-label="More">+</button></div>`}</div>
      <div style="text-align:right"><div>${money(l.price*l.qty)}</div><button class="remove" data-rm="${l.key}">Remove</button></div></div>`).join('')
    :`<div class="empty"><p>Your bag is empty.</p><a class="btn ghost" href="#/shop/all" data-close>Shop all</a></div>`;
  const s=db().settings,left=s.freeShipping-subtotal;
  $('#cartFoot').innerHTML=ls.length?`
    <p class="muted" style="font-size:13px;margin:0 0 12px">${left>0?'Add '+money(left)+' for free shipping':'You have free shipping'}</p>
    <div class="sum"><span>Subtotal</span><span>${money(subtotal)}</span></div>
    <a href="#/checkout" class="btn block" style="margin-top:12px" data-close>Checkout</a>`:'';
}
document.addEventListener('click',e=>{
  const q=e.target.closest('[data-q]');
  if(q){const l=cart.find(x=>x.key===q.dataset.q),p=product(l.productId),v=l.qty+ +q.dataset.d,max=p?avail(p,l.option):0;
    if(v<1)cart=cart.filter(x=>x!==l);else if(p&&v>max)toast('Only '+max+' left');else l.qty=v;saveCart();if(location.hash==='#/checkout')route()}
  const rm=e.target.closest('[data-rm]');
  if(rm){cart=cart.filter(x=>x.key!==rm.dataset.rm);saveCart();if(location.hash==='#/checkout')route()}
  const add=e.target.closest('[data-add]');if(add){e.preventDefault();addToCart(add.dataset.add)}
  if(e.target.closest('[data-close]')||e.target.id==='scrim')closeDrawers();
});

/* ---------- drawers / toast ---------- */
function openDrawer(id){closeDrawers();$('#'+id).classList.add('open');$('#scrim').classList.add('open')}
function closeDrawers(){document.querySelectorAll('.drawer,.scrim').forEach(x=>x.classList.remove('open'))}
$('#menuBtn').onclick=()=>openDrawer('menuDrawer');
$('#cartBtn').onclick=()=>openDrawer('cartDrawer');
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),2200)}

/* ---------- navigation ---------- */
function buildChrome(){
  const NAV=[['#/','Home'],['#/sale','Sale'],['#/shop/all','Shop All'],...CATEGORIES.map(c=>['#/shop/'+c.id,esc(c.name)]),['#/new','New Arrivals'],['#/best','Best Sellers'],...(trackOn?[['#/track','Track Order']]:[])];
  $('#mainNav').innerHTML=NAV.filter(x=>x[0]!=='#/track').map(([h,t])=>`<a href="${h}" ${t==='Sale'?'class="sale"':''}>${t}</a>`).join('');
  $('#menuList').innerHTML=NAV.map(([h,t])=>`<a href="${h}" ${t==='Sale'?'class="sale" ':''}data-close><span>${t}</span><span class="arr" aria-hidden="true">→</span></a>`).join('')+
    `<a href="#/gift-card" data-close><span>Gift Card</span><span class="arr" aria-hidden="true">→</span></a><div class="small" style="padding-top:16px"><a href="#/about" data-close>About MONCLLÉRA</a><a href="#/care" data-close>Jewelry Care Guide</a><a href="#/contact" data-close>Contact Us</a>${fbOn?'<a href="#/feedback" data-close>Feedback</a>':''}<a href="#/shipping" data-close>Shipping &amp; Delivery</a><a href="#/returns" data-close>Returns &amp; Refunds</a><a href="#/terms" data-close>Terms of Sale</a><a href="#/privacy" data-close>Privacy Policy</a></div>`;
  const c=content(),s=db().settings;
  $('#announce').textContent=s.announcement;
  const ff=$('#fbFoot');if(ff)ff.hidden=!fbOn;const tf=$('#trkFoot');if(tf)tf.hidden=!trackOn;const tb=$('#trkBtn');if(tb)tb.hidden=!trackOn;
  const bi=$('#bizInfo'),bp=[c.bizName,c.bizAddress,c.bizReg&&('Reg. no. '+c.bizReg),c.bizVat&&('VAT no. '+c.bizVat)].filter(Boolean);if(bi){bi.textContent=bp.join(' · ');bi.hidden=!bp.length}
  $('#footText').textContent=c.footerText||'';$('#footText').hidden=!c.footerText;
  $('#follow').innerHTML='<h4>Follow</h4>'+(socials().map(([n,u])=>`<a href="${esc(u)}" target="_blank" rel="noopener">${n}</a>`).join('')||'<a href="#/contact">Contact us</a>');
}
const handleUrl=(v,base)=>!v?'':/^https?:/.test(v)?v:base+v.replace(/^@/,'');
function socials(){const c=content(),s=db().settings;return [['Instagram',handleUrl(c.instagram,'https://instagram.com/')],['TikTok',handleUrl(c.tiktok,'https://tiktok.com/@')],['WhatsApp',s.whatsapp?'https://wa.me/'+s.whatsapp:'']].filter(x=>x[1])}
$('#yr').textContent=new Date().getFullYear();
$('#newsForm').onsubmit=async e=>{e.preventDefault();const f=e.target;
  try{await L.subscribe(f[0].value.trim());f.reset();toast('Welcome to the MONCLLÉRA circle')}catch(err){toast('Could not sign up — please try again')}};

/* ---------- pieces ---------- */
const visible=()=>db().products.filter(p=>!p.hidden);
/* category showcase: big banner + subcategory menu + up to 8 pieces (alternates sides).
   Hover / focus / tap a subcategory -> banner image cross-fades to that subcategory and the grid filters to it.
   Subcategories: k.subs from Settings, else CAT_SUBS below. Each: {name, q (words matched in product names, | = or), img} */
const CAT_FEATURE={rings:'assets/img/rings',bracelets:'assets/img/bracelets',necklaces:'assets/img/necklaces'};
const CAT_SUBS={
  rings:[{name:'Solitaire',q:'Solitaire',img:'assets/img/rings-solitaire'},{name:'Halo',q:'Halo',img:'assets/img/rings-halo'},{name:'Bridal sets',q:'Bridal',img:'assets/img/rings-bridal'},{name:'Eternity bands',q:'Eternity|Band',img:'assets/img/rings-eternity'}],
  bracelets:[{name:'Tennis',q:'Tennis',img:'assets/img/bracelets-tennis'},{name:'Bangles',q:'Bangle',img:'assets/img/bracelets-bangles'},{name:'Link & station',q:'Link|Station',img:'assets/img/bracelets-link'}],
  necklaces:[{name:'Pendants',q:'Pendant',img:'assets/img/necklaces-pendants'},{name:'Tennis necklaces',q:'Tennis Necklace',img:'assets/img/necklaces-tennis'},{name:'Solitaire',q:'Solitaire',img:'assets/img/necklaces-solitaire'}]};
const subsOf=k=>(Array.isArray(k.subs)&&k.subs.length?k.subs:CAT_SUBS[k.id])||[];
const subMatch=(p,q)=>!q||String(q).split('|').some(w=>p.name.toLowerCase().includes(w.trim().toLowerCase()));
function cfItems(k,q){return visible().filter(p=>p.category===k.id&&subMatch(p,q)).slice(0,8)}
function catFeature(k,i){
  const items=cfItems(k);const pic=k.feature||CAT_FEATURE[k.id]||k.image;
  if(!items.length||!pic)return '';
  const subs=subsOf(k).filter(sb=>cfItems(k,sb.q).length);
  const lc=k.name.toLowerCase();
  return `<section class="catfeat${i%2?' flip':''}" data-cf="${esc(k.id)}">
    <div class="cf-hero">${rImg(pic,'(min-width:960px) 40vw, 100vw',`class="cf-img on" alt="${esc(k.name)}" loading="lazy" decoding="async"`)}<img class="cf-img" alt="" aria-hidden="true" decoding="async">
      <div class="cf-pv" aria-hidden="true"></div><div class="cf-cap"><h2>${esc(k.name)}</h2>
        ${subs.length?`<ul class="cf-subs" role="list"><li><button type="button" class="on" data-sub="" data-cat="${esc(k.id)}" data-img="${esc(pic)}" aria-pressed="true">All ${esc(lc)}</button></li>${subs.map(sb=>`<li><button type="button" data-sub="${esc(sb.q)}" data-cat="${esc(k.id)}" data-img="${esc(sb.img||pic)}" aria-pressed="false">${esc(sb.name)}</button></li>`).join('')}</ul>`:''}
        </div></div>
    <div class="cf-grid" aria-live="polite">${items.map(card).join('')}</div></section>`}
/* banner swap: cross-fade between two stacked images so there is never a blank frame */
function cfShow(btn,commit){
  const sec=btn.closest('.catfeat');if(!sec)return;const k=CATEGORIES.find(c=>c.id===btn.dataset.cat);if(!k)return;
  const url=btn.dataset.img,[a,b]=sec.querySelectorAll('.cf-img'),cur=a.classList.contains('on')?a:b,nxt=cur===a?b:a;
  if(cur.dataset.u!==url&&!(cur.classList.contains('on')&&cur.getAttribute('src')===rSrc(url))){nxt.dataset.u=url;nxt.onload=()=>{nxt.classList.add('on');cur.classList.remove('on')};nxt.sizes='(min-width:960px) 40vw, 100vw';nxt.srcset=rSet(url);nxt.src=rSrc(url);if(nxt.complete&&nxt.naturalWidth)nxt.onload()}
  if(!commit)return;
  sec.querySelectorAll('[data-sub]').forEach(x=>{const on=x===btn;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on)});
  const q=btn.dataset.sub;sec.querySelector('.cf-grid').innerHTML=cfItems(k,q).map(card).join('');
  sec.dataset.sel=q;cfPreview(sec,null)}
function cfRestore(sec){const sel=sec.querySelector('[data-sub].on');if(sel)cfShow(sel,false)}
document.addEventListener('mouseover',e=>{const b=e.target.closest('.cf-subs [data-sub]');if(b&&matchMedia('(hover:hover)').matches)cfShow(b,true)});
document.addEventListener('focusin',e=>{const b=e.target.closest('.cf-subs [data-sub]');if(b)cfShow(b,true)});
document.addEventListener('click',e=>{const b=e.target.closest('.cf-subs [data-sub]');if(b)cfShow(b,true)});
function card(p){
  const sale=p.salePrice&&p.salePrice<p.price;
  const tag=pStock(p)<=0?'<span class="tag">Sold out</span>':sale?'<span class="tag sale">Sale</span>':p.isNew?'<span class="tag">New</span>':p.best?'<span class="tag">Best seller</span>':'';
  return `<article class="card" data-pid="${p.id}"><div class="thumb"><a href="#/product/${p.id}">${img(p)}</a>${tag}<button class="wish ${isWish(p.id)?'on':''}" data-wish="${p.id}" aria-label="Save ${esc(p.name)}" aria-pressed="${isWish(p.id)}">${heart}</button></div>
    <a href="#/product/${p.id}"><h3>${esc(p.name)}</h3></a>
    <div class="price">${sale?`<span class="now">${money(p.salePrice)}</span><s>${money(p.price)}</s>`:money(p.price)}</div></article>`;
}
const grid=list=>list.length?`<div class="grid">${list.map(card).join('')}</div>`:`<div class="empty">No pieces here yet.</div>`;

/* ---------- pages ---------- */
function home(){
  const best=visible().filter(p=>p.best).slice(0,4),neu=visible().filter(p=>p.isNew).slice(0,4),c=content();
  return `
  <section class="hero">
    ${heroSlides(c)}
    <div class="hero-text">
      ${c.heroEyebrow?`<span class="eyebrow">${esc(c.heroEyebrow)}</span>`:''}
      <h1>${esc(c.heroTitle)}</h1>
      <p class="muted" style="max-width:420px">${esc(c.heroText)}</p>
      <div class="hero-cta"><a class="btn" href="#/shop/all">Shop the collection <span class="arr" aria-hidden="true">→</span></a><a class="link-quiet" href="#/new">New arrivals</a></div>
    </div>
  </section>
  ${linesOf(c.promises).length?`<div class="promises">
    ${linesOf(c.promises).map(l=>{const [a,b]=l.split('|');return `<div><strong>${esc(a)}</strong><span>${esc(b||'')}</span></div>`}).join('')}
  </div>`:''}
  <section class="block wrap">
    <div class="sec-head"><div><span class="eyebrow">Shop by category</span><h2>Find your piece</h2></div><a class="link" href="#/shop/all">Shop all</a></div>
    <div class="cats">${CATEGORIES.map((k,i)=>`<a class="cat" href="#/shop/${esc(k.id)}"><div class="art">${(k.image||CAT_PHOTO[k.id])?rImg(k.image||CAT_PHOTO[k.id],'(min-width:800px) 33vw, 50vw','alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover"'):art(k.id,i)}</div><span>${esc(k.name)}</span></a>`).join('')}
      <a class="cat" href="#/gift-card"><div class="art">${giftArt()}</div><span>Gift Card</span></a></div>
  </section>
  ${CATEGORIES.map(catFeature).join('')}
  <section class="block wrap" style="padding-top:0">
    <div class="sec-head"><div><span class="eyebrow">Loved most</span><h2>Best sellers</h2></div><a class="link" href="#/best">View all</a></div>${grid(best)}
  </section>
  <section class="block" style="background:var(--pearl)"><div class="wrap split">
    <div class="art-box" style="background:var(--rose);display:flex;align-items:center;justify-content:center;overflow:hidden">${(c.storyImage||'assets/img/rings-bridal')?`<img src="${esc(rSrc(c.storyImage||'assets/img/rings-bridal'))}" srcset="${rSet(c.storyImage||'assets/img/rings-bridal')}" sizes="(min-width:800px) 50vw, 100vw" alt="" style="width:100%;height:100%;object-fit:cover">`:`<svg viewBox="0 0 200 250" width="70%"><path d="M50 40 Q100 170 150 40" fill="none" stroke="#FAF6F0" stroke-width="2"/><circle cx="100" cy="128" r="12" fill="#B8955A"/></svg>`}</div>
    <div>${c.storyEyebrow?`<span class="eyebrow">${esc(c.storyEyebrow)}</span>`:''}<h2 style="font-size:36px;line-height:42px;margin:12px 0">${esc(c.storyTitle)}</h2>
      <div class="muted">${paras(c.storyText)}</div>
      <a class="btn ghost" href="#/about" style="margin-top:12px">Our story</a></div>
  </div></section>
  <section class="block wrap">
    <div class="sec-head"><div><span class="eyebrow">Just in</span><h2>New arrivals</h2></div><a class="link" href="#/new">View all</a></div>${grid(neu)}
  </section>
  <section class="block wrap" id="fbHome">${fbHomeHtml()}</section>`;
}
function norm(t){return String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')}
function searchPage(q){q=decodeURIComponent(q||'');const words=norm(q).split(/\s+/).filter(Boolean);
  const hits=words.length?visible().filter(p=>{const cat=CATEGORIES.find(c=>c.id===p.category),hay=norm([p.name,p.description,cat&&cat.name,(p.options||[]).map(o=>o.name).join(' ')].join(' '));return words.every(w=>hay.includes(w))}):[];
  return `<div class="wrap"><div class="page-head"><span class="eyebrow">${t('Search')}</span><h1>${t('Find a piece')}</h1></div>
    <form id="searchForm" class="searchbar" role="search"><input type="search" name="q" value="${esc(q)}" placeholder="${t('Rings, gold, necklace…')}" aria-label="${t('Search')}" autocomplete="off" enterkeyhint="search"><button class="btn">${t('Search')}</button></form>
    ${words.length?`<p class="muted" style="margin:16px 0">${hits.length} ${t('results for')} “${esc(q)}”</p>${hits.length?grid(hits):`<div class="empty">${t('Nothing matches. Try another word.')} <a class="link" href="#/shop/all">${t('Browse everything')}</a></div>`}`:
      `<div class="chips" style="margin-top:16px">${CATEGORIES.map(c=>`<a class="chip" href="#/shop/${esc(c.id)}">${esc(c.name)}</a>`).join('')}</div>`}<div style="height:96px"></div></div>`}
function wishPage(){const list=wish.map(product).filter(p=>p&&!p.hidden);
  return `<div class="wrap"><div class="page-head"><span class="eyebrow">${t('Saved for later')}</span><h1>${t('Your wishlist')}</h1></div>${list.length?grid(list):`<div class="empty"><p>${t('Tap the ♡ on any piece to save it here.')}</p><a class="btn" href="#/shop/all">${t('Shop all')}</a></div>`}<div style="height:96px"></div></div>`}
let sortBy='featured';
function listing(title,eyebrow,list,activeCat){
  const sorted=[...list].sort((a,b)=>sortBy==='low'?effPrice(a)-effPrice(b):sortBy==='high'?effPrice(b)-effPrice(a):sortBy==='new'?b.created-a.created:(b.best-a.best));
  return `<div class="wrap"><div class="page-head"><span class="eyebrow">${eyebrow}</span><h1>${title}</h1></div>
    ${activeCat!==undefined?`<div class="chips">${[['all','All'],...CATEGORIES.map(c=>[c.id,esc(c.name)])].map(([id,n])=>`<a class="chip ${id===activeCat?'on':''}" href="#/shop/${id}">${n}</a>`).join('')}</div>`:''}
    <div class="toolbar"><span class="muted">${list.length} pieces</span>
      <label>Sort <select class="plain" id="sort">${[['featured','Featured'],['new','Newest'],['low','Price: low to high'],['high','Price: high to low']].map(([v,t])=>`<option value="${v}" ${v===sortBy?'selected':''}>${t}</option>`).join('')}</select></label></div>
    ${grid(sorted)}<div style="height:96px"></div></div>`;
}
function pdp(id){
  const p=product(id);if(!p||p.hidden)return `<div class="wrap empty"><p>This piece isn't available.</p><a class="btn" href="#/shop/all">Shop all</a></div>`;
  const sale=p.salePrice&&p.salePrice<p.price,n=Math.max(p.images.length,1);
  const cat=CATEGORIES.find(c=>c.id===p.category);
  const related=visible().filter(x=>x.category===p.category&&x.id!==p.id).slice(0,4);
  return `<div class="wrap"><div class="pdp">
    <div class="gallery"><div class="main" id="mainImg" role="button" tabindex="0" aria-label="Zoom photo">${img(p)}${p.images.length?'<span class="zoomhint">⤢</span>':''}</div>
      ${n>1?`<div class="thumbs">${p.images.map((s,i)=>`<button data-i="${i}" class="${i?'':'on'}"><img src="${s}" alt=""></button>`).join('')}</div>`:''}</div>
    <div>
      <a class="eyebrow" href="#/shop/${p.category}">${cat?cat.name:''}</a>
      <h1>${esc(p.name)}</h1>
      <div class="price">${sale?`<span class="now">${money(p.salePrice)}</span><s>${money(p.price)}</s>`:money(p.price)}</div>
      <p class="vat-note">Price includes VAT</p><p class="muted">${esc(p.description)}</p>
      ${hasOpts(p)?`<div style="margin-top:16px"><span class="muted" style="font-size:13px">${esc(p.optionLabel||'Choose')}</span><div class="chips" id="opts" style="margin:6px 0 0">${p.options.map(o=>`<button type="button" class="chip" data-opt="${esc(o.name)}" ${+o.stock>0?'':'disabled style="opacity:.4;text-decoration:line-through"'}>${esc(o.name)}</button>`).join('')}</div></div>`:''}
      <div class="stock" id="stockLine">${stockText(hasOpts(p)?null:p.stock,hasOpts(p)&&pStock(p)>0)}</div>
      <div class="sticky-buy" style="margin-top:20px">
        <div class="qty"><button id="qm" aria-label="Less">−</button><span id="qv">1</span><button id="qp" aria-label="More">+</button></div>
        <button class="btn ghost" style="flex:1" id="addBtn" ${pStock(p)<=0?'disabled':''}>${pStock(p)<=0?'Sold out':'Add to bag'}</button>
      </div>
      <button class="btn block buy-now" id="buyBtn" ${pStock(p)<=0?'disabled':''}>Buy now</button>
      <div class="row-actions"><button type="button" class="ghost fav-btn ${isWish(p.id)?'on':''}" data-wish="${p.id}" aria-pressed="${isWish(p.id)}">${heart}<span>${isWish(p.id)?'In favorites':'Add to favorites'}</span></button><button type="button" class="ghost" id="shareBtn"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5M5 14v6h14v-6"/></svg><span>${t('Share')}</span></button>${db().settings.whatsapp?`<a class="ghost" target="_blank" rel="noopener" href="https://wa.me/${esc(db().settings.whatsapp)}?text=${encodeURIComponent('Hi MONCLLÉRA! I’d love to know more about this piece: '+p.name+' '+location.href+' Could you help me, please?')}"><svg viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1112 20a8 8 0 01-4-1z"/></svg><span>${t('Ask us')}</span></a>`:''}</div>
      <ul class="feats">${linesOf(content().productFeatures).map(l=>`<li>${esc(l)}</li>`).join('')}<li><span>See the <a class="link" href="#/care">Jewelry Care Guide</a></span></li></ul>
    </div></div>
    ${related.length?`<section style="padding-bottom:96px"><div class="sec-head"><h2>You may also love</h2></div>${grid(related)}</section>`:''}</div>`;
}
function stockText(n,choose){
  if(n==null)return choose?'<span class="muted">Choose an option</span>':'<span style="color:var(--danger)">Sold out</span>';
  return `<span style="color:var(${n<=0?'--danger':n<=5?'--warning':'--success'})">${n<=0?'Sold out':n<=5?'Only '+n+' left':'In stock'}</span>`}
function checkout(){
  const t=totals();
  if(!t.ls.length)return `<div class="wrap empty"><h1 style="font-size:34px;color:var(--ink)">Your bag is empty</h1><p>Find something you'll love.</p><a class="btn" href="#/shop/all">Shop all</a></div>`;
  return `<div class="wrap narrow"><div class="page-head"><span class="eyebrow">Secure checkout</span><h1>Checkout</h1></div>
   <div class="split" style="align-items:start;padding-bottom:96px">
    <form id="coForm">
      <h3 style="font-size:22px;margin-bottom:16px">Contact</h3>
      <div class="field"><label for="f-name">Full name</label><input id="f-name" name="name" required autocomplete="name"></div>
      <div class="two"><div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" required autocomplete="email"></div>
      <div class="field"><label for="f-phone">Phone</label><input id="f-phone" name="phone" type="tel" required autocomplete="tel" placeholder="70 123 456"></div></div>
      <h3 style="font-size:22px;margin:8px 0 16px">Delivery</h3>
      <div class="field"><label for="f-addr">Address</label><input id="f-addr" name="address" required autocomplete="street-address"></div>
      <div class="two"><div class="field"><label for="f-city">City</label><input id="f-city" name="city" required></div>
      <div class="field"><label for="f-zip">Postal code</label><input id="f-zip" name="zip"></div></div>
      ${(db().settings.zones||[]).length?`<div class="field"><label for="f-zone">Delivery area</label><select id="f-zone" name="zone" required><option value="">Choose your area</option>${db().settings.zones.map(z=>`<option value="${esc(z.name)}" ${z.name===zone?'selected':''}>${esc(z.name)} — ${+z.fee?money(z.fee):'Free'}</option>`).join('')}</select></div>`:''}
      <h3 style="font-size:22px;margin:8px 0 12px">Payment</h3>
      <label class="note" style="display:flex;gap:12px;align-items:center;border:1px solid var(--sage-deep);color:var(--ink)"><input type="radio" checked name="pay" value="cod"> <span><strong>Cash on delivery</strong><br><span class="muted">Pay when your order arrives. We'll call you to confirm.</span></span></label>
      <button class="btn block" style="margin-top:16px">Place order · ${money(t.due)}</button>
      <p class="muted agree">By placing your order you agree to our <a class="link" href="#/terms">Terms of Sale</a>, <a class="link" href="#/shipping">Shipping &amp; Delivery</a> and <a class="link" href="#/returns">Returns &amp; Refunds</a>.</p>
    </form>
    <div style="background:var(--pearl);padding:20px;border-radius:4px">
      ${t.ls.map(l=>`<div class="line" style="grid-template-columns:56px 1fr auto"><div class="pic" style="width:56px;height:56px">${l.pic}</div><div><h4>${esc(l.name)}</h4><span class="muted" style="font-size:13px">Qty ${l.qty}</span></div><div>${money(l.price*l.qty)}</div></div>`).join('')}
      <form id="promoForm" style="display:flex;gap:8px;margin:16px 0"><input class="field" style="flex:1;margin:0;min-height:44px;padding:0 12px;border:1px solid var(--hairline);border-radius:2px" placeholder="Discount code" value="${promo?promo.code:''}" aria-label="Discount code"><button class="btn ghost" style="padding:0 16px">Apply</button></form>
      <div class="sum"><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
      ${t.discount?`<div class="sum" style="color:var(--rose-deep)"><span>Discount (${promo.code})</span><span>−${money(t.discount)}</span></div>`:''}
      ${t.promoShort?`<p class="muted" style="font-size:13px;margin:4px 0">Add ${money(t.promoShort)} more to use ${esc(promo.code)}.</p>`:''}
      <div class="sum"><span>Shipping${zone?' ('+esc(zone)+')':''}</span><span>${t.needZone&&t.subtotal-t.discount<db().settings.freeShipping?'Choose area':t.shipping?money(t.shipping):'Free'}</span></div>
      ${t.codFee?`<div class="sum"><span>Cash on delivery fee</span><span>${money(t.codFee)}</span></div>`:''}
      <div class="sum total"><span>Total</span><span>${money(t.total)}</span></div>
      ${content().priceNote?`<p class="muted agree">${esc(content().priceNote)}</p>`:''}
      ${t.giftUsed?`<div class="sum" style="color:var(--rose-deep)"><span>Gift card ${esc(gift.code)}</span><span>−${money(t.giftUsed)}</span></div><div class="sum total"><span>To pay on delivery</span><span>${money(t.due)}</span></div>`:''}
      <form id="giftForm" style="display:flex;gap:8px;margin:16px 0 0"><input class="field" style="flex:1;margin:0;min-height:44px;padding:0 12px;border:1px solid var(--hairline);border-radius:2px" placeholder="Gift card code" value="${gift?esc(gift.code):''}" aria-label="Gift card code"><button class="btn ghost" style="padding:0 16px">${gift?'Remove':'Apply'}</button></form>
    </div></div></div>`;
}
let lastOrder=null;
/* WhatsApp invoice: the customer sends their order to the store's WhatsApp number (Settings → WhatsApp number). */
function waLink(o,t,fd){
  const num=String(db().settings.whatsapp||'').replace(/\D/g,'');if(!num)return '';
  const L=[`*MONCLLÉRA — Order ${o.id}*`,'',
    ...t.ls.map(l=>`• ${l.name} × ${l.qty} — ${money(l.price*l.qty)}`),'',
    `Subtotal: ${money(t.subtotal)}`,
    t.discount?`Discount${promo?' ('+promo.code+')':''}: −${money(t.discount)}`:null,
    `Shipping${fd.zone?' ('+fd.zone+')':''}: ${t.shipping?money(t.shipping):'Free'}`,
    t.codFee?`Cash on delivery fee: ${money(t.codFee)}`:null,
    t.giftUsed?`Gift card: −${money(t.giftUsed)}`:null,
    `*To pay: ${money(o.due!=null?o.due:o.total)}* (cash on delivery)`,'',
    '*Delivery details*',`Name: ${fd.name}`,`Phone: ${fd.phone}`,`Email: ${fd.email}`,
    `Address: ${[fd.address,fd.city,fd.zip].filter(Boolean).join(', ')}`];
  return 'https://wa.me/'+num+'?text='+encodeURIComponent(L.filter(x=>x!=null).join('\n'));
}
async function placeOrder(f){
  const t=totals(),fd=Object.fromEntries(new FormData(f)),btn=f.querySelector('button');
  btn.disabled=true;btn.textContent='Placing order…';
  try{
    const items=t.ls.map(l=>l.gift?{gift:true,amount:l.amount,to:l.to,from:l.from,toEmail:l.toEmail,message:l.message}:{productId:l.productId,option:l.option||null,qty:l.qty});
    const extra={idempotencyKey:getOrderKey(),...(gift?{giftCode:gift.code}:{})};
    lastOrder=await L.placeOrder(items,{name:fd.name,email:fd.email,phone:fd.phone,address:fd.address,city:fd.city,zip:fd.zip,zone:fd.zone||''},promo&&!t.promoShort&&promo.code,'online',extra);
    lastOrder.wa=waLink(lastOrder,t,fd);
    cart=[];promo=null;gift=null;saveCart();L.loadStore().catch(()=>{});location.hash='#/order/'+lastOrder.id;
    if(lastOrder.wa)location.href=lastOrder.wa;
  }catch(e){toast(e.message||'Could not place order');btn.disabled=false;btn.textContent='Place order';await L.loadStore();renderCart()}
}
function giftCard(){
  const c=content();
  const parsed=String(c.giftAmounts||'25, 50, 75, 100').split(',').map(x=>+x.trim()).filter(x=>x>0);
  const amts=parsed.length?parsed:[25,50,75,100];
  const defAmt=amts.includes(50)?50:amts[0];
  const bg=c.giftColor||'#0B0B0B',fg='#D4B373';
  const cardVis=c.giftImage
    ?`<div class="gift-visual" style="position:relative;padding:0;overflow:hidden;background:var(--pearl)"><img src="${esc(c.giftImage)}" alt="${esc(c.giftTitle||'Gift Card')}" style="width:100%;height:100%;object-fit:cover;display:block"><div id="gcShow" style="position:absolute;left:12px;bottom:12px;font-family:var(--display);font-size:20px;line-height:1;background:rgba(250,246,240,.92);color:var(--ink);padding:5px 12px;border-radius:999px">${money(defAmt)}</div></div>`
    :`<div class="gift-visual" style="background:${esc(bg)};color:${fg};justify-content:flex-end"><div style="font-family:var(--display);font-size:32px" id="gcShow">${money(defAmt)}</div></div>`;
  return `<div class="wrap"><div class="page-head"><span class="eyebrow">${esc(c.giftEyebrow||'The perfect gift')}</span><h1>${esc(c.giftTitle||'MONCLLÉRA Gift Card')}</h1><p class="muted">${esc(c.giftSubtitle||'Let them choose their own special touch.')}</p></div>
   <div class="split" style="align-items:start;padding-bottom:96px">
    ${cardVis}
    <form id="gcForm">
      <span class="muted" style="font-size:13px">Amount</span>
      <div class="gc-amounts">${amts.map(a=>`<button type="button" class="chip ${a===defAmt?'on':''}" style="justify-content:center" data-amt="${a}">${money(a)}</button>`).join('')}</div>
      <div class="two"><div class="field"><label for="g-to">To</label><input id="g-to" name="to" required></div><div class="field"><label for="g-from">From</label><input id="g-from" name="from" required></div></div>
      <div class="field"><label for="g-msg">Message for the card (optional)</label><textarea id="g-msg" name="message" rows="3"></textarea></div>
      <button class="btn block">Add gift card to bag</button>
      <p class="muted" style="font-size:13px">${esc(c.giftNote||'A real MONCLLÉRA gift card, beautifully packed, delivered with your order like any piece. Valid for one year from the purchase date.')}</p>
    </form></div></div>`;
}
const about=()=>`<div class="wrap"><div class="page-head"><span class="eyebrow">Our story</span><h1>About MONCLLÉRA</h1></div>
  <div class="split" style="padding-bottom:64px"><div class="art-box" style="background:var(--sage);display:flex;align-items:center;justify-content:center;overflow:hidden">${content().aboutImage?`<img src="${esc(content().aboutImage)}" alt="" style="width:100%;height:100%;object-fit:cover">`:`<svg viewBox="0 0 200 250" width="70%"><circle cx="82" cy="125" r="44" fill="none" stroke="#FAF6F0" stroke-width="2"/><circle cx="118" cy="125" r="44" fill="none" stroke="#B8955A" stroke-width="3"/></svg>`}</div>
  <div><h2 style="font-size:34px;line-height:40px;margin-bottom:12px">${esc(content().aboutTitle)}</h2>${paras(content().aboutText)}</div></div>
  <div class="values" style="padding-bottom:96px">
   <div><strong>Femininity</strong><span class="muted">Soft, graceful designs.</span></div><div><strong>Confidence</strong><span class="muted">Pieces that make you stand taller.</span></div>
   <div><strong>Elegance</strong><span class="muted">Luxury that feels effortless.</span></div><div><strong>Quality</strong><span class="muted">Premium moissanite, lifetime brilliance.</span></div></div></div>`;
const care=()=>`<div class="wrap"><div class="page-head"><span class="eyebrow">Keep it beautiful</span><h1>Jewelry Care Guide</h1><p class="muted">Moissanite keeps its brilliance for life. A little care keeps the metal and settings shining for years.</p></div>
  <div class="care narrow" style="padding-bottom:96px">
   <div><h3 style="font-size:22px">Shower-friendly, not swim-ready</h3><p class="muted">Enjoy your pieces while showering, but remove them before swimming in the sea or chlorinated pools. Always rinse with fresh water and pat dry after exposure to water.</p></div>
   <div><h3 style="font-size:22px">Last on, first off</h3><p class="muted">Put jewelry on after perfume, lotion and hairspray have dried. Chemicals can affect the finish over time.</p></div>
   <div><h3 style="font-size:22px">Clean gently</h3><p class="muted">Wipe with a soft, lint-free cloth. For a deeper clean, use mild soap and warm water. Avoid abrasive polish or brushes.</p></div>
   <div><h3 style="font-size:22px">Store separately</h3><p class="muted">Keep each piece in its MONCLLÉRA pouch to prevent chains from tangling and surfaces from scratching.</p></div>
   <div><h3 style="font-size:22px">Avoid harsh contact</h3><p class="muted">Remove your pieces before heavy workouts, household cleaning, or activities that could cause knocks or bending.</p></div>
   <div><h3 style="font-size:22px">Need help?</h3><p class="muted">Questions about your piece or our color guarantee? <a class="link" href="#/contact">Contact us</a>.</p></div></div></div>`;
const contact=()=>`<div class="wrap"><div class="page-head"><span class="eyebrow">We'd love to hear from you</span><h1>Contact Us</h1></div>
  <div class="split" style="align-items:start;padding-bottom:96px">
   <div>${content().email?`<p><strong>Email</strong><br><a class="muted" href="mailto:${esc(content().email)}">${esc(content().email)}</a></p>`:''}${db().settings.whatsapp?`<p><strong>WhatsApp</strong><br><a class="muted" href="https://wa.me/${esc(db().settings.whatsapp)}" target="_blank" rel="noopener">+${esc(db().settings.whatsapp)}</a></p>`:''}
    ${socials().filter(x=>x[0]!=='WhatsApp').map(([n,u])=>`<p><strong>${n}</strong><br><a class="muted" href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/,''))}</a></p>`).join('')}<p class="muted">${esc(content().contactNote)}</p></div>
   <form id="ctForm"><div class="field"><label for="c-n">Name</label><input id="c-n" name="name" required></div>
    <div class="field"><label for="c-e">Email</label><input id="c-e" name="email" type="email" required></div>
    <div class="field"><label for="c-o">Order number (optional)</label><input id="c-o" name="order"></div>
    <div class="field"><label for="c-m">Message</label><textarea id="c-m" name="message" rows="5" required></textarea></div>
    <button class="btn block">Send message</button></form></div></div>`;
/* privacy page: text is edited in the back office (Storefront → Privacy policy); a short line = heading */
/* ---------- policy pages: Returns, Shipping, Terms, Privacy. Text is edited in the back office; a blank line starts a new section ---------- */
const PRIVACY_PLUS=[["Your device", "Your shopping bag, wishlist and language choice are saved in your browser, on your own device, so the website can remember them. We do not use advertising or tracking cookies."], ["Feedback", "If you send feedback, your name, rating and message are shown on this website once we approve them. Please do not write personal contact details in your message."], ["Where your data is stored", "Your order details are stored with our database provider, Supabase, on secure servers that may be outside Israel. We only share what is needed to run the shop and deliver your order."]];
const policyBlocks=txt=>String(txt||'').split(/\n\s*\n/).map(b=>b.trim()).filter(Boolean);
/* policy pages open in Hebrew by default; the switch on the page changes it (stored on this device) */
const polHe=()=>{try{return localStorage.getItem('eclat_pol')!=='en'}catch(e){return true}};
const polSwitch=()=>`<div class="pol-lang" role="group" aria-label="Language"><button type="button" data-pl="he" class="${polHe()?'on':''}" lang="he">עברית</button><button type="button" data-pl="en" class="${polHe()?'':'on'}">English</button></div>`;
function policyHtml(eyebrow,title,blocks){const wa=db().settings.whatsapp;const he=polHe();
  return `<div class="wrap narrow"${he?' dir="rtl" lang="he"':''}>${polSwitch()}<div class="page-head"><span class="eyebrow">${esc(eyebrow)}</span><h1>${esc(title)}</h1></div>
   <div style="padding-bottom:96px">${blocks.map(b=>{const [first,...rest]=b.split('\n');return rest.length&&first.length<60?`<h3 style="font-size:22px;margin:24px 0 8px">${esc(first)}</h3><p class="muted">${esc(rest.join(' '))}</p>`:`<p class="muted">${esc(b).replace(/\n/g,'<br>')}</p>`}).join('')}
   ${wa?`<p><a class="btn ghost" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">Message us on WhatsApp</a></p>`:''}</div></div>`}
function privacy(){const c=content();if(polHe()&&window.ECLAT_HE)return policyHtml(ECLAT_HE.privacy.eyebrow,ECLAT_HE.privacy.title,policyBlocks(ECLAT_HE.privacy.text));const blocks=policyBlocks(c.privacyText),have=blocks.map(b=>b.split('\n')[0].trim().toLowerCase());
  PRIVACY_PLUS.forEach(([h,p])=>{if(!have.includes(h.toLowerCase()))blocks.push(h+'\n'+p)});
  return policyHtml('Your data',c.privacyTitle||'Privacy Policy',blocks)}
function policyPage(kind){const c=content();const HEK={returns:"returns",shipping:"shipping",terms:"terms",accessibility:"accessibility"}[kind];if(polHe()&&window.ECLAT_HE&&ECLAT_HE[HEK])return policyHtml(ECLAT_HE[HEK].eyebrow,ECLAT_HE[HEK].title,policyBlocks(ECLAT_HE[HEK].text));const M={returns:['Peace of mind','returnsTitle','returnsText','Returns & Refunds'],shipping:['Delivery','shippingTitle','shippingText','Shipping & Delivery'],terms:['The small print','termsTitle','termsText','Terms of Sale'],accessibility:['Accessibility','accessibilityTitle','accessibilityText','Accessibility Statement']}[kind];
  return policyHtml(M[0],c[M[1]]||M[3],policyBlocks(c[M[2]]))}
function orderDone(id){const o=lastOrder&&lastOrder.id===id?lastOrder:null;
  return `<div class="wrap narrow empty"><span class="eyebrow">Thank you</span><h1 style="font-size:40px;color:var(--ink);margin:12px 0">Your order is placed</h1>
  <p>Order <strong>${esc(id)}</strong>${o?' · '+money(o.due!=null?o.due:o.total)+' to pay':''}${o&&o.giftUsed?' (gift card used: '+money(o.giftUsed)+', '+money(o.giftBalance||0)+' left on the card)':''}. Pay in cash when it arrives — we'll call you shortly to confirm.</p>${o&&o.wa?`<p><a class="btn" href="${o.wa}" target="_blank" rel="noopener">Send order on WhatsApp</a></p>`:''}${trackOn?`<p><a class="btn" href="#/track/${esc(id)}">${t('Track my order')}</a></p>`:''}<a class="btn ghost" href="#/shop/all">Continue shopping</a></div>`}

/* ---------- campaign banner (managed in admin → Campaigns): first live one wins ---------- */
const BSTYLES={pink:['#A9466B','#fff'],mint:['#C9DCC6','#2E2A26'],blush:['#E9C1BA','#2E2A26'],dark:['#2E2A26','#FAF6F0']};
function campaignBanner(isHome){const t=L.today();
  const c=(db().settings.campaigns||[]).find(c=>c.active&&(!c.starts||c.starts<=t)&&(!c.ends||c.ends>=t)&&(isHome||c.where==='all'));if(!c)return '';
  const [bg,fg]=BSTYLES[c.style]||BSTYLES.pink,safe=/^#\//.test(c.link||'')?c.link:'';
  return `<section class="camp" style="background:${bg};color:${fg}"><div class="wrap" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding-top:18px;padding-bottom:18px">
    ${c.image?`<img src="${esc(c.image)}" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:4px">`:''}
    <div style="flex:1;min-width:200px"><div style="font-family:var(--display);font-size:clamp(20px,4vw,28px);line-height:1.2">${esc(c.title)}</div>${c.text?`<div style="font-size:14px;opacity:.92;margin-top:4px">${esc(c.text)}</div>`:''}</div>
    ${safe&&c.button?`<a href="${esc(safe)}" style="border:1px solid ${fg};color:${fg};padding:12px 20px;border-radius:999px;font:500 12px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase;white-space:nowrap">${esc(c.button)}</a>`:''}</div></section>`}

/* ---------- swipe, zoom, WhatsApp button ---------- */
function swipe(el,cb){let x0=null,y0=0;el.addEventListener('touchstart',e=>{x0=e.touches[0].clientX;y0=e.touches[0].clientY},{passive:true});
  el.addEventListener('touchend',e=>{if(x0==null)return;const dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;x0=null;
    if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)){el._swiped=Date.now();cb((dx<0)!==(document.dir==='rtl')?1:-1)}},{passive:true})}
function openZoom(p,i){if(document.querySelector('.lightbox'))return;const lb=document.createElement('div');lb.className='lightbox';lb.setAttribute('role','dialog');lb.setAttribute('aria-label','Photo');
  const n=p.images.length;
  const draw=()=>{lb.innerHTML=`<button class="lb-x" aria-label="Close">✕</button><div class="lb-img"><img src="${esc(p.images[i])}" alt="${esc(p.name)}"></div>`+(n>1?`<button class="lb-p" aria-label="Previous">‹</button><button class="lb-n" aria-label="Next">›</button><div class="lb-dots">${p.images.map((_,k)=>`<i class="${k===i?'on':''}"></i>`).join('')}</div>`:'');
    const im=lb.querySelector('.lb-img');let z=false;
    im.onclick=e=>{if(Date.now()-(im._swiped||0)<400)return;z=!z;im.classList.toggle('z',z);if(z){const r=im.getBoundingClientRect();im.firstChild.style.transformOrigin=((e.clientX-r.left)/r.width*100)+'% '+((e.clientY-r.top)/r.height*100)+'%'}};
    swipe(im,d=>{if(n>1&&!z){i=(i+d+n)%n;draw()}});
    lb.querySelector('.lb-x').onclick=close;
    if(n>1){lb.querySelector('.lb-p').onclick=()=>{i=(i-1+n)%n;draw()};lb.querySelector('.lb-n').onclick=()=>{i=(i+1)%n;draw()}}};
  const key=e=>{if(e.key==='Escape')close();if(n>1&&e.key==='ArrowRight'){i=(i+1)%n;draw()}if(n>1&&e.key==='ArrowLeft'){i=(i-1+n)%n;draw()}};
  function close(){lb.remove();document.body.style.overflow='';removeEventListener('keydown',key)}
  addEventListener('keydown',key);document.body.style.overflow='hidden';draw();document.body.appendChild(lb)}
const WA_ICON='<svg viewBox="0 0 32 32"><path fill="#fff" d="M16 3a13 13 0 00-11.2 19.6L3 29l6.6-1.7A13 13 0 1016 3zm0 23.6a10.6 10.6 0 01-5.4-1.5l-.4-.2-3.9 1 1-3.8-.2-.4A10.6 10.6 0 1116 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.7 8.7 0 01-4.3-3.8c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 00-.9.4 3.6 3.6 0 00-1.1 2.7 6.3 6.3 0 001.3 3.3 14.4 14.4 0 005.5 4.9c2 .9 2.9.9 3.9.8a3.4 3.4 0 002.2-1.6 2.8 2.8 0 00.2-1.6c-.1-.1-.3-.2-.6-.4z"/></svg>';
function waFloat(a){let b=$('#waFloat');const n=db().settings.whatsapp;
  if(!n||a==='checkout'||a==='order'){if(b)b.remove();return}
  if(!b){b=document.createElement('a');b.id='waFloat';b.className='wa-float';b.target='_blank';b.rel='noopener';b.setAttribute('aria-label','Chat with us on WhatsApp');b.innerHTML=WA_ICON;document.body.appendChild(b)}
  const p=a==='product'?product(location.hash.split('/')[2]):null;
  b.classList.toggle('up',a==='product');b.href='https://wa.me/'+n+'?text='+encodeURIComponent(p?'Hi MONCLLÉRA! I’d love to know more about this piece: '+p.name+' '+location.href+' Could you help me, please?':'Hi MONCLLÉRA! I’d love to know more about your collection. Could you help me, please?')}

/* ---------- hero pictures: the big picture above the headline slides through the owner's pictures ---------- */
/* responsive images: generated sets live in assets/img/<name>-<width>.webp */
const IMGW={hero:[1280,1920,2880,3840]};const IMG_DEF=[640,1080,1600];
const isSet=u=>/^assets\/img\/[\w-]+$/.test(u||'');
const rSrc=u=>isSet(u)?`${u}-${(IMGW[u.split('/').pop()]||IMG_DEF)[1]}.webp`:u;
const rSet=u=>isSet(u)?(IMGW[u.split('/').pop()]||IMG_DEF).map(w=>`${u}-${w}.webp ${w}w`).join(', '):'';
const rImg=(u,sizes,extra='')=>`<img src="${esc(rSrc(u))}"${isSet(u)?` srcset="${rSet(u)}" sizes="${sizes}"`:''} ${extra}>`;
const CAT_PHOTO={rings:'assets/img/rings',bracelets:'assets/img/bracelets',necklaces:'assets/img/necklaces'};
function heroSlides(c){
  const main=rImg(c.heroImage||'assets/img/hero','100vw',`alt="${c.heroImage?'':'MONCLLÉRA moissanite ring'}" fetchpriority="high" style="width:100%;height:100%;object-fit:cover"`);
  const it=((db().settings.strip)||[]).filter(x=>x&&x.active!==false&&x.image);
  if(!it.length)return `<div class="hero-art">${main}</div>`;
  const one=x=>{const inner=`<img src="${esc(x.image)}" alt="${esc(x.caption||'')}" draggable="false" style="width:100%;height:100%;object-fit:cover">${x.caption?`<span class="slide-cap">${esc(x.caption)}</span>`:''}`;
    return x.link?`<a class="slide" href="${esc(x.link)}">${inner}</a>`:`<div class="slide">${inner}</div>`};
  return `<div class="hero-art hero-slider"><div class="slides" id="slides" dir="ltr"><div class="slide slide-main">${main}</div>${it.map(one).join('')}</div>
    <div class="dots" id="dots" dir="ltr">${[0,...it.map((_,i)=>i+1)].map(k=>`<button type="button" data-slide="${k}" aria-label="Picture ${k+1}" class="${k?'':'on'}"></button>`).join('')}</div></div>`}
let heroT=0;
function heroRun(){clearInterval(heroT);const el=$('#slides');if(!el)return;const n=el.children.length;if(n<2)return;
  const dots=[...document.querySelectorAll('#dots button')];let i=0,hold=0;
  const go=k=>{i=(k+n)%n;el.scrollTo({left:i*el.clientWidth,behavior:'smooth'})};
  el.addEventListener('scroll',()=>{i=Math.round(el.scrollLeft/el.clientWidth);dots.forEach((d,j)=>d.classList.toggle('on',j===i))},{passive:true});
  dots.forEach(d=>d.onclick=()=>{hold=Date.now()+6000;go(+d.dataset.slide)});
  ['touchstart','pointerdown','wheel','mouseenter'].forEach(ev=>el.addEventListener(ev,()=>{hold=Date.now()+6000},{passive:true}));
  if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  heroT=setInterval(()=>{if(!document.body.contains(el)){clearInterval(heroT);return}if(Date.now()<hold||document.hidden)return;go(i+1)},4000)}

/* ---------- previous / next page arrows under the header ----------
   They follow the order of the website: Home, Sale, Shop All, each category, New Arrivals, Best Sellers,
   then Gift Card, About, Care Guide, Contact (and Feedback when it is on).
   On a product page they move to the previous / next piece of the same category. */
function pageSeq(){
  const q=[['#/','Home'],['#/sale','Sale'],['#/shop/all','Shop All'],...CATEGORIES.map(c=>['#/shop/'+c.id,c.name]),['#/new','New Arrivals'],['#/best','Best Sellers'],['#/gift-card','Gift Card'],['#/about','About MONCLLÉRA'],['#/care','Jewelry Care Guide'],['#/contact','Contact Us']];
  if(trackOn)q.push(['#/track','Track My Order']);if(fbOn)q.push(['#/feedback','Feedback']);q.push(['#/shipping','Shipping & Delivery'],['#/returns','Returns & Refunds'],['#/terms','Terms of Sale'],['#/privacy','Privacy Policy']);return q}
const sortList=list=>[...list].sort((a,b)=>sortBy==='low'?effPrice(a)-effPrice(b):sortBy==='high'?effPrice(b)-effPrice(a):sortBy==='new'?b.created-a.created:(b.best-a.best));
function pageNavInit(){const b=$('#navBack'),f=$('#navFwd');if(!b||!f)return;
  b.onclick=()=>{if(b.dataset.go)location.hash=b.dataset.go};
  f.onclick=()=>{if(f.dataset.go)location.hash=f.dataset.go}}
function pageNavDraw(a,b){const bar=$('#pageNav'),B=$('#navBack'),F=$('#navFwd');if(!bar||!B||!F)return;
  let prev=null,next=null,found=false;
  if(a==='product'){const p=product(b);
    if(p&&!p.hidden){const l=sortList(visible().filter(x=>x.category===p.category)),i=l.findIndex(x=>x.id===p.id);
      if(i>=0){found=true;if(i>0)prev=['#/product/'+l[i-1].id,l[i-1].name];if(i<l.length-1)next=['#/product/'+l[i+1].id,l[i+1].name]}}}
  else{const h=((location.hash||'#/').split('?')[0]).replace(/\/$/,'')||'#',key=h==='#'?'#/':h==='#/shop'?'#/shop/all':h.startsWith('#/track')?'#/track':h;
    const seq=pageSeq(),i=seq.findIndex(x=>x[0]===key);
    if(i>=0){found=key!=='#/';prev=seq[i-1]||null;next=seq[i+1]||null}} /* no arrows on the front page */
  bar.hidden=!found;if(!found)return;
  const set=(btn,to,kind)=>{btn.disabled=!to;btn.dataset.go=to?to[0]:'';
    btn.querySelector('span').textContent=to?to[1]:t(kind);
    btn.setAttribute('aria-label',(kind==='Back'?'Previous page':'Next page')+(to?': '+to[1]:''))};
  set(B,prev,'Back');set(F,next,'Next')}

/* ---------- customer feedback ---------- */
let fbOn=false,fbAt=0;
const stars=n=>{n=Math.max(0,Math.min(5,Math.round(+n||0)));return `<span class="stars" role="img" aria-label="${n} / 5">${'★'.repeat(n)}<span class="off">${'★'.repeat(5-n)}</span></span>`};
const fbDate=ms=>{try{return new Date(+ms).toLocaleDateString(window.ECLAT_LANG==='ar'?'ar-LB':'en-GB',{day:'numeric',month:'short',year:'numeric'})}catch(e){return ''}};
const fbList=()=>db().feedback||[];
const fbCard=f=>`<article class="fb-card">${stars(f.rating)}<p>${esc(f.message)}</p><span class="muted">${esc(f.name)} · ${fbDate(f.created)}</span></article>`;
function fbHomeHtml(){if(!fbOn)return '';const l=fbList().slice(0,3);
  return `<div class="sec-head"><div><span class="eyebrow">${t('Feedback')}</span><h2>${t('What our customers say')}</h2></div><a class="link" href="#/feedback">${t(l.length?'See all':'Share your feedback')}</a></div>
   ${l.length?`<div class="fb-grid">${l.map(fbCard).join('')}</div>`:`<div class="empty"><p>${t('No feedback yet. Be the first to share yours.')}</p><a class="btn ghost" href="#/feedback">${t('Share your feedback')}</a></div>`}`}
function fbBoardHtml(){const l=fbList();
  if(!l.length)return `<div class="empty"><p>${t('No feedback yet. Be the first to share yours.')}</p></div>`;
  const avg=l.reduce((a,f)=>a+(+f.rating||0),0)/l.length;
  return `<div class="fb-sum"><strong>${avg.toFixed(1)}</strong>${stars(avg)}<span class="muted">${l.length} ${t(l.length===1?'review':'reviews')}</span></div><div class="fb-stack">${l.map(fbCard).join('')}</div>`}
function feedbackPage(){
  if(!fbOn)return `<div class="wrap empty"><p>${t('Feedback is not available right now.')}</p><a class="btn" href="#/">${t('Home')}</a></div>`;
  return `<div class="wrap"><div class="page-head"><span class="eyebrow">${t('Your voice')}</span><h1>${t('Customer feedback')}</h1><p class="muted">${t('Tell us about your MONCLLÉRA experience. We read every message.')}</p></div>
   <div class="split" style="align-items:start;padding-bottom:96px">
    <form id="fbForm" novalidate>
     <h2 style="font-size:26px;margin:0 0 12px">${t('Share your feedback')}</h2>
     <div class="field"><label for="fb-name">${t('Your name')}</label><input id="fb-name" name="name" maxlength="60" required autocomplete="given-name"></div>
     <div class="field"><label>${t('Your rating')}</label><div class="star-pick" role="radiogroup" aria-label="${t('Your rating')}">${[1,2,3,4,5].map(n=>`<button type="button" class="star" data-star="${n}" role="radio" aria-checked="false" aria-label="${n}">★</button>`).join('')}</div><input type="hidden" name="rating" value=""></div>
     <div class="field"><label for="fb-msg">${t('Your feedback')}</label><textarea id="fb-msg" name="message" rows="5" maxlength="600" required></textarea></div>
     <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
     <button class="btn block">${t('Send feedback')}</button>
     <p class="muted" style="font-size:13px">${t('Your feedback appears on this page after we review it.')}</p>
     <p class="muted" style="font-size:13px">${t('Your name and message will be shown publicly. Please do not include your phone number or address.')}</p>
    </form>
    <div id="fbBoard">${fbBoardHtml()}</div></div></div>`}
function fbPaint(){const a=$('#fbHome'),b=$('#fbBoard');if(a)a.innerHTML=fbHomeHtml();if(b)b.innerHTML=fbBoardHtml()}
function fbLoad(force){if(!force&&Date.now()-fbAt<60000)return;fbAt=Date.now();
  L.loadFeedback().then(ok=>{const was=fbOn;fbOn=ok;if(ok!==was){buildChrome();if(location.hash==='#/feedback'){route();return}}fbPaint()})}
function fbBind(){const f=$('#fbForm');if(!f)return;let rate=0;
  const paint=()=>f.querySelectorAll('.star').forEach(s=>{s.classList.toggle('on',+s.dataset.star<=rate);s.setAttribute('aria-checked',String(+s.dataset.star===rate))});
  f.querySelectorAll('.star').forEach(s=>s.onclick=()=>{rate=+s.dataset.star;f.rating.value=rate;paint()});
  f.onsubmit=async e=>{e.preventDefault();if(f.website.value)return;
    const name=f.name.value.trim(),msg=f.message.value.trim();
    if(!name)return toast(t('Please enter your name'));
    if(!rate)return toast(t('Please choose a rating'));
    if(msg.length<3)return toast(t('Please write your feedback'));
    const btn=f.querySelector('button.btn');btn.disabled=true;
    try{await L.sendFeedback({name,rating:rate,message:msg});f.reset();rate=0;paint();toast(t('Thank you! Your feedback will appear after we review it.'))}
    catch(err){toast(t('Could not send — please try again'))}
    btn.disabled=false}}

/* ---------- track my order: the customer enters the order number and the phone number they ordered with ---------- */
let trackOn=false;
const TRACK_STEPS=['Order received','Confirmed','On its way','Delivered'];
const TRACK_MSG={Pending:'We received your order. We will call or message you to confirm it.',Paid:'Your order is confirmed and being prepared.',Shipped:'Your order is on its way to you.',Delivered:'Your order was delivered. Thank you!',Cancelled:'This order was cancelled.',Returned:'This order was returned.'};
function trackPage(id){
  if(!trackOn)return `<div class="wrap empty"><p>${t('Order tracking is not available right now.')}</p><a class="btn" href="#/">${t('Home')}</a></div>`;
  return `<div class="wrap narrow"><div class="page-head"><span class="eyebrow">${t('Your order')}</span><h1>${t('Track my order')}</h1><p class="muted">${t('Enter your order number and the phone number you used when you ordered.')}</p></div>
   <form id="trackForm" novalidate>
    <div class="field"><label for="tk-id">${t('Order number')}</label><input id="tk-id" name="order" value="${esc(id||'')}" placeholder="ME1234" required autocapitalize="characters" autocomplete="off" maxlength="30"></div>
    <div class="field"><label for="tk-ph">${t('Phone number')}</label><input id="tk-ph" name="phone" type="tel" placeholder="70 123 456" required autocomplete="tel" maxlength="30"></div>
    <button class="btn block">${t('Check my order')}</button>
   </form><div id="trackOut" aria-live="polite"></div><div style="height:96px"></div></div>`}
function trackResult(o){
  const st=o.status,step={Pending:0,Paid:1,Shipped:2,Delivered:3}[st],bad=st==='Cancelled'||st==='Returned',wa=db().settings.whatsapp;
  const steps=bad?'':`<ol class="track-steps">${TRACK_STEPS.map((s,i)=>`<li class="${i<=step?'done':''}${i===step?' now':''}"><i>${i<=step?'✓':i+1}</i><span>${t(s)}</span></li>`).join('')}</ol>`;
  const row=(a,b,cls)=>`<div class="sum${cls?' '+cls:''}"><span>${a}</span><span>${b}</span></div>`;
  return `<div class="track-card"><p class="muted" style="margin:0">${t('Order')} <strong>${esc(o.id)}</strong> · ${fbDate(o.created)}</p>
   <h2 style="font-size:24px;margin:6px 0 0">${t(TRACK_MSG[st]||'We are working on your order.')}</h2>${steps}
   ${o.courier?`<p style="margin:12px 0"><span class="muted"><span>${t('Courier')}</span>:</span> <strong>${esc(o.courier)}</strong>${o.tracking?` · <span class="muted"><span>${t('Tracking number')}</span>:</span> <strong>${esc(o.tracking)}</strong>`:''}</p>`:''}
   <h3 style="font-size:18px;margin:16px 0 8px">${t('Items')}</h3>
   <ul class="track-items">${(o.items||[]).map(i=>`<li><span>${esc(i.name)}${i.option?' — '+esc(i.option):''} × ${+i.qty||1}</span><span>${money((+i.price||0)*(+i.qty||1))}</span></li>`).join('')}</ul>
   ${row(t('Subtotal'),money(o.subtotal))}${+o.discount?row(t('Discount'),'−'+money(o.discount)):''}${row(t('Shipping'),+o.shipping?money(o.shipping):t('Free'))}${+o.codFee?row(t('Cash on delivery fee'),money(o.codFee)):''}${row(t('Total'),money(o.total),'total')}
   ${o.payment?`<p class="muted" style="font-size:13px"><span>${t('Payment')}</span>: <span>${esc(o.payment)}</span></p>`:''}
   ${wa?`<p><a class="btn ghost" href="https://wa.me/${esc(wa)}?text=${encodeURIComponent('Hi MONCLLÉRA! I have a question about my order '+o.id+'.')}" target="_blank" rel="noopener">${t('Questions about this order?')}</a></p>`:''}</div>`}
function trackBind(){const f=$('#trackForm');if(!f)return;const out=$('#trackOut');
  f.onsubmit=async e=>{e.preventDefault();const id=f.elements.order.value.trim(),ph=f.elements.phone.value.trim();
    if(id.length<3||ph.replace(/\D/g,'').length<7){out.innerHTML=`<p class="track-err">${t('Please enter your order number and phone number.')}</p>`;return}
    const btn=f.querySelector('button.btn');btn.disabled=true;out.innerHTML=`<p class="muted">${t('Checking…')}</p>`;
    try{const o=await L.trackOrder(id,ph);out.innerHTML=o?trackResult(o):`<p class="track-err">${t('We could not find an order with these details. Please check the order number and the phone number you used when ordering.')}</p>`}
    catch(err){out.innerHTML=`<p class="track-err">${t(/Too many/i.test(err.message||'')?'Too many attempts. Please wait a minute and try again.':'Could not check your order right now. Please try again.')}</p>`}
    btn.disabled=false}}
/* shows the "Track order" buttons only when the database function exists */
function trackProbe(){L.trackOrder('x','0').then(()=>{if(!trackOn){trackOn=true;buildChrome();if(/^#\/(track|order)/.test(location.hash))route()}}).catch(()=>{})}

/* ---------- back to top: appears after one screen of scrolling, sits above anything already fixed in the corner ---------- */
let toTopRefresh=()=>{};
function backToTopInit(){const b=$('#toTop');if(!b)return;
  const reduce=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  let busy=false;
  const place=()=>{busy=false;const on=scrollY>innerHeight*0.9;
    if(on){const W=innerWidth,left=W-16-44;let bottom=16;
      const above=el=>{if(!el)return;const r=el.getBoundingClientRect();if(!r.width||!r.height||r.bottom<=0||r.top>=innerHeight)return;if(r.right>left&&r.left<W-16)bottom=Math.max(bottom,Math.ceil(innerHeight-r.top+12))};
      above($('#waFloat'));
      const sb=document.querySelector('.sticky-buy');if(sb&&getComputedStyle(sb).position==='fixed')above(sb);
      const ts=$('#toast');if(ts&&ts.classList.contains('show'))above(ts);
      b.style.bottom=bottom+'px'}
    b.classList.toggle('show',on)};
  const req=()=>{if(!busy){busy=true;requestAnimationFrame(place)}};
  addEventListener('scroll',req,{passive:true});addEventListener('resize',req);addEventListener('hashchange',()=>setTimeout(req,80));
  const ts=$('#toast');if(ts)new MutationObserver(req).observe(ts,{attributes:true,attributeFilter:['class']});
  toTopRefresh=()=>{place();setTimeout(req,120);setTimeout(req,600)};
  b.onclick=()=>scrollTo({top:0,behavior:reduce()?'auto':'smooth'});req()}

/* ---------- router ---------- */
let slideIn=false;
function route(){
  const [,a,b]=(location.hash||'#/').split('/');
  let html;
  const V=visible();
  if(!a)html=home();
  else if(a==='shop'){const c=CATEGORIES.find(c=>c.id===b);html=listing(c?c.name:'Shop All',c?'Collection':'Everything MONCLLÉRA',c?V.filter(p=>p.category===c.id):V,b||'all')}
  else if(a==='new')html=listing('New Arrivals','Just in',V.filter(p=>p.isNew));
  else if(a==='best')html=listing('Best Sellers','Loved most',V.filter(p=>p.best));
  else if(a==='sale')html=listing('Sale','Limited time',V.filter(p=>p.salePrice&&p.salePrice<p.price));
  else if(a==='product')html=pdp(b);
  else if(a==='checkout')html=checkout();
  else if(a==='order')html=orderDone(b);
  else if(a==='gift-card')html=giftCard();
  else if(a==='about')html=about();
  else if(a==='care')html=care();
  else if(a==='contact')html=contact();
  else if(a==='privacy')html=privacy();
  else if(a==='search')html=searchPage(b);
  else if(a==='wishlist')html=wishPage();
  else if(a==='feedback')html=feedbackPage();
  else if(a==='track')html=trackPage(b);
  else if(a==='returns')html=policyPage('returns');
  else if(a==='shipping')html=policyPage('shipping');
  else if(a==='terms')html=policyPage('terms');
  else if(a==='accessibility')html=policyPage('accessibility');
  else html=home();
  app.innerHTML=campaignBanner(!a)+html;
  if(a==='product'&&slideIn){slideIn=false;document.documentElement.classList.add('sliding');app.classList.remove('slide-up');void app.offsetWidth;app.classList.add('slide-up');setTimeout(()=>{app.classList.remove('slide-up');document.documentElement.classList.remove('sliding')},1400)}
  document.querySelectorAll('#mainNav a').forEach(x=>x.classList.toggle('on',x.getAttribute('href')===(location.hash&&location.hash!=='#'?location.hash:'#/')));
  bind(a,b);window.scrollTo(0,0);closeDrawers();waFloat(a);toTopRefresh();if(!a)heroRun();pageNavDraw(a,b);fbBind();trackBind();if(!a||a==='feedback'){fbPaint();fbLoad(a==='feedback')}
}
function bind(a,b){
  document.querySelectorAll('[data-wish]').forEach(x=>x.onclick=e=>{e.preventDefault();toggleWish(x.dataset.wish)});
  const sf=$('#searchForm');if(sf){const i=sf.q;if(!b)setTimeout(()=>i.focus(),50);sf.onsubmit=e=>{e.preventDefault();location.hash='#/search/'+encodeURIComponent(i.value.trim())}}
  const s=$('#sort');if(s)s.onchange=()=>{sortBy=s.value;const y=scrollY;route();scrollTo(0,y)};
  if(a==='product'){let q=1,opt=null;const p=product(b);if(!p||!$('#addBtn'))return;
    const max=()=>hasOpts(p)?(opt?avail(p,opt):99):p.stock;
    $('#qm').onclick=()=>{q=Math.max(1,q-1);rollNum($('#qv'),q)};
    $('#qp').onclick=()=>{q=Math.max(1,Math.min(max(),q+1));rollNum($('#qv'),q)};
    document.querySelectorAll('[data-opt]').forEach(x=>x.onclick=()=>{opt=x.dataset.opt;document.querySelectorAll('[data-opt]').forEach(y=>y.classList.toggle('on',y===x));
      const n=avail(p,opt);q=Math.max(1,Math.min(q,n));rollNum($('#qv'),q);$('#stockLine').innerHTML=stockText(n);$('#addBtn').disabled=n<=0;$('#buyBtn').disabled=n<=0;$('#addBtn').textContent=n<=0?'Sold out':'Add to bag'});
    $('#addBtn').onclick=()=>addToCart(p.id,q,null,opt);
    $('#buyBtn').onclick=()=>{const key=p.id+(opt?'|'+opt:'');addToCart(p.id,q,null,opt);if(cart.some(l=>l.key===key)){closeDrawers();location.hash='#/checkout'}};
    let cur=0;const zm=()=>{if(Date.now()-($('#mainImg')._swiped||0)<400)return;p.images.length&&openZoom(p,cur)};$('#mainImg').onclick=zm;$('#mainImg').onkeydown=e=>{if(e.key==='Enter')zm()};
    swipe($('#mainImg'),d=>{if(p.images.length<2)return;showImg((cur+d+p.images.length)%p.images.length)});
    function showImg(i){cur=i;$('#mainImg').innerHTML=img(p,i)+'<span class="zoomhint">⤢</span>';document.querySelectorAll('.thumbs button').forEach(x=>x.classList.toggle('on',+x.dataset.i===i))}
    $('#shareBtn').onclick=async()=>{const url=location.href,text=p.name+' — '+money(effPrice(p))+' · MONCLLÉRA';
      if(navigator.share){try{await navigator.share({title:p.name,text,url})}catch(e){}}
      else{try{await navigator.clipboard.writeText(url);toast(t('Link copied'))}catch(e){window.open('https://wa.me/?text='+encodeURIComponent(text+' '+url),'_blank')}}};
    document.querySelectorAll('.thumbs button').forEach(t=>t.onclick=()=>{document.querySelectorAll('.thumbs button').forEach(x=>x.classList.remove('on'));t.classList.add('on');showImg(+t.dataset.i)})}
  if(a==='checkout'&&$('#coForm')){
    $('#coForm').onsubmit=e=>{e.preventDefault();placeOrder(e.target)};
    const zs=$('#f-zone');if(zs)zs.onchange=()=>{zone=zs.value;const keep=Object.fromEntries(new FormData($('#coForm')));route();const f=$('#coForm');for(const k in keep)if(f[k]&&f[k].type!=='radio')f[k].value=keep[k]};
    $('#promoForm').onsubmit=async e=>{e.preventDefault();const code=e.target[0].value.trim();
      const keep=Object.fromEntries(new FormData($('#coForm')));
      let p=null;try{p=code?await L.checkPromo(code):null}catch(err){}
      if(p){promo=p;toast('Code applied')}else{promo=null;toast('That code isn\'t valid')}
      route();const f=$('#coForm');for(const k in keep)if(f[k]&&f[k].type!=='radio')f[k].value=keep[k]};
    $('#giftForm').onsubmit=async e=>{e.preventDefault();const code=e.target[0].value.trim();
      const keep=Object.fromEntries(new FormData($('#coForm')));
      if(gift){gift=null;toast('Gift card removed')}
      else{let g=null;try{g=code?await L.checkGift(code):null}catch(err){}
        if(g&&g.expires&&g.expires<L.today())toast('This gift card has expired');
        else if(g&&g.waiting)toast('This gift card will work once its order is paid');
        else if(g&&+g.balance>0){gift=g;toast('Gift card applied · '+money(g.balance)+' available')}else toast(g?'This gift card has no balance left':'Gift card not found')}
      route();const f=$('#coForm');for(const k in keep)if(f[k]&&f[k].type!=='radio')f[k].value=keep[k]}}
  if(a==='gift-card'){const on=$('[data-amt].on');let amt=on?+on.dataset.amt:50;
    document.querySelectorAll('[data-amt]').forEach(x=>x.onclick=()=>{amt=+x.dataset.amt;document.querySelectorAll('[data-amt]').forEach(y=>y.classList.toggle('on',y===x));const gs=$('#gcShow');if(gs)gs.textContent=money(amt)});
    $('#gcForm').onsubmit=e=>{e.preventDefault();const fd=Object.fromEntries(new FormData(e.target));addToCart(null,1,{gift:true,amount:amt,...fd});e.target.reset()}}
  if(a==='contact')$('#ctForm').onsubmit=async e=>{e.preventDefault();const f=e.target;
    try{await L.sendMessage(Object.fromEntries(new FormData(f)));f.reset();toast('Message sent — thank you')}catch(err){toast('Could not send — please try again')}};
}
window.addEventListener('hashchange',route);
app.innerHTML='<div class="empty">Loading…</div>';
L.loadStore().then(()=>{
  buildChrome();
  cart=cart.filter(l=>{if(l.gift)return true;const p=product(l.productId);if(!p)return false;if(!l.key)l.key=l.productId;return hasOpts(p)?p.options.some(o=>o.name===l.option):!l.option});
  renderCart();wishCount();pageNavInit();backToTopInit();route();fbLoad(true);trackProbe();
}).catch(()=>{app.innerHTML='<div class="wrap empty"><p>The shop could not load. Please check your connection and refresh.</p></div>'});
/* ---------- product preview: hover -> preview, click -> pin preview (no navigation), click big image -> product page ---------- */
const canHover=()=>matchMedia('(hover:hover) and (pointer:fine)').matches;
const pImg=p=>p&&p.images&&p.images[0];
function pvHtml(p){const sale=p.salePrice&&p.salePrice<p.price;
  return `<button type="button" class="pv-img" data-open="${p.id}" aria-label="Open ${esc(p.name)}">${pImg(p)?`<img src="${esc(pImg(p))}" alt="${esc(p.name)}">`:art(p.category)}<span class="pv-go">View this piece ↗</span></button>
    <div class="pv-info"><h3>${esc(p.name)}</h3><div class="price">${sale?`<span class="now">${money(p.salePrice)}</span><s>${money(p.price)}</s>`:money(p.price)}</div></div>`}
/* showcase: the big banner is the preview */
function cfPreview(sec,p,pin){
  const tag=sec.querySelector('.cf-pv'),hero=sec.querySelector('.cf-hero');
  if(pin!==undefined)sec.dataset.pin=p?p.id:'';
  sec.querySelectorAll('.cf-grid .card').forEach(c=>c.classList.toggle('sel',!!p&&c.dataset.pid===sec.dataset.pin&&!!sec.dataset.pin));
  if(!p){hero.dataset.pid='';hero.classList.remove('has-p');tag.innerHTML='';const on=sec.querySelector('[data-sub].on');if(on)cfShow(on,false);return}
  hero.dataset.pid=p.id;hero.classList.add('has-p');
  const sale=p.salePrice&&p.salePrice<p.price;
  tag.innerHTML=`<strong>${esc(p.name)}</strong><span>${sale?money(p.salePrice):money(p.price)}</span>`;
  const [a,b]=sec.querySelectorAll('.cf-img'),cur=a.classList.contains('on')?a:b,nxt=cur===a?b:a,url=pImg(p);
  if(url&&cur.getAttribute('src')!==url){nxt.dataset.u='';nxt.removeAttribute('srcset');nxt.onload=()=>{nxt.classList.add('on');cur.classList.remove('on')};nxt.src=url;if(nxt.complete&&nxt.naturalWidth)nxt.onload()}}
const pinned=sec=>sec.dataset.pin?product(sec.dataset.pin):null;
document.addEventListener('mouseover',e=>{if(!canHover())return;const c=e.target.closest('.catfeat .cf-grid .card');if(!c)return;const sec=c.closest('.catfeat');cfPreview(sec,product(c.dataset.pid))});
document.addEventListener('mouseout',e=>{const g=e.target.closest('.catfeat .cf-grid');if(!g||g.contains(e.relatedTarget))return;const sec=g.closest('.catfeat');if(sec.querySelector('.cf-hero').contains(e.relatedTarget))return;cfPreview(sec,pinned(sec))});
/* other grids: floating preview on hover, centred preview on click/tap */
let pvT=0,pvFor=null;
function pvEl(){let el=$('#pvPop');if(!el){el=document.createElement('div');el.id='pvPop';el.className='pv-pop';el.setAttribute('role','dialog');el.innerHTML='<button type="button" class="pv-x" aria-label="Close preview">×</button><div class="pv-body"></div>';document.body.appendChild(el);
  el.addEventListener('mouseleave',e=>{if(!el.classList.contains('modal')&&!el.dataset.pin&&!(pvFor&&pvFor.contains(e.relatedTarget)))pvHide()})}return el}
function pvShow(card,modal){const p=product(card.dataset.pid);if(!p)return;const el=pvEl();pvFor=card;el.querySelector('.pv-body').innerHTML=pvHtml(p);
  el.classList.toggle('modal',!!modal);$('#scrim').classList.toggle('open',!!modal);
  if(!modal){const r=card.getBoundingClientRect(),w=260,right=innerWidth-r.right>w+24;el.style.left=(right?r.right+12:Math.max(12,r.left-w-12))+'px';el.style.top=Math.max(76,Math.min(innerHeight-380,r.top))+'px'}else{el.style.left='';el.style.top=''}
  el.classList.add('open')}
/* gold ripple from the point where a button is pressed */
document.addEventListener('pointerdown',e=>{const b=e.target.closest('button,a.btn,.btn,.chip,.ghost,.pn,.icon-btn,.wish,.cat');if(!b||b.disabled)return;
  const r=b.getBoundingClientRect(),s=document.createElement('span');s.className='rp';s.style.left=(e.clientX-r.left)+'px';s.style.top=(e.clientY-r.top)+'px';b.appendChild(s);setTimeout(()=>s.remove(),650)});
function selectCard(card){document.querySelectorAll('.card.sel').forEach(c=>{if(c!==card)c.classList.remove('sel')});card.classList.add('sel')}
function clearSel(){document.querySelectorAll('.card.sel').forEach(c=>{if(!c.closest('.catfeat'))c.classList.remove('sel')});const el=$('#pvPop');if(el&&el.dataset.pin){delete el.dataset.pin;pvHide()}}
function openProduct(id){if(location.hash==='#/product/'+id)return;pvHide();slideIn=true;location.hash='#/product/'+id}
document.addEventListener('dblclick',e=>{const c=e.target.closest('.card[data-pid]');if(c&&!e.target.closest('[data-wish],[data-add]')){e.preventDefault();openProduct(c.dataset.pid)}});
function pvHide(){const el=$('#pvPop');if(!el)return;delete el.dataset.pin;if(el.classList.contains('modal'))$('#scrim').classList.remove('open');el.classList.remove('open','modal');pvFor=null}
document.addEventListener('mouseover',e=>{if(!canHover())return;const c=e.target.closest('.card[data-pid]');if(!c)return;const el=$('#pvPop');if(el&&(el.classList.contains('modal')||el.dataset.pin))return;clearTimeout(pvT);pvT=setTimeout(()=>pvShow(c,false),220)});
document.addEventListener('mouseout',e=>{const c=e.target.closest('.card[data-pid]');if(!c||c.contains(e.relatedTarget))return;clearTimeout(pvT);const el=$('#pvPop');if(el&&!el.classList.contains('modal')&&!el.dataset.pin&&!el.contains(e.relatedTarget))pvHide()});
document.addEventListener('click',e=>{
  const pl=e.target.closest('[data-pl]');if(pl){e.preventDefault();try{localStorage.setItem('eclat_pol',pl.dataset.pl)}catch(x){}route();return}
  const ad=e.target.closest('[data-add]');if(ad){e.preventDefault();e.stopPropagation();const p=product(ad.dataset.add);if(!p)return;
    if(hasOpts(p)){slideIn=true;location.hash='#/product/'+p.id;return}
    addToCart(p.id,1,null,null);return}
  if(e.target.closest('[data-wish]'))return;
  const open=e.target.closest('[data-open]');if(open){e.preventDefault();pvHide();slideIn=true;location.hash='#/product/'+open.dataset.open;return}
  if(e.target.closest('.pv-x')){pvHide();return}
  const hero=e.target.closest('.cf-hero');
  if(hero&&!e.target.closest('.cf-subs')){if(hero.dataset.pid){slideIn=true;location.hash='#/product/'+hero.dataset.pid}return}
  const card=e.target.closest('.card[data-pid]');
  if(card){e.preventDefault();
    if(card.classList.contains('sel')){openProduct(card.dataset.pid);return}      /* second click -> product page */
    selectCard(card);const sec=card.closest('.catfeat');                          /* first click -> stay, highlight */
    if(sec){cfPreview(sec,product(card.dataset.pid),true);if(!canHover())sec.querySelector('.cf-hero').scrollIntoView({behavior:'smooth',block:'start'})}
    else if(canHover()){pvShow(card,false);pvEl().dataset.pin='1'}else pvShow(card,true);return}
  if(!e.target.closest('#pvPop'))clearSel();
  const tile=e.target.closest('.cats a.cat[href^="#/shop/"]');
  if(tile){const id=tile.getAttribute('href').split('/')[2],sec=document.querySelector(`.catfeat[data-cf="${id}"]`);if(sec){e.preventDefault();sec.scrollIntoView({behavior:'smooth',block:'start'})}}
},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')pvHide()});
addEventListener('hashchange',pvHide);
$('#scrim').addEventListener('click',pvHide);
document.addEventListener('mousemove',e=>{const m=e.target.closest('.gallery .main');if(!m||!canHover())return;const r=m.getBoundingClientRect();m.style.setProperty('--zx',((e.clientX-r.left)/r.width*100).toFixed(1)+'%');m.style.setProperty('--zy',((e.clientY-r.top)/r.height*100).toFixed(1)+'%')});
})();
