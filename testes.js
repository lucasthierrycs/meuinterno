// Testes com dados 100% fictícios. Rodar: node testes.js
const MI = require('./parsers.js');
let ok = 0, fail = 0;
function eq(nome, got, exp) {
  if (got === exp) { ok++; console.log('  ok   ' + nome); }
  else { fail++; console.log('  FALHA ' + nome + '\n     obtido:   ' + got + '\n     esperado: ' + exp); }
}
const REF = new Date(2024, 10, 23, 10, 0); // 23/11/2024 10:00

console.log('\nSINAIS VITAIS');

// 1. Linhas com rótulos, bordas da janela
eq('bordas 06:00 / 05:59 (registros por linha)', MI.parseVitals(`
22/11/2024 05:59 PA: 200x120 mmHg FC: 140 bpm   (fora: antes das 06:00)
22/11/2024 06:00 PA: 90x50 mmHg FC: 57 bpm FR: 16 irpm Tax: 35,3 °C SpO2: 94% HGT: 91 mg/dL
22/11/2024 14:00 PA: 148x93 mmHg FC: 89 bpm FR: 22 irpm Tax: 38,2 °C SpO2: 98% HGT: 133 mg/dL
23/11/2024 02:00 PA: 120x80 FC 70 FR 18 TAX 36,8 SpO2 96
23/11/2024 05:59 PA 110x70 FC 66 FR 20 Tax 36.5 SatO2 97 HGT 120
23/11/2024 06:00 PA: 60x30 FC 40 (fora: período seguinte)
`, { ref: REF }).text, 'SSVV: PAS 90-148 | PAD 50-93 | FC 57-89 | FR 16-22 | TAX 35,3-38,2 | SPO2 94-98 | HGT 91-133');

// 2. Tabela com tabulação (cópia de grade do prontuário), células vazias
eq('tabela com tabulação e células vazias', MI.parseVitals(
  'Data/Hora\tPAS\tPAD\tFC\tFR\tTAX\tSpO2\tHGT\tResponsável\n' +
  '22/11/2024 06:00\t130\t80\t88\t20\t36,1\t95\t\tTéc. Fulana\n' +
  '22/11/2024 12:00\t\t\t\t\t\t\t180\tTéc. Fulana\n' +
  '22/11/2024 18:00\t142\t91\t102\t24\t37,9\t92\t\tTéc. Beltrana\n' +
  '23/11/2024 00:00\t118\t72\t76\t18\t36,4\t97\t140\tTéc. Beltrana\n' +
  '23/11/2024 06:30\t99\t60\t60\t16\t36,0\t99\t99\tTéc. Ciclana\n', { ref: REF }).text,
  'SSVV: PAS 118-142 | PAD 72-91 | FC 76-102 | FR 18-24 | TAX 36,1-37,9 | SPO2 92-97 | HGT 140-180');

// 3. Tabela separada por espaços irregulares, PA combinada, data e hora em colunas
eq('tabela com espaços, PA combinada, data/hora em colunas', MI.parseVitals(`
Data        Hora     PA         FC    FR    Temp   SatO2   Glicemia
22/11/24    08:00    120x80     80    18    36,5   97      110
22/11/24    20:00    100/60     95    20    37,2   95      -
23/11/24    04:00    135x85     72    16    36,9   96      150
23/11/24    08:00    90x40      130   30    39,0   88      300
`, { ref: REF }).text, 'SSVV: PAS 100-135 | PAD 60-85 | FC 72-95 | FR 16-20 | TAX 36,5-37,2 | SPO2 95-97 | HGT 110-150');

// 4. Blocos: data/hora numa linha, parâmetros em linhas seguintes, nomes por extenso, ano ausente
eq('blocos por extenso, sem ano, "às 08h"', MI.parseVitals(`
Sinais vitais - 22/11 às 08h
Pressão arterial: 12x8 mmHg
Frequência cardíaca: 82 bpm
Frequência respiratória: 19 irpm
Temperatura axilar: 36,7 ºC
Saturação de O2: 95 %
Glicemia capilar: 102 mg/dL
Registrado por: Enf. Fictícia em 22/11/2024 08:20

Sinais vitais - 23/11 às 03h30
Pressão arterial: 14x9 mmHg
Frequência cardíaca: 96 bpm
Temperatura axilar: 37,8 ºC
Saturação de O2: 93 %
`, { ref: REF }).text, 'SSVV: PAS 120-140 | PAD 80-90 | FC 82-96 | FR 19 | TAX 36,7-37,8 | SPO2 93-95 | HGT 102');

// 5. Data em uma linha, horários isolados abaixo; virada de dia via nova data
eq('data como título e horários isolados', MI.parseVitals(`
22/11/2024
06:00  PA 110x70  FC 72  FR 18  T 36,4  Sat 96%
18:00  PA 130x85  FC 90  FR 20  T 37,1  Sat 94%
23/11/2024
05:00  PA 125x75  FC 80  FR 22  T 36,9  Sat 95%  HGT 210
07:00  PA 160x100 FC 120 FR 28  T 38,9  Sat 85%  HGT 400
`, { ref: REF }).text, 'SSVV: PAS 110-130 | PAD 70-85 | FC 72-90 | FR 18-22 | TAX 36,4-37,1 | SPO2 94-96 | HGT 210');

// 6. Hora antes da data, formato ISO e por extenso, PAS/PAD separadas
eq('hora antes da data, ISO, PAS/PAD separadas', MI.parseVitals(`
08:15 - 22/11/2024 | PAS 101 | PAD 61 | FC 77 | FR 17 | Tax 36,2 | SpO2 98 | HGT 95
2024-11-22 23:40 PAS 121 PAD 79 FC 81 FR 19 Tax 36,6 SpO2 97
22 de novembro de 2024, 06h05: PAS 111 PAD 66 FC 74
`, { ref: REF }).text, 'SSVV: PAS 101-121 | PAD 61-79 | FC 74-81 | FR 17-19 | TAX 36,2-36,6 | SPO2 97-98 | HGT 95');

// 7. Parâmetros ausentes não aparecem; PAM e FiO2 ignorados
eq('ausentes omitidos; PAM e FiO2 ignorados', MI.parseVitals(`
22/11/2024 10:00 PA 120x70 PAM 87 FC 88 FiO2 40%
22/11/2024 16:00 PA 110x60 PAM 77 FC 92 FiO2 35%
`, { ref: REF }).text, 'SSVV: PAS 110-120 | PAD 60-70 | FC 88-92');

// 8. Tabela transposta (horários nas colunas)
eq('tabela transposta', MI.parseVitals(
  'Parâmetro\t22/11/2024 06:00\t22/11/2024 14:00\t23/11/2024 02:00\t23/11/2024 06:00\n' +
  'PA\t120x80\t130x85\t115x70\t180x110\n' +
  'FC\t80\t88\t76\t130\n' +
  'FR\t18\t20\t16\t30\n' +
  'Tax\t36,5\t37,0\t36,8\t39,5\n' +
  'SpO2\t96\t95\t97\t80\n', { ref: REF }).text,
  'SSVV: PAS 115-130 | PAD 70-85 | FC 76-88 | FR 16-20 | TAX 36,5-37,0 | SPO2 95-97');

// 9. Virada de ano sem ano informado
eq('virada de ano sem ano', MI.parseVitals(`
31/12 10:00 PA 120x80 FC 80
01/01 04:00 PA 140x90 FC 100
01/01 07:00 PA 200x100 FC 150
`, { ref: new Date(2025, 0, 1, 9, 0) }).text, 'SSVV: PAS 120-140 | PAD 80-90 | FC 80-100');

// 10. Escolha manual de período e lista de períodos
const r10 = MI.parseVitals(`
21/11/2024 10:00 FC 60
22/11/2024 10:00 FC 70
23/11/2024 10:00 FC 80
`, { ref: REF });
eq('período padrão = último encerrado', r10.periodLabel, '22/11 06:00 → 23/11 05:59');
eq('períodos listados', r10.periods.map(p => p.key).join(','), '2024-11-21,2024-11-22,2024-11-23');
eq('período escolhido manualmente', MI.parseVitals('21/11/2024 10:00 FC 60\n22/11/2024 10:00 FC 70', { ref: REF, period: '2024-11-21' }).text, 'SSVV: FC 60');

// 11. Registros sem data
const r11 = MI.parseVitals('PA 120x80 FC 80', { ref: REF });
eq('sem data → nada calculado', r11.text, '');
eq('sem data → aviso', r11.warnings.some(w => /sem data/.test(w)), true);

// 12. Valores com texto extra / ruído do prontuário
eq('ruído do prontuário', MI.parseVitals(`
HOSPITAL FICTÍCIO - Prontuário 000000 - Paciente: TESTE DA SILVA   Nascimento: 01/01/1950
Leito 12  Data impressão: 23/11/2024 09:41
-----------------------------------------------
Data: 22/11/2024 Hora: 10:00
PA: 132 x 84 mmHg; FC: 91bpm; FR: 21irpm; TAX: 37,4ºC; SpO2: 93% (ar ambiente); Dor: 3/10
Observação: paciente consciente, orientado.
Data: 22/11/2024 Hora: 22:00
PA: 118 x 76 mmHg; FC: 84bpm; FR: 18irpm; TAX: 36,8ºC; SpO2: 95% (O2 2 L/min); Dor: 0/10
`, { ref: REF }).text, 'SSVV: PAS 118-132 | PAD 76-84 | FC 84-91 | FR 18-21 | TAX 36,8-37,4 | SPO2 93-95');


// 13. Segundos e ordem decrescente (mais recente primeiro)
eq('segundos e ordem decrescente', MI.parseVitals(`
23/11/2024 06:00:00  FC 150  FR 35
23/11/2024 05:59:59  FC 61   FR 14
22/11/2024 12:30:15  FC 99   FR 25
22/11/2024 06:00:00  FC 70   FR 18
22/11/2024 05:59:59  FC 30   FR 5
`, { ref: REF }).text, 'SSVV: FC 61-99 | FR 14-25');

// 14. Datas administrativas não criam registros
const r14 = MI.parseVitals(`Paciente: TESTE  Nascimento: 01/01/1950  Internação: 20/11/2024 14:00
22/11/2024 09:00 FC 77`, { ref: REF });
eq('datas administrativas ignoradas', r14.periods.length + ' ' + r14.text, '1 SSVV: FC 77');

console.log('\nLABORATORIAIS');

const laudo1 = `
LABORATÓRIO FICTÍCIO DE ANÁLISES CLÍNICAS
Paciente: FULANO DE TESTE            Prontuário: 0000000
Médico solicitante: Dr. Exemplo      CRM 00000
Data da coleta: 22/11/2024 06:10     Data de liberação: 22/11/2024 10:22

HEMOGRAMA COMPLETO
Material: Sangue total (EDTA)
Método: Automatizado / microscopia

ERITROGRAMA                    Resultado            Valores de Referência
Hemácias.............:         2,89 milhões/mm³     4,50 a 5,90 milhões/mm³
Hemoglobina..........:         9,1 g/dL             13,0 a 17,0 g/dL
Hematócrito..........:         28,5 %               40,0 a 50,0 %
VCM..................:         98,6 fL              80,0 a 100,0 fL
HCM..................:         31,5 pg              27,0 a 32,0 pg
CHCM.................:         31,9 g/dL            32,0 a 36,0 g/dL
RDW..................:         14,2 %               11,5 a 14,5 %

LEUCOGRAMA
Leucócitos...........:         4110 /mm³            3.500 a 10.000 /mm³
  Mielócitos.........:         0 %     0 /mm³       0 %
  Metamielócitos.....:         0 %     0 /mm³       0 %
  Bastonetes.........:         0 %     0 /mm³       0 a 5 %
  Segmentados........:         57 %    2.343 /mm³   45 a 70 %
Eosinófilos..........:         9 %     370 /mm³     1 a 5 %
Basófilos............:         0 %     0 /mm³       0 a 1 %
Monócitos............:         13 %    534 /mm³     2 a 10 %
Linfócitos...........:         21 %    863 /mm³     20 a 40 %

PLAQUETAS............:         148000 /mm³          150.000 a 450.000 /mm³

                                                    Página 1 de 3
-------------------------------------------------------------------------
LABORATÓRIO FICTÍCIO DE ANÁLISES CLÍNICAS
Paciente: FULANO DE TESTE            Prontuário: 0000000

UREIA
Material: Soro
Método: Enzimático UV
Resultado: 149 mg/dL
Valores de referência: 15 a 40 mg/dL

CREATININA
Material: Soro
Método: Jaffé cinético
Resultado: 5,47 mg/dL
Valores de referência:
Homens: 0,70 a 1,30 mg/dL
Mulheres: 0,60 a 1,10 mg/dL
Resultado anterior: 4,98 mg/dL em 20/11/2024

SÓDIO ............................ 138 mEq/L        (136 a 145)
MAGNÉSIO ......................... 1,90 mg/dL       (1,6 a 2,6)
                                                    Página 2 de 3
-------------------------------------------------------------------------
PROTEÍNA C REATIVA
Resultado: 5,85 mg/dL
Valor de referência: inferior a 0,5 mg/dL
Nota: resultados acima de 1,0 mg/dL sugerem processo inflamatório.
Liberado eletronicamente por: Bioquímica Fictícia - CRF 00000
                                                    Página 3 de 3
`;
eq('laudo multipágina (exemplo do pedido)', MI.parseLabs(laudo1).text,
  'ERIT 2,89 | HB 9,1 | HT 28,5 | VCM 98,6 | HCM 31,5 | CHCM 31,9 | RDW 14,2 | LEU 4110 | MIELO 0 | META 0 | BAST 0 | SEG 57 | EOS 9 | BASO 0 | MONO 13 | LINF 21 | PLAQ 148000 | UR 149 | CR 5,47 | NA 138 | MG 1,90 | PCR 5,85');

const laudo2 =
  'Exame\tResultado\tUnidade\tValor de referência\n' +
  'Potássio\t5,8\tmEq/L\t3,5 a 5,1\n' +
  'Sódio\t131\tmEq/L\t136 a 145\n' +
  'Cálcio total\t8,2\tmg/dL\t8,6 a 10,2\n' +
  'Cálcio iônico\t1,05\tmmol/L\t1,12 a 1,32\n' +
  'Fósforo\t6,1\tmg/dL\t2,5 a 4,5\n' +
  'Fosfatase alcalina\t210\tU/L\t40 a 129\n' +
  'TGO (AST)\t45\tU/L\taté 40\n' +
  'TGP (ALT)\t62\tU/L\taté 41\n' +
  'Gama GT\t88\tU/L\t8 a 61\n' +
  'Bilirrubina total\t1,8\tmg/dL\taté 1,2\n' +
  'Bilirrubina direta\t0,9\tmg/dL\taté 0,3\n' +
  'Bilirrubina indireta\t0,9\tmg/dL\taté 0,9\n' +
  'Amilase\t95\tU/L\t28 a 100\n' +
  'Lipase\t< 10\tU/L\t13 a 60\n' +
  'Ureia\t60\tmg/dL\t15 a 40\n' +
  'Creatinina\t1,32\tmg/dL\t0,7 a 1,3\n' +
  'Magnésio\t2,1\tmg/dL\t1,6 a 2,6\n' +
  'Lactato\t2,4\tmmol/L\t0,5 a 2,2\n' +
  'Albumina\t2,9\tg/dL\t3,5 a 5,2\n';
eq('tabela com tabulação (ordem fixa + outros)', MI.parseLabs(laudo2).text,
  'UR 60 | CR 1,32 | NA 131 | K 5,8 | MG 2,1 | CA 8,2 | P 6,1 | TGO 45 | TGP 62 | GGT 88 | FA 210 | BT 1,8 | BD 0,9 | BI 0,9 | AMIL 95 | LIP < 10 | CA I 1,05 | ALB 2,9 | LAC 2,4');

const laudo3 = `
BILIRRUBINAS TOTAL E FRAÇÕES
Total ......: 2,30 mg/dL   (até 1,20)
Direta .....: 1,10 mg/dL   (até 0,30)
Indireta ...: 1,20 mg/dL   (até 0,90)

TEMPO DE PROTROMBINA
Tempo do paciente: 14,2 segundos
Atividade: 72 %
RNI: 1,25

URINA TIPO I (EAS)
EXAME FÍSICO
Densidade: 1.020
pH: 6,0
EXAME QUÍMICO
Proteínas: Ausente
Glicose: Ausente
Hemoglobina: ++
SEDIMENTOSCOPIA
Leucócitos: 25 p/campo
Hemácias: 10 p/campo

GASOMETRIA ARTERIAL
pH ............ 7,31
pCO2 .......... 30,2 mmHg
pO2 ........... 88 mmHg
HCO3 .......... 15,1 mmol/L
BE ............ -9,8 mmol/L
SatO2 ......... 96,0 %
Sódio ......... 140 mmol/L
Potássio ...... 4,9 mmol/L

POTÁSSIO
Resultado: 5,1 mEq/L
`;
eq('frações, coagulação, EAS ignorado, gasometria', MI.parseLabs(laudo3).text,
  'NA 140 | K 5,1 | BT 2,30 | BD 1,10 | BI 1,20 | TAP 14,2 | RNI 1,25 | PH 7,31 | PCO2 30,2 | PO2 88 | HCO3 15,1 | BE -9,8 | SATO2 96,0');

// Siglas curtas e duas colunas na mesma linha; valores preservados como no laudo
eq('siglas curtas e 2 exames por linha', MI.parseLabs(`
Hb: 10,4 g/dL    Ht: 31 %
Leucócitos: 12.300 /mm³    Plaquetas: 98.000 /mm³
Na: 135  K: 3,2  Mg: 1,5
Ur: 42   Cr: 0,9
PCR: 12,4 mg/L
TGO: 30 U/L   TGP: 28 U/L
`).text, 'HB 10,4 | HT 31 | LEU 12.300 | PLAQ 98.000 | UR 42 | CR 0,9 | NA 135 | K 3,2 | MG 1,5 | TGO 30 | TGP 28 | PCR 12,4');

// Não inventar: laudo sem resultados
eq('laudo sem valores → vazio', MI.parseLabs(`
HEMOGRAMA COMPLETO
Material: Sangue total
Exame em andamento. Resultado a ser liberado.
`).text, '');

// Diferencial com absoluto antes do percentual
eq('diferencial com absoluto antes do %', MI.parseLabs(`
Leucócitos  8.000 /mm³
Segmentados  5.600 /mm³  70 %
Linfócitos   1.600 /mm³  20 %
`).text, 'LEU 8.000 | SEG 70 | LINF 20');

// ---- Na e K: o limite da referência nunca pode virar resultado
const K = t => MI.parseLabs(t).text;
eq('K: faixa antes do resultado', K('Potássio   3,5 a 5,0 mEq/L   3,1'), 'K 3,1');
eq('K: faixa com traço', K('Potássio   3,5 - 5,0   3,1 mEq/L'), 'K 3,1');
eq('K: faixa quebrada em duas linhas', K('POTÁSSIO\nde 3,5 a\n5,0 mEq/L\nResultado 3,1'), 'K 3,1');
eq('K: "Valores normais" não é resultado', K('POTÁSSIO\nValores normais: 3,5 a 5,0\nResultado: 3,1'), 'K 3,1');
eq('K: resultado depois de traço', K('Potássio 3,1 mEq/L - 3,5 a 5,0'), 'K 3,1');
eq('K: sinalização A de alto', K('Potássio 5,8 A 3,5 a 5,0'), 'K 5,8');
eq('K: resultado e "até"', K('Potássio 3,1 mEq/L até 5,0'), 'K 3,1');
eq('coluna de referência antes do resultado', K('Exame\tValor de Referência\tResultado\nPotássio\t3,5 - 5,0\t3,1\nSódio\t136 - 145\t128'), 'NA 128 | K 3,1');
eq('siglas com um espaço', K('Na 128 K 3,1 Mg 1,9 Cr 1,2'), 'CR 1,2 | NA 128 | K 3,1 | MG 1,9');
eq('nomes numa linha, valores na outra', K('Sódio\tPotássio\tMagnésio\n128\t3,1\t1,9'), 'NA 128 | K 3,1 | MG 1,9');
eq('"Dosagem de"', K('DOSAGEM DE POTÁSSIO\nResultado: 3,1 mEq/L\nDOSAGEM DE SÓDIO: 128'), 'NA 128 | K 3,1');
eq('sódio urinário não entra', K('SÓDIO URINÁRIO\nResultado: 40\nSÓDIO, URINA: 41\nSÓDIO\nResultado: 128'), 'NA 128');
eq('colunas por data: usa a mais recente', K('Exame\t20/11\t21/11\t22/11\nPotássio\t5,0\t4,1\t3,1'), 'K 3,1');
const semK = MI.parseLabs('Potássio   3,5 a 5,0');
eq('só a referência: nada inventado, com aviso', semK.text + '|' + semK.missing.join(), '|K');
eq('número impossível é recusado', MI.parseLabs('Potássio: 128').rejected.length + MI.parseLabs('Potássio: 128').text, '1');
eq('resultado de outro exame não vira K', K('POTÁSSIO\nEM ANDAMENTO\nOSMOLARIDADE\nResultado: 5,0'), '');

// ---- o valor de referência nunca vira resultado (qualquer exame, formato e disposição)
eq('o 3 de "/mm3" não é resultado', K('Leucócitos   4.000 a 11.000 /mm3   15.300 /mm3'), 'LEU 15.300');
eq('só a referência em /mm3', K('Leucócitos: 4.000 a 11.000 /mm3'), '');
eq('unidade nos dois limites', K('Ferritina   30 ng/mL a 400 ng/mL   900 ng/mL'), 'FERRITINA 900');
eq('"<" antes do resultado', K('PCR\t< 5,0 mg/L\t48,2 mg/L'), 'PCR 48,2');
eq('"<" na linha anterior ao resultado', K('PROTEÍNA C REATIVA\n< 5,0 mg/L\n48,2 mg/L'), 'PCR 48,2');
eq('"<" como resultado continua valendo', K('Lipase < 10 U/L   13 a 60\nPCR\nResultado: < 0,5 mg/dL\nValor de referência: até 1,0'), 'LIP < 10 | PCR < 0,5');
eq('percentual da referência não substitui o resultado', K('Segmentados   82   < 70 %'), 'SEG 82');
eq('referência única com "%" e absoluto', K('Segmentados  5,6 mil/mm³  70 %'), 'SEG 70');
eq('mínimo e máximo em colunas separadas', K('Exame\tReferência\tResultado\nPotássio\t3,5\t5,0\t3,1'), 'K 3,1');
eq('referência entre parênteses longa', K('Hemoglobina (Homens: 13,0 a 17,0 g/dL; Mulheres: 12,0 a 16,0 g/dL): 9,1 g/dL'), 'HB 9,1');
eq('rótulo e faixa antes do resultado', K('Creatinina  VR: 0,70 a 1,30  2,4 mg/dL'), 'CR 2,4');
const avisa = t => { const r = MI.parseLabs(t); return r.doubts.length + r.missing.length + r.rejected.length > 0; };
eq('linha ambígua gera aviso', avisa('Magnésio   1,6   2,6   1,2 mg/dL') + ' ' + avisa('Ferritina   < 400 ng/mL'), 'true true');
eq('laudos comuns não geram dúvida', [laudo1, laudo2, laudo3].map(x => MI.parseLabs(x).doubts.length).join(), '0,0,0');
{
  const exs = [['Potássio', 'K', '3,1', '3,5', '5,0', 'mEq/L'], ['Creatinina', 'CR', '2,4', '0,70', '1,30', 'mg/dL'], ['Plaquetas', 'PLAQ', '98.000', '150.000', '450.000', '/mm3'],
    ['Hemácias', 'ERIT', '2,89', '4,50', '5,90', 'milhões/mm³'], ['Segmentados', 'SEG', '82', '45', '70', '%'], ['Troponina I', 'TROP', '55,2', '3', '14', 'ng/L'], ['TSH', 'TSH', '7,9', '0,4', '4,3', 'µUI/mL']];
  const refs = [(l, h, u) => `${l} a ${h} ${u}`, (l, h, u) => `${l} ${u} a ${h} ${u}`, (l, h, u) => `${l} ${u} - ${h} ${u}`, (l, h) => `${l}-${h}`, (l, h) => `${l} – ${h}`, (l, h) => `(${l} ~ ${h})`, (l, h) => `${l} / ${h}`,
    (l, h, u) => `entre ${l} e ${h} ${u}`, (l, h, u) => `Até ${h} ${u}`, (l, h, u) => `< ${h} ${u}`, (l, h, u) => `<= ${h} ${u}`, (l, h, u) => `Inferior ou igual a ${h} ${u}`, (l, h, u) => `Menor do que ${h} ${u}`,
    (l, h, u) => `Abaixo de ${h} ${u}`, (l, h, u) => `Acima de ${l} ${u}`, (l, h) => `Mín: ${l} Máx: ${h}`, (l, h) => `VR: ${l} a ${h}`];
  const disp = [(n, v, u, r) => `${n}   ${v} ${u}   ${r}`, (n, v, u, r) => `${n}: ${v} ${u} ${r}`, (n, v, u, r) => `${n}\t${v}\t${r}\t${u}`, (n, v, u, r) => `${n}   ${v} *   ${r}`, (n, v, u, r) => `${n}   ${r}   ${v} ${u}`,
    (n, v, u, r) => `${n}\t${r}\t${v}\t${u}`, (n, v, u, r) => `${n}\n${v}\n${u}\n${r}`, (n, v, u, r) => `${n}\n${r}\n${v} ${u}`, (n, v, u, r) => `${n}\nValor de referência:\n${r}\n${v} ${u}`,
    (n, v, u, r) => `${n}\nValor de referência: ${r}\nResultado: ${v} ${u}`, (n, v, u, r) => `${n} Valor de referência: ${r} Resultado: ${v} ${u}`];
  const ruins = []; let n = 0;
  exs.forEach(e => refs.forEach(r => disp.forEach(d => { n++; const t = d(e[0], e[2], e[5], r(e[3], e[4], e[5])), o = K(t); if (o !== e[1] + ' ' + e[2]) ruins.push(JSON.stringify(t) + ' → ' + o); })));
  eq(n + ' combinações de exame, referência e disposição', ruins.slice(0, 5).join('\n'), '');
}

// ---- fora da referência
const st = t => MI.parseLabs(t).items.map(i => [i.s, i.v, i.u, i.st].join(' ').trim()).join(' | ');
eq('alto, baixo e normal', st('Potássio 5,8 mEq/L 3,5 a 5,1\nSódio 131 mEq/L 136 a 145\nMagnésio 2,1 mg/dL 1,6 a 2,6'), 'NA 131 mEq/L baixo | K 5,8 mEq/L alto | MG 2,1 mg/dL normal');
eq('referência em linha própria', st('PROTEÍNA C REATIVA\nResultado: 5,85 mg/dL\nValor de referência: inferior a 0,5 mg/dL'), 'PCR 5,85 mg/dL alto');
eq('"até" com e sem alteração', st('TGO 45 U/L até 40\nTGP 30 U/L até 41'), 'TGO 45 U/L alto | TGP 30 U/L normal');
eq('milhar no laudo', st('Leucócitos 12.300 /mm³ 3.500 a 10.000\nPlaquetas 148000 /mm³ 150.000 a 450.000'), 'LEU 12.300 /mm³ alto | PLAQ 148000 /mm³ baixo');
eq('sexo: fora só de uma das faixas', st('HEMOGLOBINA\nResultado: 12,5 g/dL\nHomens: 13,0 a 17,0\nMulheres: 12,0 a 16,0'), 'HB 12,5 g/dL depende');
eq('faixa infantil é ignorada', st('SÓDIO\nResultado: 138 mEq/L\n1 a 12 anos: 140 a 150\nAdultos: 136-145 mEq/L'), 'NA 138 mEq/L normal');
eq('sem referência não é avaliado', st('Sódio: 120 mEq/L'), 'NA 120 mEq/L');

// ---- sinais vitais sem rótulo
const V = t => MI.parseVitals(t, { ref: REF });
const d = '22/11/2024 08:00 ', cheio = 'SSVV: PAS 120 | PAD 80 | FC 78 | FR 18 | TAX 36,5 | SPO2 97';
eq('sem rótulo, ordem habitual', V(d + '120x80 78 18 36,5 97').text, cheio);
eq('sem rótulo, temperatura no meio', V(d + '120/80\t36,5\t78\t18\t97\tTéc. Fulana').text, cheio);
eq('sem rótulo, com glicemia', V(d + '120x80 78 18 36,5 97 240').text, cheio + ' | HGT 240');
eq('PAS e PAD em colunas separadas', V(d + '120 80 78 18 36,5 97').text, cheio);
eq('um valor por linha', V('22/11/2024 08:00\n120x80\n78\n18\n36,5\n97').text, cheio);
eq('tabela transposta sem rótulo', V('22/11/2024 06:00\t22/11/2024 14:00\n120x80\t130x85\n80\t88\n18\t20\n36,5\t37,0\n96\t95').text, 'SSVV: PAS 120-130 | PAD 80-85 | FC 80-88 | FR 18-20 | TAX 36,5-37,0 | SPO2 95-96');
eq('rótulo prevalece sobre a dedução', V(d + '120x80 SpO2 97 78 18 36,5').text, cheio);
eq('O2, dor e PAM não entram', V(d + '120x80 (93) 78 18 36,5 97% O2 2 L/min Dor 3/10').text, cheio);
eq('leito, idade e página não entram', V('Leito 12\nIdade 74 anos\n' + d + '120x80 78 18 36,5 97\nPágina 1 de 2').text, cheio);
const duv = V(d + '120x80 18 36,5 97');
eq('97 sem FC: não adivinha, avisa', duv.text + ' ' + duv.warnings.some(w => /segurança 97/.test(w)), 'SSVV: PAS 120 | PAD 80 | FR 18 | TAX 36,5 true');
eq('FC acima de 130 sem rótulo: não troca pela SpO2', V(d + '120x80 145 22 37,0 97').text, 'SSVV: PAS 120 | PAD 80 | FR 22 | TAX 37,0');

// ---- prints e PDF: montagem do texto a partir das posições (o OCR em si é conferido no navegador)
console.log('\nPRINTS E PDF');
const LT = require('./leitor.js');
const pal = linhas => linhas.flatMap((l, i) => l.map(([x, t]) => ({ t, x0: x, x1: x + t.length * 6, y0: i * 20, y1: i * 20 + 10 })));
const g1 = LT._montarTexto(pal([[[0, 'Data/Hora'], [120, 'PA'], [200, 'FC'], [250, 'Tax'], [300, 'HGT']], [[0, '22/11/2024'], [63, '08:00'], [120, '120x80'], [250, '36,5']], [[0, '22/11/2024'], [63, '12:00'], [300, '180']]]));
eq('célula vazia não empurra os valores de coluna', V(g1).text, 'SSVV: PAS 120 | PAD 80 | TAX 36,5 | HGT 180');
const g2 = LT._montarTexto(pal([[[0, '22/11/2024']], [[0, 'Sinal'], [100, '08:00'], [160, '12:00'], [220, '02:00']], [[0, 'FC'], [100, '80'], [220, '95']], [[0, 'HGT'], [160, '180']]]));
eq('horários no alto, com célula vazia e virada do dia', V(g2).text + ' ' + V(g2).records.map(r => r.ts.getDate()).join(), 'SSVV: FC 80-95 | HGT 180 22,22,23');
eq('trocas típicas do OCR', ['118Xx72', '37/,1', 'Sspo2', 'SpO2:', '1O2', 'pC02', 'HC03'].map(LT._corrigirOCR).join(' '), '118x72 37,1 SpO2 SpO2: 102 pCO2 HCO3');

console.log('\n' + ok + ' ok, ' + fail + ' falha(s)');
process.exit(fail ? 1 : 0);
