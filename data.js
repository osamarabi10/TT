/* MONCLLÉRA data layer — Supabase (database, admin login, photo storage).
   The publishable key below is meant to be public; security is enforced by the
   database's row-level security rules and the place_order function. */
(function(){
  const SUPABASE_URL='https://izzohodncgildtvrjanl.supabase.co';
  const SUPABASE_KEY='sb_publishable_gKg93GEvgoC_NQI3HUXwLQ_X5vB7ipb';
  const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);

  const DEFAULT_CATEGORIES=[
    {id:'bracelets',name:'Bracelets'},{id:'rings',name:'Rings'},{id:'necklaces',name:'Necklaces'}
  ];
  /* CATEGORIES is kept as one shared array and refilled from Settings, so every page sees edits. */
  const CATEGORIES=DEFAULT_CATEGORIES.map(c=>({...c}));
  const DEFAULT_CONTENT={
    heroEyebrow:'Timeless beauty',heroTitle:'Luxury Moissanite Jewelry',
    heroText:'The beauty of a diamond, reimagined. Luxury moissanite rings, bracelets and necklaces set in gold.',heroImage:'',
    promises:`Lab-created moissanite|Not a natural diamond
Lasting brilliance|Made to shine for life
Warranty|Terms apply
Secure & fast shipping|Insured, across Israel`,
    storyEyebrow:'Timeless beauty',storyTitle:'Timeless beauty.',storyImage:'',
    storyText:'MONCLLÉRA was born from one idea: true brilliance should be within reach. Every piece is set with hand-selected moissanite — more fire than a diamond, made to last a lifetime.',
    aboutTitle:'MONCLLÉRA',aboutImage:'',
    aboutText:`MONCLLÉRA — "house of brilliance" — creates fine jewelry set with moissanite, a lab-created gemstone known for its fire and sparkle, and it is not a natural diamond.

Every ring, bracelet and necklace is crafted in gold-tone settings and finished by hand. Luxury that feels timeless, at a value that lasts.`,
    productFeatures:`Premium moissanite — more fire than a diamond
Lifetime brilliance warranty
Gift-ready MONCLLÉRA box`,
    giftEyebrow:'The perfect gift',giftTitle:'MONCLLÉRA Gift Card',giftSubtitle:'Let them choose their own special touch.',giftImage:'',giftColor:'#0B0B0B',giftAmounts:'25, 50, 75, 100',
    giftNote:'A real MONCLLÉRA gift card, beautifully packed, delivered with your order like any piece. Valid for five years from the purchase date.',
    returnsTitle:'Returns & Refunds',returnsText:`Our promise
We want you to love your MONCLLÉRA pieces. If something is not right, tell us and we will make it right.

Exchange or return
You can exchange or return a piece within 14 days of receiving it. It must be unworn and in its original condition, with its MONCLLÉRA pouch and your order number.

Pieces we cannot take back
We cannot take back pieces made, resized or engraved especially for you, unless they are faulty.

Damaged or wrong piece
If your piece arrives damaged, faulty or different from what you ordered, contact us within 3 days with a photo. We will replace it or refund you, and we cover the delivery cost.

Delivery cost of returns
If you simply change your mind, the cost of sending the piece back is paid by you.

Color guarantee
Your piece is color guaranteed when worn and cared for as explained in our Jewelry Care Guide. If the color changes under normal use, contact us and we will repair or replace it.

Cancelling an order
You may cancel an order within 14 days of receiving it, as the Israeli Consumer Protection Law allows. A cancellation fee of up to 5% of the price or ₪100, whichever is lower, may apply. Pieces made to order, resized or engraved for you can be cancelled only before production starts.

Refunds
Approved refunds are paid back the way you paid. For cash on delivery orders we refund by cash, store credit or bank transfer, as you prefer, within 14 days after we receive the piece or after you cancel the order.

Gift cards
Gift cards are valid for five years from the purchase date and cannot be exchanged for cash.

How to return a piece
Message us on WhatsApp or through the Contact page with your order number. We will tell you how to send the piece back.`,
    accessibilityTitle:'Accessibility Statement',accessibilityText:`Our commitment
MONCLLÉRA aims to make this website accessible to everyone, following the Israeli accessibility standard (SI 5568) based on WCAG 2.1 level AA.

What we do
The site works with screen readers and keyboards, text can be enlarged, colours have strong contrast, and motion can be reduced in your device settings.

Known limits
Some product photos are shown for illustration. If something is hard to use, tell us and we will fix it.

Contact
For accessibility questions or requests, message us on WhatsApp or through the Contact page.`,
    shippingTitle:'Shipping & Delivery',shippingText:`Where we deliver
We deliver across Israel. The delivery fee depends on your area and is shown at checkout before you place your order.

Delivery time
Orders are usually delivered within 2 to 5 working days after we confirm them. Remote areas can take a little longer.

Delivery fees
Orders above the free-delivery amount shown in the shop are delivered free. For other orders the fee for your area is added at checkout.

Cash on delivery
You pay the courier when your order arrives. Please keep the exact amount ready and check your pieces when you receive them.

Confirming your order
After you place an order we contact you by phone or WhatsApp to confirm your details. Please keep your phone on.

If you are not available
If the courier cannot reach you we will try again. After several failed attempts the order may be cancelled.

Tracking
When your order ships we can send you the courier's name and a tracking number, when there is one.`,
    termsTitle:'Terms of Sale',termsText:`About these terms
These terms apply to every order placed on this website. By placing an order you agree to them.

Prices
Prices are shown in the currency on the website. The price you see when you place your order is the price you pay. We may change prices at any time for future orders.

Orders
An order is accepted once we confirm it with you. We may cancel an order if a piece is out of stock, a price was shown by mistake or we cannot reach you, and we will tell you.

Payment
Online orders are paid in cash on delivery. We do not take card details on this website.

Discount codes and sales
Discount codes and sale prices may have an end date, a minimum order or a limit on uses, and cannot always be combined. We may cancel a code that is misused.

Gift cards
Gift cards are physical cards delivered with your order. They are valid for five years from the purchase date, can be used on this website or in our shop, and cannot be exchanged for cash.

Product information
We try to show our pieces and colors as accurately as possible, but screens differ and a photo can look slightly different from the real piece.

Other pages that apply
Please also read our Shipping & Delivery, Returns & Refunds and Privacy Policy pages. They are part of these terms.

Your rights
Nothing in these terms limits your rights under the consumer protection laws that apply to you.

Changes and questions
We may update these terms from time to time. The version on this website on the day you order is the one that applies. Questions? Message us on WhatsApp or through the Contact page.`,
    bizName:'',bizAddress:'',bizReg:'',bizVat:'',priceNote:'',
    email:'',instagram:'',tiktok:'',contactNote:'We reply within one business day.',footerText:'',receiptFooter:'Thank you for shopping with MONCLLÉRA · Exchanges within 14 days with this receipt',
    privacyTitle:'Privacy Policy',privacyText:`What we collect
When you order, we collect your name, phone number, email, delivery address and delivery area, and what you bought. If you sign up for our newsletter we keep your email. If you write to us we keep your message.

Why we use it
Only to deliver your order, contact you about it (by phone or WhatsApp), handle returns and gift cards, and — if you signed up — send you news and offers. We never sell or rent your details.

Who sees it
Only the MONCLLÉRA team and the courier who delivers your order (name, phone and address). Our website data is stored with Supabase, a secure database provider, on servers in India. This policy follows the Israeli Privacy Protection Law.

Payments
We do not take card details online. Online orders are paid in cash on delivery.

How long we keep it
Order records are kept for our accounts. You can ask us at any time to see, correct or delete your personal details, or to unsubscribe from the newsletter.

Contact
For any privacy question, message us on WhatsApp or through the Contact page.`
  };
  const DEFAULT_SETTINGS={currency:'₪',freeShipping:500,shipping:30,codFee:0,announcement:'Luxury moissanite jewelry · Exceptional brilliance · Lasting value',
    whatsapp:'',zones:[],content:{},categories:null};
  function applySettings(raw){
    db.settings={...DEFAULT_SETTINGS,...(raw||{})};
    db.settings.content={...DEFAULT_CONTENT,...(db.settings.content||{})};
    const cats=Array.isArray(db.settings.categories)&&db.settings.categories.length?db.settings.categories:DEFAULT_CATEGORIES;
    CATEGORIES.splice(0,CATEGORIES.length,...cats.map(c=>({...c})));
  }
  let db={products:[],customers:[],orders:[],promos:[],giftCards:[],subscribers:[],messages:[],feedback:[],team:[],role:null,settings:{...DEFAULT_SETTINGS,content:{...DEFAULT_CONTENT}}};
  let snap={};

  const num=r=>{if('options' in r&&!Array.isArray(r.options))r.options=[];for(const k of ['price','salePrice','cost','received','giftUsed','refunded','minOrder','maxUses','subtotal','discount','shipping','codFee','total','value','amount','balance','created'])if(r[k]!=null&&r[k]!=='')r[k]=Number(r[k]);return r};
  const takeSnap=()=>{snap={};for(const t of ['products','customers','orders','promos'])snap[t]=new Map(db[t].map(r=>[r.id,JSON.stringify(r)]));snap.settings=JSON.stringify(db.settings)};
  const errors=[];
  function logError(type,err){
    const msg=err&&err.message?err.message:String(err||'Unknown error');
    errors.unshift({at:new Date().toISOString(),type,message:msg.slice(0,300)});
    if(errors.length>50)errors.length=50;
  }
  if(typeof window!=='undefined'&&window.addEventListener){
    window.addEventListener('error',e=>logError('error',e.error||e.message));
    window.addEventListener('unhandledrejection',e=>logError('promise',e.reason));
  }
  async function q(p,ms=15000){
    let t;
    const timeout=new Promise((_,rej)=>{t=setTimeout(()=>rej(new Error('Request timed out — please check your internet connection')),ms)});
    try{
      const {data,error}=await Promise.race([Promise.resolve(p),timeout]);
      if(error)throw error;
      return data;
    }finally{clearTimeout(t)}
  }
  const isTransient=e=>{const m=String(e&&e.message||e||'').toLowerCase();return m.includes('timed out')||m.includes('fetch')||m.includes('network')||m.includes('failed to fetch')||m.includes('load failed')};
  async function withRetry(fn,retries=2,baseMs=400){
    for(let i=0;;i++){
      try{return await fn()}
      catch(e){if(i>=retries||!isTransient(e)){logError('rpc',e);throw e}await new Promise(r=>setTimeout(r,baseMs*Math.pow(2,i)))}
    }
  }

  /* the shop never asks for "cost" — visitors aren't allowed to read it */
  const BASE='id,name,category,price,salePrice,stock,isNew,best,hidden,images,description,created';
  const COLSETS=[BASE+',options,optionLabel,saleEnds',BASE+',options,optionLabel',BASE];
  let PUBLIC_COLS=COLSETS[0];
  /* DEMO MODE: no Supabase keys yet -> sample products so the shop can be previewed on localhost */
  const DEMO=/YOUR-PROJECT/.test(SUPABASE_URL)||/YOUR-PUBLISHABLE-KEY/.test(SUPABASE_KEY);
  function demoProducts(){
    const I=n=>'assets/img/'+n+'-1080.webp';
    const pick=(c,name)=>{const m=[['Bridal','rings-bridal'],['Halo','rings-halo'],['Eternity','rings-eternity'],['Tennis Necklace','necklaces-tennis'],['Tennis','bracelets-tennis'],['Bangle','bracelets-bangles'],['Link','bracelets-link'],['Station','bracelets-link'],['Pendant','necklaces-pendants']].find(([w])=>name.includes(w));
      if(m)return I(m[1]);if(c==='rings')return I('rings-solitaire');if(c==='necklaces')return I('necklaces-solitaire');return I(c)};
    const N={rings:['2.00 ct Oval Moissanite Solitaire in 14K Yellow Gold','1.50 ct Round Moissanite Halo Ring','3.00 ct Radiant Moissanite Bridal Set','1.00 ct Pear Moissanite Pavé Ring','2.50 ct Emerald Cut Moissanite Ring','Moissanite Eternity Band','3.00 ct Cushion Moissanite Ring','1.25 ct Marquise Moissanite Ring'],
      bracelets:['4mm Moissanite Tennis Bracelet','3mm Moissanite Tennis Bracelet','Moissanite Bangle in Gold','Oval Link Moissanite Bracelet','5mm Moissanite Tennis Bracelet','Station Moissanite Bracelet','Halo Moissanite Bracelet','Petite Moissanite Bracelet'],
      necklaces:['1.00 ct Round Moissanite Pendant','Moissanite Tennis Necklace','Pear Moissanite Drop Pendant','Solitaire Moissanite Necklace','Halo Moissanite Pendant','Bezel Moissanite Necklace','Heart Moissanite Pendant','Three-Stone Moissanite Pendant']};
    const OPT={rings:['5','6','7','8','9'],bracelets:['16 cm','17 cm','18 cm','19 cm'],necklaces:['40 cm','45 cm','50 cm']},LBL={rings:'Ring size',bracelets:'Length',necklaces:'Chain length'};
    const price=[2490,1890,3290,1590,2790,1290,3490,1990];let n=1;const out=[];
    for(const c in N)N[c].forEach((name,i)=>out.push({id:'demo'+(n++),name,category:c,price:price[i],salePrice:i===0?1790:null,images:[pick(c,name)],stock:5,best:i<2,isNew:i>5,options:OPT[c]?OPT[c].map(n=>({name:n,stock:4})):[],optionLabel:LBL[c]||'',
      description:'Hand-set lab-created moissanite (not a natural diamond), with more fire than a diamond, in a polished 14K yellow gold setting. Finished by hand and delivered in the MONCLLÉRA gift box with a certificate of authenticity. (Demo product: replace it in the admin.)',created:Date.now()-n*1000}));
    return out}
  async function loadStore(){
    if(DEMO){db.products=demoProducts();applySettings(null);console.warn('MONCLLÉRA: DEMO MODE — add Supabase keys in data.js');return}
    for(let i=COLSETS.indexOf(PUBLIC_COLS);;i++){PUBLIC_COLS=COLSETS[i];
      try{return await withRetry(()=>loadStoreCols())}catch(e){if(i>=COLSETS.length-1)throw e}}
  }
  async function loadStoreCols(){
    const [products,settings]=await Promise.all([q(sb.from('products').select(PUBLIC_COLS).order('created',{ascending:false})),q(sb.from('settings').select('data').eq('id',1).maybeSingle())]);
    db.products=products.map(num);db.products.forEach(p=>{if(!onSale(p))p.salePrice=null});applySettings(settings&&settings.data);
  }
  const oneYear=(ms)=>{const d=new Date(ms||Date.now());d.setFullYear(d.getFullYear()+1);try{return d.toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'})}catch(e){return d.toISOString().slice(0,10)}};
  const fiveYears=(ms)=>{const d=new Date(ms||Date.now());d.setFullYear(d.getFullYear()+5);try{return d.toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'})}catch(e){return d.toISOString().slice(0,10)}};
  async function loadAdmin(){
    const T={products:'products',customers:'customers',orders:'orders',promos:'promos',giftCards:'gift_cards',subscribers:'subscribers',messages:'messages'};
    /* newest 5000 rows of each table (oldest first in memory), so recent orders never drop off */
    /* promos has no created column, so it is read unordered (F1) */
    const out=await Promise.all(Object.values(T).map(t=>t==='promos'?q(sb.from(t).select('*')):q(sb.from(t).select('*').order('created',{ascending:false}).limit(5000)).then(r=>r.reverse())));
    Object.keys(T).forEach((k,i)=>db[k]=out[i].map(num));
    db.products.reverse();
    db.giftCards.forEach(g=>{if(!g.expires&&g.created)g.expires=fiveYears(g.created)});
    const s=await q(sb.from('settings').select('data').eq('id',1).maybeSingle());applySettings(s&&s.data);
    try{db.feedback=await q(sb.from('feedback').select('*').order('created',{ascending:false}).limit(1000));db.feedbackOn=true}catch(e){db.feedback=[];db.feedbackOn=false}
    db.team=await q(sb.from('admins').select('*')).catch(()=>[]);
    db.batches=await q(sb.from('inventory_batches').select('*').order('received_at',{ascending:true}).limit(5000)).catch(()=>[]);
    /* least privilege: if the role lookup fails, show staff controls, never owner controls (F5) */
    db.role=await q(sb.rpc('my_role')).catch(()=>'staff')||'staff';
    takeSnap();
  }

  /* admin: push every change since the last load/save to the database */
  let saving=Promise.resolve(),pendingSaves=0;
  if(typeof window!=='undefined'&&window.addEventListener){
    window.addEventListener('beforeunload',e=>{if(pendingSaves>0){e.preventDefault();e.returnValue=''}});
  }
  function save(){pendingSaves++;saving=saving.then(async()=>{
    const tables=db.role==='staff'?{products:'products',customers:'customers',orders:'orders'}:{products:'products',customers:'customers',orders:'orders',promos:'promos'};
    try{
      for(const [k,t] of Object.entries(tables)){
        const old=snap[k]||new Map(),now=new Map(db[k].map(r=>[r.id,JSON.stringify(r)]));
        const changed=db[k].filter(r=>old.get(r.id)!==now.get(r.id));
        const removed=[...old.keys()].filter(id=>!now.has(id));
        /* existing rows: send ONLY the fields that changed, so a save never puts back an old
           stock number (or anything else) that a customer order changed in the meantime */
        const added=changed.filter(r=>!old.has(r.id));
        if(added.length)await q(sb.from(t).insert(added));
        for(const r of changed.filter(r=>old.has(r.id))){
          const before=JSON.parse(old.get(r.id)),patch={};
          for(const f of Object.keys(r))if(JSON.stringify(r[f])!==JSON.stringify(before[f]))patch[f]=r[f];
          if(Object.keys(patch).length)await q(sb.from(t).update(patch).eq('id',r.id));
        }
        if(removed.length)await q(sb.from(t).delete().in('id',removed));
      }
      if(db.role!=='staff'&&snap.settings!==JSON.stringify(db.settings))await q(sb.from('settings').upsert({id:1,data:db.settings}));
      takeSnap();
    }catch(e){console.error(e);alert('Could not save: '+(e.message||e)+'\nThe page will reload with the latest data.');location.reload()}
    finally{pendingSaves=Math.max(0,pendingSaves-1)}
  });return saving}

  async function placeOrder(items,customer,code,mode='online',extra={}){
    const call=()=>q(sb.rpc('place_order',{p_items:items,p_customer:customer,p_code:code||null,p_mode:mode,p_extra:extra}));
    return extra&&extra.idempotencyKey?withRetry(call,1,600):call();
  }
  async function addTeam(email,role){
    try{return await q(sb.rpc('manage_team_member',{p_email:email.trim().toLowerCase(),p_role:role,p_action:'upsert'}))}
    catch(e){if(/manage_team_member/.test(String(e&&e.message||'')))return q(sb.from('admins').upsert({email:email.trim().toLowerCase(),role}));throw e}
  }
  async function createTeamUser(email,password,role){
    const em=email.trim().toLowerCase();
    const {data:{session}}=await sb.auth.getSession();
    if(!session)throw new Error('Please sign in again');
    const fn=(SUPABASE_URL||sb.supabaseUrl)+'/functions/v1/team-user';
    try{
      const r=await fetch(fn,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({email:em,password,role})});
      const j=await r.json().catch(()=>({}));
      if(r.ok)return j;
      if(r.status!==404)throw new Error(j.error||'Could not create team account');
    }catch(e){
      if(!/Failed to fetch|NetworkError|404/i.test(String(e&&e.message||'')))throw e;
    }
    // Fallback when team-user Edge Function isn't deployed yet: create auth user with non-persisting client + add to admins
    const tempSb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:su,error:suErr}=await tempSb.auth.signUp({email:em,password});
    if(suErr&&!/already|registered|exists/i.test(suErr.message||''))throw suErr;
    await addTeam(em,role);
    return {ok:true,email:em,role,created:!(suErr&&/already|registered|exists/i.test(suErr.message||'')),viaSignUp:true,needsConfirm:!!(su&&su.user&&!su.session)};
  }
  async function removeTeam(email){
    try{return await q(sb.rpc('manage_team_member',{p_email:email.trim().toLowerCase(),p_role:'staff',p_action:'delete'}))}
    catch(e){if(/manage_team_member/.test(String(e&&e.message||'')))return q(sb.from('admins').delete().eq('email',email));throw e}
  }
  async function checkGift(code){return withRetry(()=>q(sb.rpc('check_gift',{p_code:code})))}
  async function processReturn(order,items,method,note){return q(sb.rpc('process_return',{p_order:order,p_items:items,p_method:method,p_note:note||''}))}
  async function toggleCancelOrder(order,status){return q(sb.rpc('toggle_cancel_order',{p_order:String(order),p_status:status}))}
  async function receiveBatch(productId,option,qty,cost,note){return q(sb.rpc('receive_batch',{p_product:productId,p_option:option||'',p_qty:qty,p_cost:cost,p_note:note||''}))}
  async function syncBatchDelta(productId,optionName,delta,unitCost,note){
    if(!delta)return;
    const opt=optionName||'';
    if(delta>0){
      const row={id:'b'+uid(''),product_id:productId,option_name:opt,qty_in:delta,qty_left:delta,unit_cost:Math.max(0,+unitCost||0),note:note||'Manual stock add',received_at:Date.now()};
      await q(sb.from('inventory_batches').insert(row));
      db.batches=db.batches||[];db.batches.push(row);
    }else{
      let rem=-delta;
      const list=(db.batches||[]).filter(b=>b.product_id===productId&&(b.option_name||'')===opt&&+b.qty_left>0).sort((a,b)=>a.received_at-b.received_at);
      for(const b of list){
        if(rem<=0)break;
        const take=Math.min(+b.qty_left,rem);
        b.qty_left-=take;rem-=take;
        await q(sb.from('inventory_batches').update({qty_left:b.qty_left}).eq('id',b.id));
      }
    }
  }
  async function addGiftCard(g){
    const row={expires:fiveYears(),...g};
    try{return await q(sb.from('gift_cards').insert(row))}
    catch(e){if(/expires/.test(String(e&&e.message||''))){const {expires,...rest}=row;return q(sb.from('gift_cards').insert(rest))}throw e}
  }
  async function delMessage(id){return q(sb.from('messages').delete().eq('id',id))}
  async function delSubscriber(id){return q(sb.from('subscribers').delete().eq('id',id))}
  async function checkPromo(code){return withRetry(()=>q(sb.rpc('check_promo',{p_code:code})))}
  async function subscribe(email){return q(sb.from('subscribers').insert({email}))}
  async function sendMessage(m){return q(sb.from('messages').insert(m))}
  /* customer feedback: visitors can only read approved entries and add new ones (hidden until approved) */
  async function loadFeedback(){try{db.feedback=(await q(sb.from('feedback').select('id,name,rating,message,created').eq('approved',true).order('created',{ascending:false}).limit(60))).map(num);return true}catch(e){return false}}
  /* customer order tracking: the database only answers when order number AND phone match */
  async function trackOrder(id,phone){return q(sb.rpc('track_order',{p_order:String(id||'').trim().slice(0,30),p_phone:String(phone||'').trim().slice(0,30)}))}
  async function sendFeedback(f){return q(sb.from('feedback').insert({name:String(f.name||'').trim().slice(0,60),rating:+f.rating,message:String(f.message||'').trim().slice(0,600)}))}
  async function healthCheck(){return q(sb.rpc('health_check'),5000)}
  async function uploadImage(blob){
    if(blob&&blob.size>5*1024*1024)throw new Error('Image is too large (max 5 MB)');
    const path=Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.jpg';
    await q(sb.storage.from('product-images').upload(path,blob,{contentType:'image/jpeg',cacheControl:'31536000'}),30000);
    return sb.storage.from('product-images').getPublicUrl(path).data.publicUrl;
  }

  async function uploadVideo(file){
    const type=file&&file.type;
    const ext={'video/mp4':'mp4','video/webm':'webm'}[type];
    if(!ext)throw new Error('Video must be MP4 or WebM');
    if(file.size>30*1024*1024)throw new Error('Video is too large (max 30 MB)');
    const path=Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
    await q(sb.storage.from('product-images').upload(path,file,{contentType:type,cacheControl:'31536000'}),120000);
    return sb.storage.from('product-images').getPublicUrl(path).data.publicUrl;
  }

  const uid=p=>p+Math.random().toString(36).slice(2,9);
  const money=n=>db.settings.currency+Number(n||0).toLocaleString('en-US',Number(n)%1?{minimumFractionDigits:2,maximumFractionDigits:2}:{maximumFractionDigits:0});
  /* today's date in Israel (sale / promo end dates are Jerusalem days, same as the database) */
  const today=()=>{try{return new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'})}catch(e){return new Date().toISOString().slice(0,10)}};
  /* a sale price counts only while its end date (if any) hasn't passed */
  const onSale=p=>!!(p.salePrice&&p.salePrice<p.price&&(!p.saleEnds||p.saleEnds>=today()));
  const effPrice=p=>onSale(p)?p.salePrice:p.price;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /* drawn placeholder art until real photos are uploaded */
  function art(cat,variant=0){
    const bg=['#0E0E0E','#121110','#0B0B0B'][variant%3],g='#C6A15B';
    const shapes={
      necklaces:`<path d="M60 40 Q100 140 140 40" fill="none" stroke="${g}" stroke-width="2"/><circle cx="100" cy="112" r="9" fill="${g}"/>`,
      bracelets:`<ellipse cx="100" cy="100" rx="52" ry="30" fill="none" stroke="${g}" stroke-width="3" stroke-dasharray="2 5"/><ellipse cx="100" cy="100" rx="52" ry="30" fill="none" stroke="${g}" stroke-width="1"/>`,
      bangles:`<ellipse cx="92" cy="100" rx="46" ry="46" fill="none" stroke="${g}" stroke-width="6"/><ellipse cx="112" cy="104" rx="46" ry="46" fill="none" stroke="${g}" stroke-width="2"/>`,
      anklets:`<path d="M40 90 Q100 130 160 90" fill="none" stroke="${g}" stroke-width="1.5"/><circle cx="100" cy="114" r="5" fill="${g}"/><circle cx="74" cy="107" r="3" fill="${g}"/><circle cx="126" cy="107" r="3" fill="${g}"/>`,
      rings:`<circle cx="100" cy="106" r="32" fill="none" stroke="${g}" stroke-width="7"/><circle cx="100" cy="72" r="7" fill="${g}"/>`,
      sets:`<path d="M58 44 Q100 120 142 44" fill="none" stroke="${g}" stroke-width="2"/><circle cx="100" cy="92" r="6" fill="${g}"/><circle cx="74" cy="140" r="12" fill="none" stroke="${g}" stroke-width="3"/><circle cx="126" cy="140" r="12" fill="none" stroke="${g}" stroke-width="3"/>`
    };
    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${cat} placeholder"><rect width="200" height="200" fill="${bg}"/>${shapes[cat]||shapes.rings}</svg>`;
  }
  const img=(p,i=0)=>p.images&&p.images[i]?`<img src="${esc(p.images[i])}" alt="${esc(p.name)}" loading="lazy">`:art(p.category,i);

  const VERSION='4.2';
  window.ECLAT={VERSION,get db(){return db},get errors(){return errors},sb,SUPABASE_URL,SUPABASE_KEY,save,loadStore,loadAdmin,placeOrder,checkPromo,subscribe,sendMessage,loadFeedback,sendFeedback,trackOrder,uploadImage,uploadVideo,healthCheck,withRetry,
    uid,money,effPrice,onSale,today,oneYear,fiveYears,checkGift,processReturn,toggleCancelOrder,receiveBatch,syncBatchDelta,addGiftCard,delMessage,delSubscriber,art,img,esc,CATEGORIES,DEFAULT_CATEGORIES,DEFAULT_CONTENT,addTeam,createTeamUser,removeTeam,
    optStock:p=>Array.isArray(p.options)&&p.options.length?p.options.reduce((a,o)=>a+(+o.stock||0),0):p.stock};
})();
