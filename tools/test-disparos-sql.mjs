import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
const {PGlite}=createRequire(import.meta.url)(resolve(process.argv[2]))
const db=new PGlite()
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`
const cpf=n=>String(90000000000+n)
const actor=async n=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid(n)]);await db.exec('set role authenticated')}
const rpc=async(name,args,sql)=> (await db.query(`select public.${name}(${sql}) r`,args)).rows[0].r
const report=(campaign=null,period='2027.1',days=30)=>rpc('disparos_relatorio',[period,days,'2026-11-30',campaign,0],'$1,$2,$3,$4,$5')
const upload=(campaign,rows,key='a')=>rpc('disparos_importar',[campaign,key.repeat(64),'teste.xlsx',rows],'$1,$2,$3,$4')
const row=(n,status='enviado',extra={})=>({linha:n+1,cpf:cpf(n),nome:`Pessoa ${n}`,telefone:'61999990000',curso:'DIREITO',campus:'Asa Sul',mensagem:'Olá! Qual dúvida sobre Direito posso esclarecer?',versao:'Versão A',status,grupo:'envio',enviado_em:status==='planejado'||status==='falhou'?null:'2026-11-10T09:00:00-03:00',dados:{onda:'Onda 1',score:70},...extra})
try {
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,email text);create table public.profiles(id uuid,email text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table inscritos_20271(cpf text,ano_semestre text,data_inscricao text,curso text);
 create table matriculados_20271(cpf text,periodo_letivo text,data_de_matricula text,contrato text,tipo_aluno text);`)
 for(const [n,email] of [[1,'lucasctdebritto@gmail.com'],[2,'diego.eger@unieuro.edu.br'],[3,'outro@example.test']]){
  await db.query('insert into auth.users values($1,$2)',[uid(n),email]);await db.query('insert into profiles values($1,$2)',[uid(n),'lucasctdebritto@gmail.com'])
 }
 const migration=await readFile(new URL('../sql/disparos_captacao.sql',import.meta.url),'utf8');await db.exec(migration)
 await db.exec(`insert into disparos_campanhas(id,nome,periodo,canal) values('00000000-0000-0000-0000-000000000099','Cadastro anterior','2027.1','whatsapp');
 insert into disparos_destinatarios(campanha_id,cpf,mensagem) values('00000000-0000-0000-0000-000000000099','12345678909','Texto anterior preservado');
 alter table disparos_destinatarios drop constraint disparos_destinatarios_identidade;
 alter table disparos_destinatarios drop constraint disparos_destinatarios_pkey;
 alter table disparos_destinatarios drop column id;
 alter table disparos_destinatarios drop column telefone_chave;
 alter table disparos_destinatarios alter column cpf set not null;
 alter table disparos_destinatarios add primary key(campanha_id,cpf);`)
 await db.exec(migration);await db.exec(migration)
 const preserved=(await db.query("select id,mensagem from disparos_destinatarios where cpf='12345678909'")).rows[0]
 assert.ok(preserved.id);assert.equal(preserved.mensagem,'Texto anterior preservado','Old composite-key table upgrades without losing data')
 for(const [n,day] of [[1,'12/11/2026'],[2,'12/11/2026'],[3,'09/11/2026'],[4,'10/11/2026'],[5,'31/11/2026'],[7,'13/11/2026'],[8,'25/12/2026']])await db.query('insert into inscritos_20271 values($1,$2,$3,$4)',[cpf(n),'2027.1',day,'DIREITO'])
 await db.query('insert into inscritos_20271 values($1,$2,$3,$4)',[cpf(2),'2027.1','13/11/2026','PSICOLOGIA'])
 for(const [n,day,contract,type] of [[1,'15/11/2026','ATIVO','CALOURO'],[2,'15/11/2026','ATIVO','CALOURO'],[3,'14/11/2026','ATIVO','CALOURO'],[4,'10/11/2026','ATIVO','CALOURO'],[5,'14/11/2026','ATIVO','VETERANO'],[9,'14/11/2026','CANCELADO','CALOURO']])await db.query('insert into matriculados_20271 values($1,$2,$3,$4,$5)',[cpf(n),'2027.1',day,contract,type])
 await actor(3);await assert.rejects(()=>report(),e=>e.code==='42501')
 await assert.rejects(()=>db.query('select * from public.disparos_destinatarios'),e=>e.code==='42501')
 await actor(1)
 const campaign=await rpc('disparos_criar',['Reativação Direito','2027.1','whatsapp'],'$1,$2,$3')
 const entries=[row(1,'planejado'),row(2),row(3),row(4),row(5),row(6,'falhou'),row(7,'planejado',{grupo:'controle'}),row(8),row(9),row(10)]
 assert.equal((await upload(campaign,entries)).processados,10)
 assert.equal((await upload(campaign,entries)).processados,0)
 let model=await report(campaign),m=model.campanhas[0].metricas
 assert.equal(m.total,10);assert.equal(m.enviados,7);assert.equal(m.planejados,1);assert.equal(m.controle,1);assert.equal(m.falhos,1)
 assert.equal(m.inscritos,1,'Only new CPF after sent day, deduplicated across courses')
 assert.equal(m.matriculados,2,'Active freshmen only; historical prior registration does not prevent closing')
 assert.equal(m.ja_inscritos,1);assert.equal(m.mesmo_dia_inscricao,1);assert.equal(m.mesmo_dia_matricula,1);assert.equal(m.pendentes_inscricao,1)
 assert.equal(m.retornos_informados,0,'Unknown responses remain unknown')
 assert.equal(model.linhas.find(r=>r.cpf===cpf(8)).inscricao_status,'fora_janela')
 const save=r=>rpc('disparos_salvar_destinatario',[r],'$1')
 const initial=model.linhas.find(r=>r.cpf===cpf(1))
 const writable=r=>Object.fromEntries(['id','campanha_id','cpf','mensagem','versao','grupo','status','enviado_em','entregue','lido','respondeu','atualizado_em'].map(k=>[k,r[k]]))
 await save({...writable(initial),status:'enviado',enviado_em:'2026-11-11T09:00:00-03:00'})
 await assert.rejects(()=>save({...writable(initial),status:'enviado',enviado_em:'2026-11-11T09:00:00-03:00'}),e=>e.code==='PT409')
 model=await report(campaign);assert.equal(model.campanhas[0].metricas.inscritos,2);assert.equal(model.campanhas[0].metricas.matriculados,3)
 const sent=model.linhas.find(r=>r.cpf===cpf(2))
 await assert.rejects(()=>save({...writable(sent),mensagem:'Mensagem alterada depois do resultado'}),e=>e.code==='PT409')
 await save({...writable(sent),status:'respondeu'})
 model=await report(campaign);assert.equal(model.campanhas[0].metricas.respostas,1);assert.equal(model.campanhas[0].metricas.lidos,0,'Response does not invent a read receipt')
 await upload(campaign,[row(1,'planejado')],'b');model=await report(campaign);assert.equal(model.linhas.find(r=>r.cpf===cpf(1)).status,'enviado','Stale planned imports cannot reset actual sends')
 await assert.rejects(()=>upload(campaign,[row(11,'enviado',{mensagem:null})],'c'),e=>e.code==='22023')
 await assert.rejects(()=>upload(campaign,[row(11,'enviado',{enviado_em:'2099-01-01T09:00:00-03:00'})],'d'),e=>e.code==='22023')
 await assert.rejects(()=>upload(campaign,[row(11,'enviado',{grupo:'controle'})],'e'),e=>e.code==='22023')
 await assert.rejects(()=>upload(campaign,[row(11,'planejado',{respondeu:true})],'e'),e=>e.code==='22023')
 const other=await rpc('disparos_criar',['Outro envio','2027.1','email'],'$1,$2,$3');await upload(other,[row(2)],'f')
 model=await report(campaign);assert.equal(model.campanhas.find(c=>c.id===campaign).metricas.multiplos_disparos,1)
 await actor(2);assert.equal((await report(campaign)).total_linhas,10)
 const missing=await rpc('disparos_criar',['Sem fonte','2027.2','whatsapp'],'$1,$2,$3');await upload(missing,[row(12)],'0')
 const unavailable=await report(missing,'2027.2');assert.deepEqual(unavailable.fontes_ausentes,['inscritos','matriculados']);assert.equal(unavailable.campanhas[0].metricas.inscritos,null)
 await db.exec('reset role')
 assert.ok((await db.query("select relrowsecurity from pg_class where relname in ('disparos_campanhas','disparos_importacoes','disparos_linhas','disparos_destinatarios')")).rows.every(r=>r.relrowsecurity))
 assert.equal((await db.query("select has_function_privilege('anon','public.disparos_relatorio(text,integer,date,uuid,integer,text)','execute') allowed")).rows[0].allowed,false)
 await db.exec(`alter table inscritos_20271 add column contato_principal text;
 update inscritos_20271 set contato_principal='61911112222' where cpf='90000000001';
 update inscritos_20271 set contato_principal='61922223333' where cpf in ('90000000002','90000000003');
 insert into inscritos_20271 values('90000000001','2027.1','12/11/2026','DIREITO','61944445555');
 insert into inscritos_20271 values(null,'2027.1','12/11/2026','DIREITO','61933334444');`)
 await actor(1)
 const phones=await rpc('disparos_criar',['Telefones','2027.1','whatsapp'],'$1,$2,$3')
 await upload(phones,[row(21,'enviado',{cpf:null,telefone:'+55 (61) 91111-2222'}),row(22,'enviado',{cpf:null,telefone:'61922223333'}),row(23,'enviado',{cpf:null,telefone:'61933334444'}),row(24,'enviado',{cpf:null,telefone:'61944445555'}),row(25,'enviado',{cpf:null,telefone:'61955556666'})],'1')
 let byPhone=await report(phones),pm=byPhone.campanhas.find(c=>c.id===phones).metricas
 assert.equal(pm.total,5);assert.equal(pm.enviados,5);assert.equal(pm.inscritos,1);assert.equal(pm.matriculados,1)
 assert.equal(pm.revisar_identificacao,3,'Shared phones, source without CPF and repeated resolved person need review')
 assert.equal(byPhone.linhas.find(r=>r.nome==='Pessoa 21').identificacao_criterio,'telefone')
 assert.equal(byPhone.linhas.find(r=>r.nome==='Pessoa 22').inscricao_status,'pendente')
 assert.equal(byPhone.linhas.find(r=>r.nome==='Pessoa 23').matricula_status,'pendente')
 assert.equal(byPhone.linhas.find(r=>r.nome==='Pessoa 25').inscricao_status,'nao_localizado')
 const onlyPhone=byPhone.linhas.find(r=>r.nome==='Pessoa 21')
 await save({...writable(onlyPhone),respondeu:true});byPhone=await report(phones)
 assert.equal(byPhone.campanhas.find(c=>c.id===phones).metricas.respostas,1,'Phone-only recipient can be edited by stable ID')
 assert.equal(byPhone.campanhas.find(c=>c.id===phones).metricas.entregues,1)
 await upload(phones,[row(21,'planejado',{cpf:null,telefone:'61911112222'})],'2')
 assert.equal((await report(phones)).total_linhas,5,'55/punctuation variants do not duplicate the recipient')
 const enrichment=await rpc('disparos_criar',['Identidade','2027.1','whatsapp'],'$1,$2,$3')
 await upload(enrichment,[row(30,'planejado',{cpf:null,telefone:'61966667777'})],'3')
 const stable=(await report(enrichment)).linhas[0].id
 await upload(enrichment,[row(30,'planejado',{telefone:'5561966667777'})],'4')
 let enriched=(await report(enrichment)).linhas
 assert.equal(enriched.length,1);assert.equal(enriched[0].cpf,cpf(30));assert.equal(enriched[0].id,stable)
 await upload(enrichment,[row(31,'planejado',{telefone:'61966667777'})],'5')
 await assert.rejects(()=>upload(enrichment,[row(32,'planejado',{cpf:null,telefone:'61966667777'})],'6'),e=>e.code==='PT409')
 await assert.rejects(()=>upload(enrichment,[row(33,'planejado',{cpf:null,telefone:'123'})],'7'),e=>e.code==='22023')
 const confirmed=await rpc('disparos_criar',['CPF posterior','2027.1','whatsapp'],'$1,$2,$3')
 await upload(confirmed,[row(34,'enviado',{cpf:null,telefone:'61977778888'})],'8')
 const sentIdentity=(await report(confirmed)).linhas[0]
 await upload(confirmed,[row(34,'planejado',{telefone:'61977778888'})],'9')
 const confirmedIdentity=(await report(confirmed)).linhas[0]
 assert.equal(confirmedIdentity.id,sentIdentity.id);assert.equal(confirmedIdentity.cpf,cpf(34));assert.equal(confirmedIdentity.status,'enviado');assert.equal(confirmedIdentity.enviado_em,sentIdentity.enviado_em)
 const campaignsBeforeBase=(await report()).campanhas.length
 const base=await rpc('disparos_base_abrir',['2027.1'],'$1')
 assert.equal(await rpc('disparos_base_abrir',['2027.1'],'$1'),base)
 const baseList=()=>rpc('disparos_base_listar',['2027.1',0,''],'$1,$2,$3')
 assert.equal((await baseList()).total,0)
 await upload(base,[row(10,'planejado',{telefone:'61988889999'}),row(41,'planejado',{cpf:null,telefone:'61988880000'})],'a')
 const reference=await baseList();assert.equal(reference.total,2);assert.equal(reference.sem_cpf,1);assert.equal(reference.linhas[0].dados.score,70)
 await assert.rejects(()=>upload(base,[row(42,'enviado')],'b'),e=>e.code==='22023')
 await assert.rejects(()=>save(writable(reference.linhas[0])),e=>e.code==='22023')
 await assert.rejects(()=>report(base),e=>e.code==='22023')
 const afterBase=await report();assert.equal(afterBase.campanhas.length,campaignsBeforeBase);assert.ok(afterBase.grupos.every(g=>g.campanha_id!==base))
 assert.equal((await baseList()).total,2,'A reference base cannot contain actual sends')
 await db.exec('reset role')
 await db.exec("insert into inscritos_20271 values('90000000010','2027.1','12/11/2026','DIREITO',null);insert into matriculados_20271 values('90000000010','2027.1','15/11/2026','ATIVO','CALOURO')")
 await actor(1)
 const viaBase=await rpc('disparos_criar',['Envio identificado pela base','2027.1','whatsapp'],'$1,$2,$3')
 await upload(viaBase,[row(43,'enviado',{cpf:null,telefone:'61988889999'})],'c')
 const linked=await report(viaBase),linkedMetrics=linked.campanhas.find(c=>c.id===viaBase).metricas
 assert.equal(linked.linhas[0].cpf_cruzamento,cpf(10));assert.equal(linkedMetrics.inscritos,1);assert.equal(linkedMetrics.matriculados,1)
 await actor(3);await assert.rejects(()=>baseList(),e=>e.code==='42501');await actor(1)
 await db.exec('reset role')
 await db.query(`insert into public.disparos_destinatarios(campanha_id,cpf,nome,curso,mensagem,versao,status,enviado_em)
   select $1,(91000000000+n)::text,'Pessoa '||n,'DIREITO','Texto de teste','A','enviado','2026-11-10T12:00:00Z'::timestamptz from generate_series(1,4839) n`,[campaign])
 await actor(1)
 const started=performance.now(),large=await report(campaign)
 assert.equal(large.total_linhas,4849);assert.equal(large.linhas.length,50)
 console.log(`Local report with 4,849 recipients: ${Math.round(performance.now()-started)} ms (isolated test, not production benchmark).`)
 console.log('PASS: restricted access and RLS, idempotent imports, planned/sent split, immutable dispatch text/date, CPF matching, before/same-day/outside-window exclusions, active freshmen, unknown receipts, repeated exposure, optimistic concurrency and missing sources.')
} catch(error) {console.error(error.message,error.code||'',error.where||'');process.exitCode=1} finally {await db.close()}
