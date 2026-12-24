/* VFX Shot Notes: the notes converter's reader (v170). Loaded only when the converter is opened. No network, no AI: every guess is a rule below.
   text → lines → one block per shot → boxes. A guess never overwrites another one: whatever has no clear place stays "left over" and ends up in the notes. */
const ConvRead = (() => {
  const straight = t => String(t).replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201c\u201d\u2033]/g, '"').replace(/\u00a0/g, ' ').replace(/[\u2222\u2220\u00ba\u02da]/g, '\u00b0');
  const tidy = t => straight(t).replace(/\s+/g, ' ').trim();
  const normLabel = t => straight(t).toLowerCase().replace(/[^a-z0-9#/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  /* label words → box. Tested against the whole label, in this order */
  const LABELS = [
    [/^(scene|sc|scn)( ?(no|num|number|#))?$/, 'Scene'], [/^(shot|setup|slate|shot (no|number|#|id|name)|vfx (id|shot))$/, 'Shot'],
    [/^(takes?|tk|take (no|number|#))$/, 'Take'], [/^(clips?|clip (no|number|#|name)|file ?name)$/, 'Clip'], [/^(tc|time ?code|time|tc in|start tc)$/, 'TC'],
    [/^(cam(era)? )?(roll|card|mag|reel)( ?(no|number|#|name))?$/, 'Camera roll'],
    [/^(episode|ep)$/, 'Episode'], [/^(shoot(ing)? )?day( ?(no|number|#))?$/, 'Shoot day'], [/^(shoot(ing)? )?date$/, 'Date'],
    [/^(location|loc|set|int ?\/? ?ext|place)$/, 'Location'], [/^(shot )?(desc(ription)?|action|description action)$/, 'Shot description'],
    [/^(lens type|lens (set|series|make|brand)|glass)$/, 'Lens type'], [/^(lens(es)?|focal( length)?|lens mm|mm|focal length mm)$/, 'Lens'],
    [/^(t ?stop|f ?stop|stop|iris|aperture|t\/?stop|exposure)$/, 'T-stop'], [/^(filters?|filtration|nd|nds)$/, 'Filters'],
    [/^(iso|asa|ei|iso ?\/? ?ei|asa rated|asa rating|rated|gain)$/, 'ISO'], [/^(wb|white ?balance|colou?r temp(erature)?|temp|kelvin|cct|wb ?\/? ?k)$/, 'WB'],
    [/^(fps|frame ?rate|speed|base|project fps|sensor fps)$/, 'FPS'], [/^(shutter( (angle|speed))?|angle)$/, 'Shutter'],
    [/^(cam(era)?|lens)? ?(height|hgt|ht)$/, 'Height'], [/^(cam(era)? )?(tilt|pitch)( ?(degrees?|angle|direction|deg))?$/, 'Tilt'],
    [/^(ds|d[a-z]{1,8} (to |from )?(the )?(sub(j(ect)?)?|talent|actor)|sub(j(ect)?)? dist(ance)?|to subject)$/, 'Subject distance'],
    [/^(db|d[a-z]{1,8} (to |from )?(the )?(bkgd|bkg|bg|bkgnd|background|back)|(bkgd|bkg|bg|background) dist(ance)?)$/, 'Background distance'],
    [/^(focus|focus dist(ance)?)$/, 'Focus'],
    [/^(resolution|res|rec(ording)? (mode|format)|mode|codec|sensor( mode)?|format|camera (body|model|type|format)|body)$/, 'Resolution'],
    [/^(framing|framing for|frame ?lines?|aspect( ratio)?|ratio)$/, 'Framing'],
    [/^clean ?plates?$/, 'Clean plate'], [/^(colou?r )?(chart|checker)s?$|^macbeth$/, 'Color chart'], [/^(hdri?s?|360|hdri? ?\/? ?360)$/, 'HDRI'],
    [/^(elements?|element passes|passes)$/, 'Element passes'], [/^(scans?|lidar|photogrammetry|scan photogrammetry)$/, 'Scan'], [/^(ref(erence)?s?|ref(erence)? (stills|photos|video)|witness cam)$/, 'Ref stills'],
    [/^(notes?|vfx notes?|comments?|remarks?|intent|issues)$/, 'notes']
  ];
  const labelKey = (label, learned) => { const n = normLabel(label); if (!n || n.length > 32) return null; if (learned && n in learned) return learned[n]; for (const [re, k] of LABELS) if (re.test(n)) return k; return null; };
  const CAM_KEYS = new Set(['Camera roll','Lens','Lens type','T-stop','Filters','ISO','WB','FPS','Shutter','Height','Tilt','Subject distance','Background distance']);
  const MULTI = new Set(['Shot description','notes','Clean plate','Color chart','HDRI','Element passes','Scan','Ref stills','Resolution']); /* can be built from several pieces */
  const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  const date = t => {
    t = tidy(t); let m;
    if ((m = t.match(/\b(20\d\d)\s?[-_/.]\s?(\d{1,2})\s?[-_/.]\s?(\d{1,2})\b/)) || (m = t.match(/(20\d\d)_(\d{1,2})_(\d{1,2})/))) return {m, v:normDate(m[2] + '/' + m[3] + '/' + m[1])};
    if ((m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)\b/))) { const v = normDate(m[0]); return /^\d\d\/\d\d\/\d\d$/.test(v) ? {m, v} : null; }
    const mon = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
    if ((m = t.match(new RegExp('\\b' + mon + '\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d\\d)\\b', 'i')))) return {m, v:normDate((MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)) + 1) + '/' + m[2] + '/' + m[3])};
    if ((m = t.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + mon + ',?\\s+(20\\d\\d)\\b', 'i')))) return {m, v:normDate((MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)) + 1) + '/' + m[1] + '/' + m[3])};
    return null;
  };
  /* write a value the way the app does: "2 1/2" stays, "180 deg" → 180°, "24fps" → 24, "T2.8" → 2.8 */
  function clean(k, v) {
    v = tidy(v).replace(/^[\s:=–—-]+|[\s,;]+$/g, ''); if (!v) return ''; if (/^n\/?a$/i.test(v)) return 'n/a'; let m;
    if (k === 'FPS') return (m = v.match(/^(\d+(?:\.\d+)?)\s*(?:fps|frames.*)?$/i)) ? m[1] : v;
    if (k === 'ISO') return (m = v.match(/^(?:iso|asa|ei)?\s*(\d{2,5})\s*(?:iso|asa|ei)?$/i)) ? m[1] : v;
    if (k === 'WB') return (m = v.match(/^(\d{4,5})\s*°?\s*k?$/i)) ? m[1] + 'K' : v;
    if (k === 'T-stop') return v.replace(/^(?:t|f)\s*[-/]?\s*(?=[\d.])/i, '');
    if (k === 'Lens') return v.replace(/^(\d+(?:\.\d+)?)(?:\s*mm)?$/i, '$1mm').replace(/(\d)\s+mm\b/i, '$1mm');
    if (k === 'Shutter') return (m = v.match(/^(\d{2,3}(?:\.\d+)?)\s*(?:°|deg(?:rees?)?)?$/i)) ? m[1] + '°' : v;
    if (k === 'Tilt') return v.replace(/\s*deg(?:rees?)?\b\.?/i, '°').replace(/(\d)\s+°/, '$1°');
    if (k === 'Date') return date(v)?.v || normDate(v);
    if (k === 'Shoot day') return v.replace(/^day\s*#?\s*/i, '');
    return v;
  }
  const FILTER = /\b(?:no filters?|clear filter|nd\s?\.?\d+(?:\.\d+)?|ir\s?nd\s?\.?\d+(?:\.\d+)?|polari[sz]er|circular pola?|rota ?pola?|pola\b|cpl|(?:1\/[248]|[½¼⅛])?\s*(?:black |white |warm )?(?:pro-?mist|bpm|wpm|glimmer ?glass|hollywood black magic|satin|soft ?fx|diffusion)(?:\s*(?:1\/[248]|[½¼⅛]))?|tiffen \w+|diopter[^,]*)/gi;
  const BODY = /\b(?:sony|venice|burano|fx\s?\d+|arri|alexa|amira|arricam|arriflex|red (?:komodo|v-?raptor|monstro|helium|gemini|dragon|epic|ranger)|komodo|v-?raptor|monstro|helium|gemini|canon (?:c\d+|r\d|eos)|blackmagic|bmpcc|ursa|pyxis|phantom|ronin ?4d|inspire \d|go ?pro|panavision|millennium dxl|dxl2?)\b/i;
  /* one shot heading: "Scene 12 C - Clean plate", "Sc. 12A Take 3", "SCENE: V12A". Without the word Scene it needs help from headStyle() */
  const HEAD = /^\s*(?:scene|sc)\b\.?\s*[:#-]?\s*([a-z]{0,3}-?\d+[a-z]{0,4}(?:[./-]\d+[a-z]?)?(?:\s+[a-z]{1,2}(?=\s*(?:$|[-–—:,(/]|\s(?:take|tk|clean|shot|slate|plate|roll|cam|clip)\b)))?)(?=$|[\s:,(–—-])(.*)$/i;
  const HEAD2 = /^\s*(?:shot|slate|setup)\b\.?\s*[:#-]?\s*([a-z]{0,4}[-_]?\d+[a-z0-9_-]*)(.*)$/i;
  const HEAD3 = /^\s*(\d{1,3}[a-z]{0,3}(?:pt)?)\s*(?:$|[-–—:]\s+(.*)$)/i;
  const BREAK = /^\s*(?:[-–—_=*]\s*){1,}$/;
  function headStyle(lines) {
    const n = re => lines.filter(l => re.test(straight(l.t))).length;
    return n(HEAD) ? HEAD : n(HEAD2) ? HEAD2 : n(HEAD3) > 1 ? HEAD3 : null;
  }
  /* cut the text up. The part before the first heading (title, day, date) goes for every shot */
  function split(lines) {
    const style = headStyle(lines), blocks = [{all:true, lines:[]}];
    if (style) for (const l of lines) { if (BREAK.test(l.t)) continue; if (style.test(straight(l.t)) && !l.tail) blocks.push({lines:[l]}); else blocks[blocks.length - 1].lines.push(l); }
    else if (lines.some(l => BREAK.test(l.t))) { blocks.push({lines:[]}); for (const l of lines) { if (BREAK.test(l.t)) { if (blocks[blocks.length - 1].lines.length) blocks.push({lines:[]}); } else blocks[blocks.length - 1].lines.push(l); } }
    else blocks.push({lines:lines.filter(l => !BREAK.test(l.t))});
    return blocks.filter(b => b.all || b.lines.length);
  }
  /* put together lines that were only cut by the page edge or an open bracket */
  function join(lines) {
    const out = [];
    for (const l of lines) {
      const p = out[out.length - 1], open = p && (p.t.match(/\(/g) || []).length > (p.t.match(/\)/g) || []).length && /\)/.test(l.t) && l.t.indexOf(')') < 40;
      if (p && !BREAK.test(l.t) && (l.wrap || open)) { p.t = p.t.trimEnd() + ' ' + l.t.trimStart(); p.ids.push(l.id); } else out.push({id:l.id, ids:[l.id], t:l.t});
    }
    return out;
  }
  /* read one block. Returns {vals:{key:{v, by}}, spans:[{l, s, e, k}], cams, camNames, rows} */
  function read(block, learned, base) {
    const vals = {}, spans = [], rows = [], names = []; let cam = 0, cams = 1, inTakes = false, settings = false;
    const key = k => CAM_KEYS.has(k) ? CAMS[cam][1] + k : k;
    const mark = (l, s, e, k) => { spans.push({l:l.id, s, e, k}); };
    const put = (l, s, e, k, v, sep) => { /* false when the box already has something else: the text stays left over */
      const K = key(k); v = clean(k, v); if (!v) { mark(l, s, e, ''); return true; }
      if (vals[K]) { if (vals[K].v === v) { mark(l, s, e, K); return true; } if (!MULTI.has(k)) return false; vals[K].v += (sep ?? (k === 'Resolution' ? ' ' : '\n')) + v; }
      else vals[K] = {v, by:'guess'};
      mark(l, s, e, K); return true;
    };
    const row = (l, s, e, r) => {
      const f = r.take && rows.find(x => x.take === r.take && !r.clips); if (f) f.note = [f.note, r.note].filter(Boolean).join(' · '); else rows.push(r);
      mark(l, s, e, 'takes');
    };
    const camAt = L => { const i = LETTERS.indexOf(L.toUpperCase()); if (i < 0 || i > 11) return; cam = i; cams = Math.max(cams, i + 1); };
    const lineRead = (l, from = 0) => {
      const raw = straight(l.t); if (l.off) return; let m, at = from, t = raw.slice(from); if (!t.trim()) return;
      const lead = t.match(/^[\s•●◦▪*·\-–—✓✔☐☑□]*/)[0].length; at += lead; t = t.slice(lead); const end = raw.length;
      /* "A cam", "Camera B:" switch to that camera */
      if ((m = t.match(/^(?:([a-l])[\s-]?cam(?:era)?\b|cam(?:era)?\s+([a-l])\b(?!\s*\d))\s*[:.–-]?\s*/i)) && !/^\s*(card|roll)/i.test(t.slice(m[0].length))) { camAt(m[1] || m[2]); mark(l, at, at + m[0].trimEnd().length, ''); return lineRead(l, at + m[0].length); }
      /* several "label: value" on one line */
      const parts = t.split(/(\s*[;|\t]\s*|,\s+(?=[a-z][a-z .#/]{0,22}[:=])|\s{3,}(?=\S[^:=]{0,22}[:=]))/i);
      if (parts.length > 2 && parts.filter((x, i) => !(i % 2) && /^[^:=]{1,28}[:=]/.test(x) && labelKey(x.split(/[:=]/)[0], learned)).length > 1) { let p = at; parts.forEach((x, i) => { if (!(i % 2)) piece(l, p, x); p += x.length; }); return; }
      const cols = t.split(/(\s{3,}|\t+)/); if (cols.length > 4) {
        const lab = x => { const w = x.split(/\s+/); for (let n = Math.min(3, w.length); n; n--) { const k = labelKey(w.slice(0, n).join(' '), learned); if (k) return [k, w.slice(0, n).join(' ').length]; } return null; };
        if (cols.filter((x, i) => !(i % 2) && lab(x)).length > 2) { let p = at; cols.forEach((x, i) => { if (!(i % 2) && x.trim()) { const r = lab(x), v = r && x.slice(r[1]).trim(); if (r && r[0] === 'Focus') { if (!vals[key('Subject distance')]) l.focus = [p, p + x.length, v]; } else if (r && !['Take', 'Clip', 'TC'].includes(r[0])) { if (CAM_KEYS.has(r[0])) settings = true; put(l, p, p + x.length, r[0], v); } } p += x.length; }); return; }
      }
      piece(l, at, t);
    };
    function piece(l, at, t) {
      let m; const end = at + t.length;
      /* takes and clips come first: "Take 2 was 90fps clean plate", "Clip 1 color chart, clip 2 talent clean, 3 with paper" */
      if ((m = t.match(/^(takes?|tk)\b\.?\s*[:#-]?\s*(\d{1,3}[a-z]?)\b\s*(?:was|is|=|[-–—:.])?\s*(.*)$/i)) && !/^series\b/i.test(m[3]) && !/^(,|&|and|to)\b/i.test(m[3])) { inTakes = 'Take'; row(l, at, end, {take:m[2], note:tidy(m[3])}); return; }
      if (inTakes === 'Take' && (m = t.match(/^(\d{1,2})\s+(?:was|is|=|[-–—:])\s*(.+)$/i))) { row(l, at, end, {take:m[1], note:tidy(m[2])}); return; }
      if (/^clips?\s*#?\d/i.test(t)) {
        let p = at; const bits = []; for (const x of t.split(/(,\s*(?=(?:clips?\s*)?\d{1,4}\s+[a-z]))/i)) { const q = bits[bits.length - 1]; if (q !== undefined && !/[a-z]/i.test(q.replace(/^[\s,]*(?:clips?)?/i, ''))) bits[bits.length - 1] += x; else bits.push(x); }
        for (const x of bits) {
          if ((m = x.match(/^[\s,]*(?:clips?\s*#?)?(\d{1,4}(?:\s*(?:,|&|and|-)\s*\d{1,4})*)\s*(?:was|is|=|[-–—:.])?\s*(.*)$/i))) row(l, p, p + x.length, {take:'', clips:{[cam]:tidy(m[1])}, note:tidy(m[2]).replace(/\.$/, '')});
          p += x.length;
        } inTakes = 'Clip'; return;
      }
      /* "label: value", "label = value", or a known label followed by a number */
      if ((m = t.match(/^([^:=]{1,32}?)\s*[:=]\s*(.*)$/)) || (m = t.match(/^([a-z][a-z./# ]{1,28}?)\s+(-?[\d.½⅓⅔¼¾].*|n\/?a)$/i))) {
        let k = labelKey(m[1], learned); const v = m[2]; const vs = at + t.length - v.length;
        if (k === 'Focus') { k = null; if (!vals[key('Subject distance')]) { l.focus = [at, end, v]; } }
        if (!/[:=]/.test(t.slice(m[1].length, m[1].length + 3)) && ['Shoot day','Scene','Shot','Episode','Date','Take','Clip'].includes(k)) k = null;
        if (k === '-') { mark(l, at, end, ''); return; }
        if (k === 'Take' && /^\d+[a-z]?\b/i.test(v)) { const n = v.match(/^(\d+[a-z]?)\s*[-–—,:]?\s*(.*)$/i); inTakes = 'Take'; row(l, at, end, {take:n[1], note:tidy(n[2])}); return; }
        if (k === 'Clip') { const last = rows[rows.length - 1]; if (last && !last.clips?.[cam]) { (last.clips = last.clips || {})[cam] = tidy(v); mark(l, at, end, 'takes'); } else row(l, at, end, {take:'', clips:{[cam]:tidy(v)}, note:''}); return; }
        if (k === 'TC') { const last = rows[rows.length - 1]; if (last && !last.tc && /\d/.test(v)) { last.tc = tidy(v); mark(l, at, end, 'takes'); return; } k = null; }
        if (k === 'Take') k = null;
        if (k === 'Lens') { settings = true; if (!v.trim()) { mark(l, at, end, ''); return; } mark(l, at, vs, ''); return look(l, vs, v, true); }
        if (k) {
          if (CAM_KEYS.has(k)) settings = true;
          const c = ['T-stop','ISO','FPS','Shutter','WB'].includes(k) ? v.search(/,\s+(?=\S)/) : -1; /* "Stop: T4, ISO 800": the rest of the line is read on its own */
          if (c > 0) { if (put(l, at, vs + c, k, v.slice(0, c))) { mark(l, vs + c, vs + c + 1, ''); return lineRead(l, vs + c + 1); } }
          else if (put(l, at, end, k, v)) return;
        }
      }
      look(l, at, t, false);
    }
    /* no label: look for things that can only be one thing */
    function look(l, at, t, lens) {
      let m, x = t, hit = false; const blank = (i, n) => { x = x.slice(0, i) + '\u0000'.repeat(n) + x.slice(i + n); };
      const take = (re, k, val, test) => { const m = x.match(re); if (!m || (test && !test(m))) return null; const v = val ? val(m) : m[1] ?? m[0]; if (put(l, at + m.index, at + m.index + m[0].length, k, v)) { blank(m.index, m[0].length); hit = true; return m; } return null; };
      if (!lens) {
        if ((m = t.match(/^(?:int|ext|i\/e|int\.?\/ext)\b\.?[\s./-]/i))) { if (put(l, at, at + t.length, 'Location', t)) return; }
        if (/\b(insta\s?360|hdri?s?|theta|360°? (?:photo|cam))\b/i.test(t)) return void put(l, at, at + t.length, 'HDRI', t);
        if (/^(?:colou?r|gr[ea]y)\s*(?:chart|checker|card|ball)|^macbeth|^chrome ball/i.test(t)) return void put(l, at, at + t.length, 'Color chart', t);
        if (/^clean\s*plates?\b/i.test(t) && settings) return void put(l, at, at + t.length, 'Clean plate', t.replace(/^clean\s*plates?\s*[-–—:]?\s*(?=\S)/i, ''));
        if (/\b(lidar|polycam|photogrammetry|matterport|scaniverse|3d scan)\b/i.test(t)) return void put(l, at, at + t.length, 'Scan', t);
        if (/\b(iphone|ref|reference|witness)\b.*\b(photo|still|pic|video|cam)s?\b/i.test(t)) return void put(l, at, at + t.length, 'Ref stills', t);
      }
      const d = date(x); if (d) { put(l, at + d.m.index, at + d.m.index + d.m[0].length, 'Date', d.v); blank(d.m.index, d.m[0].length); hit = true; }
      take(/\b(?:shoot(?:ing)?\s*)?day\s*#?\s*(\d{1,3})\b(?:\s*of\s*\d+)?/i, 'Shoot day'); take(/\bep(?:isode)?\.?\s*#?\s*(\d{2,4})\b/i, 'Episode');
      take(/\(?\s*fram(?:ing|ed|e)\s*(?:for|at)?\s*[:=]?\s*(\d(?:\.\d+)?\s*[:x]\s*\d(?:\.\d+)?)\s*\)?/i, 'Framing');
      const mm = take(/(?<![\d.])(\d{1,3}(?:\.\d)?(?:\s*-\s*\d{2,3})?)\s*mm\b(?!\s*(?:from|to|away|off|above|below|behind))/i, 'Lens', m => m[1].replace(/\s/g, '') + 'mm') || (lens && take(/^\s*(\d{1,3}(?:\.\d)?(?:\s*-\s*\d{2,3})?)\b/, 'Lens', m => m[1] + 'mm'));
      take(/\bt\s?-?\/?\s?(\d{1,2}(?:\.\d{1,2})?(?:\s?[½⅓⅔¼¾]|\s\d\/\d)?)(?=$|[\s,;)\u0000])/i, 'T-stop', null, m => /[./½⅓⅔¼¾]/.test(m[1]) || ['2','4','8','11','16','22'].includes(m[1])) || take(/\bf\s?\/?\s?(\d{1,2}(?:\.\d{1,2})?)(?=$|[\s,;)\u0000])/i, 'T-stop', null, m => /\./.test(m[1]) || /\//.test(m[0]));
      take(/\b(?:asa|iso|ei)\s*[:=]?\s*(\d{2,5})\b/i, 'ISO') || take(/(?<!\d)(\d{2,5})\s*(?:asa|iso|ei)\b/i, 'ISO');
      take(/(?<![\d.])([2-9]\d{3}|1\d{4})\s*°?\s*k\b/i, 'WB', m => m[1] + 'K');
      take(/(?<![\d.])(\d{1,4}(?:\.\d+)?)\s*fps\b/i, 'FPS') || take(/(?<![\d.])(23\.976|23\.98|29\.97|59\.94|47\.95)(?!\d)/, 'FPS');
      take(/\btilt(?:ed)?\s*[:=]?\s*(-?\d+(?:\.\d+)?\s*(?:°|deg(?:rees?)?)?\s*(?:up|down|[nsud]\b)?)/i, 'Tilt') || take(/(-?\d+(?:\.\d+)?\s*(?:°|deg(?:rees?)?)\s*(?:up|down))\b/i, 'Tilt');
      take(/(?<![\d.])(\d{2,3}(?:\.\d+)?)\s*(?:°|deg(?:rees?)?\b)/i, 'Shutter', null, m => +m[1] >= 11 && +m[1] <= 360) || take(/(?<![\d/])(1\/(?:24|25|48|50|60|96|100|120|250|500|1000|2000))(?!\d)/, 'Shutter', null, () => settings || /fps/i.test(t));
      { const fs = [...x.matchAll(FILTER)]; if (fs.length) { const a = fs[0].index, b = fs[fs.length - 1].index + fs[fs.length - 1][0].length; const v = x.slice(a, b).replace(/\u0000+/g, ' ').trim(); if (put(l, at + a, at + b, 'Filters', v)) { blank(a, b - a); hit = true; } } }
      if (!(settings || hit) || !vals[key('Camera roll')]) { const r = take(/\b(?:cam(?:era)?\.?|roll|card|mag)\s*#?\s*([a-z]{1,2}\d{2,4})\b/i, 'Camera roll', m => m[1].toUpperCase()) || take(/^\s*([a-l]\d{3}(?:c\d{3})?)\b/i, 'Camera roll', m => m[1].toUpperCase()); if (r) settings = true; }
      if (!lens && BODY.test(x)) { const a = x.search(/[^\s\u0000,;(]/), b = x.replace(/[\s\u0000,;)]+$/, '').length; const v = x.slice(a, b).replace(/\u0000+/g, ' ').replace(/(\d(?:\.\d)?)k\b/g, '$1K'); if (put(l, at + a, at + b, 'Resolution', v)) { x = ''; hit = settings = true; } }
      else { take(/(?<!\d)(\d{3,5}\s*[x×]\s*\d{3,5})(?!\d)/i, 'Resolution', m => m[1].replace(/\s/g, '')) ; if (hit) { const k4 = x.match(/(?<![\d.])(\d(?:\.\d)?)\s?k\b/i); if (k4) { const K = 'Resolution'; if (!vals[K]) take(/(?<![\d.])(\d(?:\.\d)?)\s?k\b/i, K, m => m[1] + 'K'); else if (new RegExp('\\b' + k4[1].replace('.', '\\.') + '\\s?k\\b', 'i').test(vals[K].v)) mark(l, at + k4.index, at + k4.index + k4[0].length, K), blank(k4.index, k4[0].length); } } }
      if ((mm || lens) && x) { /* what's left beside the focal length is the make: "65mm Zeiss SuperSpeed T1.3" */
        const a = x.match(/[a-z][a-z0-9' .\/+-]*[a-z0-9]/i); if (a && a[0].trim().split(/\s+/).length <= 5 && (lens || !/\b(on|with|for|from|at|and|the|is|was)\b/i.test(a[0]))) { if (put(l, at + a.index, at + a.index + a[0].length, 'Lens type', a[0])) blank(a.index, a[0].length); }
      }
      if (hit) { if (vals[key('Lens')] || vals[key('FPS')] || vals[key('ISO')] || vals[key('T-stop')]) settings = true; return; }
      /* plain words before the settings are what the shot is */
      if (!lens && !settings && !rows.length && !block.all && /[a-z]{2}/i.test(x) && !/^[^:=]{2,28}[:=]\s*[^a-z]*\d/i.test(t)) put(l, at, at + t.length, 'Shot description', t); /* "Sun gap: 14'" is a setting it doesn't know, not a description */
    }
    block.lines.forEach((l, i) => {
      if (l.off) return; const raw = straight(l.t); let m;
      if (!i && !block.all && (m = raw.match(HEAD) || raw.match(HEAD2) || raw.match(HEAD3))) {
        const isScene = !HEAD2.test(raw), rest = m[2] || '', cut = raw.length - rest.length; put(l, 0, cut, isScene ? 'Scene' : 'Shot', m[1]);
        let r = rest.match(/^\s*[,/]?\s*(?:shot|slate|setup)\s*[:#]?\s*([\w-]+)/i); let p = cut; if (r) { put(l, p, p + r[0].length, 'Shot', r[1]); p += r[0].length; }
        const more = raw.slice(p), tk = more.match(/^\s*[,/-]?\s*(?:take|tk)\s*[:#]?\s*(\d+)\b/i); if (tk) { row(l, p, p + tk[0].length, {take:tk[1], note:''}); p += tk[0].length; }
        const s = raw.slice(p).match(/^(\s*)([^-–—:]{2,24}?)\s+[-–—]\s+(.*)$/); /* "12A Clean Plate - Rover drives in" */
        if (s && s[2].trim() && !vals.Shot) { const v = tidy(s[2]); put(l, p, p + s[1].length + s[2].length, 'Shot', v.charAt(0) + v.slice(1).toLowerCase()); put(l, raw.length - s[3].length, raw.length, 'Shot description', s[3]); }
        else if (/[a-z0-9]/i.test(raw.slice(p))) { const d = raw.slice(p).match(/^[\s–—:,-]*/)[0].length; if (/^\s*[-–—:]/.test(raw.slice(p)) || !/\d+\s*(mm|fps|k\b|asa|iso)/i.test(raw.slice(p))) put(l, p + d, raw.length, 'Shot description', raw.slice(p + d)); else lineRead(l, p); }
        return;
      }
      lineRead(l);
    });
    /* focus distance stands in for subject distance only when that isn't there */
    if (!block.all) for (const l of block.lines) if (l.focus) { const [a, b, v] = l.focus; delete l.focus; if (!vals['Subject distance'] && !l.off) put(l, a, b, 'Subject distance', v); }
    if (block.all && !vals.Project) { /* the title on top is usually the show: "Moonbase VFX" */
      const l = block.lines.find(l => !l.off && !spans.some(s => s.l === l.id && s.s < 3) && /[a-z]{2}/i.test(l.t)); if (l) { const a = spans.filter(s => s.l === l.id).reduce((n, s) => Math.min(n, s.s), l.t.length), v = tidy(l.t.slice(0, a)).replace(/^(project|production|show|title)\s*[:–—-]?\s+/i, '').replace(/\b(on-?set|vfx|shot|camera|cam|notes?|reports?|log|day)\b/gi, ' ').replace(/^[\s:,–—-]+|[\s:,–—-]+$/g, '').replace(/\s+/g, ' '); if (v && v.length < 50) { vals.Project = {v, by:'guess'}; mark(l, 0, a, 'Project'); } }
    }
    return {vals, spans, rows, cams, names};
  }
  /* the pieces of a line that have no place yet */
  function left(line, spans) {
    if (line.off) return []; const t = line.t, on = new Uint8Array(t.length); for (const s of spans) if (s.l === line.id) on.fill(1, s.s, s.e);
    const out = []; let a = -1; for (let i = 0; i <= t.length; i++) { const free = i < t.length && !on[i]; if (free && a < 0) a = i; if (!free && a >= 0) { const x = t.slice(a, i); const n = x.replace(/[^a-z0-9]/gi, ''); if (n.length > 1 || /\d/.test(n)) { const s = x.match(/^[\s,;:.)(–—-]*/)[0].length, e = x.match(/[\s,;:(–—-]*$/)[0].length; if (x.length > s + e) out.push([a + s, i - e]); } a = -1; } }
    return out;
  }
  function guessKeys(text) { /* the likeliest boxes for some selected words */
    const l = {id:0, t:text}, r = read({lines:[l]}, null), out = [...new Set(r.spans.map(s => s.k).filter(k => k && k !== 'takes'))];
    const t = tidy(text); if (/^\d+$/.test(t)) out.push(...(+t <= 60 ? ['FPS','Shoot day','Lens'] : +t <= 360 ? ['Shutter','ISO','Lens'] : ['ISO','WB']));
    else if (/\d+\s*'(\s*\d+\s*")?|\d+\s*"/.test(t)) out.unshift('Subject distance','Height','Background distance');
    else if (/^\d+(\.\d+)$/.test(t)) out.push('T-stop','FPS'); else if (/^[a-z]\d{2,4}$/i.test(t)) out.unshift('Camera roll');
    return [...new Set([...out.filter(k => k !== 'Shot description'), 'Shot description', 'notes'])].slice(0, 5);
  }
  return {straight, tidy, normLabel, labelKey, LABELS, CAM_KEYS, MULTI, clean, date, split, join, read, left, guessKeys, BREAK};
})();

/* ---------- opening files ---------- */
const ConvFile = (() => {
  const toJpeg = (cv, q = .9) => new Promise(r => cv.toBlob(r, 'image/jpeg', q));
  /* PDF → lines in reading order (knowing which were only cut by the page edge) + the photos between them */
  async function pdf(buf, say) {
    const P = await pdfReader(), task = P.getDocument({data:new Uint8Array(buf), isEvalSupported:false, disableFontFace:true, useSystemFonts:false, verbosity:0}), doc = await task.promise;
    const lines = [], imgs = [], pages = []; let id = 1, chars = 0; const seen = new Map(), found = [];
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        say?.('Reading page ' + n + ' of ' + doc.numPages + '…');
        const page = await doc.getPage(n), view = page.view, tc = await page.getTextContent(), rows = [];
        const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({s:i.str, x:i.transform[4], y:i.transform[5], h:Math.hypot(i.transform[2], i.transform[3]) || 10, w:i.width}));
        for (const i of items) { const r = rows.find(r => Math.abs(r.y - i.y) < Math.max(2, Math.min(r.h, i.h) * .5)); if (r) { r.items.push(i); r.h = Math.max(r.h, i.h); } else rows.push({y:i.y, h:i.h, items:[i]}); }
        rows.sort((a, b) => b.y - a.y);
        const pl = rows.map(r => { r.items.sort((a, b) => a.x - b.x); let t = '', end = null; for (const i of r.items) { if (end != null && i.x - end > i.h * .16 && !/\s$/.test(t) && !/^\s/.test(i.s)) t += i.x - end > i.h * 2.5 ? '   ' : ' '; t += i.s; end = i.x + i.w; } return {t:t.trim(), x:r.items[0].x, r:end, y:r.y, h:r.h, page:n}; });
        /* photos: drawn at least 60 points wide, and not a paper texture that repeats */
        const ops = await page.getOperatorList(), stack = []; let m = [1,0,0,1,0,0]; const mul = (m, n) => [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]];
        for (let k = 0; k < ops.fnArray.length; k++) {
          const f = ops.fnArray[k], a = ops.argsArray[k];
          if (f === P.OPS.save) stack.push(m); else if (f === P.OPS.restore) m = stack.pop() || m; else if (f === P.OPS.transform) m = mul(m, a);
          else if (f === P.OPS.paintImageXObject) { const w = Math.hypot(m[0], m[1]), h = Math.hypot(m[2], m[3]); if (w > 60 && h > 60) { const o = {key:n + ':' + a[0], name:a[0], y:Math.max(m[5], m[5] + m[3]), x:m[4], w, h, iw:a[1], ih:a[2], page:n}; const sig = o.iw + 'x' + o.ih; if (!seen.has(sig)) seen.set(sig, []); seen.get(sig).push(o); if (!found.some(p => p.page === n && Math.abs(p.x - o.x) < 2 && Math.abs(p.y - o.y) < 2)) found.push(o); } }
        }
        const mine = found.filter(o => o.page === n && !(o.iw === o.ih && seen.get(o.iw + 'x' + o.ih).length > 3) && !(o.w * o.h > (view[2] - view[0]) * (view[3] - view[1]) * .85 && items.length > 5));
        pl.forEach(l => { l.id = id++; chars += l.t.length; });
        for (const o of mine) {
          const src = await new Promise(r => { try { (o.name.startsWith('g_') ? page.commonObjs : page.objs).get(o.name, r); } catch { r(null); } }); if (!src) continue;
          const k = Math.min(1, 2400 / Math.max(src.width, src.height)), cv = document.createElement('canvas'); cv.width = Math.round(src.width * k); cv.height = Math.round(src.height * k); const g = cv.getContext('2d');
          if (src.bitmap) g.drawImage(src.bitmap, 0, 0, cv.width, cv.height);
          else if (src.data) { const t = document.createElement('canvas'); t.width = src.width; t.height = src.height; const tg = t.getContext('2d'), px = tg.createImageData(src.width, src.height), n3 = src.data.length / (src.width * src.height); for (let i = 0, j = 0; i < px.data.length; i += 4, j += n3) { px.data[i] = src.data[j]; px.data[i + 1] = src.data[n3 > 1 ? j + 1 : j]; px.data[i + 2] = src.data[n3 > 1 ? j + 2 : j]; px.data[i + 3] = 255; } tg.putImageData(px, 0, 0); g.drawImage(t, 0, 0, cv.width, cv.height); } else continue;
          const before = pl.filter(l => l.y > o.y - 4), at = before.length ? before[before.length - 1].id : lines.length ? lines[lines.length - 1].id : pl[0]?.id || 0;
          imgs.push({id:'i' + n + '_' + imgs.length, after:at, blob:await toJpeg(cv)}); cv.width = 0;
        }
        lines.push(...pl); page.cleanup();
      }
      if (chars < 20) { /* a scan: nothing to read, so show the pages to type from */
        for (let n = 1; n <= Math.min(doc.numPages, 40); n++) { say?.('Drawing page ' + n + ' of ' + doc.numPages + '…'); const page = await doc.getPage(n), v0 = page.getViewport({scale:1}), vp = page.getViewport({scale:Math.min(2.2, 1600 / v0.width)}), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await page.render({canvasContext:cv.getContext('2d'), viewport:vp}).promise; pages.push(await toJpeg(cv, .82)); cv.width = 0; }
        return {pages, lines:[], imgs:[]};
      }
    } finally { task.destroy(); }
    /* a line that reaches the right edge, where the next word wouldn't have fitted, goes on below */
    const right = Math.max(...lines.map(l => l.r));
    lines.forEach((l, i) => { const p = lines[i - 1]; if (!p || BREAKS(l.t) || p.t.length < 24) return; const word = l.t.split(/\s/)[0], per = (p.r - p.x) / Math.max(1, p.t.length); const near = p.page === l.page ? p.y - l.y < p.h * 1.9 && p.y > l.y : /^[a-z]/.test(l.t); l.wrap = near && p.r + per * (word.length + 1) > right - per && Math.abs(l.x - p.x) < 30 && !/^\s*[•●◦▪*☐☑✓–—-]/.test(l.t); });
    return {lines:lines.map(({id, t, wrap}) => ({id, t, wrap:!!wrap})), imgs, pages};
  }
  const BREAKS = t => ConvRead.BREAK.test(t);
  function rtf(t) { /* the words of an RTF file */
    const skip = /^\\(?:\*|fonttbl|colortbl|stylesheet|info|pict|listtable|listoverridetable|expandedcolortbl|generator|header|footer)/; let out = '', i = 0; const st = [false];
    while (i < t.length) {
      const c = t[i]; if (c === '{') { st.push(st[st.length - 1] || skip.test(t.slice(i + 1, i + 26))); i++; continue; } if (c === '}') { st.pop(); i++; continue; }
      if (c === '\\') {
        let m = t.slice(i).match(/^\\'([0-9a-f]{2})/i); if (m) { if (!st[st.length - 1]) out += new TextDecoder('windows-1252').decode(new Uint8Array([parseInt(m[1], 16)])); i += 4; continue; }
        m = t.slice(i).match(/^\\u(-?\d+) ?(?:\\'[0-9a-f]{2}|\?)?/i); if (m) { if (!st[st.length - 1]) out += String.fromCharCode((+m[1] + 65536) % 65536); i += m[0].length; continue; }
        m = t.slice(i).match(/^\\([a-z]+)(-?\d+)? ?/i); if (m) { if (!st[st.length - 1]) out += /^(par|line|row|sect)$/.test(m[1]) ? '\n' : m[1] === 'tab' ? '\t' : m[1] === 'cell' ? '\t' : ''; i += m[0].length; continue; }
        if (t[i + 1] === '\n' || t[i + 1] === '\r') { if (!st[st.length - 1]) out += '\n'; i += 2; continue; }
        if (!st[st.length - 1]) out += t[i + 1] || ''; i += 2; continue;
      }
      if (c !== '\n' && c !== '\r' && !st[st.length - 1]) out += c; i++;
    }
    return out;
  }
  const text = t => ({lines:String(t).replace(/\r\n?/g, '\n').split('\n').map(x => x.replace(/\s+$/, '')).filter(x => x.trim()).map((t, i) => ({id:i + 1, t})), imgs:[], pages:[]});
  return {pdf, rtf, text};
})();

/* ---------- the converter screen ---------- */
const Conv = (() => {
  const box = byId('convert'); let D = null, sel = [], cur = 0, cam = 0, undoList = [], csv = null, draftT = 0, urls = {}, busy = false;
  const LEARN = 'vfx-conv-labels'; let learned = {}; try { learned = JSON.parse(localStorage.getItem(LEARN) || '{}') || {}; } catch {}
  const keepLearned = () => { try { localStorage.setItem(LEARN, JSON.stringify(learned)); } catch {} };
  const css = document.createElement('style'); css.textContent = `
#convert{max-width:1280px;margin:auto;background:var(--sheet);padding:18px 20px 120px;border-radius:10px;border:1px solid var(--card-edge);box-shadow:0 1px 2px rgba(10,30,60,.06),0 12px 32px -14px rgba(10,30,60,.28)}
.cvtop{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}.cvstart h1{font-weight:700}#cvMsg:empty{display:none}#cvMsg{font:600 15px/1.45 var(--sans);margin:0}body.cvsel .cvtoast{bottom:auto;top:14px}.cvtop h1{margin:0;font-weight:700;font-size:22px;flex:1 1 200px;min-width:0;overflow-wrap:anywhere}.cvtop small{display:block;font:500 13px var(--sans);color:var(--muted)}
#convert button{min-height:40px}#convert p{max-width:70ch}
.cvstart{display:grid;gap:18px;max-width:640px}.cvstart textarea{width:100%;min-height:150px;font:16px/1.4 var(--sans);padding:10px 12px;border:1.5px solid var(--line);border-radius:7px;background:var(--field);color:var(--fg);box-sizing:border-box}
.cvstart .restore{align-self:start;justify-self:start;min-height:46px;padding:0 18px;font-weight:700;background:var(--btn,var(--accent));color:var(--btn-ink,#fff);border-color:transparent}
.cvhow{margin:0;padding-left:20px;font:15px/1.55 var(--sans)}.cvdraft{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 14px;border:1.5px solid var(--hl-line);border-radius:8px;background:var(--hl-soft)}.cvdraft span{flex:1 1 200px}
.cvtabs{display:flex;gap:6px;overflow-x:auto;padding:2px 2px 10px;margin:0 -2px;-webkit-overflow-scrolling:touch}
.cvtabs button{flex:none;display:flex;align-items:center;gap:7px;min-height:42px!important;padding:0 13px;border:1.5px solid var(--line);border-radius:8px;background:var(--sheet);color:var(--fg);font:600 14px var(--sans);white-space:nowrap}
.cvtabs button[aria-pressed=true]{background:var(--hl);border-color:var(--hl-line);color:var(--hl-ink)}
.cvtabs i{font:700 11px var(--sans);min-width:18px;padding:2px 5px;border-radius:9px;background:var(--field);color:var(--muted);text-align:center;box-sizing:border-box}.cvtabs button[aria-pressed=true] i{background:rgba(255,255,255,.55);color:var(--hl-ink)}
.cvcols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:18px;align-items:start}
.cvsrc{position:sticky;top:8px;max-height:calc(100dvh - 130px);overflow:auto;border:1.5px solid var(--line);border-radius:9px;background:var(--field);padding:8px 4px 8px 0;-webkit-overflow-scrolling:touch}
.cvl{display:flex;align-items:flex-start;gap:2px;padding:1px 6px 1px 0;border-radius:6px}.cvl .cvh{flex:none;width:34px;min-height:32px!important;padding:0;border:0;background:none;color:var(--muted);font:700 15px/1 var(--sans);opacity:.6;touch-action:manipulation}
.cvl p{margin:0;flex:1 1 auto;max-width:none!important;font:16px/1.75 var(--sans);min-width:0;overflow-wrap:anywhere;touch-action:pan-y}
.cvl .w{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;padding:3px 0;cursor:pointer;border-radius:3px;white-space:pre-wrap}
.cvl .w.g{background:color-mix(in srgb,var(--accent) 15%,transparent)}.cvl .w.k{background:color-mix(in srgb,var(--hl) 42%,transparent)}.cvl .w.f{text-decoration:underline dotted 2px;text-decoration-color:var(--warn);text-underline-offset:4px}
.cvl .w.s{background:var(--fg)!important;color:var(--sheet)!important;text-decoration:none}.cvl.off p{opacity:.45;text-decoration:line-through}
.cvimg{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;padding:8px 10px}.cvimg figure{margin:0;position:relative}.cvimg img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px;display:block}.cvimg .off img{opacity:.25}.cvimg div{display:flex;gap:4px;margin-top:4px}.cvimg button{flex:1;min-height:34px!important;padding:0 4px;font-size:13px}
.cvpage{width:100%;display:block;margin-bottom:8px;cursor:zoom-in}.cvpage.big{width:230%;max-width:none;cursor:zoom-out}
.cvkey{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 8px;font:500 13px/1.5 var(--sans);color:var(--muted);max-width:none!important}.cvkey b{font-weight:600;padding:1px 5px;border-radius:4px;color:var(--fg)}
.cvdst h3{margin:18px 0 6px;font:700 13px var(--sans);text-transform:uppercase;letter-spacing:.06em;color:var(--accent)}.cvdst h3:first-child{margin-top:0}
.cvg{align-items:start;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.cvb{position:relative;display:block;min-width:0}.cvb.wide{grid-column:1/-1}
.cvb span{display:block;font:600 12.5px var(--sans);color:var(--muted);margin-bottom:2px}.cvb textarea{display:block;width:100%;box-sizing:border-box;min-height:42px;padding:9px 10px;border:1.5px solid var(--line);border-radius:6px;background:var(--field);color:var(--fg);font:16px/1.35 var(--sans);resize:none;overflow:hidden}
.cvb textarea:focus{outline:none;border-color:var(--hl-line);box-shadow:0 0 0 3px color-mix(in srgb,var(--hl) 30%,transparent)}
.cvb.guess textarea{font-style:italic;color:var(--accent);padding-right:44px;border-color:color-mix(in srgb,var(--accent) 45%,var(--line))}.cvb .ok{position:absolute;right:3px;bottom:3px;width:38px;min-height:36px!important;padding:0;border:0;border-radius:5px;background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent);font:700 17px var(--sans)}
body.cvsel .cvb textarea{border-style:dashed;border-color:var(--hl-line);cursor:copy}.cvb.flash textarea{animation:cvflash 1s}@keyframes cvflash{0%{background:var(--hl)}}
.cvtk{display:grid;grid-template-columns:56px 74px minmax(0,1fr) 40px;gap:6px;margin-bottom:6px}.cvtk input{min-width:0;box-sizing:border-box;width:100%;min-height:42px;padding:0 8px;border:1.5px solid var(--line);border-radius:6px;background:var(--field);color:var(--fg);font:16px var(--sans)}.cvtk button{padding:0;border:0;background:none;color:var(--muted);font-size:20px}.cvtk.h{margin-bottom:2px;font:600 12.5px var(--sans);color:var(--muted)}
.cvleft{margin:6px 0 0;padding:9px 12px;border-left:3px solid var(--warn);background:var(--field);border-radius:0 6px 6px 0;font:14px/1.5 var(--sans);max-width:none!important;white-space:pre-wrap;overflow-wrap:anywhere}
.cvsum{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;font:600 14px var(--sans)}.cvsum span{flex:1 1 160px}
.cvact{position:fixed;z-index:62;left:50%;bottom:calc(12px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);width:min(780px,calc(100vw - 20px));box-sizing:border-box;padding:10px 12px;border-radius:12px;border:2px solid var(--hl-line);background:var(--sheet);color:var(--fg);box-shadow:0 16px 40px -8px rgba(4,12,30,.55)}
.cvact[hidden]{display:none}.cvact q{display:block;font:600 15px/1.35 var(--sans);margin-bottom:8px;max-height:2.8em;overflow:hidden;padding-right:40px}.cvact div{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}.cvact div+div{margin-top:6px}.cvact button{flex:none;min-height:40px;padding:0 13px;white-space:nowrap}.cvact .to{background:var(--hl);color:var(--hl-ink);border:1.5px solid var(--hl-line);font-weight:700}.cvact .x{position:absolute;right:4px;top:4px;width:40px;padding:0;border:0;background:none;font-size:22px;color:var(--muted)}
.cvtoast{position:fixed;z-index:63;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);max-width:min(92vw,560px);width:max-content;padding:11px 16px;border-radius:8px;background:rgba(11,26,52,.95);color:#fff;font:600 14px/1.35 var(--sans);pointer-events:none;opacity:0;transition:opacity .25s}.cvtoast.on{opacity:1}
.cvask{position:fixed;inset:0;z-index:64;display:grid;place-items:center;padding:16px;background:rgba(4,12,30,.5)}.cvask>div{width:min(460px,100%);box-sizing:border-box;max-height:88vh;overflow:auto;padding:20px;border-radius:12px;background:var(--sheet);border:2px solid var(--hl-line)}.cvask h2{margin:0 0 10px;font-size:20px}.cvask label{display:block;font:600 14px var(--sans);margin:12px 0}.cvask :is(select,input){display:block;width:100%;box-sizing:border-box;margin-top:5px;min-height:44px;padding:0 10px;font:16px var(--sans);border:1.5px solid var(--line);border-radius:7px;background:var(--field);color:var(--fg)}.cvask ul{margin:0;padding-left:18px;font:15px/1.6 var(--sans)}.cvask .go{display:flex;gap:10px;margin-top:16px}
.cvmap{display:grid;gap:8px;max-width:760px;margin:14px 0}.cvmap>div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:center;padding:9px 12px;border:1.5px solid var(--line);border-radius:8px}.cvmap b{display:block;font:700 15px var(--sans);overflow-wrap:anywhere}.cvmap small{display:block;color:var(--muted);font:500 13px/1.35 var(--sans);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cvmap select{width:100%;min-height:44px;font:16px var(--sans);border:1.5px solid var(--line);border-radius:7px;background:var(--field);color:var(--fg);padding:0 8px}.cvmap .set select{border-color:var(--hl-line);background:var(--hl-soft)}
@media (max-width:760px){.cvtop h1{order:5;flex-basis:100%;font-size:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cvtop [data-a=undo]{margin-left:auto}#convert{padding:14px 12px 170px}.cvcols{grid-template-columns:minmax(0,1fr);gap:12px}.cvsrc{top:0;max-height:42dvh;z-index:5;box-shadow:0 8px 18px -10px rgba(4,12,30,.5)}.cvg{grid-template-columns:repeat(2,minmax(0,1fr))}.cvtk{grid-template-columns:48px 62px minmax(0,1fr) 34px}}
body.view-convert .undogroup{display:none!important}body.view-convert .toolbar{display:none}`; document.head.append(css);
  const act = document.createElement('div'); act.className = 'cvact'; act.hidden = true; const toast = document.createElement('div'); toast.className = 'cvtoast'; toast.setAttribute('role', 'status'); document.body.append(act, toast); let toastT = 0;
  const say = t => { toast.textContent = t; toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('on'), 3400); };
  const nm = {'Shot description':'Description', 'notes':'Notes', 'Camera roll':'Camera / roll', 'Lens':'Lens / focal length', 'ISO':'ISO / EI', 'WB':'WB / K', 'Tilt':'Tilt / direction', 'Resolution':'Resolution / mode', 'HDRI':'HDRI / 360°', 'Scan':'Scan / photogrammetry', 'Ref stills':'Ref stills / video'}, base = k => CAMS.reduce((b, [, p]) => p && k.startsWith(p) && ConvRead.CAM_KEYS.has(k.slice(p.length)) ? k.slice(p.length) : b, k), name = k => { const b = base(k); return (b !== k ? k[0] + ' cam ' : '') + (nm[b] || b); };
  const url = i => urls[i.id] || (urls[i.id] = URL.createObjectURL(i.blob));

  /* ---- the document: blocks of lines + what the user did (ops). Everything else is worked out again each time, so a learned label reaches every shot ---- */
  function work(b) {
    const r = b.csv ? {vals:{}, spans:[], rows:[], cams:1} : ConvRead.read(b, learned); b.vals = r.vals; b.spans = r.spans; b.rows = r.rows; b.cams = r.cams;
    const len = id => (b.lines.find(l => l.id === id)?.t || '').length;
    for (const o of b.ops || []) {
      if (o.t === 'put') {
        const ls = (o.at || []).filter(a => len(a.l)); if (o.at?.length && !ls.length) continue;
        for (const a of ls) { const hit = b.spans.filter(s => s.l === a.l && s.s < a.e && s.e > a.s); b.spans = b.spans.filter(s => !hit.includes(s)).concat(hit.flatMap(s => [s.s < a.s && {...s, e:a.s}, s.e > a.e && {...s, s:a.e}].filter(Boolean)));
          for (const k of new Set(hit.map(s => s.k))) if (k && k !== 'takes' && k !== o.k && !b.spans.some(s => s.k === k) && b.vals[k]?.by === 'guess') delete b.vals[k];
          b.spans.push({l:a.l, s:a.s, e:a.e, k:o.k, hand:1}); }
        const old = b.vals[o.k]; b.vals[o.k] = {v:o.add && old && old.v !== o.v && !old.v.split('\n').includes(o.v) ? old.v + '\n' + o.v : o.v, by:'hand'};
      } else if (o.t === 'set') { if (o.v) b.vals[o.k] = {v:o.v, by:'hand'}; else { delete b.vals[o.k]; b.spans = b.spans.filter(s => s.k !== o.k); } }
      else if (o.t === 'ok') { for (const k of o.k ? [o.k] : Object.keys(b.vals)) if (b.vals[k]) b.vals[k].by = 'hand'; }
      else if (o.t === 'rows') b.rows = o.rows.map(r => ({...r, clips:{...r.clips}}));
      else if (o.t === 'cams') b.cams = Math.max(b.cams, o.n);
    }
    b.left = b.csv ? b.csvLeft || [] : b.lines.flatMap(l => ConvRead.left(l, b.spans).map(([a, z]) => l.t.slice(a, z)));
    return b;
  }
  const all = () => D.blocks.forEach(work), shotsIn = () => D.blocks.filter(b => !b.all), B = () => D.blocks[cur];
  const inherit = k => !B().all && D.blocks[0]?.all ? D.blocks[0].vals[k] : null;
  const title = (b, i) => b.all ? 'Every shot' : [b.vals.Scene?.v, b.vals.Shot?.v].filter(Boolean).join(' ') || 'Shot ' + (D.blocks.slice(0, i + 1).filter(x => !x.all).length);
  const photosOf = b => D.imgs.filter(i => i.block === b.id);
  function snap() { undoList.push(JSON.stringify({cur, l:learned, b:D.blocks.map(({id, all, csv, csvLeft, lines, ops}) => ({id, all, csv, csvLeft, lines, ops})), p:D.imgs.map(i => [i.block, !!i.off])})); if (undoList.length > 80) undoList.shift(); }
  function back() { const u = undoList.pop(); if (!u) return; const s = JSON.parse(u); D.blocks = s.b; learned = s.l; keepLearned(); s.p.forEach(([b, o], i) => { D.imgs[i].block = b; D.imgs[i].off = o; }); cur = Math.min(s.cur, D.blocks.length - 1); sel = []; all(); draw(); draft(); }
  const op = o => { snap(); (B().ops = B().ops || []).push(o); work(B()); };
  const changed = () => { sel = []; draw(); draft(); };

  /* ---- keep the work if the app closes ---- */
  function draft() { clearTimeout(draftT); draftT = setTimeout(async () => { try { const d = await db; if (!D) return; d.transaction('state', 'readwrite').objectStore('state').put({name:D.name, pid:D.pid, cur, blocks:D.blocks.map(({id, all, csv, csvLeft, lines, ops}) => ({id, all, csv, csvLeft, lines, ops})), imgs:D.imgs, pages:D.pages, at:Date.now()}, 'convert'); } catch {} }, 500); }
  const getDraft = async () => { try { const d = await db; return await new Promise(r => { const q = d.transaction('state').objectStore('state').get('convert'); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); } catch { return null; } };
  const dropDraft = async () => { clearTimeout(draftT); try { const d = await db; d.transaction('state', 'readwrite').objectStore('state').delete('convert'); } catch {} };

  /* ---- start ---- */
  let from = 'projects', pid = null;
  function leave() { sel = []; toast.classList.remove('on'); act.hidden = true; document.body.classList.remove('cvsel'); if (from === 'settings' && project()) openSettings(); else showProjects(); }
  async function start(msg = '') {
    D = csv = null; sel = []; undoList = []; act.hidden = true; document.body.classList.remove('cvsel'); const d = await getDraft();
    box.innerHTML = '<div class="cvtop"><button type="button" data-a="leave">‹ ' + (from === 'settings' ? 'Project settings' : 'Projects') + '</button></div><div class="cvstart"><div><h1 style="margin:0 0 6px">Convert old notes</h1><p class="libnote">Turn notes from Apple Notes, a PDF, a text file or a spreadsheet into VFX Shot Notes. The app fills in what it recognises and you place the rest. Nothing leaves this ' + PLAT.dev + '.</p></div>' +
      (d?.blocks?.length ? '<div class="cvdraft"><span><b>' + esc(d.name) + '</b><br>Not finished yet, from ' + when(d.at) + '.</span><button type="button" class="primary" data-a="resume">Carry on</button><button type="button" data-a="forget">Discard</button></div>' : '') +
      '<span class="restore">Open a file<input type="file" id="cvFile" accept=".pdf,.txt,.md,.rtf,.csv,.tsv,application/pdf,text/plain,text/rtf,application/rtf,text/csv,image/*" aria-label="Open old notes"></span><p id="cvMsg" class="cvwarn" role="status">' + esc(msg) + '</p>' +
      '<div><label for="cvPaste" style="font:600 15px var(--sans)">Or paste the notes here</label><textarea id="cvPaste" placeholder="Scene 12A&#10;50mm T2.8 ND0.9…"></textarea><button type="button" data-a="paste" style="margin-top:8px">Use this text</button></div>' +
      '<div><b style="font:600 15px var(--sans)">What it can open</b><ul class="cvhow"><li><b>PDF, text or RTF</b> with typed notes. Photos in a PDF come along.</li><li><b>CSV</b> from any app or spreadsheet. In Excel, Numbers or Google Sheets, save or export as CSV.</li><li><b>Scans and photos of pages.</b> The app can’t read these, so you type while looking at them.</li></ul></div></div>';
    if (!document.body.classList.contains('view-convert')) setView('convert'); window.scrollTo(0, 0);
  }
  const msg = t => { const m = byId('cvMsg'); if (m) m.textContent = t; };
  function make(doc, file) {
    const lines = ConvRead.join(doc.lines); D = {name:file, pid, pages:doc.pages || [], imgs:doc.imgs || [], blocks:[]};
    const parts = lines.length ? ConvRead.split(lines) : [{all:true, lines:[]}, {lines:[]}]; let n = 0;
    D.blocks = parts.map(b => ({id:'b' + n++, all:!!b.all, lines:b.lines, ops:[]}));
    for (const i of D.imgs) { const at = D.blocks.find(b => b.lines.some(l => (l.ids || [l.id]).includes(i.after))); i.block = (at && !at.all ? at : D.blocks[1]).id; }
    all(); cur = 1; cam = 0; undoList = []; draw(); draft();
    const g = shotsIn(), filled = g.reduce((n, b) => n + Object.keys(b.vals).length, 0); if (lines.length) say('Found ' + g.length + (g.length === 1 ? ' shot' : ' shots') + ' and filled in ' + filled + ' boxes. Check them against the notes.');
  }
  async function open(f) {
    if (busy) return; busy = true; msg('Opening “' + f.name + '”…');
    try {
      if (/^image\//.test(f.type)) return make({pages:[f], lines:[], imgs:[]}, f.name);
      const buf = await f.arrayBuffer(), head = String.fromCharCode(...new Uint8Array(buf, 0, Math.min(8, buf.byteLength)));
      if (head.startsWith('%PDF')) {
        if (readPdf(buf)?.data?.app === 'vfx-shot-notes') return start('That PDF was saved from this app. Open a project, then Menu › Project settings › Import, and it comes in complete.');
        return make(await ConvFile.pdf(buf, msg), f.name);
      }
      if (head.startsWith('PK') || head.startsWith('\u00d0\u00cf')) return start('That’s an Excel, Word or Pages file. Save or export it as CSV, PDF or text first, then open that.');
      let t = new TextDecoder().decode(buf); if (t.includes('\uFFFD')) t = new TextDecoder(/\u0000/.test(t) ? 'utf-16le' : 'windows-1252').decode(buf); t = t.replace(/^\uFEFF/, '');
      if (head.startsWith('{\\rtf')) return make(ConvFile.text(ConvFile.rtf(t)), f.name);
      if (/^\s*[{[]/.test(t)) return start('That’s a data file, not notes. ZoeLog JSON goes in through Project settings › Import; a backup through Restore from backup.');
      if (/\.(csv|tsv)$/i.test(f.name) || f.type === 'text/csv') { const z = readZoe(t); if (z?.reports?.some(r => r.entries.length)) return start('That’s a ZoeLog CSV. Open a project, then Menu › Project settings › Import › ZoeLog CSV reads it directly.'); return table(t, f.name); }
      make(ConvFile.text(t), f.name);
    } catch (e) { console.error('Converter', e); start(e.offline ? 'The PDF reader isn’t on this device yet. Connect to the internet and try again.' : 'Could not read that file.'); }
    finally { busy = false; }
  }

  /* ---- CSV: match the columns once, then every row follows ---- */
  const EXTRA = [['Take', 'Take number'], ['Clip', 'Clip number'], ['TC', 'Take timecode'], ['TakeNote', 'Take notes'], ['Circled', 'Circled take'], ['Camera', 'Camera letter']];
  const OPTS = [['Shot', ['Scene','Shot','Date','Shoot day','Episode','Location','Shot description']], ['Takes', EXTRA.map(e => e[0])], ['Camera and lens', [...CAM_FIELDS.map(f => f[1]), 'Resolution', 'Framing']], ['References and notes', ['Clean plate','Color chart','HDRI','Element passes','Scan','Ref stills','notes']]];
  const colKey = h => { const n = ConvRead.normLabel(h); if (n in learned) return learned[n]; if (/^(cam(era)?|unit|cam(era)? (letter|id|name|index))$/.test(n)) return 'Camera'; if (/^(circled?|good( take)?|select(ed)?|hero|print)$/.test(n)) return 'Circled'; if (/^take (notes?|comments?|desc(ription)?|purpose)$/.test(n)) return 'TakeNote'; if (/^(project|production|show|title|name|id|camera (operator|assistant)|operator|dp|director)$/.test(n)) return n === 'id' ? '-' : ''; const k = ConvRead.labelKey(h); return k === 'Focus' ? 'Subject distance' : k || ''; };
  function table(t, file) {
    const first = t.split(/\r?\n/).slice(0, 5).join('\n'), d = [',', ';', '\t'].map(c => [first.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1];
    const rows = parseCsvRows(d === ',' ? t : t.split(/\r?\n/).map(l => { let q = false, o = ''; for (const c of l) { if (c === '"') q = !q; o += c === d && !q ? ',' : c === ',' && !q ? '\u0001' : c; } return o; }).join('\n')).map(r => r.map(c => c.replace(/\u0001/g, ',').trim()));
    let hi = 0, best = 0; rows.slice(0, 12).forEach((r, i) => { const n = r.filter(c => c && colKey(c)).length; if (n > best) { best = n; hi = i; } });
    if (rows.length < 2 || rows[hi].filter(Boolean).length < 2) return make(ConvFile.text(t), file);
    const head = rows[hi], body = rows.slice(hi + 1).filter(r => r.some(Boolean)), used = new Set();
    csv = {file, head, body, above:rows.slice(0, hi).map(r => r.filter(Boolean).join(' ')).filter(Boolean), map:head.map((h, c) => { if (!body.some(r => r[c])) return '-'; const k = colKey(h); if (k && k !== '-' && k !== 'notes' && used.has(k)) return ''; used.add(k); return k; })};
    if (!used.has('Take') && csv.map.includes('Clip') === false) csv.map = csv.map.map(k => k === 'TakeNote' ? 'notes' : k); drawCsv();
  }
  function drawCsv() {
    const {head, body, map, file} = csv, known = map.filter(k => k && k !== '-').length;
    box.innerHTML = '<div class="cvtop"><button type="button" data-a="start">‹ Back</button><h1>Match the columns<small>' + esc(file) + ' · ' + nOf(body.length, 'row') + '</small></h1></div><p class="libnote">The app matched ' + known + ' of ' + head.filter((h, c) => map[c] !== '-' || body.some(r => r[c])).length + ' columns by their headings. Check them and choose a box for the rest. It remembers your choices for the next file.</p><div class="cvmap">' +
      head.map((h, c) => { const ex = body.map(r => r[c]).filter(Boolean); if (!ex.length) return ''; return '<div class="' + (map[c] && map[c] !== '-' ? 'set' : '') + '"><span><b>' + esc(h || 'Column ' + (c + 1)) + '</b><small>' + esc([...new Set(ex)].slice(0, 4).join(' · ')) + '</small></span><select data-c="' + c + '" aria-label="Box for ' + esc(h) + '"><option value="">Add to the notes</option><option value="-"' + (map[c] === '-' ? ' selected' : '') + '>Leave out</option>' + OPTS.map(([g, ks]) => '<optgroup label="' + g + '">' + ks.map(k => '<option value="' + k + '"' + (map[c] === k ? ' selected' : '') + '>' + ((EXTRA.find(e => e[0] === k) || [])[1] || nm[k] || k) + '</option>').join('') + '</optgroup>').join('') + '</select></div>'; }).join('') +
      '</div><button type="button" class="primary" data-a="csvgo">Continue</button> <button type="button" data-a="csvtext">Read it as plain text instead</button>'; setView('convert');
  }
  function csvGo() {
    const {head, body, map, file, above} = csv, col = k => map.indexOf(k), at = (r, k) => col(k) < 0 ? '' : r[col(k)] || '', groups = new Map(); let id = 1;
    head.forEach((h, c) => { const n = ConvRead.normLabel(h); if (n && map[c] !== colKey(h)) learned[n] = map[c] || ''; }); keepLearned();
    const keyed = col('Scene') >= 0 || col('Shot') >= 0; let last = ['', '', ''];
    body.forEach((r, i) => { let k = [at(r, 'Scene'), at(r, 'Shot'), at(r, 'Date')]; if (keyed && !k[0] && !k[1]) k = last; last = k; const g = keyed ? k.map(zNorm).join('|') : 'row' + i; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); });
    const blocks = [{id:'b0', all:true, lines:above.map(t => ({id:id++, t})), ops:[]}];
    for (const rs of groups.values()) {
      const vals = {}, rows = [], cams = [], notes = [], lines = [];
      for (const r of rs) {
        const L = (at(r, 'Camera').match(/^(?:cam(?:era)?\s*)?([a-z])\b/i) || [])[1]?.toUpperCase() || (at(r, 'Camera roll').match(/^([A-L])\d/i) || [])[1]?.toUpperCase() || 'A'; let ci = LETTERS.indexOf(L); if (col('Camera') < 0) ci = 0; cams.push(ci); const differs = [];
        head.forEach((h, c) => { const v = r[c], k = map[c]; if (!v || k === '-' || EXTRA.some(e => e[0] === k)) return; lines.push(h + ': ' + v); if (!k) { const n = h + ': ' + v; if (!notes.includes(n)) notes.push(n); return; }
          const K = ConvRead.CAM_KEYS.has(k) ? CAMS[ci][1] + k : k, x = ConvRead.clean(k, v); if (!vals[K]) vals[K] = x; else if (zNorm(vals[K]) !== zNorm(x)) { if (k === 'notes' || ConvRead.MULTI.has(k)) { if (!vals[K].split('\n').includes(x)) vals[K] += '\n' + x; } else if (k === 'Camera roll') { if (!vals[K].split('/').includes(x)) vals[K] += '/' + x; } else differs.push((nm[k] || k).split(' /')[0] + ' ' + x); } });
        const T = at(r, 'Take'), C = at(r, 'Clip'); if (T || C || at(r, 'TakeNote') || at(r, 'Circled')) { let w = T && rows.find(x => x.take === T && !x.clips[ci]); if (!w) rows.push(w = {take:T, clips:{}, note:'', tc:at(r, 'TC')}); if (C) w.clips[ci] = C; w.note = [w.note, at(r, 'TakeNote'), ...differs].filter((x, i, a) => x && a.indexOf(x) === i).join(' · '); if (/^(y|yes|x|true|1|✓|✔|circled?|good|print|hero)/i.test(at(r, 'Circled'))) w.circled = true; }
        else if (differs.length) notes.push(...differs);
      }
      const ops = Object.entries(vals).map(([k, v]) => ({t:'set', k, v})); if (rows.length) ops.push({t:'rows', rows}); ops.push({t:'cams', n:Math.max(0, ...cams) + 1});
      blocks.push({id:'b' + blocks.length, csv:true, csvLeft:notes, lines:[...new Set(lines)].map(t => ({id:id++, t})), ops});
    }
    D = {name:file, pid, pages:[], imgs:[], blocks}; csv = null; all(); cur = 1; cam = 0; undoList = []; draw(); draft(); say(nOf(shotsIn().length, 'shot') + ' from ' + nOf(body.length, 'row') + '.');
  }

  /* ---- working screen ---- */
  function lineHtml(b, l) {
    const own = b.spans.filter(s => s.l === l.id), free = b.csv ? [] : ConvRead.left(l, b.spans); let out = '', i = 0;
    for (const w of l.t.match(/\s+|\S+/g) || []) { const e = i + w.length, sp = own.find(s => s.s < e && s.e > i), hand = sp && (sp.hand || b.vals[sp.k]?.by === 'hand'), f = !sp && free.some(([a, z]) => a < e && z > i), s = sel.some(x => x.l === l.id && x.s < e && x.e > i);
      out += '<span class="w' + (sp && (/\S/.test(w) || sp.s < i && sp.e > e) ? hand ? ' k' : ' g' : f && !l.off && /\S/.test(w) ? ' f' : '') + (s ? ' s' : '') + '" data-l="' + l.id + '" data-s="' + i + '" data-e="' + e + '">' + esc(w) + '</span>'; i = e; }
    return '<div class="cvl' + (l.off ? ' off' : '') + '"><button type="button" class="cvh" data-line="' + l.id + '" aria-label="Select this line">¶</button><p>' + out + '</p></div>';
  }
  function srcHtml(b) {
    return (D.pages.length ? D.pages.map((p, n) => '<img class="cvpage" src="' + url({id:'p' + n, blob:p}) + '" alt="Page ' + (n + 1) + '">').join('') : '') + b.lines.map(l => lineHtml(b, l)).join('') + (!b.lines.length && !D.pages.length ? '<p class="libnote" style="padding:4px 14px">' + (b.all ? 'There’s nothing above the first shot. Anything you type on the right goes on every shot.' : 'An empty shot. Fill in the boxes by hand.') + '</p>' : '') +
      (b.all ? '' : (ph => ph.length ? '<div class="cvimg">' + ph.map(i => '<figure class="' + (i.off ? 'off' : '') + '"><img src="' + url(i) + '" alt="Photo"><div>' + (cur > 1 ? '<button type="button" data-ph="' + i.id + '" data-to="-1" aria-label="Move the photo to the shot before">‹</button>' : '') + '<button type="button" data-ph="' + i.id + '" data-to="0">' + (i.off ? 'Use' : 'Skip') + '</button>' + (cur < D.blocks.length - 1 ? '<button type="button" data-ph="' + i.id + '" data-to="1" aria-label="Move the photo to the next shot">›</button>' : '') + '</div></figure>').join('') + '</div>' : '')(photosOf(b)));
  }
  const cell = (k, wide) => { const v = B().vals[k], h = !v && inherit(k), g = v?.by === 'guess'; return '<label class="cvb' + (wide ? ' wide' : '') + (g ? ' guess' : '') + '" data-k="' + esc(k) + '"><span>' + esc(nm[base(k)] || base(k)) + '</span><textarea rows="1" data-k="' + esc(k) + '"' + (h ? ' placeholder="' + esc(h.v) + '"' : '') + ' autocapitalize="sentences">' + esc(v?.v || '') + '</textarea>' + (g ? '<button type="button" class="ok" data-ok="' + esc(k) + '" aria-label="' + esc(name(k)) + ' is right">✓</button>' : '') + '</label>'; };
  function dstHtml(b) {
    const guesses = Object.values(b.vals).filter(v => v.by === 'guess').length, g = (t, inner) => '<h3>' + t + '</h3><div class="cvg">' + inner + '</div>';
    let h = '<div class="cvsum"><span>' + (guesses ? nOf(guesses, 'guess').replace('guesss', 'guesses') + ' to check' : b.all ? 'These go on every shot' : 'All checked') + '</span>' + (guesses ? '<button type="button" data-a="okall">✓ All correct</button>' : '') + '</div>';
    h += g(b.all ? 'For every shot' : 'Shot details', (b.all ? cell('Project') : cell('Scene') + cell('Shot')) + cell('Date') + cell('Shoot day') + cell('Episode') + cell('Location', true) + (b.all ? '' : cell('Shot description', true)));
    const tabs = '<div class="cvtabs">' + Array.from({length:b.cams}, (_, i) => '<button type="button" data-cam="' + i + '" aria-pressed="' + (cam === i) + '">' + LETTERS[i] + ' cam</button>').join('') + (b.cams < 12 ? '<button type="button" data-a="addcam">+ Camera</button>' : '') + '</div>';
    h += '<h3>Camera and lens</h3>' + tabs + '<div class="cvg">' + CAM_FIELDS.map(f => cell(CAMS[cam][1] + f[1])).join('') + cell('Resolution', true) + cell('Framing') + '</div>'; if (b.all) return h;
    h += '<h3>Takes and clips</h3>' + (b.rows.length ? '<div class="cvtk h"><span>Take</span><span>' + LETTERS[cam] + ' clip</span><span>Notes</span><span></span></div>' : '') + b.rows.map((r, i) => '<div class="cvtk" data-r="' + i + '"><input data-f="take" value="' + esc(r.take || '') + '" aria-label="Take"><input data-f="clip" value="' + esc(r.clips?.[cam] || '') + '" aria-label="Clip"><input data-f="note" value="' + esc(r.note || '') + '" aria-label="Take notes"><button type="button" data-a="rmrow" aria-label="Remove this row">×</button></div>').join('') + '<button type="button" data-a="addrow">+ Add take</button>';
    h += g('References', ['Clean plate','Color chart','HDRI','Element passes','Scan','Ref stills'].map(k => cell(k)).join('')) + '<h3>Notes</h3><div class="cvg">' + cell('notes', true) + '</div>' + (b.left.length ? '<p class="cvleft"><b>Left over. This goes at the end of the notes:</b>\n' + esc(b.left.join('\n')) + '</p>' : '');
    return h;
  }
  const grow = t => { t.style.height = '0'; t.style.height = Math.max(42, t.scrollHeight + 3) + 'px'; };
  function draw(keep) {
    if (!D) return; cur = Math.max(0, Math.min(cur, D.blocks.length - 1)); const b = B(); cam = Math.min(cam, b.cams - 1); const n = shotsIn().length, tabX = box.querySelector('.cvtabs')?.scrollLeft || 0, sy = keep !== false ? box.querySelector('.cvsrc')?.scrollTop || 0 : 0, y = scrollY;
    box.innerHTML = '<div class="cvtop"><button type="button" data-a="start">‹ Back</button><h1>' + esc(D.name) + '</h1><button type="button" data-a="undo"' + (undoList.length ? '' : ' disabled') + '>Undo</button><button type="button" class="primary" data-a="add">Add ' + nOf(n, 'shot') + '…</button></div>' +
      '<div class="cvtabs" id="cvShots">' + D.blocks.map((x, i) => { const q = x.all ? 0 : x.left.length; return '<button type="button" data-go="' + i + '" aria-pressed="' + (i === cur) + '">' + esc(title(x, i)) + (q ? '<i title="pieces left over">' + q + '</i>' : '') + '</button>'; }).join('') + '<button type="button" data-a="addshot">+ Shot</button></div>' +
      (b.lines.length && !b.csv ? '<p class="cvkey"><span><b class="w" style="background:color-mix(in srgb,var(--accent) 15%,transparent)">guessed</b></span><span><b style="background:color-mix(in srgb,var(--hl) 42%,transparent)">placed</b></span><span><b style="text-decoration:underline dotted 2px var(--warn);text-underline-offset:4px">left over</b></span><span>Tap or drag across words, then tap the box they belong in.</span></p>' : D.pages.length ? '<p class="cvkey">Tap the page to zoom in or out.</p>' : '') +
      '<div class="cvcols"><div class="cvsrc">' + srcHtml(b) + '</div><div class="cvdst">' + dstHtml(b) + '</div></div>';
    if (!document.body.classList.contains('view-convert')) setView('convert'); box.querySelectorAll('.cvb textarea').forEach(grow);
    const t = byId('cvShots'); t.scrollLeft = tabX; const on = t.querySelector('[aria-pressed=true]'); if (on && (on.offsetLeft < t.scrollLeft || on.offsetLeft + on.offsetWidth > t.scrollLeft + t.clientWidth)) t.scrollLeft = on.offsetLeft - 60;
    box.querySelector('.cvsrc').scrollTop = sy; window.scrollTo(0, keep === false ? Math.min(y, box.offsetTop) : y); bar();
  }
  const picked = () => { const ls = B().lines; return sel.map(x => { const l = ls.find(l => l.id === x.l); return l ? l.t.slice(x.s, x.e).trim() : ''; }).filter(Boolean); };
  function bar() {
    const p = D ? picked() : []; document.body.classList.toggle('cvsel', !!p.length); act.hidden = !p.length; if (!p.length) return; const b = B(), whole = sel.length === 1 && sel[0].whole, i = b.lines.findIndex(l => l.id === sel[0].l), l = b.lines[i], t = p.join(' ');
    const keys = ConvRead.guessKeys(t).filter(k => !b.all || !['Shot description','notes','Scene','Shot'].includes(k));
    act.innerHTML = '<button type="button" class="x" data-a="none" aria-label="Clear the selection">×</button><q>' + esc(t) + '</q><div>' + keys.map(k => '<button type="button" class="to" data-to="' + esc(k) + '">' + esc((nm[base(k)] || base(k))) + '</button>').join('') + (b.all ? '' : '<button type="button" data-to="Take">Take</button>') + '</div>' + (whole ? '<div>' + (i > 0 || b.all ? '<button type="button" data-a="split">New shot starts here</button>' : '') + (i === 0 && cur > 1 ? '<button type="button" data-a="join">Join with the shot before</button>' : '') + '<button type="button" data-a="off">' + (l.off ? 'Bring it back' : 'Leave this line out') + '</button></div>' : '');
  }
  const mark = () => { box.querySelectorAll('.cvl .w').forEach(w => w.classList.toggle('s', sel.some(x => x.l == w.dataset.l && x.s < +w.dataset.e && x.e > +w.dataset.s))); bar(); };

  /* put the selected words in a box. If a label stood in front ("Dist Sub= 7'4""), the app learns it and fills the other shots too */
  function assign(k) {
    const b = B(), ps = sel.map(x => ({...x, line:b.lines.find(l => l.id === x.l)})).filter(x => x.line); if (!ps.length) return;
    if (k === 'Take') { const t = picked().join(' '), m = t.match(/^(?:takes?|tk|clips?|#)?\s*#?(\d+[a-z]?)?\s*(?:was|is|[-–—:.=])?\s*(.*)$/i); const isClip = /^clip/i.test(t); snap(); (b.ops = b.ops || []).push({t:'put', k:'takes', v:t, at:ps.map(({l, s, e}) => ({l, s, e}))}, {t:'rows', rows:[...b.rows, isClip ? {take:'', clips:{[cam]:m[1] || ''}, note:m[2] || ''} : {take:m[1] || '', clips:{}, note:m[2] || ''}]}); work(b); delete b.vals.takes; return changed(); }
    const K = ConvRead.CAM_KEYS.has(k) ? CAMS[cam][1] + k : k, bk = base(k), multi = ConvRead.MULTI.has(bk); snap(); let taught = null; const vs = [];
    for (const x of ps) {
      let t = x.line.t.slice(x.s, x.e), s = x.s; const inside = t.match(/^\s*([a-z][a-z .#/]{1,28}?)\s*[:=]\s*(?=\S)/i), before = x.line.t.slice(0, x.s).match(/(?:^|[;|,\t]\s*|\s{3,})\s*([a-z][a-z .#/]{1,28}?)\s*[:=]?\s*$/i);
      if (inside && !multi) { taught = inside[1]; t = t.slice(inside[0].length); } else if (!inside && before && !multi) { taught = before[1]; s = x.s - before[0].replace(/^[;|,\t\s]*/, '').length; }
      vs.push(multi ? ConvRead.tidy(t) : ConvRead.clean(bk, t)); x.s = s;
    }
    b.ops = b.ops || []; b.ops.push({t:'put', k:K, v:vs.join(multi ? '\n' : ' '), add:multi && !!b.vals[K] && b.vals[K].by !== 'guess' || (multi && ['Shot description','notes'].includes(bk)), at:ps.map(({l, s, e}) => ({l, s, e}))});
    const n = taught && ConvRead.normLabel(taught), was = D.blocks.map(x => Object.keys(x.vals).length);
    if (n && n.length > 1 && ConvRead.labelKey(taught, learned) !== bk && !/^\d/.test(n)) { learned[n] = bk; keepLearned(); all(); const more = D.blocks.filter((x, i) => x !== b && Object.keys(x.vals).length > was[i]).length; say(more ? '“' + taught.trim() + '” is ' + (nm[bk] || bk) + ': filled in ' + nOf(more, 'more shot') + ' too.' : 'Got it: “' + taught.trim() + '” is ' + (nm[bk] || bk) + '.'); } else work(b);
    changed(); const c = box.querySelector('.cvb[data-k="' + CSS.escape(K) + '"]'); c?.classList.add('flash');
  }

  /* ---- add to a project ---- */
  function build(p) {
    const every = D.blocks.find(b => b.all)?.vals || {}, day = new Map();
    return shotsIn().map(b => {
      const s = emptyShot(), v = s.values, take = (src, only) => { for (const [k, x] of Object.entries(src)) if (k !== 'Project' && x.v && !v[k]) { v[k] = x.v; if (x.by === 'guess') s.carried[k] = true; } }; take(b.vals); take(every); if (!Object.keys(v).length && !b.rows.length && !b.left.length && !photosOf(b).some(i => !i.off)) return null;
      v.Project = p.name; if (b.left.length) v.notes = [v.notes, ...b.left.map(ConvRead.straight)].filter(Boolean).join('\n'); s.cams = Math.max(b.cams, 1);
      b.rows.filter(r => r.take || r.note || Object.values(r.clips || {}).some(Boolean)).slice(0, MAX_TAKES).forEach((r, i) => { const n = i + 1; if (r.take) v['Take ' + n] = r.take; for (const [c, x] of Object.entries(r.clips || {})) if (x) v[CAMS[c][1] + 'Roll / clip ' + n] = x; if (r.note) v['Purpose / settings / issues ' + n] = r.note; if (r.tc) v['TC ' + n] = 'tc' + String(r.tc).replace(/^tc\s*/i, ''); if (r.circled) v['Circled ' + n] = '✓'; });
      let x = 0; for (const i of photosOf(b)) if (!i.off) { s.photos[x < 4 ? PHOTO_NAMES[x] : 'Extra ' + (x - 3)] = i.blob; x++; }
      const m = (v.Date || '').match(/^(\d\d)\/(\d\d)\/(\d\d)$/); if (m) { const d = m[0], n = day.get(d) || 0; day.set(d, n + 1); s.created = new Date(2000 + +m[3], m[1] - 1, +m[2], 12, 0, n).getTime(); }
      return s;
    }).filter(Boolean);
  }
  function askAdd() {
    const n = shotsIn().length, guess = shotsIn().reduce((a, b) => a + Object.values(b.vals).filter(v => v.by === 'guess').length, 0) + Object.values(D.blocks[0]?.all ? D.blocks[0].vals : {}).filter(v => v.by === 'guess').length, left = shotsIn().filter(b => b.left.length).length, ph = D.imgs.filter(i => !i.off).length;
    const want = D.blocks[0]?.vals?.Project?.v || D.name.replace(/\.[^.]+$/, ''), open = lib.projects.filter(p => !p.locked), like = open.find(p => p.id === D.pid) || open.find(p => zNorm(p.name) === zNorm(want)); const w = document.createElement('div'); w.className = 'cvask';
    w.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Add the shots"><h2>Add ' + nOf(n, 'shot') + '</h2><ul>' + (ph ? '<li>' + nOf(ph, 'photo') + ' come along.</li>' : '') + (guess ? '<li>' + nOf(guess, 'guess').replace('guesss', 'guesses') + ' you haven’t checked will be in <i>blue italics</i>, so you can spot them later.</li>' : '<li>Everything is checked.</li>') + (left ? '<li>Left-over text goes at the end of the notes in ' + nOf(left, 'shot') + '.</li>' : '') + '</ul><label>Put them in<select id="cvTo">' + '<option value="__new"' + (like ? '' : ' selected') + '>New project…</option>' + open.map(p => '<option value="' + p.id + '"' + (p === like ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</select></label><label id="cvNewL"' + (like ? ' hidden' : '') + '>New project name<input id="cvNew" value="' + esc(want) + '"></label><div class="go"><button type="button" class="primary" id="cvYes">Add ' + nOf(n, 'shot') + '</button><button type="button" id="cvNo">Not yet</button></div></div>';
    document.body.append(w); byId('cvTo').onchange = e => { byId('cvNewL').hidden = e.target.value !== '__new'; }; byId('cvNo').onclick = () => w.remove(); w.addEventListener('click', e => { if (e.target === w) w.remove(); });
    byId('cvYes').onclick = () => {
      const to = byId('cvTo').value, nn = byId('cvNew').value.trim(); if (to === '__new' && !nn) { byId('cvNew').focus(); return; } w.remove(); act.hidden = true;
      pushUndo('adding converted notes'); const p = to === '__new' ? newProject(nn) : lib.projects.find(x => x.id === to); if (!p) return; const list = build(p); curProject = p.id; const plan = planShots(list, 'the old notes'); commitShots(plan); dropDraft(); const f = plan.fresh.length, m = plan.merged.filter(x => x.filled).length; D = null; document.body.classList.remove('cvsel'); box.innerHTML = ''; toast.classList.remove('on'); Object.values(urls).forEach(u => URL.revokeObjectURL(u)); urls = {}; openDir();
      sayDone([f && nOf(f, 'shot') + ' added', m && nOf(m, 'shot') + ' updated'].filter(Boolean).join(', ') || 'Nothing new', 'To “' + p.name + '”. Undo takes it back');
    };
  }

  /* ---- touches ---- */
  let press = null; const wordAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('#convert .w');
  box.addEventListener('pointerdown', e => {
    const w = e.target.closest('.w'); if (w && w.dataset.l) { press = {w, x:e.clientX, y:e.clientY, id:e.pointerId, far:false}; w.releasePointerCapture?.(e.pointerId); return; }
    const t = e.target.closest('.cvb'); if (t && sel.length && !e.target.closest('.ok')) { e.preventDefault(); press = {box:t.dataset.k, x:e.clientX, y:e.clientY, id:e.pointerId}; }
  });
  document.addEventListener('pointermove', e => { if (!press?.w || e.pointerId !== press.id) return; if (!press.far && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8) return; press.far = true; const w = wordAt(e.clientX, e.clientY); if (!w || w.dataset.l !== press.w.dataset.l) return; sel = [{l:+w.dataset.l, s:Math.min(+w.dataset.s, +press.w.dataset.s), e:Math.max(+w.dataset.e, +press.w.dataset.e)}]; mark(); });
  document.addEventListener('pointercancel', () => { press = null; });
  document.addEventListener('pointerup', e => {
    const p = press; press = null; if (!p || e.pointerId !== p.id || !D) return;
    if (p.box) { if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 12) { eat = Date.now(); assign(base(p.box)); } return; }
    if (p.far) return; const d = p.w.dataset, l = +d.l, s = +d.s, en = +d.e, was = sel.length === 1 && sel[0].l === l && !sel[0].whole ? sel[0] : null;
    if (was && s >= was.s && en <= was.e) sel = was.e - was.s === en - s || was.auto ? (was.auto ? [{l, s, e:en}] : []) : [{l, s, e:en}]; else if (was && !was.auto) sel = [{l, s:Math.min(s, was.s), e:Math.max(en, was.e)}];
    else { const sp = B().spans.find(x => x.l === l && x.s < en && x.e > s && x.k && x.k !== 'takes' && x.e - x.s < 60); sel = sp ? [{l, s:sp.s, e:sp.e, auto:1}] : [{l, s, e:en}]; if (sp) { const c = box.querySelector('.cvb[data-k="' + CSS.escape(sp.k) + '"]'); if (c) { c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); } } }
    mark();
  });
  let eat = 0; box.addEventListener('click', e => { if (Date.now() - eat < 400 && e.target.closest('.cvb')) { e.preventDefault(); e.stopPropagation(); } }, true);
  box.addEventListener('focusin', e => { if (sel.length && e.target.matches('.cvb textarea')) e.target.blur(); });
  box.addEventListener('input', e => { if (e.target.matches('.cvb textarea')) grow(e.target); });
  box.addEventListener('change', e => {
    const t = e.target; if (t.id === 'cvFile') { const f = t.files[0]; t.value = ''; if (f) open(f); return; } if (t.dataset.c && csv) { csv.map[+t.dataset.c] = t.value; t.closest('div').classList.toggle('set', !!t.value && t.value !== '-'); return; }
    if (t.matches('.cvb textarea')) { const k = t.dataset.k, v = base(k) === 'Date' ? normDate(t.value) : t.value.trim(); if (v !== (B().vals[k]?.v || '')) { op({t:'set', k, v}); soft(t); } return; }
    const r = t.closest('.cvtk'); if (r) { const rows = B().rows.map(x => ({...x, clips:{...x.clips}})), x = rows[+r.dataset.r]; if (t.dataset.f === 'clip') x.clips[cam] = t.value.trim(); else x[t.dataset.f] = t.value.trim(); op({t:'rows', rows}); draft(); }
  });
  /* after typing, redraw without stealing the box that was tapped next */
  const soft = () => setTimeout(() => { const a = document.activeElement, k = a?.closest?.('#convert .cvb')?.dataset.k; draw(); draft(); if (k) { const n = box.querySelector('.cvb textarea[data-k="' + CSS.escape(k) + '"]'); if (n) { n.focus({preventScroll:true}); n.setSelectionRange(n.value.length, n.value.length); } } }, 0);
  function press2(e) {
    if (e.target.matches('.cvpage')) { const p = box.querySelector('.cvsrc'), r = e.target.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height, on = e.target.classList.toggle('big'); if (on) { const n = e.target.getBoundingClientRect(), q = p.getBoundingClientRect(); p.scrollLeft += n.left + fx * n.width - (q.left + q.width / 2); p.scrollTop += n.top + fy * n.height - (q.top + q.height / 2); } return; } /* tap a scanned page to zoom in there */
    const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
    if (b.dataset.to && b.closest('.cvact')) return assign(b.dataset.to);
    if (b.dataset.ok) { e.preventDefault(); op({t:'ok', k:b.dataset.ok}); return changed(); }
    if (b.dataset.line) { const l = B().lines.find(l => l.id === +b.dataset.line), on = sel.some(x => x.l === l.id && x.whole); sel = on ? sel.filter(x => x.l !== l.id) : [...sel.filter(x => x.whole), {l:l.id, s:0, e:l.t.length, whole:1}].sort((x, y) => x.l - y.l); return mark(); }
    if (b.dataset.go) { cur = +b.dataset.go; cam = 0; sel = []; draw(false); return; } if (b.dataset.cam) { cam = +b.dataset.cam; return draw(); }
    if (b.dataset.ph) { snap(); const i = D.imgs.find(i => i.id === b.dataset.ph), d = +b.dataset.to; if (!d) i.off = !i.off; else { i.block = D.blocks[cur + d].id; say('Photo moved to ' + title(D.blocks[cur + d], cur + d) + '.'); } return changed(); }
    if (a === 'leave') return leave(); if (a === 'start') { act.hidden = true; if (D) draft(); clearTimeout(draftT); if (D) { const x = D; return getDraftNow(x).then(() => start()); } return start(); }
    if (a === 'resume') return getDraft().then(d => { if (!d) return start(); D = {name:d.name, pid:lib.projects.some(p => p.id === d.pid) ? d.pid : pid, pages:d.pages || [], imgs:d.imgs || [], blocks:d.blocks}; cur = d.cur || 0; cam = 0; undoList = []; all(); draw(); });
    if (a === 'forget') return dropDraft().then(() => start()); if (a === 'paste') { const t = byId('cvPaste').value; if (!t.trim()) return byId('cvPaste').focus(); return make(ConvFile.text(t), 'Pasted notes'); }
    if (a === 'csvgo') return csvGo(); if (a === 'csvtext') { const c = csv; csv = null; return make(ConvFile.text([...c.above, ...c.body.map(r => r.map((v, i) => v && c.head[i] + ': ' + v).filter(Boolean).join('\n'))].join('\n')), c.file); }
    if (a === 'undo') return back(); if (a === 'add') return askAdd(); if (a === 'none') { sel = []; return mark(); } if (a === 'okall') { op({t:'ok'}); return changed(); }
    if (a === 'addcam') { op({t:'cams', n:B().cams + 1}); cam = B().cams - 1; return changed(); } if (a === 'addrow') { op({t:'rows', rows:[...B().rows, {take:String(B().rows.length + 1), clips:{}, note:''}]}); return changed(); } if (a === 'rmrow') { const i = +b.closest('.cvtk').dataset.r; op({t:'rows', rows:B().rows.filter((_, x) => x !== i)}); return changed(); }
    if (a === 'addshot') { snap(); D.blocks.splice(cur + 1, 0, work({id:'n' + Date.now(), lines:[], ops:[]})); cur++; cam = 0; return changed(); }
    if (a === 'off') { snap(); const l = B().lines.find(l => l.id === sel[0].l); l.off = !l.off; work(B()); return changed(); }
    if (a === 'split') { snap(); const x = B(), i = x.lines.findIndex(l => l.id === sel[0].l), tail = x.lines.splice(i), ids = new Set(tail.map(l => l.id)), mine = o => o.t === 'put' && o.at?.length && ids.has(o.at[0].l), n = {id:'n' + Date.now(), csv:x.csv, lines:tail, ops:(x.ops || []).filter(mine)}; x.ops = (x.ops || []).filter(o => !mine(o)); const ph = D.imgs.filter(i => i.block === x.id && ids.has(i.after)); ph.forEach(i => { i.block = n.id; }); D.blocks.splice(cur + 1, 0, n); work(x); work(n); cur++; cam = 0; return changed(); }
    if (a === 'join') { snap(); const x = B(), p = D.blocks[cur - 1]; p.lines.push(...x.lines); p.ops = [...(p.ops || []), ...(x.ops || []).filter(o => o.t === 'put')]; D.imgs.forEach(i => { if (i.block === x.id) i.block = p.id; }); D.blocks.splice(cur, 1); cur--; work(p); return changed(); }
  }
  const getDraftNow = async x => { try { const d = await db; await new Promise(r => { const t = d.transaction('state', 'readwrite'); t.objectStore('state').put({name:x.name, pid:x.pid, cur, blocks:x.blocks.map(({id, all, csv, csvLeft, lines, ops}) => ({id, all, csv, csvLeft, lines, ops})), imgs:x.imgs, pages:x.pages, at:Date.now()}, 'convert'); t.oncomplete = t.onerror = r; }); } catch {} };
  box.addEventListener('click', press2); act.addEventListener('click', press2);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sel.length && document.body.classList.contains('view-convert')) { sel = []; mark(); } });
  return {open:async (where, file) => { from = where; pid = where === 'settings' ? curProject : null; await start(); if (file) await open(file); }, get doc() { return D; }, get learned() { return learned; }, build};
})();
