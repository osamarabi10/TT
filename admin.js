(function(){
const L=window.ECLAT,{money,effPrice,img,esc,CATEGORIES}=L;
const $=s=>document.querySelector(s),D=()=>L.db;
const view=$('#view');
const catName=id=>(CATEGORIES.find(c=>c.id===id)||{}).name||id;
const date=t=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const STATUSES=['Pending','Paid','Shipped','Delivered','Returned','Cancelled'];
const stCls=s=>({Pending:'s-warn',Paid:'s-mid',Shipped:'s-mid',Delivered:'s-ok',Returned:'s-bad',Cancelled:'s-bad'})[s];
let tt;const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),2000)};
const hasOpts=p=>Array.isArray(p.options)&&p.options.length>0;
const pst=p=>L.optStock(p);
const isOwner=()=>D().role!=='staff';
const OWNER_ONLY=['promotions','reports','storefront','strip','campaigns','feedback','settings','activity'];
const digits=v=>String(v||'').replace(/\D/g,'');
/* Israeli numbers -> WhatsApp format 972XXXXXXXXX: accepts +972 50 123 4567, 00972…, 050-123-4567 */
const lbPhone=v=>{let n=digits(v);if(!n)return '';if(n.startsWith('00'))n=n.slice(2);if(n.startsWith('972'))return n.replace(/^9720/,'972');if(n.startsWith('0'))n=n.slice(1);return n.length>=8&&n.length<=9?'972'+n:n};
const stockPill=n=>n<=0?'<span class="pill s-bad">Out of stock</span>':n<=5?`<span class="pill s-warn">Low · ${n}</span>`:`<span class="pill s-ok">${n}</span>`;
const sales=()=>D().orders.filter(o=>o.status!=='Cancelled');
const net=o=>(+o.total||0)-(+o.refunded||0); /* sale value after refunds */
/* money really received vs. cash still with the courier / customer */
const isCOD=o=>o.channel!=='In-store'&&String(o.payment||'Cash on delivery').includes('Cash on delivery');
const openCOD=o=>isCOD(o)&&['Pending','Shipped'].includes(o.status);
const isPaidOrder=o=>!['Cancelled','Returned'].includes(o.status)&&!openCOD(o);
const toCollect=o=>isCOD(o)?Math.max(0,(+o.total||0)-(+o.giftUsed||0)-(+o.refunded||0)):0;
/* a gift card sold in an order only works once that order is paid (and never if it was cancelled) */
const giftWaiting=g=>{if(!g||!g.orderId||g.from==='MONCLLÉRA store credit')return false;const o=D().orders.find(x=>String(x.id)===String(g.orderId));return !!o&&(o.status==='Cancelled'||openCOD(o))};

const PAGES={overview:'Overview',pos:'POS / New order',close:'Day close',products:'Products',inventory:'Inventory',orders:'Orders',customers:'Customers',feedback:'Feedback',promotions:'Discounts & sales',reports:'Reports',storefront:'Storefront',activity:'Activity log',settings:'Settings'};
const unseenMsgs=()=>{let seen=0;try{seen=+(localStorage.getItem('eclat_seen_msg')||0)}catch(e){}return D().messages.filter(m=>(+m.created||0)>seen).length};
function drawNav(){const pend=D().orders.filter(o=>o.status==='Pending').length,msgs=unseenMsgs(),fbw=(D().feedback||[]).filter(f=>!f.approved).length;
  $('#anav').innerHTML=Object.entries(PAGES).filter(([k])=>isOwner()||!OWNER_ONLY.includes(k)).map(([k,v])=>`<a href="#${k}" data-p="${k}">${v}${k==='orders'&&pend?` <b class="nbadge">${pend}</b>`:''}${k==='customers'&&msgs?` <b class="nbadge">${msgs}</b>`:''}${k==='feedback'&&fbw?` <b class="nbadge">${fbw}</b>`:''}</a>`).join('');
  const ver=$('#admVer');if(ver)ver.textContent='v'+(L.VERSION||'1.1');
  document.title=(pend?'('+pend+') ':'')+'MONCLLÉRA Admin'}

/* ---------- phone notifications (web push): alerts even when the app is closed ---------- */
const PUSH_FN=()=>(L.SUPABASE_URL||L.sb.supabaseUrl)+'/functions/v1/push';
const u8=b64=>{const s=atob((b64+'='.repeat((4-b64.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(s,c=>c.charCodeAt(0))};
const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const isApp=(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;
async function alertsState(){
  if(isIOS&&!isApp)return {s:'ios-install'};
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return {s:'unsupported'};
  if(Notification.permission==='denied')return {s:'denied'};
  try{const reg=await navigator.serviceWorker.getRegistration('/');const sub=reg&&await reg.pushManager.getSubscription();
    if(sub&&Notification.permission==='granted')return {s:'on',endpoint:sub.endpoint}}catch(e){}
  return {s:'off'};
}
async function alertsDraw(){const box=$('#alertsBox');if(!box)return;const st=await alertsState();
  const html={
    on:'<p style="margin:0 0 12px">✅ Order alerts are <strong>on</strong> for this device.</p><div class="row" style="margin:0"><button class="sbtn" id="alertTest">Send a test alert</button><button class="sbtn" id="alertOff">Turn off</button></div>',
    off:'<p style="margin:0 0 12px">Get a notification on this phone for every new online order, even when the app is closed.</p><button class="btn" id="alertOn">Turn on order alerts</button>',
    denied:'<p style="margin:0">Notifications are blocked for this app. Open your phone Settings → Notifications → MONCLLÉRA Admin (or the browser’s site settings), allow them, then come back here.</p>',
    'ios-install':'<p style="margin:0">On iPhone: tap the <strong>Share</strong> button in Safari → <strong>Add to Home Screen</strong>. Then open <strong>MONCLLÉRA Admin</strong> from the new icon and turn alerts on there. (Needs iOS 16.4 or newer.)</p>',
    unsupported:'<p style="margin:0">This browser can’t show alerts. Use Chrome on Android, or Safari on iPhone with the app added to the Home Screen.</p>'
  }[st.s];
  box.innerHTML=html;box.dataset.endpoint=st.endpoint||''}
async function alertsOn(){
  const btn=$('#alertOn');if(btn){btn.disabled=true;btn.textContent='Turning on…'}
  try{
    const perm=await Notification.requestPermission(); /* first, so the phone still sees the tap */
    if(perm!=='granted')throw new Error('Notifications were not allowed');
    const reg=await navigator.serviceWorker.register('/sw.js',{scope:'/'});await navigator.serviceWorker.ready;
    const r=await fetch(PUSH_FN());const {key}=await r.json();
    if(!key)throw new Error('The alert service is not ready yet');
    let sub=await reg.pushManager.getSubscription();
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(key)});
    const j=sub.toJSON();
    const {error}=await L.sb.from('push_subscriptions').upsert({endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth,email:window._me||''},{onConflict:'endpoint'});
    if(error)throw error;
    toast('Order alerts are on');
  }catch(e){console.warn('order alerts failed',e);
    toast(e instanceof TypeError?'Could not reach the alert service. Check the connection and try again.':(e.message||'Could not turn on order alerts'))}
  alertsDraw();
}
async function alertsOff(){
  try{const reg=await navigator.serviceWorker.getRegistration('/');const sub=reg&&await reg.pushManager.getSubscription();
    if(sub){await L.sb.from('push_subscriptions').delete().eq('endpoint',sub.endpoint);await sub.unsubscribe()}toast('Order alerts are off')}
  catch(e){toast(e.message||'Could not turn off')}
  alertsDraw();
}
async function alertsTest(){
  const ep=($('#alertsBox')||{dataset:{}}).dataset.endpoint;
  try{const {data:{session}}=await L.sb.auth.getSession();
    const r=await fetch(PUSH_FN(),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({test:true,endpoint:ep})});
    const j=await r.json();toast(j.result==='sent'?'Test alert sent — look at your notifications':(j.error||'Could not send the test alert. Turn alerts off and on again, then retry.'))}
  catch(e){console.warn('test alert failed',e);toast('Could not reach the alert service to send the test. Check the connection.')}
}

/* ---------- new-order alert: checks every 20 s while the back office is open ---------- */
let actx=null;
addEventListener('pointerdown',()=>{try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();actx.resume()}catch(e){}},{passive:true});
function ding(){try{if(!actx)return;[880,1320].forEach((f,i)=>{const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=f;o.connect(g);g.connect(actx.destination);
  const t=actx.currentTime+i*.18;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.35,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.3);o.start(t);o.stop(t+.32)})}catch(e){}}
let watchT=null;
function watchOrders(){clearInterval(watchT);watchT=setInterval(async()=>{
  const last=D().orders.reduce((a,o)=>Math.max(a,+o.created||0),0);
  const {data,error}=await L.sb.from('orders').select('id,total,status,created').gt('created',last).order('created',{ascending:false}).limit(20);
  if(error||!data||!data.length)return;
  const n=data.length,msg=n>1?n+' new orders':'New order #'+data[0].id+' · '+money(+data[0].total||0);
  ding();try{navigator.vibrate&&navigator.vibrate([200,100,200])}catch(e){}
  try{if(window.Notification&&Notification.permission==='granted')new Notification('🛍️ MONCLLÉRA',{body:msg,icon:'assets/favicon.svg',tag:'eclat-order'})}catch(e){}
  const act=(document.activeElement||{}).tagName;
  const busy=$('#modal').classList.contains('open')||(location.hash||'').startsWith('#pos')||(ed&&ed.dirty)||campEdit||stripEdit||['INPUT','TEXTAREA','SELECT'].includes(act);
  if(busy){
    data.forEach(o=>{if(!D().orders.some(x=>x.id===o.id))D().orders.push({id:o.id,total:+o.total||0,status:o.status||'Pending',created:+o.created||Date.now(),items:[]})});
    drawNav();
  }else{
    await L.loadAdmin();render();
  }
  toast('🛍️ '+msg)},20000)}

/* ---------- pages ---------- */
/* "Getting started" checklist: disappears once everything is done (or dismissed) */
function setupSteps(){const s=D().settings,c=s.content||{},ps=D().products,live=ps.filter(p=>!p.hidden);
  let bk='';try{bk=localStorage.getItem('eclat_last_backup')||''}catch(e){}
  return [
   ['WhatsApp number for orders',!!s.whatsapp,'#settings'],
   ['Delivery areas and fees',(s.zones||[]).length>0,'#settings'],
   ['Replace the "Sample ·" products with your real pieces',!ps.some(p=>/^Sample/.test(p.name)),'#products'],
   ['A photo on every product in the shop',live.length>0&&live.every(p=>(p.images||[]).length),'#products'],
   ['Cost prices (so Reports can show profit)',ps.length>0&&ps.every(p=>p.cost!=null),'#inventory'],
   ['Email and Instagram on the Contact page',!!(c.email&&(c.instagram||c.tiktok)),'#storefront'],
   ['Receipt and return policy line',!!c.receiptFooter&&!/Exchanges within 14 days with this receipt$/.test(c.receiptFooter)||false,'#storefront'],
   ['A backup in the last 7 days',!!bk&&(Date.now()-new Date(bk).getTime())<8*864e5,'#settings']]}
function setupHtml(){if(!isOwner())return '';let off='';try{off=localStorage.getItem('eclat_setup_hidden')}catch(e){}
  const st=setupSteps(),done=st.filter(x=>x[1]).length;if(done===st.length||off)return '';
  return `<div class="panel"><div class="row" style="justify-content:space-between;margin:0 0 8px"><h2 style="margin:0">Getting started · ${done} of ${st.length} done</h2><button class="sbtn" id="setupHide">Hide</button></div>
   <div style="height:6px;background:var(--pearl);border-radius:3px;overflow:hidden;margin-bottom:12px"><div style="height:100%;width:${done/st.length*100}%;background:var(--brand)"></div></div>
   ${st.map(([t,ok,href])=>`<div style="display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--hairline)"><span style="width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:13px;${ok?'background:var(--success);color:#fff':'border:1.5px solid var(--hairline)'}">${ok?'✓':''}</span><span style="flex:1;${ok?'color:var(--ink-muted);text-decoration:line-through':''}">${t}</span>${ok?'':`<a class="sbtn" href="${href}" style="display:inline-flex;align-items:center">Do it</a>`}</div>`).join('')}</div>`}
function attentionHtml(){const day=864e5,now=Date.now();
  const fbw=(D().feedback||[]).filter(f=>!f.approved).length,late=D().orders.filter(o=>o.status==='Pending'&&now-o.created>2*day),out=D().products.filter(p=>!p.hidden&&pst(p)<=0);
  const items=[late.length&&`<a class="link" href="#orders">${late.length} order(s) pending for more than 2 days</a>`,out.length&&`<a class="link" href="#products">${out.length} product(s) sold out but still on the website</a>`,fbw&&isOwner()&&`<a class="link" href="#feedback">${fbw} feedback waiting for your approval</a>`].filter(Boolean);
  return items.length?`<div class="note" style="margin-bottom:20px"><strong>Needs attention:</strong> ${items.join(' · ')}</div>`:''}
function financeSummary(){
  const s=sales(),paid=s.filter(isPaidOrder),rev=paid.reduce((a,o)=>a+net(o),0);
  const codOpen=s.filter(openCOD),codVal=codOpen.reduce((a,o)=>a+toCollect(o),0);
  const todayStr=L.today(),monthStr=todayStr.slice(0,7);
  const todayRev=paid.filter(o=>ld(o.created)===todayStr).reduce((a,o)=>a+net(o),0);
  const monthRev=paid.filter(o=>ld(o.created).startsWith(monthStr)).reduce((a,o)=>a+net(o),0);
  const byProd={},byCat={};
  let grossTotal=0,discTotal=0,netProdTotal=0,costed=0,cogs=0,uncosted=0,giftCardSales=0,shippingCollected=0;
  paid.forEach(o=>{
    shippingCollected+=(+o.shipping||0)+(+o.codFee||0);
    const itemDiscSum=o.items.reduce((a,x)=>a+(+x.disc||0),0);
    const orderDisc=Math.max(0,(+o.discount||0)-itemDiscSum);
    const afterItemDisc=Math.max(0,(+o.subtotal||0)-itemDiscSum);
    const orderDiscRatio=afterItemDisc>0?Math.min(1,orderDisc/afterItemDisc):0;
    o.items.forEach((i,idx)=>{
      const retQ=returnedQty(o,idx),q=Math.max(0,(+i.qty||0)-retQ);if(!q)return;
      const ratio=i.qty>0?q/i.qty:0;
      const lineGross=(+i.price||0)*q;
      const lineItemDisc=(+i.disc||0)*ratio;
      const lineOrderDisc=Math.max(0,lineGross-lineItemDisc)*orderDiscRatio;
      const lineDisc=lineItemDisc+lineOrderDisc;
      const lineNet=Math.max(0,lineGross-lineDisc);
      if(!i.productId){giftCardSales+=lineNet;byCat['Gift cards']=(byCat['Gift cards']||0)+lineNet;return}
      grossTotal+=lineGross;discTotal+=lineDisc;netProdTotal+=lineNet;
      const p=D().products.find(p=>p.id===i.productId);
      const cat=p?catName(p.category):i.category?catName(i.category):'Archived pieces';
      byCat[cat]=(byCat[cat]||0)+lineNet;
      const pr=byProd[i.name]||(byProd[i.name]={qty:0,gross:0,disc:0,net:0,cost:0,uncosted:0});
      pr.qty+=q;pr.gross+=lineGross;pr.disc+=lineDisc;pr.net+=lineNet;
      let lineCost=null;
      if(Array.isArray(i.batches)&&i.batches.length){
        let remRet=retQ,totalBC=0,retBC=0;
        i.batches.forEach(b=>{const bq=+b.qty||0,bc=+b.cost||0;totalBC+=bq*bc;const take=Math.min(remRet,bq);retBC+=take*bc;remRet-=take});
        lineCost=Math.max(0,totalBC-retBC);
      }else{
        const c=i.cost!=null?+i.cost:(p&&p.cost!=null?+p.cost:null);
        if(c!=null)lineCost=c*q;
      }
      if(lineCost==null){uncosted+=q;pr.uncosted+=q;return}
      cogs+=lineCost;costed+=lineNet;pr.cost+=lineCost;
    });
  });
  const profit=costed-cogs,margin=costed>0?Math.round(profit/costed*100):0,invVal=totalInvValue();
  const topByUnits=Object.entries(byProd).sort((a,b)=>b[1].qty-a[1].qty);
  const topByRev=Object.entries(byProd).sort((a,b)=>b[1].net-a[1].net);
  return {s,paid,rev,codOpen,codVal,todayRev,monthRev,byProd,byCat,grossTotal,discTotal,netProdTotal,costed,cogs,uncosted,profit,margin,invVal,giftCardSales,shippingCollected,topByUnits,topByRev};
}
function overview(){
  const f=financeSummary(),pend=D().orders.filter(o=>o.status==='Pending').length;
  const low=D().products.filter(p=>pst(p)<=5||(hasOpts(p)&&p.options.some(o=>+o.stock<=2)));
  const best=f.topByUnits.slice(0,5);
  return `<h1>Overview</h1>${setupHtml()}${attentionHtml()}
  <div class="kpis">
   <div class="kpi"><span class="eyebrow">Collected revenue</span><b>${money(f.rev)}</b><span class="muted" style="font-size:12px">Today: ${money(f.todayRev)}</span></div>
   ${isOwner()?`<div class="kpi"><span class="eyebrow">Gross profit (FIFO)</span><b>${sm(Math.round(f.profit))}</b><span class="muted" style="font-size:12px">${f.margin}% margin</span></div>`:`<div class="kpi"><span class="eyebrow">Paid orders</span><b>${f.paid.length}</b><span class="muted" style="font-size:12px">${D().customers.length} customers</span></div>`}
   <div class="kpi"><span class="eyebrow">Open COD (${f.codOpen.length})</span><b>${money(f.codVal)}</b><span class="muted" style="font-size:12px">With couriers</span></div>
   <div class="kpi"><span class="eyebrow">To process</span><b>${pend}</b><span class="muted" style="font-size:12px">${D().customers.length} customers</span></div>
  </div>
  ${isOwner()?`<div class="panel"><div class="row" style="justify-content:space-between;margin:0 0 8px"><h2 style="margin:0">Finance snapshot</h2><a class="link" href="#reports">Full reports →</a></div>
   <table><tr><th>This month</th><th>Discounts</th><th>FIFO Cost (COGS)</th><th>Avg. order</th><th>Inventory value (FIFO)</th></tr>
   <tr><td><strong>${money(f.monthRev)}</strong></td><td>−${money(Math.round(f.discTotal))}</td><td>−${money(Math.round(f.cogs))}</td><td>${money(f.paid.length?Math.round(f.rev/f.paid.length):0)}</td><td><strong>${money(Math.round(f.invVal))}</strong></td></tr></table></div>`:''}
  <div class="panel"><div class="row" style="justify-content:space-between;margin:0 0 8px"><h2 style="margin:0">Latest orders</h2><a class="link" href="#orders">All orders →</a></div>${orderTable([...D().orders].sort((a,b)=>b.created-a.created).slice(0,5))}</div>
  <div class="two" style="align-items:start">
   <div class="panel"><h2>Best sellers</h2>${best.length?`<table><tr><th>Product</th><th>Sold</th><th>Net</th>${isOwner()?'<th>Profit</th>':''}</tr>${best.map(([n,v])=>{const p=D().products.find(x=>x.name===n);const sk=p&&p.sku?p.sku:'';return `<tr><td>${sk?`<span class="pill" style="font-size:11px;font-weight:600">${esc(sk)}</span> `:''}${esc(n)}</td><td>${v.qty}</td><td>${money(Math.round(v.net))}</td>${isOwner()?`<td>${sm(Math.round(v.net-v.cost))}</td>`:''}</tr>`}).join('')}</table>`:'<p class="muted">No paid sales yet.</p>'}</div>
   <div class="panel"><h2>Low stock</h2>${low.length?`<table><tr><th>Product</th><th>Stock</th></tr>${low.slice(0,8).map(p=>`<tr><td>${p.sku?`<span class="pill" style="font-size:11px;font-weight:600">${esc(p.sku)}</span> `:''}${esc(p.name)}${hasOpts(p)?`<br><span class="muted" style="font-size:12px">${p.options.map(o=>(o.sku?'['+esc(o.sku)+'] ':'')+esc(o.name)+': '+(+o.stock||0)).join(' · ')}</span>`:''}</td><td>${stockPill(pst(p))}</td></tr>`).join('')}</table>`:'<p class="muted">All products are well stocked.</p>'}</div>
  </div>
  <div class="panel"><h2>🔔 Order alerts on this phone</h2><div id="alertsBox" class="muted">Checking…</div></div>`;
}
const prodBatches=pid=>(D().batches||[]).filter(b=>b.product_id===pid&&+b.qty_left>0);
const fifoVal=p=>{const bs=prodBatches(p.id);return bs.length?bs.reduce((a,b)=>a+(+b.qty_left||0)*(+b.unit_cost||0),0):Math.max(0,pst(p))*(+p.cost||0)};
const totalInvValue=()=>D().products.reduce((a,p)=>a+fifoVal(p),0);
function inventory(){
  const q=(window._iq||'').toLowerCase();
  const list=D().products.filter(p=>!q||p.name.toLowerCase().includes(q)||String(p.sku||'').toLowerCase().includes(q)||(p.options||[]).some(o=>String(o.sku||'').toLowerCase().includes(q))||catName(p.category).toLowerCase().includes(q));
  const units=D().products.reduce((a,p)=>a+Math.max(0,pst(p)),0),activeBatches=(D().batches||[]).filter(b=>+b.qty_left>0).length;
  return `<h1>Inventory</h1><p class="muted">Change stock, price or cost and it saves right away. Use <strong>Batches</strong> to receive stock with FIFO cost tracking.</p>
  ${isOwner()?`<div class="kpis" style="margin-bottom:16px"><div class="kpi"><span class="eyebrow">Units in stock</span><b>${units}</b></div><div class="kpi"><span class="eyebrow">Inventory value (FIFO)</span><b>${money(Math.round(totalInvValue()))}</b></div><div class="kpi"><span class="eyebrow">Active batches</span><b>${activeBatches}</b></div><div class="kpi"><span class="eyebrow">Products</span><b>${D().products.length}</b></div></div>`:''}
  <div class="row"><input id="iq" placeholder="Search product or barcode" value="${esc(window._iq||'')}"></div>
  <div class="panel"><table><tr><th>Product</th><th>Barcode</th><th>Price</th><th>Sale price</th><th>Sale ends</th>${isOwner()?'<th>Cost (FIFO)</th>':''}<th>Stock</th><th></th></tr>
  ${list.map(p=>{const bs=prodBatches(p.id),nextB=bs[0];return `<tr><td>${esc(p.name)}</td><td><input data-sku="${p.id}" value="${esc(p.sku||'')}" placeholder="—" style="width:130px"></td><td><input type="number" min="0" data-f="price" data-id="${p.id}" value="${p.price}"></td>
   <td><input type="number" min="0" data-f="salePrice" data-id="${p.id}" value="${p.salePrice||''}" placeholder="—"></td>
   <td><input type="date" data-f="saleEnds" data-id="${p.id}" value="${esc(p.saleEnds||'')}"></td>
   ${isOwner()?`<td><input type="number" min="0" step="0.01" data-f="cost" data-id="${p.id}" value="${p.cost??''}" placeholder="—">${bs.length?`<br><span class="muted" style="font-size:11px">Next: ${money(nextB.unit_cost)} · Val: ${money(Math.round(fifoVal(p)))}</span>`:''}</td>`:''}
   <td>${hasOpts(p)?p.options.map((o,i)=>`<label style="display:flex;gap:6px;align-items:center;font-size:13px;margin:2px 0"><span style="min-width:60px">${esc(o.name)}</span><input type="number" min="0" data-ostock="${i}" data-id="${p.id}" value="${+o.stock||0}" style="width:70px"></label>`).join(''):`<input type="number" min="0" data-f="stock" data-id="${p.id}" value="${p.stock}">`}</td>
   <td style="white-space:nowrap">${stockPill(pst(p))}${isOwner()?` <button class="sbtn" data-batches="${p.id}" style="margin-left:6px">Batches${bs.length?' ('+bs.length+')':''}</button>`:''}</td></tr>`}).join('')||`<tr><td colspan="${isOwner()?8:7}" class="muted">No products match.</td></tr>`}</table></div>`;
}
function batchModal(id){
  const p=D().products.find(x=>x.id===id);if(!p)return;
  const all=(D().batches||[]).filter(b=>b.product_id===id).sort((a,b)=>a.received_at-b.received_at);
  const active=all.filter(b=>+b.qty_left>0);
  $('#modalBox').innerHTML=`<h2 style="font-size:24px">FIFO Batches · ${esc(p.name)}</h2>
   <p class="muted" style="font-size:13px">Oldest batch is sold first (FIFO). Total on hand: <strong>${pst(p)}</strong> · Inventory value: <strong>${money(Math.round(fifoVal(p)))}</strong></p>
   <form class="panel" id="batchForm" style="margin-bottom:16px"><h3 style="margin:0 0 8px;font-size:16px">+ Receive new stock batch</h3>
    <div class="two">${hasOpts(p)?`<div class="field"><label>Option</label><select name="option" required>${p.options.map(o=>`<option value="${esc(o.name)}">${esc(o.name)} (${+o.stock||0} left)</option>`).join('')}</select></div>`:'<div></div>'}
    <div class="field"><label>Quantity *</label><input name="qty" type="number" min="1" value="1" required></div></div>
    <div class="two"><div class="field"><label>Unit cost (${esc(D().settings.currency)}) *</label><input name="cost" type="number" min="0" step="0.01" value="${p.cost??''}" required></div>
    <div class="field"><label>Supplier / note</label><input name="note" placeholder="e.g. Supplier invoice #12"></div></div>
    <button class="btn">Receive batch</button></form>
   ${all.length?`<table><tr><th>Received</th>${hasOpts(p)?'<th>Option</th>':''}<th>In</th><th>Left</th><th>Unit cost</th><th>Value</th><th>Note</th></tr>
   ${all.map(b=>{const isNext=active[0]&&active[0].id===b.id;return `<tr style="${+b.qty_left<=0?'opacity:.45':''}"><td>${date(+b.received_at)}${isNext?' <span class="pill s-ok">Next</span>':''}</td>${hasOpts(p)?`<td>${esc(b.option_name||'—')}</td>`:''}<td>${b.qty_in}</td><td><strong>${b.qty_left}</strong></td><td>${money(b.unit_cost)}</td><td>${money(Math.round((+b.qty_left||0)*(+b.unit_cost||0)))}</td><td class="muted" style="font-size:12px">${esc(b.note||'')}</td></tr>`}).join('')}</table>`:'<p class="muted">No batches recorded yet. Receive a batch above to start FIFO cost tracking.</p>'}
   <div class="row" style="margin-top:12px"><button class="sbtn" data-close-modal>Close</button></div>`;
  $('#modal').classList.add('open');
  $('#batchForm').onsubmit=async e=>{e.preventDefault();const f=e.target,btn=f.querySelector('.btn');btn.disabled=true;btn.textContent='Saving…';
    try{await L.receiveBatch(id,f.option?f.option.value:'',parseInt(f.qty.value)||1,+f.cost.value||0,f.note.value||'');
      await L.loadAdmin();render();batchModal(id);toast('Batch received')}
    catch(err){toast(err.message||'Could not receive batch');btn.disabled=false;btn.textContent='Receive batch'}};
}
function orderActionsHtml(o){
  if(o.status==='Returned')return '';
  const id=esc(o.id),hasRet=(o.returns||[]).length>0,btns=[];
  if(o.status==='Pending'){
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Paid">Mark Paid</button>`);
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Shipped">Mark Shipped</button>`);
    btns.push(`<button type="button" class="sbtn danger" data-setst="${id}" data-next="Cancelled">Cancel order</button>`);
  }else if(o.status==='Paid'){
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Shipped">Mark Shipped</button>`);
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Delivered">Mark Delivered</button>`);
    btns.push(`<button type="button" class="sbtn danger" data-setst="${id}" data-next="Cancelled">Cancel order</button>`);
  }else if(o.status==='Shipped'){
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Delivered">Mark Delivered</button>`);
    if(!hasRet)btns.push(`<button type="button" class="sbtn danger" data-setst="${id}" data-next="Cancelled">Cancel order</button>`);
  }else if(o.status==='Delivered'){
    if(!hasRet)btns.push(`<button type="button" class="sbtn danger" data-setst="${id}" data-next="Cancelled">Cancel order</button>`);
  }else if(o.status==='Cancelled'){
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Pending">Reopen</button>`);
  }
  return btns.join('');
}
function orderStatusHtml(o){
  if(o.status==='Returned')return '<span class="pill s-bad" title="All items returned &amp; refunded">Returned</span>';
  const id=esc(o.id),btns=[];
  if(o.status==='Pending'){
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Paid">Mark Paid</button>`);
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Shipped">Ship</button>`);
  }else if(o.status==='Paid'){
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Shipped">Ship</button>`);
  }else if(o.status==='Shipped'){
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Delivered">Delivered</button>`);
  }else if(o.status==='Cancelled'){
    btns.push(`<button type="button" class="sbtn" data-setst="${id}" data-next="Pending">Reopen</button>`);
  }
  return `<div class="row" style="gap:6px;margin:0;flex-wrap:wrap"><span class="pill ${stCls(o.status)}">${esc(o.status)}</span>${btns.join('')}</div>`;
}
const itemProd=i=>{if(!i)return null;const base=String(i.name||'').replace(/\s*\([^)]*\)\s*$/,'');return D().products.find(x=>(i.productId&&String(x.id)===String(i.productId))||(i.name&&(x.name===i.name||x.name===base)))};
const itemSku=i=>{if(i.sku)return i.sku;const p=itemProd(i);if(!p)return '';const op=i.option&&Array.isArray(p.options)&&p.options.find(o=>o.name===i.option);return (op&&op.sku)||p.sku||''};
const itemImg=(i,sz=32)=>{const p=itemProd(i),src=(p&&p.images&&p.images[0])||i.image||'';const box=`width:${sz}px;height:${sz}px;border-radius:4px;flex:none;overflow:hidden;background:var(--pearl)`;if(src)return `<img src="${esc(src)}" alt="" style="${box};object-fit:cover">`;if(p)return `<span style="${box};display:inline-block">${L.art(p.category)}</span>`;return ''};
function orderTable(list){
  return list.length?`<table><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Channel &amp; Payment</th><th>Total</th><th>Status</th><th></th></tr>
  ${list.map(o=>{const c=D().customers.find(c=>c.id===o.customerId)||{};const qty=(o.items||[]).reduce((a,i)=>a+(+i.qty||0),0);const due=toCollect(o);const desc=(o.items||[]).map(i=>{const sk=itemSku(i),im=itemImg(i,32);return `<div style="display:flex;align-items:center;gap:6px;margin-top:4px">${im}<span>${sk?`<span class="pill" style="font-size:11px;font-weight:600">${esc(sk)}</span> `:''}${esc(i.name)} × ${i.qty}</span></div>`}).join('');
    return `<tr><td><strong>${o.id}</strong>${o.refunded?`<br><span class="pill s-bad" style="font-size:11px">−${money(o.refunded)} ref.</span>`:''}</td>
    <td style="white-space:nowrap">${date(o.created)}</td>
    <td>${esc(c.name||'Walk-in')}${c.phone?`<br><span class="muted" style="font-size:12px">${esc(c.phone)}</span>`:''}</td>
    <td>${qty} pc${qty===1?'':'s'}${desc?`<div class="muted" style="font-size:12px">${desc}</div>`:''}</td>
    <td><span class="pill">${esc(o.channel||'Online')}</span>${o.zone?` <span class="muted" style="font-size:12px">${esc(o.zone)}</span>`:''}<br><span class="muted" style="font-size:12px">${esc(o.payment||'Cash on delivery')}${isCOD(o)&&due>0&&o.status!=='Cancelled'?' · collect '+money(due):''}</span></td>
    <td><strong>${money(o.total)}</strong></td>
    <td>${orderStatusHtml(o)}</td>
    <td><button class="sbtn" data-order="${o.id}">View</button></td></tr>`}).join('')}</table>`:'<p class="muted">No orders match.</p>';
}
function orders(){
  const f=window._of||'',q=(window._oq||'').toLowerCase();
  const counts=STATUSES.reduce((m,s)=>{m[s]=D().orders.filter(o=>o.status===s).length;return m},{});
  const list=[...D().orders].filter(o=>{
    if(f&&o.status!==f)return false;
    if(!q)return true;
    const c=D().customers.find(c=>c.id===o.customerId)||{};
    return [o.id,c.name,c.phone,c.email,o.address,o.zone,o.channel,o.tracking,o.payment,...(o.items||[]).map(i=>i.name+' '+itemSku(i))].join(' ').toLowerCase().includes(q);
  }).sort((a,b)=>b.created-a.created);
  const on='background:var(--sage-deep);color:#fff;border-color:var(--sage-deep)';
  return `<h1>Orders</h1>
  <p class="muted" style="margin-top:0">Track online and manual orders from Pending → Shipped → Delivered. Use the status buttons to advance, reopen, or cancel and restock an order.</p>
  <div class="row" style="gap:6px;margin-bottom:12px">
   <button type="button" class="sbtn" data-of="" style="${!f?on:''}">All (${D().orders.length})</button>
   ${STATUSES.map(s=>`<button type="button" class="sbtn" data-of="${s}" style="${f===s?on:''}">${s} (${counts[s]})</button>`).join('')}
  </div>
  <div class="row"><input id="oq" placeholder="Search order #, customer, phone, barcode or area" value="${esc(window._oq||'')}"></div>
  <div class="panel">${orderTable(list)}</div>`;
}
let custTab='customers';
function customers(){
  const tab=(k,icon,label,n)=>`<button type="button" class="ptab ${custTab===k?'on':''}" data-ctab="${k}"><span style="font-size:24px;line-height:1">${icon}</span><strong>${label}</strong><span class="muted" style="font-size:13px">${n}</span></button>`;
  const unseen=unseenMsgs();
  if(custTab==='messages'){
    const latest=D().messages.reduce((a,m)=>Math.max(a,+m.created||0),0);
    try{localStorage.setItem('eclat_seen_msg',String(Math.max(latest,Date.now())))}catch(e){}
    setTimeout(drawNav,0);
  }
  const q=(window._cq||'').toLowerCase();
  const list=D().customers.filter(c=>!q||[c.name,c.email,c.phone,c.city,c.notes].join(' ').toLowerCase().includes(q));
  const custPanel=`<div class="row"><input id="cq" placeholder="Search name, phone, email or city" value="${esc(window._cq||'')}"></div>
  <div class="panel"><table><tr><th>Name</th><th>Email</th><th>City</th><th>Orders</th><th>Paid spent</th><th>Since</th><th></th></tr>
  ${list.map(c=>{const os=sales().filter(o=>o.customerId===c.id),paid=os.filter(isPaidOrder);return `<tr><td>${esc(c.name)}</td><td>${esc(c.email)}</td><td>${esc(c.city||'')}</td><td>${os.length}</td><td>${money(paid.reduce((a,o)=>a+net(o),0))}</td><td>${date(c.created)}</td><td><button class="sbtn" data-cust="${c.id}">View</button></td></tr>`}).join('')||'<tr><td colspan="7" class="muted">No customers match.</td></tr>'}</table></div>`;
  const msgPanel=`<div class="panel"><h2>Contact messages (${D().messages.length})</h2>${D().messages.slice().reverse().map(m=>`<div style="padding:10px 0;border-bottom:1px solid var(--hairline);display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><strong>${esc(m.name)}</strong> · <a class="link" href="mailto:${esc(m.email)}">${esc(m.email)}</a> · <span class="muted" style="font-size:13px">${date(m.created)}${m.order?' · order '+esc(m.order):''}</span><br>${esc(m.message)}</div>${m.id?`<button class="sbtn danger" data-msgdel="${m.id}">Delete</button>`:''}</div>`).join('')||'<span class="muted">None yet.</span>'}</div>`;
  const subPanel=`<div class="panel"><h2>Newsletter subscribers (${D().subscribers.length})</h2>${D().subscribers.length?`<div style="display:flex;gap:8px;flex-wrap:wrap">${D().subscribers.map(s=>`<span class="pill" style="display:inline-flex;align-items:center;gap:6px">${esc(s.email)}${s.id?`<button type="button" data-subdel="${s.id}" aria-label="Remove ${esc(s.email)}" style="border:0;background:none;cursor:pointer;color:var(--ink-muted);padding:0;font-size:13px">✕</button>`:''}</span>`).join('')}</div>`:'<span class="muted">None yet.</span>'}</div>`;
  return `<h1>Customers</h1>
  <div class="ptabs">${tab('customers','👩‍💼','Customers',D().customers.length+' total')}${tab('messages','💬','Messages',unseen?unseen+' new':D().messages.length+' total')}${tab('newsletter','✉️','Newsletter',D().subscribers.length+' subscribers')}</div>
  ${custTab==='messages'?msgPanel:custTab==='newsletter'?subPanel:custPanel}`;
}
/* every category that has sale prices: how much off, until when, live or ended, and a button to end it */
document.addEventListener('input',e=>{if(e.target.form&&e.target.form.id==='saleForm')salePreview()});
document.addEventListener('change',e=>{if(e.target.form&&e.target.form.id==='saleForm')salePreview()});
function salesTable(){
  const by={};
  D().products.filter(p=>p.salePrice&&+p.salePrice<+p.price).forEach(p=>{(by[p.category]=by[p.category]||[]).push(p)});
  const ids=Object.keys(by);
  if(!ids.length)return '<h2>Sales running</h2><p class="muted" style="margin:0">No sale is running right now. Use the form above to start one.</p>';
  return `<h2>Sales running</h2><table><tr><th>Category</th><th>Products</th><th>Discount</th><th>Ends</th><th>Status</th><th></th></tr>${ids.map(c=>{
    const ps=by[c],pc=ps.map(p=>Math.round((1-p.salePrice/p.price)*100)),lo=Math.min(...pc),hi=Math.max(...pc),ends=[...new Set(ps.map(p=>p.saleEnds||''))],live=ps.filter(p=>L.onSale(p)).length;
    return `<tr><td><strong>${esc(catName(c))}</strong></td><td>${ps.length}</td><td>${lo===hi?lo+'% off':lo+'–'+hi+'% off'}</td><td>${ends.map(e=>e?gcDate(e):'no end date').join(', ')}</td><td>${live===ps.length?'<span class="pill s-ok">Live</span>':live?'<span class="pill s-warn">'+live+' live</span>':'<span class="pill">Ended</span>'}</td><td><button class="sbtn danger" data-endcat="${esc(c)}">End sale</button></td></tr>`}).join('')}</table>${ids.length>1?'<p style="margin:12px 0 0"><button class="sbtn danger" id="endSale">End all sales</button></p>':''}`}
let promoTab='sale';
const liveCode=p=>p.active&&(!p.ends||p.ends>=L.today())&&(!p.starts||p.starts<=L.today())&&(!p.maxUses||p.uses<p.maxUses);
function promotions(){
  const saleCats=new Set(D().products.filter(p=>L.onSale(p)).map(p=>p.category)).size,
        nCodes=D().promos.filter(liveCode).length,
        nCards=D().giftCards.filter(g=>+g.balance>0&&!gcExpired(g)).length;
  const tab=(k,icon,label,n)=>`<button type="button" class="ptab ${promoTab===k?'on':''}" data-ptab="${k}"><span style="font-size:24px;line-height:1">${icon}</span><strong>${label}</strong><span class="muted" style="font-size:13px">${n}</span></button>`;
  return `<h1>Discounts &amp; sales</h1>
  <div class="ptabs">${tab('sale','🏷️','Category sale',saleCats?saleCats+' running':'none running')}${tab('codes','🎟️','Discount codes',nCodes+' live')}${tab('cards','🎁','Gift cards',nCards+' active')}</div>
  ${promoTab==='codes'?codesPanel():promoTab==='cards'?cardsPanel():salePanel()}`;
}
function codesPanel(){return `
  <div class="panel"><h2>Discount codes</h2><p class="muted" style="margin-top:0">Customers type a code at checkout to get money off. Fill the boxes and press <strong>Create code</strong>. Tick or untick <strong>Active</strong> in the list to switch a code on or off.</p>
   <form class="row" id="promoNew"><input name="code" placeholder="CODE" required style="text-transform:uppercase"><select name="type"><option value="percent">% off</option><option value="fixed">${esc(D().settings.currency)} off</option></select>
    <input name="value" type="number" min="1" placeholder="Value" required style="width:90px"><input name="minOrder" type="number" min="0" placeholder="Min. order" style="width:110px" title="Minimum order amount (optional)"><input name="maxUses" type="number" min="1" placeholder="Max uses" style="width:100px" title="Total number of uses allowed (optional)">
    <label class="muted" style="font-size:13px">Starts <input name="starts" type="date"></label><label class="muted" style="font-size:13px">Ends <input name="ends" type="date"></label><label class="muted" style="font-size:13px"><input type="checkbox" name="once"> Once per customer</label><button class="btn">Create code</button></form>
   <table><tr><th>Code</th><th>Discount</th><th>Rules</th><th>Dates</th><th>Used</th><th>Active</th><th></th></tr>
   ${D().promos.map(p=>{const live=p.active&&(!p.ends||p.ends>=L.today())&&(!p.starts||p.starts<=L.today())&&(!p.maxUses||p.uses<p.maxUses);return `<tr><td><strong>${esc(p.code)}</strong>${live?' <span class="pill s-ok">Live</span>':' <span class="pill">Off</span>'}</td><td>${p.type==='percent'?p.value+'%':money(p.value)}</td>
    <td style="font-size:13px">${[p.minOrder?'min '+money(p.minOrder):'',p.maxUses?'max '+p.maxUses+' uses':'',p.oncePerCustomer?'once per customer':''].filter(Boolean).join(' · ')||'—'}</td><td style="font-size:13px">${p.starts||'…'} → ${p.ends||'…'}</td><td>${p.uses||0}${p.maxUses?' / '+p.maxUses:''}</td>
    <td><input type="checkbox" data-pact="${p.id}" ${p.active?'checked':''} aria-label="Active"></td><td><button class="sbtn danger" data-pdel="${p.id}">Delete</button></td></tr>`}).join('')}</table></div>
`}
function salePanel(){
  const n=c=>D().products.filter(p=>!c||p.category===c).length;
  return `
  <div class="panel"><h2>Put a category on sale</h2>
   <p class="muted" style="margin-top:0">Choose the products, choose how much off, and press <strong>Start sale</strong>. The shop shows the old price crossed out. You can stop it at any time from the list below.</p>
   <form id="saleForm">
    <div class="field"><label>1 · Which products?</label><select name="cat"><option value="">All products (${n('')})</option>${CATEGORIES.map(c=>`<option value="${c.id}">${esc(c.name)} (${n(c.id)})</option>`).join('')}</select></div>
    <div class="field"><label>2 · How much off?</label>
     <div class="row" style="margin:0 0 8px">${[10,20,30,50].map(v=>`<button type="button" class="sbtn" data-pct="${v}">${v}%</button>`).join('')}</div>
     <input name="pct" type="number" min="1" max="90" placeholder="or type your own, e.g. 15" required></div>
    <div class="field"><label>3 · Last day of the sale <span class="muted">(optional)</span></label><input name="ends" type="date"><span class="muted" style="font-size:13px">Leave it empty and the sale stays on until you press <strong>End sale</strong>.</span></div>
    <p id="salePrev" class="muted" style="font-size:14px;min-height:20px"></p>
    <button class="btn">Start sale</button>
   </form></div>
  <div class="panel">${salesTable()}</div>`;
}
function salePreview(){const f=$('#saleForm'),box=$('#salePrev');if(!f||!box)return;
  const c=f.cat.value,pct=+f.pct.value,ps=D().products.filter(p=>!c||p.category===c);
  if(!pct||pct<1||pct>90){box.textContent='';return}
  const ex=ps[0],had=ps.filter(p=>p.salePrice&&+p.salePrice<+p.price).length;
  box.innerHTML=ps.length?`${ps.length} product${ps.length===1?'':'s'} will be ${pct}% cheaper — for example <strong>${esc(ex.name)}</strong> goes from ${money(ex.price)} to <strong>${money(Math.round(ex.price*(100-pct)/100))}</strong>.${had?` <span style="color:var(--danger)">${had} already ${had===1?'has':'have'} a sale price, which will be replaced.</span>`:''}`:'There are no products in this category.'}
function cardsPanel(){return `
  <div class="panel"><div class="row" style="justify-content:space-between;margin:0 0 8px"><h2 style="margin:0">Gift cards</h2><a class="sbtn" href="#storefront">Edit gift card profile</a></div><p class="muted" style="font-size:13px">Customers pay with a gift card at online checkout or in POS. Cards sold online, store credit from returns and cards you issue here all appear below. Every card is valid for one year from the purchase date.</p>
   <form class="row" id="gcNew"><input name="amount" type="number" min="1" step="0.01" placeholder="Amount" required style="width:100px"><input name="to" placeholder="For (name)"><input name="email" placeholder="Phone or email"><input name="note" placeholder="Note, e.g. paid cash in store"><button class="btn">Issue gift card</button></form>
   ${D().giftCards.length?`<table><tr><th>Code</th><th>Amount</th><th>Balance</th><th>Valid until</th><th>For</th><th>From / note</th><th>Order</th><th></th></tr>${[...D().giftCards].reverse().map(g=>{const w=giftWaiting(g);return `<tr><td><strong>${esc(g.code)}</strong>${w?' <span class="pill s-warn">awaiting order payment</span>':''}</td><td>${money(g.amount)}</td><td>${+g.balance>0?(gcExpired(g)?'<span class="muted">'+money(g.balance)+' · expired</span>':money(g.balance)):'<span class="muted">used</span>'}</td><td>${gcDate(g.expires)}</td><td>${esc(g.to||'')}${g.email?' · '+esc(g.email):''}</td><td style="font-size:13px">${esc(g.from||'')}${g.message?' · '+esc(g.message):''}</td><td>${esc(g.orderId||'')}</td><td>${+g.balance>0?`<button class="sbtn" data-gprint="${esc(g.code)}">Print card</button>`:''}</td></tr>`}).join('')}</table>`:'<p class="muted">None yet.</p>'}</div>`}
function reports(){
  const {s,paid,rev,codOpen,codVal,byCat,grossTotal,discTotal,netProdTotal,costed,cogs,uncosted,profit,margin,invVal,giftCardSales,shippingCollected,topByRev}=financeSummary();
  const days=[...Array(14)].map((_,i)=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-13+i);return d});
  const perDay=days.map(d=>paid.filter(o=>{const x=new Date(o.created);x.setHours(0,0,0,0);return +x===+d}).reduce((a,o)=>a+net(o),0));
  const max=Math.max(...perDay,1),top=topByRev.slice(0,15);
  return `<h1>Reports</h1>
  <div class="kpis"><div class="kpi"><span class="eyebrow">Collected revenue</span><b>${money(rev)}</b></div><div class="kpi"><span class="eyebrow">Paid orders</span><b>${paid.length}</b></div>
   <div class="kpi"><span class="eyebrow">Avg. paid order</span><b>${money(paid.length?Math.round(rev/paid.length):0)}</b></div><div class="kpi"><span class="eyebrow">Open COD (${codOpen.length})</span><b>${money(codVal)}</b></div></div>
  <p class="muted" style="font-size:13px;margin-top:-12px">Collected revenue includes Paid, Delivered, In-store &amp; prepaid orders after refunds (${money(s.reduce((a,o)=>a+(+o.refunded||0),0))} refunded). Shipping/COD fees: ${money(Math.round(shippingCollected))}. Gift cards sold: ${money(Math.round(giftCardSales))} · redeemed: ${money(paid.reduce((a,o)=>a+(+o.giftUsed||0),0))}.</p>
  <div class="panel"><h2>FIFO Profit &amp; Cost Summary (collected orders)</h2>
   <table><tr><th>Gross sales (items)</th><th>Discounts</th><th>Net item sales</th>${uncosted?`<th>Costed sales</th>`:''}<th>FIFO Cost (COGS)</th><th>Gross Profit</th><th>Margin</th><th>Inventory on hand</th></tr>
   <tr><td>${money(Math.round(grossTotal))}</td><td>−${money(Math.round(discTotal))}</td><td><strong>${money(Math.round(netProdTotal))}</strong></td>${uncosted?`<td>${money(Math.round(costed))}</td>`:''}<td>−${money(Math.round(cogs))}</td><td><strong style="color:var(${profit>=0?'--success':'--danger'})">${sm(Math.round(profit))}</strong></td><td>${margin}%</td><td>${money(Math.round(invVal))}</td></tr></table>
   ${uncosted?`<p class="muted" style="font-size:13px;margin:8px 0 0">${uncosted} sold unit(s) had no cost price set (excluded from Costed sales &amp; Profit) — receive batches or set costs in Inventory to include them.</p>`:''}</div>
  <div class="panel"><h2>Collected revenue · last 14 days</h2><div class="bars" style="margin-bottom:24px">${perDay.map((v,i)=>`<div style="height:${Math.max(0,v)/max*100}%" title="${days[i].toLocaleDateString('en-GB')}: ${money(v)}"><span>${days[i].getDate()}</span></div>`).join('')}</div></div>
  <div class="panel"><h2>Product performance (Sold · Discounts · FIFO Cost · Profit)</h2>${top.length?`<table><tr><th>Product</th><th>Sold</th><th>Gross</th><th>Discounts</th><th>Net</th><th>FIFO Cost</th><th>Profit</th><th>Margin</th></tr>${top.map(([n,v])=>{const noCost=v.uncosted>0&&v.cost===0;const pf=v.net-v.cost,mg=v.net>0?Math.round(pf/v.net*100):0;return `<tr><td>${esc(n)}</td><td>${v.qty}</td><td>${money(Math.round(v.gross))}</td><td>${v.disc?'−'+money(Math.round(v.disc)):'—'}</td><td>${money(Math.round(v.net))}</td><td>${noCost?'<span class="muted">No cost</span>':money(Math.round(v.cost))}</td><td>${noCost?'<span class="muted">—</span>':`<strong>${sm(Math.round(pf))}</strong>`}</td><td>${noCost?'<span class="muted">—</span>':mg+'%'}</td></tr>`}).join('')}</table>`:'<p class="muted">No sales yet.</p>'}</div>
  <div class="panel"><h2>Collected revenue by channel</h2><table><tr><th>Channel</th><th>Orders</th><th>Revenue</th></tr>${Object.entries(paid.reduce((m,o)=>{const k=(o.channel||'Online').split(' · ')[0];m[k]=m[k]||[0,0];m[k][0]++;m[k][1]+=net(o);return m},{})).map(([k,[n,v]])=>`<tr><td>${k}</td><td>${n}</td><td>${money(v)}</td></tr>`).join('')}</table></div>
  <div class="panel"><h2>Cash to collect</h2><p>${money(codVal)} <span class="muted">in ${codOpen.length} open cash-on-delivery order(s)</span></p></div>
  <div class="panel"><h2>Revenue by category</h2><table><tr><th>Category</th><th>Revenue</th></tr>${Object.entries(byCat).sort((a,b)=>b[1]-a[1]).map(([c,v])=>`<tr><td>${c}</td><td>${money(Math.round(v))}</td></tr>`).join('')}</table></div>
  <button class="sbtn" id="csv">Download orders (CSV)</button>`;
}
function settings(){const s=D().settings,samples=D().products.filter(p=>/^Sample/.test(p.name));
  return `<h1>Settings</h1><form class="panel" id="setForm" style="max-width:560px"><h2>Shop</h2>
  <div class="two"><div class="field"><label>Currency symbol</label><input name="currency" value="${esc(s.currency)}"></div>
  <div class="field"><label>Shipping fee</label><input name="shipping" type="number" min="0" value="${s.shipping}"></div></div>
  <div class="two"><div class="field"><label>Free shipping from</label><input name="freeShipping" type="number" min="0" value="${s.freeShipping}"></div>
  <div class="field"><label>Cash on delivery fee (0 = none)</label><input name="codFee" type="number" min="0" value="${s.codFee||0}"></div></div>
  <div class="field"><label>WhatsApp number for orders (Israel: 972 + number, e.g. 972501234567 — a local 050-123-4567 also works)</label><input name="whatsapp" inputmode="tel" value="${esc(s.whatsapp||'')}"></div>
  <div class="field"><label>Delivery areas — one per line as <em>Area = fee</em>. Leave empty to use the single shipping fee above.</label><textarea name="zones" rows="5" placeholder="Beirut = 3&#10;Mount Lebanon = 4&#10;North = 5&#10;South = 5&#10;Bekaa = 5">${esc((s.zones||[]).map(z=>z.name+' = '+z.fee).join('\n'))}</textarea>
   <span class="muted" style="font-size:12px">Customers pick their area at checkout. Free shipping above still applies.</span></div>
  <button class="btn">Save settings</button></form>
  <div class="panel" style="max-width:560px"><h2>Team</h2><p class="muted" style="font-size:13px"><strong>Owner</strong>: everything. <strong>Staff</strong>: orders, POS, products, inventory, customers — no settings, storefront, promotions or reports.<br>Enter an email and password to create a new login right here (requires the <code>team-user</code> Edge Function), or leave password empty if their Supabase login already exists.</p>
   <table>${(D().team||[]).map(a=>`<tr><td>${esc(a.email)}</td><td>${esc(a.role||'owner')}</td><td style="text-align:right">${a.email===(window._me||'').toLowerCase()?'<span class="muted">you</span>':`<button class="sbtn danger" data-tdel="${esc(a.email)}">Remove</button>`}</td></tr>`).join('')}</table>
   <form class="row" id="teamForm" style="margin-top:12px" autocomplete="off"><input name="email" type="email" placeholder="email@example.com" required><input name="password" type="password" minlength="8" placeholder="Password (min 8 chars)" autocomplete="new-password"><select name="role"><option value="staff">Staff</option><option value="owner">Owner</option></select><button class="btn">Add</button></form></div>
  <div class="panel" style="max-width:560px"><h2>Backup</h2><p class="muted" style="font-size:13px">Downloads every product, order, customer, discount code, gift card, FIFO batch, message, subscriber, audit log and your settings into one file. Do this every week and keep the files somewhere safe (Google Drive, email to yourself). The free Supabase plan has no automatic backups.</p>
   <button class="btn" id="backupBtn">Download full backup</button>${localStorage.getItem('eclat_last_backup')?`<span class="muted" style="font-size:13px;margin-left:8px">Last backup from this computer: ${esc(localStorage.getItem('eclat_last_backup'))}</span>`:''}</div>
  <div class="panel" style="max-width:560px"><h2>Security &amp; Compliance (ISO 27001)</h2>
   <table>
    <tr><td>Database hardening (<code>ECLAT-UPGRADE-11.sql</code>)</td><td id="secDb" style="text-align:right"><span class="muted">Checking…</span></td></tr>
    <tr><td>Session &amp; login protection (30m idle + cooldown)</td><td style="text-align:right"><span class="pill s-ok">Active</span></td></tr>
    <tr><td>Strict CSP &amp; CDN Integrity (SRI)</td><td style="text-align:right"><span class="pill s-ok">Active</span></td></tr>
    <tr><td>Team access review (${(D().team||[]).length} member${(D().team||[]).length===1?'':'s'})</td><td style="text-align:right"><a class="link" href="#activity">Activity log →</a></td></tr>
   </table></div>
  ${samples.length?`<div class="panel" style="max-width:560px"><h2>Sample products (${samples.length})</h2><p class="muted">Products named "Sample · …" are placeholders. Edit them into MONCLLÉRA's real pieces or delete them.</p><div class="row" style="margin:0"><button class="sbtn" id="viewSamples">View sample products</button><button class="sbtn danger" id="delSamples">Delete all sample products</button></div></div>`:''}
  <div class="panel" style="max-width:560px"><h2>Account</h2><p class="muted">Signed in as ${esc(window._me||'')} · Version ${esc(L.VERSION||'1.1')}</p><button class="sbtn" id="logout">Sign out</button></div>`}

/* ---------- storefront content ---------- */
let sfTab='texts';
const imgField=(key,label,val,hint='')=>`<div class="field"><label>${label}</label><div class="row" style="margin:0">${val?`<img src="${esc(val)}" alt="" style="width:80px;height:60px;object-fit:cover;border-radius:4px">`:'<span class="muted" style="font-size:13px">Drawn artwork (no photo)</span>'}
  <input type="file" accept="image/*" data-cimg="${key}">${val?`<button type="button" class="sbtn" data-cimgdel="${key}">Remove</button>`:''}</div>${hint?`<p class="muted" style="font-size:12px;margin:4px 0 0">${hint}</p>`:''}</div>`;
const vidField=(key,label,val,hint='')=>`<div class="field"><label>${label}</label><div class="row" style="margin:0">${val?`<video src="${esc(val)}" muted style="width:120px;height:68px;object-fit:cover;border-radius:4px"></video>`:'<span class="muted" style="font-size:13px">Built-in film (no upload)</span>'}
  <input type="file" accept="video/mp4,video/webm" data-cvid="${key}">${val?`<button type="button" class="sbtn" data-cimgdel="${key}">Remove</button>`:''}</div>${hint?`<p class="muted" style="font-size:12px;margin:4px 0 0">${hint}</p>`:''}</div>`;
function storefront(){const c=D().settings.content,f=(k,l,rows)=>rows?`<div class="field"><label>${l}</label><textarea name="${k}" rows="${rows}">${esc(c[k]||'')}</textarea></div>`:`<div class="field"><label>${l}</label><input name="${k}" value="${esc(c[k]||'')}"></div>`;
  const tab=(k,icon,label,n)=>`<button type="button" class="ptab ${sfTab===k?'on':''}" data-sftab="${k}"><span style="font-size:24px;line-height:1">${icon}</span><strong>${label}</strong><span class="muted" style="font-size:13px">${n}</span></button>`;
  const nPic=stripItems().filter(x=>x.active!==false).length,nCamp=camps().filter(x=>campState(x)[0]==='Live').length;
  const header=`<h1>Storefront</h1><p class="muted">Everything customers see and read on the website. Changes go live as soon as you save. <a class="link" href="index.html" target="_blank">Open the store</a></p>
  <div class="ptabs">${tab('texts','✨','Texts & sections',CATEGORIES.length+' categories')}${tab('strip','🖼️','Home pictures',nPic?nPic+' showing':'main photo only')}${tab('campaigns','📣','Campaigns / Banners',nCamp?nCamp+' live':'none live')}</div>`;
  if(sfTab==='strip')return header+stripPage(true);
  if(sfTab==='campaigns')return header+campaigns(true);
  return header+`
  <form id="cmsForm">
  <div class="panel" style="max-width:720px"><h2>Top of the home page</h2>
   <div class="field"><label>Announcement bar</label><input name="announcement" value="${esc(D().settings.announcement||'')}"></div>
   ${f('heroEyebrow','Small line above the title')}${f('heroTitle','Big title')}${f('heroText','Text under the title',3)}
   ${imgField('heroImage','Main photo',c.heroImage,'Recommended: 1200 × 1200 px (1:1 square) or 1200 × 900 px (4:3). Auto-resized to max 1200 px.')}${vidField('heroVideo','Hero video (optional)',c.heroVideo,'MP4 or WebM, under 30 MB, about 10–20 seconds, silent, looping. Plays on the home page instead of the built-in film. Leave empty to use the built-in film.')}
   ${f('promises','Promise strip — one per line as Title|short text',5)}</div>
  <div class="panel" style="max-width:720px"><h2>Story block (home page)</h2>${f('storyEyebrow','Small line')}${f('storyTitle','Title')}${f('storyText','Text (blank line = new paragraph)',4)}${imgField('storyImage','Photo',c.storyImage,'Recommended: 960 × 1200 px (4:5 portrait). Auto-resized to max 1200 px.')}</div>
  <div class="panel" style="max-width:720px"><h2>About page</h2>${f('aboutTitle','Title')}${f('aboutText','Text (blank line = new paragraph)',8)}${imgField('aboutImage','Photo',c.aboutImage,'Recommended: 960 × 1200 px (4:5 portrait). Auto-resized to max 1200 px.')}</div>
  <div class="panel" style="max-width:720px"><h2>Product pages</h2>${f('productFeatures','Bullet points under every product — one per line',4)}</div>
  <div class="panel" style="max-width:720px"><h2>Gift card profile</h2>
   <div class="two">${f('giftEyebrow','Small line above the title')}${f('giftTitle','Title')}</div>
   ${f('giftSubtitle','Subtitle')}
   ${imgField('giftImage','Card photo (optional)',c.giftImage,'Recommended: 1200 × 750 px (1.6:1 landscape) or 1000 × 1000 px (1:1 square). Auto-resized to max 1200 px.')}
   <div class="two"><div class="field"><label>Card colour (when no photo)</label><select name="giftColor">${[['#E9C1BA','Blush pink'],['#C9DCC6','Sage green'],['#F7F3EC','Warm pearl'],['#2E2A26','Charcoal dark']].map(([v,n])=>`<option value="${v}" ${(c.giftColor||'#E9C1BA')===v?'selected':''}>${n}</option>`).join('')}</select></div>
    ${f('giftAmounts','Amounts (comma-separated)')}</div>
   ${f('giftNote','Description under the button',3)}</div>
  <div class="panel" style="max-width:720px;background:var(--pearl)"><h2>Legal pages</h2><p class="muted" style="margin:0">The three pages below (Returns, Shipping, Terms) start with sensible draft texts. <strong>Please read them, change anything that is not how you really work</strong> (for example the delivery days or the 14-day return time), and ask a lawyer to check them before you rely on them.</p></div>
  <div class="panel" style="max-width:720px"><h2>Returns &amp; Refunds page</h2>${f('returnsTitle','Title')}${f('returnsText','Text — blank line between sections; a short first line becomes the heading',14)}</div>
  <div class="panel" style="max-width:720px"><h2>Shipping &amp; Delivery page</h2>${f('shippingTitle','Title')}${f('shippingText','Text — blank line between sections; a short first line becomes the heading',12)}</div>
  <div class="panel" style="max-width:720px"><h2>Terms of Sale page</h2>${f('termsTitle','Title')}${f('termsText','Text — blank line between sections; a short first line becomes the heading',14)}</div>
  <div class="panel" style="max-width:720px"><h2>Business details (shown at the bottom of every page)</h2><p class="muted" style="font-size:13px">Many countries expect a shop to show who it is. Fill in what applies to you; empty boxes are not shown.</p>${f('bizName','Legal business name')}${f('bizAddress','Address')}<div class="two">${f('bizReg','Registration number')}${f('bizVat','VAT number (if you have one)')}</div>${f('priceNote','Price note shown at checkout, for example: Prices include VAT')}</div>
  <div class="panel" style="max-width:720px"><h2>Privacy policy page</h2>${f('privacyTitle','Title')}${f('privacyText','Text — blank line between sections; a short first line becomes the section heading',14)}</div>
  <div class="panel" style="max-width:720px"><h2>Contact &amp; social</h2>${f('email','Email')}<div class="two">${f('instagram','Instagram (@handle or link)')}${f('tiktok','TikTok (@handle or link)')}</div>
   ${f('contactNote','Note on the contact page')}${f('footerText','Footer text',2)}${f('receiptFooter','Bottom line of printed till receipts (e.g. return policy)',2)}<p class="muted" style="font-size:13px">The WhatsApp number is in Settings.</p></div>
  <button class="btn">Save storefront</button></form>
  <div class="panel" style="max-width:720px;margin-top:24px"><h2>Categories</h2><p class="muted" style="font-size:13px">Shown in the menu and on the home page, in this order. A photo replaces the drawn icon. Recommended category photo: 800 × 800 px (1:1 square).</p>
   <table>${CATEGORIES.map((k,i)=>{const n=D().products.filter(p=>p.category===k.id).length;return `<tr><td style="width:60px">${k.image?`<img src="${esc(k.image)}" alt="" style="width:48px;height:48px;object-fit:cover;border-radius:4px">`:''}</td>
    <td><input data-catname="${i}" value="${esc(k.name)}"></td><td class="muted" style="font-size:13px">${n} products</td>
    <td style="white-space:nowrap;text-align:right"><label class="sbtn" style="display:inline-flex;align-items:center">Photo<input type="file" accept="image/*" data-catimg="${i}" hidden></label>
     <button class="sbtn" data-catmv="${i}" data-d="-1" ${i?'':'disabled'}>↑</button><button class="sbtn" data-catmv="${i}" data-d="1" ${i<CATEGORIES.length-1?'':'disabled'}>↓</button>
     <button class="sbtn danger" data-catdel="${i}" ${n?'disabled title="Move its products to another category first"':''}>Delete</button></td></tr>`}).join('')}</table>
   <form class="row" id="catNew" style="margin-top:12px"><input name="name" placeholder="New category, e.g. Hair accessories" required><button class="btn">Add category</button></form></div>`}
function cmsSync(){const f=$('#cmsForm');if(!f)return;const d=Object.fromEntries(new FormData(f));D().settings.announcement=d.announcement;delete d.announcement;Object.assign(D().settings.content,d)}
function saveCats(){cmsSync();D().settings.categories=CATEGORIES.map(c=>({...c}));L.save();render()}

/* ---------- POS: in-store till + manual (Instagram / WhatsApp / phone) orders ---------- */
const PAY_METHODS=['Cash','Card','Bank transfer','Whish','OMT'];
const r2=n=>Math.round((+n||0)*100)/100;
const sm=v=>v<-0.004?'−'+money(-v):money(v); /* signed money */
const ld=t=>{try{return new Date(+t).toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'})}catch(e){const x=new Date(+t);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}};
const pos={mode:'store',cart:[],q:'',discType:'$',discVal:'',zone:'',f:{},pays:[{method:'Cash',amount:''}],manualPay:'Cash on delivery',received:'',gift:null,idemKey:''};
function posReset(){Object.assign(pos,{cart:[],q:'',discType:'$',discVal:'',zone:'',f:{},pays:[{method:'Cash',amount:''}],manualPay:'Cash on delivery',received:'',gift:null,idemKey:''})}
function posFillCust(c){if(!c)return;
  pos.f.name=c.name||pos.f.name||'';pos.f.phone=c.phone||pos.f.phone||'';pos.f.city=c.city||pos.f.city||'';
  const last=[...D().orders].filter(o=>o.customerId===c.id&&o.channel!=='In-store').sort((a,b)=>b.created-a.created)[0];
  if(last){if(!pos.f.address&&last.address)pos.f.address=last.address.split(',')[0].trim();if(!pos.zone&&last.zone)pos.zone=last.zone}
  render();toast('Filled details for '+c.name)}
function posTotals(){const s=D().settings,manual=pos.mode==='manual';
  const sub=r2(pos.cart.reduce((a,l)=>a+l.price*l.qty,0));
  const lineDisc=r2(pos.cart.reduce((a,l)=>a+Math.min(Math.max(+l.disc||0,0),l.price*l.qty),0));
  const v=Math.max(0,+pos.discVal||0),rest=Math.max(0,sub-lineDisc);
  const orderDisc=Math.min(r2(pos.discType==='%'?rest*Math.min(v,100)/100:v),rest);
  const disc=r2(lineDisc+orderDisc);
  const zs=s.zones||[],z=zs.find(x=>x.name===pos.zone),fee=zs.length?(z?+z.fee||0:0):s.shipping;
  const prepaid=manual&&pos.manualPay&&pos.manualPay!=='Cash on delivery';
  const ship=manual&&sub&&sub-disc<s.freeShipping?fee:0,cod=manual&&sub&&!prepaid?+s.codFee||0:0;
  const total=r2(sub-disc+ship+cod),giftUsed=pos.gift?Math.min(+pos.gift.balance||0,total):0,due=r2(total-giftUsed);
  const rows=pos.pays.map(p=>({method:p.method,amount:pos.pays.length===1?due:r2(p.amount)}));
  const paid=r2(rows.reduce((a,p)=>a+p.amount,0)),cashDue=r2(rows.filter(p=>p.method==='Cash').reduce((a,p)=>a+p.amount,0));
  const received=pos.received===''?null:+pos.received,change=received!=null&&cashDue>0?r2(received-cashDue):null;
  return {sub,lineDisc,orderDisc,disc,ship,cod,total,giftUsed,due,rows,paid,left:r2(due-paid),cashDue,received,change}}
function posMatches(){const q=pos.q.trim().toLowerCase();
  return D().products.filter(p=>!q||p.name.toLowerCase().includes(q)||catName(p.category).toLowerCase().includes(q)||String(p.sku||'').toLowerCase().includes(q)||(p.options||[]).some(o=>String(o.sku||'').toLowerCase().includes(q)))}
function posGridHtml(){const list=posMatches();
  return list.length?list.map(p=>`<button data-pos-add="${p.id}" ${pst(p)<=0?'disabled':''} style="text-align:left;border:1px solid var(--hairline);border-radius:4px;background:#fff;padding:8px;cursor:pointer;${pst(p)<=0?'opacity:.4':''}">
      <div class="mini" style="width:100%;height:auto;aspect-ratio:1;border-radius:4px;overflow:hidden;margin-bottom:6px">${img(p)}</div>
      ${p.sku?`<div style="font-size:11px;font-weight:600;color:var(--sage-deep);margin-bottom:2px">${esc(p.sku)}</div>`:''}
      <div style="font-size:13px;line-height:17px">${esc(p.name)}</div><div style="font-size:13px"><strong>${money(effPrice(p))}</strong> · <span class="muted">${pst(p)} left${hasOpts(p)?' · options':''}</span></div></button>`).join(''):'<p class="muted">No product found.</p>'}
function posSumHtml(){const t=posTotals(),manual=pos.mode==='manual';
  return `<div class="sum"><span>Subtotal</span><span>${money(t.sub)}</span></div>
   ${t.disc?`<div class="sum"><span>Discounts</span><span>−${money(t.disc)}</span></div>`:''}
   ${manual?`<div class="sum"><span>Shipping${pos.zone?' ('+esc(pos.zone)+')':''}</span><span>${t.ship?money(t.ship):'Free'}</span></div>${t.cod?`<div class="sum"><span>COD fee</span><span>${money(t.cod)}</span></div>`:''}`:''}
   <div class="sum total"><span>Total</span><span>${money(t.total)}</span></div>
   ${t.giftUsed?`<div class="sum"><span>Gift card ${esc(pos.gift.code)}</span><span>−${money(t.giftUsed)}</span></div><div class="sum total"><span>${manual?(pos.manualPay==='Cash on delivery'?'To collect on delivery':'Paid ('+esc(pos.manualPay)+')'):'To pay'}</span><span>${money(t.due)}</span></div>`:''}
   ${!manual&&pos.pays.length>1?`<div class="sum" style="color:var(${Math.abs(t.left)<0.005?'--success':'--danger'})"><span>${t.left>0?'Still to pay':t.left<0?'Over by':'Fully paid'}</span><span>${Math.abs(t.left)>=0.005?money(Math.abs(t.left)):'✓'}</span></div>`:''}
   ${!manual&&t.change!=null?`<div class="sum total" style="color:var(${t.change<0?'--danger':'--success'})"><span>${t.change<0?'Cash short':'Change to give'}</span><span>${money(Math.abs(t.change))}</span></div>`:''}`}
function posRefresh(){const el=$('#posSum');if(el)el.innerHTML=posSumHtml();const t=posTotals();
  document.querySelectorAll('[data-pa]').forEach((inp,i)=>{if(pos.pays.length===1)inp.value=t.due});
  const b=$('#posGo');if(b)b.disabled=!pos.cart.length}
function posPage(){
  const t=posTotals(),manual=pos.mode==='manual',f=pos.f,v=k=>esc(f[k]||'');
  const on='background:var(--sage-deep);color:#fff;border-color:var(--sage-deep)';
  const custs=D().customers.filter(c=>c.name&&c.name!=='Walk-in').slice(-200).reverse();
  return `<h1>POS / New order</h1>
  <div class="row"><button class="sbtn" data-mode="store" style="${!manual?on:''}">In-store sale</button>
   <button class="sbtn" data-mode="manual" style="${manual?on:''}">Manual order (Instagram / WhatsApp / phone)</button>
   <a class="sbtn" href="#close" style="display:inline-flex;align-items:center;margin-left:auto">Day close (Z report)</a></div>
  <p class="muted" style="margin-top:-8px">${manual?(pos.manualPay==='Cash on delivery'?'Delivered later, paid in cash on delivery. Saved as Pending.':'Already paid ('+esc(pos.manualPay)+'), delivered later. Saved as Paid with no COD fee.'):'Customer is in front of you and pays now. Saved as Delivered, with a printable receipt.'} Stock is reduced either way.</p>
  <div style="display:grid;gap:20px;grid-template-columns:minmax(0,1fr)" id="posGrid">
   <div class="panel"><div style="display:flex;gap:8px;margin-bottom:12px"><input id="posq" placeholder="Scan a barcode or search product / category…" value="${esc(pos.q)}" autocomplete="off" style="flex:1;min-width:0;min-height:44px;padding:0 12px;border:1px solid var(--hairline);border-radius:2px">${'BarcodeDetector' in window&&navigator.mediaDevices?'<button type="button" class="sbtn" id="camScan" title="Scan a barcode with the phone camera">📷 Scan</button>':''}</div>
    <div id="posList" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px">${posGridHtml()}</div></div>
   <div class="panel"><h2>${manual?'Order':'Sale'}</h2>
    ${pos.cart.length?`<table><tr><th>Item</th><th>Qty</th><th>Disc. ${esc(D().settings.currency)}</th><th style="text-align:right">Total</th><th></th></tr>${pos.cart.map((l,i)=>{const sk=itemSku(l);return `<tr><td>${sk?`<span class="pill" style="font-size:11px;font-weight:600">${esc(sk)}</span> `:''}${esc(l.name)}<br><span class="muted" style="font-size:12px">${money(l.price)}</span></td>
      <td style="white-space:nowrap"><button class="sbtn" data-pq="${i}" data-d="-1" aria-label="Less">−</button> ${l.qty} <button class="sbtn" data-pq="${i}" data-d="1" aria-label="More">+</button></td>
      <td><input type="number" min="0" step="0.01" data-ldisc="${i}" value="${l.disc||''}" placeholder="0" style="width:70px"></td>
      <td style="text-align:right">${money(l.price*l.qty)}</td><td><button class="sbtn danger" data-prm="${i}" aria-label="Remove">✕</button></td></tr>`}).join('')}</table>`:'<p class="muted">Scan or tap products to add them.</p>'}
    <form id="posForm" style="margin-top:16px" autocomplete="off">
     <datalist id="posCustNames">${custs.map(c=>`<option value="${esc(c.name)}">${esc(c.phone||c.city||'')}</option>`).join('')}</datalist>
     <datalist id="posCustPhones">${custs.filter(c=>c.phone).map(c=>`<option value="${esc(c.phone)}">${esc(c.name)}</option>`).join('')}</datalist>
     <div class="two"><div class="field"><label>Customer name ${manual?'':'(optional)'}</label><input data-pf="name" list="posCustNames" value="${v('name')}" ${manual?'required':''}></div>
     <div class="field"><label>Phone ${manual?'':'(optional)'}</label><input data-pf="phone" list="posCustPhones" type="tel" value="${v('phone')}" placeholder="70 123 456" ${manual?'required':''}></div></div>
     ${manual?`<div class="field"><label>Address</label><input data-pf="address" value="${v('address')}" required></div>
      ${(D().settings.zones||[]).length?`<div class="field"><label>Delivery area</label><select id="posZone" required><option value="">Choose area</option>${D().settings.zones.map(z=>`<option ${z.name===pos.zone?'selected':''}>${esc(z.name)}</option>`).join('')}</select></div>`:''}
      <div class="two"><div class="field"><label>City</label><input data-pf="city" value="${v('city')}" required></div><div class="field"><label>Source</label><select data-pf="source">${['Instagram','WhatsApp','Phone','TikTok','Other'].map(x=>`<option ${f.source===x?'selected':''}>${x}</option>`).join('')}</select></div></div>`:''}
     <div class="field"><label>Discount on the whole ${manual?'order':'sale'}</label><div style="display:flex;gap:8px"><input id="posDiscVal" type="number" min="0" step="0.01" value="${esc(pos.discVal)}" placeholder="0" style="flex:1;min-height:44px;padding:0 12px;border:1px solid var(--hairline);border-radius:2px">
      <select id="posDiscType" style="min-height:44px;border:1px solid var(--hairline);border-radius:2px;padding:0 8px"><option value="$" ${pos.discType==='$'?'selected':''}>${esc(D().settings.currency)}</option><option value="%" ${pos.discType==='%'?'selected':''}>%</option></select></div></div>
     <div class="field"><label>Gift card</label><div style="display:flex;gap:8px"><input id="posGift" value="${pos.gift?esc(pos.gift.code):''}" placeholder="GC-XXXXXXXX" ${pos.gift?'disabled':''} style="flex:1;min-height:44px;padding:0 12px;border:1px solid var(--hairline);border-radius:2px">
      <button type="button" class="sbtn" id="posGiftBtn">${pos.gift?'Remove':'Apply'}</button></div>${pos.gift?`<span class="muted" style="font-size:12px">Balance ${money(pos.gift.balance)}</span>`:''}</div>
     ${manual?`<div class="field"><label>Payment</label><select id="posManualPay" style="width:100%;min-height:44px;border:1px solid var(--hairline);border-radius:2px;padding:0 8px"><option value="Cash on delivery" ${pos.manualPay==='Cash on delivery'?'selected':''}>Cash on delivery (Pending)</option>${['Whish','OMT','Bank transfer','Card','Cash'].map(m=>`<option value="${m}" ${pos.manualPay===m?'selected':''}>Paid · ${m}</option>`).join('')}</select></div>`:`<div class="field"><label>Payment</label>${pos.pays.map((p,i)=>`<div style="display:flex;gap:8px;margin-bottom:6px"><select data-pm="${i}" style="flex:1;min-height:44px;border:1px solid var(--hairline);border-radius:2px;padding:0 8px">${PAY_METHODS.map(m=>`<option ${m===p.method?'selected':''}>${m}</option>`).join('')}</select>
        <input data-pa="${i}" type="number" min="0" step="0.01" value="${pos.pays.length===1?t.due:esc(p.amount)}" ${pos.pays.length===1?'readonly title="Whole amount"':''} style="width:110px;min-height:44px;padding:0 10px;border:1px solid var(--hairline);border-radius:2px">${pos.pays.length>1?`<button type="button" class="sbtn danger" data-pdelpay="${i}" aria-label="Remove payment">✕</button>`:''}</div>`).join('')}
       <button type="button" class="sbtn" id="posSplit">+ Split payment</button></div>
      ${pos.pays.some(p=>p.method==='Cash')?`<div class="field"><label>Cash received from customer</label><input id="posRecv" type="number" min="0" step="0.01" value="${esc(pos.received)}" placeholder="e.g. 100" style="min-height:44px;padding:0 12px;border:1px solid var(--hairline);border-radius:2px;width:100%">
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${[5,10,20,50,100].map(n=>`<button type="button" class="sbtn" data-cash="${n}">${money(n)}</button>`).join('')}<button type="button" class="sbtn" data-cash="exact">Exact</button></div></div>`:''}`}
     <div class="field"><label>Note (optional)</label><input data-pf="note" value="${v('note')}"></div>
     <div id="posSum">${posSumHtml()}</div>
     <button class="btn block" id="posGo" style="margin-top:12px" ${pos.cart.length?'':'disabled'}>${manual?'Create order':'Complete sale'}</button>
     ${pos.cart.length?'<button type="button" class="sbtn" id="posClear" style="margin-top:8px;width:100%">Clear</button>':''}
    </form></div></div>
  <style>@media(min-width:1000px){#posGrid{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important}}</style>`;
}
const posMax=(p,opt)=>!p?0:hasOpts(p)?Math.max(0,+((p.options.find(o=>o.name===opt)||{}).stock)||0):p.stock;
function posAdd(p,opt){const l=pos.cart.find(l=>l.productId===p.id&&(l.option||null)===(opt||null)),max=posMax(p,opt);
  if((l?l.qty:0)+1>max)return toast('Only '+max+' in stock');
  l?l.qty++:pos.cart.push({productId:p.id,option:opt||null,name:p.name+(opt?' — '+opt:''),price:effPrice(p),qty:1,disc:''});
  pos.q='';render();const q=$('#posq');if(q)q.focus()}
function posPick(p){$('#modalBox').innerHTML=`<h2 style="font-size:24px">${esc(p.name)}</h2><p class="muted">${esc(p.optionLabel||'Choose an option')}</p><div class="row">${p.options.map(o=>`<button class="sbtn" data-posopt="${esc(o.name)}" data-pid="${p.id}" ${+o.stock>0?'':'disabled'}>${esc(o.name)} · ${+o.stock||0} left</button>`).join('')}</div><button class="sbtn" data-close-modal>Cancel</button>`;$('#modal').classList.add('open')}
function posScan(){const code=pos.q.trim().toLowerCase();if(!code)return;
  for(const p of D().products){
    if(String(p.sku||'').toLowerCase()===code){if(hasOpts(p))return posPick(p);return posAdd(p,null)}
    const o=(p.options||[]).find(o=>String(o.sku||'').toLowerCase()===code);if(o)return posAdd(p,o.name)}
  const m=posMatches();if(m.length===1)return hasOpts(m[0])?posPick(m[0]):posAdd(m[0],null);
  toast(m.length?m.length+' products match — tap one':'No product with barcode "'+pos.q.trim()+'"')}
async function posSubmit(){
  const t=posTotals(),manual=pos.mode==='manual',f=pos.f;if(!pos.cart.length)return;
  if(manual&&(!f.name||!f.phone||!f.address||!f.city))return toast('Fill in name, phone, address and city');
  if(manual&&(D().settings.zones||[]).length&&!pos.zone)return toast('Choose the delivery area');
  if(!manual&&t.due>0&&t.left>0.004)return toast('Payment is short by '+money(t.left));
  if(!manual&&t.left<-0.004)return toast('Payments add up to more than the total');
  if(!manual&&t.change!=null&&t.change<0)return toast('Cash received is less than the cash amount');
  const btn=$('#posGo');btn.disabled=true;btn.textContent='Saving…';
  try{
    if(!pos.idemKey)pos.idemKey='pos-'+Date.now()+'-'+Math.random().toString(36).slice(2,10);
    const extra={discount:t.orderDisc,source:f.source||'Instagram',note:f.note||'',giftCode:pos.gift?pos.gift.code:'',idempotencyKey:pos.idemKey};
    if(!manual){extra.payments=t.due>0?t.rows.filter(r=>r.amount>0).map(r=>({method:r.method,amount:r2(r.amount)})):[];extra.payment=(t.rows[0]||{}).method||'Cash';if(t.received!=null&&t.cashDue>0)extra.received=t.received}
    else if(pos.manualPay&&pos.manualPay!=='Cash on delivery'){extra.payment=pos.manualPay;extra.payments=t.due>0?[{method:pos.manualPay,amount:t.due}]:[]}
    const r=await L.placeOrder(pos.cart.map(l=>({productId:l.productId,option:l.option||null,qty:l.qty,disc:r2(l.disc)})),
      {name:f.name||'',phone:f.phone||'',address:f.address||'',city:f.city||'',zone:pos.zone||''},null,manual?'manual':'store',extra);
    const change=t.change;posReset();await L.loadAdmin();render();
    const o=D().orders.find(x=>x.id===r.id);
    $('#modalBox').innerHTML=`<h2 style="font-size:26px">${manual?'Order':'Sale'} ${esc(r.id)} saved</h2>
     <p style="font-size:20px">Total ${money(r.total)}${r.giftUsed?` · gift card ${money(r.giftUsed)} (${money(r.giftBalance||0)} left on card)`:''}</p>
     ${!manual&&change!=null?`<p style="font-size:28px;margin:8px 0">Change: <strong>${money(change)}</strong></p>`:''}
     <div class="row"><button class="btn" id="rcPrint">${manual?'Print invoice':'Print receipt'}</button><button class="sbtn" id="rcNew">New ${manual?'order':'sale'}</button></div>`;
    $('#modal').classList.add('open');
    $('#rcPrint').onclick=()=>{if(o)printDoc(manual?invoiceHtml(o,D().customers.find(c=>c.id===o.customerId)||{}):receiptHtml(o))};
    $('#rcNew').onclick=()=>{closeModal();const q=$('#posq');if(q)q.focus()};
  }catch(e){toast(e.message||'Could not save');btn.disabled=false;btn.textContent=manual?'Create order':'Complete sale'}
}
const gcDate=e=>e?new Date(e+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'';
const gcExpired=g=>!!g.expires&&g.expires<L.today();
/* printable physical gift card (credit-card size, one per page) */
function giftCardHtml(g){const from=g.from&&!/^(Issued in store|MONCLLÉRA store credit)$/.test(g.from)?g.from:'';
  return `<!doctype html><meta charset="utf-8"><title>Gift card ${esc(g.code)}</title><style>
  @page{size:100mm 62mm;margin:0}body{margin:0;font-family:Georgia,serif;color:#2E2A26}
  .c{box-sizing:border-box;width:100mm;height:62mm;padding:7mm 8mm;background:#E9C1BA;display:flex;flex-direction:column;justify-content:space-between}
  .l{font-size:22px;letter-spacing:.3em;color:#A9466B}.a{font-size:30px}.s{font-size:11px;letter-spacing:.2em;text-transform:uppercase}
  .code{font:600 17px/1 monospace;letter-spacing:.12em;background:#fff;padding:6px 10px;display:inline-block;border-radius:4px}.m{font-size:12px;font-style:italic;line-height:1.3}
  </style><div class="c"><div style="display:flex;justify-content:space-between;align-items:center"><span class="l">MONCLLÉRA</span><span class="s">Gift card</span></div>
  <div><div class="a">${money(g.amount)}</div>${g.to?`<div class="s" style="margin-top:4px">For ${esc(g.to)}${from?' · From '+esc(from):''}</div>`:''}${g.message?`<div class="m">“${esc(g.message)}”</div>`:''}</div>
  <div><span class="code">${esc(g.code)}</span><div class="s" style="margin-top:4px;font-size:9px">Use at checkout or in store${g.expires?' · valid until '+gcDate(g.expires):''}</div></div></div>`}
function cardsBox(o){const cs=D().giftCards.filter(c=>String(c.orderId)===String(o.id));if(!cs.length)return '';
  const bought=cs.filter(c=>c.from!=='MONCLLÉRA store credit'),credit=cs.filter(c=>c.from==='MONCLLÉRA store credit');
  const box=(list,title)=>list.length?`<div class="panel" style="margin:12px 0"><strong>${title}</strong>${list.map(c=>`<p style="margin:8px 0">${esc(c.code)} · ${money(c.amount)}${c.balance!=null&&+c.balance!==+c.amount?' ('+money(c.balance)+' left)':''}${c.expires?' · valid until '+gcDate(c.expires):''}${c.to?' · for '+esc(c.to):''}${c.from&&c.from!=='MONCLLÉRA store credit'?' · from '+esc(c.from):''}${c.message?'<br><span class="muted">“'+esc(c.message)+'”</span>':''}<br><button class="sbtn" data-gprint="${esc(c.code)}" style="margin-top:6px">Print card</button></p>`).join('')}</div>`:'';
  return box(bought,`Gift card${bought.length>1?'s':''} in this order — put in the parcel`)+box(credit,`Store credit issued for return`)}
function printDoc(html){const w=window.open('','_blank');if(!w)return toast('Allow pop-ups to print');w.document.open();w.document.write(html);w.document.close();const b=w.document.querySelector('[data-print-btn]');if(b)b.onclick=()=>w.print();setTimeout(()=>{try{w.focus();w.print()}catch(e){}},300)}
function receiptHtml(o){const s=D().settings,ct=s.content||{},c=D().customers.find(c=>c.id===o.customerId)||{};
  const pays=(o.payments&&o.payments.length?o.payments:[{method:o.payment||'Cash',amount:o.total-(o.giftUsed||0)}]);
  const cash=pays.filter(p=>p.method==='Cash').reduce((a,p)=>a+(+p.amount||0),0);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${o.id}</title><style>@page{size:80mm auto;margin:3mm}body{font:12px/1.45 'Courier New',monospace;width:72mm;margin:0 auto;color:#000}h1{font:400 22px Georgia,serif;letter-spacing:.3em;text-align:center;margin:4px 0}.c{text-align:center}.r{display:flex;justify-content:space-between;gap:8px}hr{border:0;border-top:1px dashed #000;margin:6px 0}.b{font-weight:bold;font-size:14px}@media print{button{display:none}}</style></head><body>
  <h1>MONCLLÉRA</h1><div class="c">${esc(ct.email||'')}${s.whatsapp?'<br>WhatsApp +'+esc(s.whatsapp):''}</div><hr>
  <div class="r"><span>${esc(o.id)}</span><span>${new Date(o.created).toLocaleString('en-GB',{dateStyle:'short',timeStyle:'short'})}</span></div>
  ${o.staff?`<div>Served by: ${esc(o.staff.split('@')[0])}</div>`:''}${c.name&&c.name!=='Walk-in'?`<div>Customer: ${esc(c.name)}</div>`:''}<hr>
  ${o.items.map(i=>`<div>${esc(i.name)}</div><div class="r"><span>${i.qty} × ${money(i.price)}</span><span>${money(i.price*i.qty)}</span></div>${+i.disc?`<div class="r"><span>&nbsp; item discount</span><span>−${money(i.disc)}</span></div>`:''}`).join('')}<hr>
  <div class="r"><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
  ${o.discount?`<div class="r"><span>Discounts</span><span>−${money(o.discount)}</span></div>`:''}
  ${o.shipping?`<div class="r"><span>Delivery</span><span>${money(o.shipping)}</span></div>`:''}${o.codFee?`<div class="r"><span>COD fee</span><span>${money(o.codFee)}</span></div>`:''}
  <div class="r b"><span>TOTAL</span><span>${money(o.total)}</span></div>
  ${o.giftUsed?`<div class="r"><span>Gift card ${esc(o.giftCode||'')}</span><span>−${money(o.giftUsed)}</span></div>`:''}
  ${!isCOD(o)?pays.map(p=>`<div class="r"><span>${esc(p.method)}</span><span>${money(p.amount)}</span></div>`).join(''):`<div class="r"><span>Cash on delivery</span><span>${money(o.total-(o.giftUsed||0))}</span></div>`}
  ${o.received!=null&&cash>0?`<div class="r"><span>Cash received</span><span>${money(o.received)}</span></div><div class="r b"><span>CHANGE</span><span>${money(o.received-cash)}</span></div>`:''}
  ${(o.returns||[]).map(rt=>`<hr><div>Return ${ld(rt.date)}</div>${rt.items.map(i=>`<div class="r"><span>&nbsp; ${esc(i.name)} × ${i.qty}</span><span></span></div>`).join('')}<div class="r"><span>Refund (${esc(rt.method)})</span><span>−${money(rt.amount)}</span></div>`).join('')}
  <hr><div class="c">${esc(ct.receiptFooter||'Thank you for shopping with MONCLLÉRA')}</div>
  <p class="c"><button type="button" data-print-btn>Print</button></p></body></html>`}

/* ---------- returns & refunds ---------- */
const returnedQty=(o,idx)=>(o.returns||[]).reduce((a,r)=>a+(r.items||[]).filter(i=>i.idx===idx).reduce((b,i)=>b+i.qty,0),0);
function returnModal(id){const o=D().orders.find(o=>String(o.id)===String(id));
  $('#modalBox').innerHTML=`<h2 style="font-size:26px">Return / refund · ${esc(o.id)}</h2>
   <p class="muted" style="font-size:13px">Items go back into stock. For an <strong>exchange</strong>: refund as <em>Store credit</em> (a gift card is created), then sell the new piece in POS and pay with that gift card.</p>
   <table><tr><th>Item</th><th>Sold</th><th>Returned</th><th>Return now</th></tr>${o.items.map((i,k)=>{const left=i.qty-returnedQty(o,k);return `<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${returnedQty(o,k)}</td><td>${left>0&&i.productId?`<input type="number" min="0" max="${left}" value="0" data-rq="${k}" style="width:70px">`:'<span class="muted">—</span>'}</td></tr>`}).join('')}</table>
   <div class="two" style="margin-top:12px"><div class="field"><label>Refund method</label><select id="rtMethod">${[...PAY_METHODS,'Store credit'].map(m=>`<option>${m}</option>`).join('')}</select></div><div class="field"><label>Reason / note</label><input id="rtNote"></div></div>
   <div class="row"><button class="btn" id="rtGo">Process return</button><button class="sbtn" id="rtBack">Back</button></div>`;
  $('#modal').classList.add('open');$('#rtBack').onclick=()=>orderModal(id);
  $('#rtGo').onclick=async()=>{const items=[...document.querySelectorAll('[data-rq]')].map(x=>({idx:+x.dataset.rq,qty:Math.min(+x.max,parseInt(x.value)||0)})).filter(x=>x.qty>0);
    if(!items.length)return toast('Choose how many of each item comes back');
    const method=$('#rtMethod').value,b=$('#rtGo');b.disabled=true;b.textContent='Processing…';
    try{const r=await L.processReturn(id,items,method,$('#rtNote').value);let msg='Refund '+money(r.amount)+' by '+method;
      if(method==='Store credit'&&r.amount>0){
        if(r.giftCode){msg+=' · gift card '+r.giftCode}
        else{const c=D().customers.find(c=>c.id===o.customerId)||{};const code='GC-'+Math.random().toString(36).slice(2,10).toUpperCase();
          await L.addGiftCard({code,amount:r.amount,balance:r.amount,to:c.name||'',from:'MONCLLÉRA store credit',email:c.email||'',message:'Store credit for return on '+id,orderId:id});msg+=' · gift card '+code}
      }
      await L.loadAdmin();render();orderModal(id);toast(msg)}
    catch(e){toast(e.message||'Could not process return');b.disabled=false;b.textContent='Process return'}}}

/* ---------- day close (Z report) ---------- */
function dayCloseData(d){
  const os=D().orders.filter(o=>ld(o.created)===d&&o.status!=='Cancelled'),store=os.filter(o=>o.channel==='In-store'),other=os.filter(o=>o.channel!=='In-store');
  const by={},add=(m,v)=>{by[m]=by[m]||{in:0,out:0};by[m].in+=v};
  store.forEach(o=>{const ps=o.payments&&o.payments.length?o.payments:[{method:(o.payment||'Cash').split(' + ')[0],amount:o.total-(o.giftUsed||0)}];ps.forEach(p=>add(p.method,+p.amount||0))});
  const refunds=[];let creditOut=0;
  D().orders.filter(o=>o.status!=='Cancelled').forEach(o=>(o.returns||[]).forEach(r=>{if(ld(r.date)===d){refunds.push({...r,order:o.id});if(r.method==='Store credit')creditOut+=+r.amount||0;else{by[r.method]=by[r.method]||{in:0,out:0};by[r.method].out+=+r.amount||0}}}));
  const staff={};store.forEach(o=>{const k=o.staff||'—';staff[k]=staff[k]||[0,0];staff[k][0]++;staff[k][1]+=o.total});
  return {os,store,other,by,refunds,creditOut,staff,items:store.reduce((a,o)=>a+o.items.reduce((b,i)=>b+i.qty,0),0),
    gross:store.reduce((a,o)=>a+o.subtotal,0),disc:store.reduce((a,o)=>a+(o.discount||0),0),net:store.reduce((a,o)=>a+o.total,0),gift:store.reduce((a,o)=>a+(o.giftUsed||0),0),
    otherTotal:other.reduce((a,o)=>a+o.total,0)}}
function dayClose(){const d=window._cd||ld(Date.now()),x=dayCloseData(d);
  return `<h1>Day close</h1><div class="row"><label>Day <input type="date" id="cdDate" value="${d}"></label><button class="sbtn" id="cdPrint">Print Z report</button><a class="sbtn" href="#pos" style="display:inline-flex;align-items:center">Back to POS</a></div>
  <div class="kpis"><div class="kpi"><span class="eyebrow">In-store sales</span><b>${x.store.length}</b></div><div class="kpi"><span class="eyebrow">Items sold</span><b>${x.items}</b></div>
   <div class="kpi"><span class="eyebrow">Net sales</span><b>${money(x.net)}</b></div><div class="kpi"><span class="eyebrow">Refunds</span><b>${money(x.refunds.reduce((a,r)=>a+r.amount,0))}</b></div></div>
  <div class="panel"><h2>By payment method</h2><table><tr><th>Method</th><th>Taken</th><th>Refunded</th><th>Net</th></tr>${Object.entries(x.by).map(([m,v])=>`<tr><td>${esc(m)}</td><td>${v.in?money(v.in):'—'}</td><td>${v.out?'−'+money(v.out):'—'}</td><td><strong>${sm(v.in-v.out)}</strong></td></tr>`).join('')||'<tr><td colspan="4" class="muted">No in-store payments this day.</td></tr>'}
   ${x.gift?`<tr><td>Gift cards redeemed</td><td>${money(x.gift)}</td><td></td><td></td></tr>`:''}
   ${x.creditOut?`<tr><td>Store credit issued (returns)</td><td></td><td>−${money(x.creditOut)}</td><td></td></tr>`:''}</table>
   <p class="muted" style="font-size:13px">Gross ${money(x.gross)} − discounts ${money(x.disc)} = ${money(x.net)}.${x.other.length?` Plus ${x.other.length} online/manual order(s) placed this day worth ${money(x.otherTotal)}.`:''}</p></div>
  <div class="panel"><h2>By staff</h2><table><tr><th>Staff</th><th>Sales</th><th>Total</th></tr>${Object.entries(x.staff).map(([k,[n,v]])=>`<tr><td>${esc(k)}</td><td>${n}</td><td>${money(v)}</td></tr>`).join('')||'<tr><td colspan="3" class="muted">—</td></tr>'}</table></div>
  <div class="panel"><h2>Sales</h2>${orderTable(x.store)}</div>
  ${x.refunds.length?`<div class="panel"><h2>Returns</h2><table><tr><th>Order</th><th>Items</th><th>Method</th><th>Amount</th></tr>${x.refunds.map(r=>`<tr><td>${esc(r.order)}</td><td>${r.items.map(i=>esc(i.name)+' × '+i.qty).join(', ')}</td><td>${esc(r.method)}</td><td>−${money(r.amount)}</td></tr>`).join('')}</table></div>`:''}`}
function zReportHtml(){const d=window._cd||ld(Date.now()),x=dayCloseData(d);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Z report ${d}</title><style>@page{size:80mm auto;margin:3mm}body{font:12px/1.45 'Courier New',monospace;width:72mm;margin:0 auto}h1{font:400 20px Georgia,serif;letter-spacing:.3em;text-align:center;margin:4px 0}.c{text-align:center}.r{display:flex;justify-content:space-between}hr{border:0;border-top:1px dashed #000;margin:6px 0}.b{font-weight:bold}@media print{button{display:none}}</style></head><body>
  <h1>MONCLLÉRA</h1><div class="c b">Z REPORT · ${d}</div><div class="c">Printed ${new Date().toLocaleString('en-GB')}</div><hr>
  <div class="r"><span>Sales</span><span>${x.store.length}</span></div><div class="r"><span>Items sold</span><span>${x.items}</span></div>
  <div class="r"><span>Gross</span><span>${money(x.gross)}</span></div><div class="r"><span>Discounts</span><span>−${money(x.disc)}</span></div><div class="r b"><span>Net sales</span><span>${money(x.net)}</span></div>
  ${x.gift?`<div class="r"><span>Gift cards redeemed</span><span>${money(x.gift)}</span></div>`:''}
  ${x.creditOut?`<div class="r"><span>Store credit issued</span><span>−${money(x.creditOut)}</span></div>`:''}<hr>
  ${Object.entries(x.by).map(([m,v])=>`${v.in?`<div class="r"><span>${esc(m)}</span><span>${money(v.in)}</span></div>`:''}${v.out?`<div class="r"><span>&nbsp; refunds</span><span>−${money(v.out)}</span></div>`:''}`).join('')}
  ${x.other.length?`<hr><div class="r"><span>Online/manual orders</span><span>${x.other.length} · ${money(x.otherTotal)}</span></div>`:''}
  <hr><div class="c">Signature ____________</div><p class="c"><button type="button" data-print-btn>Print</button></p></body></html>`}

/* phone camera barcode scanner (Android Chrome & most Android browsers; iPhone Safari has no scanner API, so the button is hidden there) */
let camStream=null;
function camStop(){if(camStream){camStream.getTracks().forEach(t=>t.stop());camStream=null}}
async function camScan(){
  let det;try{det=new BarcodeDetector({formats:['ean_13','ean_8','code_128','code_39','upc_a','upc_e','qr_code','itf']})}catch(e){det=new BarcodeDetector()}
  $('#modalBox').innerHTML=`<h2 style="font-size:22px">Point the camera at the barcode</h2><video id="camV" playsinline muted style="width:100%;border-radius:6px;background:#000;aspect-ratio:4/3;object-fit:cover"></video><p class="muted" id="camMsg" style="font-size:13px">Hold steady, about 10–15 cm away.</p><button class="sbtn" id="camClose" style="width:100%">Cancel</button>`;
  $('#modal').classList.add('open');$('#camClose').onclick=()=>{camStop();closeModal()};
  try{camStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});}catch(e){$('#camMsg').textContent='Camera not allowed. Allow camera access for this site in your browser settings.';return}
  const v=$('#camV');v.srcObject=camStream;await v.play().catch(()=>{});
  const tick=async()=>{if(!camStream)return;try{const r=await det.detect(v);if(r&&r[0]&&r[0].rawValue){const code=r[0].rawValue;camStop();closeModal();if(navigator.vibrate)navigator.vibrate(80);pos.q=code;posScan();return}}catch(e){}setTimeout(tick,250)};tick()}
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')camStop()});

/* POS + day-close events */
document.addEventListener('click',e=>{const t=e.target;
  if(t.id==='backupBtn')backup(t);
  if(t.id==='setupHide'){try{localStorage.setItem('eclat_setup_hidden','1')}catch(e){}render()}
  if(t.id==='aref')loadAudit();
  const pa=t.closest('[data-pos-add]');if(pa){const p=D().products.find(p=>p.id===pa.dataset.posAdd);return hasOpts(p)?posPick(p):posAdd(p,null)}
  if(t.dataset.posopt){closeModal();return posAdd(D().products.find(p=>p.id===t.dataset.pid),t.dataset.posopt)}
  if(t.dataset.pq!=null){const l=pos.cart[+t.dataset.pq],p=D().products.find(p=>p.id===l.productId);if(!p){pos.cart.splice(+t.dataset.pq,1);return render()}
    const max=posMax(p,l.option);l.qty+= +t.dataset.d;
    if(l.qty>max){l.qty=max;toast('Only '+max+' in stock')}if(l.qty<1)pos.cart.splice(+t.dataset.pq,1);return render()}
  if(t.dataset.prm!=null){pos.cart.splice(+t.dataset.prm,1);return render()}
  if(t.dataset.mode){pos.mode=t.dataset.mode;pos.pays=[{method:'Cash',amount:''}];pos.received='';return render()}
  if(t.id==='posClear'){posReset();return render()}
  if(t.id==='posSplit'){const tt=posTotals();if(pos.pays.length===1)pos.pays[0].amount=tt.due;pos.pays.push({method:pos.pays.some(p=>p.method==='Card')?'Cash':'Card',amount:''});return render()}
  if(t.dataset.pdelpay!=null){pos.pays.splice(+t.dataset.pdelpay,1);return render()}
  if(t.dataset.cash){const tt=posTotals();pos.received=t.dataset.cash==='exact'?String(tt.cashDue):String((+pos.received||0)+ +t.dataset.cash);const i=$('#posRecv');if(i)i.value=pos.received;return posRefresh()}
  if(t.id==='posGiftBtn'){if(pos.gift){pos.gift=null;return render()}const code=($('#posGift').value||'').trim();if(!code)return toast('Type the gift card code');
    L.checkGift(code).then(g=>{if(!g)return toast('Gift card not found');if(g.expires&&g.expires<L.today())return toast('This gift card expired on '+gcDate(g.expires));if(g.waiting)return toast('This gift card will work once its order is paid');if(!(+g.balance>0))return toast('This gift card has no balance left');pos.gift=g;render();toast('Gift card: '+money(g.balance)+' available')}).catch(err=>toast(err.message||'Could not check gift card'))}
  if(t.id==='cdPrint')printDoc(zReportHtml());
  if(t.id==='camScan')camScan();
});
document.addEventListener('input',e=>{
  if(e.target.id==='aq'){window._aq=e.target.value;clearTimeout(window._aqt);window._aqt=setTimeout(()=>{render();const i=$('#aq');i.focus();i.setSelectionRange(i.value.length,i.value.length)},300)}const t=e.target;
  if(t.id==='posq'){pos.q=t.value;clearTimeout(window._pt);window._pt=setTimeout(()=>{const l=$('#posList');if(l)l.innerHTML=posGridHtml()},120)}
  if(t.dataset.pf)pos.f[t.dataset.pf]=t.value;
  if(t.id==='posDiscVal'){pos.discVal=t.value;posRefresh()}
  if(t.dataset.ldisc!=null){pos.cart[+t.dataset.ldisc].disc=t.value;posRefresh()}
  if(t.dataset.pa!=null&&pos.pays.length>1){pos.pays[+t.dataset.pa].amount=t.value;posRefresh()}
  if(t.id==='posRecv'){pos.received=t.value;posRefresh()}
});
document.addEventListener('change',e=>{const t=e.target;
  if(t.id==='posDiscType'){pos.discType=t.value;posRefresh()}
  if(t.dataset.pf&&t.tagName==='SELECT')pos.f[t.dataset.pf]=t.value;
  if(t.dataset.pf==='phone'&&t.value.trim()){const ph=lbPhone(t.value);const c=D().customers.find(x=>x.phone&&(lbPhone(x.phone)===ph||x.phone===t.value.trim()));if(c)posFillCust(c)}
  if(t.dataset.pf==='name'&&t.value.trim()&&!pos.f.phone){const c=D().customers.find(x=>x.name&&x.name.toLowerCase()===t.value.trim().toLowerCase());if(c)posFillCust(c)}
  if(t.dataset.pm!=null){pos.pays[+t.dataset.pm].method=t.value;render()}
  if(t.id==='posManualPay'){pos.manualPay=t.value;render()}
  if(t.id==='posZone'){pos.zone=t.value;posRefresh()}
  if(t.id==='cdDate'){window._cd=t.value;render()}
});
document.addEventListener('keydown',e=>{if(e.key!=='Enter')return;
  if(e.target.id==='posq'){e.preventDefault();clearTimeout(window._pt);pos.q=e.target.value;posScan()}
  else if(e.target.closest&&e.target.closest('#posForm')&&e.target.tagName==='INPUT')e.preventDefault(); /* Enter never completes a sale by accident */});
document.addEventListener('submit',e=>{if(e.target.id==='posForm'){e.preventDefault();posSubmit()}});


/* ---------- product editor (built for a shop owner, not a developer) ---------- */
const OPT_PRESETS={'Ring size':['5','6','7','8','9'],'Length':['40 cm','45 cm','50 cm'],'Color':['Gold','Silver','Rose gold']};
let ed=null; /* editor state: {id, imgs, opts:[{name,stock,sku}], useOpts, dirty} */
const fld=(label,inner,hint)=>`<div class="field"><label>${label}</label>${inner}${hint?`<span class="muted" style="font-size:12px;display:block;margin-top:4px">${hint}</span>`:''}</div>`;
const inp='style="width:100%;min-height:44px;padding:0 12px;border:1px solid var(--hairline);border-radius:2px;background:#fff"';
function editor(id,copyFrom){
  const src=id?D().products.find(x=>x.id===id):copyFrom?{...copyFrom,name:copyFrom.name+' (copy)',sku:'',options:(copyFrom.options||[]).map(o=>({name:o.name,stock:0})),stock:0}:null;
  const p=src||{name:'',category:(CATEGORIES[0]||{}).id,price:'',salePrice:'',saleEnds:'',sku:'',cost:null,stock:1,options:[],optionLabel:'',description:'',images:[],isNew:true,best:false,hidden:false};
  ed={id:id||null,imgs:[...(p.images||[])],opts:(p.options||[]).map(o=>({...o})),useOpts:hasOpts(p),dirty:!!copyFrom};
  $('#modalBox').innerHTML=`<h2 style="font-size:26px;margin-bottom:4px">${id?'Edit product':copyFrom?'New product (copied)':'Add a product'}</h2>
  <p class="muted" style="font-size:13px;margin:0 0 16px">Fields with * are required. Everything else can be added later.</p>
  <form id="pForm" autocomplete="off">
   <h3 class="edh">1 · What is it?</h3>
   ${fld('Product name *',`<input name="name" required maxlength="120" value="${esc(p.name)}" placeholder="e.g. Luna pendant necklace" ${inp}>`)}
   <div class="two">${fld('Category *',`<select name="category" ${inp}>${CATEGORIES.map(c=>`<option value="${esc(c.id)}" ${c.id===p.category?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`,'<a class="link" href="#storefront" data-close-ed>Add or rename categories</a>')}
   ${fld('Barcode / SKU',`<input name="sku" value="${esc(p.sku||'')}" placeholder="Scan it or leave empty" ${inp}>`,'Only needed if you use a barcode scanner in the POS.')}</div>
   ${fld('Description',`<textarea name="description" rows="4" maxlength="2000" placeholder="Material, size, how to wear it, care… (e.g. 18k gold plated stainless steel, 45 cm chain, waterproof)" style="width:100%;padding:10px 12px;border:1px solid var(--hairline);border-radius:2px">${esc(p.description||'')}</textarea>`,'Customers read this on the product page. A blank line starts a new paragraph.')}
   <h3 class="edh">2 · Price</h3>
   <div class="two">${fld('Price *',`<input name="price" type="number" min="0" step="0.01" required value="${p.price}" placeholder="45" ${inp}>`)}
   ${fld('Sale price',`<input name="salePrice" type="number" min="0" step="0.01" value="${p.salePrice||''}" placeholder="Leave empty if not on sale" ${inp}>`,'Shown crossed-out next to the normal price.')}</div>
   <div class="two">${fld('Sale ends',`<input name="saleEnds" type="date" value="${esc(p.saleEnds||'')}" ${inp}>`,'Optional — the sale stops by itself after this day.')}
   ${isOwner()?fld('Cost price (private)',`<input name="cost" type="number" min="0" step="0.01" value="${p.cost??''}" placeholder="What it costs you" ${inp}>`,'Only owners see this. Used for profit in Reports.'):''}</div>
   <h3 class="edh">3 · Stock</h3>
   <div class="row" style="margin-bottom:8px"><label><input type="radio" name="stockmode" value="one" ${ed.useOpts?'':'checked'}> One size</label><label><input type="radio" name="stockmode" value="opts" ${ed.useOpts?'checked':''}> Comes in sizes / lengths / colors</label></div>
   <div id="edOne" ${ed.useOpts?'hidden':''}>${fld('How many do you have?',`<input name="stock" type="number" min="0" value="${hasOpts(p)?0:(+p.stock||0)}" ${inp} style="max-width:160px;min-height:44px;padding:0 12px;border:1px solid var(--hairline);border-radius:2px">`)}</div>
   <div id="edOpts" ${ed.useOpts?'':'hidden'}>
    ${fld('What changes?',`<input name="optionLabel" list="optLabels" value="${esc(p.optionLabel||'')}" placeholder="Ring size, Length or Color" ${inp}><datalist id="optLabels">${Object.keys(OPT_PRESETS).map(k=>`<option value="${k}">`).join('')}</datalist>`)}
    <div class="row" style="margin:-4px 0 8px"><span class="muted" style="font-size:13px">Quick fill:</span>${Object.keys(OPT_PRESETS).map(k=>`<button type="button" class="sbtn" data-preset="${k}">${k}s</button>`).join('')}</div>
    <div id="optRows"></div><button type="button" class="sbtn" id="optAdd">+ Add option</button></div>
   <h3 class="edh">4 · Photos</h3>
   <p class="muted" style="font-size:13px;margin:0 0 8px">Recommended: 1000 × 1000 px (1:1 square) or 960 × 1200 px (4:5 portrait) on a plain background. The first photo is the main one; uploads are auto-resized to max 1200 px.</p>
   <div class="imgs" id="imgs"></div>
   <label class="sbtn" style="display:inline-flex;align-items:center;margin-top:8px;cursor:pointer">+ Add photos<input type="file" accept="image/*" multiple id="upl" hidden></label>
   <h3 class="edh">5 · Where it shows</h3>
   <div class="checks"><label><input type="checkbox" name="isNew" ${p.isNew?'checked':''}> New arrival</label><label><input type="checkbox" name="best" ${p.best?'checked':''}> Best seller</label><label><input type="checkbox" name="hidden" ${p.hidden?'checked':''}> Hide from the website (still sells in POS)</label></div>
   <div id="edWarn"></div>
   <div class="row" style="justify-content:space-between;position:sticky;bottom:-20px;background:var(--ivory);padding:12px 0;margin-bottom:0;border-top:1px solid var(--hairline)">
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn">Save</button>${id?'':'<button type="button" class="sbtn" id="saveNext">Save &amp; add another</button>'}<button type="button" class="sbtn" id="cancel">Cancel</button></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">${id?`<a class="sbtn" style="display:inline-flex;align-items:center" href="index.html#/product/${esc(id)}" target="_blank">View in store</a><button type="button" class="sbtn" id="dup">Duplicate</button><button type="button" class="sbtn danger" id="del">Delete</button>`:''}</div></div>
  </form>`;
  drawImgs();drawOpts();$('#modal').classList.add('open');
  const f=$('#pForm');f.addEventListener('input',()=>{ed.dirty=true});f.addEventListener('change',()=>{ed.dirty=true});
  f.querySelectorAll('[name=stockmode]').forEach(r=>r.onchange=()=>{ed.useOpts=f.stockmode.value==='opts';$('#edOne').hidden=ed.useOpts;$('#edOpts').hidden=!ed.useOpts;if(ed.useOpts&&!ed.opts.length){ed.opts=[{name:'',stock:0}];drawOpts()}});
  f.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{const k=b.dataset.preset;if(ed.opts.some(o=>o.name)&&!confirm('Replace the current options with '+k+'s?'))return;
    f.optionLabel.value=k;ed.opts=OPT_PRESETS[k].map(n=>({name:n,stock:0}));ed.dirty=true;drawOpts()});
  $('#optAdd').onclick=()=>{ed.opts.push({name:'',stock:0});drawOpts();const r=document.querySelectorAll('[data-on]');r[r.length-1].focus()};
  $('#cancel').onclick=()=>edClose();
  $('#upl').onchange=async e=>{const i=e.target;const lab=i.parentElement;lab.style.opacity=.5;
    try{let n=0;for(const file of i.files){toast('Uploading photo '+(++n)+' of '+i.files.length+'…');ed.imgs.push(await L.uploadImage(await shrink(file)))}ed.dirty=true;drawImgs();toast('Photos added')}
    catch(err){toast('Upload failed: '+(err.message||err))}lab.style.opacity=1;i.value=''};
  if(id){$('#del').onclick=()=>{if(confirm('Delete "'+p.name+'"? This cannot be undone.\nTip: tick "Hide from the website" instead if you may sell it again.')){D().products=D().products.filter(x=>x.id!==id);L.save();ed=null;closeModal();render();toast('Product deleted')}};
    $('#dup').onclick=()=>{if(ed.dirty&&!confirm('Discard unsaved changes and duplicate?'))return;editor(null,p)}}
  const save=next=>{const d=Object.fromEntries(new FormData(f)),w=edCollect(d);if(typeof w==='string')return toast(w);
    if(id)Object.assign(src,w);
    else{const np={id:L.uid('p'),created:Date.now(),...w};D().products.unshift(np);
      L.save().then(()=>{if(hasOpts(np))np.options.forEach(o=>{if(+o.stock>0)L.syncBatchDelta(np.id,o.name,+o.stock,np.cost,'Initial stock').catch(()=>{})});
        else if(+np.stock>0)L.syncBatchDelta(np.id,'',+np.stock,np.cost,'Initial stock').catch(()=>{})});
      ed=null;toast('Saved: '+w.name);if(next){editor();const c=$('#pForm').category;c.value=w.category}else{closeModal();render()}return}
    L.save();ed=null;toast('Saved: '+w.name);if(next){editor();const c=$('#pForm').category;c.value=w.category}else{closeModal();render()}};
  f.onsubmit=e=>{e.preventDefault();save(false)};if($('#saveNext'))$('#saveNext').onclick=()=>{if(f.reportValidity())save(true)};
  document.querySelectorAll('[data-close-ed]').forEach(a=>a.onclick=e=>{if(!edClose())e.preventDefault()});
}
function edCollect(d){
  const name=(d.name||'').trim();if(!name)return 'Please give the product a name';
  const price=+d.price;if(!(price>0))return 'Please enter a price';
  const salePrice=d.salePrice?+d.salePrice:null;if(salePrice&&salePrice>=price)return 'The sale price must be lower than the price';
  let options=[];
  if(ed.useOpts){options=ed.opts.map(o=>({name:String(o.name||'').trim(),stock:Math.max(0,parseInt(o.stock)||0),...(String(o.sku||'').trim()?{sku:String(o.sku).trim()}:{})})).filter(o=>o.name);
    if(!options.length)return 'Add at least one size / color, or choose "One size"';
    const names=options.map(o=>o.name.toLowerCase());if(new Set(names).size!==names.length)return 'Two options have the same name'}
  const sku=(d.sku||'').trim(),codes=[sku,...options.map(o=>o.sku)].filter(Boolean);
  const clash=codes.find(c=>D().products.some(x=>x.id!==ed.id&&(String(x.sku||'')===c||(x.options||[]).some(o=>o.sku===c))));if(clash)return 'Barcode '+clash+' is already used by another product';
  if(new Set(codes).size!==codes.length)return 'The same barcode is used twice';
  const w={name,category:d.category,price,salePrice,saleEnds:salePrice?(d.saleEnds||''):'',sku,description:(d.description||'').trim(),images:ed.imgs,options,optionLabel:ed.useOpts?(d.optionLabel||'').trim():'',
    stock:options.length?options.reduce((a,o)=>a+o.stock,0):Math.max(0,parseInt(d.stock)||0),isNew:!!d.isNew,best:!!d.best,hidden:!!d.hidden};
  if(isOwner())w.cost=d.cost===''||d.cost==null?null:+d.cost;
  return w}
function edClose(){if(ed&&ed.dirty&&!confirm('You have unsaved changes. Close without saving?'))return false;ed=null;closeModal();return true}
function drawOpts(){const box=$('#optRows');if(!box)return;
  box.innerHTML=ed.opts.length?`<table style="margin-bottom:8px"><tr><th>Name</th><th>Stock</th><th>Barcode</th><th></th></tr>${ed.opts.map((o,i)=>`<tr><td><input data-on="${i}" value="${esc(o.name)}" placeholder="e.g. 7" style="width:100%"></td><td><input data-os="${i}" type="number" min="0" value="${+o.stock||0}" style="width:80px"></td><td><input data-ok="${i}" value="${esc(o.sku||'')}" placeholder="optional" style="width:130px"></td><td><button type="button" class="sbtn danger" data-od="${i}" aria-label="Remove option">✕</button></td></tr>`).join('')}</table>
   <p class="muted" style="font-size:12px;margin:0 0 8px">Total stock: ${ed.opts.reduce((a,o)=>a+(parseInt(o.stock)||0),0)}</p>`:'';
  box.querySelectorAll('[data-on]').forEach(x=>x.oninput=()=>{ed.opts[+x.dataset.on].name=x.value});
  box.querySelectorAll('[data-os]').forEach(x=>x.oninput=()=>{ed.opts[+x.dataset.os].stock=x.value});
  box.querySelectorAll('[data-os]').forEach(x=>x.onchange=()=>drawOpts());
  box.querySelectorAll('[data-ok]').forEach(x=>x.oninput=()=>{ed.opts[+x.dataset.ok].sku=x.value});
  box.querySelectorAll('[data-od]').forEach(x=>x.onclick=()=>{ed.opts.splice(+x.dataset.od,1);ed.dirty=true;drawOpts()})}
function drawImgs(){const box=$('#imgs');if(!box)return;
  box.innerHTML=ed.imgs.map((s,i)=>`<div style="width:96px;height:auto"><div style="position:relative;width:96px;height:96px;border-radius:4px;overflow:hidden;background:var(--pearl);${i?'':'outline:2px solid var(--brand)'}"><img src="${esc(s)}" alt="" style="width:100%;height:100%;object-fit:cover">
    <button type="button" data-ri="${i}" aria-label="Remove photo" style="position:absolute;top:2px;right:2px;width:22px;height:22px;border-radius:50%;border:0;background:var(--ink);color:#fff;cursor:pointer;font-size:12px">✕</button></div>
    <div style="display:flex;gap:2px;justify-content:center;margin-top:4px;font-size:11px">${i?`<button type="button" class="sbtn" style="min-height:24px;padding:0 6px" data-rl="${i}" aria-label="Move left">◀</button><button type="button" class="sbtn" style="min-height:24px;padding:0 6px" data-rm="${i}">Main</button>`:'<span class="muted">Main photo</span>'}</div></div>`).join('')||'<span class="muted" style="font-size:13px">No photos yet — the shop shows a drawn placeholder until you add one.</span>';
  box.querySelectorAll('[data-ri]').forEach(b=>b.onclick=()=>{ed.imgs.splice(+b.dataset.ri,1);ed.dirty=true;drawImgs()});
  box.querySelectorAll('[data-rl]').forEach(b=>b.onclick=()=>{const i=+b.dataset.rl;[ed.imgs[i-1],ed.imgs[i]]=[ed.imgs[i],ed.imgs[i-1]];ed.dirty=true;drawImgs()});
  box.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{const i=+b.dataset.rm;ed.imgs.unshift(ed.imgs.splice(i,1)[0]);ed.dirty=true;drawImgs()})}
function shrink(file){return new Promise((res,rej)=>{const r=new FileReader();r.onerror=()=>rej(new Error('Could not read the photo'));r.onload=()=>{const im=new Image();im.onerror=()=>rej(new Error('That file is not a photo'));im.onload=()=>{const m=1200,k=Math.min(1,m/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);c.toBlob(res,'image/jpeg',.85)};im.src=r.result};r.readAsDataURL(file)})}
function closeModal(){$('#modal').classList.remove('open')}
$('#modal').onclick=e=>{if(e.target.id==='modal'){if(ed)edClose();else closeModal()}};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#modal').classList.contains('open')){camStop();if(ed)edClose();else closeModal()}});

/* ---------- products list: filters, bulk actions, CSV import / export ---------- */
const PFILTERS={all:'All products',live:'Live on website',hidden:'Hidden',low:'Low stock (5 or less)',out:'Out of stock',sale:'On sale',nophoto:'Missing photo',nocost:'Missing cost price',sample:'Sample products'};
const pFilter=(p,f)=>({all:1,live:!p.hidden,hidden:p.hidden,low:pst(p)>0&&pst(p)<=5,out:pst(p)<=0,sale:L.onSale(p),nophoto:!(p.images||[]).length,nocost:p.cost==null,sample:/^Sample/.test(p.name)})[f||'all'];
let psel=new Set();
function products(){
  const q=(window._pq||'').toLowerCase(),c=window._pc||'',f=window._pf||'all';
  const list=D().products.filter(p=>(!q||p.name.toLowerCase().includes(q)||String(p.sku||'').toLowerCase().includes(q)||(p.options||[]).some(o=>String(o.sku||'').toLowerCase().includes(q)))&&(!c||p.category===c)&&pFilter(p,f));
  psel=new Set([...psel].filter(id=>list.some(p=>p.id===id)));
  const sel=psel.size;
  return `<h1>Products</h1>
  <div class="row"><button class="btn" id="newP">+ Add product</button><button class="sbtn" id="csvImp">Import from spreadsheet</button><button class="sbtn" id="csvExp">Export to spreadsheet</button></div>
  <div class="row"><input id="pq" placeholder="Search name or barcode" value="${esc(window._pq||'')}">
   <select id="pc"><option value="">All categories</option>${CATEGORIES.map(x=>`<option value="${esc(x.id)}" ${x.id===c?'selected':''}>${esc(x.name)}</option>`).join('')}</select>
   <select id="pf">${Object.entries(PFILTERS).map(([k,v])=>`<option value="${k}" ${k===f?'selected':''}>${v} (${D().products.filter(p=>pFilter(p,k)).length})</option>`).join('')}</select></div>
  ${sel?`<div class="row panel" style="position:sticky;top:0;z-index:5;margin-bottom:12px"><strong>${sel} selected</strong>
   <button class="sbtn" data-bulk="show">Show on website</button><button class="sbtn" data-bulk="hide">Hide</button><button class="sbtn" data-bulk="new">Mark new</button><button class="sbtn" data-bulk="unnew">Not new</button><button class="sbtn" data-bulk="best">Best seller</button><button class="sbtn" data-bulk="unbest">Not best</button>
   <select id="bulkCat"><option value="">Move to category…</option>${CATEGORIES.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>
   <button class="sbtn danger" data-bulk="delete">Delete</button><button class="sbtn" data-bulk="none">Clear selection</button></div>`:''}
  <div class="panel"><table><tr><th><input type="checkbox" id="pall" ${sel&&sel===list.length?'checked':''} aria-label="Select all"></th><th></th><th>Barcode</th><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th></th></tr>
  ${list.map(p=>{const optSkus=(p.options||[]).map(o=>o.sku).filter(Boolean);return `<tr><td><input type="checkbox" data-psel="${p.id}" ${psel.has(p.id)?'checked':''} aria-label="Select ${esc(p.name)}"></td><td><div class="mini">${img(p)}</div></td>
   <td>${p.sku?`<span class="pill" style="font-size:11px;font-weight:600">${esc(p.sku)}</span>`:'<span class="muted">—</span>'}${optSkus.length?`<br><span class="muted" style="font-size:11px">${optSkus.map(esc).join(', ')}</span>`:''}</td>
   <td>${esc(p.name)}${!(p.images||[]).length?'<br><span class="pill s-warn" style="font-size:11px">no photo</span>':''}</td><td>${esc(catName(p.category))}</td>
   <td>${L.onSale(p)?`<span style="color:var(--rose-deep)">${money(p.salePrice)}</span> <s class="muted">${money(p.price)}</s>`:money(p.price)}</td>
   <td>${stockPill(pst(p))}${hasOpts(p)?`<br><span class="muted" style="font-size:12px">${p.options.length} options</span>`:''}</td><td>${p.hidden?'<span class="pill">Hidden</span>':'<span class="pill s-ok">Live</span>'} ${p.isNew?'<span class="pill">New</span>':''} ${p.best?'<span class="pill">Best</span>':''}</td>
   <td style="white-space:nowrap"><button class="sbtn" data-edit="${p.id}">Edit</button> <button class="sbtn" data-dup="${p.id}">Duplicate</button></td></tr>`}).join('')||'<tr><td colspan="9" class="muted">No products match.</td></tr>'}</table></div>`;
}
const CSV_COLS=['name','category','price','sale_price','sale_ends','stock','options','barcode','cost','description','hidden','new','best_seller'];
function csvParse(t){const rows=[];let row=[],v='',q=false;t=t.replace(/^﻿/,'');
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(q){if(ch==='"'){if(t[i+1]==='"'){v+='"';i++}else q=false}else v+=ch}
    else if(ch==='"')q=true;else if(ch===','||ch===';'&&!t.includes(',')){row.push(v);v=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&t[i+1]==='\n')i++;row.push(v);rows.push(row);row=[];v=''}else v+=ch}
  if(v!==''||row.length){row.push(v);rows.push(row)}return rows.filter(r=>r.some(x=>x.trim()!==''))}
const csvCell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
function csvDownload(name,rows){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv'}));a.download=name;a.click()}
function productsCsv(template){
  const rows=[CSV_COLS];
  if(template)rows.push(['Luna pendant necklace','Necklaces','45','','','10','','','12','18k gold plated, 45 cm chain, waterproof','no','yes','no'],['Signet ring','Rings','32','26','2026-12-31','','5:2|6:4|7:3','','8','Gold plated signet ring','no','no','yes']);
  else D().products.forEach(p=>rows.push([p.name,catName(p.category),p.price,p.salePrice??'',p.saleEnds||'',hasOpts(p)?'':p.stock,(p.options||[]).map(o=>o.name+':'+(+o.stock||0)+(o.sku?':'+o.sku:'')).join('|'),p.sku||'',isOwner()?p.cost??'':'',p.description||'',p.hidden?'yes':'no',p.isNew?'yes':'no',p.best?'yes':'no']));
  csvDownload(template?'eclat-products-template.csv':'eclat-products.csv',rows)}
function importModal(){
  $('#modalBox').innerHTML=`<h2 style="font-size:26px">Import products from a spreadsheet</h2>
   <ol class="muted" style="font-size:14px;padding-left:18px"><li>Download the template and open it in Excel or Google Sheets.</li><li>Fill one row per product. <strong>name, category and price</strong> are required. For sizes write e.g. <code>6:3|7:5</code> (size:stock).</li><li>Save as <strong>CSV</strong> and choose the file below. You can check everything before it is added.</li></ol>
   <p class="muted" style="font-size:13px">Rows whose barcode or exact name matches an existing product <strong>update</strong> that product; other rows are added as new. Photos are added afterwards in each product.</p>
   <div class="row"><button class="sbtn" id="csvTpl">Download template</button><label class="btn" style="cursor:pointer">Choose CSV file<input type="file" accept=".csv,text/csv" id="csvFile" hidden></label><button class="sbtn" id="csvCancel">Cancel</button></div><div id="csvPrev"></div>`;
  $('#modal').classList.add('open');$('#csvTpl').onclick=()=>productsCsv(true);$('#csvCancel').onclick=closeModal;
  $('#csvFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;const rows=csvParse(await file.text());
    if(rows.length<2)return toast('The file has no product rows');
    const head=rows[0].map(h=>h.trim().toLowerCase().replace(/\s+/g,'_')),col=k=>head.indexOf(k);
    if(col('name')<0||col('price')<0)return toast('The first row must contain the column names (use the template)');
    const yes=v=>/^(yes|y|true|1|x)$/i.test(String(v||'').trim());
    const plan=rows.slice(1).map((r,i)=>{const g=k=>col(k)<0?'':String(r[col(k)]??'').trim();const errs=[];
      const name=g('name');if(!name)errs.push('no name');const price=parseFloat(g('price'));if(!(price>0))errs.push('no price');
      const cg=g('category').toLowerCase(),cat=CATEGORIES.find(c=>c.id===cg||c.name.toLowerCase()===cg);if(!cat)errs.push('unknown category "'+g('category')+'"');
      const sku=g('barcode'),match=D().products.find(p=>(sku&&p.sku===sku)||p.name.toLowerCase()===name.toLowerCase());
      const options=g('options')?g('options').split('|').map(x=>{const [n,s,k]=x.split(':'),nm=(n||'').trim(),old=match&&(match.options||[]).find(o=>o.name===nm),osku=(k||old&&old.sku||'').trim();return {name:nm,stock:Math.max(0,parseInt(s)||0),...(osku?{sku:osku}:{})}}).filter(o=>o.name):[];
      const sp=parseFloat(g('sale_price'));const salePrice=sp>0&&sp<price?sp:null;if(g('sale_price')&&!salePrice)errs.push('sale price must be lower than price');
      const cost=parseFloat(g('cost'));
      const data={name,category:cat&&cat.id,price,salePrice,saleEnds:salePrice?g('sale_ends'):'',sku,description:g('description'),options,optionLabel:options.length?(match&&match.optionLabel)||'Size':'',
        stock:options.length?options.reduce((a,o)=>a+o.stock,0):Math.max(0,parseInt(g('stock'))||0),hidden:yes(g('hidden')),isNew:yes(g('new')),best:yes(g('best_seller'))};
      if(isOwner()&&col('cost')>=0)data.cost=cost>=0&&g('cost')!==''?cost:null;
      return {line:i+2,data,match,errs}});
    const ok=plan.filter(x=>!x.errs.length),bad=plan.filter(x=>x.errs.length);
    $('#csvPrev').innerHTML=`<div class="panel" style="margin-top:12px"><p><strong>${ok.filter(x=>!x.match).length}</strong> new · <strong>${ok.filter(x=>x.match).length}</strong> updated${bad.length?` · <strong style="color:var(--danger)">${bad.length} with problems (skipped)</strong>`:''}</p>
     ${bad.length?`<ul style="font-size:13px;color:var(--danger)">${bad.map(x=>`<li>Row ${x.line}: ${esc(x.errs.join(', '))}</li>`).join('')}</ul>`:''}
     <table>${ok.slice(0,50).map(x=>`<tr><td>${x.match?'Update':'New'}</td><td>${esc(x.data.name)}</td><td>${esc(catName(x.data.category))}</td><td>${money(x.data.price)}</td><td>${x.data.stock}</td></tr>`).join('')}</table>${ok.length>50?`<p class="muted">…and ${ok.length-50} more</p>`:''}
     <button class="btn" id="csvGo" ${ok.length?'':'disabled'}>Import ${ok.length} product(s)</button></div>`;
    $('#csvGo').onclick=()=>{ok.forEach(x=>{if(x.match)Object.assign(x.match,x.data);else D().products.unshift({id:L.uid('p'),created:Date.now(),images:[],...x.data})});
      L.save();closeModal();render();toast(ok.length+' products imported')}}}
document.addEventListener('click',e=>{const t=e.target;
  if(t.dataset.dup){const p=D().products.find(p=>p.id===t.dataset.dup);if(p)editor(null,p)}
  if(t.id==='csvImp')importModal();
  if(t.id==='csvExp')productsCsv(false);
  if(t.dataset.bulk){const ids=[...psel],ps=D().products.filter(p=>psel.has(p.id)),b=t.dataset.bulk;
    if(b==='none'){psel.clear();return render()}
    if(b==='delete'){if(!confirm('Delete '+ids.length+' product(s)? This cannot be undone.'))return;D().products=D().products.filter(p=>!psel.has(p.id));psel.clear()}
    else ps.forEach(p=>{if(b==='show')p.hidden=false;if(b==='hide')p.hidden=true;if(b==='new')p.isNew=true;if(b==='unnew')p.isNew=false;if(b==='best')p.best=true;if(b==='unbest')p.best=false});
    L.save();render();toast(ids.length+' product(s) updated')}
});
document.addEventListener('change',e=>{const t=e.target;
  if(t.dataset.psel){t.checked?psel.add(t.dataset.psel):psel.delete(t.dataset.psel);render()}
  if(t.id==='pall'){if(t.checked)document.querySelectorAll('[data-psel]').forEach(x=>psel.add(x.dataset.psel));else psel.clear();render()}
  if(t.id==='pf'){window._pf=t.value;render()}
  if(t.id==='bulkCat'&&t.value){D().products.forEach(p=>{if(psel.has(p.id))p.category=t.value});L.save();render();toast('Moved to '+catName(t.value))}
});

const WA_MSG={
  confirm:(o,c)=>`Hello ${c.name||''}, thank you for your MONCLLÉRA order ${o.id} (${money(toCollect(o))}). We'd like to confirm your order and delivery address: ${o.address||''}. Is everything correct?`,
  shipped:(o,c)=>`Hello ${c.name||''}, your MONCLLÉRA order ${o.id} is on its way!${o.courier?' Courier: '+o.courier+'.':''}${o.tracking?' Tracking: '+o.tracking+'.':''}${toCollect(o)>0?' Please have '+money(toCollect(o))+' ready in cash.':''}`,
  delivered:(o,c)=>`Hello ${c.name||''}, your MONCLLÉRA order ${o.id} has been delivered. We hope you love it! 💛`};
const waTo=(c,txt)=>{const n=lbPhone(c.phone);return n?'https://wa.me/'+n+'?text='+encodeURIComponent(txt):''};
function invoiceHtml(o,c){const s=D().settings,ct=s.content||{};
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${o.id}</title><style>body{font:14px/1.5 Arial,sans-serif;color:#2E2A26;max-width:720px;margin:32px auto;padding:0 24px}h1{font-family:Didot,Georgia,serif;font-weight:400;letter-spacing:.2em;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}td:last-child,th:last-child{text-align:right}.top{display:flex;justify-content:space-between;align-items:flex-start}.muted{color:#777}.tot td{border:0;padding:4px 8px}@media print{button{display:none}}</style></head><body>
  <div class="top"><div><h1>MONCLLÉRA</h1><div class="muted">${esc(ct.email||'')}${s.whatsapp?' · +'+esc(s.whatsapp):''}</div></div><div style="text-align:right"><strong>Invoice ${o.id}</strong><br>${date(o.created)}<br>${esc(o.payment||'Cash on delivery')}</div></div>
  <p style="margin-top:24px"><strong>Bill to</strong><br>${esc(c.name||'Walk-in')}<br>${esc(c.phone||'')} ${c.email?'· '+esc(c.email):''}<br>${esc(o.address||'')}</p>
  <table><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>${o.items.map(i=>{const sk=itemSku(i);return `<tr><td>${esc(i.name)}${sk?` <span class="muted">(${esc(sk)})</span>`:''}</td><td>${i.qty}</td><td>${money(i.price)}</td><td>${money(i.price*i.qty)}</td></tr>`}).join('')}</table>
  <table class="tot"><tr><td>Subtotal</td><td>${money(o.subtotal)}</td></tr>${o.discount?`<tr><td>Discount ${esc(o.code||'')}</td><td>−${money(o.discount)}</td></tr>`:''}<tr><td>Shipping${o.zone?' ('+esc(o.zone)+')':''}</td><td>${o.shipping?money(o.shipping):'Free'}</td></tr>${o.codFee?`<tr><td>Cash on delivery fee</td><td>${money(o.codFee)}</td></tr>`:''}<tr><td><strong>Total</strong></td><td><strong>${money(o.total)}</strong></td></tr>${o.giftUsed?`<tr><td>Gift card ${esc(o.giftCode||'')}</td><td>−${money(o.giftUsed)}</td></tr><tr><td><strong>${o.payment&&o.payment.includes('Cash on delivery')?'To pay on delivery':'Paid'}</strong></td><td><strong>${money(o.total-o.giftUsed)}</strong></td></tr>`:''}${(o.returns||[]).map(r=>`<tr><td>Refund ${date(r.date)} (${esc(r.method)})</td><td>−${money(r.amount)}</td></tr>`).join('')}</table>
  ${o.courier||o.tracking?`<p class="muted">Courier: ${esc(o.courier||'—')} · Tracking: ${esc(o.tracking||'—')}</p>`:''}${o.note?`<p class="muted">Note: ${esc(o.note)}</p>`:''}
  <p style="margin-top:32px;text-align:center" class="muted">Thank you for shopping with MONCLLÉRA</p><p style="text-align:center"><button type="button" data-print-btn>Print</button></p></body></html>`}
function orderModal(id){const o=D().orders.find(o=>String(o.id)===String(id));if(!o)return;const c=D().customers.find(c=>c.id===o.customerId)||{};const due=toCollect(o);const act=orderActionsHtml(o);
  $('#modalBox').innerHTML=`<div class="row" style="justify-content:space-between;margin:0 0 4px"><h2 style="font-size:26px">Order ${esc(o.id)}</h2><span class="pill ${stCls(o.status)}">${esc(o.status)}</span></div>
  ${act?`<div class="row" style="margin:6px 0 10px">${act}</div>`:''}
  <p class="muted" style="margin-top:0">${date(o.created)} · ${esc(o.channel||'Online')} · ${esc(o.payment||'Cash on delivery')}${isCOD(o)&&due>0&&o.status!=='Cancelled'?' · <strong>Collect '+money(due)+'</strong>':''}</p>${o.note?`<p class="note">${esc(o.note)}</p>`:''}
  <p><strong>${esc(c.name||'')}</strong><br>${esc(c.email||'')} ${c.phone?'· '+esc(c.phone):''}<br>${esc(o.address)}</p>
  <table>${o.items.map((i,k)=>{const rq=returnedQty(o,k),sk=itemSku(i),im=itemImg(i,52);return `<tr><td><div style="display:flex;align-items:center;gap:12px">${im}<div>${sk?`<span class="pill" style="font-size:11px;font-weight:600">${esc(sk)}</span> `:''}<strong>${esc(i.name)}</strong> × ${i.qty}${+i.disc?` <span class="muted" style="font-size:12px">(−${money(i.disc)} disc.)</span>`:''}${rq?` <span class="pill s-bad" style="font-size:11px">${rq} returned</span>`:''}</div></div></td><td style="text-align:right">${money(i.price*i.qty)}</td></tr>`}).join('')}
  <tr><td>Subtotal</td><td style="text-align:right">${money(o.subtotal)}</td></tr>${o.discount?`<tr><td>Discount ${esc(o.code)}</td><td style="text-align:right">−${money(o.discount)}</td></tr>`:''}
  <tr><td>Shipping</td><td style="text-align:right">${o.shipping?money(o.shipping):'Free'}</td></tr>${o.codFee?`<tr><td>COD fee</td><td style="text-align:right">${money(o.codFee)}</td></tr>`:''}<tr><td><strong>Total</strong></td><td style="text-align:right"><strong>${money(o.total)}</strong></td></tr>
  ${o.giftUsed?`<tr><td>Gift card ${esc(o.giftCode||'')}</td><td style="text-align:right">−${money(o.giftUsed)}</td></tr>`:''}
  ${(o.payments||[]).map(p=>`<tr><td class="muted">Paid · ${esc(p.method)}</td><td style="text-align:right" class="muted">${money(p.amount)}</td></tr>`).join('')}
  ${o.received!=null?`<tr><td class="muted">Cash received / change</td><td style="text-align:right" class="muted">${money(o.received)} / ${money(o.received-(o.payments||[]).filter(p=>p.method==='Cash').reduce((a,p)=>a+(+p.amount||0),0))}</td></tr>`:''}
  ${(o.returns||[]).map(r=>`<tr><td style="color:var(--danger)">Return ${date(r.date)} · ${r.items.map(i=>esc(i.name)+' × '+i.qty).join(', ')} · ${esc(r.method)}${r.note?' · '+esc(r.note):''}</td><td style="text-align:right;color:var(--danger)">−${money(r.amount)}</td></tr>`).join('')}</table>
  ${o.staff?`<p class="muted" style="font-size:13px">Served by ${esc(o.staff)}</p>`:''}${cardsBox(o)}
  <div class="two" style="margin-top:16px"><div class="field"><label>Delivery address</label><input id="oAddr" value="${esc(o.address||'')}"></div><div class="field"><label>Order note</label><input id="oNote" value="${esc(o.note||'')}" placeholder="Optional note"></div></div>
  <div class="two"><div class="field"><label>Courier</label><input id="oCourier" value="${esc(o.courier||'')}" placeholder="e.g. Wakilni, Toters, own driver"></div><div class="field"><label>Tracking number</label><input id="oTrack" value="${esc(o.tracking||'')}"></div></div>
  <div class="row"><button class="btn" id="oSave">Save</button><button class="sbtn" id="oPrint">Print invoice</button><button class="sbtn" id="oRcpt">Print receipt</button>${o.status!=='Cancelled'&&o.items.some((i,k)=>i.productId&&i.qty-returnedQty(o,k)>0)?'<button class="sbtn" id="oReturn">Return / refund</button>':''}
   ${digits(c.phone)?`<a class="sbtn" style="display:inline-flex;align-items:center" target="_blank" rel="noopener" id="waConf" href="${waTo(c,WA_MSG.confirm(o,c))}">WhatsApp: confirm</a><a class="sbtn" style="display:inline-flex;align-items:center" target="_blank" rel="noopener" id="waShip" href="${waTo(c,WA_MSG.shipped(o,c))}">WhatsApp: shipped</a><a class="sbtn" style="display:inline-flex;align-items:center" target="_blank" rel="noopener" id="waDeliv" href="${waTo(c,WA_MSG.delivered(o,c))}">WhatsApp: delivered</a>`:'<span class="muted" style="font-size:13px">No phone number for WhatsApp</span>'}
   <button class="sbtn" data-close-modal>Close</button></div>`;$('#modal').classList.add('open');
  const syncFields=()=>{o.address=$('#oAddr').value.trim();o.note=$('#oNote').value.trim();o.courier=$('#oCourier').value.trim();o.tracking=$('#oTrack').value.trim();
    if($('#waConf'))$('#waConf').href=waTo(c,WA_MSG.confirm(o,c));
    if($('#waShip'))$('#waShip').href=waTo(c,WA_MSG.shipped(o,c))};
  ['#oAddr','#oNote','#oCourier','#oTrack'].forEach(s=>{const el=$(s);if(el)el.oninput=syncFields});
  ['#waConf','#waShip','#waDeliv'].forEach(s=>{const el=$(s);if(el)el.onclick=()=>{syncFields();L.save()}});
  $('#oSave').onclick=()=>{syncFields();L.save();render();toast('Saved');orderModal(id)};
  $('#oPrint').onclick=()=>{syncFields();printDoc(invoiceHtml(o,c))};$('#oRcpt').onclick=()=>printDoc(receiptHtml(o));
  if($('#oReturn'))$('#oReturn').onclick=()=>returnModal(id)}
function custModal(id){const c=D().customers.find(c=>c.id===id),os=D().orders.filter(o=>o.customerId===id);
  $('#modalBox').innerHTML=`<h2 style="font-size:26px">${esc(c.name)}</h2><p class="muted">${esc(c.email)} ${c.phone?'· '+esc(c.phone):''} · ${esc(c.city||'')}</p>
  <div class="field"><label>Notes</label><textarea id="cnote" rows="3">${esc(c.notes||'')}</textarea></div>
  <div class="panel">${orderTable(os)}</div><div class="row"><button class="btn" id="csave">Save notes</button><button class="sbtn" id="cclose">Close</button></div>`;
  $('#modal').classList.add('open');$('#cclose').onclick=closeModal;$('#csave').onclick=()=>{c.notes=$('#cnote').value;L.save();toast('Saved');closeModal()}}

/* F4: the database message is logged for the developer, the admin sees a plain sentence */
function giftSaveFailed(code,error){console.warn('gift_cards update failed',code,error);
  toast('Could not save gift card '+code+'. Check your connection and try again. If it keeps happening, ask the owner to check admin access.')}
/* a cancelled order must not count as used: give back its stock, its promo use and any gift-card credit.
   sign=1 when the order is cancelled, -1 when a cancelled order is brought back */
function cancelFx(o,sign){
  restock(o,sign);
  const pr=o.code?D().promos.find(p=>String(p.code||'').toUpperCase()===String(o.code).toUpperCase()):null;
  if(pr)pr.uses=Math.max(0,(+pr.uses||0)-sign);
  /* gift cards that were SOLD in this order stop working when it is cancelled (and work again if it is reopened) */
  D().giftCards.filter(c=>(c.orderId===String(o.id)||c.orderId===o.id)&&c.from!=='MONCLLÉRA store credit').forEach(c=>{const nb=sign===1?0:(+c.amount||0);if(+c.balance===nb)return;c.balance=nb;
    L.sb.from('gift_cards').update({balance:nb}).eq('code',c.code).then(({error})=>{if(error)giftSaveFailed(c.code,error)})});
  const used=+o.giftUsed||0,g=o.giftCode&&D().giftCards.find(x=>x.code===o.giftCode);
  if(g&&used){const nb=Math.max(0,(+g.balance||0)+sign*used);g.balance=nb;
    L.sb.from('gift_cards').update({balance:nb}).eq('code',o.giftCode).then(({error})=>{if(error)giftSaveFailed(o.giftCode,error)})}
}
const restock=(o,sign)=>o.items.forEach(i=>{const p=D().products.find(p=>p.id===i.productId);if(!p)return;
  if(i.option&&hasOpts(p)){const op=p.options.find(x=>x.name===i.option);if(op)op.stock=Math.max(0,(+op.stock||0)+sign*i.qty);p.stock=pst(p)}
  else if(hasOpts(p))toast(p.name+': adjust option stock by hand in Inventory');
  else p.stock=Math.max(0,p.stock+sign*i.qty)});

/* ---------- backup: every row of every table, read in pages of 1000 ---------- */
async function backup(btn){btn.disabled=true;const old=btn.textContent;
  try{const out={exportedAt:new Date().toISOString(),project:'MONCLLÉRA'};
    for(const t of ['products','customers','orders','promos','gift_cards','inventory_batches','subscribers','messages','settings','admins','audit_log']){
      const rows=[];for(let from=0;;from+=1000){btn.textContent='Backing up '+t+'…';
        const {data,error}=await L.sb.from(t).select('*').range(from,from+999);
        if(error){if(t==='inventory_batches'||t==='audit_log')break;throw error}
        rows.push(...data);if(data.length<1000)break}
      out[t]=rows}
    const day=new Date().toISOString().slice(0,10),a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,1)],{type:'application/json'}));a.download='eclat-backup-'+day+'.json';a.click();
    try{localStorage.setItem('eclat_last_backup',day)}catch(e){}
    toast('Backup downloaded: '+out.orders.length+' orders, '+out.products.length+' products')}
  catch(e){toast('Backup failed: '+(e.message||e))}
  btn.disabled=false;btn.textContent=old}

/* ---------- activity (audit) log: loaded on demand, owners only ---------- */
let audit=null,auditErr='';
const TBL={products:'Product',orders:'Order',customers:'Customer',promos:'Discount code',gift_cards:'Gift card',settings:'Settings',admins:'Team'};
const FIELD_LBL={name:'Name',price:'Price',sale_price:'Sale price',sale_ends:'Sale ends',cost:'Cost',stock:'Stock',category:'Category',description:'Description',images:'Photos',options:'Options',option_label:'Option type',is_new:'New arrival',best:'Best seller',hidden:'Hidden from site',sku:'Barcode',status:'Status',total:'Total',subtotal:'Subtotal',discount:'Discount',shipping:'Shipping',cod_fee:'COD fee',refunded:'Refunded',returns:'Returns',courier:'Courier',tracking:'Tracking #',address:'Address',zone:'Delivery area',note:'Note',notes:'Notes',payment:'Payment',payments:'Payments',balance:'Balance',amount:'Amount',uses:'Times used',active:'Active',role:'Role',announcement:'Announcement',content:'Storefront texts/photos',campaigns:'Banners',strip:'Home pictures',categories:'Categories',zones:'Delivery areas',phone:'Phone',email:'Email',city:'City'};
const MONEY_KEYS=new Set(['price','sale_price','cost','total','subtotal','discount','shipping','cod_fee','refunded','balance','amount','gift_used']);
function fmtAuditVal(k,v){
  if(v==null||v==='')return '—';
  if(typeof v==='boolean')return v?'Yes':'No';
  if(MONEY_KEYS.has(k)&&!isNaN(+v))return money(+v);
  if(k==='images'&&Array.isArray(v))return v.length+' photo'+(v.length===1?'':'s');
  if(k==='options'&&Array.isArray(v))return v.map(o=>esc(o.name)+' ('+(+o.stock||0)+')').join(', ')||'None';
  if(k==='returns'&&Array.isArray(v))return v.length+' return'+(v.length===1?'':'s');
  if(k==='payments'&&Array.isArray(v))return v.map(p=>esc(p.method)+' '+money(p.amount)).join(', ');
  if(Array.isArray(v))return v.length+' item'+(v.length===1?'':'s');
  if(typeof v==='object'){const ks=Object.keys(v);return ks.length?esc(ks.slice(0,3).join(', '))+(ks.length>3?'…':''):'—'}
  const s=String(v);return esc(s.length>50?s.slice(0,47)+'…':s);
}
async function loadAudit(){audit=null;auditErr='';
  try{const {data,error}=await L.sb.from('audit_log').select('*').order('at',{ascending:false}).limit(500);if(error)throw error;audit=data}
  catch(e){auditErr=/audit_log/.test(e.message||'')?'The activity log is not set up yet — run ECLAT-UPGRADE-5.sql in Supabase.':(e.message||String(e))}
  if(location.hash==='#activity')render()}
function activity(){
  if(!audit&&!auditErr){loadAudit();return '<h1>Activity log</h1><p class="muted">Loading…</p>'}
  if(auditErr)return `<h1>Activity log</h1><p class="note">${esc(auditErr)}</p>`;
  const ft=window._at||'',fq=(window._aq||'').toLowerCase();
  const actorName=a=>{if(a==='website')return '<span class="pill">Website</span>';
    const m=(D().team||[]).find(t=>String(t.email||'').toLowerCase()===String(a||'').toLowerCase());
    return esc(m&&m.name?m.name:String(a||'System').split('@')[0])};
  const targetOf=a=>{const id=a.row_id;
    if(a.tbl==='products'){const p=D().products.find(x=>x.id===id);return `<span class="pill">Product</span> <strong>${esc(p?p.name:id)}</strong>`}
    if(a.tbl==='orders'){const o=D().orders.find(x=>String(x.id)===String(id));const c=o&&D().customers.find(x=>x.id===o.customerId);return `<span class="pill">Order</span> <strong>#${esc(id)}</strong>${c?' <span class="muted">· '+esc(c.name)+'</span>':''}`}
    if(a.tbl==='customers'){const c=D().customers.find(x=>x.id===id);return `<span class="pill">Customer</span> <strong>${esc(c?c.name:id)}</strong>`}
    if(a.tbl==='promos'){const pr=D().promos.find(x=>x.id===id);return `<span class="pill">Discount</span> <strong>${esc(pr?pr.code:id)}</strong>`}
    if(a.tbl==='gift_cards')return `<span class="pill">Gift card</span> <strong>${esc(id)}</strong>`;
    if(a.tbl==='settings')return `<span class="pill">Settings</span> <strong>Storefront &amp; settings</strong>`;
    if(a.tbl==='admins')return `<span class="pill">Team</span> <strong>${esc(id)}</strong>`;
    return `<span class="pill">${esc(TBL[a.tbl]||a.tbl)}</span> <strong>${esc(id||'')}</strong>`};
  const what=a=>{
    if(a.action==='INSERT')return '<span class="pill s-ok">Created</span>';
    if(a.action==='DELETE')return '<span class="pill s-bad">Deleted</span>'+(a.changes&&a.changes.name?' · '+esc(a.changes.name):'');
    const ents=Object.entries(a.changes||{}).filter(([k])=>k!=='updated_at');
    if(!ents.length)return '<span class="muted">Updated</span>';
    return ents.map(([k,[o,n]])=>{
      if(k==='content'&&o&&n&&typeof o==='object'&&typeof n==='object'){
        const dk=Object.keys({...o,...n}).filter(x=>JSON.stringify(o[x])!==JSON.stringify(n[x]));
        return `<strong>Storefront</strong>: updated ${esc(dk.join(', ')||'texts')}`;
      }
      return `<strong>${esc(FIELD_LBL[k]||k.replace(/_/g,' '))}</strong>: ${fmtAuditVal(k,o)} → ${fmtAuditVal(k,n)}`;
    }).join('<br>');
  };
  const list=audit.filter(a=>(!ft||a.tbl===ft)&&(!fq||(a.actor+' '+a.row_id+' '+targetOf(a)+' '+JSON.stringify(a.changes)).toLowerCase().includes(fq)));
  return `<h1>Activity log</h1><p class="muted" style="margin-top:0">A clear history of every change made by your team or by customer orders on the website (latest 500).</p>
  <div class="row"><select id="atbl"><option value="">Everything</option>${Object.entries(TBL).map(([k,v])=>`<option value="${k}" ${k===ft?'selected':''}>${v}</option>`).join('')}</select>
   <input id="aq" placeholder="Search person, product, order #…" value="${esc(window._aq||'')}"><button class="sbtn" id="aref">Refresh</button></div>
  <div class="panel"><table><tr><th>When</th><th>Who</th><th>Item</th><th>What changed</th></tr>
  ${list.map(a=>`<tr><td style="white-space:nowrap;font-size:13px">${new Date(+a.at).toLocaleString('en-GB',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jerusalem'})}</td><td style="font-size:13px">${actorName(a.actor)}</td>
   <td style="font-size:13px">${targetOf(a)}</td><td style="font-size:13px">${what(a)}</td></tr>`).join('')||'<tr><td colspan="4" class="muted">Nothing yet.</td></tr>'}</table></div>`}

/* ---------- campaigns = scheduled website banners ---------- */
const BSTYLES={pink:['#A9466B','#fff'],mint:['#C9DCC6','#2E2A26'],blush:['#E9C1BA','#2E2A26'],dark:['#2E2A26','#FAF6F0']};
const LINKS=[['#/sale','Sale page'],['#/new','New arrivals'],['#/best','Best sellers'],['#/shop/all','Shop all'],['#/gift-card','Gift card']];
const camps=()=>D().settings.campaigns||(D().settings.campaigns=[]);
const campState=c=>{const t=L.today();return !c.active?['Off','']:c.starts&&c.starts>t?['Scheduled','s-mid']:c.ends&&c.ends<t?['Ended','']:['Live','s-ok']};
const bannerPreview=c=>{const [bg,fg]=BSTYLES[c.style]||BSTYLES.pink;return `<div style="background:${bg};color:${fg};padding:18px 20px;border-radius:4px;display:flex;gap:16px;align-items:center;flex-wrap:wrap">${c.image?`<img src="${esc(c.image)}" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:4px">`:''}
  <div style="flex:1;min-width:180px"><div style="font-family:var(--display);font-size:24px;line-height:1.2">${esc(c.title||'Your headline')}</div>${c.text?`<div style="font-size:14px;opacity:.9;margin-top:4px">${esc(c.text)}</div>`:''}</div>
  ${c.button?`<span style="border:1px solid ${fg};padding:10px 18px;border-radius:999px;font:500 12px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase">${esc(c.button)}</span>`:''}</div>`};
let campEdit=null;
function campaigns(embed){const list=camps(),live=list.find(c=>campState(c)[0]==='Live');
  return `${embed?'':'<h1>Campaigns</h1>'}<p class="muted">Banners on your website for sales, new collections, holidays or free delivery. Set start and end dates and they switch on and off by themselves. If two are live at once, the one higher in this list shows.</p>
  <div class="row"><button class="btn" id="campNew">+ New banner</button>${live?`<span class="pill s-ok">Showing now: ${esc(live.title)}</span>`:'<span class="muted" style="font-size:13px">No banner is showing right now.</span>'}</div>
  ${campEdit?campForm():''}
  ${list.map((c,i)=>{const [st,cls]=campState(c);return `<div class="panel"><div class="row" style="justify-content:space-between;margin:0 0 10px"><div><strong>${esc(c.title)}</strong> <span class="pill ${cls}">${st}</span><br><span class="muted" style="font-size:13px">${c.starts||'now'} → ${c.ends||'no end date'} · ${c.where==='all'?'every page':'home page'}${c.link?' · links to '+esc((LINKS.find(l=>l[0]===c.link)||[0,c.link])[1]):''}</span></div>
   <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="sbtn" data-cmv="${i}" data-d="-1" ${i?'':'disabled'} aria-label="Move up">↑</button><button class="sbtn" data-cmv="${i}" data-d="1" ${i<list.length-1?'':'disabled'} aria-label="Move down">↓</button>
    <button class="sbtn" data-ctog="${i}">${c.active?'Turn off':'Turn on'}</button><button class="sbtn" data-cedit="${i}">Edit</button><button class="sbtn danger" data-cdel="${i}">Delete</button></div></div>${bannerPreview(c)}</div>`}).join('')||'<div class="panel muted">No campaigns yet. Example: "Mother\'s Day — 15% off necklaces" from 15 to 21 March, linking to the Sale page.</div>'}`}
function campForm(){const c=campEdit;
  return `<form class="panel" id="campForm" style="max-width:720px"><h2>${c.id?'Edit banner':'New banner'}</h2>
   <div class="field"><label>Headline *</label><input name="title" required maxlength="80" value="${esc(c.title||'')}" placeholder="e.g. Mother's Day — 15% off necklaces"></div>
   <div class="field"><label>Small text</label><input name="text" maxlength="160" value="${esc(c.text||'')}" placeholder="e.g. Use code MOM15 at checkout · free delivery over $75"></div>
   <div class="two"><div class="field"><label>Button text</label><input name="button" maxlength="30" value="${esc(c.button||'')}" placeholder="Shop now"></div>
    <div class="field"><label>Button goes to</label><select name="link"><option value="">— no button —</option>${LINKS.map(([v,n])=>`<option value="${v}" ${v===c.link?'selected':''}>${n}</option>`).join('')}${CATEGORIES.map(k=>`<option value="#/shop/${esc(k.id)}" ${'#/shop/'+k.id===c.link?'selected':''}>Category: ${esc(k.name)}</option>`).join('')}</select></div></div>
   <div class="two"><div class="field"><label>Starts</label><input type="date" name="starts" value="${esc(c.starts||'')}"></div><div class="field"><label>Ends</label><input type="date" name="ends" value="${esc(c.ends||'')}"></div></div>
   <div class="two"><div class="field"><label>Colour</label><select name="style">${Object.keys(BSTYLES).map(k=>`<option ${k===c.style?'selected':''}>${k}</option>`).join('')}</select></div>
    <div class="field"><label>Show on</label><select name="where"><option value="home" ${c.where!=='all'?'selected':''}>Home page only</option><option value="all" ${c.where==='all'?'selected':''}>Every page</option></select></div></div>
   <div class="field"><label>Photo (optional)</label><div class="row" style="margin:0">${c.image?`<img src="${esc(c.image)}" alt="" style="width:60px;height:60px;object-fit:cover;border-radius:4px"><button type="button" class="sbtn" id="campImgDel">Remove</button>`:''}<input type="file" accept="image/*" id="campImg"></div><p class="muted" style="font-size:12px;margin:4px 0 0">Recommended: 800 × 800 px (1:1 square). Auto-resized to max 1200 px.</p></div>
   <p class="muted" style="font-size:13px;margin:0 0 6px">Preview</p><div id="campPrev">${bannerPreview(c)}</div>
   <div class="row" style="margin-top:12px"><button class="btn">Save banner</button><button type="button" class="sbtn" id="campCancel">Cancel</button></div></form>`}
function campRead(){const f=$('#campForm');if(!f)return;Object.assign(campEdit,Object.fromEntries(new FormData(f)));$('#campPrev').innerHTML=bannerPreview(campEdit)}
document.addEventListener('input',e=>{if(e.target.closest&&e.target.closest('#campForm'))campRead()});
document.addEventListener('change',e=>{const t=e.target;if(t.closest&&t.closest('#campForm')&&t.id!=='campImg')campRead();
  if(t.id==='campImg'&&t.files[0]){campRead();toast('Uploading photo…');shrink(t.files[0]).then(b=>L.uploadImage(b)).then(u=>{campEdit.image=u;render();toast('Photo added')}).catch(err=>toast('Upload failed: '+(err.message||err)))}});
document.addEventListener('click',e=>{const t=e.target,list=D().settings&&D().settings.campaigns;
  if(t.id==='campNew'){campEdit={active:true,style:'pink',where:'home',button:'Shop now',link:'#/sale',starts:L.today()};render()}
  if(t.id==='campCancel'){campEdit=null;render()}
  if(t.id==='campImgDel'){campRead();campEdit.image='';render()}
  if(t.dataset.cedit!=null){campEdit={...list[+t.dataset.cedit]};render();scrollTo(0,0)}
  if(t.dataset.ctog!=null){const c=list[+t.dataset.ctog];c.active=!c.active;L.save();render();toast(c.active?'Banner turned on':'Banner turned off')}
  if(t.dataset.cdel!=null&&confirm('Delete this banner?')){list.splice(+t.dataset.cdel,1);L.save();render()}
  if(t.dataset.cmv!=null){const i=+t.dataset.cmv,j=i+ +t.dataset.d;[list[i],list[j]]=[list[j],list[i]];L.save();render()}});
document.addEventListener('submit',e=>{if(e.target.id!=='campForm')return;e.preventDefault();campRead();const c=campEdit;
  if(!String(c.title||'').trim())return toast('Add a headline');if(c.starts&&c.ends&&c.starts>c.ends)return toast('The end date is before the start date');
  const row={id:c.id||L.uid('cp'),title:c.title.trim(),text:(c.text||'').trim(),button:c.link?(c.button||'Shop now').trim():'',link:c.link||'',starts:c.starts||'',ends:c.ends||'',style:c.style||'pink',where:c.where||'home',image:c.image||'',active:c.active!==false};
  const list=camps(),i=list.findIndex(x=>x.id===row.id);i<0?list.unshift(row):list[i]=row;campEdit=null;L.save();render();toast('Banner saved')});

/* ---------- home strip: a moving row of pictures at the top of the home page ---------- */
const stripItems=()=>D().settings.strip||(D().settings.strip=[]);
const stripLinkName=v=>{if(!v)return 'Nothing, just a picture';const l=LINKS.find(x=>x[0]===v);if(l)return 'Opens: '+l[1];
  if(v.startsWith('#/shop/')){const c=CATEGORIES.find(k=>'#/shop/'+k.id===v);return 'Opens category: '+(c?c.name:v)}
  if(v.startsWith('#/product/')){const p=D().products.find(p=>'#/product/'+p.id===v);return 'Opens product: '+(p?p.name:v)}return v};
let stripEdit=null;
function stripPage(embed){const list=stripItems();
  return `${embed?'':'<h1>Home pictures</h1>'}<p class="muted">The big picture at the top of your home page, above “A special touch for every look”, slides through these pictures by itself. Your MONCLLÉRA logo photo is always the first one. Each picture you add can open a category, a product, a page, or nothing at all. Recommended: 1200 × 1200 px (1:1 square) or 960 × 1200 px (4:5 portrait).</p>
  <div class="row"><button class="btn" id="stripNew">+ Add a picture</button>${list.filter(x=>x.active!==false).length?'':''}</div>
  ${stripEdit?stripForm():''}
  <div class="panel"><div class="row" style="margin:0;gap:12px;align-items:center"><img src="${esc(D().settings.content.heroImage||'assets/img/hero-1280.webp')}" alt="" style="width:64px;height:64px;object-fit:contain;background:var(--sage);border-radius:6px"><div><strong>MONCLLÉRA main photo</strong> <span class="pill s-ok">Always first</span><br><span class="muted" style="font-size:13px">Change it in Storefront → Main photo.</span></div></div></div>
  ${list.length?`<div class="panel"><h2>Pictures that slide after it, in this order</h2>${list.map((x,i)=>`<div class="row" style="justify-content:space-between;align-items:center;gap:12px;margin:0 0 12px;padding-bottom:12px;border-bottom:1px solid var(--hairline)">
    <div class="row" style="margin:0;gap:12px;flex:1;min-width:200px"><img src="${esc(x.image)}" alt="" style="width:64px;height:80px;object-fit:cover;border-radius:6px"><div><strong>${esc(x.caption||'No caption')}</strong> ${x.active===false?'<span class="pill">Hidden</span>':'<span class="pill s-ok">Showing</span>'}<br><span class="muted" style="font-size:13px">${esc(stripLinkName(x.link))}</span></div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="sbtn" data-smv="${i}" data-d="-1" ${i?'':'disabled'} aria-label="Move earlier">←</button><button class="sbtn" data-smv="${i}" data-d="1" ${i<list.length-1?'':'disabled'} aria-label="Move later">→</button>
     <button class="sbtn" data-stog="${i}">${x.active===false?'Show':'Hide'}</button><button class="sbtn" data-sedit="${i}">Edit</button><button class="sbtn danger" data-sdel="${i}">Delete</button></div></div>`).join('')}</div>`:
   '<div class="panel muted">No extra pictures yet, so your home page shows only the MONCLLÉRA photo. Press <strong>+ Add a picture</strong>. For example: a photo of your new rings that opens the Rings category.</div>'}`}
function stripForm(){const x=stripEdit;
  return `<form class="panel" id="stripForm" style="max-width:720px"><h2>${x.id?'Edit picture':'New picture'}</h2>
   <div class="field"><label>1 · Picture *</label><div class="row" style="margin:0">${x.image?`<img src="${esc(x.image)}" alt="" style="width:80px;height:100px;object-fit:cover;border-radius:6px">`:''}<input type="file" accept="image/*" id="stripImg"></div><p class="muted" style="font-size:12px;margin:4px 0 0">Recommended: 1200 × 1200 px (1:1 square) or 960 × 1200 px (4:5 portrait). Auto-resized to max 1200 px.</p></div>
   <div class="field"><label>2 · When a customer taps it, open…</label><select name="link"><option value="">Nothing, just a picture</option>
    <optgroup label="Pages">${LINKS.map(([v,n])=>`<option value="${v}" ${v===x.link?'selected':''}>${n}</option>`).join('')}</optgroup>
    <optgroup label="Categories">${CATEGORIES.map(k=>`<option value="#/shop/${esc(k.id)}" ${'#/shop/'+k.id===x.link?'selected':''}>${esc(k.name)}</option>`).join('')}</optgroup>
    <optgroup label="Products">${D().products.filter(p=>!p.hidden).map(p=>`<option value="#/product/${esc(p.id)}" ${'#/product/'+p.id===x.link?'selected':''}>${esc(p.name)}</option>`).join('')}</optgroup></select></div>
   <div class="field"><label>3 · Words on the picture <span class="muted">(optional)</span></label><input name="caption" maxlength="40" value="${esc(x.caption||'')}" placeholder="e.g. New rings"></div>
   <div class="row" style="margin-top:12px"><button class="btn">Save picture</button><button type="button" class="sbtn" id="stripCancel">Cancel</button></div></form>`}
function stripRead(){const f=$('#stripForm');if(f&&stripEdit)Object.assign(stripEdit,Object.fromEntries(new FormData(f)))}
document.addEventListener('change',e=>{const t=e.target;
  if(t.id==='stripImg'&&t.files[0]){stripRead();toast('Uploading picture…');shrink(t.files[0]).then(b=>L.uploadImage(b)).then(u=>{stripEdit.image=u;render();toast('Picture added')}).catch(err=>toast('Upload failed: '+(err.message||err)))}});
document.addEventListener('click',e=>{const t=e.target,list=D().settings&&D().settings.strip;
  if(t.id==='stripNew'){stripEdit={active:true,link:'',caption:'',image:''};render()}
  if(t.id==='stripCancel'){stripEdit=null;render()}
  if(t.dataset.sedit!=null){stripEdit={...list[+t.dataset.sedit]};render();scrollTo(0,0)}
  if(t.dataset.stog!=null){const x=list[+t.dataset.stog];x.active=x.active===false;L.save();render();toast(x.active===false?'Picture hidden':'Picture is showing')}
  if(t.dataset.sdel!=null&&confirm('Delete this picture?')){list.splice(+t.dataset.sdel,1);L.save();render()}
  if(t.dataset.smv!=null){const i=+t.dataset.smv,j=i+ +t.dataset.d;[list[i],list[j]]=[list[j],list[i]];L.save();render()}});
document.addEventListener('submit',e=>{if(e.target.id!=='stripForm')return;e.preventDefault();stripRead();const x=stripEdit;
  if(!x.image)return toast('Add a picture first');
  const row={id:x.id||L.uid('st'),image:x.image,link:x.link||'',caption:(x.caption||'').trim(),active:x.active!==false};
  const list=stripItems(),i=list.findIndex(y=>y.id===row.id);i<0?list.push(row):list[i]=row;stripEdit=null;L.save();render();toast('Picture saved')});

/* ---------- customer feedback: approve what shows on the website ---------- */
const fbStars=n=>{n=Math.max(0,Math.min(5,+n||0));return '★'.repeat(n)+'<span style="opacity:.25">'+'★'.repeat(5-n)+'</span>'};
function feedbackPage(){
  if(D().feedbackOn===false)return `<h1>Customer feedback</h1><div class="panel"><p style="margin:0">Feedback is not set up in the database yet. Run <strong>ECLAT-UPGRADE-12.sql</strong> in Supabase → SQL Editor → New query, then reload this page.</p></div>`;
  const list=[...(D().feedback||[])].sort((a,b)=>(a.approved?1:0)-(b.approved?1:0)||b.created-a.created),wait=list.filter(f=>!f.approved).length,shown=list.length-wait;
  return `<h1>Customer feedback</h1><p class="muted">Customers send feedback from the Feedback page on your website. Nothing shows to the public until you press <strong>Show on website</strong>.</p>
   <div class="note" style="margin-bottom:16px"><strong>Fair-play rule:</strong> hide only spam, abuse or private details. Please do not hide honest criticism. Showing only the good reviews can be treated as fake reviews by consumer authorities, and customers trust a shop more when it is honest.</div>
   <div class="kpis"><div class="kpi"><span class="eyebrow">Waiting for you</span><b>${wait}</b></div><div class="kpi"><span class="eyebrow">Showing on website</span><b>${shown}</b></div></div>
   ${list.length?list.map(f=>`<div class="panel"><div class="row" style="justify-content:space-between;margin:0 0 8px;gap:12px"><div><span style="color:#B8955A;letter-spacing:2px">${fbStars(f.rating)}</span> ${f.approved?'<span class="pill s-ok">Showing</span>':'<span class="pill s-warn">Waiting</span>'}<br><strong>${esc(f.name)}</strong> <span class="muted" style="font-size:13px">${date(f.created)}</span></div>
     <div style="display:flex;gap:6px;flex-wrap:wrap">${f.approved?`<button class="sbtn" data-fbhide="${esc(f.id)}">Hide</button>`:`<button class="btn" data-fbok="${esc(f.id)}">Show on website</button>`}<button class="sbtn danger" data-fbdel="${esc(f.id)}">Delete</button></div></div><p style="margin:0">${esc(f.message)}</p></div>`).join(''):'<div class="panel muted">No feedback yet. When a customer sends some, it appears here first.</div>'}`}
document.addEventListener('click',e=>{const t=e.target;
  const setFb=async(id,ap)=>{const f=(D().feedback||[]).find(x=>x.id===id);if(!f)return;
    try{const {error}=await L.sb.from('feedback').update({approved:ap}).eq('id',id);if(error)throw error;f.approved=ap;render();toast(ap?'Now showing on your website':'Hidden from your website')}
    catch(err){toast(err.message||'Could not update')}};
  if(t.dataset.fbok)setFb(t.dataset.fbok,true);
  if(t.dataset.fbhide)setFb(t.dataset.fbhide,false);
  if(t.dataset.fbdel&&confirm('Delete this feedback for good?')){const id=t.dataset.fbdel;
    L.sb.from('feedback').delete().eq('id',id).then(({error})=>{if(error)return toast(error.message);D().feedback=(D().feedback||[]).filter(f=>f.id!==id);render();toast('Deleted')})}});

/* ---------- events ---------- */
document.addEventListener('click',e=>{const t=e.target;
  if(t.dataset.tdel&&confirm('Remove '+t.dataset.tdel+' from the team?')){L.removeTeam(t.dataset.tdel).then(()=>L.loadAdmin()).then(()=>{render();toast('Removed')}).catch(e=>toast(e.message))}
  if(t.dataset.cimgdel){cmsSync();D().settings.content[t.dataset.cimgdel]='';L.save();render()}
  if(t.dataset.catmv){const i=+t.dataset.catmv,j=i+ +t.dataset.d;[CATEGORIES[i],CATEGORIES[j]]=[CATEGORIES[j],CATEGORIES[i]];saveCats()}
  if(t.dataset.catdel&&confirm('Delete this category?')){CATEGORIES.splice(+t.dataset.catdel,1);saveCats()}
  if(t.id==='newP')editor();
  if(t.dataset.edit)editor(t.dataset.edit);
  if(t.dataset.batches)batchModal(t.dataset.batches);
  if(t.dataset.order)orderModal(t.dataset.order);
  if(t.id==='alertOn')alertsOn();
  if(t.id==='alertOff')alertsOff();
  if(t.id==='alertTest')alertsTest();
  if(t.dataset.gprint){const g=D().giftCards.find(x=>x.code===t.dataset.gprint);if(g)printDoc(giftCardHtml(g))}
  if(t.dataset.cust)custModal(t.dataset.cust);
  if(t.dataset.pdel&&confirm('Delete this code?')){D().promos=D().promos.filter(p=>p.id!==t.dataset.pdel);L.save();render()}
  if(t.dataset.msgdel&&confirm('Delete this message?')){const id=+t.dataset.msgdel;L.delMessage(id).then(()=>{D().messages=D().messages.filter(m=>m.id!==id);render();toast('Message deleted')}).catch(e=>toast(e.message))}
  if(t.dataset.subdel&&confirm('Remove this subscriber?')){const id=+t.dataset.subdel;L.delSubscriber(id).then(()=>{D().subscribers=D().subscribers.filter(s=>s.id!==id);render();toast('Subscriber removed')}).catch(e=>toast(e.message))}
  if(t.id==='logout'){L.sb.auth.signOut().then(()=>location.reload())}
  const tb=t.closest&&t.closest('[data-ptab]');if(tb){promoTab=tb.dataset.ptab;render();return}
  const ob=t.closest&&t.closest('[data-of]');if(ob){window._of=ob.dataset.of;render();return}
  const cb=t.closest&&t.closest('[data-ctab]');if(cb){custTab=cb.dataset.ctab;render();return}
  const sb=t.closest&&t.closest('[data-sftab]');if(sb){sfTab=sb.dataset.sftab;render();return}
  if(t.id==='viewSamples'){window._pf='sample';location.hash='#products';return}
  if(t.id==='delSamples'){const n=D().products.filter(p=>/^Sample/.test(p.name)).length;if(!n||!confirm('Delete all '+n+' sample product(s)? This cannot be undone.'))return;D().products=D().products.filter(p=>!/^Sample/.test(p.name));L.save();render();toast(n+' sample product(s) deleted')}
  if(t.dataset.pct&&$('#saleForm')){$('#saleForm').pct.value=t.dataset.pct;salePreview()}
  if(t.dataset.endcat){const c=t.dataset.endcat;let n=0;D().products.forEach(p=>{if(p.category===c&&p.salePrice){p.salePrice=null;p.saleEnds='';n++}});
    L.save();render();toast('Sale ended — '+n+' product'+(n===1?' is':'s are')+' back to full price')}
  if(t.id==='endSale'){if(!confirm('End every sale in the whole shop? All prices go back to normal.'))return;D().products.forEach(p=>{p.salePrice=null;p.saleEnds=''});L.save();render();toast('All sales ended')}
  const stBtn=t.closest&&t.closest('[data-setst]');
  if(stBtn){const o=D().orders.find(x=>String(x.id)===stBtn.dataset.setst);if(!o)return;
    const was=o.status,next=stBtn.dataset.next,inModal=!!stBtn.closest('#modalBox');
    if((o.returns||[]).length&&(next==='Cancelled'||was==='Cancelled'))return toast('This order has returns — use Return / refund instead of cancelling');
    if(next==='Cancelled'&&was!=='Cancelled'&&!confirm('Cancel order '+o.id+'? Stock will be returned to inventory.'))return;
    if(was==='Cancelled'&&next!=='Cancelled'&&!confirm('Reopen cancelled order '+o.id+'? Stock will be deducted again.'))return;
    if(next==='Cancelled'||was==='Cancelled'){
      stBtn.disabled=true;
      L.toggleCancelOrder(o.id,next).then(()=>L.loadAdmin()).then(()=>{render();if(inModal)orderModal(o.id);toast('Order '+o.id+' → '+next)}).catch(err=>{
        if(/toggle_cancel_order/.test(String(err&&err.message||''))){
          o.status=next;cancelFx(o,next==='Cancelled'?1:-1);L.save();render();if(inModal)orderModal(o.id);toast('Order '+o.id+' → '+next);
        }else{stBtn.disabled=false;toast(err.message||'Could not update order')}
      });
      return;
    }
    o.status=next;L.save();render();if(inModal)orderModal(o.id);toast('Order '+o.id+' → '+next);return}
  if(t.id==='csv'){const rows=[['Order','Date','Channel','Payment','Customer','Phone','Email','Area','Address','Status','Items','Subtotal','Discount','Shipping','Total','GiftCardUsed','Refunded','NetTotal','Courier','Tracking']].concat(D().orders.map(o=>{const c=D().customers.find(c=>c.id===o.customerId)||{};return [o.id,ld(o.created),o.channel||'Online',o.payment||'Cash on delivery',c.name,c.phone,c.email,o.zone,o.address,o.status,(o.items||[]).map(i=>i.name+' x'+i.qty).join('; '),o.subtotal,o.discount||0,o.shipping||0,o.total,o.giftUsed||0,o.refunded||0,net(o),o.courier,o.tracking]}));
    csvDownload('eclat-orders.csv',rows)}
});
document.addEventListener('change',e=>{const t=e.target;
  if(t.dataset.f){const p=D().products.find(p=>p.id===t.dataset.id);
    if(t.dataset.f==='saleEnds'){p.saleEnds=t.value||'';L.save();toast('Saved');return}
    const v=t.value===''?null:Math.max(0,+t.value);
    if(t.dataset.f==='salePrice'&&v&&v>=p.price){toast('Sale price must be lower than price');t.value=p.salePrice||'';return}
    const oldStock=+p.stock||0;
    p[t.dataset.f]=t.dataset.f==='salePrice'||t.dataset.f==='cost'?v:(v||0);
    if(t.dataset.f==='price'&&p.salePrice&&p.salePrice>=p.price){p.salePrice=null;p.saleEnds=''}
    if(t.dataset.f==='stock'){const diff=(p.stock||0)-oldStock;if(diff)L.syncBatchDelta(p.id,'',diff,p.cost,'Inventory adjustment').catch(()=>{})}
    L.save();toast('Saved');if(t.dataset.f==='stock'||t.dataset.f==='price')render()}
  if(t.dataset.sku!=null){const p=D().products.find(p=>p.id===t.dataset.sku),v=t.value.trim();
    if(v&&D().products.some(x=>x.id!==p.id&&(String(x.sku||'')===v||(x.options||[]).some(o=>o.sku===v)))){t.value=p.sku||'';return toast('That barcode is already used')}
    p.sku=v;L.save();toast('Saved')}
  if(t.dataset.ostock!=null){const p=D().products.find(p=>p.id===t.dataset.id),op=p.options[+t.dataset.ostock],old=+op.stock||0,nxt=Math.max(0,parseInt(t.value)||0);op.stock=nxt;p.stock=pst(p);if(nxt!==old)L.syncBatchDelta(p.id,op.name,nxt-old,p.cost,'Inventory adjustment').catch(()=>{});L.save();toast('Saved');render()}
  if(t.dataset.catname!=null){const v=t.value.trim();if(!v)return render();CATEGORIES[+t.dataset.catname].name=v;saveCats();toast('Saved')}
  if(t.dataset.cvid){const f=t.files[0];if(!f)return;cmsSync();toast('Uploading video…');t.disabled=true;L.uploadVideo(f).then(url=>{D().settings.content[t.dataset.cvid]=url;L.save();render();toast('Video uploaded')}).catch(e=>{toast('Upload failed: '+(e.message||e));t.disabled=false})}
  if(t.dataset.cimg||t.dataset.catimg!=null){const f=t.files[0];if(!f)return;cmsSync();toast('Uploading photo…');t.disabled=true;
    shrink(f).then(b=>L.uploadImage(b)).then(url=>{if(t.dataset.cimg)D().settings.content[t.dataset.cimg]=url;else CATEGORIES[+t.dataset.catimg].image=url;
      if(t.dataset.cimg){L.save();render()}else saveCats();toast('Photo uploaded')}).catch(e=>{toast('Upload failed: '+(e.message||e));t.disabled=false})}
  if(t.dataset.pact){D().promos.find(p=>p.id===t.dataset.pact).active=t.checked;L.save();toast('Saved')}
  if(t.id==='pc'){window._pc=t.value;render()}
  if(t.id==='of'){window._of=t.value;render()}
  if(t.id==='atbl'){window._at=t.value;render()}
});
document.addEventListener('input',e=>{
  const id=e.target.id,key={pq:'_pq',iq:'_iq',oq:'_oq',cq:'_cq'}[id];
  if(key){window[key]=e.target.value;clearTimeout(window._pt);window._pt=setTimeout(()=>{render();const i=$('#'+id);if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},250)}});
document.addEventListener('submit',e=>{const f=e.target;
  if(f.id==='promoNew'){e.preventDefault();const d=Object.fromEntries(new FormData(f));const code=d.code.trim().toUpperCase();
    if(D().promos.some(p=>p.code===code))return toast('That code already exists');
    if(d.type==='percent'&&+d.value>90)return toast('Max 90%');
    if(d.starts&&d.ends&&d.starts>d.ends)return toast('Start date is after the end date');
    D().promos.push({id:L.uid('pr'),code,type:d.type,value:+d.value,ends:d.ends||'',starts:d.starts||'',minOrder:d.minOrder?+d.minOrder:null,maxUses:d.maxUses?parseInt(d.maxUses):null,oncePerCustomer:!!d.once,active:true,uses:0});L.save();render();toast('Code created')}
  if(f.id==='gcNew'){e.preventDefault();const d=Object.fromEntries(new FormData(f)),amt=r2(d.amount);if(!(amt>0))return toast('Enter an amount');
    const code='GC-'+Math.random().toString(36).slice(2,10).toUpperCase();
    L.addGiftCard({code,amount:amt,balance:amt,to:d.to||'',from:'Issued in store',email:d.email||'',message:d.note||'',orderId:''}).then(()=>L.loadAdmin()).then(()=>{render();toast('Gift card '+code+' created · '+money(amt))}).catch(err=>toast(err.message))}
  if(f.id==='saleForm'){e.preventDefault();const c=f.cat.value,pct=+f.pct.value;let n=0;
    const ends=f.ends.value||'';if(ends&&ends<L.today())return toast('End date is in the past');
    D().products.forEach(p=>{if(!c||p.category===c){p.salePrice=Math.round(p.price*(100-pct)/100);p.saleEnds=ends;n++}});L.save();render();toast(n+' products on sale'+(ends?' until '+ends:''))}
  if(f.id==='setForm'){e.preventDefault();const d=Object.fromEntries(new FormData(f));
    const zones=[];for(const ln of String(d.zones||'').split('\n')){const i=ln.lastIndexOf('=');const n=(i<0?ln:ln.slice(0,i)).trim();if(!n)continue;if(zones.some(z=>z.name===n))return toast('Area "'+n+'" is listed twice');zones.push({name:n,fee:Math.max(0,parseFloat(i<0?'':ln.slice(i+1))||0)})}
    Object.assign(D().settings,{currency:d.currency||'₪',shipping:+d.shipping,freeShipping:+d.freeShipping,codFee:+d.codFee||0,whatsapp:lbPhone(d.whatsapp),zones});L.save();toast('Settings saved');render()}
  if(f.id==='cmsForm'){e.preventDefault();cmsSync();L.save();toast('Storefront saved')}
  if(f.id==='catNew'){e.preventDefault();const name=f.name.value.trim();let id=name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'cat';
    while(CATEGORIES.some(c=>c.id===id))id+='-2';CATEGORIES.push({id,name});saveCats();toast('Category added')}
  if(f.id==='teamForm'){e.preventDefault();const email=f.email.value,pw=f.password?f.password.value:'',role=f.role.value,b=f.querySelector('.btn');if(b)b.disabled=true;
    const req=pw?L.createTeamUser(email,pw,role):L.addTeam(email,role);
    req.then(r=>L.loadAdmin().then(()=>{render();toast(pw?(r&&r.created?(r.needsConfirm?'Account created (check email to confirm) & added':'Login created & added to team'):'Added to team (login already existed)'):'Added — they can sign in once their Supabase login exists')})).catch(err=>{if(b)b.disabled=false;toast(err.message||'Could not add user')})}
});

/* on phones, tables with a header row become one card per row (labels come from the header) */
function cardify(root){(root||view).querySelectorAll('table').forEach(t=>{const head=t.rows[0];if(!head||!head.querySelector('th')||head.cells.length<4)return;
  const labels=[...head.cells].map(c=>c.textContent.trim());t.classList.add('cards');
  [...t.rows].slice(1).forEach(r=>[...r.cells].forEach((c,i)=>{if(c.colSpan>1)c.dataset.label='';else c.dataset.label=labels[i]||''}))})}
new MutationObserver(()=>cardify($('#modalBox'))).observe($('#modalBox'),{childList:true});
document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('[data-close-modal]'))closeModal()});
async function secCheck(){const el=$('#secDb');if(!el||!L.SUPABASE_URL||!L.SUPABASE_KEY)return;
  try{const r=await fetch(L.SUPABASE_URL+'/rest/v1/products?select=cost&limit=1',{headers:{apikey:L.SUPABASE_KEY}});
    el.innerHTML=r.ok?'<span class="pill s-bad">Run ECLAT-UPGRADE-11.sql</span>':'<span class="pill s-ok">Protected</span>';
  }catch(e){el.innerHTML='<span class="muted">Offline</span>'}}
function render(){let k=(location.hash||'#overview').slice(1);if(!isOwner()&&OWNER_ONLY.includes(k))k='overview';
  if(k==='strip'||k==='campaigns'){sfTab=k;k='storefront'}
  drawNav();const fn={overview,pos:posPage,close:dayClose,activity,products,inventory,orders,customers,feedback:feedbackPage,promotions,reports,storefront,settings}[k]||overview;
  view.innerHTML=fn();cardify();if(k==='overview'||!PAGES[k])alertsDraw();if(k==='settings')secCheck();document.querySelectorAll('#anav a').forEach(a=>a.classList.toggle('on',a.dataset.p===k||(!PAGES[k]&&a.dataset.p==='overview')));
  const on=$('#anav a.on');if(on&&on.scrollIntoView)try{on.scrollIntoView({block:'nearest',inline:'nearest'})}catch(e){}}
window.addEventListener('hashchange',()=>{if(window._me)render()});

/* ---------- login ---------- */
let loginFails=0,loginLockUntil=0;
function loginView(msg){
  $('.side').style.display='none';
  $('.adm').style.gridTemplateColumns='minmax(0,1fr)'; /* one full-width column on desktop too */
  view.innerHTML=`<div class="login-wrap"><div class="login-box"><div class="logo center login-logo">MONCLLÉRA</div><p class="center login-sub">Admin sign in</p>
   <form id="login" class="login-form"><div class="login-field"><label for="le">Email</label><input id="le" type="email" required autocomplete="username"></div>
   <div class="login-field"><label for="lp">Password</label><input id="lp" type="password" required autocomplete="current-password"></div>
   ${msg?`<p class="login-msg" role="alert">${esc(msg)}</p>`:''}<button class="btn block login-btn">Sign in</button></form></div></div>`;
  $('#login').onsubmit=async e=>{e.preventDefault();
    const wait=Math.ceil((loginLockUntil-Date.now())/1000);
    if(wait>0)return loginView('Too many attempts. Please wait '+wait+'s.');
    const b=e.target.querySelector('.btn');b.disabled=true;
    const {error}=await L.sb.auth.signInWithPassword({email:$('#le').value.trim(),password:$('#lp').value});
    if(error){loginFails++;if(loginFails>=5)loginLockUntil=Date.now()+(loginFails>=10?60000:30000);return loginView('Wrong email or password.')}
    loginFails=0;loginLockUntil=0;start()};
}
let idleT;
function resetIdle(){
  if(!window._me)return;
  clearTimeout(idleT);
  idleT=setTimeout(async()=>{
    if(!window._me)return;
    window._me=null;
    try{await L.sb.auth.signOut()}catch(e){}
    loginView('Signed out after 30 minutes of inactivity.');
  },30*60*1000);
}
['click','keydown','pointerdown','touchstart','scroll'].forEach(ev=>addEventListener(ev,resetIdle,{passive:true}));
async function start(){
  const {data:{session}}=await L.sb.auth.getSession();
  if(!session)return loginView();
  const {data:ok}=await L.sb.rpc('is_admin');
  if(!ok){await L.sb.auth.signOut();return loginView('This account is not a MONCLLÉRA admin.')}
  window._me=session.user.email;resetIdle();$('.side').style.display='';$('.adm').style.gridTemplateColumns='';view.innerHTML='<p class="muted">Loading…</p>';
  try{await L.loadAdmin();render();watchOrders();try{window.Notification&&Notification.permission==='default'&&addEventListener('pointerdown',()=>Notification.requestPermission(),{once:true})}catch(e){}}catch(e){view.innerHTML='<p>Could not load data: '+esc(e.message)+'</p>'}
}
start();
})();
