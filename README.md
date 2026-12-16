# meuinterno.hul — versão 1.0 (teste)

Aplicação web estática: abra `index.html` no navegador (precisa de `parsers.js` na mesma pasta).
Todo o processamento ocorre no navegador; nada é enviado nem armazenado.

- `index.html` — interface (dois módulos independentes: sinais vitais e laboratoriais).
- `parsers.js` — reconhecimento de sinais vitais (datas/horas, tabelas, período 06:00–05:59) e de laudos.
- `testes.js` — 23 testes com dados fictícios. Rodar: `node testes.js`.

Regras principais
- Período padrão: o mais recente com registros; se o horário atual estiver dentro dele, usa o anterior (já encerrado). Pode ser trocado na lista "Período".
- Registros sem data identificável, valores fora de faixa plausível e PAM/FiO2 são ignorados e listados em "Conferir registros".
- PA em cmHg (ex.: 12x8) é convertida para 120x80, com aviso.
- Laboratoriais: resultados preservados como no laudo; EAS ignorado; eletrólitos da gasometria só entram se não houver dosagem sérica; linhas não reconhecidas e resultados repetidos aparecem como aviso.

Antes de uso hospitalar com dados reais: autenticação, controle de acesso, registro de auditoria e adequação à LGPD, além de validação com laudos reais anonimizados do hospital.
