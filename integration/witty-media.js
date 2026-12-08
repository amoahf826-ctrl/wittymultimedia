/*
 * Witty Multimedia placement + scoped design client.
 * Load as an ES module only after approving the one-time main-site integration.
 * It writes to explicit containers created from the inspected selector map below.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0';

const BUCKET = 'content-media';
const WIDTHS = new Set(['25%','33%','50%','66%','75%','100%']);
const HEIGHTS = new Set(['160px','220px','300px','380px','480px','auto']);
const RATIOS = new Set(['auto','16 / 9','4 / 3','3 / 2','1 / 1','2 / 3']);
const FITS = new Set(['cover','contain']);
const ALIGNMENTS = new Set(['left','center','right']);

const ANCHORS = {
  'home-hero-copy': { selector:'#home .hero-copy', position:'after', section:false, special:'hero' },
  'service-ribbon': { selector:'.service-ribbon', position:'after', section:false },
  'about-section': { selector:'#about', position:'after', section:true },
  'about-primary-panel': { selector:'#about .intro-grid .panel:first-child', position:'append', section:false },
  'services-section-head': { selector:'#services .section-head', position:'after', section:false },
  'process-section': { selector:'#process', position:'before', section:true },
  'contact-section': { selector:'#contact', position:'before', section:true },
  'products-grid': { selector:'#products .product-grid', position:'append', section:false },
  'footer-main': { selector:'footer .footer-main', position:'after', section:false },
  'after-hero': { selector:'.service-ribbon', position:'after', section:true },
  'after-about': { selector:'#about', position:'after', section:true },
  'before-contact': { selector:'#contact', position:'before', section:true },
  'inside-footer': { selector:'footer', position:'append', section:true },
};

const DESIGN_TARGETS = {
  'site.header':['.header'], 'site.navigation':['.nav'], 'home.hero':['#home'],
  'about.section':['#about .panel'], 'services.section':['#services'], 'services.cards':['#services .service-card'],
  'products.section':['#products .product'], 'process.section':['#process .process-item'],
  'contact.section':['#contact .contact-detail','#contact .form'], 'site.footer':['footer'],
  'buttons.primary':['.button:not(.button-outline)'], 'buttons.outline':['.button-outline'],
  'text.body':['.hero-desc','#about .panel p','#services .service-card p','#products .product p','#process .process-item p','#contact .contact-intro','footer .footer-blurb'],
  'site.founder':['.founder-section'], 'founder.portrait':['.founder-photo'], 'founder.name':['.founder-name'],
};

const BACKGROUND_TARGETS = {
  'site.header':'.header','home.hero':'#home','home.featured':'.service-ribbon','about.section':'#about',
  'services.section':'#services','products.section':'#products','process.section':'#process',
  'contact.section':'#contact','site.founder':'.founder-section','site.footer':'footer',
};
const backgroundTimers = new WeakMap();

const defaultSettings = { width:'100%',height:'auto',aspectRatio:'auto',fit:'cover',alignment:'center',borderRadius:12,autoplay:false,controls:true,muted:true,caption:'' };

function validHex(value) { return /^#[0-9a-f]{6}$/i.test(value || '') ? value : ''; }
function safeUrl(value) {
  try { const url = new URL(value, window.location.href); return ['https:','http:'].includes(url.protocol) ? url.href : ''; }
  catch { return ''; }
}
function safeSetting(settings = {}) {
  const width = WIDTHS.has(settings.width) ? settings.width : defaultSettings.width;
  const height = HEIGHTS.has(settings.height) ? settings.height : defaultSettings.height;
  const aspectRatio = RATIOS.has(settings.aspectRatio) ? settings.aspectRatio : defaultSettings.aspectRatio;
  const fit = FITS.has(settings.fit) ? settings.fit : defaultSettings.fit;
  const alignment = ALIGNMENTS.has(settings.alignment) ? settings.alignment : defaultSettings.alignment;
  const radius = Number.isFinite(Number(settings.borderRadius)) ? Math.max(0,Math.min(64,Number(settings.borderRadius))) : 12;
  return { ...defaultSettings,...settings,width,height,aspectRatio,fit,alignment,borderRadius:radius,autoplay:Boolean(settings.autoplay),controls:settings.controls !== false,muted:settings.muted !== false,caption:String(settings.caption || '').slice(0,240) };
}
function create(tag, className, text) {
  const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node;
}

function chooseEffectiveRows(rows, keyField, timeField) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row[keyField]}|${row.device_variant || 'all'}|${row.group_id || row.id}`;
    const time = new Date(row.scheduled_at || row[timeField] || 0).getTime();
    if (!groups.has(key)) groups.set(key,{ rows:[],time,keyBase:`${row[keyField]}|${row.device_variant || 'all'}` });
    const group = groups.get(key); group.rows.push(row); group.time = Math.max(group.time,time);
  }
  const winners = new Map();
  for (const group of groups.values()) {
    const old = winners.get(group.keyBase);
    if (!old || group.time > old.time) winners.set(group.keyBase,group);
  }
  return [...winners.values()].flatMap((group)=>group.rows);
}

function resolveVariantRows(rows, slotKey) {
  const candidates = rows.filter((row) => row.slot_key === slotKey);
  const latest = chooseEffectiveRows(candidates,'slot_key','published_at');
  const desktop = latest.filter((row) => row.device_variant === 'desktop');
  const mobile = latest.filter((row) => row.device_variant === 'mobile');
  const all = latest.filter((row) => row.device_variant === 'all');
  return { desktop:desktop.length ? desktop : all,mobile:mobile.length ? mobile : all };
}

function makeWrapper(slot, variant) {
  const wrapper = document.createElement(slot.is_custom || ANCHORS[slot.anchor_key]?.section ? 'section' : 'div');
  wrapper.className = `wm-media-placement${slot.slot_key === 'home.hero' ? ' wm-media-placement--hero' : ''}${slot.is_custom || ANCHORS[slot.anchor_key]?.section ? ' wm-media-placement--section wrap section' : ''}`;
  wrapper.dataset.wmOwnedSlot = slot.slot_key;
  wrapper.dataset.wmVariant = variant;
  wrapper.setAttribute('aria-label',slot.label || 'Witty Multimedia media placement');
  if (slot.is_custom) {
    const heading = create('h2','wm-media-section-title',slot.label);
    wrapper.append(heading);
  }
  return wrapper;
}

function mountContainer(slot, variant) {
  const authorSlot = document.querySelector(`[data-witty-slot="${CSS.escape(slot.slot_key)}"]`);
  if (authorSlot) {
    const child = create('div','wm-media-placement wm-media-slot-child');
    child.dataset.wmOwnedSlot = slot.slot_key; child.dataset.wmVariant = variant;
    authorSlot.append(child);
    return child;
  }
  const anchor = ANCHORS[slot.anchor_key];
  if (!anchor) return null;
  const target = document.querySelector(anchor.selector);
  if (!target) return null;
  const wrapper = makeWrapper(slot,variant);
  const position = ['before','after','append'].includes(slot.insertion_position) ? slot.insertion_position : anchor.position;
  if (anchor.special === 'hero') {
    target.insertAdjacentElement('afterend',wrapper);
    wrapper.classList.add('wm-media-placement--hero-card');
  } else if (position === 'append') target.append(wrapper);
  else target.insertAdjacentElement(position === 'before' ? 'beforebegin' : 'afterend',wrapper);
  return wrapper;
}

function renderOneMedia(wrapper, row) {
  const media = row.media_library || row.media;
  const settings = safeSetting(row.settings);
  const source = safeUrl(row.signed_media_url || row.preview_url || '');
  if (!media || !source) return;
  const figure = create('figure','wm-media-figure');
  figure.style.setProperty('--wm-media-width',settings.width);
  figure.style.setProperty('--wm-media-height',settings.height);
  figure.style.setProperty('--wm-media-ratio',settings.aspectRatio === 'auto' ? 'auto' : settings.aspectRatio);
  figure.style.setProperty('--wm-media-radius',`${settings.borderRadius}px`);
  figure.classList.add(`wm-align-${settings.alignment}`);
  let node;
  if (media.media_type === 'video') {
    node = create('video','wm-media'); node.src = source; node.playsInline = true; node.controls = settings.controls; node.muted = settings.muted;
    node.autoplay = settings.autoplay && settings.muted;
    node.preload = 'metadata';
    if (node.autoplay) node.loop = true;
  } else {
    node = create('img','wm-media'); node.src = source; node.alt = String(row.settings?.altText || media.alt_text || media.caption || media.display_name || 'Witty Multimedia media'); node.loading = 'lazy'; node.decoding = 'async';
  }
  node.style.objectFit = settings.fit;
  node.style.objectPosition = ['left','center','right','top','bottom'].includes(row.settings?.position) ? row.settings.position : 'center';
  figure.append(node);
  const caption = settings.caption || media.caption;
  if (caption) figure.append(create('figcaption','wm-media-caption',caption));
  wrapper.append(figure);
}

async function signPath(client,path) {
  const { data,error } = await client.functions.invoke('published-media',{body:{path}});
  if (error || !data?.url) return '';
  return safeUrl(data.url);
}

function insertPlacementStyles() {
  if (document.querySelector('#witty-media-placement-styles')) return;
  const style = create('style'); style.id = 'witty-media-placement-styles';
  style.textContent = `.wm-media-placement{box-sizing:border-box;max-width:100%;position:relative;z-index:2}.wm-media-placement--hero-card{width:min(40%,490px);margin-left:auto;align-self:stretch;display:flex;align-items:center;justify-content:center}.wm-media-placement--hero-card .wm-media-figure{width:var(--wm-media-width);max-width:100%}.wm-media-placement--section{margin-inline:auto}.wm-media-placement--section .wm-media-figure{display:inline-block}.wm-media-section-title{font:700 clamp(24px,3vw,36px) Manrope,system-ui,sans-serif;margin:0 0 24px;color:inherit}.wm-media-figure{width:var(--wm-media-width);max-width:100%;height:var(--wm-media-height);aspect-ratio:var(--wm-media-ratio);margin:12px 0;overflow:hidden;border-radius:var(--wm-media-radius);background:#171714}.wm-media-figure.wm-align-center{margin-inline:auto}.wm-media-figure.wm-align-right{margin-left:auto}.wm-media-figure.wm-align-left{margin-right:auto}.wm-media{display:block;width:100%;height:100%;min-height:120px;object-fit:cover;border-radius:inherit}.wm-media-caption{margin-top:8px;color:inherit;font-size:12px;line-height:1.5}.wm-media-placement--hero-card .wm-media{max-height:400px}.wm-media-placement--hero-card .wm-media-figure{box-shadow:0 18px 55px #0008}.wm-media-placement--section .wm-media-figure{display:inline-block;margin:8px}.wm-media-placement--section{isolation:isolate}@media(max-width:720px){.wm-media-placement--hero-card{width:100%;margin:18px auto 0;align-self:auto}.wm-media-placement--hero-card .wm-media-figure{max-height:270px}.wm-media-placement--section{padding-block:34px}.wm-media-figure{width:min(var(--wm-media-width),100%)}.wm-media-placement--section .wm-media-figure{margin:7px 0}}`;
  style.textContent += `.wm-only-mobile{display:none!important}@media(max-width:720px){.wm-only-desktop{display:none!important}.wm-only-mobile{display:block!important}}@media(min-width:721px){.wm-only-mobile{display:none!important}}`;
  document.head.append(style);
}

function renderDesignCss(settingsByKey) {
  const css = [];
  for (const row of settingsByKey) {
    const selectors = DESIGN_TARGETS[row.design_key];
    if (!selectors) continue;
    const settings = row.settings || {};
    const rules = [];
    if (validHex(settings.background)) rules.push(`background-color:${settings.background}!important`,`background-image:none!important`);
    if (validHex(settings.text)) rules.push(`color:${settings.text}!important`);
    if (validHex(settings.border)) rules.push(`border-color:${settings.border}!important`);
    if (row.design_key === 'founder.portrait') {
      const clamp = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
      if (settings.frameWidth != null) rules.push(`width:${clamp(settings.frameWidth,40,240,74)}px!important`);
      if (settings.frameHeight != null) rules.push(`height:${clamp(settings.frameHeight,40,280,90)}px!important`);
      if (settings.frameRadius != null) rules.push(`border-radius:${clamp(settings.frameRadius,0,64,0)}px!important`);
      if (settings.frameBorderWidth != null) rules.push(`border-width:${clamp(settings.frameBorderWidth,0,12,1)}px!important`);
    }
    if (settings.gradient && validHex(settings.gradientStart) && validHex(settings.gradientEnd)) rules.push(`background-image:linear-gradient(130deg,${settings.gradientStart},${settings.gradientEnd})!important`);
    if (rules.length) css.push(`${selectors.join(',')}{${rules.join(';')}}`);
    if (validHex(settings.heading)) css.push(`${selectors.map((selector)=>`${selector} h1,${selector} h2,${selector} h3`).join(',')}{color:${settings.heading}!important}`);
    if (validHex(settings.link)) css.push(`${selectors.map((selector)=>`${selector} a`).join(',')}{color:${settings.link}!important}`);
    if (validHex(settings.buttonBackground) || validHex(settings.buttonText) || validHex(settings.border) || validHex(settings.hover)) {
      const buttonRules=[]; if(validHex(settings.buttonBackground))buttonRules.push(`background-color:${settings.buttonBackground}!important`); if(validHex(settings.buttonText))buttonRules.push(`color:${settings.buttonText}!important`); if(validHex(settings.border))buttonRules.push(`border-color:${settings.border}!important`);
      if(buttonRules.length) css.push(`${selectors.map((selector)=>`${selector} .button,${selector}.button`).join(',')}{${buttonRules.join(';')}}`);
      if(validHex(settings.hover)) css.push(`${selectors.map((selector)=>`${selector} .button:hover,${selector}.button:hover`).join(',')}{background-color:${settings.hover}!important}`);
    }
    appendMotionCss(css, settings, selectors);
    if (validHex(settings.overlay) && row.design_key === 'home.hero') {
      const opacity = Number.isFinite(Number(settings.overlayOpacity)) ? Math.max(0,Math.min(0.85,Number(settings.overlayOpacity))) : 0.25;
      css.push(`#home::after{background:linear-gradient(90deg,color-mix(in srgb,${settings.overlay} ${Math.round(opacity*100)}%,transparent),transparent 78%),repeating-linear-gradient(0deg,transparent 0 68px,#fff 69px,transparent 70px)!important}`);
    }
  }
  return css.join('\n');
}

function appendMotionCss(css, settings, selectors) {
  const target = selectors.join(',');
  const easingMap = { smooth:'cubic-bezier(0.22,1,0.36,1)', ease:'ease-in-out', linear:'linear', snappy:'cubic-bezier(0.2,0.8,0.2,1)' };
  const easing = easingMap[settings.motionEasing] || easingMap.smooth;
  const clamp = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
  const motion = ['up','down','left','right'].includes(settings.motion) ? settings.motion : 'static';
  if (motion === 'static') css.push(`${target}{animation:none!important}`);
  else {
    const distance = clamp(settings.motionDistance, 0, 120, 36);
    const duration = clamp(settings.motionDuration, 150, 3000, 800);
    const delay = clamp(settings.motionDelay, 0, 3000, 0);
    const x = motion === 'left' ? `${distance}px` : motion === 'right' ? `-${distance}px` : '0px';
    const y = motion === 'up' ? `${distance}px` : motion === 'down' ? `-${distance}px` : '0px';
    css.push(`${target}{--wm-motion-x:${x};--wm-motion-y:${y};animation:witty-section-motion ${duration}ms ${easing} ${delay}ms both!important}`);
  }
  const transitionDuration = clamp(settings.transitionDuration, 0, 2000, 0);
  if (transitionDuration > 0) {
    const transitionTargets = selectors.flatMap((selector) => [selector, `${selector} *`]).join(',');
    css.push(`${transitionTargets}{transition-duration:${transitionDuration}ms!important;transition-timing-function:${easing}!important}`);
  }
  if (motion !== 'static' || transitionDuration > 0) {
    const reducedTargets = selectors.flatMap((selector) => [selector, `${selector} *`]).join(',');
    css.push(`@media(prefers-reduced-motion:reduce){${reducedTargets}{animation:none!important;opacity:1!important;transform:none!important;transition-duration:0ms!important}}`);
  }
}

function applyDesign(rows) {
  let style = document.querySelector('#witty-design-settings');
  if (!style) { style = create('style'); style.id = 'witty-design-settings'; document.head.append(style); }
  const now = Date.now();
  const visible = rows.filter((row) => row.status === 'published' || (row.status === 'scheduled' && row.scheduled_at && new Date(row.scheduled_at).getTime() <= now));
  const effective = chooseEffectiveRows(visible,'design_key','published_at');
  const all = effective.filter((row) => row.device_variant === 'all');
  const mobile = effective.filter((row) => row.device_variant === 'mobile');
  const desktop = effective.filter((row) => row.device_variant === 'desktop');
  style.textContent = `@keyframes witty-section-motion{from{opacity:0;transform:translate3d(var(--wm-motion-x,0px),var(--wm-motion-y,0px),0)}to{opacity:1;transform:translate3d(0,0,0)}}\n${renderDesignCss(all)}\n@media(max-width:720px){${renderDesignCss([...all.filter((row)=>!mobile.some((m)=>m.design_key===row.design_key)),...mobile])}}\n@media(min-width:721px){${renderDesignCss([...all.filter((row)=>!desktop.some((d)=>d.design_key===row.design_key)),...desktop])}}`;
}

function insertBackgroundStyles(){
  if(document.querySelector('#witty-background-styles'))return;
  const style=create('style');style.id='witty-background-styles';
  style.textContent='.wm-background-host{position:relative!important;isolation:isolate!important}.wm-section-background{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none}.wm-section-background__image,.wm-section-background__shade{position:absolute;inset:0}.wm-section-background__image{background-repeat:no-repeat;opacity:0;transition-property:opacity,transform}.wm-section-background__shade{z-index:1}.wm-background-host>*:not(.wm-section-background){position:relative;z-index:2}';
  document.head.append(style);
}

async function applySectionBackgrounds(client,rows,root=document){
  insertBackgroundStyles();
  root.querySelectorAll('[data-wm-background-owned]').forEach(layer=>{
    const host=layer.parentElement;clearInterval(backgroundTimers.get(layer));backgroundTimers.delete(layer);layer.remove();
    if(host&&!host.querySelector('[data-wm-background-owned]'))host.classList.remove('wm-background-host');
  });
  const now=Date.now();
  const visible=rows.filter(row=>row.design_key?.startsWith('background.')&&(row.status==='published'||(row.status==='scheduled'&&row.scheduled_at&&new Date(row.scheduled_at).getTime()<=now)));
  const effective=chooseEffectiveRows(visible,'design_key','published_at').filter(row=>row.device_variant==='all');
  for(const row of effective){
    const section=row.design_key.slice('background.'.length);const target=root.querySelector(BACKGROUND_TARGETS[section]);if(!target)continue;
    const settings=row.settings||{};const media=Array.isArray(settings.slides)?settings.slides.slice(0,settings.playback==='static'?1:10):[];if(!media.length)continue;
    const slides=[];for(const item of media){if(typeof item?.path!=='string')continue;const url=await signPath(client,item.path);if(url)slides.push({url,alt:String(item.alt||'').slice(0,240)});}
    if(!slides.length)continue;
    target.classList.add('wm-background-host');const layer=create('div','wm-section-background');layer.dataset.wmBackgroundOwned='true';layer.setAttribute('aria-hidden','true');
    const first=create('div','wm-section-background__image');const second=create('div','wm-section-background__image');layer.append(first,second);
    const shade=create('div','wm-section-background__shade');layer.append(shade);target.prepend(layer);
    const fit=settings.fit==='contain'?'contain':'cover';const pos=['top','center','bottom','left','right'].includes(settings.position)?settings.position:'center';
    const speed=Math.max(0,Math.min(3000,Number(settings.transitionMs)||0));for(const image of [first,second]){image.style.backgroundSize=fit;image.style.backgroundPosition=pos;image.style.transitionDuration=`${speed}ms`;}
    shade.style.background=`rgba(0,0,0,${Math.max(0,Math.min(.8,Number(settings.overlay)||0))})`;
    const transition=['fade','slide','zoom','none'].includes(settings.transition)?settings.transition:'fade';const direction=['left','right','up','down'].includes(settings.direction)?settings.direction:'left';const offsets={left:['translate(100%,0)','translate(-100%,0)'],right:['translate(-100%,0)','translate(100%,0)'],up:['translate(0,100%)','translate(0,-100%)'],down:['translate(0,-100%)','translate(0,100%)']};let index=0,active=0;
    first.style.backgroundImage=`url("${slides[0].url}")`;first.style.opacity='1';
    if(slides.length>1&&settings.playback!=='static'){second.style.transform=transition==='slide'?offsets[direction][0]:transition==='zoom'?'scale(1.08)':'none';const show=()=>{const incoming=active===0?second:first;const outgoing=active===0?first:second;index=(index+1)%slides.length;incoming.style.transitionDuration=transition==='none'?'0ms':`${speed}ms`;outgoing.style.transitionDuration=transition==='none'?'0ms':`${speed}ms`;incoming.style.backgroundImage=`url("${slides[index].url}")`;if(transition==='slide'){incoming.style.transform=offsets[direction][0];incoming.style.opacity='1';requestAnimationFrame(()=>{incoming.style.transform='translate(0,0)';outgoing.style.transform=offsets[direction][1];});}else if(transition==='zoom'){incoming.style.transform='scale(1.08)';incoming.style.opacity='0';outgoing.style.transform='scale(.98)';requestAnimationFrame(()=>{incoming.style.transform='scale(1)';incoming.style.opacity='1';outgoing.style.opacity='0';});}else{incoming.style.transform='none';incoming.style.opacity='1';outgoing.style.transform='none';outgoing.style.opacity='0';}active=active===0?1:0;};
      const timer=window.setInterval(show,Math.max(2,Math.min(30,Number(settings.interval)||5))*1000);backgroundTimers.set(layer,timer);
    }
  }
}

function applySiteCopy(rows, root = document) {
  const visible = rows.filter(row => row.design_key === 'site.content' && (row.status === 'published' || (row.status === 'scheduled' && row.scheduled_at && new Date(row.scheduled_at).getTime() <= Date.now())));
  const current = chooseEffectiveRows(visible, 'design_key', 'published_at').find(row => row.device_variant === 'all');
  if (!current) return null;
  const settings = current.settings || {};
  for (const [key, value] of Object.entries(settings.copy || {})) {
    if (typeof value !== 'string') continue;
    const nodes = root.querySelectorAll(`[data-witty-copy="${CSS.escape(key)}"]`);
    for (const node of nodes) node.textContent = value.slice(0, 2000);
    const duplicates = root.querySelectorAll(`[data-witty-copy-duplicate="${CSS.escape(key)}"]`);
    for (const node of duplicates) node.textContent = value.slice(0, 2000);
  }
  const phone = String(settings.copy?.['contact.phone'] || '').trim();
  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length >= 7 && phoneDigits.length <= 15) {
    root.querySelectorAll('a[href^="tel:"]').forEach(link => link.href = `tel:+${phoneDigits}`);
    root.querySelectorAll('a[href*="wa.me/"]').forEach(link => link.href = `https://wa.me/${phoneDigits}`);
  }
  const email = String(settings.copy?.['contact.email'] || '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) root.querySelectorAll('a[href^="mailto:"]').forEach(link => link.href = `mailto:${email}`);
  const founderName = String(settings.copy?.['founder.name'] || '').trim();
  if (founderName) root.querySelectorAll('[data-witty-image="founder.portrait"]').forEach(image => { image.alt = `Portrait of ${founderName}`; });
  if (typeof settings.copy?.['seo.title'] === 'string') root.title = settings.copy['seo.title'].slice(0, 160);
  if (typeof settings.copy?.['seo.description'] === 'string') root.querySelector('meta[name="description"]')?.setAttribute('content', settings.copy['seo.description'].slice(0, 320));
  return settings.images || {};
}

function revealFallbackLogo(root = document) {
  root.querySelectorAll('[data-witty-image="brand.logo"]').forEach(image => {
    image.removeAttribute('data-witty-loaded');
    image.setAttribute('data-witty-fallback', 'true');
    image.closest('.brand')?.classList.remove('has-brand-copy');
  });
}

async function applySiteImages(client, images, root = document) {
  const logoImages = [...root.querySelectorAll('[data-witty-image="brand.logo"]')];
  const brands = [...root.querySelectorAll('.brand')];
  const limits = { logoWidthDesktop:[60,260,104], logoHeightDesktop:[48,180,96], logoWidthMobile:[60,180,84], logoHeightMobile:[48,140,82] };
  for (const brand of brands) {
    brand.classList.remove('has-brand-copy');
    for (const [key,[min,max,fallback]] of Object.entries(limits)) {
      const raw=Number(images?.[key]); const value=Number.isFinite(raw)?Math.max(min,Math.min(max,Math.round(raw))):fallback;
      const css='--brand-'+key.replace(/[A-Z]/g,letter=>'-'+letter.toLowerCase());
      brand.style.setProperty(css,value+'px');
      if (key.includes('Height')) brand.closest('.header-inner')?.style.setProperty(css,value+'px');
    }
  }
  logoImages.forEach(image => {
    image.removeAttribute('data-witty-loaded');
    image.removeAttribute('data-witty-fallback');
  });
  if (!images) { revealFallbackLogo(root); return; }
  const targets = [
    ['logoPath', '[data-witty-image="brand.logo"]'],
    ['founderPath', '[data-witty-image="founder.portrait"]'],
  ];
  for (const [key, selector] of targets) {
    const elements = [...root.querySelectorAll(selector)];
    const path = images[key];
    if (typeof path !== 'string' || !path) {
      if (key === 'logoPath') revealFallbackLogo(root);
      continue;
    }
    if (key === 'logoPath' && path === '__builtin__') {
      revealFallbackLogo(root);
      root.querySelectorAll('.brand').forEach(brand => brand.classList.add('has-brand-copy'));
      continue;
    }
    let url = '';
    try { url = await signPath(client, path); } catch { /* keep the local fallback visible */ }
    if (!url) {
      if (key === 'logoPath') revealFallbackLogo(root);
      continue;
    }
    if (key === 'logoPath') {
      const imageReady = await new Promise(resolve => {
        const probe = new Image();
        const finish = value => { probe.onload = null; probe.onerror = null; resolve(value); };
        probe.onload = () => finish(true);
        probe.onerror = () => finish(false);
        probe.src = url;
        if (probe.complete) finish(probe.naturalWidth > 0);
      });
      if (!imageReady) { revealFallbackLogo(root); continue; }
      elements.forEach(image => {
        image.src = url;
        image.setAttribute('data-witty-loaded', 'true');
      });
    } else {
      elements.forEach(image => { image.src = url; });
    }
  }
}
async function renderPlacements(client, slots, rows) {
  document.querySelectorAll('[data-wm-owned-slot]').forEach((node)=>node.remove());
  const active = rows.filter((row)=>row.placement_slots?.is_active && (row.status==='published'||(row.status==='scheduled'&&row.scheduled_at&&new Date(row.scheduled_at).getTime()<=Date.now())));
  for (const slot of slots) {
    const variants = resolveVariantRows(active,slot.slot_key);
    for (const variant of ['desktop','mobile']) {
      const selected = variants[variant];
      if (!selected.length) continue;
      const wrapper = mountContainer(slot,variant);
      if (!wrapper) continue;
      wrapper.replaceChildren();
      wrapper.dataset.wmOwnedSlot = slot.slot_key;
      wrapper.dataset.wmVariant = variant;
      const ordered = selected.filter((row)=>row.device_variant==='all'||row.device_variant===variant).sort((a,b)=>a.sort_order-b.sort_order);
      const unique = [...new Map(ordered.map((row)=>[row.media_id,row])).values()];
      for (const row of unique) {
        const url = await signPath(client,row.media_library.storage_path);
        if (!url) continue;
        row.signed_media_url = url;
        renderOneMedia(wrapper,row);
      }
      if (!wrapper.children.length) wrapper.remove();
    }
  }
  document.querySelectorAll('[data-wm-owned-slot]').forEach((node)=>{
    if (node.dataset.wmVariant==='desktop') node.classList.add('wm-only-desktop');
    if (node.dataset.wmVariant==='mobile') node.classList.add('wm-only-mobile');
  });
}

export async function initWittyMedia({ supabaseUrl, anonKey, root = document, realtime = true } = {}) {
  if (!supabaseUrl || !anonKey) throw new Error('Pass the Supabase project URL and publishable/anon key.');
  const client = createClient(supabaseUrl,anonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  insertPlacementStyles();
  let stopped=false;
  const refresh=async()=>{
    if(stopped)return;
    try {
      const [slotResult, placementResult, designResult] = await Promise.all([
        client.from('placement_slots').select('slot_key,label,anchor_key,insertion_position,is_custom,is_active,display_order').eq('is_active',true).order('display_order'),
        client.from('media_placements').select('*,placement_slots!inner(slot_key,label,anchor_key,insertion_position,is_custom,is_active),media_library!inner(id,media_type,storage_path,display_name,caption,alt_text,mime_type)').in('status',['published','scheduled']).order('sort_order'),
        client.from('website_design_settings').select('design_key,device_variant,settings,status,scheduled_at,published_at').in('status',['published','scheduled']),
      ]);
      const error=slotResult.error||placementResult.error||designResult.error;
      if(error) throw error;
      const slots=slotResult.data??[];
      await renderPlacements(client,slots,placementResult.data??[]);
      applyDesign(designResult.data??[]);
      await applySectionBackgrounds(client,designResult.data??[],root);
      await applySiteImages(client, applySiteCopy(designResult.data??[],root), root);
    } catch(error) {
      revealFallbackLogo(root);
      console.warn('Witty Multimedia content could not be refreshed.',error);
    }
  };
  await refresh();
  const timer=window.setInterval(refresh,240000);
  let channel=null;
  if(realtime) {
    channel=client.channel('witty-media-public-updates')
      .on('postgres_changes',{event:'*',schema:'public',table:'media_placements'},refresh)
      .on('postgres_changes',{event:'*',schema:'public',table:'placement_slots'},refresh)
      .on('postgres_changes',{event:'*',schema:'public',table:'website_design_settings'},refresh)
      .subscribe();
  }
  return { client, refresh, stop:()=>{stopped=true;clearInterval(timer);if(channel)client.removeChannel(channel);document.querySelectorAll('[data-wm-owned-slot]').forEach((node)=>node.remove());document.querySelector('#witty-design-settings')?.remove();document.querySelector('#witty-media-placement-styles')?.remove();} };
}
