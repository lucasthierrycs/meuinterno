/*
 * meuinterno — leitura de prints (OCR) e de PDF.
 * Tudo roda no navegador, com as bibliotecas da pasta lib/. Nenhum arquivo é enviado.
 */
(function (root) {
  'use strict';

  // ------------------------------------------------------------ palavras soltas → texto
  var semAcento = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); };
  var RE_COL_SV = /^(?:data.*|dt\/?h.*|dia|hora.*|hr|p\.?a\.?[smd]?\.?|pni|pani|pressao.*|sist.*|diast.*|f\.?c\.?|freq.*|pulso|f\.?r\.?|resp.*|t\.?|t\.?\s?ax.*|temp.*|sat.*|spo2|so2|hgt|glic.*|dextro|dx|fio2)(?:\s*\(.*\))?$/;
  var RE_COL_DT = /^(?:\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s+\d{1,2}(?::\d{2}|h))?|\d{1,2}:\d{2}|\d{1,2}h)$/;

  function mediana(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[a.length >> 1] : 0; }

  // palavras: [{t, x0, x1, y0, y1}] → linhas de células [{t, x0, x1}]
  function emLinhas(palavras) {
    var ps = palavras.filter(function (p) { return p.t.trim(); });
    var H = mediana(ps.map(function (p) { return p.y1 - p.y0; })) || 1;
    ps.sort(function (a, b) { return (a.y0 + a.y1) - (b.y0 + b.y1); });
    var linhas = [];
    ps.forEach(function (p) {
      var c = (p.y0 + p.y1) / 2, l = null;
      for (var i = linhas.length - 1; i >= 0 && i >= linhas.length - 3; i--) if (Math.abs(linhas[i].c - c) < H * 0.5) { l = linhas[i]; break; }
      if (!l) linhas.push(l = { c: c, p: [] });
      l.p.push(p); l.c += (c - l.c) / l.p.length;
    });
    linhas.sort(function (a, b) { return a.c - b.c; });
    return linhas.map(function (l) {
      l.p.sort(function (a, b) { return a.x0 - b.x0; });
      var cels = [];
      l.p.forEach(function (p) {
        var u = cels[cels.length - 1], vao = u ? p.x0 - u.x1 : 0;
        if (u && vao < H * 0.85) { u.t += (vao > H * 0.12 && !/\s$/.test(u.t) ? ' ' : '') + p.t; u.x1 = Math.max(u.x1, p.x1); }
        else cels.push({ t: p.t, x0: p.x0, x1: p.x1 });
      });
      cels.forEach(function (c) { c.t = c.t.trim().replace(/^-\s+(?=\d{1,2}:\d{2}$|\d{2,3}[x\/]\d{2,3}$)/, ''); });
      return cels;
    });
  }

  // Tabelas: cada célula vai para a coluna do cabeçalho que está acima dela, e célula
  // vazia continua vazia. Sem isso, um campo em branco empurraria os valores de coluna.
  function montarTexto(palavras, ajustar) {
    var grade = null, out = [], tipos = null;
    emLinhas(palavras).forEach(function (cels) {
      var n = cels.map(function (c) { return semAcento(c.t); });
      var nSV = n.filter(function (t) { return RE_COL_SV.test(t); }).length;
      var ehSV = nSV >= 3 && !n.some(function (t) { return /\d{2}/.test(t); });
      var ehDT = n.length >= 2 && n.slice(1).every(function (t) { return RE_COL_DT.test(t); }) && n.filter(function (t) { return RE_COL_DT.test(t); }).length >= 2;
      // linha "22/11/2024  08:00" dentro de uma tabela é registro, não cabeçalho
      if (ehDT && grade && !grade.dt && cels[0].x0 < grade.c[0].x1) ehDT = false;
      if (ehSV || ehDT) {
        var cs = cels.slice();
        if (ehDT && RE_COL_DT.test(n[0])) cs.unshift({ t: '', x0: -1e9, x1: cels[0].x0 - (cels[0].x1 - cels[0].x0) * 0.5 });
        grade = { c: cs, dt: ehDT }; tipos = cs.map(function (c) { return semAcento(c.t); });
        out.push(cs.map(function (c) { return c.t; }).join('\t'));
        return;
      }
      if (!grade || cels.length < 2 || !/\d/.test(n.join(''))) { out.push(cels.map(function (c) { return c.t; }).join('   ')); return; }
      var lin = grade.c.map(function () { return ''; });
      cels.forEach(function (c) {
        var melhor = 0, nota = -Infinity;
        grade.c.forEach(function (g, i) {
          var s = Math.min(c.x1, g.x1) - Math.max(c.x0, g.x0); // sobreposição ou, se negativa, distância
          if (s > nota) { nota = s; melhor = i; }
        });
        lin[melhor] += (lin[melhor] ? ' ' : '') + c.t;
      });
      if (ajustar) lin = lin.map(function (t, i) { return ajustar(t, grade.dt ? semAcento(lin[0]) : tipos[i]); });
      out.push(lin.join('\t'));
    });
    return out.join('\n');
  }

  // ------------------------------------------------------------ trocas típicas do OCR
  function corrigirOCR(t) {
    return t.replace(/[×✕]/g, 'x').replace(/[–—]/g, '-')
      .replace(/(\d)[xX]{1,2}(?=\d)/g, '$1x').replace(/(\d)\/,(?=\d)/g, '$1,').replace(/^Data[l1I](?=Hora)/i, 'Data/')
.replace(/^[sS]{1,2}[pP][oO0?]{0,2}2[zr\d]?(?=:?$)/, 'SpO2').replace(/^H[GS6][TI1l][-.]?$/, 'HGT')
      .replace(/^[-"“”'‘’]+(?=\d{2,3}[x\/]\d{2,3}$)/, '').replace(/^([A-Za-z]{2,})-$/, '$1')
      .replace(/\b(sp|sat|sa|s|pc|p|fi)[0o]2\b/gi, function (m, a) { return a + 'O2'; }).replace(/\bHC[0O]3\b/gi, 'HCO3')
      .replace(/(?<![A-Za-zÀ-ú])[\dOolI|]+(?:[.,x\/:][\dOolI|]+)*(?![A-Za-zÀ-ú])/g, function (m) {
        return (m.match(/\d/g) || []).length * 2 >= m.replace(/[^\dOolI|]/g, '').length ? m.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1') : m;
      });
  }

  // ------------------------------------------------------------ carregamento sob demanda
  var aqui = root.document && root.document.currentScript ? root.document.currentScript.src.replace(/[^\/]*$/, '') : '';
  var pScript = null, pOCR = null, pPDF = null, progresso = null, fase = '';
  function script(u) {
    return new Promise(function (ok, erro) {
      var s = document.createElement('script'); s.src = u; s.onload = ok;
      s.onerror = function () { s.remove(); erro(new Error('falha ao carregar o leitor')); };
      document.head.appendChild(s);
    });
  }
  function temSIMD() {
    try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; }
  }
  function ocr() {
    if (!pOCR) {
      pScript = pScript || script(aqui + 'lib/ocr/tesseract.min.js');
      pOCR = pScript.then(function () {
        return root.Tesseract.createWorker('por', 1, {
          workerPath: aqui + 'lib/ocr/worker.min.js', workerBlobURL: false,
          corePath: aqui + 'lib/ocr/tesseract-core-' + (temSIMD() ? 'simd-' : '') + 'lstm.wasm.js',
          langPath: aqui + 'lib/ocr', cacheMethod: 'none',
          logger: function (m) { if (progresso && m.status === 'recognizing text' && fase === 'texto') progresso('reconhecendo o texto, ' + Math.round(m.progress * 100) + '%'); }
        });
      }).then(function (w) { return w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }).then(function () { return w; }); });
      pOCR.catch(function () { pOCR = null; pScript = null; });
    }
    return pOCR;
  }
  function pdfjs() {
    if (!pPDF) {
      pPDF = import(aqui + 'lib/pdf/pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = aqui + 'lib/pdf/pdf.worker.min.mjs'; return m; });
      pPDF.catch(function () { pPDF = null; });
    }
    return pPDF;
  }

  // ------------------------------------------------------------ imagem
  // Texto em preto sobre branco (inclusive tela escura, faixas e células coloridas), sem a grade da tabela.
  // Devolve { c: canvas na resolução original, alt: altura dos algarismos em pixels }.
  function preparar(fonte, w, h) {
    var esc = Math.min(1, Math.sqrt(12e6 / (w * h))), W = Math.round(w * esc), A = Math.round(h * esc), N = W * A;
    var c = document.createElement('canvas'); c.width = W; c.height = A;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, A); g.imageSmoothingQuality = 'high'; g.drawImage(fonte, 0, 0, W, A);
    var im = g.getImageData(0, 0, W, A), d = im.data, L = new Uint8Array(N), i, x, y, q;
    for (i = 0; i < N; i++) L[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;

    // fundo de cada ponto = cor da área lisa mais próxima
    var R = W > 1700 ? 4 : 3, liso = new Uint8Array(N), lh = new Uint8Array(N), fundo = new Uint8Array(N), dist = new Uint16Array(N).fill(65000);
    for (y = 0; y < A; y++) for (x = 0, q = 0; x < W; x++) { i = y * W + x; q = x && Math.abs(L[i] - L[i - 1]) <= 4 ? q + 1 : 0; if (q >= 2 * R) lh[i - R] = 1; }
    for (x = 0; x < W; x++) for (y = 0, q = 0; y < A; y++) { i = y * W + x; q = lh[i] && y && Math.abs(L[i] - L[i - W]) <= 4 ? q + 1 : 0; if (q >= 2 * R) liso[i - R * W] = 1; }
    for (i = 0; i < N; i++) if (liso[i]) { dist[i] = 0; fundo[i] = L[i]; }
    var pega = function (a, b, k) { if (dist[b] + k < dist[a]) { dist[a] = dist[b] + k; fundo[a] = fundo[b]; } };
    for (y = 0; y < A; y++) for (x = 0; x < W; x++) { i = y * W + x; if (x) pega(i, i - 1, 2); if (y) { pega(i, i - W, 2); if (x) pega(i, i - W - 1, 3); if (x < W - 1) pega(i, i - W + 1, 3); } }
    for (y = A - 1; y >= 0; y--) for (x = W - 1; x >= 0; x--) { i = y * W + x; if (x < W - 1) pega(i, i + 1, 2); if (y < A - 1) { pega(i, i + W, 2); if (x < W - 1) pega(i, i + W + 1, 3); if (x) pega(i, i + W - 1, 3); } }
    var T = new Uint8Array(N); // tinta: 0 = fundo, 255 = contraste máximo
    for (i = 0; i < N; i++) if (dist[i] < 65000) T[i] = Math.min(255, Math.abs(L[i] - fundo[i]) * 255 / Math.max(fundo[i], 255 - fundo[i])); else T[i] = 255 - L[i];

    // bordas de célula: traços longos e finos
    var apaga = [], ini, j, M = 22, limpo = function (k) { return k < 0 || k >= N || T[k] < M; };
    var marca = function (a, passo, n, lado) {
      var F = R + 1, borda = [0.22, 0.5, 0.81].some(function (f) { var k = a + passo * Math.floor(n * f); return limpo(k - lado * F) && limpo(k + lado * F); });
      if (borda) for (j = 0; j < n; j++) apaga.push(a + passo * j);
    };
    for (y = 0; y < A; y++) for (x = 0, ini = -1; x <= W; x++) { q = x < W && T[y * W + x] >= M; if (q && ini < 0) ini = x; else if (!q && ini >= 0) { if (x - ini > 20 * R) marca(y * W + ini, 1, x - ini, W); ini = -1; } }
    for (x = 0; x < W; x++) for (y = 0, ini = -1; y <= A; y++) { q = y < A && T[y * W + x] >= M; if (q && ini < 0) ini = y; else if (!q && ini >= 0) { if (y - ini > 13 * R) marca(ini * W + x, W, y - ini, 1); ini = -1; } }
    for (j = 0; j < apaga.length; j++) T[apaga[j]] = 0;

    // altura dos algarismos, pelas manchas de tinta com proporção de letra
    var visto = new Uint8Array(N), alts = [], pilha = [];
    for (i = 0; i < N; i++) {
      if (visto[i] || T[i] < 90) continue;
      var x0 = W, x1 = 0, y0 = A, y1 = 0; pilha.push(i); visto[i] = 1;
      while (pilha.length) {
        q = pilha.pop(); x = q % W; y = (q - x) / W;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        [x ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W].forEach(function (k) { if (k >= 0 && k < N && !visto[k] && T[k] >= 90) { visto[k] = 1; pilha.push(k); } });
      }
      var lw = x1 - x0 + 1, al = y1 - y0 + 1;
      if (al >= 5 && al <= 120 && lw > al * 0.35 && lw < al * 1.1) alts.push(al);
    }
    alts.sort(function (a, b) { return a - b; });
    for (i = 0; i < N; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = T[i] < 10 ? 255 : 255 - T[i]; d[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
    return { c: c, alt: alts.length ? alts[Math.floor(alts.length * 0.7)] : 10 };
  }

  // Uma leitura com os algarismos na altura pedida; coordenadas devolvidas na escala original.
  function passada(w, im, alvo) {
    var e = Math.min(6, alvo / im.alt), m = 20; e = Math.min(e, Math.sqrt(16e6 / (im.c.width * im.c.height)));
    var c = document.createElement('canvas'); c.width = Math.round(im.c.width * e) + 2 * m; c.height = Math.round(im.c.height * e) + 2 * m;
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high'; g.drawImage(im.c, m, m, c.width - 2 * m, c.height - 2 * m);
    return w.recognize(c, {}, { text: false, blocks: true }).then(function (r) {
      var ps = [];
      (r.data.blocks || []).forEach(function (b) { b.paragraphs.forEach(function (p) { p.lines.forEach(function (l) { l.words.forEach(function (q) {
        var t = corrigirOCR(q.text).replace(/^[|\[\]_"“”=~]+|[|\[\]_"“”=~]+$/g, '');
        if (!t || (/^[^A-Za-z\dÀ-ú]$/.test(t) && !/[<>-]/.test(t))) return;
        ps.push({ t: t, k: q.confidence, x0: (q.bbox.x0 - m) / e, x1: (q.bbox.x1 - m) / e, y0: (q.bbox.y0 - m) / e, y1: (q.bbox.y1 - m) / e });
      }); }); }); });
      return { ps: ps, c: c, e: e, m: m };
    });
  }
  // Terceira leitura: só o recorte da célula, só algarismos e sinais.
  async function recortes(w, L, ps) {
    await w.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789,.x/:<>%-' });
    try {
      for (var i = 0; i < ps.length; i++) {
        if (progresso) progresso('conferindo os números, ' + (i + 1) + ' de ' + ps.length);
        var p = ps[i], f = Math.round(L.e * (p.y1 - p.y0) * 0.35), x = Math.max(0, Math.round(p.x0 * L.e + L.m) - f), y = Math.max(0, Math.round(p.y0 * L.e + L.m) - f);
        var r = await w.recognize(L.c, { rectangle: { left: x, top: y, width: Math.min(L.c.width - x, Math.round((p.x1 - p.x0) * L.e) + 2 * f), height: Math.min(L.c.height - y, Math.round((p.y1 - p.y0) * L.e) + 2 * f) } }, { text: true, blocks: false });
        p.r = corrigirOCR(r.data.text.trim());
      }
    } finally { await w.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' }); }
  }
  // o que outra leitura viu no mesmo lugar
  function noLugar(ps, p) {
    return ps.filter(function (o) {
      return Math.min(o.y1, p.y1) - Math.max(o.y0, p.y0) > 0.4 * Math.min(p.y1 - p.y0, o.y1 - o.y0) && Math.min(o.x1, p.x1) - Math.max(o.x0, p.x0) > 0.4 * Math.min(o.x1 - o.x0, p.x1 - p.x0);
    }).sort(function (a, b) { return a.x0 - b.x0; }).map(function (o) { return o.t; }).join(' ');
  }
  var RE_BEM = /^[<>]?(?:\d{1,3}|\d{1,3}[.,]\d{1,2}|\d{2,3}[x\/]\d{2,3}|\d{1,3}(?:\.\d{3})+|\d{2}:\d{2}|\d{2}\/\d{2}(?:\/\d{2,4})?)%?$/;
  async function lerCanvas(im) {
    fase = 'texto';
    var w = await ocr(), pA = await passada(w, im, 19), pB = await passada(w, im, 23), A = pA.ps, B = pB.ps, duv = [];
    var num = function (t) { return /\d/.test(t); }, nu = function (t) { return t.replace(/[\s:;%]+$|^[\s\-]+(?=\d{1,3}[x\/:])/g, '').replace(/\s/g, ''); };
    // número visto só na segunda leitura entra; sinal solto visto só na primeira sai (sobra de borda)
    B.forEach(function (p) { if (num(p.t) && !noLugar(A, p)) A.push(p); });
    A = A.filter(function (p) { return !/^[^A-Za-z\dÀ-ú<>]+$/.test(p.t) || /[^A-Za-z\dÀ-ú\s]/.test(noLugar(B, p)); });
    // só palavras feitas de números: "T4" e "mm³" não entram na conferência
    var alvo = A.filter(function (p) { var b = noLugar(B, p); return !/[A-Za-wyzÀ-ú]{2}/.test(p.t) && (num(p.t) || /^\S{0,5}\d/.test(b)) && !/^[A-Za-z]{2,}/.test(b + p.t); });
    fase = 'numeros';
    await recortes(w, pB, alvo);
    alvo.forEach(function (p) {
      var ops = [p.t, noLugar(B, p), p.r].filter(Boolean), nota = function (t) {
        return ops.filter(function (o) { return nu(o) === nu(t); }).length * 2 + (RE_BEM.test(nu(t)) ? 3 : 0) + (/\d[.,]\d/.test(t) ? 2 : 0);
      };
      var melhor = ops.slice().sort(function (a, z) { return nota(z) - nota(a); })[0];
      // a vírgula some com facilidade na imagem: se alguma leitura a viu nos mesmos algarismos, vale essa
      var comV = ops.find(function (o) { return !/[.,x\/:]/.test(melhor) && /\d[.,]\d/.test(o) && nu(o).replace(/[.,]/, '') === nu(melhor); });
      if (comV) melhor = comV;
      // "35,38" com outras leituras "35,3" e "35,8": algarismo duplicado (temperatura tem uma casa)
      if (/^(?:3[4-9]|4[01])[.,]\d\d$/.test(nu(melhor)) && /^\d\d[.,]\d$/.test(nu(p.r || ''))) melhor = p.r;
      var outras = ops.filter(function (o, k) { return nu(o) !== nu(melhor) && ops.indexOf(o) === k && RE_BEM.test(nu(o)); });
      var votos = ops.filter(function (o) { return nu(o) === nu(melhor); }).length;
      if (num(melhor) && (outras.length || votos < 2)) duv.push(melhor + (outras.length ? ' (ou ' + outras.join(', ') + ')' : ''));
      p.t = melhor;
    });
    var texto = montarTexto(A, function (t, col) {
      // temperatura sem a vírgula: "365" na coluna de temperatura só pode ser 36,5
      if (/^t(?:\.|\s?ax|emp|$)/.test(col || '') && /^(3[4-9]|4[01])\d$/.test(t)) { duv.push(t + ' (lido como ' + t.slice(0, 2) + ',' + t[2] + ')'); return t.slice(0, 2) + ',' + t[2]; }
      return t;
    });
    return { texto: texto, duvidas: duv, ocr: true };
  }

  function lerImagem(arq) {
    var u = URL.createObjectURL(arq), im = new Image();
    return new Promise(function (ok, erro) {
      im.onload = ok; im.onerror = function () { erro(new Error('não foi possível abrir a imagem')); }; im.src = u;
    }).then(function () { return lerCanvas(preparar(im, im.naturalWidth, im.naturalHeight)); })
      .finally(function () { URL.revokeObjectURL(u); });
  }

  // ------------------------------------------------------------ PDF
  async function lerPDF(arq, aviso) {
    var lib = await pdfjs(), tarefa = lib.getDocument({ data: new Uint8Array(await arq.arrayBuffer()), wasmUrl: aqui + 'lib/pdf/wasm/' }), doc;
    try { doc = await tarefa.promise; } catch (e) {
      throw new Error(e && e.name === 'PasswordException' ? 'o PDF tem senha; abra-o, salve sem senha e anexe de novo' : 'não foi possível abrir o PDF');
    }
    try {
      var r = { texto: '', duvidas: [], ocr: false }, partes = [];
      for (var n = 1; n <= doc.numPages; n++) {
        aviso('página ' + n + ' de ' + doc.numPages);
        var pg = await doc.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        var ps = tc.items.filter(function (i) { return i.str && i.str.trim(); }).map(function (i) {
          var m = lib.Util.transform(vp.transform, i.transform), alt = Math.hypot(m[2], m[3]) || i.height || 8;
          return { t: i.str, x0: m[4], x1: m[4] + i.width, y0: m[5] - alt * 0.8, y1: m[5] + alt * 0.2 };
        });
        if (ps.reduce(function (s, p) { return s + p.t.trim().length; }, 0) >= 40) partes.push(montarTexto(ps));
        else { // página digitalizada
          var v2 = pg.getViewport({ scale: Math.min(3, 2200 / vp.width) }), c = document.createElement('canvas');
          c.width = Math.ceil(v2.width); c.height = Math.ceil(v2.height);
          await pg.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v2 }).promise;
          var o = await lerCanvas(preparar(c, c.width, c.height));
          partes.push(o.texto); r.duvidas = r.duvidas.concat(o.duvidas); r.ocr = true;
        }
      }
      r.texto = partes.join('\n');
      return r;
    } finally { tarefa.destroy(); }
  }

  var ehPDF = function (f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''); };
  var ehImg = function (f) { return /^image\//.test(f.type); };
  function ler(arq, aviso) {
    aviso = aviso || function () {};
    progresso = aviso;
    if (ehPDF(arq)) return lerPDF(arq, aviso);
    if (ehImg(arq)) return lerImagem(arq);
    return Promise.reject(new Error('use imagem ou PDF'));
  }

  var api = { ler: ler, aceita: function (f) { return ehPDF(f) || ehImg(f); }, ehImagem: ehImg, _preparar: preparar, _ocr: ocr, _montarTexto: montarTexto, _corrigirOCR: corrigirOCR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Leitor = api;
})(typeof window !== 'undefined' ? window : this);
