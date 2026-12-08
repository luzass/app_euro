import assert from 'node:assert/strict'
import {parseDisparoBaseRows,parseDisparoRows,disparoCpf,disparoPhone,disparoDate,canAccessDisparos,disparoFileKey} from '../src/lib/disparos.ts'
const defaults={mensagem:'',versao:'',status:'planejado',enviado_em:''}
const headers=['Candidato','CPF','Contato_Principal','Contato_2','Curso','Campus','Onda','Score','Forma_Ingresso']
const old=['Pessoa fictícia','012.345.678-90','',61999990000,'DIREITO','Asa Sul','Onda 1',75,'ENEM']
let parsed=parseDisparoRows([headers,old,old,[]],defaults)
assert.equal(parsed.rows.length,1);assert.equal(parsed.duplicates,1);assert.equal(parsed.blanks,1)
assert.equal(parsed.rows[0].cpf,'01234567890');assert.equal(parsed.rows[0].telefone,'61999990000');assert.equal(parsed.rows[0].status,'planejado');assert.equal(parsed.rows[0].enviado_em,null)
assert.equal(parsed.rows[0].dados.score,'75');assert.equal(parsed.rows[0].dados.forma_ingresso,'ENEM')
assert.equal(parseDisparoBaseRows([headers,old]).rows[0].status,'planejado')
assert.throws(()=>parseDisparoBaseRows([['CPF','Status','Mensagem','Enviado em'],['12345678909','enviado','Olá','2026-11-10T09:00']]),/somente referência/)
const metadata=parseDisparoRows([['CPF','Motivo_Sem_Score','Faixa_na_Inscricao','Indice_Idade','Etapa'],['12345678909','Pouco histórico','18 a 24 anos',0.5,'INSCRITO']],defaults).rows[0].dados
assert.equal(metadata.motivo_sem_score,'Pouco histórico');assert.equal(metadata.indice_idade,'0.5');assert.equal(metadata.etapa,'INSCRITO')
const send={mensagem:'Olá [nome], podemos esclarecer uma dúvida sobre o curso?',versao:'Consultiva A',status:'enviado',enviado_em:'2026-11-10T09:30',tom:'Consultivo'}
parsed=parseDisparoRows([headers,old],send)
assert.equal(parsed.rows[0].enviado_em,'2026-11-10T09:30:00-03:00');assert.equal(parsed.rows[0].dados.tom,'Consultivo')
assert.throws(()=>parseDisparoRows([headers,old],{...send,enviado_em:''}),/exige mensagem e data/)
assert.throws(()=>parseDisparoRows([headers,old],{...send,mensagem:''}),/exige mensagem e data/)
assert.throws(()=>parseDisparoRows([headers,old,['Outro',...old.slice(1)]],defaults),/repetido com dados diferentes/)
assert.throws(()=>parseDisparoRows([['CPF','Cpf'],['12345678909','12345678909']],defaults),/repetidas/)
assert.throws(()=>parseDisparoRows([['Resumo','Pessoas'],['Direito',42]],defaults),/coluna CPF ou telefone/)
assert.throws(()=>parseDisparoRows([['CPF','Grupo','Status','Mensagem enviada','Enviado em'],['12345678909','controle','enviado','Olá','2026-11-10T09:00']],defaults),/Controle/)
assert.throws(()=>parseDisparoRows([['CPF','Score'],['12345678909',101]],defaults),/Score/)
assert.equal(disparoCpf('00000000000'),null);assert.equal(disparoCpf('123E8'),null);assert.equal(disparoCpf(1234567890),'01234567890')
assert.equal(disparoPhone('+55 (61) 99999-0000'),'61999990000');assert.equal(disparoPhone('005561999990000'),'61999990000');assert.equal(disparoPhone('999990000'),null)
const phones=parseDisparoRows([['Nome','Telefone'],['Pessoa','+55 (61) 99999-0000'],['Pessoa','61999990000']],defaults)
assert.equal(phones.rows[0].cpf,null);assert.equal(phones.rows.length,1);assert.equal(phones.duplicates,1)
const enriched=parseDisparoRows([['CPF','Telefone'],[null,'61999990000'],['12345678909','+55 (61) 99999-0000']],defaults)
assert.equal(enriched.rows.length,1);assert.equal(enriched.rows[0].cpf,'12345678909')
assert.throws(()=>parseDisparoRows([['CPF','Telefone'],['12345678909','61999990000'],['01234567890','61999990000'],[null,'61999990000']],defaults),/CPFs diferentes/)
assert.throws(()=>parseDisparoRows([['Nome','Telefone'],['Pessoa','999990000']],defaults),/telefone válido com DDD/)
assert.equal(disparoDate('10/11/2026 09:30'),'2026-11-10T09:30:00-03:00')
assert.equal(disparoDate('2026-11-10T12:30:00Z'),'2026-11-10T12:30:00.000Z')
assert.throws(()=>disparoDate('31/02/2026 09:00'),/inválida/);assert.throws(()=>disparoDate('2026-02-31T09:00:00Z'),/inválida/)
assert.throws(()=>disparoDate('2026-11-10'),/data e hora/)
assert.equal(canAccessDisparos({email:'lucasctdebritto@gmail.com'}),true);assert.equal(canAccessDisparos({email:'diego.eger@unieuro.edu.br'}),true);assert.equal(canAccessDisparos({email:'outro@example.test'}),false)
const bytes=new TextEncoder().encode('arquivo fictício').buffer
assert.equal(await disparoFileKey(bytes,['a']),await disparoFileKey(bytes,['a']))
assert.notEqual(await disparoFileKey(bytes,['a']),await disparoFileKey(bytes,['b']))
console.log('PASS: historical list aliases, selected-sheet headers, CPF/phone preservation, planned default, explicit send evidence, duplicates/conflicts, invalid dates/scores, private access and import fingerprint.')
