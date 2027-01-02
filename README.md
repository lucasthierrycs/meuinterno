# meuinterno — versão 1.3 (teste)

Aplicação web estática: `index.html` precisa de `parsers.js`, `leitor.js` e da pasta `lib/`.
Todo o processamento ocorre no navegador; nada é enviado nem armazenado.

- `index.html` — interface (dois módulos independentes: sinais vitais e laboratoriais).
- `parsers.js` — reconhecimento de sinais vitais (datas/horas, tabelas, período 06:00–05:59) e de laudos.
- `leitor.js` — leitura de prints (OCR) e de PDF, com as bibliotecas locais da pasta `lib/` (Tesseract.js, PDF.js). Exige abrir pelo endereço do site, não pelo arquivo salvo.
- `testes.js` — 74 testes com dados fictícios. Rodar: `node testes.js`.

Regras principais
- Prints: cada número é lido três vezes; divergências aparecem em "Leitura incerta" junto da miniatura do print. Nada sai do navegador.
- Período padrão: o mais recente com registros; se o horário atual estiver dentro dele, usa o anterior (já encerrado). Pode ser trocado na lista "Período".
- Registros sem data identificável, valores fora de faixa plausível e PAM/FiO2 são ignorados e listados em "Conferir registros".
- Sinais vitais sem rótulo são deduzidos: 120x80 = PA; decimal = TAX; inteiro 5–30 = FR; inteiro 40–130 = FC. SpO2 e HGT, que caem na faixa da FC, só pela posição habitual. Rótulos escritos prevalecem; valores deduzidos levam * na tabela e os duvidosos ficam fora, com aviso.
- PA em cmHg (ex.: 12x8) é convertida para 120x80, com aviso.
- Laboratoriais: resultados preservados como no laudo; EAS ignorado; eletrólitos da gasometria só entram se não houver dosagem sérica; com datas de coleta diferentes vale a mais recente; linhas não reconhecidas e resultados repetidos aparecem como aviso.
- Faixas de referência reconhecidas não são lidas como resultado; se a linha não permite distinguir (ex.: três números soltos), o valor é marcado para conferência. Na e K impossíveis são recusados, com aviso.
- Resultado fora da referência do próprio laudo pisca em vermelho com a unidade (a unidade não vai na cópia). Sem referência no laudo, o exame não é avaliado.

Antes de uso hospitalar com dados reais: autenticação, controle de acesso, registro de auditoria e adequação à LGPD, além de validação com laudos reais anonimizados do hospital.
