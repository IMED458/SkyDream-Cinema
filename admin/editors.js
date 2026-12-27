import {resolve} from '../config.js';
// All administrator input is inserted as text or via DOM properties.
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = 'ed-' + className;
  node.append(...children);
  return node;
}
const div = (name, ...children) => el('div', name, ...children);
const group = (...children) => div('grid', ...children);
const hint = text => el('p', 'hint', text);
const label = (name, control) => el('label', 'field', el('span', 'label', name), control);
function button(text, action, style = 'button') {
  const b = el('button', style, text);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}
function input(name, value, options = {}) {
  const control = el(options.type === 'textarea' ? 'textarea' : 'input', 'input');
  const {type, ...props} = options;
  if (type !== 'textarea') control.type = type || 'text';
  Object.assign(control, {name, required: true, value: value ?? ''}, props);
  return control;
}
function numeric(name, value, min, max, step = 1) {
  return input(name, value, {type:'number', min, max, step, inputMode:step === 1?'numeric':'decimal'});
}
function dropdown(name, value, choices) {
  const select = el('select', 'input');
  select.name = name;
  select.required = true;
  if (!choices.length || !choices.some(c => (Array.isArray(c)?c[0]:c) === value)) {
    const option = new Option('აირჩიეთ', '');
    option.disabled = true;
    select.add(option);
  }
  for (const c of choices) {
    const [id, text] = Array.isArray(c) ? c : [c, c];
    select.add(new Option(text, id));
  }
  select.value = value || '';
  return select;
}
function toggle(name, caption, checked) {
  const box = input(name, '', {checked, type:'checkbox', required:false});
  return el('label', 'toggle', box, el('span', 'switch'), caption);
}
function youtubeId(value) {
  if (!value) return '';
  const id = /^[\w-]{11}$/;
  if (id.test(value)) return value;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    const [, segment, resource] = url.pathname.split('/');
    let candidate;
    if (host === 'youtu.be') candidate = segment;
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (segment === 'watch') candidate = url.searchParams.get('v');
      if (['embed','shorts','live'].includes(segment)) candidate = resource;
    }
    if (candidate && id.test(candidate)) return candidate;
  } catch {}
  return null;
}
function secureURL(value) {
  try {
    const url = new URL(value);
    return /^https:\/\/[^/?#]/i.test(value) && !url.username && !url.password && !/[\s<>\\'"\x60]/.test(value);
  } catch { return false; }
}
function imageURL(value) {
  return /^\/assets\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.(svg|webp|avif|png|jpe?g|gif|ico)$/.test(value)
    || /^\/media\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.(webp|avif|png|jpe?g|gif)$/i.test(value)
    || secureURL(value);
}

// Seat numbering starts at the screen. A hall's unavailable seats are read-only in a show.
function seating(item, hallControl, catalog) {
  const editingHall = !hallControl;
  const area = div('seats');
  const status = el('span', 'occupancy');
  status.setAttribute('aria-live', 'polite');
  const counts = [...(item.rows || [])];
  const rowCount = numeric('rowCount', counts.length, 1, 15);
  const selections = new Map([[item.hallId, new Set(item.blocked)]]);
  const selection = () => {
    const id = hallControl?.value;
    if (!selections.has(id)) selections.set(id, new Set());
    return selections.get(id);
  };
  function layout() {
    if (editingHall) return {rows:counts.slice(0, Number(rowCount.value)), blocked:[]};
    return catalog.halls.find(h => h.id === hallControl.value) || {rows:[], blocked:[]};
  }
  function validSeats(includeFixed = false) {
    const {rows, blocked} = layout();
    return [...selection()].filter(key => {
      const [r, s] = key.split('-').map(Number);
      return s >= 1 && s <= rows[r-1] && (includeFixed || !blocked.includes(key));
    }).sort((a,b) => a.localeCompare(b, 'en', {numeric:true}));
  }
  const reset = button('გასუფთავება', () => {
    for (const key of validSeats()) selection().delete(key);
    drawRows();
  }, 'link');
  function summary() {
    const {rows, blocked} = layout();
    const total = rows.reduce((sum, n) => sum+n, 0);
    const chosen = validSeats().length;
    status.textContent = 'თავისუფალია ' + (total - blocked.length - chosen) + ' / ' + total;
    reset.disabled = chosen === 0;
  }
  const map = div('map');
  const pane = div('pan', map);
  pane.tabIndex = 0;
  pane.setAttribute('role', 'region');
  pane.setAttribute('aria-label','ადგილების სქემა');
  const caption = div('legend', el('span','available','თავისუფალი'), el('span','blocked',editingHall?'დახურული':'დაკავებული'));
  if (!editingHall) caption.append(el('span','fixed','დარბაზში დახურული'));
  if (editingHall) {
    const changeCount = () => {
      if (!rowCount.validity.valid) return;
      while (counts.length < +rowCount.value) counts.push(counts.at(-1) || 10);
      drawRows();
    };
    rowCount.addEventListener('input', changeCount);
    area.append(group(label('რიგების რაოდენობა',rowCount),hint('თითოეული რიგის მარცხნივ მიუთითეთ ადგილების რაოდენობა (1–20).')));
  } else hallControl.addEventListener('change',drawRows);
  area.append(
    hint(editingHall?'დახურეთ ადგილები ყველა სეანსისთვის. ხელახლა დაჭერით ადგილი გაიხსნება.':'მონიშნეთ ამ სეანსზე დაკავებული ადგილები. ხელახლა დაჭერით ადგილი გათავისუფლდება.'),
    div('between', status, reset), pane, caption
  );
  function drawRows() {
    const {rows, blocked} = layout();
    map.style.setProperty('--cols', Math.max(1,...rows));
    map.style.setProperty('--edge', editingHall?'72px':'24px');
    map.replaceChildren();
    if (rows.length) map.append(div('screen','ეკრანი'));
    else map.append(hint('აირჩიეთ დარბაზი.'));
    rows.forEach((n, i) => {
      const row = div('row');
      const seats = div('chairs');
      const number = el('span','rowno',String(i+1));
      if (editingHall) {
        const count = numeric('row-' + (i+1), n, 1, 20);
        count.setAttribute('aria-label','რიგი ' + (i+1) + ' · ადგილების რაოდენობა');
        count.addEventListener('input', () => {
          if (!count.validity.valid) return;
          counts[i] = Number(count.value);
          drawSeats(counts[i]);
          summary();
        });
        row.append(count);
      }
      row.append(number, seats);
      map.append(row);
      function drawSeats(size) {
        seats.replaceChildren();
        for (let j=1; j<=size; j++) {
          const key = (i+1) + '-' + j;
          const fixed = blocked.includes(key);
          const set = selection();
          const seat = button(String(j), () => {
            if (set.has(key)) set.delete(key); else set.add(key);
            seat.setAttribute('aria-pressed', String(set.has(key)));
            summary();
          },'seat');
          seat.dataset.seat = key;
          seat.disabled = fixed;
          seat.title = 'რიგი ' + (i+1) + ', ადგილი ' + j + (fixed?' · დახურული':'');
          seat.setAttribute('aria-label',seat.title);
          seat.setAttribute('aria-pressed',String(fixed || set.has(key)));
          seats.append(seat);
        }
      }
      drawSeats(n);
    });
    summary();
  }
  drawRows();
  return {area, save(target) {
    if (editingHall) target.rows = layout().rows;
    target.blocked = validSeats(true);
  }};
}

export function mountEditor(container,{kind,item,catalog,upload,onSave,onCancel}) {
  const form = el('form','form');
  const body = div('body');
  const errors = el('p','error');
  errors.setAttribute('role','alert');
  const cancel = button('გაუქმება',onCancel);
  const save = el('button','submit','შენახვა');
  save.type = 'submit';
  form.append(body,div('footer', errors, cancel, save));
  const controls = [];
  const read = [];
  let pending = 0;
  let incomplete = false;

  function add(control, check) {
    controls.push({control,check});
    control.addEventListener('input', () => {
      control.setCustomValidity('');
      errors.textContent = '';
    });
    return control;
  }
  function field(key, caption, options = {}, check) {
    const control = add(input(key, item[key], options), check);
    read.push(next => next[key] = control.value.trim());
    return label(caption,control);
  }
  function double(key, caption, options={}) {
    const pair = ['KA','EN'].map((suffix,i) => {
      const control = add(input(key+'-'+i, item[key][i], options));
      control.lang = i?'en':'ka';
      return label(caption+' · '+suffix,control);
    });
    read.push(next => next[key] = pair.map(node=>node.lastElementChild.value.trim()));
    return group(...pair);
  }
  function number(key, caption, min,max,step) {
    const control = add(numeric(key,item[key],min,max,step));
    read.push(next => next[key] = Number(control.value));
    return label(caption,control);
  }
  function select(key, caption, choices) {
    const control = add(dropdown(key,item[key],choices));
    read.push(next => next[key] = control.value);
    return label(caption,control);
  }
  function flag(key, caption) {
    const node = toggle(key, caption, item[key]);
    read.push(next => next[key] = node.firstElementChild.checked);
    return node;
  }
  function section(name,...nodes) {
    body.append(el('section','section',el('h3','heading',name), ...nodes));
  }
  function link(key, caption) {
    return field(key,caption,{type:'url',placeholder:'https://…',maxLength:2048}, v => secureURL(v)?'':'მიუთითეთ HTTPS ბმული.');
  }
  function media(key, caption, shape = 'wide') {
    const src = add(input(key,item[key],{maxLength:2048,placeholder:'/assets/… ან https://…',spellcheck:false}),
      v=>imageURL(v)?'':'გამოიყენეთ /assets/, /media/ ან HTTPS ბმული.');
    const preview = el('img','preview');
    preview.alt = '';
    preview.referrerPolicy = 'no-referrer';
    const frame = div('frame',preview);
    frame.dataset.shape = shape;
    const message = el('span','filemsg');
    message.setAttribute('role','status');
    const file = input('file-'+key,'',{type:'file',required:false,accept:'image/jpeg,image/png,image/webp,image/avif,image/gif',hidden:true});
    const choose = button('ატვირთვა', () => file.click());
    choose.setAttribute('aria-label',caption + ' · ატვირთვა');
    let timer;
    const update = () => {
      preview.hidden = true;
      const value = src.value.trim();
      preview.removeAttribute('src');
      message.textContent = '';
      if (imageURL(value)) preview.src = resolve(value);
      else if (value) message.textContent = 'შეამოწმეთ ბმული.';
    };
    preview.addEventListener('load', () => {preview.hidden=false;});
    preview.addEventListener('error', () => {
      if (preview.getAttribute('src')) message.textContent='სურათი ვერ ჩაიტვირთა.';
    });
    src.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(update,300);
    });
    file.addEventListener('change',async () => {
      const selected = file.files[0];
      if (!selected) return;
      file.value = '';
      clearTimeout(timer);
      if (!file.accept.split(',').includes(selected.type) || selected.size > 5*1024*1024) {
        message.textContent = 'აირჩიეთ JPG, PNG, WebP, AVIF ან GIF (მაქს. 5 მბ).';
        return;
      }
      choose.disabled = src.readOnly = save.disabled = true;
      pending++;
      message.textContent = 'იტვირთება…';
      try {
        const url = await upload(selected);
        if (!imageURL(url)) throw Error('სურათის ბმული არასწორია.');
        src.value = url;
        src.setCustomValidity('');
        update();
      } catch (error) {
        message.textContent = error?.message || 'ატვირთვა ვერ მოხერხდა.';
      } finally {
        pending--;
        save.disabled = pending > 0 || incomplete;
        src.readOnly = choose.disabled = false;
      }
    });
    update();
    read.push(next => next[key] = src.value.trim());
    return div('media',frame,div('mediafields',label(caption,src),div('filebar',file,choose,message)));
  }
  if (kind === 'movie') {
    const flags = div('flags',flag('active','აქტიური'),flag('featured','მთავარ ეკრანზე'));
    if (['dune','hexed','bank'].includes(item.id)) {
      const original = toggle('original','ეკრანზე ორიგინალი წარწერა',item.slug===item.id);
      flags.append(original);
      read.push(next => next.slug = item.id + (original.firstChild.checked?'':'-custom'));
    }
    section('ფილმის მონაცემები', flags,
      double('name','სათაური',{maxLength:120}),
      double('genre','ჟანრი',{maxLength:80}),
      group(number('length','ხანგრძლივობა (წთ)',1,600), select('age','ასაკი',Array.from({length:22},(_,i)=>i+'+'))),
      double('story','აღწერა',{type:'textarea',rows:4,required:false,maxLength:2000}));
    const trailer = add(input('trailer',item.trailer,{required:false,placeholder:'YouTube · URL ან ID',spellcheck:false}),
      v=>youtubeId(v)===null?'ჩასვით YouTube-ის ბმული ან ვიდეოს 11-სიმბოლოიანი კოდი.':'');
    read.push(next => next.trailer = youtubeId(trailer.value.trim()));
    const hue = number('hue','განათების ტონი (0–359°)',0,359);
    const degree = hue.lastChild;
    const scale = input('hueScale',item.hue,{type:'range',min:0,max:359,required:false});
    scale.setAttribute('aria-label','განათების ტონი');
    scale.addEventListener('input',()=>{degree.value = scale.value; degree.setCustomValidity('');});
    degree.addEventListener('input',()=>scale.value = degree.value);
    section('სურათები და ვიდეო',
      media('poster','პოსტერი · 2:3','poster'),media('image','კადრი მთავარ ეკრანზე · 5:2'),
      label('ტრეილერი',trailer),group(hue,scale));
  } else if (kind === 'show') {
    const options = list => list.map(x=>[x.id, x.name[0]+(x.format?' · '+x.format:'')+(x.active?'':' (გამორთული)')]);
    const hall = select('hallId','დარბაზი',options(catalog.halls));
    const date = field('date','თარიღი',{type:'date',min:'0001-01-01',max:'9999-12-31'});
    const time = field('time','დაწყება',{type:'time'});
    const language = field('language','ენა',{maxLength:8,placeholder:'GEO',spellcheck:false},
      v=>/^[A-Z]{2,8}$/.test(v)?'':'მიუთითეთ 2–8 ლათინური ასო.');
    language.lastChild.addEventListener('input',e=>{
      const {value,selectionStart} = e.target;
      if (value !== value.toUpperCase()) {
        e.target.value = value.toUpperCase();
        e.target.setSelectionRange(selectionStart,selectionStart);
      }
    });
    const archive = el('span','archive','არქივი');
    const updateArchive = () => {
      const now = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tbilisi',dateStyle:'short',timeStyle:'short'}).format(new Date());
      archive.hidden = !date.lastChild.value || !time.lastChild.value || date.lastChild.value + ' ' + time.lastChild.value >= now;
    };
    [date,time].forEach(node=>node.lastChild.addEventListener('input',updateArchive));
    updateArchive();
    section('სეანსის მონაცემები',div('flags',flag('active','აქტიური'),archive),
      group(select('movieId','ფილმი',options(catalog.movies)),hall),group(date,time),
      group(number('price','ბილეთის ფასი (₾)',0,999.99,0.01),language));
    if (!catalog.halls.length || !catalog.movies.length) {
      incomplete = true;
      save.disabled = true;
      body.append(hint('სეანსის დამატებისთვის საჭიროა მინიმუმ ერთი ფილმი და ერთი დარბაზი.'));
    }
    const seats = seating(item,hall.lastChild,catalog);
    read.push(seats.save);
    section('ადგილები',seats.area);
  } else if (kind === 'hall') {
    section('დარბაზის მონაცემები',group(select('format','ფორმატი',['2D','3D','IMAX','4DX']),flag('active','აქტიური')),
      double('name','სახელი',{maxLength:120}));
    const seats = seating(item,null,catalog);
    read.push(seats.save);
    section('რიგები და ადგილები',seats.area);
  } else if (kind === 'settings') {
    section('კინოთეატრი',group(field('brand','სახელი',{maxLength:120}),field('phone','ტელეფონი',{type:'tel',maxLength:32},
        v=>/^\+?[\d() -]+$/.test(v) && /^\d{7,15}$/.test(v.replace(/\D/g,''))?'':'მიუთითეთ ტელეფონის ნომერი (7–15 ციფრი).')),
      double('location','მდებარეობა',{maxLength:120}),double('address','მისამართი',{maxLength:220}),
      group(link('facebook','Facebook'),link('instagram','Instagram')),
      group(link('directions','რუკის ბმული'),link('posterUrl','აფიშის წყარო')));
    const accent = add(input('accent',item.accent,{maxLength:7,spellcheck:false}),
      v=>/^#[\da-f]{6}$/i.test(v)?'':'მიუთითეთ ფერი ფორმატით #ffcd79.');
    const picker = input('colorPicker',item.accent,{type:'color',required:false});
    picker.setAttribute('aria-label','ფერის არჩევა');
    accent.addEventListener('input',()=>{if (/^#[\da-f]{6}$/i.test(accent.value)) picker.value = accent.value;});
    picker.addEventListener('input',()=>{accent.value = picker.value;accent.setCustomValidity('');});
    read.push(next=>next.accent = accent.value.trim().toLowerCase());
    const color = div('field',el('span','label','მთავარი ფერი'),div('picker',picker,accent));
    accent.setAttribute('aria-label','მთავარი ფერი · HEX');
    section('გარეგნობა',group(color,select('defaultLang','საიტის ენა',[['ka','ქართული'],['en','English']])),
      div('flags',flag('heroMotion','ანიმაცია'),flag('showGallery','აფიშა'),flag('showHalls','დარბაზები')),
      media('logo','ლოგო','logo'),media('roomImage','მთავარი ეკრანის ფონი'),media('hallImage','დარბაზის ფოტო'));
    section('ტექსტები და ბილეთები',
      select('ticketMode','ბილეთების რეჟიმი',[['demo','ადგილების არჩევა (დემო)'],['info','მხოლოდ ინფორმაცია']]),
      double('notice','განცხადება',{type:'textarea',rows:2,maxLength:500,required:false}),
      double('salesText','გაყიდვის პირობები',{type:'textarea',rows:3,maxLength:1000}),
      double('hallText','დარბაზის აღწერა',{type:'textarea',rows:4,maxLength:1000}));
  } else throw Error('უცნობი ფორმა');

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (pending || incomplete) return;
    for (const {control,check} of controls) {
      const v = control.value.trim();
      const issue = control.required && !v ? 'შეავსეთ ველი.'
        : /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)
          ? 'გამოიყენეთ ჩვეულებრივი ტექსტი.' : check?.(v);
      control.setCustomValidity(issue || '');
    }
    if (!form.reportValidity()) return;
    const next = {...item};
    for (const collect of read) collect(next);
    try { onSave(next); }
    catch (error) { errors.textContent = error?.message || 'შენახვა ვერ მოხერხდა.'; }
  });
  container.replaceChildren(form);
  container.scrollTop = 0;
}
