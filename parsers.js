/*
 * meuinterno.hul — parsers de sinais vitais e laboratoriais.
 * Processamento 100% local (navegador ou Node). Nenhum dado é enviado ou armazenado.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- utilidades
  function deacc(s) {
    return String(s)
      .replace(/[₀-₉]/g, function (c) { return String(c.charCodeAt(0) - 0x2080); }) // ₂ → 2
      .replace(/[   ]/g, ' ')
      .replace(/[–—−]/g, '-')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/\r\n?/g, '\n');
  }
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var toNum = function (s) { return parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); };
  var fmtNum = function (s) { return String(s).replace('.', ','); };

  // ------------------------------------------------------------ datas e horas
  var MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
  var RE_DATE = [
    // 2024-11-22
    { re: /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g, f: function (m) { return [+m[3], +m[2], +m[1]]; } },
    // 22/11/2024, 22/11/24, 22/11
    { re: /(?<![\d\/.,])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d\/])/g, f: function (m) { return [+m[1], +m[2], m[3] ? +m[3] : null]; } },
    // 22.11.2024, 22-11-2024, 22-11-24
    { re: /(?<![\d.,\-])(\d{1,2})([.\-])(\d{1,2})\2(\d{4}|\d{2})(?![\d.,\-])/g, f: function (m) { return [+m[1], +m[3], +m[4]]; } },
    // 22 de novembro de 2024, 22/nov/2024, 22 nov
    { re: /(?<!\d)(\d{1,2})\s*(?:de\s+|\/|-)?\s*(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?(?:\s*(?:de\s+|\/|-)?\s*(\d{4}))?(?![a-z])/gi, f: function (m) { return [+m[1], MESES[m[2].toLowerCase()], m[3] ? +m[3] : null]; } }
  ];
  var RE_TIME = /(?<![\d:,.\/])([01]?\d|2[0-3])\s?(?::|h)\s?([0-5]\d)(?::([0-5]\d))?(?![\d,.])(?:\s?h(?:rs?|s)?(?![a-z]))?|(?<![\d:,.\/])([01]?\d|2[0-3])\s?h(?:rs?|s)?(?![a-z0-9])/gi;
  var RE_ADMIN_DT = /(regist|lancad|digitad|assinad|impress|emitid|emissao|liberad|gerad|atualizad|alterad|validad|checad|responsavel|profissional|usuario|coren|enf\.?\s|tec\.?\s|nascimento|admissao|internacao)[^\n]{0,40}$/i;

  function validDay(d, m, y) {
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
    var yy = y || 2024; // 2024 é bissexto: 29/02 aceito sem ano
    return new Date(yy, m - 1, d).getDate() === d;
  }

  // Encontra datas e horas numa linha (já sem acentos). Devolve lista ordenada.
  function findDT(line) {
    var out = [];
    var taken = [];
    var free = function (a, b) { return !taken.some(function (t) { return a < t[1] && b > t[0]; }); };
    RE_DATE.forEach(function (p) {
      p.re.lastIndex = 0;
      var m;
      while ((m = p.re.exec(line))) {
        var a = m.index, b = a + m[0].length;
        if (!free(a, b)) continue;
        var r = p.f(m); var y = r[2];
        if (y !== null && y < 100) y += 2000;
        if (!validDay(r[0], r[1], y)) continue;
        // "PA 12/8" (cmHg) não é data
        var before = line.slice(Math.max(0, a - 14), a).toLowerCase();
        var after = line.slice(b, b + 8).toLowerCase();
        if (/(?:^|[^a-z])(?:p\.?a\.?|pani|pressao(?: arterial)?)[^a-z0-9]*$/.test(before) || /^\s*(?:mm|cm)\s?hg/.test(after)) continue;
        taken.push([a, b]);
        out.push({ kind: 'date', a: a, b: b, d: r[0], m: r[1], y: y });
      }
    });
    RE_TIME.lastIndex = 0;
    var t;
    while ((t = RE_TIME.exec(line))) {
      var a2 = t.index, b2 = a2 + t[0].length;
      if (!free(a2, b2)) continue;
      var hh = t[1] !== undefined ? +t[1] : +t[4];
      var mi = t[2] !== undefined ? +t[2] : 0;
      // hora isolada "8h" só quando claramente horário (início, após data ou "às")
      if (t[4] !== undefined) {
        var pre = line.slice(Math.max(0, a2 - 6), a2).toLowerCase();
        if (!(/^\s*$/.test(line.slice(0, a2)) || /(as|a|das|-|\||,|\t|\d)\s*$/.test(pre))) continue;
      }
      taken.push([a2, b2]);
      out.push({ kind: 'time', a: a2, b: b2, h: hh, mi: mi });
    }
    out.sort(function (x, y) { return x.a - y.a; });
    // combina data + hora próximas
    var res = [];
    for (var i = 0; i < out.length; i++) {
      var c = out[i], n = out[i + 1];
      if (n && c.kind !== n.kind) {
        var gap = line.slice(c.b, n.a);
        if (gap.length <= 12 && /^[\s,;|\-@T]*(?:as|a|em|de|hora[s]?:?|hr?:?)?[\s,;|\-:]*$/i.test(gap)) {
          var dd = c.kind === 'date' ? c : n, tt = c.kind === 'time' ? c : n;
          res.push({ kind: 'dt', a: c.a, b: n.b, d: dd.d, m: dd.m, y: dd.y, h: tt.h, mi: tt.mi });
          i++;
          continue;
        }
      }
      res.push(c);
    }
    // data sem ano e sem hora no meio de valores (ex.: "Dor: 3/10") não é data
    res = res.filter(function (r) {
      if (r.kind !== 'date' || r.y !== null) return true;
      var pre = line.slice(0, r.a);
      return !/\d/.test(pre) && !/(dor|eva|escala|glasgow|rass|ramsay|braden|forca|grau|nota|score)[^a-z]*$/i.test(pre);
    });
    res.forEach(function (r) {
      r.admin = RE_ADMIN_DT.test(line.slice(Math.max(0, r.a - 45), r.a));
    });
    return res;
  }

  // Atribui ano aos registros sem ano: o mais próximo da data de referência.
  function resolveYear(d, m, y, ref) {
    if (y) return y;
    var best = null, bestDiff = Infinity;
    [ref.getFullYear() - 1, ref.getFullYear(), ref.getFullYear() + 1].forEach(function (yy) {
      var diff = Math.abs(new Date(yy, m - 1, d) - ref);
      if (diff < bestDiff) { bestDiff = diff; best = yy; }
    });
    return best;
  }

  // ------------------------------------------------------------ sinais vitais
  var VP = ['PAS', 'PAD', 'FC', 'FR', 'TAX', 'SPO2', 'HGT'];
  var LIM = { PAS: [40, 300], PAD: [15, 200], FC: [15, 300], FR: [3, 80], TAX: [25, 45], SPO2: [30, 100], HGT: [10, 1500] };

  var L = '(?<![a-z0-9])';
  var E = '(?![a-z])';
  var VLAB = [
    ['PAS', L + '(?:p\\.?a\\.?s\\.?|pa\\s*sist(?:olica)?\\.?|pressao\\s+(?:arterial\\s+)?sistolica|sistolica|sist\\.|pa\\s*max(?:ima)?)' + E],
    ['PAD', L + '(?:p\\.?a\\.?d\\.?|pa\\s*diast(?:olica)?\\.?|pressao\\s+(?:arterial\\s+)?diastolica|diastolica|diast\\.|pa\\s*min(?:ima)?)' + E],
    ['PAM', L + '(?:p\\.?a\\.?m\\.?|pa\\s*media|pressao\\s+(?:arterial\\s+)?media)' + E],
    ['PA', L + '(?:p\\.\\s?a\\.?(?:\\s?n\\.?\\s?i\\.?)?|pa(?:ni)?|pnia?|pressao\\s+arterial(?:\\s+(?:nao\\s+invasiva|ni))?|pressao|pai)' + E],
    ['FC', L + '(?:f\\.?\\s?c\\.?|freq(?:\\.|uencia)?\\s*card(?:iaca|\\.)?|pulso|p(?=\\s*[:=]))' + E],
    ['FR', L + '(?:f\\.?\\s?r\\.?|freq(?:\\.|uencia)?\\s*resp(?:iratoria|\\.)?)' + E],
    ['TAX', L + '(?:t\\.?\\s?ax(?:ilar)?\\.?|temp(?:eratura)?(?:\\s+axilar)?\\.?|t(?=\\s*[:=]?\\s*\\d{2}(?:[.,]\\d)?\\s*(?:[°º]|c\\b|$|\\s)))' + E],
    ['SPO2', L + '(?:sp\\s?o2|sat(?:uracao)?\\.?\\s*(?:de\\s+)?(?:o2|oxigenio)|sato2|sat\\.?|saturacao|oximetria|so2)' + E],
    ['HGT', L + '(?:hgt|glicemia(?:\\s+capilar)?|glicose(?:\\s+capilar)?|dextro|dx|glic\\.?|gc)' + E],
    ['FIO2', L + '(?:fio2|fi\\s?o2)' + E]
  ];
  var GAP = '(?:[\\s:=>\\-]|\\((?:[^)\\d\\n]{0,14})\\)|mm\\s?hg|bpm|irpm|ipm|rpm|mg\\/dl|%|[°º]c?)*';
  var NUM = '(\\d{1,4}(?:[.,]\\d{1,2})?)';
  var PA2 = '(\\d{1,3})\\s*(?:x|\\/|\\*|por)\\s*(\\d{1,3})';

  var reLabels = new RegExp(VLAB.map(function (v) { return '(' + v[1] + ')'; }).join('|'), 'gi');

  function addVal(rec, p, raw, notes) {
    var v = toNum(raw);
    if (isNaN(v)) return;
    if (v < LIM[p][0] || v > LIM[p][1]) { notes.push(p + ' ' + fmtNum(raw) + ' fora da faixa plausível (ignorado)'); return; }
    rec.v[p].push({ n: v, s: fmtNum(String(raw).trim()) });
  }
  function addPA(rec, s, d, notes) {
    var ps = +s, pd = +d, conv = false;
    if (ps < 30 && pd < 20) { ps *= 10; pd *= 10; conv = true; } // 12x8 (cmHg)
    if (pd >= ps) { notes.push('PA ' + s + 'x' + d + ' inconsistente (ignorada)'); return; }
    addVal(rec, 'PAS', String(ps), notes);
    addVal(rec, 'PAD', String(pd), notes);
    if (conv) notes.push('PA ' + s + 'x' + d + ' interpretada como ' + ps + 'x' + pd + ' mmHg');
  }
  function emptyRec() { var v = {}; VP.forEach(function (p) { v[p] = []; }); return { v: v, notes: [] }; }
  function recCount(r) { return VP.reduce(function (s, p) { return s + r.v[p].length; }, 0); }

  // Extrai valores rotulados (e, na falta, pelas unidades) de um trecho de texto.
  function extractInline(text, rec) {
    var t = text.toLowerCase();
    var found = 0;
    var mask = t.split('');
    var labels = [];
    reLabels.lastIndex = 0;
    var m;
    while ((m = reLabels.exec(t))) {
      if (m[0] === '') { reLabels.lastIndex++; continue; }
      var idx = 0;
      for (var k = 1; k < m.length; k++) if (m[k] !== undefined) { idx = k - 1; break; }
      labels.push({ p: VLAB[idx][0], a: m.index, b: m.index + m[0].length });
    }
    labels.forEach(function (lb, i) {
      var end = i + 1 < labels.length ? labels[i + 1].a : t.length;
      var seg = t.slice(lb.b, end);
      var mm;
      if (lb.p === 'PA') {
        mm = new RegExp('^' + GAP + PA2).exec(seg);
        if (mm) { addPA(rec, mm[1], mm[2], rec.notes); found++; for (var q = lb.a; q < lb.b + mm[0].length; q++) mask[q] = ' '; }
        return;
      }
      if (lb.p === 'PAM' || lb.p === 'FIO2') {
        mm = new RegExp('^' + GAP + NUM).exec(seg);
        for (var q2 = lb.a; q2 < lb.b + (mm ? mm[0].length : 0); q2++) mask[q2] = ' ';
        return;
      }
      mm = new RegExp('^' + GAP + NUM + '(?![\\d\\/:])').exec(seg);
      if (mm) {
        // PAS 120/80 escrito com rótulo de PAS: trata como PA completa
        var pa = lb.p === 'PAS' && new RegExp('^' + GAP + PA2).exec(seg);
        if (pa) { addPA(rec, pa[1], pa[2], rec.notes); mm = pa; }
        else addVal(rec, lb.p, mm[1], rec.notes);
        found++;
        for (var q3 = lb.a; q3 < lb.b + mm[0].length; q3++) mask[q3] = ' ';
      }
    });
    // valores sem rótulo, reconhecidos pela unidade
    var rest = mask.join('');
    var U = [
      [/(?<![\d.,])(\d{1,3})\s*(?:x|\/)\s*(\d{1,3})\s*mm\s?hg/g, 'PA'],
      [/(?<![\d.,])(\d{2,3})\s*bpm/g, 'FC'],
      [/(?<![\d.,])(\d{1,2})\s*(?:irpm|ipm|rpm|mrm|resp\/min)/g, 'FR'],
      [/(?<![\d.,])(\d{2}(?:[.,]\d)?)\s*[°º]\s?c?(?![a-z])/g, 'TAX'],
      [/(?<![\d.,]|fio2\s{0,3}[:=]?\s{0,3})(\d{2,3})\s*%/g, 'SPO2'],
      [/(?<![\d.,])(\d{2,4})\s*mg\s*\/\s*dl/g, 'HGT']
    ];
    U.forEach(function (u) {
      var r; u[0].lastIndex = 0;
      while ((r = u[0].exec(rest))) {
        if (u[1] === 'PA') addPA(rec, r[1], r[2], rec.notes); else addVal(rec, u[1], r[1], rec.notes);
        found++;
      }
    });
    return found;
  }

  // -- tabelas com cabeçalho
  function classifyHeaderCell(c) {
    var s = c.trim().toLowerCase().replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    if (!s) return 'skip';
    if (/^(data\s*[\/e-]?\s*hora|data\/hora|dt\/hr|data|dia|data da afericao|data afericao)$/.test(s)) return /hora|hr/.test(s) ? 'dt' : 'date';
    if (/^(hora|horario|hr|h)$/.test(s)) return 'time';
    for (var i = 0; i < VLAB.length; i++) {
      var re = new RegExp('^' + VLAB[i][1] + '(?:\\s*(?:mm\\s?hg|bpm|irpm|ipm|rpm|%|[°º]c|mg\\/dl))?$', 'i');
      if (re.test(s)) return VLAB[i][0];
    }
    return 'other';
  }
  function splitCells(line, mode) {
    if (mode === 'tab') return line.split('\t');
    if (mode === 'sp2') return line.trim().split(/\s{2,}|\s*\|\s*/);
    return line.trim().split(/\s+/);
  }
  function detectHeader(line) {
    var t = line.toLowerCase();
    var mode = t.indexOf('\t') >= 0 ? 'tab' : (/\S(\s{2,}|\s*\|\s*)\S/.test(t) ? 'sp2' : 'sp1');
    var cells = splitCells(t, mode).map(function (c) { return c.replace(/^\|+|\|+$/g, ''); });
    var cols = cells.map(classifyHeaderCell);
    if (mode === 'sp1') {
      // permitir rótulos compostos: varre os rótulos em sequência
      cols = []; var seq = t.trim();
      var parts = seq.split(/\s+/);
      for (var i = 0; i < parts.length; i++) {
        var c2 = classifyHeaderCell(parts[i]);
        if (c2 === 'other' && i + 1 < parts.length) {
          var c3 = classifyHeaderCell(parts[i] + ' ' + parts[i + 1]);
          if (c3 !== 'other') { cols.push(c3); i++; continue; }
        }
        if (/^\(.*\)$/.test(parts[i])) continue;
        cols.push(c2);
      }
    }
    var nParam = cols.filter(function (c) { return VP.indexOf(c) >= 0 || c === 'PA'; }).length;
    var stripped = t.replace(reLabels, ' ').replace(/sp\s?o2|sat\s?o2|fi\s?o2|o2/g, ' ');
    if (nParam < 2 || /\d/.test(stripped)) return null;
    return { mode: mode, cols: cols };
  }
  function isPlaceholder(tok) { return /^(?:-+|\*|x|n\/?a|nr|na|s\/r|\.)$/i.test(tok); }

  function parseTableRow(line, hdr, rec) {
    var t = line.toLowerCase();
    var valCols = hdr.cols.filter(function (c) { return VP.indexOf(c) >= 0 || c === 'PA'; });
    var cells;
    if (hdr.mode === 'tab') {
      cells = t.split('\t');
      var ok = 0;
      hdr.cols.forEach(function (c, i) {
        if (!(VP.indexOf(c) >= 0 || c === 'PA')) return;
        var cell = (cells[i] || '').trim();
        if (!cell) return;
        var m;
        if (c === 'PA' || ((c === 'PAS') && (m = /(\d{1,3})\s*(?:x|\/)\s*(\d{1,3})/.exec(cell)))) {
          m = m || /(\d{1,3})\s*(?:x|\/)\s*(\d{1,3})/.exec(cell);
          if (m) { addPA(rec, m[1], m[2], rec.notes); ok++; }
          return;
        }
        m = /(?<![\d.,])(\d{1,4}(?:[.,]\d{1,2})?)(?![\d\/:])/.exec(cell);
        if (m) { addVal(rec, c, m[1], rec.notes); ok++; }
      });
      return ok;
    }
    // sem tabulação: tokens posicionais após remover data/hora
    var dts = findDT(t);
    var masked = t.split('');
    dts.forEach(function (d) { for (var q = d.a; q < d.b; q++) masked[q] = ' '; });
    var s = masked.join('').replace(/(\d{1,3})\s*(?:x|\/)\s*(\d{1,3})/g, '$1x$2');
    var cellsTxt = hdr.mode === 'sp2' ? s.trim().split(/\s{2,}|\s*\|\s*/) : s.trim().split(/\s+/);
    var toks = cellsTxt.map(function (c) { return c.trim().replace(/(mm\s?hg|bpm|irpm|ipm|rpm|%|[°º]c|mg\/dl)$/, '').trim(); })
      .filter(function (c) { return c && (/^\d/.test(c) || isPlaceholder(c)); });
    if (toks.length !== valCols.length) return -1;
    var n = 0;
    toks.forEach(function (tok, i) {
      if (isPlaceholder(tok)) return;
      var c = valCols[i];
      var pm = /^(\d{1,3})x(\d{1,3})$/.exec(tok);
      if (c === 'PA' || pm) { if (pm) { addPA(rec, pm[1], pm[2], rec.notes); n++; } return; }
      var nm = /^(\d{1,4}(?:[.,]\d{1,2})?)$/.exec(tok);
      if (nm) { addVal(rec, c, nm[1], rec.notes); n++; }
    });
    return n;
  }

  /**
   * Analisa o texto colado de sinais vitais.
   * opts.ref: Date de referência (agora) — usada para anos ausentes e período padrão.
   */
  function parseVitals(input, opts) {
    opts = opts || {};
    var ref = opts.ref || new Date();
    var lines = deacc(input).split('\n');
    var records = [];
    var ctxDate = null; // {d,m,y}
    var cur = null;
    var hdr = null;
    var trans = null; // tabela transposta: lista de datetimes
    var warnings = [];

    function mkTs(d, m, y, h, mi) {
      var yy = resolveYear(d, m, y, ref);
      return new Date(yy, m - 1, d, h, mi, 0, 0);
    }
    function startRec(dt, lineNo, raw) {
      var r = emptyRec();
      r.line = lineNo; r.raw = raw.trim();
      if (dt) {
        if (dt.kind === 'dt') { r.ts = mkTs(dt.d, dt.m, dt.y, dt.h, dt.mi); }
        else if (dt.kind === 'time' && ctxDate) { r.ts = mkTs(ctxDate.d, ctxDate.m, ctxDate.y, dt.h, dt.mi); }
        else if (dt.kind === 'time') { r.noDate = true; r.time = pad2(dt.h) + ':' + pad2(dt.mi); }
        else if (dt.kind === 'date') { r.noTime = true; r.dateOnly = pad2(dt.d) + '/' + pad2(dt.m); }
      } else r.noDate = true;
      records.push(r);
      return r;
    }

    for (var li = 0; li < lines.length; li++) {
      var line = lines[li];
      if (!line.trim()) continue;

      // cabeçalho de tabela?
      var h = detectHeader(line);
      if (h) { hdr = h; trans = null; cur = null; continue; }

      var dts = findDT(line);
      var useful = dts.filter(function (d) { return !d.admin; });

      // tabela transposta: linha com 2+ data/hora completas
      var full = useful.filter(function (d) { return d.kind === 'dt'; });
      var outside = line.split('');
      useful.forEach(function (d) { for (var q = d.a; q < d.b; q++) outside[q] = ' '; });
      var rest = outside.join('');
      if (full.length >= 2 && !/\d/.test(rest.replace(/sp\s?o2|o2/gi, ''))) {
        trans = full.map(function (d) { return mkTs(d.d, d.m, d.y, d.h, d.mi); });
        hdr = null; cur = null; continue;
      }
      // datas numa linha e horas na seguinte
      var onlyDates = useful.filter(function (d) { return d.kind === 'date'; });
      if (onlyDates.length >= 2 && onlyDates.length === useful.length && !/\d/.test(rest) && li + 1 < lines.length) {
        var nx = findDT(deacc(lines[li + 1])).filter(function (d) { return d.kind === 'time'; });
        if (nx.length === onlyDates.length) {
          trans = onlyDates.map(function (d, i) { return mkTs(d.d, d.m, d.y, nx[i].h, nx[i].mi); });
          hdr = null; cur = null; li++; continue;
        }
      }
      if (trans) {
        var lab = new RegExp('^\\s*(?:' + VLAB.map(function (v) { return '(' + v[1] + ')'; }).join('|') + ')', 'i').exec(line.toLowerCase());
        if (lab) {
          var pIdx = 0; for (var k = 1; k < lab.length; k++) if (lab[k] !== undefined) { pIdx = k - 1; break; }
          var p = VLAB[pIdx][0];
          var after = line.slice(lab[0].length);
          var cells = after.indexOf('\t') >= 0 ? after.replace(/^[^\t]*\t/, '').split('\t') : after.trim().replace(/^[:=\-\s]+/, '').replace(/\([^)]*\)/g, ' ').replace(/(\d{1,3})\s*(?:x|\/)\s*(\d{1,3})/g, '$1x$2').trim().split(/\s+/);
          if (cells.length >= trans.length - 0 && cells.length <= trans.length + 1) {
            cells.slice(0, trans.length).forEach(function (c, i) {
              c = c.trim(); if (!c) return;
              var r = records.find(function (x) { return x.trans && x.ts.getTime() === trans[i].getTime(); });
              if (!r) { r = emptyRec(); r.ts = trans[i]; r.trans = true; r.raw = 'coluna ' + (i + 1) + ' da tabela'; r.line = li + 1; records.push(r); }
              var pm = /^(\d{1,3})\s*(?:x|\/)\s*(\d{1,3})/.exec(c);
              if (p === 'PA' || pm) { if (pm) addPA(r, pm[1], pm[2], r.notes); return; }
              if (p === 'PAM' || p === 'FIO2') return;
              var nm = /^(\d{1,4}(?:[.,]\d{1,2})?)(?!\d)/.exec(c);
              if (nm) addVal(r, p, nm[1], r.notes);
            });
            continue;
          }
        }
        if (!/\d/.test(line)) { continue; }
        trans = null;
      }

      // apenas data (sem hora) e sem valores: define o contexto
      var main = useful[0];
      var probe = emptyRec();
      var maskedLine = rest;

      if (hdr) {
        var nVals = parseTableRow(line, hdr, probe);
        if (nVals === -1) {
          // não bateu com o cabeçalho: tenta extração por rótulos
          nVals = extractInline(maskedLine, probe);
          if (!nVals && /\d/.test(maskedLine)) warnings.push('Linha ' + (li + 1) + ' não corresponde ao cabeçalho da tabela: "' + line.trim().slice(0, 80) + '"');
        }
        if (main && main.kind === 'date' && !nVals) { ctxDate = main; continue; }
        if (!nVals && !main) { if (!/\d/.test(line)) { hdr = null; } continue; }
        if (!nVals) continue;
        var row = startRec(main, li + 1, line);
        mergeRec(row, probe);
        cur = null;
        continue;
      }

      var n = extractInline(maskedLine, probe);
      if (main && main.kind === 'date' && useful.length === 1) {
        ctxDate = main;
        if (n) { cur = startRec(main, li + 1, line); mergeRec(cur, probe); }
        else cur = null;
        continue;
      }
      if (main) {
        if (main.kind === 'dt') ctxDate = { d: main.d, m: main.m, y: main.y };
        cur = startRec(main, li + 1, line);
        if (n) mergeRec(cur, probe);
        continue;
      }
      if (n) {
        if (!cur) cur = startRec(null, li + 1, line);
        else cur.raw += ' · ' + line.trim();
        mergeRec(cur, probe);
      }
    }
    records = records.filter(function (r) { return recCount(r) > 0; });
    return buildVitalsResult(records, warnings, ref, opts.period);
  }
  function mergeRec(dst, src) {
    VP.forEach(function (p) { dst.v[p] = dst.v[p].concat(src.v[p]); });
    dst.notes = dst.notes.concat(src.notes);
  }

  // Período 06:00 → 05:59 a que um horário pertence (chave = data de início)
  function periodStart(ts) {
    var d = new Date(ts.getFullYear(), ts.getMonth(), ts.getDate(), 6, 0, 0, 0);
    if (ts.getHours() < 6) d.setDate(d.getDate() - 1);
    return d;
  }
  function keyOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function labelPeriod(start) {
    var end = new Date(start); end.setDate(end.getDate() + 1);
    return pad2(start.getDate()) + '/' + pad2(start.getMonth() + 1) + ' 06:00 → ' + pad2(end.getDate()) + '/' + pad2(end.getMonth() + 1) + ' 05:59';
  }

  function buildVitalsResult(records, warnings, ref, chosen) {
    var dated = records.filter(function (r) { return r.ts; });
    var undated = records.filter(function (r) { return !r.ts; });
    var periods = {};
    dated.forEach(function (r) {
      var s = periodStart(r.ts); var k = keyOf(s);
      r.period = k;
      if (!periods[k]) periods[k] = { key: k, start: s, label: labelPeriod(s), count: 0 };
      periods[k].count++;
    });
    var list = Object.keys(periods).sort().map(function (k) { return periods[k]; });
    var sel = null;
    if (chosen && periods[chosen]) sel = chosen;
    else if (list.length) {
      // padrão: o período mais recente com registros; se ele ainda está em curso
      // (agora está dentro dele) e há um anterior, usa o anterior (já encerrado)
      var last = list[list.length - 1];
      var lastEnd = new Date(last.start); lastEnd.setDate(lastEnd.getDate() + 1);
      sel = (ref >= last.start && ref < lastEnd && list.length > 1) ? list[list.length - 2].key : last.key;
    }
    var inside = dated.filter(function (r) { return r.period === sel; });
    var summary = {};
    VP.forEach(function (p) {
      var all = [];
      inside.forEach(function (r) { all = all.concat(r.v[p]); });
      if (!all.length) return;
      var mn = all[0], mx = all[0];
      all.forEach(function (x) { if (x.n < mn.n) mn = x; if (x.n > mx.n) mx = x; });
      summary[p] = { min: mn.s, max: mx.s, n: all.length };
    });
    var parts = VP.filter(function (p) { return summary[p]; }).map(function (p) {
      var s = summary[p];
      return p + ' ' + (s.min === s.max ? s.min : s.min + '-' + s.max);
    });
    if (undated.length) warnings.push(undated.length + ' registro(s) sem data/hora identificável foram desconsiderados.');
    records.forEach(function (r) { r.notes.forEach(function (n) { warnings.push(n); }); });
    records.sort(function (a, b) { return (a.ts ? a.ts.getTime() : 0) - (b.ts ? b.ts.getTime() : 0); });
    return {
      text: parts.length ? 'SSVV: ' + parts.join(' | ') : '',
      summary: summary,
      periods: list,
      period: sel,
      periodLabel: sel ? periods[sel].label : '',
      records: records,
      included: inside.length,
      excluded: dated.length - inside.length,
      warnings: warnings
    };
  }

  // ------------------------------------------------------------ laboratoriais
  // [sigla, padrões (sem acento, minúsculas), curtos sensíveis a maiúsculas]
  var MAIN = [
    ['ERIT', ['hemacias', 'eritrocitos', 'globulos vermelhos', 'contagem de hemacias', 'rbc', 'erit\\.?'], []],
    ['HB', ['hemoglobina(?!\\s*(?:glica|glicos|corpusc|a1c|fetal|plasm|livre|\\s*s\\b))', 'hgb', 'hb(?!\\s*a1c|a1c|s)'], []],
    ['HT', ['hematocrito', 'hct', 'htc', 'ht'], []],
    ['VCM', ['vcm', 'v\\.c\\.m\\.?', 'volume corpuscular medio', 'mcv'], []],
    ['HCM', ['hcm', 'h\\.c\\.m\\.?', 'hemoglobina corpuscular media', 'mch'], []],
    ['CHCM', ['chcm', 'c\\.h\\.c\\.m\\.?', 'concentracao (?:de )?hemoglobina corpuscular media', 'mchc'], []],
    ['RDW', ['rdw(?:\\s*-?\\s*cv)?(?!\\s*-?\\s*sd)'], []],
    ['LEU', ['leucocitos(?:\\s+totais)?', 'globulos brancos', 'leucometria', 'wbc', 'leuco\\.?'], []],
    ['PROM', ['promielocitos'], []],
    ['MIELO', ['mielocitos'], []],
    ['META', ['metamielocitos'], []],
    ['BAST', ['bastonetes', 'bastoes', 'bast\\.?'], []],
    ['SEG', ['neutrofilos segmentados', 'segmentados', 'seg\\.?'], []],
    ['EOS', ['eosinofilos', 'eos\\.?'], []],
    ['BASO', ['basofilos', 'baso\\.?'], []],
    ['MONO', ['monocitos', 'mono\\.?'], []],
    ['LINF', ['linfocitos(?:\\s+tipicos)?(?!\\s+(?:atipicos|reativos))', 'linf\\.?'], []],
    ['PLAQ', ['contagem de plaquetas', 'plaquetas', 'plaq\\.?', 'plt', 'trombocitos'], []],
    ['UR', ['ureia(?!\\s+urinaria)', 'ur\\.?'], ['Ur', 'UR']],
    ['CR', ['creatinina(?!\\s+(?:urinaria|na urina|quinase|fosfoquinase))', 'creat\\.?'], ['Cr', 'CR']],
    ['NA', ['sodio(?!\\s+urinario)', 'na\\+'], ['Na', 'NA']],
    ['K', ['potassio(?!\\s+urinario)', 'k\\+'], ['K']],
    ['MG', ['magnesio', 'mg\\+\\+'], ['Mg', 'MG']],
    ['CA', ['calcio(?:\\s+total)?(?!\\s+(?:ionico|ionizado|i\\b))', 'ca total'], ['Ca', 'CA']],
    ['P', ['fosforo(?:\\s+inorganico)?', 'fosfato'], ['P']],
    ['TGO', ['tgo(?:\\s*[\\/(]\\s*ast\\)?)?', 'ast(?:\\s*[\\/(]\\s*tgo\\)?)?', 'aspartato aminotransferase', 'transaminase (?:glutamico )?oxalacetica'], []],
    ['TGP', ['tgp(?:\\s*[\\/(]\\s*alt\\)?)?', 'alt(?:\\s*[\\/(]\\s*tgp\\)?)?', 'alanina aminotransferase', 'transaminase (?:glutamico )?piruvica'], []],
    ['GGT', ['gama[\\s-]*gt', 'ggt', 'gama[\\s-]*glutamil\\s*transferase', 'gama[\\s-]*glutamiltransferase', 'gama[\\s-]*glutamiltranspeptidase', 'γ-?gt'], []],
    ['FA', ['fosfatase alcalina'], ['FA']],
    ['BT', ['bilirrubina total', 'bilirrubinas totais', 'bt'], ['BT']],
    ['BD', ['bilirrubina direta', 'bd'], ['BD']],
    ['BI', ['bilirrubina indireta', 'bi'], ['BI']],
    ['AMIL', ['amilase', 'amil\\.?'], []],
    ['LIP', ['lipase'], []]
  ];
  var OTHERS = [
    ['NEUT', ['neutrofilos(?:\\s+totais)?(?!\\s+(?:segment|bast))'], []],
    ['LINF AT', ['linfocitos\\s+(?:atipicos|reativos)'], []],
    ['BLAST', ['blastos'], []],
    ['RDW-SD', ['rdw\\s*-?\\s*sd'], []],
    ['VPM', ['vpm', 'volume plaquetario medio', 'mpv'], []],
    ['RETIC', ['reticulocitos'], []],
    ['PCR', ['proteina c reativa(?:\\s+ultrassensivel)?', 'pcr(?:\\s*-?\\s*us)?'], []],
    ['VHS', ['vhs', 'velocidade de hemossedimentacao'], []],
    ['PCT', ['procalcitonina'], []],
    ['GLI', ['glicose(?!\\s+(?:media|capilar|urin))', 'glicemia(?:\\s+de\\s+jejum)?(?!\\s+capilar)'], []],
    ['HBA1C', ['hemoglobina glicada', 'hemoglobina glicosilada', 'hba1c', 'a1c'], []],
    ['AU', ['acido urico'], []],
    ['CL', ['cloro', 'cloreto'], ['Cl', 'CL']],
    ['CA I', ['calcio ionico', 'calcio ionizado', 'ca\\+\\+\\s*ionico', 'cai'], []],
    ['PT', ['proteinas totais', 'proteina total'], []],
    ['ALB', ['albumina(?!\\s+urin)'], []],
    ['GLOB', ['globulinas?'], []],
    ['LDH', ['ldh', 'dhl', 'desidrogenase latica', 'lactato desidrogenase'], []],
    ['CPK', ['cpk', 'ck total', 'creatinofosfoquinase', 'creatinoquinase', 'creatina quinase', 'creatinina quinase', 'ck(?!\\s*-?\\s*mb)'], []],
    ['CKMB', ['ck\\s*-?\\s*mb(?:\\s+massa)?', 'cpk\\s*-?\\s*mb'], []],
    ['TROP', ['troponina(?:\\s+[ti])?(?:\\s+ultrassensivel)?', 'trop'], []],
    ['BNP', ['nt-?\\s*pro\\s*-?bnp', 'bnp'], []],
    ['TAP', ['tempo de protrombina', 'tap', 'tp(?!\\s*a)'], []],
    ['RNI', ['rni', 'inr'], []],
    ['TTPA', ['ttpa', 'tempo de tromboplastina parcial ativad[oa]', 'kptt', 'aptt'], []],
    ['FIB', ['fibrinogenio'], []],
    ['D-DIM', ['d-?\\s*dimero', 'dimero\\s*-?\\s*d'], []],
    ['FERRITINA', ['ferritina'], []],
    ['FE', ['ferro serico', 'ferro(?!\\s*(?:total|ligacao))'], []],
    ['TRANSF', ['saturacao (?:de|da) transferrina', 'ist', 'indice de saturacao de transferrina'], []],
    ['B12', ['vitamina b12', 'b12'], []],
    ['TSH', ['tsh'], []],
    ['T4L', ['t4 livre', 't4l'], []],
    ['CT', ['colesterol total'], []],
    ['HDL', ['hdl(?:\\s*-?\\s*colesterol)?', 'colesterol hdl'], []],
    ['LDL', ['ldl(?:\\s*-?\\s*colesterol)?', 'colesterol ldl'], []],
    ['TG', ['triglicer[a-z]*'], []],
    ['PH', ['ph'], []],
    ['PCO2', ['pco2', 'p\\s?co2'], []],
    ['PO2', ['po2', 'p\\s?o2'], []],
    ['HCO3', ['hco3-?', 'bicarbonato(?:\\s+(?:real|padrao|std))?', 'bic'], []],
    ['BE', ['be(?:\\s*(?:b|ecf|act))?', 'excesso de base', 'base excess'], ['BE']],
    ['SATO2', ['sato2', 'sat\\s?o2', 'so2', 'saturacao de o2', 'saturacao de oxigenio'], []],
    ['LAC', ['lactato', 'acido latico'], []],
    ['TFG', ['tfg(?:\\s*e)?', 'taxa de filtracao glomerular(?:\\s+estimada)?', 'egfr', 'rfg'], []],
    ['CLCR', ['clearance de creatinina'], []]
  ];
  var ALL = MAIN.concat(OTHERS);
  var ORDER = ALL.map(function (x) { return x[0]; });
  var DIFF = { PROM: 1, MIELO: 1, META: 1, BAST: 1, SEG: 1, NEUT: 1, EOS: 1, BASO: 1, MONO: 1, LINF: 1, 'LINF AT': 1, BLAST: 1 };
  // dentro da gasometria, estes vão como reserva (só usados se não houver no soro)
  var GASO_SOFT = { NA: 1, K: 1, CL: 1, 'CA I': 1, HB: 1, HT: 1, GLI: 1, CA: 1, LAC: 0 };

  // regex combinada: cada alternativa num grupo para saber qual sigla
  var LB = '(?<![\\p{L}\\p{N}])';
  var LE = '(?![\\p{L}\\p{N}])';
  var pats = [];
  ALL.forEach(function (e) { e[1].forEach(function (p) { pats.push({ s: e[0], re: p }); }); });
  // mais longos primeiro (evita "hemoglobina" ganhar de "hemoglobina corpuscular media")
  pats.sort(function (a, b) { return b.re.length - a.re.length; });
  var reName = new RegExp(pats.map(function (p) { return '(' + LB + p.re + LE + ')'; }).join('|'), 'giu');
  var shorts = [];
  ALL.forEach(function (e) { e[2].forEach(function (s) { shorts.push({ s: e[0], t: s }); }); });
  var reShort = new RegExp('(?:^|\\t|\\s{2,}|\\|)\\s*(' + shorts.map(function (x) { return x.t.replace(/[+]/g, '\\+'); }).join('|') + ')(\\+{0,2})(?=\\s*[:=\\t]|\\s+[<>]?\\d)', 'g');

  var RE_ADMIN = /^[\s\-*•·>]*(paciente|nome|prontuario|registro|atendimento|leito|enfermaria|setor|unidade|convenio|medic[oa]|solicitante|requisitante|dra?\.|crm|crf|crbm|crbio|responsavel|assinatura|assinado|liberado|liberacao|coletado|coleta|data|hora|emissao|impresso|pagina|pag\.|material|metodo|amostra|idade|sexo|nascimento|d\.?n\.?|cpf|cns|rg|endereco|telefone|fone|laboratorio|hospital|valores? de referencia|valor(?:es)? referencia|referencia|ref\.?|v\.?r\.?|intervalo de referencia|nota|notas|obs|observac|interpretac|comentario|resultados? anteriore?s?|anterior|historico|conclusao|tecnica|equipamento|kit|bioquimic[oa] responsavel|farmaceutic|os |pedido|requisicao|n[ºo°] )/i;
  var RE_REFWORD = /(refer|v\.?\s?r\.?\s*[:]|ate\s|homens|mulheres|adultos|criancas|desejavel|limitrofe|anterior|inferior a|superior a|maior que|menor que)/i;
  var RE_VAL = /([<>≤≥]\s?\d+(?:[.,]\d+)*|[-+]?\d+(?:[.,]\d+)*)/g;
  var RE_URINE = /(urina tipo|tipo i\b|eas\b|sumario de urina|elementos anormais|urinalise|urocultura|parcial de urina|exame de urina|sedimentoscopia|caracteres fisicos|exame fisico|exame quimico)/i;
  var RE_GASO = /(gasometria|gases arteriais|gases venosos|gasometria arterial|gasometria venosa)/i;
  var RE_SECTION_EXIT = /^(hemograma|eritrograma|leucograma|plaquetograma|bioquimica|coagulograma|gasometria|eletrolitos|funcao renal|funcao hepatica|hepatograma|perfil|ureia|creatinina|sodio|potassio|magnesio|calcio|fosforo|tgo|tgp|ast|alt|gama|ggt|fosfatase|bilirrubina|amilase|lipase|proteina c|pcr|tempo de|ttpa|tap|lactato|troponina|ck|cpk|ldh|albumina|proteinas|acido|ferritina|ferro|tsh|t4|colesterol|triglic|hemoglobina glicada|procalcitonina|vhs)/i;

  function cleanSeg(seg) {
    // remove grupos entre parênteses/colchetes (unidades, "x10³/µL", métodos)
    return seg.replace(/\([^)]{0,40}\)|\[[^\]]{0,40}\]/g, function (m) { return ' '.repeat(m.length); })
      .replace(/x?\s?10\s?(?:\^|e)?\s?[³369]\s?\/\s?[µu]?[lL]|10[³⁶⁹]/g, function (m) { return ' '.repeat(m.length); });
  }
  function pickValue(seg, sig) {
    var s = cleanSeg(seg);
    var vals = [];
    RE_VAL.lastIndex = 0;
    var m;
    while ((m = RE_VAL.exec(s))) {
      var a = m.index, b = a + m[0].length;
      var nxt = s.slice(b, b + 3);
      var prv = s.slice(Math.max(0, a - 1), a);
      if (/^[\/:]\d/.test(nxt) || /[\/:]/.test(prv)) continue; // data / hora
      if (/^\s*[º°]/.test(nxt)) continue;
      var raw = m[0];
      if (raw[0] === '-' && sig !== 'BE') { raw = raw.slice(1); a++; }
      if (raw[0] === '+' && sig !== 'BE') { raw = raw.slice(1); a++; }
      vals.push({ v: raw.trim(), a: a, b: b, pct: /^\s*%/.test(s.slice(b, b + 3)) });
    }
    if (!vals.length) return null;
    var first = vals[0];
    if (DIFF[sig]) { var p = vals.find(function (x) { return x.pct; }); if (p) first = p; }
    var before = s.slice(0, first.a);
    if (RE_REFWORD.test(before)) return null;
    // excesso de texto antes do valor (provavelmente frase, não resultado)
    var words = before.replace(/resultado|valor(?:es)?|:|=|\.|\s|-|\|/gi, ' ').trim();
    if (words.length > 28) return null;
    return first.v;
  }

  function parseLabs(input) {
    var raw = deacc(input);
    var lines = raw.split('\n');
    var found = {};   // sigla -> [{v, line, soft}]
    var unknown = [];
    var pending = null, pendingTTL = 0, inRef = false;
    var ctx = null; // 'urina' | 'gaso' | 'bili' | 'tap' | 'ttpa'
    var ctxTTL = 0;

    function put(sig, v, ln, soft) {
      (found[sig] = found[sig] || []).push({ v: v, line: ln, soft: !!soft });
    }

    for (var li = 0; li < lines.length; li++) {
      var orig = lines[li];
      var line = orig.replace(/\s+$/, '');
      var low = line.toLowerCase();
      var trim = low.trim();
      if (!trim) continue;
      if (pendingTTL > 0 && --pendingTTL === 0) pending = null;
      if (ctxTTL > 0 && --ctxTTL === 0 && ctx !== 'urina' && ctx !== 'gaso') ctx = null;

      // seções
      if (RE_URINE.test(trim) && !/\d/.test(trim.replace(/tipo i\b/, ''))) { ctx = 'urina'; pending = null; continue; }
      if (RE_GASO.test(trim) && !/\d/.test(trim)) { ctx = 'gaso'; pending = null; continue; }
      if (ctx === 'urina') {
        var isTitle = line.trim() === line.trim().toUpperCase() && /[A-Z]{4}/.test(line) && !/\d/.test(line);
        if (isTitle && RE_SECTION_EXIT.test(trim) && !/^(hemoglobina|glicose|proteinas|leucocitos|hemacias|densidade|ph|cetona|bilirrubina|urobilinogenio|nitrito|cor|aspecto)/.test(trim)) ctx = null;
        else continue;
      }
      if (ctx === 'gaso' && /^[A-Z ]{5,}$/.test(line.trim()) && RE_SECTION_EXIT.test(trim) && !RE_GASO.test(trim)) ctx = null;

      if (/^\s*(valores? de referencia|valor(?:es)? referencia|referencia|intervalo de referencia|v\.?r\.?)\b/.test(trim)) { inRef = true; continue; }
      if (RE_ADMIN.test(trim)) continue;

      // subitens contextuais
      var sub;
      if (ctx === 'bili' && (sub = /^\s*(total|direta|indireta)\b(.*)$/.exec(low))) {
        var bs = { total: 'BT', direta: 'BD', indireta: 'BI' }[sub[1]];
        var bv = pickValue(sub[2], bs); if (bv) put(bs, bv, li + 1); continue;
      }
      if ((ctx === 'tap' || ctx === 'ttpa') && (sub = /^\s*(tempo(?: do paciente)?|paciente|resultado|segundos)\b(.*)$/.exec(low))) {
        var tv = pickValue(sub[2], ctx.toUpperCase()); if (tv) put(ctx.toUpperCase(), tv, li + 1); continue;
      }

      // resultado de exame-título pendente
      var rm = /^\s*(resultado|result\.?|valor(?: obtido)?)\s*[:.\-]*\s*(.*)$/.exec(low);
      if (rm) {
        inRef = false;
        if (pending) { var pv = pickValue(rm[2], pending); if (pv) { put(pending, pv, li + 1, ctx === 'gaso' && GASO_SOFT[pending]); pending = null; } }
        // "Resultado" pode vir seguido do nome noutra coluna: deixa seguir
        if (!/[a-z]{3}/.test(rm[2].replace(/mg\/dl|g\/dl|meq\/l|mmol\/l|u\/l|ui\/l|ng\/ml|pg\/ml|mm³|mm3|fl|pg|seg(?:undos)?|mil|milhoes/g, ''))) continue;
      }
      if (pending && !inRef && /^\s*[<>≤≥]?\s?\d/.test(low) && !/^\s*\d+(?:[.,]\d+)?\s*(?:a|-|ate)\s*\d/.test(low)) {
        var lv = pickValue(low, pending);
        if (lv) { put(pending, lv, li + 1, ctx === 'gaso' && GASO_SOFT[pending]); pending = null; continue; }
      }

      // procura nomes de exames na linha
      var hits = [];
      reName.lastIndex = 0;
      var m;
      while ((m = reName.exec(low))) {
        var gi = 0; for (var k = 1; k < m.length; k++) if (m[k] !== undefined) { gi = k - 1; break; }
        var a = m.index;
        var pre = low.slice(0, a);
        // o nome precisa iniciar uma "célula": início da linha, após tab, 2+ espaços, | ou ;
        if (!/(^[\s\-*•·>\d.)]*$|\t\s*$|\s{2,}$|[|;]\s*$|:\s*$)/.test(pre)) continue;
        hits.push({ s: pats[gi].s, a: a, b: a + m[0].length });
      }
      reShort.lastIndex = 0;
      var sm;
      while ((sm = reShort.exec(line))) {
        var st = sm[1]; var a3 = sm.index + sm[0].indexOf(st);
        if (hits.some(function (h) { return a3 >= h.a && a3 < h.b; })) continue;
        var sig = shorts.find(function (x) { return x.t === st; }).s;
        var after3 = low.slice(a3 + st.length + sm[2].length, a3 + st.length + 12);
        if (sig === 'CA' && /^\s*(19|125|15|72|27)/.test(after3)) continue; // marcadores tumorais
        hits.push({ s: sig, a: a3, b: a3 + st.length + sm[2].length });
      }
      hits.sort(function (x, y) { return x.a - y.a; });

      if (!hits.length) {
        // possível exame não reconhecido: "Nome .....: 12,3 unidade"
        var um = /^\s*([a-z][a-z .\/\-]{2,40}?)\s*(?:\.{2,}|:|\t|\s{2,})\s*[<>]?\d/.exec(low);
        if (um && !RE_REFWORD.test(um[1]) && !/^(resultado|valor|pagina|total|direta|indireta|tempo|atividade|relacao)/.test(um[1].trim())) unknown.push(orig.trim().slice(0, 70));
        // contexto bilirrubinas / tap / ttpa por título
        if (/^bilirrubinas?(?:\s+(?:totais?\s+e\s+fracoes|e fracoes|total e fracoes))?\s*:?$/.test(trim)) { ctx = 'bili'; ctxTTL = 8; }
        continue;
      }

      var anyVal = false;
      hits.forEach(function (h, i) {
        var end = i + 1 < hits.length ? hits[i + 1].a : low.length;
        var seg = low.slice(h.b, end);
        var v = pickValue(seg, h.s);
        if (v) { put(h.s, v, li + 1, ctx === 'gaso' && GASO_SOFT[h.s]); anyVal = true; }
      });
      if (!anyVal && hits.length === 1 && !/\d/.test(low.replace(/a1c|b12|t4|co2|o2|hco3|19-9/g, ''))) {
        // título de exame isolado: aguarda "Resultado" nas próximas linhas
        pending = hits[0].s; pendingTTL = 10; inRef = false;
        if (/^bilirrubinas?\s*(?:total\s+e\s+fracoes|totais\s+e\s+fracoes|e\s+fracoes)?\s*:?$/.test(trim)) { ctx = 'bili'; ctxTTL = 8; pending = null; }
        if (pending === 'TAP') { ctx = 'tap'; ctxTTL = 8; }
        if (pending === 'TTPA') { ctx = 'ttpa'; ctxTTL = 8; }
      } else if (anyVal) { pending = null; }
    }

    // monta saída
    var dup = [];
    var chosen = {};
    Object.keys(found).forEach(function (sig) {
      var hard = found[sig].filter(function (x) { return !x.soft; });
      var list = hard.length ? hard : found[sig];
      chosen[sig] = list[0];
      var distinct = list.map(function (x) { return x.v; }).filter(function (v, i, arr) { return arr.indexOf(v) === i; });
      if (distinct.length > 1) dup.push(sig + ': ' + distinct.join(' / ') + ' (usado o primeiro: ' + list[0].v + ')');
    });
    if (chosen.NEUT && (chosen.SEG || chosen.BAST)) delete chosen.NEUT;
    var items = ORDER.filter(function (s) { return chosen[s]; }).map(function (s) { return { s: s, v: chosen[s].v, line: chosen[s].line }; });
    return {
      text: items.map(function (x) { return x.s + ' ' + x.v; }).join(' | '),
      items: items,
      duplicates: dup,
      unknown: unknown.filter(function (v, i, a) { return a.indexOf(v) === i; })
    };
  }

  var api = { parseVitals: parseVitals, parseLabs: parseLabs, _findDT: findDT, _periodStart: periodStart };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MI = api;
})(this);
